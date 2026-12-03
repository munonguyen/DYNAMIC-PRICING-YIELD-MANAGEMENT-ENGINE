from pathlib import Path
from datetime import datetime
from zoneinfo import ZoneInfo
from concurrent.futures import ThreadPoolExecutor,as_completed
import base64,hashlib,json,shutil,subprocess
E=Path('docs/assets/deployment-mobile-web-2026-12-03');mp=E/'release-manifest.json';m=json.loads(mp.read_text());work=Path(m['workspace']);bucket=m['bucket']
assert m['status']=='prepared','Read manifest before retrying a publication'
def now():return datetime.now(ZoneInfo('Asia/Ho_Chi_Minh')).isoformat()
def save():
 mp.write_text(json.dumps(m,ensure_ascii=False,indent=2)+'\n');(work/'release-manifest.json').write_text(mp.read_text())
def aws(*args):
 r=subprocess.run(['aws',*map(str,args),'--output','json'],capture_output=True,text=True,timeout=120)
 if r.returncode:raise RuntimeError(r.stderr[-2000:])
 return json.loads(r.stdout) if r.stdout.strip() else {}
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
# These public backups persist in the repository evidence directory, independent of /tmp.
backup=E/'rollback';backup.mkdir(mode=0o700,exist_ok=False)
shutil.copy2(work/'backup/index.html',backup/'index.html');shutil.copy2(work/'backup/index-head.json',backup/'index-head.json')
m['baselineIndex']['durableLocalBackup']=str(backup/'index.html');m['publicationStartedAt']=now();m['status']='uploading-assets';m['uploadedObjects']=[];save()
assert not [a for a in m['artifacts'] if a['action']=='upload' and not a['key'].startswith('assets/')],'Review unexpected static changes separately'
def upload(a):
 p=work/'dist'/a['key'];assert sha(p)==a['sha256']
 checksum=base64.b64encode(bytes.fromhex(a['sha256'])).decode()
 r=aws('s3api','put-object','--bucket',bucket,'--key',a['key'],'--body',p,'--content-type',a['contentType'],'--cache-control','public,max-age=31536000,immutable','--metadata',json.dumps({'sha256':a['sha256'],'release':m['release']}),'--checksum-algorithm','SHA256','--checksum-sha256',checksum,'--if-none-match','*')
 assert r.get('ChecksumSHA256')==checksum,'S3 upload checksum mismatch: '+a['key']
 return {'key':a['key'],'etag':r['ETag'],'sha256':a['sha256'],'checksumSHA256':r['ChecksumSHA256']}
try:
 jobs=[a for a in m['artifacts'] if a['action']=='upload']
 with ThreadPoolExecutor(max_workers=4) as pool:
  for f in as_completed([pool.submit(upload,a) for a in jobs]):m['uploadedObjects'].append(f.result());save()
 m['status']='assets-ready';save()
 current=aws('s3api','head-object','--bucket',bucket,'--key','index.html')
 assert current['ETag']==m['baselineIndex']['etag'],'Index changed during asset upload; publication stopped before replacing it'
 a=next(a for a in m['artifacts'] if a['key']=='index.html');p=work/'dist/index.html';assert sha(p)==a['sha256'];checksum=base64.b64encode(bytes.fromhex(a['sha256'])).decode()
 m['status']='publishing-index';save()
 r=aws('s3api','put-object','--bucket',bucket,'--key','index.html','--body',p,'--content-type','text/html; charset=utf-8','--cache-control','no-cache,no-store,must-revalidate','--metadata',json.dumps({'sha256':a['sha256'],'release':m['release']}),'--checksum-algorithm','SHA256','--checksum-sha256',checksum,'--if-match',m['baselineIndex']['etag'])
 assert r.get('ChecksumSHA256')==checksum
 m['publishedIndex']={'etag':r['ETag'],'sha256':a['sha256'],'publishedAt':now()};m['status']='index-published';save()
 batch={'Paths':{'Quantity':1,'Items':['/*']},'CallerReference':m['release']};bf=work/'invalidation.json';bf.write_text(json.dumps(batch))
 r=aws('cloudfront','create-invalidation','--distribution-id',m['distribution'],'--invalidation-batch','file://'+str(bf))
 m['invalidation']={'id':r['Invalidation']['Id'],'status':r['Invalidation']['Status'],'paths':['/*']};m['status']='awaiting-cdn';save()
 print(json.dumps({'status':m['status'],'uploaded':len(m['uploadedObjects']),'reused':sum(a['action']=='reuse' for a in m['artifacts']),'publishedIndex':m['publishedIndex'],'invalidation':m['invalidation'],'rollback':str(backup/'index.html')}))
except Exception as e:
 m['error']=str(e);m['failedAt']=now();save();raise
