import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import { makeHandler } from '../core.js';
export const PORT=8788, B='http://localhost:'+PORT;
export const S={conn:{id:1,refresh_token:null,folder_id:null,sign_key:'k'.repeat(64)},files:[],items:[],siteItems:[],sites:{alef:{name:'ארכיון אלף',drive_folder_id:null},bet:{name:'ארכיון בית',drive_folder_id:null}},folders:0,storage:new Map(),drive:new Map(),sess:new Map(),usage:2e9,dead:false,lost:false,log:[]};
const jwt=e=>'h.'+Buffer.from(JSON.stringify({email:e})).toString('base64url')+'.s';export{jwt};
const who=a=>{try{return JSON.parse(Buffer.from(a.split('.')[1],'base64url')).email}catch{return null}};
const members={'admin@x.co':1,'dana@x.co':0};
const siteMembers={'ana@x.co':'alef','ben@x.co':'bet'},siteOf=p=>/^inbox\/([a-z][a-z0-9-]{1,30})__/.exec(p)?.[1];
const inSite=(e,s)=>!!members[e]||siteMembers[e]===s;
const visible=(e,p)=>siteOf(p)?inSite(e,siteOf(p))&&(!!members[e]||S.siteItems.some(i=>i.path===p||i.voice===p)):e in members&&(members[e]||S.items.some(i=>i.status==='approved'&&(i.path===p||i.voice===p)));
const J=(o,s=200,h={})=>new Response(JSON.stringify(o),{status:s,headers:{'content-type':'application/json',...h}});
const pending=()=>[...S.storage].filter(([k])=>!S.files.some(f=>f.path===k&&f.ready)).map(([k,v])=>({path:k,type:v.t,size:v.b.length}));
async function gfetch(u,o={}){ // Google + service-role DB
  u=new URL(u);const q=u.searchParams;S.log.push((o.method||'GET')+' '+u.host+u.pathname);
  if(u.host==='oauth2.googleapis.com'){ if(S.dead)return J({error:'invalid_grant'},400);
    return J(o.body.get('grant_type')==='refresh_token'?{access_token:'at',expires_in:3599}:{access_token:'at',refresh_token:'rt',scope:'https://www.googleapis.com/auth/drive.file'})}
  if(u.host==='www.googleapis.com'){ const h=new Headers(o.headers); if(S.dead||h.get('authorization')!=='Bearer at')return J({},401);
    const p=u.pathname;
    if(p.endsWith('/about'))return J({storageQuota:{limit:String(15*2**30),usage:String(S.usage)}});
    if(p.endsWith('/generateIds'))return J({ids:['id'+Math.random().toString(36).slice(2)]});
    if(p.startsWith('/upload')){const b=JSON.parse(o.body);S.sess.set(b.id,{...b,origin:h.get('origin'),len:+h.get('x-upload-content-length')});return new Response('{}',{headers:{location:B+'/gup/'+b.id}})}
    if(p.endsWith('/files')&&o.method==='POST')return J({id:'folder'+(++S.folders)});
    const id=p.split('/').pop(),f=S.drive.get(id); if(/^folder/.test(id))return J({id,trashed:false}); if(!f)return J({},404);
    if(q.get('alt')==='media'){const m=/bytes=(\d+)-(\d+)/.exec(h.get('range')||'');return new Response(m?f.b.subarray(+m[1],+m[2]+1):f.b,{status:m?206:200})}
    return J({size:String(f.b.length),trashed:false})}
  if(u.pathname.startsWith('/gup/'))return fetch(u,{...o});
  const so=/^\/storage\/v1\/object\/(archive|sites)\/(.+)/.exec(u.pathname);if(so){const f=S.storage.get(decodeURIComponent(so[2]));return (siteOf(so[2])?'sites':'archive')===so[1]?new Response(f.b):J({},404)}
  return rest(u,o.method||'GET',new Headers(o.headers),o.body?JSON.parse(o.body):null)}
