#!/usr/bin/env python3
"""Compile/package a source snapshot and test payOS on disposable loopback PostgreSQL.
Never loads .env, modifies application source, or calls the real payment provider.
"""
import hashlib
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile
from datetime import datetime
from zoneinfo import ZoneInfo
from xml.etree import ElementTree as ET

checkout_root = Path(__file__).resolve().parents[3]
root = Path(os.environ.get("ARENA_PAYOS_SOURCE_ROOT", str(checkout_root))).resolve()
release_candidate = os.environ.get("ARENA_RELEASE_CANDIDATE") == "1"
preview = root != checkout_root and not release_candidate
report_name = os.environ.get("ARENA_PAYOS_REPORT", "contract-preview-test-summary.json" if preview else "test-summary.json")
assert Path(report_name).name == report_name and report_name.endswith(".json")
destination = Path(__file__).resolve().parent
base = Path(tempfile.mkdtemp(prefix="arena-auth-metered-validation-", dir="/tmp"))
stage = base / "build"
stage.mkdir()
shutil.copy2(root / "pom.xml", stage / "pom.xml")
shutil.copytree(root / "src", stage / "src")  # Deliberately excludes .env and local credentials.
pg = Path(os.environ.get("ARENA_PG_BIN", "/Library/PostgreSQL/18/bin"))
tests = os.environ.get("ARENA_PAYOS_TESTS", "PasswordResetServiceTest,PasswordResetControllerTest,PasswordResetPostgresIntegrationTest")
work = base / "postgres"
work.mkdir()
started = False
with socket.socket() as probe:
    probe.bind(("127.0.0.1", 0))
    port = probe.getsockname()[1]

def pg_run(command, *args):
    subprocess.run([str(pg / command), *map(str, args)], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

try:
    pg_run("initdb", "-D", work / "data", "-U", "payos_fixture", "-A", "trust", "--locale=C", "-E", "UTF8")
    pg_run("pg_ctl", "-D", work / "data", "-l", work / "postgres.log", "-o",
           f"-h 127.0.0.1 -p {port} -k {work} -c shared_buffers=32MB -c max_connections=60 -c fsync=off", "-w", "start")
    started = True
    pg_run("createdb", "-h", "127.0.0.1", "-p", port, "-U", "payos_fixture", "payos_fixture")
    env = {k: v for k, v in os.environ.items() if not k.startswith(("PAYOS_", "VIETQR_", "MOMO_", "VNPAY_", "MAIL_", "SPRING_", "GOOGLE_", "SMS_", "SPEEDSMS_", "TWILIO_"))}
    command = ["mvn", "-q", "-Dtest=" + tests, "-Dspring.profiles.active=test",
               f"-Dspring.config.import=optional:file:{work}/no-env.properties",
               f"-Dspring.datasource.url=jdbc:postgresql://127.0.0.1:{port}/payos_fixture",
               "-Dspring.datasource.username=payos_fixture", "-Dspring.datasource.password=",
               "-Dspring.datasource.driver-class-name=org.postgresql.Driver",
               "-Dspring.datasource.hikari.maximum-pool-size=12", "-Dspring.datasource.hikari.minimum-idle=1",
               "-Dspring.data.redis.host=127.0.0.1", "-Dspring.data.redis.port=1",
               "-Dspring.data.redis.timeout=100ms", "-Dspring.data.redis.connect-timeout=100ms",
               "-Dlogging.level.root=WARN", "-Dlogging.level.org.springframework.jdbc.core=INFO",
               "-Dlogging.level.com.yieldengine=INFO", "clean", "test"]
    print("Testing a source snapshot on disposable PostgreSQL with isolated external delivery/payment fixtures.", flush=True)
    with (base / "tests.log").open("w") as log:
        result = subprocess.run(command, cwd=stage, env=env, stdout=log, stderr=subprocess.STDOUT)
    classes = []
    for name in tests.split(","):
        for path in (stage / "target/surefire-reports").glob("TEST-*" + name.split("#",1)[0] + ".xml"):
            report = ET.parse(path).getroot()
            classes.append({key: report.get(key) for key in ("name", "tests", "failures", "errors", "skipped")})
    package_exit = None
    artifact = None
    if result.returncode == 0 and os.environ.get("ARENA_PAYOS_SKIP_PACKAGE") != "1":
        with (base / "package.log").open("w") as log:
            package_exit = subprocess.run(["mvn", "-q", "-DskipTests", "package"], cwd=stage, env=env,
                                          stdout=log, stderr=subprocess.STDOUT).returncode
        jar = stage / "target/yield-pricing-engine-1.0.0-SNAPSHOT.jar"
        if package_exit == 0:
            artifact = {"sha256": hashlib.sha256(jar.read_bytes()).hexdigest(), "bytes": jar.stat().st_size}
    source_paths = [f.relative_to(stage).as_posix() for f in (stage / "src/main").rglob("*") if f.is_file()]
    changed = [p for p in source_paths if not (root / p).is_file()
               or hashlib.sha256((root / p).read_bytes()).digest() != hashlib.sha256((stage / p).read_bytes()).digest()]
    summary = {"at": datetime.now(ZoneInfo("Asia/Ho_Chi_Minh")).isoformat(timespec="seconds"),
               "source_root": str(root), "shared_contract_preview": preview, "isolated_release_candidate": release_candidate,
               "mavenExit": result.returncode, "packageExit": package_exit, "packageSkipped": os.environ.get("ARENA_PAYOS_SKIP_PACKAGE") == "1", "artifact": artifact,
               "environment": "Disposable loopback PostgreSQL 18; isolated auth/payment/contact/session fixtures; no .env, production credentials or live provider calls",
               "scratch_directory": str(base), "classes": classes, "source_drift_since_snapshot": changed,
               "main_source_sha256": {p: hashlib.sha256((stage / p).read_bytes()).hexdigest() for p in source_paths}}
    (destination / report_name).write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps({k: v for k, v in summary.items() if k != "main_source_sha256"}, ensure_ascii=False, indent=2), flush=True)
    if result.returncode:
        print("\n".join((base / "tests.log").read_text().splitlines()[-45:]), flush=True)
    raise SystemExit(result.returncode or package_exit or 0)
finally:
    if started:
        subprocess.run([str(pg / "pg_ctl"), "-D", str(work / "data"), "-m", "fast", "-w", "stop"],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    shutil.rmtree(work)
