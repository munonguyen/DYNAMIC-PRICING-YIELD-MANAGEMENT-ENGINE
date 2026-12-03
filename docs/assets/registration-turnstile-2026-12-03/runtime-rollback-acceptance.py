"""Boot the exact production-derived release with isolated PostgreSQL/Redis only.
Cloudflare HTTP verification is covered by the separate loopback-provider tests.
Native verified state is seeded only in disposable Redis to exercise executable auth wiring.
"""
from pathlib import Path
import os,json,hashlib,subprocess,tempfile,socket,time,urllib.request,urllib.error,uuid,traceback,threading,socketserver,queue,email.policy,email.parser,re,hmac
ROOT=Path.cwd();E=ROOT/'docs/assets/registration-turnstile-2026-12-03'
W=Path(json.loads((E/'working.json').read_text())['workspace']);R=Path(tempfile.mkdtemp(prefix='arena-ts-runtime-',dir='/tmp'));R.chmod(0o700)
PG=Path('/Library/PostgreSQL/18/bin');docker=['/usr/local/bin/docker','--host','unix:///Users/munonguyen/.docker/run/docker.sock']
cases=[];jvm=None;pg=False;container='arena-turnstile-runtime-'+uuid.uuid4().hex[:10]
report={'status':'STARTED','runtimeDirectory':str(R),'scope':'Exact scoped executable JAR; disposable PostgreSQL/Redis; synthetic users. No production application or real provider requests.','cases':cases}
def run(args):return subprocess.run(list(map(str,args)),check=True,capture_output=True,text=True)
def port():
 with socket.socket() as s:s.bind(('127.0.0.1',0));return s.getsockname()[1]
pgport=port();httpport=port();BASE=f'http://127.0.0.1:{httpport}'
java=Path(run(['/usr/libexec/java_home','-v','17']).stdout.strip())/'bin/java'
mailport=port();msgs=queue.Queue()
class SMTP(socketserver.StreamRequestHandler):
 def handle(self):
  def out(s):self.wfile.write((s+'\r\n').encode());self.wfile.flush()
  out('220 localhost isolated SMTP fixture')
  while True:
   line=self.rfile.readline()
   if not line:return
   verb=line.decode(errors='ignore').strip().upper()
   if verb.startswith(('EHLO','HELO')):out('250-localhost');out('250 SIZE 2097152')
   elif verb.startswith('DATA'):
    out('354 end with dot');data=[]
    while True:
     l=self.rfile.readline()
     if l in (b'.\r\n',b'.\n',b''):break
     data.append(l[1:] if l.startswith(b'..') else l)
    msgs.put(b''.join(data));out('250 stored in memory')
   elif verb.startswith('QUIT'):out('221 bye');return
   else:out('250 OK')
class Server(socketserver.ThreadingTCPServer):allow_reuse_address=True;daemon_threads=True

sm=Server(('127.0.0.1',mailport),SMTP);threading.Thread(target=sm.serve_forever,daemon=True).start()
def otp():
 data=msgs.get(timeout=15);m=email.parser.BytesParser(policy=email.policy.default).parsebytes(data)
 body=m.get_body(preferencelist=('plain',)).get_content() if m.is_multipart() else m.get_content()
 codes=re.findall(r'(?<!\d)\d{6}(?!\d)',body);assert len(codes)==1,'SMTP delivered exactly one OTP';return codes[0]
def record(name,fn):
 out=fn();E['cases'].append({'name':name,'status':'PASS','details':out});flush();print('PASS '+name,flush=True)

def sql(q):return run([PG/'psql','-h','127.0.0.1','-p',pgport,'-U','fixture','-d','fixture','-X','-A','-t','-q','-v','ON_ERROR_STOP=1','-c',q]).stdout.strip()
def req(path,method='GET',body=None,token=None,expected=200):
 h={'Accept':'application/json','Accept-Language':'en'}
 if body is not None:h['Content-Type']='application/json'
 if token:h['Authorization']='Bearer '+token
 q=urllib.request.Request(BASE+path,headers=h,data=None if body is None else json.dumps(body).encode(),method=method)
 try:
  with urllib.request.urlopen(q,timeout=15) as r:status=r.status;b=r.read()
 except urllib.error.HTTPError as x:status=x.code;b=x.read()
 assert status==expected,f'{method} {path}: expected {expected}, got {status}; response omitted'
 return json.loads(b) if b else None
