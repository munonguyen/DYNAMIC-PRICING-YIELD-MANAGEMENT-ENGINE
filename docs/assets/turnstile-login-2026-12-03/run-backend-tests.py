"""Test a frozen full-main-source snapshot with only relevant standalone tests.
Existing unrelated OTP tests currently fail compilation; no files are removed/rewritten in the shared worktree.
"""
from pathlib import Path
import tempfile,shutil,hashlib,json,subprocess,sys,time,uuid,xml.etree.ElementTree as ET
R=Path.cwd();E=R/'docs/assets/turnstile-login-2026-12-03';work=Path(tempfile.mkdtemp(prefix='arena-turnstile-tests-'))
shutil.copy2(R/'pom.xml',work/'pom.xml');shutil.copytree(R/'src/main',work/'src/main')
names=['TurnstileVerifierTest','TurnstileStateStoreTest','TurnstileControllerTest','PasswordResetControllerTest','GoogleAuthControllerTest','TurnstileRedisStoreTest','TurnstileNativeTicketsTest']
for name in names:
 matches=list((R/'src/test/java').rglob(name+'.java'));assert len(matches)==1
 p=matches[0];dest=work/p.relative_to(R);dest.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(p,dest)
if (R/'src/test/resources').exists():shutil.copytree(R/'src/test/resources',work/'src/test/resources')
hashes={str(p.relative_to(work)):hashlib.sha256(p.read_bytes()).hexdigest() for p in (work/'src').rglob('*') if p.is_file()}
(E/'backend-test-snapshot.json').write_text(json.dumps({'workspace':str(work),'testClasses':names,'hashes':hashes,'scope':'Full current main source compiled; selected standalone controller/provider/state tests. No DB or production requests.'},indent=2)+'\n')
docker=['/usr/local/bin/docker','--host','unix:///Users/munonguyen/.docker/run/docker.sock']
container='arena-turnstile-test-'+uuid.uuid4().hex[:10]
subprocess.run(docker+['run','--rm','-d','--name',container,'--memory','64m','--cpus','1','--pids-limit','64','-p','127.0.0.1::6379','redis:7.4-alpine','redis-server','--save','','--appendonly','no','--maxmemory','16mb','--maxmemory-policy','noeviction'],check=True,capture_output=True,text=True)
try:
 port=int(subprocess.check_output(docker+['port',container,'6379/tcp'],text=True).strip().rsplit(':',1)[1]);assert port!=6379
 for i in range(50):
  ping=subprocess.run(docker+['exec',container,'redis-cli','ping'],capture_output=True,text=True)
  if ping.returncode==0 and ping.stdout.strip()=='PONG':break
  time.sleep(.1)
 else:raise RuntimeError('Disposable Redis did not become ready')
 with (E/'backend-tests.log').open('w') as log:result=subprocess.run(['mvn','-q','-f',str(work/'pom.xml'),'-Dturnstile.redis.test.port='+str(port),'-Dtest='+','.join(names),'test'],stdout=log,stderr=subprocess.STDOUT)
finally:subprocess.run(docker+['rm','-f',container],capture_output=True,text=True)

reports=[]
for p in (work/'target/surefire-reports').glob('TEST-*.xml'):
 t=ET.parse(p).getroot();reports.append({'name':t.attrib['name'],**{k:int(t.attrib.get(k,0)) for k in ['tests','failures','errors','skipped']}})
summary={'status':'PASS' if result.returncode==0 and reports else 'FAIL','returnCode':result.returncode,'workspace':str(work),'suites':reports,'tests':sum(x['tests'] for x in reports),'failed':sum(x['errors']+x['failures'] for x in reports)}
(E/'backend-validation.json').write_text(json.dumps(summary,indent=2)+'\n');print(json.dumps(summary));sys.exit(result.returncode)
