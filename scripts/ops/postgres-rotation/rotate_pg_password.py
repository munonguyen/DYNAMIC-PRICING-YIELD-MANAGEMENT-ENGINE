#!/usr/bin/env python3
"""ArenaPulse 30-day PostgreSQL Password Rotation Engine.

Security guarantees:
- Generates 32-character CSPRNG URL/env/SQL-safe passwords.
- Computes RFC 5802 SCRAM-SHA-256 verifier hashes client-side so plaintext
  passwords NEVER appear in CLI arguments, process listings, or PostgreSQL logs
  (even when log_statement = 'all').
- Sets explicit PostgreSQL `VALID UNTIL` (cadence + grace window) so stale
  credentials cannot live forever if a scheduled job stops running.
- Separates DBA accounts (`--mode dba`, zero app downtime) from dual-slot
  application runtime accounts (`--mode app-dual`, A/B swap with healthcheck
  and automatic rollback).
- Never prints plaintext passwords to stdout, stderr, or state/audit files.
"""

from __future__ import annotations

import argparse
import base64
import datetime as dt
import fcntl
import hashlib
import hmac
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import stat
import subprocess
import sys
import tempfile
from typing import Any

ROLE_RE = re.compile(r"^[a-z][a-z0-9_]{0,62}$")
# Unambiguous URL-, JDBC-, shell-, and SQL-safe alphabet (no quotes, $, \, @, :, /, ?, #, %, &)
SAFE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789-_."


def utc_now() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


def iso_utc(value: dt.datetime) -> str:
    return value.astimezone(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def parse_iso(value: str | None) -> dt.datetime | None:
    if not value:
        return None
    normalized = value.strip()
    if normalized.endswith("Z"):
        normalized = normalized[:-1] + "+00:00"
    try:
        parsed = dt.datetime.fromisoformat(normalized)
        return parsed if parsed.tzinfo else parsed.replace(tzinfo=dt.timezone.utc)
    except ValueError:
        return None


def validate_role_name(role: str) -> str:
    if not ROLE_RE.match(role):
        raise ValueError(f"Invalid PostgreSQL role identifier: {role!r}")
    return role


def generate_password(length: int = 32) -> str:
    if length < 24:
        raise ValueError("Password length must be at least 24 characters")
    # Guarantee at least one uppercase, lowercase, digit, and symbol.
    required = [
        secrets.choice("ABCDEFGHJKLMNPQRSTUVWXYZ"),
        secrets.choice("abcdefghijkmnopqrstuvwxyz"),
        secrets.choice("23456789"),
        secrets.choice("-_."),
    ]
    rest = [secrets.choice(SAFE_ALPHABET) for _ in range(length - len(required))]
    chars = required + rest
    secrets.SystemRandom().shuffle(chars)
    return "".join(chars)


def build_scram_sha256_hash(password: str, iterations: int = 4096) -> str:
    """Computes PostgreSQL-compatible SCRAM-SHA-256 secret string (RFC 5802)."""
    salt = secrets.token_bytes(16)
    salted = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
    client_key = hmac.new(salted, b"Client Key", hashlib.sha256).digest()
    stored_key = hashlib.sha256(client_key).digest()
    server_key = hmac.new(salted, b"Server Key", hashlib.sha256).digest()
    return (
        f"SCRAM-SHA-256${iterations}:{base64.b64encode(salt).decode('ascii')}"
        f"${base64.b64encode(stored_key).decode('ascii')}:{base64.b64encode(server_key).decode('ascii')}"
    )


def fingerprint(secret_value: str) -> str:
    return hashlib.sha256(secret_value.encode("utf-8")).hexdigest()[:12]


def ensure_private_dir(path: Path) -> None:
    path.mkdir(parents=True, exist_ok=True)
    os.chmod(path, 0o700)


def atomic_write_private(path: Path, content: str, mode: int = 0o600) -> None:
    ensure_private_dir(path.parent)
    fd, tmp_name = tempfile.mkstemp(prefix=f".{path.name}.", dir=str(path.parent))
    try:
        os.fchmod(fd, mode)
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(content)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp_name, path)
        os.chmod(path, mode)
    except Exception:
        if os.path.exists(tmp_name):
            os.unlink(tmp_name)
        raise


