#!/usr/bin/env python3
"""Create a disposable local PostgreSQL cluster and exercise real ArenaPulse services.
Run with --browser for checkout/staff React components in scratch headless Chrome.
Requires PostgreSQL binaries, Java/Maven and installed frontend dependencies.
Never reads .env or connects to a non-loopback database/payment service.
"""
import argparse
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile

parser = argparse.ArgumentParser()
parser.add_argument('--browser', action='store_true')
parser.add_argument('--evidence-output', default='docs/assets/payment-roleplay/api-evidence.json',
                    help='Where to copy the result JSON after a passing run (default preserves the existing QA path).')
args = parser.parse_args()
root = Path(__file__).resolve().parents[2]
pg_bin = Path(os.environ.get('ARENA_PG_BIN', '/Library/PostgreSQL/18/bin'))
for name in ('initdb', 'pg_ctl', 'createdb'):
    if not (pg_bin / name).is_file():
        parser.error(f'Missing {pg_bin / name}; set ARENA_PG_BIN to your local PostgreSQL bin directory.')
if args.browser:
    chrome = os.environ.get('ARENA_CHROME_BIN', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
    if not Path(chrome).is_file():
        parser.error('Chrome is required. Set ARENA_CHROME_BIN to its executable path.')
    if not (root / 'frontend/node_modules/vite').is_dir():
        parser.error('Install the project frontend dependencies before running browser verification.')

base = Path(tempfile.mkdtemp(prefix='arenapulse-roleplay-run-'))
with socket.socket() as listener:
    listener.bind(('127.0.0.1', 0))
    port = listener.getsockname()[1]
started = False
try:
    def pg(name, *arguments):
        subprocess.run([str(pg_bin / name), *map(str, arguments)], check=True, stdout=subprocess.DEVNULL)
    pg('initdb', '-D', base/'data', '-U', 'arena_fixture', '-A', 'trust', '--locale=C', '-E', 'UTF8')
    pg('pg_ctl', '-D', base/'data', '-l', base/'postgres.log', '-o',
       f'-h 127.0.0.1 -p {port} -k {base} -c shared_buffers=32MB -c max_connections=40 -c fsync=off', '-w', 'start')
    started = True
    pg('createdb', '-h', '127.0.0.1', '-p', port, '-U', 'arena_fixture', 'arena_roleplay')
    command = [
        'mvn', '-q', '-Dtest=PaymentRolePlayAcceptanceTest',
        f'-Droleplay.browser={str(args.browser).lower()}', '-Dspring.profiles.active=test',
        f'-Dspring.config.import=optional:file:{base}/no-env.properties',
        f'-Dspring.datasource.url=jdbc:postgresql://127.0.0.1:{port}/arena_roleplay',
        '-Dspring.datasource.username=arena_fixture', '-Dspring.datasource.password=',
        '-Dspring.datasource.driver-class-name=org.postgresql.Driver',
        '-Dspring.datasource.hikari.maximum-pool-size=8', '-Dspring.datasource.hikari.minimum-idle=1',
        '-Dspring.data.redis.host=127.0.0.1', '-Dspring.data.redis.port=1',
        '-Dspring.data.redis.timeout=100ms', '-Dspring.data.redis.connect-timeout=100ms',
        '-Dlogging.level.root=WARN', '-Dlogging.level.org.springframework.jdbc.core=INFO',
        '-Dlogging.level.org.springframework.web=INFO', 'test',
    ]
    print('Testing against a disposable loopback database; bank boundary is a local fixture.', flush=True)
    result = subprocess.run(command, cwd=root)
    if result.returncode == 0:
        destination = Path(args.evidence_output)
        if not destination.is_absolute():
            destination = root/destination
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(root/'target/payment-roleplay-api-evidence.json', destination)
        print('Evidence:', destination)
    raise SystemExit(result.returncode)
finally:
    if started:
        subprocess.run([str(pg_bin/'pg_ctl'), '-D', str(base/'data'), '-m', 'fast', '-w', 'stop'],
                       stdout=subprocess.DEVNULL, check=False)
    shutil.rmtree(base)
    for suffix in ('html', 'tsx'):
        (root/f'frontend/__qa-roleplay.{suffix}').unlink(missing_ok=True)
    (root/'frontend/__qa-roleplay-data.json').unlink(missing_ok=True)
    (root/'target/payment-roleplay-browser-fixture.json').unlink(missing_ok=True)
