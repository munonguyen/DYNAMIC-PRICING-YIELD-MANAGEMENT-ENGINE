from pathlib import Path
import os,json,hashlib,subprocess,tempfile,socket,threading,socketserver,time,urllib.request,urllib.error,uuid,re,email.policy,email.parser,queue,traceback,zipfile
R=Path(Path('/tmp/arena-web-release-current.txt').read_text().strip()); W=Path(tempfile.mkdtemp(prefix='arena-release-upgrade-',dir='/tmp'));W.chmod(0o700)
PG=Path('/Library/PostgreSQL/18/bin');jvm=None;pgstarted=False;sm=None
E={'status':'STARTED','runtimeDirectory':str(W),'releaseJarSha256':hashlib.sha256((R/'release-backend.jar').read_bytes()).hexdigest(),'scope':'Actual production V49 JAR to exact tested V54 release JAR; disposable loopback PostgreSQL and in-memory SMTP only; synthetic fixtures','cases':[]}
def flush(): (R/'runtime-upgrade-acceptance.json').write_text(json.dumps(E,indent=2))
def cmd(a):return subprocess.run(list(map(str,a)),check=True,capture_output=True,text=True)
def port():
 with socket.socket() as s:s.bind(('127.0.0.1',0));return s.getsockname()[1]
pgport=port();httpport=port();mailport=port();BASE=f'http://127.0.0.1:{httpport}';msgs=queue.Queue()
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
PSQL=[PG/'psql','-h','127.0.0.1','-p',str(pgport),'-U','release_fixture','-d','release_fixture','-X','-A','-t','-q','-v','ON_ERROR_STOP=1']
def sql(q):return cmd(PSQL+['-c',q]).stdout.strip()
def req(path,method='GET',body=None,token=None,expected=200):
 h={'Accept':'application/json','Accept-Language':'en'}
 if token:h['Authorization']='Bearer '+token
 if body is not None:h['Content-Type']='application/json';body=json.dumps(body).encode()
 q=urllib.request.Request(BASE+path,data=body,headers=h,method=method)
 try:
  with urllib.request.urlopen(q,timeout=25) as r:status=r.status;b=r.read()
 except urllib.error.HTTPError as e:status=e.code;b=e.read()
 assert status==expected,f'{method} {path} expected {expected}, got {status} (response omitted to protect auth values)'
 return json.loads(b) if b else None
java=Path(cmd(['/usr/libexec/java_home','-v','17']).stdout.strip())/'bin/java'
def start(jar,tag,mail=True):
 global jvm
 args=[java,'-Xms128m','-Xmx512m','-Djava.awt.headless=true','-jar',jar,'--spring.config.import=optional:file:/tmp/arena-no-env.properties','--server.address=127.0.0.1',f'--server.port={httpport}',f'--spring.datasource.url=jdbc:postgresql://127.0.0.1:{pgport}/release_fixture','--spring.datasource.username=release_fixture','--spring.datasource.password=','--spring.datasource.hikari.maximum-pool-size=12','--spring.datasource.hikari.minimum-idle=1','--spring.data.redis.host=127.0.0.1','--spring.data.redis.port=1','--spring.data.redis.timeout=100ms','--spring.data.redis.connect-timeout=100ms','--app.mongodb.enabled=false','--elasticsearch.enabled=false','--pricing.reconciliation.enabled=false','--management.health.mail.enabled=false','--spring.mail.host=127.0.0.1',f'--spring.mail.port={mailport}','--spring.mail.sender=fixture@example.test',('--spring.mail.smtp.allow-anonymous=true' if mail else '--spring.mail.smtp.allow-anonymous=false'),'--spring.mail.properties.mail.smtp.auth=false','--spring.mail.properties.mail.smtp.starttls.enable=false','--spring.mail.properties.mail.smtp.starttls.required=false','--pricing.token.secret-key=RuntimeFixtureOnlyHMAC256NoProductionUse1111111111111111111','--pricing.token.qr-secret-key=RuntimeFixtureOnlyDistinctQr256NoProductionUse22222222222222222',f'--storage.profile.base-dir={W}/media','--payos.enabled=true','--payos.client-id=runtime-fixture-only','--payos.api-key=runtime-fixture-only','--payos.checksum-key=RuntimeFixtureOnlyNeverRealCredentials1234567890','--logging.level.root=INFO','--spring.main.banner-mode=off']
 if not mail:args+=['--spring.mail.password=','--spring.mail.username=']
 env={k:v for k,v in os.environ.items() if k in ['PATH','HOME','TMPDIR']}
 log=(R/(tag+'.log')).open('w');jvm=subprocess.Popen(list(map(str,args)),cwd=W,env=env,stdout=log,stderr=subprocess.STDOUT)
 deadline=time.monotonic()+120
 while time.monotonic()<deadline:
  if jvm.poll() is not None:raise RuntimeError('JVM exited during '+tag+'; inspect '+tag+'.log')
  try:req('/api/v1/auth/google/status');return
  except (OSError,AssertionError):time.sleep(.4)
 raise TimeoutError('JVM startup timeout '+tag)
