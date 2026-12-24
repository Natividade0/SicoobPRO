// The profile key is held only in memory. The database never stores a password.
const encode=new TextEncoder(),decode=new TextDecoder()
const random=n=>crypto.getRandomValues(new Uint8Array(n))
let connection,profile
function read(request){
 return new Promise((resolve,reject)=>{
  request.onsuccess=()=>resolve(request.result)
  request.onerror=()=>reject(request.error)
 })
}
function database(){
 if(!connection){
  const request=indexedDB.open('OrganizadorPA',1)
  request.onupgradeneeded=()=>{
   const db=request.result
   db.createObjectStore('users',{keyPath:'email'})
   db.createObjectStore('tasks',{keyPath:['uid','pa','id']})
   const ink=db.createObjectStore('ink',{keyPath:'seq',autoIncrement:true})
   ink.createIndex('page',['uid','pa','seq'])
   ink.createIndex('event',['uid','pa','id'],{unique:true})
  }
  connection=read(request)
 }
 return connection
}
function change(db,name,action){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(name,'readwrite')
  tx.oncomplete=()=>resolve({ok:true})
  tx.onabort=()=>reject(tx.error||Error('Não foi possível gravar.'))
  action(tx.objectStore(name))
 })
}
async function derive(password,salt){
 const source=await crypto.subtle.importKey('raw',encode.encode(password),'PBKDF2',false,['deriveKey'])
 return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},source,
  {name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
function aad(key){return encode.encode(JSON.stringify(key))}
async function seal(key,context,data){
 const iv=random(12)
 const bytes=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(context)},key,encode.encode(JSON.stringify(data)))
 return {iv,bytes}
}
async function open(key,context,{iv,bytes}){
 const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:aad(context)},key,bytes)
 return JSON.parse(decode.decode(clear))
}
async function authenticate(db,operation,{email,password}){
 email=email.trim().toLowerCase()
 if(!email||password.length<10)throw Error('Confira o e-mail e use pelo menos 10 caracteres na senha.')
 const account=await read(db.transaction('users').objectStore('users').get(email))
 if(operation==='register'&&account)throw Error('Este e-mail já está cadastrado no aparelho.')
 const salt=account?.salt||random(16),id=account?.id||crypto.randomUUID()
 const key=await derive(password,salt)
 const token=await credential(password,email)
 if(operation==='register'){
  const proof=await seal(key,['login',id,email],id)
  await change(db,'users',s=>s.add({id,email,salt,proof}))
 }else{
  const valid=account&&await open(key,['login',id,email],account.proof).catch(()=>null)
  if(valid!==id)throw Error('E-mail ou senha incorretos.')
 }
 const portable=await derive(password,encode.encode('SicoobPRO-portable-v1:'+email))
 await migrate(db,id,key)
 profile={id,email,key,portable,token}
 setTimeout(sync,0)
 return {id,email}
}
async function local(op,body){
 if(op==='logout'){profile=null;return {ok:true}}
 const db=await database()
 if(op==='login'||op==='register')return authenticate(db,op,body)
 if(!profile)throw Error('Entre novamente.')
 const {key,id:uid}=profile
 const {pa,id}=body
 if(op==='recover'){
  const prefix='conflict:'+uid+':'
  const names=Object.keys(localStorage).filter(k=>k.startsWith(prefix))
  if(!names.length)return 'Não há conflitos pendentes.'
  for(const name of names){
   const [iv,bytes]=JSON.parse(localStorage.getItem(name))
   const old=await open(key,['conflict',uid,name.slice(prefix.length)],{iv:unpack(iv),bytes:unpack(bytes)})
   if(confirm('Restaurar sua versão local de “'+old.title+'” como uma nova atividade?')){
    await commit(db,uid,key,[{...old,id:crypto.randomUUID(),title:('Recuperada • '+old.title).slice(0,160),version:crypto.randomUUID(),base:0,synced:false}])
    localStorage.removeItem(name)
   }
  }
  return 'Revisão finalizada.'
 }
 if(op==='export'||op==='import')return backup(db,op,body.file)
 if(op==='draft'||op==='resume'||op==='dismiss'){
  const name='draft-v1:'+uid+':'+pa
  if(op==='dismiss'){localStorage.removeItem(name);return}
  if(op==='resume'){
   const saved=localStorage.getItem(name)
   if(!saved)return null
   const [iv,bytes]=JSON.parse(saved)
   return open(key,['draft',uid,pa],{iv:unpack(iv),bytes:unpack(bytes)})
  }
  const {iv,bytes}=await seal(key,['draft',uid,pa],body)
  localStorage.setItem(name,JSON.stringify([pack(iv),pack(bytes)]))
  return
 }
 if(op==='list'){
  const items=await records(db,uid,key)
  return items.filter(t=>!t.deleted&&(pa>=8?t.done===pa-8:t.pa===pa)).sort((a,b)=>a.done-b.done||b.created-a.created)
 }
 if(['delete','edit','create'].includes(op)){
  const current=(await records(db,uid,key)).find(t=>t.id===id)
  if(current&&current.version!==body.version){
   if(op==='delete')throw Error('Atividade alterada em outro aparelho. Reabra a lista.')
   await keepConflict(uid,key,body)
   throw Error('Conflito. Sua edição está guardada em Configurações.')
  }
  const next={...body,base:current?.base||0,synced:false,deleted:op==='delete',created:body.created??Date.now(),version:crypto.randomUUID()}
  await commit(db,uid,key,[next])
  return next
 }
 throw Error('Operação indisponível.')
}
export async function send(op,body={}){
 try{
  const result=await locked(()=>local(op,body))
  if(['edit','create','delete','import'].includes(op))setTimeout(sync,300)
  return result
 }
 catch(e){
  if(e instanceof DOMException)throw Error('Confira o espaço e o armazenamento do aplicativo.')
  throw e
 }
}
const pack=bytes=>{
 let s='',a=new Uint8Array(bytes)
 for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192))
 return btoa(s)
}
const unpack=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
async function records(db,uid,key){
 const rows=await read(db.transaction('tasks').objectStore('tasks').getAll(IDBKeyRange.bound([uid,0],[uid,8])))
 return Promise.all(rows.map(async r=>({...await open(key,['task',uid,r.pa,r.id],r),id:r.id,pa:r.pa})))
}
async function commit(db,uid,key,items){
 const rows=await Promise.all(items.map(async t=>({uid,pa:t.pa,id:t.id,...await seal(key,['task',uid,t.pa,t.id],t)})))
 if(rows.length)await change(db,'tasks',store=>rows.forEach(row=>store.put(row)))
}
async function migrate(db,uid,key){
 const marker='imported:'+uid
 if(localStorage.getItem(marker))return
 const items=await records(db,uid,key),add=[]
 for(let pa=0;pa<8;pa++){
  const id='archive-'+uid+'-'+pa
  if(items.some(t=>t.id===id))continue
  const rows=await read(db.transaction('ink').objectStore('ink').index('page').getAll(IDBKeyRange.bound([uid,pa,0],[uid,pa,Infinity])))
  if(rows.length)add.push({id,pa,title:'Anotações anteriores do PA',done:1,day:'',details:'',created:Date.now(),ink:await Promise.all(rows.map(async r=>({id:r.id,data:await open(key,['ink',uid,pa,r.id],r)})))})
 }
 await commit(db,uid,key,add)
 localStorage.setItem(marker,'1')
}
function validate(items){
 if(!Array.isArray(items))throw Error('Backup inválido.')
 const seen=new Set()
 for(const t of items){
  if(typeof t.id!=='string'||!t.id||seen.has(t.id)||!Number.isInteger(t.pa)||t.pa<0||t.pa>7||![0,1].includes(t.done)||typeof t.title!=='string'||!t.title.trim()||typeof t.day!=='string'||typeof t.details!=='string'||!Array.isArray(t.ink??[]))throw Error('Atividade inválida.')
  seen.add(t.id)
  for(const {data:d} of t.ink||[]){
   if(['undo','redo','clear'].includes(d))continue
   if(!Number.isInteger(d.color)||d.color<0||d.color>4||typeof d.erase!=='boolean'||!Array.isArray(d.points)||!d.points.every(p=>Array.isArray(p)&&p.length===3&&p.every(v=>Number.isFinite(v)&&v>=0)))throw Error('Traço inválido.')
  }
 }
 return items
}
async function backup(db,op,file){
 const {id:uid,key,portable}=profile
 const current=await records(db,uid,key)
 if(op==='export'){
  const {iv,bytes}=await seal(portable,['backup',1],current.filter(t=>!t.deleted))
  const fileData=JSON.stringify({format:'SicoobPRO',version:1,iv:pack(iv),bytes:pack(bytes)})
  if(fileData.length>32000000)throw Error('O backup excede 32 MB.')
  return fileData
 }
 const data=JSON.parse(file)
 if(data.format!=='SicoobPRO'||data.version!==1)throw Error('Formato incompatível.')
 const items=validate(await open(portable,['backup',1],{bytes:unpack(data.bytes),iv:unpack(data.iv)}).catch(()=>{throw Error('Arquivo danificado ou de outra conta. Use o mesmo e-mail e senha da exportação.')}))
 const add=items.filter(t=>!current.some(r=>r.id===t.id&&!r.deleted))
 if(!confirm('Restaurar '+add.length+' atividade(s)? Registros já presentes serão mantidos.'))return 'Importação cancelada.'
 await commit(db,uid,key,add.map(t=>({...t,synced:false,deleted:false,version:crypto.randomUUID(),base:current.find(r=>r.id===t.id)?.base||0})))
 return add.length+' atividade(s) restaurada(s).'
}

