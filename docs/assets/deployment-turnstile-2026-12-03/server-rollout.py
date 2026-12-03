"""Run as root on the designated ArenaPulse server; never prints credentials."""
from pathlib import Path
import os,sys,json,hashlib,subprocess,shutil,fcntl,time,urllib.request,pwd
phase,release,baseline,artifact=sys.argv[1:5]
assert release.startswith('arena-turnstile-20261203-') and '/' not in release
ROOT=Path('/opt/arenapulse');APP=ROOT/'app.jar';D=ROOT/'releases'/release;B=D/'backup'
CONFIG=ROOT/'config/turnstile.env';DROP=Path('/etc/systemd/system/arenapulse-backend.service.d/zz-turnstile.conf')
STAGE=Path('/tmp')/release;STATE=D/'state.json';REDIS='arenapulse_turnstile_redis'
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def run(a,**kw):return subprocess.run(a,check=True,capture_output=True,**kw)
def write(p,data,mode=0o600):
 p.parent.mkdir(parents=True,exist_ok=True);tmp=p.with_name(p.name+'.turnstile-tmp')
 fd=os.open(tmp,os.O_WRONLY|os.O_CREAT|os.O_TRUNC,mode)
 with os.fdopen(fd,'wb') as f:f.write(data if isinstance(data,bytes) else data.encode())
 os.chmod(tmp,mode);os.replace(tmp,p)
def request(path):
 with urllib.request.urlopen('http://127.0.0.1:8085'+path,timeout=5) as r:return json.load(r)
def restart(enabled=None):
 run(['systemctl','daemon-reload']);run(['systemctl','restart','arenapulse-backend'])
 for _ in range(120):
  try:
   value=request('/api/v1/auth/turnstile/config') if enabled is not None else request('/api/v1/auth/google/status')
   if enabled is None or value.get('enabled') is enabled:return
  except Exception:pass
  time.sleep(1)
 raise RuntimeError('Backend readiness failed; inspect protected system journal')
def preserve():
 files=[ROOT/'.env',ROOT/'google-oauth.env',ROOT/'config/payos.env',ROOT/'config/speedsms.env',ROOT/'config/brevo.env']
 return {str(p):sha(p) for p in files if p.is_file()}
def restore():
 if sha(APP) not in [artifact,baseline]:raise RuntimeError('Another backend release is present; refusing rollback overwrite')
 write(APP,(B/'app.jar').read_bytes(),0o644)
 for p,name in [(CONFIG,'turnstile.env'),(DROP,'zz-turnstile.conf')]:
  if (B/name).exists():write(p,(B/name).read_bytes(),0o600 if p==CONFIG else 0o644)
  elif p.exists():p.unlink()
 restart();write(STATE,json.dumps({'phase':'rolled-back','backendSha256':sha(APP)}))
