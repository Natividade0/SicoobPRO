import {DatabaseSync} from 'node:sqlite'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {handle} from '../app/api/service.mjs'
const dir=mkdtempSync(tmpdir()+'/pa-')
let file=dir+'/test.db',conn=new DatabaseSync(file)
for(const f of readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort())conn.exec(readFileSync('drizzle/'+f,'utf8'))
const db={prepare(q){return{bind(...args){const s=conn.prepare(q);return {run:()=>s.run(...args),first:()=>s.get(...args),all:()=>({results:s.all(...args)})}}}},batch(stmts){return stmts.map(s=>s.run())}}
async function api(op,body={},token='',status=200,owner='preview'){
 const req=new Request('https://test.invalid/api',{method:'POST',headers:{'content-type':'application/json','authorization':'Bearer '+token},body:JSON.stringify({op,...body})})
 const res=await handle(req,db,owner)
 assert.equal(res.status,status,op)
 return res.json()
}
const password=crypto.randomUUID()
const alice={email:'alice@example.test',password}
const a=(await api('register',alice)).token,b=(await api('register',{email:'bob@example.test',password})).token
await api('register',alice,'',409)
await api('login',{...alice,password:'invalidpass'},'',401)
await api('me',{},a,401,'other')
const t={id:crypto.randomUUID(),pa:0,title:'Tarefa',details:'',day:'',done:0}
await api('create',t,a)
await api('edit',{...t,done:1,day:'2026-12-23'},a)
await api('edit',t,b,404)
await api('delete',t,b)
const stroke={id:crypto.randomUUID(),data:{color:2,erase:false,points:[[0,0,1],[200,30,2]]}}
for(let i=0;i<2;i++)await api('write',{pa:0,events:[stroke]},a)
for(const op of ['read','list']){
 assert.deepEqual(await api(op,{pa:0},b),[])
 assert.deepEqual(await api(op,{pa:1},a),[])
 await api(op,{pa:0},'',401)
}
await api('logout',{},a)
await api('list',{pa:0},a,401)
conn.close();conn=new DatabaseSync(file)
const c=(await api('login',alice)).token
assert.equal((await api('list',{pa:0},c))[0].done,1)
assert.deepEqual(await api('read',{pa:0},c),[{...stroke,seq:1}])
await api('delete',t,c)
assert.deepEqual(await api('list',{pa:0},c),[])
conn.close();rmSync(dir,{recursive:true})
console.log('Contas, sessões, CRUD, isolamento e reabertura do banco verificados.')