function rest(u,m,h,b){const p=u.pathname.replace('/rest/v1/',''),q=u.searchParams,eq=k=>q.get(k)?.replace(/^eq\./,'');
  const svc=h.get('apikey')==='sec',e=who(h.get('authorization')||'');
  if(p==='rpc/whoami')return e?J({email:e,member:e in members,admin:!!members[e]}):J({},401);
  if(p==='rpc/site_whoami')return e?J({email:e,member:inSite(e,b.p_site),admin:!!members[e]}):J({},401);
  if(p==='rpc/archive_visible_paths')return J(b.paths.filter(x=>visible(e,x)));
  if(p==='archive_items'&&!svc){if(m==='POST'){for(const r of [].concat(b))if(!S.items.some(i=>i.path===r.path))S.items.push({status:'approved',...r});return new Response(null,{status:201})}
    return J(S.items.filter(i=>i.status==='approved'))}
  if(!svc)return J([]);
  if(p==='rpc/archive_not_in_drive')return J(pending());
  if(p==='rpc/archive_drive_lookup')return J(S.files.filter(f=>f.ready&&b.paths.includes(f.path)));
  if(p==='sites'){if(m==='PATCH'){for(const k in S.sites)if(!q.get('slug')||eq('slug')===k)Object.assign(S.sites[k],b);return new Response(null,{status:204})}const x=S.sites[eq('slug')];return J(x?[x]:[])}
  if(p==='site_items'){const x=/path\.eq\.([^,]+)/.exec(q.get('or'))[1];return J(S.siteItems.filter(i=>i.path===x||i.voice===x))}
  if(p==='archive_items'){const x=/path\.eq\.([^,]+)/.exec(q.get('or'))[1];return J(S.items.filter(i=>i.path===x||i.voice===x))}
  if(p==='archive_drive_conn'){if(m==='PATCH'){Object.assign(S.conn,b);return new Response(null,{status:204})}return J([S.conn])}
  if(p==='archive_drive_files'){if(m==='POST'){const i=S.files.findIndex(f=>f.path===b.path);i<0?S.files.push(b):Object.assign(S.files[i],b);return new Response(null,{status:201})}
    const l=S.files.filter(f=>(!eq('path')||f.path===eq('path'))&&(!q.get('ready')||f.ready));if(m==='PATCH'){l.forEach(f=>Object.assign(f,b));return new Response(null,{status:204})}return J(l)}
  return J({},404)}
export const handle=makeHandler({url:B,secretKey:'sec',publicKey:'pub',clientId:'cid',clientSecret:'cs',siteUrl:B},gfetch);
const root=new URL('../../../../mitzpe-shai-archive',import.meta.url).pathname,T={'.html':'text/html','.js':'text/javascript','.css':'text/css','.jpg':'image/jpeg'};
export const server=http.createServer(async(q,r)=>{const ch=[];for await(const c of q)ch.push(c);const body=Buffer.concat(ch),u=new URL(q.url,B);
  const cors={'access-control-allow-origin':'*','access-control-allow-headers':'*, authorization','access-control-allow-methods':'*'};
  const out=async(x,extra={})=>{r.writeHead(x.status,{...Object.fromEntries(x.headers),...extra});r.end(Buffer.from(await x.arrayBuffer()))};
  if(u.pathname.startsWith('/functions/v1/drive'))return out(await handle(new Request(u,{method:q.method,headers:q.headers,body:body.length?body:undefined})));
  if(q.method==='OPTIONS'){r.writeHead(204,cors);return r.end()}
  if(u.pathname.startsWith('/gup/')){const s=S.sess.get(u.pathname.slice(5));if(body.length!==s.len){r.writeHead(400,cors);return r.end()}S.drive.set(u.pathname.slice(5),{b:body,t:s.mimeType,name:s.name});if(S.lost){S.lost=false;return q.socket.destroy()}r.writeHead(200,cors);return r.end('{}')}
  if(u.pathname.startsWith('/storage/v1/object/sign/archive')&&q.method==='POST')return out(J(JSON.parse(body).paths.map(p=>({path:p,signedURL:S.storage.has(p)?'/object/s/'+p:null}))),cors);
  if(u.pathname.startsWith('/storage/v1/object/s/')){const f=S.storage.get(u.pathname.slice(21));r.writeHead(200,{'content-type':f.t});return r.end(f.b)}
  if(u.pathname.startsWith('/storage/v1/object/archive/')){S.storage.set(u.pathname.slice(27),{b:body,t:q.headers['content-type']});return out(J({}),cors)}
  if(u.pathname.startsWith('/rest/'))return out(rest(u,q.method,new Headers(q.headers),body.length?JSON.parse(body):null),cors);
  if(u.pathname.startsWith('/auth/'))return out(J({external:{google:true}}),cors);
  let f=path.join(root,u.pathname);if(u.pathname.endsWith('/'))f+='index.html';if(!path.extname(f))f+='.html';
  if(!fs.existsSync(f)){r.writeHead(404);return r.end()}let d=fs.readFileSync(f);if(f.endsWith('config.js'))d=String(d).replace(/https:\/\/wz[^"]+/,B);
  r.writeHead(200,{'content-type':T[path.extname(f)]||'text/plain'});r.end(d)});
