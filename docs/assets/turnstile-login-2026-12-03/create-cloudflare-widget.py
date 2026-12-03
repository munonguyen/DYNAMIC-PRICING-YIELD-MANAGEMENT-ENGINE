#!/usr/bin/env python3
"""Create the authorized ArenaPulse widget; keep every secret out of stdout/argv/repository.
Run only after configure-cloudflare-access.py has written private account authorization.
"""
from pathlib import Path
import json,os,re,stat,urllib.error,urllib.request
API='https://api.cloudflare.com/client/v4'
NAME='ArenaPulse Login'
DOMAINS=['arenapulse.online','www.arenapulse.online']
class SetupError(Exception):pass
class NoRedirect(urllib.request.HTTPRedirectHandler):
 def redirect_request(self,*args,**kwargs):return None

def load_access(path):
 info=path.stat()
 if info.st_uid!=os.getuid() or stat.S_IMODE(info.st_mode)&0o077:raise SetupError('Cloudflare access file must belong to you and have mode600.')
 values={}
 for line in path.read_text().splitlines():
  if line.strip() and not line.lstrip().startswith('#'):
   key,sep,value=line.partition('=')
   if not sep or key not in {'CLOUDFLARE_ACCOUNT_ID','CLOUDFLARE_API_TOKEN'}:raise SetupError('Unexpected Cloudflare access file format.')
   values[key]=value.strip()
 account=values.get('CLOUDFLARE_ACCOUNT_ID','');token=values.get('CLOUDFLARE_API_TOKEN','')
 if not re.fullmatch(r'[0-9a-fA-F]{32}',account) or len(token)<20 or any(c.isspace() for c in token):raise SetupError('Account ID or API token is missing/invalid.')
 return account,token

def call(opener,token,path,method='GET',body=None):
 request=urllib.request.Request(API+path,method=method,headers={'Authorization':'Bearer '+token,'Content-Type':'application/json','Accept':'application/json'},data=None if body is None else json.dumps(body).encode())
 try:
  with opener.open(request,timeout=30) as response:result=json.load(response)
 except urllib.error.HTTPError as e:raise SetupError('Cloudflare API HTTP '+str(e.code)+'. Check Account / Turnstile / Edit for the selected account.') from None
 except (OSError,ValueError):raise SetupError('Cloudflare API network/response failure. Inspect your dashboard before retrying any create operation.') from None
 if result.get('success') is not True:raise SetupError('Cloudflare rejected the request. Inspect the account/dashboard; no response containing secrets is printed.')
 return result

def main():
 access=Path.home()/'.config/arenapulse/cloudflare-turnstile.env';destination=Path.home()/'.config/arenapulse/turnstile.env'
 if not access.is_file():raise SetupError('Private Cloudflare authorization is missing. Run configure-cloudflare-access.py locally; never paste tokens in chat.')
 if destination.exists():raise SetupError('Protected Turnstile configuration already exists; refusing to overwrite it or create another widget.')
 account,token=load_access(access);opener=urllib.request.build_opener(NoRedirect());path='/accounts/'+account+'/challenges/widgets'
 existing=call(opener,token,path).get('result',[])
 if not isinstance(existing,list):raise SetupError('Unexpected widget-list response; no widget created.')
 if any(w.get('name')==NAME for w in existing):raise SetupError('An ArenaPulse Login widget already exists. Review/reuse it rather than creating a duplicate.')
 result=call(opener,token,path,'POST',{'name':NAME,'domains':DOMAINS,'mode':'managed','clearance_level':'no_clearance'}).get('result',{})
 sitekey=result.get('sitekey','');secret=result.get('secret','')
 if not isinstance(sitekey,str) or not isinstance(secret,str) or not re.fullmatch(r'[A-Za-z0-9_-]{10,200}',sitekey) or not re.fullmatch(r'[A-Za-z0-9_-]{10,200}',secret):
  raise SetupError('Widget creation returned unexpected key material. Inspect the dashboard before retrying; no secrets printed.')
 if result.get('mode')!='managed' or set(result.get('domains',[]))!=set(DOMAINS) or result.get('clearance_level','no_clearance')!='no_clearance':
  raise SetupError('Widget settings differ from the authorized settings. Inspect the new widget before continuing.')
 destination.parent.mkdir(mode=0o700,parents=True,exist_ok=True);os.chmod(destination.parent,0o700)
 fd=os.open(destination,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
 content='TURNSTILE_ENABLED=false\nTURNSTILE_SITE_KEY='+sitekey+'\nTURNSTILE_SECRET_KEY='+secret+'\nTURNSTILE_ALLOWED_HOSTNAMES='+','.join(DOMAINS)+'\nTURNSTILE_PUBLIC_BASE_URL=https://arenapulse.online\nTURNSTILE_TIMEOUT_MS=5000\nTURNSTILE_STATE_STORE=redis\n'
 with os.fdopen(fd,'w') as f:f.write(content)
 secret=None;token=None;content=None
 audit={'status':'widget-created-not-enabled','name':NAME,'siteKey':sitekey,'accountId':account,'domains':DOMAINS,'mode':'managed','clearanceLevel':'no_clearance','protectedConfiguration':str(destination),'productionEnabled':False}
 Path('docs/assets/turnstile-login-2026-12-03/widget-setup.json').write_text(json.dumps(audit,indent=2)+'\n')
 print(json.dumps(audit))
if __name__=='__main__':
 try:main()
 except (SetupError,FileExistsError,FileNotFoundError) as e:print(json.dumps({'status':'blocked','reason':str(e)}));raise SystemExit(2)