def stop():
 global jvm
 if jvm and jvm.poll() is None:
  jvm.terminate()
  try:jvm.wait(timeout=20)
  except subprocess.TimeoutExpired:jvm.kill();jvm.wait()
 jvm=None
def start(jar,tag,enabled=False,registration=False):
 global jvm
 args=[java,'-Xms128m','-Xmx512m','-jar',W/jar,'--spring.config.import=optional:file:/tmp/arena-no-env.properties','--server.address=127.0.0.1',f'--server.port={httpport}',f'--spring.datasource.url=jdbc:postgresql://127.0.0.1:{pgport}/fixture','--spring.datasource.username=fixture','--spring.datasource.password=','--spring.datasource.hikari.maximum-pool-size=8','--spring.datasource.hikari.minimum-idle=1','--spring.data.redis.host=127.0.0.1',f'--spring.data.redis.port={rport}','--spring.data.redis.timeout=500ms','--spring.data.redis.connect-timeout=500ms','--app.mongodb.enabled=false','--elasticsearch.enabled=false','--pricing.reconciliation.enabled=false','--management.health.mail.enabled=false','--spring.mail.host=127.0.0.1',f'--spring.mail.port={mailport}','--spring.mail.sender=fixture@example.test','--spring.mail.smtp.allow-anonymous=true','--spring.mail.properties.mail.smtp.auth=false','--spring.mail.properties.mail.smtp.starttls.enable=false','--spring.mail.properties.mail.smtp.starttls.required=false','--pricing.token.secret-key=RuntimeFixtureOnlyHMAC256NoProductionUse1111111111111111111','--pricing.token.qr-secret-key=RuntimeFixtureOnlyDistinctQr256NoProductionUse22222222222222222',f'--storage.profile.base-dir={R}/media','--logging.level.root=WARN','--spring.main.banner-mode=off']
 env={k:v for k,v in os.environ.items() if k in ['PATH','HOME','TMPDIR']}
 env.update({'TURNSTILE_ENABLED':str(enabled).lower(),'TURNSTILE_REGISTRATION_ENABLED':str(registration).lower(),'TURNSTILE_SITE_KEY':'runtime-fixture-site','TURNSTILE_SECRET_KEY':'runtime-fixture-secret','TURNSTILE_STATE_STORE':'redis','TURNSTILE_REDIS_HOST':'127.0.0.1','TURNSTILE_REDIS_PORT':str(rport)})
 log=(R/(tag+'.log')).open('w');jvm=subprocess.Popen(list(map(str,args)),cwd=R,env=env,stdout=log,stderr=subprocess.STDOUT)
 for _ in range(240):
  if jvm.poll() is not None:raise RuntimeError('JVM exited during '+tag+'; see protected local runtime log')
  try:req('/api/v1/auth/google/status');return
  except (OSError,AssertionError):time.sleep(.5)
 raise TimeoutError('JVM startup '+tag)
def case(name,**details):cases.append({'name':name,'status':'PASS',**details});print('PASS '+name,flush=True)
def seed_proof(username,action="login"):
 started=req('/api/v1/auth/turnstile/native/start','POST',{'username':username,'action':action});id=started['challengeId'];proof=started['proof']
 assert 'ticket=' in started['challengeUrl'] and proof not in started['challengeUrl']
 assert req('/api/v1/auth/turnstile/native/status','POST',{'challengeId':id,'proof':proof})['verified'] is False
 state={'proofHash':hashlib.sha256(proof.encode()).hexdigest(),'usernameHash':hashlib.sha256(username.encode()).hexdigest(),'expiresAt':time.time()+120,'verified':True,'action':action}
 run(docker+['exec',container,'redis-cli','SET','auth:{turnstile}:native:'+id,json.dumps(state),'EX','120'])
 return {'turnstileChallengeId':id,'turnstileProof':proof}
