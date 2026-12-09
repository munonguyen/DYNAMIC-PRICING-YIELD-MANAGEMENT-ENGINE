#!/usr/bin/env python3
"""Run selected source suites in a frozen copy and disposable loopback PostgreSQL."""
from pathlib import Path
import argparse
import hashlib
import json
import os
import shutil
import socket
import subprocess
import tempfile
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[3]
EVIDENCE = ROOT / 'docs/assets/internal-system-fixes-2026-12-03'
PG = Path('/Library/PostgreSQL/18/bin')
JAVA = subprocess.check_output(['/usr/libexec/java_home', '-v', '17'], text=True).strip()


def run(workspace, phase, classes):
    directory = Path(tempfile.mkdtemp(prefix='arena-fix-pg-', dir='/tmp'))
    directory.chmod(0o700)
    with socket.socket() as listener:
        listener.bind(('127.0.0.1', 0))
        port = listener.getsockname()[1]
    output = EVIDENCE / phase
    output.mkdir(parents=True, exist_ok=True)
    started = False
    env = {k: v for k, v in os.environ.items() if k in ['PATH', 'HOME', 'TMPDIR']}
    env['JAVA_HOME'] = JAVA

    def pg(name, *args):
        subprocess.run([str(PG / name), *map(str, args)], check=True,
                       stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    try:
        pg('initdb', '-D', directory / 'data', '-U', 'audit', '-A', 'trust', '--locale=C', '-E', 'UTF8')
        pg('pg_ctl', '-D', directory / 'data', '-l', directory / 'postgres.log', '-o',
           f'-h 127.0.0.1 -p {port} -k {directory} -c shared_buffers=32MB -c max_connections=100 -c fsync=off', '-w', 'start')
        started = True
        pg('createdb', '-h', '127.0.0.1', '-p', port, '-U', 'audit', 'audit')
        args = ['mvn', '-q', '-Dtest=' + ','.join(classes), '-Dspring.profiles.active=test',
                f'-Dspring.config.import=optional:file:{directory}/no-env.properties',
                f'-Dspring.datasource.url=jdbc:postgresql://127.0.0.1:{port}/audit',
                '-Dspring.datasource.username=audit', '-Dspring.datasource.password=',
                '-Dspring.datasource.driver-class-name=org.postgresql.Driver',
                '-Dspring.datasource.hikari.maximum-pool-size=8', '-Dspring.datasource.hikari.minimum-idle=0',
                '-Dspring.test.context.cache.maxSize=2', '-Dspring.data.redis.host=127.0.0.1',
                '-Dspring.data.redis.port=1', '-Dspring.data.redis.timeout=100ms',
                '-Dspring.data.redis.connect-timeout=100ms', '-Dlogging.level.root=WARN',
                '-Dspring.mail.host=127.0.0.1', '-Dspring.mail.port=1', '-Dspring.mail.password=',
                '-Dspring.mail.username=', '-Dapp.mongodb.enabled=false', '-Delasticsearch.enabled=false',
                '-DTURNSTILE_ENABLED=false', '-DTURNSTILE_REGISTRATION_ENABLED=false', 'test']
        shutil.rmtree(workspace / 'target/surefire-reports', ignore_errors=True)
        print('RUNNING', phase, flush=True)
        with (output / 'maven.log').open('w') as log:
            process = subprocess.run(args, cwd=workspace, env=env, stdout=log, stderr=subprocess.STDOUT)
        summaries = []
        for file in (workspace / 'target/surefire-reports').glob('TEST-*.xml'):
            suite = ET.parse(file).getroot()
            item = {k: suite.get(k) for k in ['name', 'tests', 'failures', 'errors', 'skipped']}
            item['failedCases'] = []
            for case in suite.findall('testcase'):
                for tag in ['failure', 'error']:
                    problem = case.find(tag)
                    if problem is not None:
                        item['failedCases'].append({'test': case.get('name'), 'type': problem.get('type'),
                                                    'message': problem.get('message', '')[:1600]})
            summaries.append(item)
        result = {'phase': phase, 'exitCode': process.returncode, 'classes': summaries,
                  'totals': {k: sum(int(c[k]) for c in summaries) for k in ['tests', 'failures', 'errors', 'skipped']}}
        (output / 'summary.json').write_text(json.dumps(result, indent=2) + '\n')
        print(json.dumps(result), flush=True)
        return result
    finally:
        if started:
            subprocess.run([str(PG / 'pg_ctl'), '-D', str(directory / 'data'), '-m', 'fast', '-w', 'stop'],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        shutil.rmtree(directory)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--workspace', type=Path)
    parser.add_argument('--phase', default='accuracy-refunds-otp')
    parser.add_argument('--tests', default='InternalAccuracyRegressionTest,CustomerRefundIntegrationTest,ContactOtpDeliveryServiceTest,SmtpOtpEmailSenderTest,SpeedSmsOtpSenderTest')
    args = parser.parse_args()
    EVIDENCE.mkdir(parents=True, exist_ok=True)
    workspace = args.workspace
    if workspace is None:
        workspace = Path(tempfile.mkdtemp(prefix='arena-internal-fixes-'))
        shutil.copy2(ROOT / 'pom.xml', workspace / 'pom.xml')
        shutil.copytree(ROOT / 'src', workspace / 'src', ignore=shutil.ignore_patterns('*.class'))
        hashes = {str(p.relative_to(ROOT)): hashlib.sha256(p.read_bytes()).hexdigest()
                  for p in (ROOT / 'src').rglob('*') if p.is_file()}
        (EVIDENCE / 'source-snapshot.json').write_text(json.dumps({'workspace': str(workspace), 'sourceHashes': hashes,
                                                               'sourceExclusions': [], 'productionBusinessWrites': False}, indent=2) + '\n')
    result = run(workspace, args.phase, args.tests.split(','))
    raise SystemExit(result['exitCode'])
