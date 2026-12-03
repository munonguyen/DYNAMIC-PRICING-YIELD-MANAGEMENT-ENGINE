#!/usr/bin/env python3
"""Run locally in a terminal. Never paste the Cloudflare token into chat."""
import getpass,os,re
from pathlib import Path
account=input('Cloudflare Account ID: ').strip()
if not re.fullmatch(r'[0-9a-fA-F]{32}',account):raise SystemExit('Expected the 32-character Account ID from your Cloudflare account dashboard.')
token=getpass.getpass('Cloudflare API token (Account / Turnstile / Edit; input hidden): ').strip()
if len(token)<20 or any(c.isspace() for c in token):raise SystemExit('Invalid token format; no file written.')
p=Path.home()/'.config/arenapulse/cloudflare-turnstile.env'
p.parent.mkdir(mode=0o700,parents=True,exist_ok=True);os.chmod(p.parent,0o700)
fd=os.open(p,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
with os.fdopen(fd,'w') as f:f.write('CLOUDFLARE_ACCOUNT_ID='+account+'\nCLOUDFLARE_API_TOKEN='+token+'\n')
token=None
print('Saved account access in a user-only file:',p)
print('Tell the agent that the file is ready. Do not send its contents in chat.')