try:
 run(docker+['run','--rm','-d','--name',container,'--memory','96m','--cpus','1','--pids-limit','64','-p','127.0.0.1::6379','redis:7.4-alpine','redis-server','--save','','--appendonly','no','--maxmemory','32mb','--maxmemory-policy','noeviction'])
 rport=int(run(docker+['port',container,'6379/tcp']).stdout.strip().rsplit(':',1)[1]);assert rport!=6379
 run([PG/'initdb','-D',R/'pg','-U','fixture','-A','trust','--locale=C','-E','UTF8'])
 run([PG/'pg_ctl','-D',R/'pg','-l',R/'postgres.log','-o',f'-h 127.0.0.1 -p {pgport} -k {R} -c shared_buffers=32MB -c max_connections=40 -c fsync=off','-w','start']);pg=True
 run([PG/'createdb','-h','127.0.0.1','-p',pgport,'-U','fixture','fixture'])
 start('release-backend.jar','registration-enabled',True,True)
 baselineSchema=sql('SELECT max(version::int) FROM flyway_schema_history;')
 creds={'username':'isolated-player','password':'IsolatedFixturePassword!2026'}
 password=creds['password']
 # Verify that a duplicate signup cannot authorize different credentials for an existing identity.
 name='duplicate_'+uuid.uuid4().hex[:8]
 original=dict(username=name,password=password,email=name+'@example.test',firstName='Duplicate',lastName='Fixture')
 req('/api/v1/auth/register','POST',dict(original,**seed_proof(name,'register')),expected=201)
 attacker='DifferentIsolatedPassword!2026'
 key='auth:{turnstile}:email:'+hmac.new(b'runtime-fixture-secret',('registration-email-v1.'+hashlib.sha256(name.encode()).hexdigest()+'\0'+attacker).encode(),hashlib.sha256).hexdigest()
 assert run(docker+['exec',container,'redis-cli','EXISTS',key]).stdout.strip()=='0'
 req('/api/v1/auth/register','POST',dict(original,password=attacker,**seed_proof(name,'register')),expected=409)
 assert run(docker+['exec',container,'redis-cli','EXISTS',key]).stdout.strip()=='0'
 case('duplicate_does_not_mint_credential_bound_email_permission_actual_namespace')
 # Fail only the continuation key after native proof verification; leave proof storage working.
 bad='storefail_'+uuid.uuid4().hex[:8]
 failed=dict(username=bad,password=password,email=bad+'@example.test',firstName='Redis',lastName='Failure',**seed_proof(bad,'register'))
 run(docker+['exec',container,'redis-cli','ACL','SETUSER','default','resetkeys','~auth:{turnstile}:native:*','~auth:{turnstile}:native-used:*','~auth:{turnstile}:used:*'])
 assert req('/api/v1/auth/register','POST',failed,expected=503)['code']=='AUTH_TURNSTILE_UNAVAILABLE'
 assert sql("SELECT count(*) FROM users WHERE username='"+bad+"';")=='0'
 run(docker+['exec',container,'redis-cli','ACL','SETUSER','default','~*'])
 case('continuation_store_failure_rolls_back_created_account')
 run(docker+['stop',container])
 assert req('/api/v1/auth/login','POST',dict(creds,turnstileToken='invalid-runtime-fixture-token'),expected=503)['code']=='AUTH_TURNSTILE_UNAVAILABLE'
 case('dedicated_redis_failure_blocks_login_before_provider_call')
 report.update(status='PASS',passed=len(cases),baselineSchema=baselineSchema)
except Exception as error:
 report.update(status='FAIL',error=str(error));(R/'trace.log').write_text(traceback.format_exc());print('FAIL',str(error),flush=True)
finally:
 stop()
 if pg:subprocess.run([str(PG/'pg_ctl'),'-D',str(R/'pg'),'-m','fast','-w','stop'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
 subprocess.run(docker+['rm','-f',container],capture_output=True)
 sm.shutdown();sm.server_close()
 (E/'runtime-rollback-acceptance.json').write_text(json.dumps(report,indent=2)+'\n')
 print(json.dumps({'status':report['status'],'passed':report.get('passed',len(cases))}),flush=True)
raise SystemExit(0 if report['status']=='PASS' else 1)