def run_admin_psql(args: argparse.Namespace, sql: str, database: str | None = None) -> str:
    target_db = database or args.admin_db
    env = os.environ.copy()
    env["PGCONNECT_TIMEOUT"] = "5"
    if args.admin_password_env and os.environ.get(args.admin_password_env):
        env["PGPASSWORD"] = os.environ[args.admin_password_env]

    if args.docker_container:
        cmd = [
            "docker",
            "exec",
            "-i",
            args.docker_container,
            "psql",
            "-v",
            "ON_ERROR_STOP=1",
            "-X",
            "-q",
            "-t",
            "-A",
            "-U",
            args.admin_user,
            "-d",
            target_db,
        ]
    else:
        cmd = [
            args.psql_bin,
            "-v",
            "ON_ERROR_STOP=1",
            "-X",
            "-q",
            "-t",
            "-A",
            "-h",
            args.pg_host,
            "-p",
            str(args.pg_port),
            "-U",
            args.admin_user,
            "-d",
            target_db,
        ]

    proc = subprocess.run(cmd, input=sql, text=True, capture_output=True, env=env, timeout=30)
    if proc.returncode != 0:
        raise RuntimeError(f"Admin psql failed (exit {proc.returncode}): {proc.stderr.strip()}")
    return proc.stdout.strip()


def verify_role_login(
    args: argparse.Namespace,
    role: str,
    password: str,
    database: str,
    expect_list_dbs: bool = False,
) -> dict[str, Any]:
    """Tests a real TCP/SCRAM-SHA-256 login using the candidate credential."""
    env = os.environ.copy()
    env["PGPASSWORD"] = password
    env["PGCONNECT_TIMEOUT"] = "5"

    sql = (
        "SELECT current_user || '|' || current_database() || '|' || "
        "(SELECT count(*) FROM pg_database WHERE datistemplate = false);"
        if expect_list_dbs
        else "SELECT current_user || '|' || current_database() || '|1';"
    )

    if args.docker_container:
        # Pass PGPASSWORD via docker exec -e from env (never as -e PGPASSWORD=val in argv)
        cmd = [
            "docker",
            "exec",
            "-i",
            "-e",
            "PGPASSWORD",
            "-e",
            "PGCONNECT_TIMEOUT",
            args.docker_container,
            "psql",
            "-v",
            "ON_ERROR_STOP=1",
            "-X",
            "-q",
            "-t",
            "-A",
            "-h",
            "127.0.0.1",
            "-p",
            "5432",
            "-U",
            role,
            "-d",
            database,
        ]
    else:
        cmd = [
            args.psql_bin,
            "-v",
            "ON_ERROR_STOP=1",
            "-X",
            "-q",
            "-t",
            "-A",
            "-h",
            args.pg_host,
            "-p",
            str(args.pg_port),
            "-U",
            role,
            "-d",
            database,
        ]

    proc = subprocess.run(cmd, input=sql, text=True, capture_output=True, env=env, timeout=15)
    if proc.returncode != 0:
        raise RuntimeError(f"Login verification failed for role {role}: {proc.stderr.strip()}")

    parts = proc.stdout.strip().split("|")
    if len(parts) != 3 or parts[0] != role:
        raise RuntimeError(f"Unexpected login verification response for {role}: {proc.stdout.strip()!r}")
    return {
        "authenticated_user": parts[0],
        "database": parts[1],
        "visible_non_template_databases": int(parts[2]),
    }


