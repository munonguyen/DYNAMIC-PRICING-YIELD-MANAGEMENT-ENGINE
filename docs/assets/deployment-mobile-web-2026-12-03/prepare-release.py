from pathlib import Path
from datetime import datetime
from zoneinfo import ZoneInfo
import concurrent.futures,hashlib,json,mimetypes,shutil,subprocess,tempfile
ROOT=Path.cwd();E=ROOT/'docs/assets/deployment-mobile-web-2026-12-03';BUCKET='arenapulse-online-fe-592229131176'
def aws(*args):
 r=subprocess.run(['aws',*map(str,args),'--output','json'],capture_output=True,text=True)
 if r.returncode:raise RuntimeError(r.stderr[-2000:])
 return json.loads(r.stdout) if r.stdout.strip() else {}
def digest(p,kind='sha256'):
 h=hashlib.new(kind)
 with open(p,'rb') as f:
  for x in iter(lambda:f.read(1024*1024),b''):h.update(x)
 return h.hexdigest()
qa=json.loads((ROOT/'docs/assets/mobile-web-2026-12-03/summary.json').read_text());assert qa['status']=='PASS'
for p,h in qa['sourceHashes'].items():assert digest(ROOT/p)==h,'Source changed since QA: '+p
assert digest(ROOT/'frontend/dist/index.html')==qa['builtIndexSha256'],'Build index changed since QA'
index_mtime=(ROOT/'frontend/dist/index.html').stat().st_mtime
for p in (ROOT/'frontend/src').rglob('*'):
 if p.is_file():assert p.stat().st_mtime<=index_mtime+1,'Source changed after build: '+str(p)
release='arena-mobile-web-'+datetime.now(ZoneInfo('Asia/Ho_Chi_Minh')).strftime('%Y%m%d-%H%M%S')
work=Path(tempfile.mkdtemp(prefix=release+'-',dir='/tmp'));(work/'backup').mkdir(mode=0o700)
shutil.copytree(ROOT/'frontend/dist',work/'dist')
objects=aws('s3api','list-objects-v2','--bucket',BUCKET,'--query','Contents[].{Key:Key,ETag:ETag,Size:Size}')
remote={x['Key']:x for x in objects}
head=aws('s3api','head-object','--bucket',BUCKET,'--key','index.html')
back=aws('s3api','get-object','--bucket',BUCKET,'--key','index.html',work/'backup/index.html')
assert back['ETag']==head['ETag'],'Index changed during backup'
(work/'backup/index-head.json').write_text(json.dumps(head,indent=2)+'\n')
planned=[]
for p in sorted((work/'dist').rglob('*')):
 if not p.is_file():continue
 key=p.relative_to(work/'dist').as_posix();sha=digest(p);md5=digest(p,'md5');old=remote.get(key)
 row={'key':key,'size':p.stat().st_size,'sha256':sha,'md5':md5,'oldETag':old.get('ETag') if old else None,'action':'reuse' if old and old['ETag'].strip('"')==md5 else 'upload'}
 if key=='index.html':row['action']='publish-index'
 elif old and key.startswith('assets/') and row['action']!='reuse':raise RuntimeError('Existing immutable asset differs: '+key)
 elif old and row['action']=='upload' and '-' in old['ETag']:
  tmp=work/'backup'/('compare-'+hashlib.sha256(key.encode()).hexdigest())
  aws('s3api','get-object','--bucket',BUCKET,'--key',key,tmp)
  if digest(tmp)==sha:row['action']='reuse'
  tmp.unlink()
 if key!='index.html' and not key.startswith('assets/') and row['action']=='upload' and old:
  target=work/'backup/static'/key;target.parent.mkdir(parents=True,exist_ok=True)
  info=aws('s3api','get-object','--bucket',BUCKET,'--key',key,target);assert info['ETag']==row['oldETag'];row['backup']=str(target)
  (target.parent/(target.name+'.metadata.json')).write_text(json.dumps(info,indent=2)+'\n')
 row['contentType']='application/javascript' if p.suffix=='.js' else 'text/css' if p.suffix=='.css' else mimetypes.guess_type(key)[0] or 'application/octet-stream'
 planned.append(row)
source={}
for base in ['frontend/src','frontend/public']:
 for p in sorted((ROOT/base).rglob('*')):
  if p.is_file():source[str(p.relative_to(ROOT))]=digest(p)
for name in ['frontend/index.html','frontend/package.json','frontend/package-lock.json','frontend/vite.config.ts']:
 p=ROOT/name
 if p.exists():source[name]=digest(p)
manifest={'release':release,'status':'prepared','preparedAt':datetime.now(ZoneInfo('Asia/Ho_Chi_Minh')).isoformat(),'bucket':BUCKET,'region':'ap-southeast-1','distribution':'E1CBOJA74ST4DL','origin':'https://arenapulse.online','workspace':str(work),'baselineIndex':{'etag':head['ETag'],'sha256':digest(work/'backup/index.html'),'metadata':head,'backup':str(work/'backup/index.html')},'sourceHashes':source,'artifacts':planned,'qaSummary':'docs/assets/mobile-web-2026-12-03/summary.json','scope':'S3 Web only; no backend/schema/native changes; no object deletion'}
(E/'release-manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n');(work/'release-manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'release':release,'workspace':str(work),'files':len(planned),'reuse':sum(x['action']=='reuse' for x in planned),'newAssets':[x['key'] for x in planned if x['action']=='upload' and x['key'].startswith('assets/')],'staticChanges':[x['key'] for x in planned if x['action']=='upload' and not x['key'].startswith('assets/')],'oldIndexETag':head['ETag'],'buildSHA256':digest(work/'dist/index.html')}))
