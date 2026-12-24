// Exercise the production JS persistence layer with a real SQLite database per device.
// The Android instrumentation separately covers the actual Java bridge.
import {DatabaseSync} from 'node:sqlite'
import assert from 'node:assert/strict'
const devices=new Map()
let current
const prefs=new Map()
globalThis.localStorage={getItem:k=>prefs.get(k)??null,setItem:(k,v)=>prefs.set(k,v),removeItem:k=>prefs.delete(k)}
globalThis.confirm=()=>true
const account={email:'qa@example.test',password:'local-test-2026'}
function device(name,legacy={}){
 if(!devices.has(name)){
  const db=new DatabaseSync(':memory:')
  db.exec('CREATE TABLE records(kind TEXT, owner TEXT, pa INTEGER, id TEXT, payload TEXT, PRIMARY KEY(kind,owner,pa,id)); CREATE TABLE metadata(name TEXT PRIMARY KEY)')
  devices.set(name,{db,legacy})
 }
 current=devices.get(name)
 globalThis.indexedDB={open(){const r={};queueMicrotask(()=>{r.result={transaction:k=>({objectStore:()=>({getAll:()=>{const q={};queueMicrotask(()=>{q.result=current.legacy[k]||[];q.onsuccess()});return q}})})};r.onsuccess()});return r}}
 globalThis.BancoLocal={call(input){
  const db=current.db, a=JSON.parse(input)
  let value=true
  if(a.op==='ready')value=!!db.prepare('SELECT 1 FROM metadata').get()
  else if(a.op==='finish')db.exec("INSERT OR IGNORE INTO metadata VALUES('indexeddb-v1')")
  else if(a.op==='read')value=(a.pa===undefined?db.prepare('SELECT payload FROM records WHERE kind=? AND owner=? ORDER BY id').all(a.kind,a.owner):db.prepare('SELECT payload FROM records WHERE kind=? AND owner=? AND pa=? ORDER BY id').all(a.kind,a.owner,a.pa)).map(r=>JSON.parse(r.payload))
  else if(a.op==='batch'){
   db.exec('BEGIN')
   try{
    for(const entry of a.rows){
     const {kind,row}=entry
     if(entry.delete)db.prepare('DELETE FROM records WHERE kind=? AND owner=? AND pa=? AND id=?').run(kind,entry.owner,entry.pa,entry.id)
     else db.prepare('INSERT OR '+(a.migrate?'IGNORE':'REPLACE')+' INTO records VALUES(?,?,?,?,?)').run(kind,row.email??row.uid,row.pa??-1,row.email??(kind==='ink'?String(row.seq).padStart(20,'0'):row.id),JSON.stringify(row))
    }
    db.exec('COMMIT')
   }catch(e){db.exec('ROLLBACK');throw e}
  }else throw Error(a.op)
  return JSON.stringify({value})
 }}
 return import('../android/local.mjs?'+name)
}
const t={id:crypto.randomUUID(),pa:1,title:'Atividade',details:'segredo',day:'2026-12-24',done:0,ink:[{id:'line',data:{erase:false,color:2,points:[[10,20,3],[30,40,5]]}}]}
const a=await device('tablet')
await a.send('register',account)
await a.send('create',t)
await a.send('draft',{...t,id:'',title:'Rascunho',pa:3})
assert.equal((await a.send('list',{pa:8})).length,1)
const backup=await a.send('export')
assert.equal(JSON.parse(backup).version,2)
assert(!JSON.stringify(current.db.prepare('SELECT payload FROM records').all()).includes('segredo'))
await a.send('edit',{...t,done:1})
const updated=await a.send('export')
await a.send('logout')
await a.send('login',account)
assert.equal((await a.send('list',{pa:9})).length,1)
const b=await device('phone')
await b.send('register',account)
await assert.rejects(()=>b.send('import',{file:backup.slice(0,-8)}))
await b.send('import',{file:backup})
await b.send('import',{file:backup})
assert.equal((await b.send('list',{pa:1})).length,1)
assert.deepEqual((await b.send('list',{pa:1}))[0].ink,t.ink)
assert.deepEqual((await b.send('resume',{pa:3})).ink,t.ink)
await b.send('import',{file:updated})
assert.equal((await b.send('list',{pa:8})).length,1)
globalThis.confirm=()=>false
await b.send('import',{file:updated,replace:true})
assert.equal((await b.send('list',{pa:8})).length,1)
globalThis.confirm=()=>true
await b.send('import',{file:updated,replace:true})
assert.equal((await b.send('list',{pa:9})).length,1)
await b.send('delete',t)
assert.equal((await b.send('list',{pa:10})).length,0)
await b.send('import',{file:backup})
assert.deepEqual((await b.send('list',{pa:1}))[0].ink,t.ink)
await b.send('logout')
await b.send('register',{...account,email:'different@example.test'})
assert.equal((await b.send('list',{pa:10})).length,0)
await assert.rejects(()=>b.send('import',{file:backup}))
// Import encrypted IndexedDB-shaped rows using an actual authenticated account.
const legacy={}
for(const entry of devices.get('tablet').db.prepare('SELECT kind,payload FROM records').all())if(entry.kind!=='drafts')(legacy[entry.kind]??=[]).push(await revive(JSON.parse(entry.payload)))
async function revive(v){if(v?.$bytes!==undefined)return Uint8Array.from(atob(v.$bytes),c=>c.charCodeAt(0));if(Array.isArray(v))return Promise.all(v.map(revive));if(v&&typeof v==='object')return Object.fromEntries(await Promise.all(Object.entries(v).map(async ([k,x])=>[k,await revive(x)])));return v}
const upgraded=await device('upgrade',legacy)
await upgraded.send('login',account)
assert.deepEqual((await upgraded.send('list',{pa:9}))[0].ink,t.ink)
assert.equal(current.db.prepare('SELECT count(*) n FROM metadata').get().n,1)
await upgraded.send('logout')
await upgraded.send('login',account)
assert.equal((await upgraded.send('list',{pa:10})).length,1)
console.log('PASS SQLite: migration, encryption, login, filters, drawings, backup v2, update, cancel, isolation')
