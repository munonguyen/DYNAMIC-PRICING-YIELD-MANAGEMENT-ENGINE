"""Registration-only rollout. Existing secrets/providers are never copied or printed."""
from pathlib import Path
import os,sys,json,hashlib,subprocess,fcntl,time,urllib.request
phase,release,baseline,artifact=sys.argv[1:5]
assert release.startswith('arena-registration-20261203-') and '/' not in release
ROOT=Path('/opt/arenapulse');APP=ROOT/'app.jar';CONFIG=ROOT/'config/turnstile.env'
D=ROOT/'releases'/release;B=D/'backup';STAGE=Path('/tmp')/release;STATE=D/'state.json'
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def run(args):return subprocess.run(args,check=True,capture_output=True)
def write(p,data,mode=0o600):
 p.parent.mkdir(parents=True,exist_ok=True);tmp=p.with_name(p.name+'.registration-tmp')
 fd=os.open(tmp,os.O_WRONLY|os.O_CREAT|os.O_TRUNC,mode)
 with os.fdopen(fd,'wb') as f:f.write(data if isinstance(data,bytes) else data.encode())
 os.chmod(tmp,mode);os.replace(tmp,p)
def policy():
 with urllib.request.urlopen('http://127.0.0.1:8085/api/v1/auth/turnstile/config',timeout=5) as response:return json.load(response)
def restart(registration):
 run(['systemctl','restart','arenapulse-backend'])
 for _ in range(120):
  try:
   p=policy()
   if p['enabled'] is True and p.get('registrationEnabled',False) is registration:return p
  except Exception:pass
  time.sleep(1)
 raise RuntimeError('Backend readiness failed; inspect protected server log')
def preserved():
 files=[ROOT/'.env',ROOT/'google-oauth.env',ROOT/'config/payos.env',ROOT/'config/speedsms.env',ROOT/'config/brevo.env',Path('/etc/systemd/system/arenapulse-backend.service.d/zz-turnstile.conf')]
 return {str(p):sha(p) for p in files if p.is_file()}
def restore():
 assert sha(APP) in [baseline,artifact],'Newer backend exists; refusing rollback overwrite'
 write(APP,(B/'app.jar').read_bytes(),0o644);write(CONFIG,(B/'turnstile.env').read_bytes());restart(False)
lock=open('/var/lock/arenapulse-deploy.lock','a');fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
if phase=='install':
 assert sha(APP)==baseline,'Production baseline changed'
 assert sha(STAGE/'release-backend.jar')==artifact,'Uploaded artifact checksum mismatch'
 assert not D.exists(),'Release directory already exists; inspect before retrying'
 assert policy()['enabled'] is True,'Login protection baseline changed'
 before=preserved();D.mkdir(mode=0o700,parents=True);B.mkdir(mode=0o700)
 write(B/'app.jar',APP.read_bytes());write(B/'turnstile.env',CONFIG.read_bytes());write(B/'config-hashes.json',json.dumps(before))
 info=json.loads(run(['docker','inspect','yield_engine_postgres']).stdout)[0]
 env=dict(x.split('=',1) for x in info['Config']['Env'] if '=' in x)
 with (B/'database.dump').open('wb') as f:subprocess.run(['docker','exec','yield_engine_postgres','pg_dump','-U',env.get('POSTGRES_USER','postgres'),'-d',env.get('POSTGRES_DB',env.get('POSTGRES_USER','postgres')),'-Fc'],stdout=f,stderr=subprocess.PIPE,check=True)
 os.chmod(B/'database.dump',0o600)
 with (B/'database.dump').open('rb') as f:subprocess.run(['docker','exec','-i','yield_engine_postgres','pg_restore','--list'],stdin=f,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE,check=True)
 assert run(['docker','exec','arenapulse_turnstile_redis','redis-cli','PING']).stdout.strip()==b'PONG'
 content=CONFIG.read_text();lines=[line for line in content.splitlines() if not line.startswith('TURNSTILE_REGISTRATION_ENABLED=')]
 try:
  write(CONFIG,'\n'.join(lines)+'\nTURNSTILE_REGISTRATION_ENABLED=false\n')
  write(APP,(STAGE/'release-backend.jar').read_bytes(),0o644);restart(False)
  assert preserved()==before,'Unrelated runtime configuration changed'
 except Exception:restore();raise
 write(STATE,json.dumps({'phase':'registration-disabled','backendSha256':sha(APP),'preservedConfigHashes':before,'backupDatabaseValidated':True}))
elif phase=='enable':
 assert sha(APP)==artifact,'Another backend release is present'
 state=json.loads(STATE.read_text());assert state['phase']=='registration-disabled'
 content=CONFIG.read_text();assert content.count('TURNSTILE_REGISTRATION_ENABLED=false')==1
 try:
  write(CONFIG,content.replace('TURNSTILE_REGISTRATION_ENABLED=false','TURNSTILE_REGISTRATION_ENABLED=true'));restart(True)
  assert preserved()==state['preservedConfigHashes'],'Unrelated runtime configuration changed'
 except Exception:write(CONFIG,content);restart(False);raise
 write(STATE,json.dumps(dict(state,phase='registration-enabled')))
elif phase=='rollback':restore()
elif phase!='inspect':raise RuntimeError('Unsupported rollout phase')
state=json.loads(STATE.read_text())
print(json.dumps({'phase':state['phase'],'backendSha256':sha(APP),'serviceActive':run(['systemctl','is-active','arenapulse-backend']).stdout.decode().strip(),'configurationMode':oct(CONFIG.stat().st_mode&0o777),'policy':{k:v for k,v in policy().items() if k!='siteKey'},'backupDirectory':str(B),'backupDatabaseValidated':state['backupDatabaseValidated'],'unrelatedConfigurationPreserved':preserved()==state['preservedConfigHashes']}))