def query_role_metadata(args: argparse.Namespace, role: str) -> dict[str, Any]:
    validate_role_name(role)
    sql = (
        "SELECT rolcanlogin::text || '|' || COALESCE(to_char(rolvaliduntil AT TIME ZONE 'UTC', "
        "'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"'), '') || '|' || rolsuper::text "
        f"FROM pg_roles WHERE rolname = '{role}';"
    )
    out = run_admin_psql(args, sql)
    if not out:
        raise RuntimeError(f"PostgreSQL role not found: {role}")
    parts = out.split("|")
    return {
        "role": role,
        "can_login": parts[0] == "true",
        "valid_until": parts[1] or None,
        "is_superuser": parts[2] == "true",
    }


def apply_role_password(
    args: argparse.Namespace,
    role: str,
    scram_hash: str,
    valid_until: dt.datetime,
) -> None:
    validate_role_name(role)
    if not scram_hash.startswith("SCRAM-SHA-256$"):
        raise ValueError("Refusing to apply non-SCRAM-SHA-256 password hash")
    # SCRAM verifier contains only [A-Za-z0-9+/=:$], safe inside single quotes.
    if not re.match(r"^SCRAM-SHA-256\$[0-9]+:[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$", scram_hash):
        raise ValueError("Malformed SCRAM-SHA-256 verifier string")
    valid_str = iso_utc(valid_until)
    sql = f"ALTER ROLE {role} WITH LOGIN PASSWORD '{scram_hash}' VALID UNTIL '{valid_str}';\n"
    run_admin_psql(args, sql)


def disable_role_login(args: argparse.Namespace, role: str) -> None:
    validate_role_name(role)
    run_admin_psql(args, f"ALTER ROLE {role} WITH NOLOGIN;\n")


def load_state(path: Path) -> dict[str, Any]:
    if not path.exists():
        return {}
    return json.loads(path.read_text(encoding="utf-8"))


def save_state(path: Path, state: dict[str, Any]) -> None:
    atomic_write_private(path, json.dumps(state, indent=2, sort_keys=True) + "\n", mode=0o600)


def write_secret_to_store(
    args: argparse.Namespace,
    role: str,
    password: str,
    database: str,
    rotated_at: dt.datetime,
    valid_until: dt.datetime,
    next_due: dt.datetime,
) -> dict[str, Any]:
    payload = {
        "engine": "postgres",
        "host": args.pg_host,
        "port": args.pg_port,
        "dbname": database,
        "username": role,
        "password": password,
        "rotated_at": iso_utc(rotated_at),
        "valid_until": iso_utc(valid_until),
        "next_rotation_due": iso_utc(next_due),
        "password_fingerprint": fingerprint(password),
    }

    if args.store == "file":
        if not args.secret_file:
            raise ValueError("--secret-file is required when --store=file")
        secret_path = Path(args.secret_file)
        if args.secret_format == "env":
            lines = [
                f"# Rotated at {payload['rotated_at']} (valid until {payload['valid_until']})",
                f"SPRING_DATASOURCE_URL=jdbc:postgresql://{args.pg_host}:{args.pg_port}/{database}",
                f"SPRING_DATASOURCE_USERNAME={role}",
                f"SPRING_DATASOURCE_PASSWORD={password}",
                "",
            ]
            atomic_write_private(secret_path, "\n".join(lines), mode=0o600)
        elif args.secret_format == "pgpass":
            # hostname:port:database:username:password
            db_field = "*" if args.mode == "dba" else database
            line = f"{args.pg_host}:{args.pg_port}:{db_field}:{role}:{password}\n"
            atomic_write_private(secret_path, line, mode=0o600)
        else:
            atomic_write_private(secret_path, json.dumps(payload, indent=2) + "\n", mode=0o600)
        return {"store": "file", "path": str(secret_path), "format": args.secret_format}

    if args.store == "aws-secrets-manager":
        if not args.aws_secret_id:
            raise ValueError("--aws-secret-id is required when --store=aws-secrets-manager")
        # Write payload to a 0600 temp file and pass file://... to aws CLI so password never enters argv.
        with tempfile.TemporaryDirectory(prefix="pg-rot-aws-") as tmpdir:
            os.chmod(tmpdir, 0o700)
            tmp_payload = Path(tmpdir) / "secret.json"
            atomic_write_private(tmp_payload, json.dumps(payload), mode=0o600)
            cmd = [
                args.aws_bin,
                "secretsmanager",
                "put-secret-value",
                "--region",
                args.aws_region,
                "--secret-id",
                args.aws_secret_id,
                "--secret-string",
                f"file://{tmp_payload}",
                "--output",
                "json",
            ]
            proc = subprocess.run(cmd, text=True, capture_output=True, timeout=30)
            if proc.returncode != 0:
                raise RuntimeError(f"AWS Secrets Manager put-secret-value failed: {proc.stderr.strip()}")
            resp = json.loads(proc.stdout)
            return {
                "store": "aws-secrets-manager",
                "region": args.aws_region,
                "secret_id": args.aws_secret_id,
                "version_id": resp.get("VersionId"),
            }

    raise ValueError(f"Unsupported store: {args.store}")


