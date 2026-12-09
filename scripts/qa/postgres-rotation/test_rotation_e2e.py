#!/usr/bin/env python3
"""Isolated end-to-end verification of ArenaPulse 30-day PostgreSQL password rotation.

Spins up a disposable loopback PostgreSQL 18 cluster in a temporary directory
with `scram-sha-256` TCP authentication and `log_statement = 'all'`, runs
`bootstrap_roles.sql` and `rotate_pg_password.py`, and verifies:
  1. Role separation (DBA viewer/admin list all DBs, non-superuser; App roles least-privilege)
  2. Client-side SCRAM-SHA-256 rotation + VALID UNTIL (+35d) + 0600 file permissions
  3. 30-day cadence skip (`skipped_not_due`) and due-date auto-rotation + old password rejection
  4. Dual-slot App rotation (A -> B), old slot NOLOGIN retirement, and automatic rollback on healthcheck failure
  5. Zero plaintext password leakage in `postgres.log` (`log_statement = 'all'`), state files, or stdout/stderr
"""

from __future__ import annotations

import datetime as dt
import json
import os
from pathlib import Path
import socket
import stat
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[3]
BOOTSTRAP_SQL = ROOT / "scripts/ops/postgres-rotation/bootstrap_roles.sql"
ROTATE_SCRIPT = ROOT / "scripts/ops/postgres-rotation/rotate_pg_password.py"
PG_BIN = Path(os.environ.get("ARENA_PG_BIN", "/Library/PostgreSQL/18/bin"))


def free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
        assert port not in (5432, 5434)
        return port


def run_cmd(cmd: list[str], *, input_text: str | None = None, env: dict[str, str] | None = None, check: bool = True):
    proc = subprocess.run(cmd, input=input_text, text=True, capture_output=True, env=env, timeout=60)
    if check and proc.returncode != 0:
        raise AssertionError(
            f"Command failed (exit {proc.returncode}): {' '.join(cmd)}\nSTDOUT: {proc.stdout}\nSTDERR: {proc.stderr}"
        )
    return proc


def try_tcp_login(psql_bin: Path, port: int, user: str, password: str, db: str, sql: str) -> subprocess.CompletedProcess[str]:
    env = os.environ.copy()
    env["PGPASSWORD"] = password
    env["PGCONNECT_TIMEOUT"] = "5"
    return run_cmd(
        [str(psql_bin), "-v", "ON_ERROR_STOP=1", "-X", "-q", "-t", "-A", "-h", "127.0.0.1", "-p", str(port), "-U", user, "-d", db],
        input_text=sql,
        env=env,
        check=False,
    )


def parse_env_file(path: Path) -> dict[str, str]:
    out: dict[str, str] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        out[k.strip()] = v.strip()
    return out