import {request,reconcile} from './sync.mjs'
function address(){return localStorage.getItem('sync-server:'+profile?.id)||''}
async function credential(password,email){
 const material=await crypto.subtle.importKey('raw',encode.encode(password),'PBKDF2',false,['deriveBits'])
 const bytes=await crypto.subtle.deriveBits({name:'PBKDF2',salt:encode.encode('PRO-access-v1:'+email),iterations:600000,hash:'SHA-256'},material,256)
 return [...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join('')
}
let syncing=false,serial=Promise.resolve()
function locked(job){
 const p=serial.then(job)
 serial=p.catch(()=>{})
 return p
}
function report(text){window.dispatchEvent(new CustomEvent('syncstatus',{detail:text}))}
export async function sync(){
 const user=profile,url=address()
 if(!user||!url||syncing)return
 syncing=true
 const {id:uid,key,portable,token}=user
 try{
  const db=await database()
  const all=()=>records(db,uid,key)
  await reconcile(await all(),b=>request(url,token,b),async t=>{
   const {iv,bytes}=await seal(portable,['sync',t.id],t)
   return pack(iv)+'.'+pack(bytes)
  },async(id,data)=>{
   const [iv,bytes]=data.split('.')
   return validate([await open(portable,['sync',id],{iv:unpack(iv),bytes:unpack(bytes)})])[0]
  },(next,old,conflict)=>locked(async()=>{
   if(profile!==user)return
   const current=(await all()).find(t=>t.id===next.id)
   if(current?.version!==old?.version)return
   const updates=[next]
   if(conflict&&!old.deleted){
    await keepConflict(uid,key,old)
   }
   await commit(db,uid,key,updates)
  }))
  if(profile===user){report('Sincronizado');window.dispatchEvent(new Event('refreshPA'))}
 }catch{if(profile===user)report('Sincronização pendente')}
 finally{syncing=false}
}
window.addEventListener('online',sync)
window.addEventListener('focus',sync)
document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()})
setInterval(()=>{if(!document.hidden)sync()},20000)

async function keepConflict(uid,key,old){
 const id=old.id+'-'+(old.version||'v1')
 const {iv,bytes}=await seal(key,['conflict',uid,id],old)
 localStorage.setItem('conflict:'+uid+':'+id,JSON.stringify([pack(iv),pack(bytes)]))
}