def run_shell_hook(command: str, label: str, timeout: int = 60) -> None:
    proc = subprocess.run(command, shell=True, text=True, capture_output=True, timeout=timeout)
    if proc.returncode != 0:
        raise RuntimeError(f"{label} failed (exit {proc.returncode}): {proc.stderr.strip() or proc.stdout.strip()}")


def check_rotation_due(
    state: dict[str, Any],
    cadence_days: int,
    now: dt.datetime,
    force: bool,
) -> tuple[bool, float | None, str | None]:
    last_rotated = parse_iso(state.get("last_rotated_at"))
    if force or last_rotated is None:
        return True, None if last_rotated is None else (now - last_rotated).total_seconds() / 86400.0, None
    age_days = (now - last_rotated).total_seconds() / 86400.0
    next_due = last_rotated + dt.timedelta(days=cadence_days)
    return age_days >= cadence_days, round(age_days, 3), iso_utc(next_due)


def handle_status(args: argparse.Namespace, state: dict[str, Any]) -> dict[str, Any]:
    now = utc_now()
    due, age_days, next_due = check_rotation_due(state, args.cadence_days, now, force=False)
    roles_to_check = (
        [args.role]
        if args.mode == "dba"
        else [args.app_slot_a, args.app_slot_b]
    )
    live_roles = [query_role_metadata(args, r) for r in roles_to_check]
    return {
        "status": "due" if due else "fresh",
        "mode": args.mode,
        "cadence_days": args.cadence_days,
        "grace_days": args.grace_days,
        "checked_at": iso_utc(now),
        "last_rotated_at": state.get("last_rotated_at"),
        "age_days": age_days,
        "next_rotation_due": next_due,
        "active_role": state.get("active_role") or (args.role if args.mode == "dba" else None),
        "live_roles": live_roles,
    }


def rotate_dba(args: argparse.Namespace, state: dict[str, Any]) -> dict[str, Any]:
    role = validate_role_name(args.role)
    now = utc_now()
    due, age_days, next_due = check_rotation_due(state, args.cadence_days, now, args.force)
    if not due:
        return {
            "status": "skipped_not_due",
            "mode": "dba",
            "role": role,
            "age_days": age_days,
            "next_rotation_due": next_due,
        }

    valid_until = now + dt.timedelta(days=args.cadence_days + args.grace_days)
    next_rotation = now + dt.timedelta(days=args.cadence_days)

    if args.dry_run:
        meta = query_role_metadata(args, role)
        return {
            "status": "dry_run_ok",
            "mode": "dba",
            "role": role,
            "would_set_valid_until": iso_utc(valid_until),
            "live_role": meta,
        }

    new_password = generate_password(args.password_length)
    scram_hash = build_scram_sha256_hash(new_password)

    apply_role_password(args, role, scram_hash, valid_until)
    verify = verify_role_login(args, role, new_password, args.verify_db, expect_list_dbs=True)
    store_receipt = write_secret_to_store(
        args,
        role=role,
        password=new_password,
        database=args.verify_db,
        rotated_at=now,
        valid_until=valid_until,
        next_due=next_rotation,
    )

    new_state = {
        "mode": "dba",
        "active_role": role,
        "last_rotated_at": iso_utc(now),
        "valid_until": iso_utc(valid_until),
        "next_rotation_due": iso_utc(next_rotation),
        "password_fingerprint": fingerprint(new_password),
        "store": store_receipt,
        "verification": verify,
        "rotation_count": int(state.get("rotation_count", 0)) + 1,
    }
    save_state(Path(args.state_file), new_state)
    return {"status": "rotated", **new_state}