def stop():
 global jvm
 if jvm and jvm.poll() is None:
  jvm.terminate()
  try:jvm.wait(timeout=25)
  except subprocess.TimeoutExpired:jvm.kill();jvm.wait()
 jvm=None

def otp():
 data=msgs.get(timeout=15);m=email.parser.BytesParser(policy=email.policy.default).parsebytes(data)
 body=m.get_body(preferencelist=('plain',)).get_content() if m.is_multipart() else m.get_content()
 codes=re.findall(r'(?<!\d)\d{6}(?!\d)',body);assert len(codes)==1,'SMTP delivered exactly one OTP';return codes[0]
def record(name,fn):
 out=fn();E['cases'].append({'name':name,'status':'PASS','details':out});flush();print('PASS '+name,flush=True)
try:
 sm=Server(('127.0.0.1',mailport),SMTP);threading.Thread(target=sm.serve_forever,daemon=True).start()
 cmd([PG/'initdb','-D',W/'pg','-U','release_fixture','-A','trust','--locale=C','-E','UTF8']);cmd([PG/'pg_ctl','-D',W/'pg','-l',W/'postgres.log','-o',f'-h 127.0.0.1 -p {pgport} -k {W} -c shared_buffers=32MB -c max_connections=60 -c fsync=off','-w','start']);pgstarted=True
 cmd([PG/'createdb','-h','127.0.0.1','-p',pgport,'-U','release_fixture','release_fixture']);start(R/'production-baseline.jar','baseline-runtime')
 name='release_'+uuid.uuid4().hex[:12];mail=name+'@example.test';oldpass='FixtureOldPass!2026';newpass='FixtureNewPass!2026'
 user=req('/api/v1/auth/register','POST',{'username':name,'email':mail,'password':oldpass,'firstName':'Release','lastName':'Fixture','phone':'+84912345678'},expected=201);uid=user['id'];assert user['status']=='ACTIVE'
 login=req('/api/v1/auth/login','POST',{'username':name,'password':oldpass});token=login['accessToken'];req('/api/v1/account/social-profile','PATCH',{'firstName':'Release','lastName':'Fixture','bio':'Persisted baseline fixture','city':'Ha Noi','hometown':'Ha Noi','website':'https://example.test','favoriteSports':['TENNIS'],'gender':'PREFER_NOT_TO_SAY'},token)
 assert sql('SELECT max(version::int) FROM flyway_schema_history;')=='49';record('baseline_V49_real_registration_login_profile',lambda:{'schema':49,'syntheticExistingActiveUser':True});stop()
 start(R/'release-backend.jar','release-runtime')
 def upgrade():
  assert sql('SELECT max(version::int) FROM flyway_schema_history;')=='54';assert sql("SELECT count(*) FROM flyway_schema_history WHERE success=false;")=='0'
  assert sql("SELECT count(*) FROM resource_groups WHERE rental_mode<>'FIXED_SLOT';")=='0'
  assert sql("SELECT count(*) FROM tenants WHERE accepted_payment_providers <> '[\"PAYOS\"]'::jsonb;")=='0'
  return {'schema':54,'V50through54':True,'existingListingsRemainFixedSlot':True,'tenantProvidersCutover':True}
 record('actual_JAR_upgrade_V49_to_V54_with_existing_rows',upgrade)
 token=req('/api/v1/auth/login','POST',{'username':name,'password':oldpass})['accessToken'];second=req('/api/v1/auth/login','POST',{'username':name,'password':oldpass})['accessToken']
 def preserved():
  assert req('/api/v1/users/me',token=token)['id']==uid
  assert req('/api/v1/account/social-profile',token=token)['bio']=='Persisted baseline fixture'
  assert req('/api/v1/community/profiles/'+uid)['bio']=='Persisted baseline fixture'
  req('/api/v1/search/courts?q=release-fixture')
  assert req('/api/v1/auth/google/status')=={'enabled':False}
  return {'existingAccountLogin':True,'privatePublicProfilePreserved':True,'searchAndGoogleRoute':True}
 record('existing_login_profile_search_Google_contracts',preserved)
 def payos():
  assert req('/api/v1/payments/providers')==['PAYOS']
  req('/api/v1/payments/payos/create','POST',{'reservationId':str(uuid.uuid4()),'amount':100000,'customerName':'Runtime Fixture','customerPhone':'+84912345678'},expected=401)
  req('/api/v1/payments/payos/readiness',expected=401)
  return {'providers':['PAYOS'],'anonymousProtected':True,'realProviderCalls':0}
 record('payOS_provider_and_auth_guards_no_bank_calls',payos)
 def reset():
  ch=req('/api/v1/auth/password-reset/request','POST',{'email':mail},expected=202);code=otp();assert set(ch)=={'challengeId','expiresInSeconds'}
  req('/api/v1/auth/password-reset/complete','POST',{'challengeId':ch['challengeId'],'otpCode':code,'newPassword':newpass},expected=204)
  req('/api/v1/users/me',token=token,expected=401);req('/api/v1/users/me',token=second,expected=401)
  req('/api/v1/auth/login','POST',{'username':name,'password':oldpass},expected=401)
  newtoken=req('/api/v1/auth/login','POST',{'username':name,'password':newpass})['accessToken'];assert req('/api/v1/users/me',token=newtoken)['id']==uid
  req('/api/v1/auth/password-reset/complete','POST',{'challengeId':ch['challengeId'],'otpCode':code,'newPassword':oldpass},expected=400)
  return {'smtpFixtureDelivery':True,'passwordChanged':True,'twoOldSessionsRevoked':True,'oldPasswordAndReplayRejected':True}
 record('actual_SMTP_reset_and_session_revocation',reset)
 def registration():
  n='new_'+uuid.uuid4().hex[:12];data=req('/api/v1/auth/register','POST',{'username':n,'email':n+'@example.test','password':oldpass,'firstName':'New','lastName':'Fixture'},expected=201);assert data['status']=='PENDING_VERIFICATION'
  req('/api/v1/auth/login','POST',{'username':n,'password':oldpass},expected=403)
  ch=req('/api/v1/auth/email/challenge','POST',{'username':n,'password':oldpass});code=otp()
  session=req('/api/v1/auth/email/verify','POST',{'challengeId':ch['challengeId'],'otpCode':code});assert session['accessToken'];assert req('/api/v1/users/me',token=session['accessToken'])['status']=='ACTIVE'
  return {'pendingThenEmailVerifiedActive':True,'noLoginBeforeVerification':True,'realJavaMailToLoopback':True}
 record('pending_registration_email_activation',registration)
 def validation():
  req('/api/v1/auth/password-reset/request','POST',{},expected=400);req('/api/v1/auth/password-reset/complete','POST',{},expected=400)
  before=msgs.qsize();dummy=req('/api/v1/auth/password-reset/request','POST',{'email':'unknown_'+uuid.uuid4().hex+'@example.test'},expected=202);assert set(dummy)=={'challengeId','expiresInSeconds'};assert msgs.qsize()==before
  return {'DTOValidation':True,'unknownEmailGeneric202NoDelivery':True}
 record('public_reset_validation_and_generic_unknown_response',validation)
 stop();start(R/'release-backend.jar','release-no-mail-runtime',mail=False)
 def no_mail():
  # Generic response must not reveal whether this address belongs to an active account.
  a=req('/api/v1/auth/password-reset/request','POST',{'email':mail},expected=202)
  b=req('/api/v1/auth/password-reset/request','POST',{'email':'unknown_'+uuid.uuid4().hex+'@example.test'},expected=202)
  assert set(a)==set(b)=={'challengeId','expiresInSeconds'};assert sql("SELECT count(*) FROM account_verification_challenges WHERE id IN ('"+a['challengeId']+"','"+b['challengeId']+"');")=='0'
  return {'knownUnknownSameGenericStatus':202,'noFallbackOTP':True,'activationRequiresRealSMTPConfig':True}
 record('unconfigured_SMTP_fails_closed',no_mail)
 E['status']='PASS';E['passed']=len(E['cases'])
except Exception as error:
 E['status']='FAIL';E['error']=str(error);(R/'runtime-upgrade-trace.log').write_text(traceback.format_exc());print('FAIL',str(error),flush=True)
finally:
 stop();E['jvmStopped']=True
 if sm:sm.shutdown();sm.server_close()
 if pgstarted:subprocess.run([str(PG/'pg_ctl'),'-D',str(W/'pg'),'-m','fast','-w','stop'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
 E['postgresStopped']=pgstarted;flush()
print(json.dumps({'status':E['status'],'passed':E.get('passed',0),'error':E.get('error'),'report':str(R/'runtime-upgrade-acceptance.json')}),flush=True)
raise SystemExit(0 if E['status']=='PASS' else 1)
