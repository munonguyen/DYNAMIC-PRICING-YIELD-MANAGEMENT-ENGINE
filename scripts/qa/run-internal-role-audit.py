#!/usr/bin/env python3
"""Runs audit expectations on a disposable loopback PostgreSQL database. Never loads .env.
Fails when expectations differ from current behavior; never changes production state.
"""
import json,os,pathlib,shutil,socket,subprocess,tempfile,xml.etree.ElementTree as ET
root=pathlib.Path(__file__).resolve().parents[2];pg=pathlib.Path(os.environ.get('ARENA_PG_BIN','/Library/PostgreSQL/18/bin'));base=pathlib.Path(tempfile.mkdtemp(prefix='arena-internal-role-audit-'));dest=root/os.environ.get('ARENA_ROLE_AUDIT_OUTPUT','docs/assets/internal-role-fixes-2026-11-30');dest.mkdir(parents=True,exist_ok=True)
staged=root/'src/test/java/com/yieldengine/InternalRoleAggregationAuditTest.java';assert not staged.exists();started=False
with socket.socket() as sock:sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
try:
 def run(name,*args):subprocess.run([str(pg/name),*map(str,args)],check=True,stdout=subprocess.DEVNULL)
 run('initdb','-D',base/'data','-U','role_audit','-A','trust','--locale=C','-E','UTF8');run('pg_ctl','-D',base/'data','-l',base/'postgres.log','-o',f'-h 127.0.0.1 -p {port} -k {base} -c shared_buffers=32MB -c max_connections=40 -c fsync=off','-w','start');started=True;run('createdb','-h','127.0.0.1','-p',port,'-U','role_audit','role_audit')
 shutil.copyfile(root/'scripts/qa/audit-fixtures/InternalRoleAggregationAuditTest.java',staged)
 tests=os.environ.get('ARENA_ROLE_AUDIT_TESTS','InternalRoleAggregationAuditTest,V3MarketplaceIntegrationTest,EscrowPaymentRulesAndMultiGatewayBalanceTest,CheckoutContactVerificationIntegrationTest,BankAndIdentityKycIntegrationTest,StaffCourtStatusIntegrationTest,CommunityAndReviewIntegrationTest,AdminPlatformControllerAndServiceTest,SearchAndAnalyticsServiceTest,PaymentWorkflowValidationTest,VnPayPaymentServiceTest,CheckInPinSecurityTest,QrTicketEmailAndMoMoTest,ContactOtpDeliveryServiceTest,ContactVerificationServiceTest')
 (root/'target/internal-role-aggregation-audit.json').unlink(missing_ok=True)
 (dest/'observations.json').unlink(missing_ok=True)
 command=['mvn','-q','-Dtest='+tests,'-Dspring.profiles.active=test',f'-Dspring.config.import=optional:file:{base}/no-env.properties',f'-Dspring.datasource.url=jdbc:postgresql://127.0.0.1:{port}/role_audit','-Dspring.datasource.username=role_audit','-Dspring.datasource.password=','-Dspring.datasource.driver-class-name=org.postgresql.Driver','-Dspring.datasource.hikari.maximum-pool-size=8','-Dspring.datasource.hikari.minimum-idle=1','-Dspring.data.redis.host=127.0.0.1','-Dspring.data.redis.port=1','-Dspring.data.redis.timeout=100ms','-Dspring.data.redis.connect-timeout=100ms','-Dlogging.level.root=WARN','test']
 print('Running audit + selected regressions against disposable loopback PostgreSQL only.',flush=True)
 with (base/'maven.log').open('w') as log:result=subprocess.run(command,cwd=root,stdout=log,stderr=subprocess.STDOUT)
 shutil.copyfile(base/'maven.log',dest/'maven-audit.log')
 evidence=root/'target/internal-role-aggregation-audit.json'
 if evidence.exists():shutil.copyfile(evidence,dest/'observations.json')
 summary=[]
 for name in tests.split(','):
  for p in (root/'target/surefire-reports').glob('TEST-*'+name+'.xml'):
   d=ET.parse(p).getroot();summary.append({k:d.get(k) for k in ('name','tests','failures','errors','skipped')})
 (dest/'test-summary.json').write_text(json.dumps({'mavenExit':result.returncode,'classes':summary},ensure_ascii=False,indent=2)+'\n');print(json.dumps({'mavenExit':result.returncode,'classes':summary},ensure_ascii=False,indent=2),flush=True)
 if result.returncode:
  lines=(base/'maven.log').read_text().splitlines();print('\n'.join(lines[-75:]),flush=True)
 raise SystemExit(result.returncode)
finally:
 staged.unlink(missing_ok=True)
 for compiled in (root/'target/test-classes/com/yieldengine').glob('InternalRoleAggregationAuditTest*.class'):
  compiled.unlink(missing_ok=True)
 if started:subprocess.run([str(pg/'pg_ctl'),'-D',str(base/'data'),'-m','fast','-w','stop'],stdout=subprocess.DEVNULL,check=False)
 shutil.rmtree(base)
