import {available,sqliteRead,sqliteWrite,migrateSQLite} from './sqlite.mjs'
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
function legacyDatabase(){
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
let nativeReady
async function database(){
 if(!available())return legacyDatabase()
 if(!nativeReady)nativeReady=migrateSQLite(legacyDatabase,read).catch(e=>{nativeReady=null;throw e})
 await nativeReady
 return null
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
 const account=available()?sqliteRead('users',email)[0]:await read(db.transaction('users').objectStore('users').get(email))
 if(operation==='register'&&account)throw Error('Este e-mail já está cadastrado no aparelho.')
 const salt=account?.salt||random(16),id=account?.id||crypto.randomUUID()
 const key=await derive(password,salt)
 if(operation==='register'){
  const proof=await seal(key,['login',id,email],id)
  if(available())sqliteWrite([{kind:'users',row:{id,email,salt,proof}}]);else await change(db,'users',s=>s.add({id,email,salt,proof}))
 }else{
  const valid=account&&await open(key,['login',id,email],account.proof).catch(()=>null)
  if(valid!==id)throw Error('E-mail ou senha incorretos.')
 }
 const portable=await derive(password,encode.encode('SicoobPRO-portable-v1:'+email))
 await migrate(db,id,key)
 profile={id,email,key,portable}
 return {id,email}
}
async function local(op,body){
 if(op==='logout'){profile=null;return {ok:true}}
 const db=await database()
 if(op==='login'||op==='register')return authenticate(db,op,body)
 if(!profile)throw Error('Entre novamente.')
 const {key,id:uid}=profile
 const {pa,id}=body
 if(op==='export'||op==='import')return backup(db,op,body.file,body.replace)
 if(op==='draft'||op==='resume'||op==='dismiss'){
  const name='draft-v1:'+uid+':'+pa
  if(op==='dismiss'){
   if(available())sqliteWrite([{kind:'drafts',owner:uid,pa,id:'draft',delete:true}])
   localStorage.removeItem(name);return
  }
  if(op==='resume'){
   if(available()){
    const row=sqliteRead('drafts',uid,pa)[0]
    if(row)return open(key,['draft',uid,pa],row)
   }
   const saved=localStorage.getItem(name)
   if(!saved)return null
   const [iv,bytes]=JSON.parse(saved)
   const row={iv:unpack(iv),bytes:unpack(bytes)}
   const value=await open(key,['draft',uid,pa],row)
   if(available())sqliteWrite([{kind:'drafts',row:{uid,pa,id:'draft',...row}}])
   return value
  }
  const {iv,bytes}=await seal(key,['draft',uid,pa],body)
  if(available())sqliteWrite([{kind:'drafts',row:{uid,pa,id:'draft',iv,bytes}}])
  else localStorage.setItem(name,JSON.stringify([pack(iv),pack(bytes)]))
  return
 }
 if(op==='list'){
  const items=await records(db,uid,key)
  return items.filter(t=>!t.deleted&&(pa===10||pa>=8?pa===10||t.done===pa-8:t.pa===pa)).sort((a,b)=>a.done-b.done||b.created-a.created)
 }
 if(['delete','edit','create'].includes(op)){
  if(op==='delete')return available()?sqliteWrite([{kind:'tasks',owner:uid,pa,id,delete:true}]):change(db,'tasks',store=>store.delete([uid,pa,id]))
  const next={...body,created:body.created??Date.now(),version:crypto.randomUUID()}
  await commit(db,uid,key,[next])
  return next
 }
 throw Error('Operação indisponível.')
}
export async function send(op,body={}){
 try{
  const result=await locked(()=>local(op,body))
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
 const rows=available()?sqliteRead('tasks',uid):await read(db.transaction('tasks').objectStore('tasks').getAll(IDBKeyRange.bound([uid,0],[uid,8])))
 return Promise.all(rows.map(async r=>({...await open(key,['task',uid,r.pa,r.id],r),id:r.id,pa:r.pa})))
}
async function commit(db,uid,key,items){
 const rows=await Promise.all(items.map(async t=>({uid,pa:t.pa,id:t.id,...await seal(key,['task',uid,t.pa,t.id],t)})))
 if(rows.length){if(available())sqliteWrite(rows.map(row=>({kind:'tasks',row})));else await change(db,'tasks',store=>rows.forEach(row=>store.put(row)))}
}
async function migrate(db,uid,key){
 const marker='imported:'+uid
 if(localStorage.getItem(marker))return
 const items=await records(db,uid,key),add=[]
 for(let pa=0;pa<8;pa++){
  const id='archive-'+uid+'-'+pa
  if(items.some(t=>t.id===id))continue
  const rows=available()?sqliteRead('ink',uid,pa):await read(db.transaction('ink').objectStore('ink').index('page').getAll(IDBKeyRange.bound([uid,pa,0],[uid,pa,Infinity])))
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
  const eventIds=new Set()
  for(const {id:eventId,data:d} of t.ink||[]){
   if(typeof eventId!=='string'||!eventId||eventIds.has(eventId))throw Error('Traço inválido.')
   eventIds.add(eventId)
   if(['undo','redo','clear'].includes(d))continue
   if(!d||!Number.isInteger(d.color)||d.color<0||d.color>4||typeof d.erase!=='boolean'||!Array.isArray(d.points)||!d.points.every(p=>Array.isArray(p)&&p.length===3&&p.every(v=>Number.isFinite(v)&&v>=0)))throw Error('Traço inválido.')
  }
 }
 return items
}
async function backup(db,op,file,replace=false){
 const {id:uid,key,portable,email}=profile
 const current=await records(db,uid,key)
 if(op==='export'){
  const drafts=[]
  for(let pa=0;pa<8;pa++){
   const draft=await local('resume',{pa})
   if(draft)drafts.push({...draft,pa})
  }
  const content={email,items:current.filter(t=>!t.deleted),drafts,theme:localStorage.getItem('mode')||'light'}
  const {iv,bytes}=await seal(portable,['backup',2],content)
  const fileData=JSON.stringify({format:'SicoobPRO',version:2,iv:pack(iv),bytes:pack(bytes)})
  if(fileData.length>32000000)throw Error('O backup excede 32 MB.')
  return fileData
 }
 if(typeof file!=='string'||file.length>32000000)throw Error('Arquivo excede 32 MB.')
 const data=JSON.parse(file)
 if(data.format!=='SicoobPRO'||![1,2].includes(data.version))throw Error('Formato incompatível.')
 const decoded=await open(portable,['backup',data.version],{bytes:unpack(data.bytes),iv:unpack(data.iv)}).catch(()=>{throw Error('Arquivo danificado ou de outra conta. Use o mesmo e-mail e senha da exportação.')})
 const content=data.version===1?{items:decoded,drafts:[]}:decoded
 if(data.version===2&&(content.email!==email||!Array.isArray(content.drafts)||content.drafts.length>8||!['dark','light'].includes(content.theme)))throw Error('Backup inválido.')
 const items=validate(content.items)
 const drafts=content.drafts.map(d=>{
  validate([{...d,id:'draft-'+d.pa,title:d.title||'Rascunho'}])
  return d
 })
 if(new Set(drafts.map(d=>d.pa)).size!==drafts.length)throw Error('Rascunhos inválidos.')
 const add=items.filter(t=>replace||!current.some(r=>r.id===t.id&&!r.deleted))
 const changes=add.map(t=>({...t,deleted:false,version:crypto.randomUUID()}))
 const restoring=[]
 for(const d of drafts)if(replace||!await local('resume',{pa:d.pa}))restoring.push(d)
 if(!confirm('Restaurar '+changes.length+' atividade(s) e '+restoring.length+' rascunho(s)? '+(replace?'Atividades com o mesmo identificador serão atualizadas pelo backup.':'Atividades já presentes serão mantidas.')))return 'Importação cancelada.'
 if(available()){
  const rows=await Promise.all(changes.map(async t=>({kind:'tasks',row:{uid,pa:t.pa,id:t.id,...await seal(key,['task',uid,t.pa,t.id],t)}})))
  for(const d of restoring)rows.push({kind:'drafts',row:{uid,pa:d.pa,id:'draft',...await seal(key,['draft',uid,d.pa],d)}})
  // Existing records are updated atomically. If an activity moved PA, remove only its previous copy.
  for(const t of changes)for(const old of current)if(old.id===t.id&&old.pa!==t.pa)rows.push({kind:'tasks',owner:uid,pa:old.pa,id:old.id,delete:true})
  sqliteWrite(rows)
 }else{
  await commit(db,uid,key,changes)
  for(const d of restoring)await local('draft',d)
 }
 if(content.theme)localStorage.setItem('mode',content.theme)
 return changes.length+' atividade(s) restaurada(s).'
}

let serial=Promise.resolve()
function locked(job){
 const p=serial.then(job)
 serial=p.catch(()=>{})
 return p
}
