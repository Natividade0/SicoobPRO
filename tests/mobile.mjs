import {IDBFactory,IDBKeyRange} from 'fake-indexeddb'
import assert from 'node:assert/strict'
const prefs=new Map()
Object.assign(globalThis,{IDBKeyRange,window:new EventTarget(),document:new EventTarget(),localStorage:{getItem:k=>prefs.get(k),setItem:(k,v)=>prefs.set(k,v)},confirm:()=>true})
const account={email:'a@example.test',password:'testing-1234'}
async function client(n){
 globalThis.indexedDB=new IDBFactory()
 const m=await import('../android/local.mjs?client='+n)
 const u=await m.send('register',account)
 return m
}
if(process.env.PREVIOUS){
 globalThis.indexedDB=new IDBFactory()
 const old=await import(process.env.PREVIOUS)
 await old.send('register',account)
 await old.send('create',{pa:2,id:crypto.randomUUID(),title:'Existente',done:0,day:'',details:''})
 await old.send('write',{pa:2,events:[{id:'old',data:'clear'}]})
 const updated=await import('../android/local.mjs?migrate')
 for(let i=0;i<2;i++){
  await updated.send('login',account)
  const rows=await updated.send('list',{pa:2})
  assert.equal(rows.length,2)
  assert.equal(rows[0].title,'Existente')
  assert.equal(rows[1].ink[0].data,'clear')
 }
 console.log('PASS migration')
}
const a=await client(1),b=await client(2)
const t={id:crypto.randomUUID(),title:'Teste',details:'xyz',day:'',done:0,pa:1,ink:[{id:'abc',data:{erase:false,color:2,points:[[1,2,3]]}}]}
const list=(m,pa)=>m.send('list',{pa})
await a.send('create',t)
assert.equal((await list(a,8)).length,1)
const file=await a.send('export')
await assert.rejects(()=>a.send('import',{file:file.slice(0,-10)}))
await b.send('import',{file});await b.send('import',{file})
assert.equal((await list(b,1)).length,1)
assert.deepEqual((await list(b,1))[0].ink,t.ink)
await a.send('edit',{...t,done:1})
assert.equal((await list(a,9)).length,1)
assert.equal((await list(a,8)).length,0)
assert.equal((await list(a,10)).length,1)
await a.send('delete',t)
assert.equal((await list(a,10)).length,0)
await a.send('import',{file})
assert.deepEqual((await list(a,1))[0].ink,t.ink)
await a.send('logout')
await a.send('register',{...account,email:'other@example.test'})
assert.equal((await list(a,10)).length,0)
await assert.rejects(()=>a.send('import',{file}))
console.log('PASS local, backup, restore, isolation, filters')