def main() -> int:
    initdb = PG_BIN / "initdb"
    pg_ctl = PG_BIN / "pg_ctl"
    psql = PG_BIN / "psql"
    for binary in (initdb, pg_ctl, psql):
        if not binary.exists():
            raise SystemExit(f"PostgreSQL binary not found: {binary}. Set ARENA_PG_BIN.")

    port = free_port()
    observed_passwords: list[str] = []
    observed_outputs: list[str] = []
    checks: list[str] = []

    with tempfile.TemporaryDirectory(prefix="arena-pg-rotate-e2e-") as tmp:
        base = Path(tmp)
        pgdata = base / "pgdata"
        pgsock = base / "sock"
        pgsock.mkdir()
        pglog = base / "postgres.log"
        secrets_dir = base / "secrets"
        state_dir = base / "state"
        lock_file = base / "rotate.lock"

        # 1. Initialize isolated PostgreSQL 18 cluster with scram-sha-256
        run_cmd([str(initdb), "-D", str(pgdata), "-U", "postgres", "-A", "trust", "--locale=C", "-E", "UTF8"])

        # Enforce scram-sha-256 on TCP loopback; local Unix socket stays trust for superuser break-glass/admin
        hba = "\n".join([
            "local   all   postgres                trust",
            "host    all   all   127.0.0.1/32      scram-sha-256",
            "host    all   all   ::1/128           scram-sha-256",
            "",
        ])
        (pgdata / "pg_hba.conf").write_text(hba, encoding="utf-8")

        with open(pgdata / "postgresql.conf", "a", encoding="utf-8") as conf:
            conf.write(
                "\n"
                "password_encryption = 'scram-sha-256'\n"
                "log_statement = 'all'\n"
                f"unix_socket_directories = '{pgsock}'\n"
                "listen_addresses = '127.0.0.1'\n"
                f"port = {port}\n"
            )

        run_cmd([str(pg_ctl), "-D", str(pgdata), "-l", str(pglog), "-w", "start"])
        try:
            # Create application DB + secondary DB to verify DBA cross-DB visibility
            run_cmd([str(psql), "-h", str(pgsock), "-p", str(port), "-U", "postgres", "-d", "postgres",
                     "-v", "ON_ERROR_STOP=1", "-c", "CREATE DATABASE yield_engine;"])
            run_cmd([str(psql), "-h", str(pgsock), "-p", str(port), "-U", "postgres", "-d", "postgres",
                     "-v", "ON_ERROR_STOP=1", "-c", "CREATE DATABASE analytics_other;"])

            # Create a sample table in yield_engine before bootstrapping grants
            run_cmd([str(psql), "-h", str(pgsock), "-p", str(port), "-U", "postgres", "-d", "yield_engine",
                     "-v", "ON_ERROR_STOP=1", "-c", "CREATE TABLE sample_items (id SERIAL PRIMARY KEY, label TEXT NOT NULL);"])

            # Run idempotent role bootstrap twice to prove idempotency
            for _ in range(2):
                run_cmd([str(psql), "-h", str(pgsock), "-p", str(port), "-U", "postgres", "-d", "yield_engine",
                         "-v", "ON_ERROR_STOP=1", "-v", "app_db=yield_engine", "-f", str(BOOTSTRAP_SQL)])
            checks.append("bootstrap_roles_idempotent")

            # Set a known superuser password on TCP just so rotate_pg_password can connect as admin over TCP
            # (or test using local socket — here we test TCP admin auth with PGPASSWORD env var!)
            admin_pw = "BootstrapAdminSecret_2026.Ok"
            run_cmd([str(psql), "-h", str(pgsock), "-p", str(port), "-U", "postgres", "-d", "postgres",
                     "-v", "ON_ERROR_STOP=1", "-c", f"ALTER ROLE postgres PASSWORD '{admin_pw}';"])

            rot_env = os.environ.copy()
            rot_env["ARENA_TEST_PG_ADMIN_PW"] = admin_pw

            def run_rot(extra_args: list[str], check: bool = True) -> subprocess.CompletedProcess[str]:
                cmd = [
                    sys.executable, str(ROTATE_SCRIPT),
                    "--pg-host", "127.0.0.1",
                    "--pg-port", str(port),
                    "--admin-user", "postgres",
                    "--admin-password-env", "ARENA_TEST_PG_ADMIN_PW",
                    "--psql-bin", str(psql),
                    "--lock-file", str(lock_file),
                ] + extra_args
                proc = run_cmd(cmd, env=rot_env, check=check)
                observed_outputs.append(proc.stdout + "\n" + proc.stderr)
                return proc

            # 2. DBA dry-run check
            dba_secret = secrets_dir / "dba-admin.json"
            dba_state = state_dir / "dba-admin.state.json"
            dry = json.loads(run_rot([
                "--mode", "dba", "--role", "arenapulse_dba_admin",
                "--store", "file", "--secret-file", str(dba_secret), "--secret-format", "json",
                "--state-file", str(dba_state), "--dry-run",
            ]).stdout)
            assert dry["status"] == "dry_run_ok" and not dba_secret.exists()
            checks.append("dba_dry_run_ok")

            # 3. DBA first rotation (initial)
            rot1 = json.loads(run_rot([
                "--mode", "dba", "--role", "arenapulse_dba_admin",
                "--store", "file", "--secret-file", str(dba_secret), "--secret-format", "json",
                "--state-file", str(dba_state),
            ]).stdout)
            assert rot1["status"] == "rotated"
            assert rot1["verification"]["visible_non_template_databases"] >= 3
            assert stat.S_IMODE(dba_secret.stat().st_mode) == 0o600
            pw_dba_1 = json.loads(dba_secret.read_text(encoding="utf-8"))["password"]
            observed_passwords.append(pw_dba_1)

            # Verify DBA can list ALL databases over TCP scram-sha-256 and is NOT superuser
            dbs_res = try_tcp_login(psql, port, "arenapulse_dba_admin", pw_dba_1, "postgres",
                                    "SELECT string_agg(datname, ',' ORDER BY datname) FROM pg_database WHERE datistemplate = false;")
            assert dbs_res.returncode == 0
            listed_dbs = set(dbs_res.stdout.strip().split(","))
            assert {"postgres", "yield_engine", "analytics_other"}.issubset(listed_dbs)
            sup_res = try_tcp_login(psql, port, "arenapulse_dba_admin", pw_dba_1, "postgres",
                                    "SELECT rolsuper FROM pg_roles WHERE rolname = current_user;")
            assert sup_res.stdout.strip() == "f"
            checks.append("dba_rotation_1_lists_all_dbs_non_superuser")

            # 4. Re-running immediately skips (< 30 days)
            skip = json.loads(run_rot([
                "--mode", "dba", "--role", "arenapulse_dba_admin",
                "--store", "file", "--secret-file", str(dba_secret), "--secret-format", "json",
                "--state-file", str(dba_state),
            ]).stdout)
            assert skip["status"] == "skipped_not_due"
            checks.append("dba_cadence_skip_before_30_days")

            # 5. Backdate state by 31 days -> triggers automatic 30-day rotation
            st = json.loads(dba_state.read_text(encoding="utf-8"))
            st["last_rotated_at"] = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=31)).replace(microsecond=0).isoformat().replace("+00:00", "Z")
            dba_state.write_text(json.dumps(st), encoding="utf-8")

            rot2 = json.loads(run_rot([
                "--mode", "dba", "--role", "arenapulse_dba_admin",
                "--store", "file", "--secret-file", str(dba_secret), "--secret-format", "json",
                "--state-file", str(dba_state),
            ]).stdout)
            assert rot2["status"] == "rotated" and rot2["rotation_count"] == 2
            pw_dba_2 = json.loads(dba_secret.read_text(encoding="utf-8"))["password"]
            assert pw_dba_2 != pw_dba_1
            observed_passwords.append(pw_dba_2)

            # Old password MUST be rejected; new password MUST succeed
            assert try_tcp_login(psql, port, "arenapulse_dba_admin", pw_dba_1, "postgres", "SELECT 1;").returncode != 0
            assert try_tcp_login(psql, port, "arenapulse_dba_admin", pw_dba_2, "postgres", "SELECT 1;").returncode == 0
            checks.append("dba_30d_rotation_revokes_old_and_accepts_new")

            # Status check reports fresh & valid_until populated
            status_out = json.loads(run_rot([
                "--mode", "dba", "--role", "arenapulse_dba_admin",
                "--state-file", str(dba_state), "--status",
            ]).stdout)
            assert status_out["status"] == "fresh"
            assert status_out["live_roles"][0]["valid_until"] is not None
            checks.append("dba_status_reports_fresh_and_valid_until")

            # Also verify read-only DBA viewer role works with pgpass format
            viewer_secret = secrets_dir / "dba-viewer.pgpass"
            viewer_state = state_dir / "dba-viewer.state.json"
            vrot = json.loads(run_rot([
                "--mode", "dba", "--role", "arenapulse_dba_viewer",
                "--store", "file", "--secret-file", str(viewer_secret), "--secret-format", "pgpass",
                "--state-file", str(viewer_state),
            ]).stdout)
            assert vrot["status"] == "rotated"
            pw_viewer = viewer_secret.read_text(encoding="utf-8").strip().split(":")[-1]
            observed_passwords.append(pw_viewer)
            # Viewer can SELECT across yield_engine, but CANNOT INSERT
            assert try_tcp_login(psql, port, "arenapulse_dba_viewer", pw_viewer, "yield_engine",
                                 "SELECT count(*) FROM sample_items;").returncode == 0
            assert try_tcp_login(psql, port, "arenapulse_dba_viewer", pw_viewer, "yield_engine",
                                 "INSERT INTO sample_items(label) VALUES ('nope');").returncode != 0
            checks.append("dba_viewer_readonly_and_pgpass_verified")

            # 6. App dual-slot rotation: initial -> slot A
            app_env_file = secrets_dir / "postgres-app.env"
            app_state = state_dir / "app-dual.state.json"
            arot1 = json.loads(run_rot([
                "--mode", "app-dual", "--app-db", "yield_engine",
                "--store", "file", "--secret-file", str(app_env_file), "--secret-format", "env",
                "--state-file", str(app_state),
                "--healthcheck-cmd", "true",
            ]).stdout)
            assert arot1["status"] == "rotated" and arot1["active_role"] == "arenapulse_app_a"
            env_a = parse_env_file(app_env_file)
            assert env_a["SPRING_DATASOURCE_USERNAME"] == "arenapulse_app_a"
            pw_app_a = env_a["SPRING_DATASOURCE_PASSWORD"]
            observed_passwords.append(pw_app_a)

            # Slot A can INSERT/SELECT in yield_engine, but CANNOT CREATE DATABASE
            assert try_tcp_login(psql, port, "arenapulse_app_a", pw_app_a, "yield_engine",
                                 "INSERT INTO sample_items(label) VALUES ('from-slot-a');").returncode == 0
            assert try_tcp_login(psql, port, "arenapulse_app_a", pw_app_a, "yield_engine",
                                 "CREATE DATABASE forbidden_db;").returncode != 0
            checks.append("app_slot_a_least_privilege_rw_ok")

            # 7. App dual-slot rotation: slot A -> slot B (retires slot A to NOLOGIN)
            arot2 = json.loads(run_rot([
                "--mode", "app-dual", "--app-db", "yield_engine",
                "--store", "file", "--secret-file", str(app_env_file), "--secret-format", "env",
                "--state-file", str(app_state),
                "--healthcheck-cmd", "true",
                "--force",
            ]).stdout)
            assert arot2["status"] == "rotated" and arot2["active_role"] == "arenapulse_app_b"
            assert arot2["retired_previous_role"] is True
            env_b = parse_env_file(app_env_file)
            assert env_b["SPRING_DATASOURCE_USERNAME"] == "arenapulse_app_b"
            pw_app_b = env_b["SPRING_DATASOURCE_PASSWORD"]
            observed_passwords.append(pw_app_b)

            # Slot B reads slot A's row seamlessly; slot A is now rejected (NOLOGIN)
            read_b = try_tcp_login(psql, port, "arenapulse_app_b", pw_app_b, "yield_engine",
                                   "SELECT label FROM sample_items WHERE label = 'from-slot-a';")
            assert read_b.returncode == 0 and read_b.stdout.strip() == "from-slot-a"
            assert try_tcp_login(psql, port, "arenapulse_app_a", pw_app_a, "yield_engine", "SELECT 1;").returncode != 0
            checks.append("app_dual_swap_a_to_b_and_retire_a_ok")

            # 8. App dual-slot automatic rollback when healthcheck fails (B -> A attempt fails)
            failed_proc = run_rot([
                "--mode", "app-dual", "--app-db", "yield_engine",
                "--store", "file", "--secret-file", str(app_env_file), "--secret-format", "env",
                "--state-file", str(app_state),
                "--healthcheck-cmd", "exit 1",
                "--force",
            ], check=False)
            assert failed_proc.returncode != 0
            # Env file MUST be restored back to slot B and slot B MUST still work!
            env_after_rb = parse_env_file(app_env_file)
            assert env_after_rb["SPRING_DATASOURCE_USERNAME"] == "arenapulse_app_b"
            assert env_after_rb["SPRING_DATASOURCE_PASSWORD"] == pw_app_b
            assert try_tcp_login(psql, port, "arenapulse_app_b", pw_app_b, "yield_engine", "SELECT 1;").returncode == 0
            # Failed candidate slot A MUST be NOLOGIN
            slot_a_meta = run_cmd([str(psql), "-h", str(pgsock), "-p", str(port), "-U", "postgres", "-d", "postgres",
                                   "-t", "-A", "-c", "SELECT rolcanlogin FROM pg_roles WHERE rolname = 'arenapulse_app_a';"])
            assert slot_a_meta.stdout.strip() == "f"
            checks.append("app_dual_auto_rollback_on_healthcheck_failure_ok")

            # 9. CRITICAL SECURITY ASSERTION: zero plaintext passwords in postgres.log, state JSONs, or CLI outputs
            pg_log_text = pglog.read_text(encoding="utf-8", errors="replace")
            state_texts = "\n".join(p.read_text(encoding="utf-8") for p in state_dir.glob("*.json"))
            all_outputs = "\n".join(observed_outputs)
            for pw in observed_passwords:
                assert pw not in pg_log_text, "SECURITY FAILURE: Plaintext password leaked into postgres.log!"
                assert pw not in state_texts, "SECURITY FAILURE: Plaintext password leaked into state file!"
                assert pw not in all_outputs, "SECURITY FAILURE: Plaintext password leaked into stdout/stderr!"
            # Confirm log_statement='all' really captured ALTER ROLE with SCRAM-SHA-256 hash (not plaintext)
            assert "SCRAM-SHA-256$4096:" in pg_log_text
            checks.append("zero_plaintext_leak_in_pg_log_state_and_stdout")

            print(json.dumps({
                "status": "PASS",
                "postgres_bin": str(PG_BIN),
                "checks_passed": len(checks),
                "checks": checks,
                "passwords_tested": len(observed_passwords),
                "plaintext_leaks": 0,
            }, indent=2))
            return 0
        finally:
            run_cmd([str(pg_ctl), "-D", str(pgdata), "-m", "fast", "-w", "stop"], check=False)


if __name__ == "__main__":
    sys.exit(main())
