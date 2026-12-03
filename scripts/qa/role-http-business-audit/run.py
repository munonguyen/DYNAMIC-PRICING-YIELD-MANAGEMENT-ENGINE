#!/usr/bin/env python3
"""Reproduce the role/HTTP audit with disposable loopback PostgreSQL only.

This is a defect-finding suite: exit 1 is expected while recorded defects persist.
Application source is copied, never edited in the repository. External payment
transport is mocked by PaymentRolePlayAcceptanceTest. No .env is imported.
"""
from pathlib import Path
import subprocess,tempfile,socket,os,json,shutil,xml.etree.ElementTree as ET
ROOT=Path(__file__).resolve().parents[3]
W=Path(tempfile.mkdtemp(prefix='arena-role-http-audit-',dir='/tmp'));W.chmod(0o700)
shutil.copytree(ROOT/'src',W/'src');shutil.copy2(ROOT/'pom.xml',W/'pom.xml')
(W/'evidence').mkdir()
shutil.copy2(Path(__file__).with_name('RoleHttpBusinessAuditTest.java'),W/'src/test/java/com/yieldengine/RoleHttpBusinessAuditTest.java')
PG=Path('/Library/PostgreSQL/18/bin')
JAVA=subprocess.check_output(['/usr/libexec/java_home','-v','17'],text=True).strip()
ENV={k:v for k,v in os.environ.items() if k in ['PATH','HOME','TMPDIR']};ENV['JAVA_HOME']=JAVA

