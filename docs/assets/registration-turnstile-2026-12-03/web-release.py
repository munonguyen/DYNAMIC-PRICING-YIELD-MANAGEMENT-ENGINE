"""Guarded publication of the frozen Turnstile Web snapshot; no object deletion."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from zoneinfo import ZoneInfo
import os,sys,json,hashlib,base64,subprocess,mimetypes,urllib.request,tarfile
ROOT=Path.cwd();E=Path(os.environ.get('ARENA_TURNSTILE_RELEASE_EVIDENCE',str(ROOT/'docs/assets/deployment-turnstile-2026-12-03')));W=Path(json.loads((E/'working.json').read_text())['workspace'])
M=E/'release-manifest.json';BUCKET='arenapulse-online-fe-592229131176';CF='E1CBOJA74ST4DL';ORIGIN='https://arenapulse.online'
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def aws(*args,allow_missing=False):
 p=subprocess.run(['aws',*map(str,args),'--output','json'],capture_output=True,text=True)
 if p.returncode:
  if allow_missing and ('404' in p.stderr or 'Not Found' in p.stderr or 'NoSuchKey' in p.stderr):return None
  raise RuntimeError('AWS command failed: '+p.stderr[:450])
 return json.loads(p.stdout) if p.stdout.strip() else {}
def now():return datetime.now(ZoneInfo('Asia/Ho_Chi_Minh')).isoformat()
def save():M.write_text(json.dumps(d,indent=2)+'\n')
def head(key):return aws('s3api','head-object','--bucket',BUCKET,'--key',key,allow_missing=True)
def ctype(key):return mimetypes.guess_type(key)[0] or 'application/octet-stream'
def put(key,path,cache,guard):
 h=base64.b64encode(hashlib.sha256(path.read_bytes()).digest()).decode()
 return aws('s3api','put-object','--bucket',BUCKET,'--key',key,'--body',path,'--content-type',ctype(key),'--cache-control',cache,'--checksum-algorithm','SHA256','--checksum-sha256',h,*guard)
phase=sys.argv[1]
if phase=='prepare':
 assert not M.exists(),'A manifest already exists; inspect it before changing the release'
 (W/'backup').mkdir(exist_ok=True)
 meta=head('index.html');assert meta
 aws('s3api','get-object','--bucket',BUCKET,'--key','index.html','--if-match',meta['ETag'],W/'backup/index.html')
 (W/'backup/index-metadata.json').write_text(json.dumps(meta,indent=2))
 d={'release':'arena-registration-20261203-'+datetime.now(ZoneInfo('Asia/Ho_Chi_Minh')).strftime('%H%M%S'),'status':'prepared','preparedAt':now(),'workspace':str(W),'bucket':BUCKET,'distribution':CF,'baselineIndex':{'etag':meta['ETag'],'sha256':sha(W/'backup/index.html'),'metadata':meta},'indexSha256':sha(W/'frontend/dist/index.html'),'artifacts':{str(p.relative_to(W/'frontend/dist')):sha(p) for p in (W/'frontend/dist').rglob('*') if p.is_file()},'sourceHashes':{str(p.relative_to(W/'frontend')):sha(p) for folder in ['src','public'] for p in (W/'frontend'/folder).rglob('*') if p.is_file()},'staticBefore':{},'uploaded':[],'nativePublished':False}
 for key in ['auth/turnstile.html','auth/turnstile.js','auth/turnstile.css']:
  meta=head(key);d['staticBefore'][key]=meta
  if meta:
   dest=W/'backup'/key;dest.parent.mkdir(parents=True,exist_ok=True);aws('s3api','get-object','--bucket',BUCKET,'--key',key,'--if-match',meta['ETag'],dest)
 with tarfile.open(W/'frontend-rollback.tar.gz','w:gz') as t:t.add(W/'backup',arcname='frontend')
 save();print(json.dumps({'status':d['status'],'release':d['release'],'baselineIndex':d['baselineIndex']['etag'],'artifacts':len(d['artifacts'])}))
else:
 d=json.loads(M.read_text())
 if phase=='publish':
  assert d['status']=='prepared';assert head('index.html')['ETag']==d['baselineIndex']['etag'],'Another Web release changed index.html'
  def asset(key):
   path=W/'frontend/dist'/key;meta=head(key)
   if meta:
    dest=W/'existing-assets'/key;dest.parent.mkdir(parents=True,exist_ok=True)
    aws('s3api','get-object','--bucket',BUCKET,'--key',key,'--if-match',meta['ETag'],dest);assert sha(dest)==sha(path),'Immutable object collision: '+key
    return {'key':key,'action':'reused'}
   result=put(key,path,'public,max-age=31536000,immutable',['--if-none-match','*'])
   return {'key':key,'action':'uploaded','etag':result['ETag']}
  keys=sorted(k for k in d['artifacts'] if k.startswith('assets/'))
  with ThreadPoolExecutor(max_workers=6) as pool:d['uploaded']=list(pool.map(asset,keys))
  save()
  for key,old in d['staticBefore'].items():
   result=put(key,W/'frontend/dist'/key,'no-cache,no-store,must-revalidate',['--if-match',old['ETag']] if old else ['--if-none-match','*']);d['uploaded'].append({'key':key,'action':'uploaded','etag':result['ETag']});save()
  result=put('index.html',W/'frontend/dist/index.html','no-cache,no-store,must-revalidate',['--if-match',d['baselineIndex']['etag']]);d.update(status='published',publishedAt=now(),publishedIndexETag=result['ETag']);save()
  invalidation=aws('cloudfront','create-invalidation','--distribution-id',CF,'--paths','/*');id=invalidation['Invalidation']['Id'];d['invalidation']={'id':id,'status':'InProgress'};save()
  aws('cloudfront','wait','invalidation-completed','--distribution-id',CF,'--id',id);d['invalidation']['status']='Completed';save()
  print(json.dumps({'status':d['status'],'uploaded':sum(x['action']=='uploaded' for x in d['uploaded']),'reused':sum(x['action']=='reused' for x in d['uploaded']),'invalidation':id}))
 elif phase=='verify':
  def verify(key):
   url=ORIGIN+'/'+key
   with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'ArenaPulse-release-verification/1.0'}),timeout=25) as r:data=r.read();status=r.status;content=r.headers.get('Content-Type','')
   assert status==200 and hashlib.sha256(data).hexdigest()==d['artifacts'][key],'Public artifact mismatch: '+key
   return {'path':key,'status':status,'sha256':hashlib.sha256(data).hexdigest(),'contentType':content}
  keys=['index.html',*sorted(k for k in d['artifacts'] if k.startswith('assets/')),*d['staticBefore']]
  with ThreadPoolExecutor(max_workers=8) as pool:checks=list(pool.map(verify,keys))
  (E/'public-artifact-verification.json').write_text(json.dumps(checks,indent=2)+'\n');d.update(status='web-verified',publicArtifacts=len(checks),verifiedAt=now());save();print(json.dumps({'status':d['status'],'matched':len(checks)}))
 elif phase=='rollback':
  current=head('index.html');assert current['ETag']==d['publishedIndexETag'],'Another Web release is present; refusing rollback overwrite'
  result=put('index.html',W/'backup/index.html',d['baselineIndex']['metadata'].get('CacheControl','no-cache,no-store,must-revalidate'),['--if-match',current['ETag']]);d.update(status='rolled-back',rollbackIndexETag=result['ETag']);save()
  invalidation=aws('cloudfront','create-invalidation','--distribution-id',CF,'--paths','/*');id=invalidation['Invalidation']['Id'];aws('cloudfront','wait','invalidation-completed','--distribution-id',CF,'--id',id);print(json.dumps({'status':'rolled-back','invalidation':id}))
 else:raise SystemExit('Unknown phase')
