'use strict';
const http=require('http'),fs=require('fs'),path=require('path');
const root=path.resolve(__dirname,'../hosting-public');
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.json':'application/json','.gif':'image/gif'};
const template=()=>fs.readFileSync(path.join(root,'index.html'),'utf8')
  .replace(/https:\/\/www.gstatic.com\/firebasejs\/10.8.0\//g,'/test-sdk/')
  .replace(/<link[^>]*https:\/\/fonts[^>]*>/g,'')
  .replace(/<script src="https:\/\/cdn\.jsdelivr[^>]*><\/script>/,'')
  .replace("if ('serviceWorker' in navigator)",'if (false)');
async function listen(){
 const libs={};
 await Promise.all(['app','database','auth'].map(async x=>{
  const n='firebase-'+x+'-compat.js';
  const file=await fetch('https://www.gstatic.com/firebasejs/10.8.0/'+n);
  if(!file.ok)throw Error('인증 SDK 준비 실패');
  libs['/test-sdk/'+n]=await file.text()
 }));
 const server=http.createServer((req,res)=>{
  const name=new URL(req.url,'http://localhost').pathname;
  const mode=path.resolve(root,'../tmp/region-verification/demo-release.json');
  const demo=fs.existsSync(mode)?JSON.parse(fs.readFileSync(mode,'utf8')):null;
  if(name==='/js/region-release.js'&&demo?.national){
    res.setHeader('Content-Type','text/javascript; charset=utf-8');res.end('window.ClubRelease='+JSON.stringify(demo));return
  }
  if(demo?.national&&/^\/national\/(index\.html|dashboard\.js|analysis\.js|insights\.js|clubs\.js|reports\.js|style\.css|comparison\.(js|css))$/.test(name)){
    res.setHeader('Content-Type',mime[path.extname(name)]+'; charset=utf-8');
    fs.createReadStream(path.resolve(root,'..','.'+name)).pipe(res);return
  }
  const file=path.resolve(root,'.'+(name==='/'?'/index.html':name));
  res.setHeader('Content-Type',(mime[path.extname(file)]||'application/octet-stream')+'; charset=utf-8');
  res.setHeader('Cache-Control','no-store');
  if(libs[name])return res.end(libs[name]);
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return}
  if(file===path.join(root,'index.html'))return res.end(template());
  if(file===path.join(root,'app.js')){
    const app=fs.readFileSync(file,'utf8').replace(/const firebaseConfig = \{[\s\S]*?\n\};/,
       "const firebaseConfig = {projectId:'demo-club',apiKey:'fake',authDomain:'demo-club.firebaseapp.com',databaseURL:'http://127.0.0.1:9000?ns=demo-club-default-rtdb'};")
      .replace('firebaseDb = firebase.database();',"firebaseDb = firebase.database();firebaseDb.useEmulator('127.0.0.1',9000);")
      .replace('firebaseAuth = firebase.auth();',"firebaseAuth = firebase.auth();firebaseAuth.useEmulator('http://127.0.0.1:9099',{disableWarnings:true});");
    if(!app.includes("projectId:'demo-club'")||!app.includes('useEmulator')){res.writeHead(500);res.end();return}
    return res.end(app)
  }
  fs.createReadStream(file).pipe(res)
 });
 await new Promise(resolve=>server.listen(4187,'127.0.0.1',resolve));
 return server
}
module.exports=listen;
if(require.main===module)listen().then(()=>console.log('검증용 웹 서버 http://127.0.0.1:4187'));