def run(phase,tests):
 out=W/'evidence'/phase;out.mkdir(exist_ok=True)
 p=Path(tempfile.mkdtemp(prefix='arena-role-http-pg-',dir='/tmp'));p.chmod(0o700)
 with socket.socket() as s:s.bind(('127.0.0.1',0));port=s.getsockname()[1]
 started=False
 def pg(*args):subprocess.run([str(PG/args[0]),*map(str,args[1:])],stdout=subprocess.DEVNULL,stderr=subprocess.PIPE,check=True)
 try:
  pg('initdb','-D',p/'data','-U','audit','-A','trust','--locale=C','-E','UTF8')
  pg('pg_ctl','-D',p/'data','-l',p/'postgres.log','-o',f'-h 127.0.0.1 -p {port} -k {p} -c shared_buffers=32MB -c max_connections=50 -c fsync=off','-w','start');started=True
  pg('createdb','-h','127.0.0.1','-p',port,'-U','audit','audit')
  shutil.rmtree(W/'target/surefire-reports',ignore_errors=True)
  args=['mvn','-q','-Dtest='+','.join(tests),'-Dspring.profiles.active=test',f'-Dspring.config.import=optional:file:{p}/no-env.properties',f'-Dspring.datasource.url=jdbc:postgresql://127.0.0.1:{port}/audit','-Dspring.datasource.username=audit','-Dspring.datasource.password=','-Dspring.datasource.driver-class-name=org.postgresql.Driver','-Dspring.datasource.hikari.maximum-pool-size=4','-Dspring.datasource.hikari.minimum-idle=0','-Dspring.test.context.cache.maxSize=2','-Dspring.data.redis.host=127.0.0.1','-Dspring.data.redis.port=1','-Dspring.data.redis.timeout=100ms','-Dspring.data.redis.connect-timeout=100ms','-Dlogging.level.root=WARN','-Dspring.mail.host=127.0.0.1','-Dspring.mail.port=1','-Dspring.mail.password=','-Dspring.mail.username=','-Daccount.verification.sms.provider=SPEEDSMS','-Dapp.mongodb.enabled=false','-Delasticsearch.enabled=false','-DTURNSTILE_ENABLED=false','-DTURNSTILE_REGISTRATION_ENABLED=false','test']
  print('RUNNING',phase,flush=True)
  with (out/'maven.log').open('w') as log:result=subprocess.run(args,cwd=W,env=ENV,stdout=log,stderr=subprocess.STDOUT)
  cases=[]
  for file in (W/'target/surefire-reports').glob('TEST-*.xml'):
   x=ET.parse(file).getroot();c={k:x.get(k) for k in ['name','tests','failures','errors','skipped']};c['failedCases']=[]
   for case in x.findall('testcase'):
    for tag in ['failure','error']:
     f=case.find(tag)
     if f is not None:c['failedCases'].append({'test':case.get('name'),'type':f.get('type'),'message':f.get('message','')[:700]})
   cases.append(c)
  summary={'phase':phase,'exitCode':result.returncode,'classes':cases,'totals':{k:sum(int(c[k]) for c in cases) for k in ['tests','failures','errors','skipped']}}
  (out/'summary.json').write_text(json.dumps(summary,indent=2)+'\n')
  for name in ['role-http-business-audit.json','payment-roleplay-api-evidence.json']:
   src=W/'target'/name
   if src.exists():shutil.copy2(src,out/name)
  print(json.dumps(summary),flush=True)
  return summary
 finally:
  if started:subprocess.run([str(PG/'pg_ctl'),'-D',str(p/'data'),'-m','fast','-w','stop'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  shutil.rmtree(p,ignore_errors=True)


# Preserve evidence that the unmodified complete test tree may not compile.
with (W/'evidence/test-compile.log').open('w') as log:
 compiled=subprocess.run(['mvn','-q','-DskipTests','test-compile'],cwd=W,env=ENV,stdout=log,stderr=subprocess.STDOUT)
known=['ContactOtpDeliveryServiceTest.java','SmtpOtpEmailSenderTest.java','SpeedSmsOtpSenderTest.java']
excluded=[]
if compiled.returncode:
 text=(W/'evidence/test-compile.log').read_text()
 import re
 errors=re.findall(r'\[ERROR\] (.+?\.java):',text)
 if not errors or any(Path(name).name not in known for name in errors):
  raise SystemExit('Unexpected compilation blocker. See '+str(W/'evidence/test-compile.log'))
 for name in known:
  source=W/'src/test/java/com/yieldengine/service'/name
  saved=W/'excluded-test-sources'/name;saved.parent.mkdir(exist_ok=True)
  shutil.move(source,saved);excluded.append(str(source.relative_to(W)))
(W/'evidence/excluded-tests.json').write_text(json.dumps({'compileExit':compiled.returncode,'excludedSources':excluded,'note':'Excluded only in disposable test snapshot; not counted as passed tests'},indent=2)+'\n')
results=[]
results.append(run('role-http-business',['RoleHttpBusinessAuditTest']))
results.append(run('payment-roleplay',['PaymentRolePlayAcceptanceTest']))
results.append(run('role-domain-regression',['BankAndIdentityKycIntegrationTest','CommunityAndReviewIntegrationTest','StaffCourtStatusIntegrationTest','AdminPlatformControllerAndServiceTest','RegistrationControllerTest','PasswordResetControllerTest']))
# Correct stale fixtures only; preserve the initial results above.
p=W/'src/test/java/com/yieldengine/controller/BankAndIdentityKycIntegrationTest.java'
s=p.read_text();old='hasItems("VIETQR_NAPAS", "MOMO_WALLET", "VNPAY_ESCROW")'
if old in s:p.write_text(s.replace(old,'contains("PAYOS")'))
p=W/'src/test/java/com/yieldengine/controller/CommunityAndReviewIntegrationTest.java'
s=p.read_text();old='return jdbc.queryForObject("SELECT id FROM users ORDER BY created_at ASC LIMIT 1", UUID.class);'
if old in s:p.write_text(s.replace(old,'return createTempUserId("isolated_review_fixture");'))
results.append(run('corrected-role-domain-regression',['BankAndIdentityKycIntegrationTest','CommunityAndReviewIntegrationTest']))
print('Disposable snapshot and evidence retained at',W,flush=True)
raise SystemExit(1 if any(x['exitCode'] for x in results) else 0)