def rotate_app_dual(args: argparse.Namespace, state: dict[str, Any]) -> dict[str, Any]:
    slot_a = validate_role_name(args.app_slot_a)
    slot_b = validate_role_name(args.app_slot_b)
    now = utc_now()
    due, age_days, next_due = check_rotation_due(state, args.cadence_days, now, args.force)
    if not due:
        return {
            "status": "skipped_not_due",
            "mode": "app-dual",
            "active_role": state.get("active_role"),
            "age_days": age_days,
            "next_rotation_due": next_due,
        }

    current_slot = state.get("active_role")
    next_slot = slot_b if current_slot == slot_a else slot_a
    old_slot = slot_a if next_slot == slot_b else slot_b
    valid_until = now + dt.timedelta(days=args.cadence_days + args.grace_days)
    next_rotation = now + dt.timedelta(days=args.cadence_days)

    if args.dry_run:
        return {
            "status": "dry_run_ok",
            "mode": "app-dual",
            "current_slot": current_slot,
            "next_slot": next_slot,
            "would_set_valid_until": iso_utc(valid_until),
        }

    new_password = generate_password(args.password_length)
    scram_hash = build_scram_sha256_hash(new_password)

    # 1. Provision standby slot first while active slot continues serving traffic.
    apply_role_password(args, next_slot, scram_hash, valid_until)
    verify = verify_role_login(args, next_slot, new_password, args.app_db, expect_list_dbs=False)

    # 2. Backup existing secret file (if file store) so reload/healthcheck failures roll back cleanly.
    backup_content: str | None = None
    secret_path = Path(args.secret_file) if args.store == "file" and args.secret_file else None
    if secret_path and secret_path.exists():
        backup_content = secret_path.read_text(encoding="utf-8")

    try:
        store_receipt = write_secret_to_store(
            args,
            role=next_slot,
            password=new_password,
            database=args.app_db,
            rotated_at=now,
            valid_until=valid_until,
            next_due=next_rotation,
        )
        if args.reload_cmd:
            run_shell_hook(args.reload_cmd, "reload-cmd")
        if args.healthcheck_cmd:
            run_shell_hook(args.healthcheck_cmd, "healthcheck-cmd")
    except Exception as exc:
        # Automatic rollback: restore previous secret file, reload app, and disable failed standby slot.
        rollback_errors: list[str] = []
        if secret_path and backup_content is not None:
            try:
                atomic_write_private(secret_path, backup_content, mode=0o600)
                if args.reload_cmd:
                    run_shell_hook(args.reload_cmd, "rollback-reload-cmd")
            except Exception as rb_exc:
                rollback_errors.append(str(rb_exc))
        try:
            disable_role_login(args, next_slot)
        except Exception as dis_exc:
            rollback_errors.append(str(dis_exc))
        raise RuntimeError(
            f"App dual-slot cutover failed and rolled back to {current_slot}: {exc}"
            + (f" | rollback_warnings={rollback_errors}" if rollback_errors else "")
        ) from exc

    # 3. Cutover verified healthy: retire previous slot if requested (default: true).
    retired_previous = False
    if args.retire_old_slot and current_slot in (slot_a, slot_b) and old_slot != next_slot:
        disable_role_login(args, old_slot)
        retired_previous = True

    new_state = {
        "mode": "app-dual",
        "active_role": next_slot,
        "previous_role": current_slot,
        "retired_previous_role": retired_previous,
        "last_rotated_at": iso_utc(now),
        "valid_until": iso_utc(valid_until),
        "next_rotation_due": iso_utc(next_rotation),
        "password_fingerprint": fingerprint(new_password),
        "store": store_receipt,
        "verification": verify,
        "rotation_count": int(state.get("rotation_count", 0)) + 1,
    }
    save_state(Path(args.state_file), new_state)
    return {"status": "rotated", **new_state}


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description="ArenaPulse 30-day PostgreSQL password rotation engine")
    p.add_argument("--mode", choices=["dba", "app-dual"], required=True)
    p.add_argument("--role", default="arenapulse_dba_admin", help="Target DBA role (for --mode dba)")
    p.add_argument("--app-slot-a", default="arenapulse_app_a")
    p.add_argument("--app-slot-b", default="arenapulse_app_b")
    p.add_argument("--pg-host", default="127.0.0.1")
    p.add_argument("--pg-port", type=int, default=5432)
    p.add_argument("--admin-user", default="postgres")
    p.add_argument("--admin-db", default="postgres")
    p.add_argument("--admin-password-env", default="", help="Optional env var name holding admin password")
    p.add_argument("--verify-db", default="postgres", help="DB used to verify DBA login")
    p.add_argument("--app-db", default="yield_engine", help="App DB for --mode app-dual")
    p.add_argument("--psql-bin", default=shutil.which("psql") or "/Library/PostgreSQL/18/bin/psql")
    p.add_argument("--docker-container", default="", help="Optional Docker container name running PostgreSQL")
    p.add_argument("--cadence-days", type=int, default=30)
    p.add_argument("--grace-days", type=int, default=5)
    p.add_argument("--password-length", type=int, default=32)
    p.add_argument("--store", choices=["file", "aws-secrets-manager"], default="file")
    p.add_argument("--secret-file", default="", help="Destination 0600 file path for --store file")
    p.add_argument("--secret-format", choices=["json", "env", "pgpass"], default="json")
    p.add_argument("--aws-secret-id", default="", help="AWS Secrets Manager secret name/ARN")
    p.add_argument("--aws-region", default="ap-southeast-1")
    p.add_argument("--aws-bin", default=shutil.which("aws") or "aws")
    p.add_argument("--state-file", required=True, help="Path to non-secret rotation metadata JSON")
    p.add_argument("--lock-file", default="/tmp/arenapulse-pg-rotate.lock")
    p.add_argument("--reload-cmd", default="", help="Shell command to reload app after dual-slot swap")
    p.add_argument("--healthcheck-cmd", default="", help="Shell command to verify app health after reload")
    p.add_argument("--no-retire-old-slot", dest="retire_old_slot", action="store_false")
    p.set_defaults(retire_old_slot=True)
    p.add_argument("--force", action="store_true", help="Rotate even if cadence-days has not elapsed")
    p.add_argument("--dry-run", action="store_true")
    p.add_argument("--status", action="store_true", help="Read-only status check")
    return p


def main() -> int:
    parser = build_parser()
    args = parser.parse_args()

    lock_path = Path(args.lock_file)
    ensure_private_dir(lock_path.parent)
    with open(lock_path, "a+", encoding="utf-8") as lock_handle:
        os.chmod(lock_path, 0o600)
        fcntl.flock(lock_handle.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        try:
            state = load_state(Path(args.state_file))
            if args.status:
                result = handle_status(args, state)
            elif args.mode == "dba":
                result = rotate_dba(args, state)
            else:
                result = rotate_app_dual(args, state)
            print(json.dumps(result, indent=2, ensure_ascii=False))
            return 0
        finally:
            fcntl.flock(lock_handle.fileno(), fcntl.LOCK_UN)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except BlockingIOError:
        print(json.dumps({"status": "locked", "error": "Another rotation process holds the lock"}))
        sys.exit(2)
    except Exception as exc:
        print(json.dumps({"status": "error", "error": str(exc)}, ensure_ascii=False), file=sys.stderr)
        sys.exit(1)