lock=open('/var/lock/arenapulse-deploy.lock','a');fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
try:
 if phase=='install':
  assert sha(APP)==baseline,'Production baseline changed'
  assert sha(STAGE/'release-backend.jar')==artifact,'Uploaded artifact checksum mismatch'
  assert not D.exists(),'Release ID already exists; inspect it instead of reinstalling'
  D.mkdir(parents=True,mode=0o700);B.mkdir(mode=0o700)
  write(B/'app.jar',APP.read_bytes());before=preserve();write(B/'preserved-config-hashes.json',json.dumps(before))
  for p,name in [(CONFIG,'turnstile.env'),(DROP,'zz-turnstile.conf')]:
   if p.exists():write(B/name,p.read_bytes())
  info=json.loads(run(['docker','inspect','yield_engine_postgres']).stdout)[0]
  env=dict(x.split('=',1) for x in info['Config']['Env'] if '=' in x)
  with (B/'database.dump').open('wb') as f:
   subprocess.run(['docker','exec','yield_engine_postgres','pg_dump','-U',env.get('POSTGRES_USER','postgres'),'-d',env.get('POSTGRES_DB',env.get('POSTGRES_USER','postgres')),'-Fc'],stdout=f,stderr=subprocess.PIPE,check=True)
  os.chmod(B/'database.dump',0o600)
  with (B/'database.dump').open('rb') as f:subprocess.run(['docker','exec','-i','yield_engine_postgres','pg_restore','--list'],stdin=f,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE,check=True)
  current=run(['docker','ps','-a','--filter','name=^/'+REDIS+'$','--format','{{.Names}}']).stdout.decode().strip()
  if not current:
   image=json.loads(run(['docker','inspect','yield_engine_redis']).stdout)[0]['Image']
   run(['docker','run','-d','--name',REDIS,'--label','arenapulse.role=turnstile-security','--restart','unless-stopped','--memory','128m','--cpus','0.5','--pids-limit','64','--log-driver','local','--log-opt','max-size=10m','--log-opt','max-file=2','-p','127.0.0.1:6381:6379','-v','arenapulse_turnstile_redis:/data',image,'redis-server','--save','','--appendonly','yes','--appendfsync','always','--maxmemory','64mb','--maxmemory-policy','noeviction'])
  else:
   info=json.loads(run(['docker','inspect',REDIS]).stdout)[0]
   assert info['Config']['Labels'].get('arenapulse.role')=='turnstile-security','Unowned Redis name collision'
  for _ in range(30):
   try:
    if run(['docker','exec',REDIS,'redis-cli','PING']).stdout.strip()==b'PONG':break
   except Exception:pass
   time.sleep(.3)
  else:raise RuntimeError('Security Redis unavailable')
  assert b'noeviction' in run(['docker','exec',REDIS,'redis-cli','CONFIG','GET','maxmemory-policy']).stdout
  assert b'always' in run(['docker','exec',REDIS,'redis-cli','CONFIG','GET','appendfsync']).stdout
  try:
   config=(STAGE/'turnstile.env').read_bytes();assert b'TURNSTILE_ENABLED=false\n' in config
   write(CONFIG,config);write(DROP,'[Service]\nEnvironmentFile=/opt/arenapulse/config/turnstile.env\n',0o644)
   write(APP,(STAGE/'release-backend.jar').read_bytes(),0o644);restart(False)
   assert preserve()==before,'Unrelated runtime config changed'
  except Exception:
   restore();raise
  write(STATE,json.dumps({'phase':'backend-disabled','backendSha256':sha(APP),'preservedConfigHashes':before,'backupDatabaseValidated':True}))
 elif phase=='disable':
  assert sha(APP)==artifact,'Another backend release is present'
  state=json.loads(STATE.read_text());content=CONFIG.read_text();assert content.count('TURNSTILE_ENABLED=true')==1
  write(CONFIG,content.replace('TURNSTILE_ENABLED=true','TURNSTILE_ENABLED=false'));restart(False)
  write(STATE,json.dumps(dict(state,phase='backend-disabled')))
 elif phase=='enable':
  assert sha(APP)==artifact,'Another backend release is present'
  state=json.loads(STATE.read_text());assert state['phase']=='backend-disabled'
  before=preserve();content=CONFIG.read_text();assert content.count('TURNSTILE_ENABLED=false')==1
  write(CONFIG,content.replace('TURNSTILE_ENABLED=false','TURNSTILE_ENABLED=true'))
  try:restart(True)
  except Exception:
   write(CONFIG,content);restart(False);raise
  assert preserve()==before,'Unrelated runtime config changed'
  write(STATE,json.dumps(dict(state,phase='enabled')))
 elif phase=='rollback':restore()
 elif phase!='inspect':raise RuntimeError('Unknown rollout phase')
 state=json.loads(STATE.read_text()) if STATE.exists() else {}
 print(json.dumps({'phase':state.get('phase'),'backendSha256':sha(APP),'serviceActive':run(['systemctl','is-active','arenapulse-backend']).stdout.decode().strip(),'configurationMode':oct(CONFIG.stat().st_mode&0o777) if CONFIG.exists() else None,'backupDirectory':str(B),'backupDatabaseValidated':state.get('backupDatabaseValidated',False)}))
except Exception as e:
 print(json.dumps({'status':'FAIL','phase':phase,'error':str(e)}));raise SystemExit(1)
