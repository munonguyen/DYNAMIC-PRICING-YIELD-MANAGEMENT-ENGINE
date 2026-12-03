from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from zoneinfo import ZoneInfo
import hashlib,json,urllib.request
E=Path('docs/assets/deployment-mobile-web-2026-12-03');mp=E/'release-manifest.json';m=json.loads(mp.read_text());assert m['invalidation']['status']=='Completed','Wait for CloudFront invalidation before final public verification'
objects={x['key']:x for x in m['artifacts']};checks=[]
targets={m['origin']+'/'+a['key']:a['sha256'] for a in m['artifacts'] if a['key'].startswith('assets/') or a['key'] in ['index.html','privacy.html','terms.html','favicon.svg','apple-touch-icon.png']}
for route in ['/','/courts','/community','/rankings','/news','/schedule','/checkout','/account','/login','/portal/staff']:
 targets[m['origin']+route]=m['publishedIndex']['sha256']
for route,key in [('/privacy','privacy.html'),('/terms','terms.html')]:targets[m['origin']+route]=objects[key]['sha256']
targets['https://www.arenapulse.online/']=m['publishedIndex']['sha256']
def read_one(item):
 url,expected=item
 req=urllib.request.Request(url,headers={'Accept-Encoding':'identity','User-Agent':'ArenaPulse-release-verification/1.0'})
 with urllib.request.urlopen(req,timeout=45) as r:
  body=r.read();actual=hashlib.sha256(body).hexdigest()
  return {'url':url,'status':r.status,'sha256':actual,'expectedSha256':expected,'matched':actual==expected,'contentType':r.headers.get('Content-Type'),'cacheControl':r.headers.get('Cache-Control'),'bytes':len(body)}
with ThreadPoolExecutor(max_workers=6) as pool:
 for row in pool.map(read_one,targets.items()):checks.append(row)
api=[]
for path in ['/api/v1/payments/providers','/api/v1/sport-types','/api/v1/search/courts']:
 with urllib.request.urlopen(urllib.request.Request(m['origin']+path,headers={'Accept-Encoding':'identity'}),timeout=30) as r:
  data=json.loads(r.read());api.append({'path':path,'status':r.status,'jsonType':type(data).__name__,**({'providers':data} if path.endswith('/providers') else {})})
assert next(x for x in api if x['path'].endswith('/providers'))['providers']==['PAYOS']
passed=all(x['matched'] and x['status']==200 for x in checks) and all(x['status']==200 for x in api)
result={'status':'PASS' if passed else 'FAIL','verifiedAt':datetime.now(ZoneInfo('Asia/Ho_Chi_Minh')).isoformat(),'release':m['release'],'objects':checks,'publicApiReadChecks':api,'objectCount':len(checks),'scope':'Public GET verification only; no authentication, OTP, booking, payment or backend mutations'}
(E/'public-artifact-verification.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
assert passed,'Public artifact hash/status check failed'
print(json.dumps({'status':result['status'],'matchedObjects':len(checks),'apiReads':api,'indexSha256':m['publishedIndex']['sha256']}))
