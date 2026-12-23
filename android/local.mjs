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
 if(operation==='register'){
  const proof=await seal(key,['login',id,email],id)
  await change(db,'users',s=>s.add({id,email,salt,proof}))
 }else{
  const valid=account&&await open(key,['login',id,email],account.proof).catch(()=>null)
  if(valid!==id)throw Error('E-mail ou senha incorretos.')
 }
 profile={id,email,key}
 return {id,email}
}
async function local(op,body){
 if(op==='logout'){profile=null;return {ok:true}}
 const db=await database()
 if(op==='login'||op==='register')return authenticate(db,op,body)
 if(!profile)throw Error('Entre novamente.')
 const {key,id:uid}=profile
 const {pa,id}=body
 if(!Number.isInteger(pa)||pa<0||pa>7)throw Error('PA inválido.')
 const store=name=>db.transaction(name).objectStore(name)
 const scope=[uid,pa]
 if(op==='list'){
  const rows=await read(store('tasks').getAll(IDBKeyRange.bound([...scope,''],[...scope,'\uffff'])))
  const data=await Promise.all(rows.map(r=>open(key,['task',...scope,r.id],r)))
  return data.sort((a,b)=>a.done-b.done||b.created-a.created)
 }
 if(op==='delete')return change(db,'tasks',s=>s.delete([...scope,id]))
 if(op==='create'||op==='edit'){
  const encrypted=await seal(key,['task',...scope,id],{...body,created:body.created??Date.now()})
  return change(db,'tasks',s=>s.put({uid,pa,id,...encrypted}))
 }
 if(op==='read'){
  const range=IDBKeyRange.bound([...scope,body.cursor||0],[...scope,Infinity],true)
  const rows=await read(store('ink').index('page').getAll(range,64))
  return Promise.all(rows.map(async r=>({seq:r.seq,id:r.id,data:await open(key,['ink',...scope,r.id],r)})))
 }
 if(op==='write'){
  const entries=await Promise.all(body.events.map(async e=>({
   uid,pa,id:e.id,...await seal(key,['ink',...scope,e.id],e.data)
  })))
  return change(db,'ink',s=>{
   for(const row of entries){
    const request=s.index('event').getKey([...scope,row.id])
    request.onsuccess=()=>{if(request.result===undefined)s.add(row)}
   }
  })
 }
 throw Error('Operação indisponível.')
}
export async function send(op,body={}){
 try{return await local(op,body)}
 catch(e){
  if(e instanceof DOMException)throw Error('Confira o espaço e o armazenamento do aplicativo.')
  throw e
 }
}
