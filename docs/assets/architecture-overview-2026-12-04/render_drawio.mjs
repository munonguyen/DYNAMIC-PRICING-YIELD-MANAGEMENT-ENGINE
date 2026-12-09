/** Export native models with the same Draw.io engine shipped by VS Code Draw.io Integration. */
import { readFile, writeFile, mkdtemp, symlink, rm, glob } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
const out=dirname(fileURLToPath(import.meta.url));
const home=process.env.HOME;
const extCandidates=[]; for await (const p of glob(join(home,'.vscode/extensions/hediet.vscode-drawio-*/drawio/src/main/webapp'))) extCandidates.push(p);
extCandidates.sort();
const extension=process.env.ARENA_DRAWIO_WEBAPP || extCandidates.at(-1);
if(!extension) throw Error('An installed VS Code Draw.io Integration extension is required for local exports.');
const candidates=[]; for await (const p of glob(join(home,'.npm/_npx/*/node_modules/playwright/index.mjs'))) candidates.push(p);
if(!candidates.length) throw Error('A cached Playwright installation is required for local exports.');
const {chromium}=await import(pathToFileURL(candidates[0]).href);
const work=await mkdtemp(join(tmpdir(),'arena-drawio-export-'));
let server,browser;
const metadata=[];
try {
 for(const name of ['viewer-static.min.js','stencils.min.js']) await symlink(join(extension,'js',name),join(work,name));
 await writeFile(join(work,'index.html'),'<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#fff;color-scheme:light}#graph{width:1600px;height:1300px;position:relative}</style><script>window.mxBasePath=".";window.urlParams={};</script><script src="viewer-static.min.js"></script><script src="stencils.min.js"></script><div id="graph"></div>');
 server=spawn('python3',['-u','-c','import http.server,os;os.chdir('+JSON.stringify(work)+');s=http.server.ThreadingHTTPServer(("127.0.0.1",0),http.server.SimpleHTTPRequestHandler);print(s.server_port,flush=True);s.serve_forever()'],{stdio:['ignore','pipe','ignore']});
 const port=await new Promise((resolve,reject)=>{server.stdout.once('data',v=>resolve(Number(String(v).trim())));server.once('error',reject);});
 browser=await chromium.launch({headless:true,executablePath:process.env.ARENA_CHROMIUM || join(home,'Library/Caches/ms-playwright/chromium-1200/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing')});
 const page=await browser.newPage({viewport:{width:1600,height:1300},deviceScaleFactor:2,colorScheme:'light'});
 for(const key of ['system-architecture','aws-deployment','aws-organization']) {
  await page.goto('http://127.0.0.1:'+port+'/index.html');
  const xml=await readFile(join(out,key+'.xml'),'utf8');
  const exported=await page.evaluate(xml=>{
   mxStencilRegistry.getStencil('mxgraph.aws4.cloudfront');
   const graph=new Graph(document.getElementById('graph'));graph.setEnabled(false);graph.setHtmlLabels(false);
   const doc=mxUtils.parseXml(xml);new mxCodec(doc).decode(doc.documentElement,graph.getModel());graph.refresh();
   const invalid=[];const model=graph.getModel();
   for(const cell of Object.values(model.cells)) {
    for(const key of ['resIcon','shape']) {const m=(cell.style||'').match(new RegExp('(?:^|;)'+key+'=(mxgraph\\.aws4\\.[^;]+)'));
     if(m&&!mxStencilRegistry.getStencil(m[1])&&!mxCellRenderer.defaultShapes[m[1]])invalid.push(m[1]);}
   }
   if(invalid.length)throw Error('Missing installed stencils: '+invalid.join(','));
   const svg=graph.getSvg('#FFFFFF',1,20);svg.style.colorScheme='light';
   return {svg:svg.outerHTML,width:parseFloat(svg.getAttribute('width')),height:parseFloat(svg.getAttribute('height')),vertices:Object.values(model.cells).filter(c=>c.vertex).length,edges:Object.values(model.cells).filter(c=>c.edge).length,awsStencilCount:Object.keys(mxStencilRegistry.stencils).filter(n=>n.startsWith('mxgraph.aws4.')).length};
  },xml);
  await writeFile(join(out,key+'.svg'),exported.svg);
  await page.setViewportSize({width:Math.ceil(exported.width)+40,height:Math.ceil(exported.height)+40});
  await page.setContent('<!doctype html><style>body{margin:0;background:white;color-scheme:light}</style>'+exported.svg);
  await page.screenshot({path:join(out,key+'.png'),clip:{x:0,y:0,width:exported.width,height:exported.height}});
  metadata.push({name:key,...Object.fromEntries(Object.entries(exported).filter(([k])=>k!=='svg')),renderer:'Installed Draw.io Integration viewer-static + stencils.min.js',pngScale:2});
 }
 // Export GitHub-ready light & dark transparent PNG logos from arenapulse-logo.svg
 const logoSvg=await readFile(join(out,'arenapulse-logo.svg'),'utf8');
 await page.setViewportSize({width:500,height:120});
 await page.setContent('<!doctype html><style>html,body{margin:0;background:transparent}</style>'+logoSvg);
 await page.screenshot({path:join(out,'arenapulse-logo-light.png'),omitBackground:true,clip:{x:0,y:0,width:464,height:88}});
 const darkLogoSvg=logoSvg.replaceAll('#16422C','#F8FAFC');
 await page.setContent('<!doctype html><style>html,body{margin:0;background:transparent}</style>'+darkLogoSvg);
 await page.screenshot({path:join(out,'arenapulse-logo-dark.png'),omitBackground:true,clip:{x:0,y:0,width:464,height:88}});
 await writeFile(join(out,'export-manifest.json'),JSON.stringify(metadata,null,2)+'\n');
 console.log(JSON.stringify(metadata));
} finally {await browser?.close();server?.kill('SIGTERM');await rm(work,{recursive:true,force:true});}
