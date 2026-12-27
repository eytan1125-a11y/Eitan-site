import assert from 'node:assert'; import {S,B,jwt,server,PORT} from './mock.mjs'; await new Promise(r=>server.listen(PORT,r));
const F=B+'/functions/v1/drive/',c=async(a,b,who='dana@x.co',o={})=>{const r=await fetch(F+a,{method:b?'POST':'GET',headers:who?{authorization:'Bearer '+jwt(who)}:{},body:b?JSON.stringify(b):undefined,redirect:'manual',...o});return[r.status,await r.json().catch(()=>null),r]};
let r; const P='inbox/2026_a/001.jpg';
assert.equal((await c('status',0,null))[0],401); assert.equal((await c('status',0,'evil@x.co'))[0],403);
assert.deepEqual((await c('status'))[1],{connected:false,reason:'not_connected'});
assert.equal((await c('start',{path:P,size:5,type:'image/jpeg'}))[0],503);
assert.equal((await c('connect',{}))[0],403);
const u=new URL((await c('connect',{},'admin@x.co'))[1].url); assert.equal(u.searchParams.get('redirect_uri'),F+'callback');
r=await c('callback?code=x&state=bad'); assert.match(r[2].headers.get('location'),/failed/); assert.equal(S.conn.refresh_token,null);
r=await c('callback?code=x&state='+u.searchParams.get('state')); assert.match(r[2].headers.get('location'),/drive=ok/); assert.equal(S.conn.folder_id,'folder1');
assert.equal((await c('status'))[1].connected,true); assert.equal((await c('status'))[1].used,undefined);
for(const p of ['x/../a.jpg','inbox/a/../../b.jpg','archive/a/b.jpg'])assert.equal((await c('start',{path:p,size:5}))[0],400);
assert.equal((await c('start',{path:P,size:301*2**20}))[0],413);
r=(await c('start',{path:P,size:5,type:'audio/webm;codecs=opus'}))[1];
assert.equal((await c('finish',{path:P}))[0],409);                       // לא הועלה
assert.equal((await c('finish',{path:P},'admin@x.co'))[0],404);          // לא שלו
await fetch(r.url,{method:'PUT',body:'hello'}); assert.equal((await c('finish',{path:P}))[0],200);
assert.deepEqual((await c('start',{path:P,size:5}))[1],{done:true}); assert.equal((await c('start',{path:P,size:5},'admin@x.co'))[0],409);
assert.deepEqual((await c('sign',{paths:[P]}))[1].urls,{});              // עוד לא רשום בארכיון
S.items.push({path:P,status:'approved'}); let l=(await c('sign',{paths:[P]}))[1].urls[P]; assert.ok(l);
assert.equal((await c('sign',{paths:[P]}))[1].urls[P],l);
S.items[0].status='hidden'; assert.deepEqual((await c('sign',{paths:[P]}))[1].urls,{}); assert.ok((await c('sign',{paths:[P]},'admin@x.co'))[1].urls[P]);
assert.equal((await c('sign',{paths:[P]},null))[0],401);
r=await fetch(l); assert.equal(await r.text(),'hello'); assert.match(r.headers.get('cache-control'),/private/);
r=await fetch(l,{headers:{range:'bytes=1-2'}}); assert.equal(r.status,206); assert.equal(await r.text(),'el'); assert.equal(r.headers.get('content-range'),'bytes 1-2/5');
r=await fetch(l,{headers:{range:'bytes=-2'}}); assert.equal(await r.text(),'lo'); assert.equal((await fetch(l,{headers:{range:'bytes=9-'}})).status,416);
const [bd,sg]=l.split('/').pop().split('.'); const st=u.searchParams.get('state');
for(const t of [bd+'.AAAA',bd,'x.y',Buffer.from('{"i":"zz","t":"a/b","s":1,"e":9999999999}').toString('base64url')+'.'+sg,st])assert.equal((await fetch(F+'file/'+t)).status,403);
S.items.push({path:'inbox/old/1.jpg',status:'approved'}); assert.equal((await c('start',{path:'inbox/old/1.jpg',size:5}))[0],409); // חטיפת קובץ קיים
S.storage.set('inbox/old/1.jpg',{b:Buffer.from('legacy'),t:'image/jpeg'}); assert.equal((await c('migrate',{}))[0],403);
assert.deepEqual((await c('migrate',{},'admin@x.co'))[1],{left:0}); l=(await c('sign',{paths:['inbox/old/1.jpg']}))[1].urls['inbox/old/1.jpg']; assert.equal(await(await fetch(l)).text(),'legacy'); assert.equal(S.storage.size,1);
// יישובים: כל אחד רק אצלו, ולכל אחד תיקייה משלו
const A='inbox/alef__s_1/001.jpg',Z='inbox/bet__s_1/001.jpg',up=async(p,w)=>{const x=await c('start',{path:p,size:2,type:'image/jpeg'},w);if(x[0]!==200)return x[0];await fetch(x[1].url,{method:'PUT',body:'hi'});return(await c('finish',{path:p},w))[0]};
assert.equal((await c('status?site=alef',0,'ana@x.co'))[1].connected,true); assert.equal((await c('status?site=bet',0,'ana@x.co'))[0],403); assert.equal((await c('status',0,'ana@x.co'))[0],403); assert.equal((await c('status?site=a%26b',0,'ana@x.co'))[0],400);
assert.equal(await up(A,'ana@x.co'),200); assert.equal(await up(Z,'ana@x.co'),403); assert.equal(await up('inbox/s_9/001.jpg','ana@x.co'),403); assert.equal(await up(A,'dana@x.co'),403); assert.equal(await up(Z,'ben@x.co'),200);
assert.equal(await up('inbox/alef__s_2/001.jpg','ana@x.co'),200); const par=p=>S.sess.get(S.files.find(f=>f.path===p).drive_id).parents[0];
assert.equal(par(P),'folder1'); assert.equal(par(A),'folder2'); assert.equal(par(Z),'folder3'); assert.equal(par('inbox/alef__s_2/001.jpg'),'folder2');
S.siteItems.push({path:A},{path:Z}); assert.deepEqual(Object.keys((await c('sign',{paths:[P,A,Z]},'ana@x.co'))[1].urls),[A]); assert.deepEqual((await c('sign',{paths:[A,Z]}))[1].urls,{});
S.siteItems.push({path:'inbox/alef__old/1.jpg'}); assert.equal((await c('start',{path:'inbox/alef__old/1.jpg',size:2},'ana@x.co'))[0],409);
S.storage.set('inbox/alef__old/1.jpg',{b:Buffer.from('old'),t:'image/jpeg'}); assert.deepEqual((await c('migrate',{},'admin@x.co'))[1],{left:0}); assert.equal(par('inbox/alef__old/1.jpg'),'folder2');
S.usage=14.5*2**30; assert.equal((await c('status'))[1].reason,'full'); assert.equal((await c('start',{path:'inbox/b/1.jpg',size:5}))[0],507);
console.log('api ok'); process.exit(0);
