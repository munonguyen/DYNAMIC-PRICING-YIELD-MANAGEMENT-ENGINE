#!/usr/bin/env python3
"""Audit current source and exact deployed classes using disposable loopback PostgreSQL only."""
from pathlib import Path
import sys,json,os,subprocess,socket,shutil,tempfile,zipfile,xml.etree.ElementTree as ET,time
ROOT=Path(__file__).resolve().parents[3];E=ROOT/'docs/assets/internal-system-audit-2026-12-03';W=Path(json.load(open(E/'baseline.json'))['workspace']);PG=Path('/Library/PostgreSQL/18/bin')
JAVA=subprocess.check_output(['/usr/libexec/java_home','-v','17'],text=True).strip()
tests=['InternalRoleAggregationAuditTest','PaymentRolePlayAcceptanceTest','V3MarketplaceIntegrationTest','PayOsCollectionIntegrationTest','MultiHourBookingAndHorizonIntegrationTest','CourtUnitSelectionIntegrationTest','CheckoutContactVerificationIntegrationTest','StaffCourtStatusIntegrationTest','CommunityAndReviewIntegrationTest','AdminPlatformControllerAndServiceTest','SimulationControllerRbacTest','ConflictAndReconciliationTest','PaymentWorkflowValidationTest','CheckInPinSecurityTest','SearchAndAnalyticsServiceTest','HoldExpirySweeperAndHousekeepingTest','ContactVerificationServiceTest','MeteredRentalServiceTest','MeteredRentalPostgresIntegrationTest','InventoryAndPolicyValidatorTest','LessorComplianceValidatorTest','CourtDiscoveryIntegrationTest']
def run(phase,goal,selected):
 R=Path(tempfile.mkdtemp(prefix='arena-role-pg-',dir='/tmp'));R.chmod(0o700)
 with socket.socket() as s:s.bind(('127.0.0.1',0));port=s.getsockname()[1]
 started=False;out=E/phase;out.mkdir(exist_ok=True)
 env={k:v for k,v in os.environ.items() if k in ['PATH','HOME','TMPDIR']};env['JAVA_HOME']=JAVA
 cmd=lambda *a:subprocess.run([str(PG/a[0]),*map(str,a[1:])],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE)
 try:
  cmd('initdb','-D',R/'data','-U','audit','-A','trust','--locale=C','-E','UTF8');cmd('pg_ctl','-D',R/'data','-l',R/'postgres.log','-o',f'-h 127.0.0.1 -p {port} -k {R} -c shared_buffers=32MB -c max_connections=100 -c fsync=off','-w','start');started=True;cmd('createdb','-h','127.0.0.1','-p',port,'-U','audit','audit')
  args=['mvn','-q','-Dtest='+','.join(selected),'-Dspring.profiles.active=test',f'-Dspring.config.import=optional:file:{R}/no-env.properties',f'-Dspring.datasource.url=jdbc:postgresql://127.0.0.1:{port}/audit','-Dspring.datasource.username=audit','-Dspring.datasource.password=','-Dspring.datasource.driver-class-name=org.postgresql.Driver','-Dspring.datasource.hikari.maximum-pool-size=4','-Dspring.datasource.hikari.minimum-idle=0','-Dspring.test.context.cache.maxSize=2','-Dspring.data.redis.host=127.0.0.1','-Dspring.data.redis.port=1','-Dspring.data.redis.timeout=100ms','-Dspring.data.redis.connect-timeout=100ms','-Dlogging.level.root=WARN','-Dspring.mail.host=127.0.0.1','-Dspring.mail.port=1','-Dspring.mail.password=','-Dspring.mail.username=','-Dapp.mongodb.enabled=false','-Delasticsearch.enabled=false','-DTURNSTILE_ENABLED=false','-DTURNSTILE_REGISTRATION_ENABLED=false',goal]
  print('RUNNING',phase,len(selected),'classes; isolated PostgreSQL',flush=True)
  shutil.rmtree(W/'target/surefire-reports',ignore_errors=True)
  with (out/'maven.log').open('w') as log:p=subprocess.run(args,cwd=W,env=env,stdout=log,stderr=subprocess.STDOUT)
  cases=[]
  for file in (W/'target/surefire-reports').glob('TEST-*.xml'):
   x=ET.parse(file).getroot();item={k:x.get(k) for k in ['name','tests','failures','errors','skipped']};item['failedCases']=[]
   for case in x.findall('testcase'):
    for tag in ['failure','error']:
     f=case.find(tag)
     if f is not None:item['failedCases'].append({'test':case.get('name'),'type':f.get('type'),'message':f.get('message','')[:1400]})
   cases.append(item)
  result={'phase':phase,'exitCode':p.returncode,'classes':cases,'totals':{k:sum(int(c[k]) for c in cases) for k in ['tests','failures','errors','skipped']}}
  (out/'summary.json').write_text(json.dumps(result,indent=2)+'\n')
  obs=W/'target/internal-role-aggregation-audit.json'
  if obs.exists():shutil.copy2(obs,out/'observations.json');obs.unlink()
  print(json.dumps(result),flush=True)
  return p.returncode
 finally:
  if started:subprocess.run([str(PG/'pg_ctl'),'-D',str(R/'data'),'-m','fast','-w','stop'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  shutil.rmtree(R,ignore_errors=True)
mode=sys.argv[1] if len(sys.argv)>1 else 'all'
if mode in ['all','source']:
 source=run('source-selected','clean test' if False else 'test',tests)
if mode=='source':raise SystemExit(source)
if not (W/'target/test-classes/com/yieldengine/InternalRoleAggregationAuditTest.class').exists():raise SystemExit('Test compilation failed; see source/maven.log')
# Never rebuild deployed main classes; extract every class/resource from the actual downloaded JAR.
shutil.copytree(W/'target/classes',W/'compiled-source-classes',dirs_exist_ok=True);shutil.rmtree(W/'target/classes');(W/'target/classes').mkdir()
with zipfile.ZipFile(W/'deployed.jar') as jar:
 for entry in jar.infolist():
  if entry.filename.startswith('BOOT-INF/classes/') and not entry.is_dir():
   dest=W/'target/classes'/entry.filename.removeprefix('BOOT-INF/classes/');dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(jar.read(entry))
production=run('deployed-artifact','surefire:test',['InternalRoleAggregationAuditTest','PaymentRolePlayAcceptanceTest','PayOsCollectionIntegrationTest','MultiHourBookingAndHorizonIntegrationTest','CheckoutContactVerificationIntegrationTest','StaffCourtStatusIntegrationTest','AdminPlatformControllerAndServiceTest','SimulationControllerRbacTest'])
print('Audit finished; source and deployed-artifact observations kept separate.',flush=True)
