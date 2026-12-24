import {DatabaseSync} from 'node:sqlite'
import {createServer} from 'node:http'
import {createHash} from 'node:crypto'
import {pathToFileURL} from 'node:url'
export function service(file){
 const db=new DatabaseSync(file)
 db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS records(owner TEXT, id TEXT, rev INTEGER, data TEXT, PRIMARY KEY(owner,id))')
 const list=db.prepare('SELECT id,rev FROM records WHERE owner=?')
 const get=db.prepare('SELECT rev,data FROM records WHERE owner=? AND id=?')
 const cas=db.prepare('UPDATE records SET rev=rev+1,data=? WHERE owner=? AND id=? AND rev=?')
 const add=db.prepare('INSERT OR IGNORE INTO records VALUES(?,?,1,?)')
 const server=createServer(async(req,res)=>{
  res.setHeader('Access-Control-Allow-Origin','https://appassets.androidplatform.net')
  res.setHeader('Access-Control-Allow-Headers','Authorization,Content-Type')
  res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS')
  res.setHeader('Cache-Control','no-store')
  if(req.method==='OPTIONS')return res.end()
  const auth=req.headers.authorization||''
  if(req.method!=='POST'||req.url!=='/sync'||!/^Bearer [0-9a-f]{64}$/.test(auth)){res.writeHead(403);return res.end()}
  const owner=createHash('sha256').update(auth).digest('hex')
  try{
   let body=''
   for await(const chunk of req){body+=chunk;if(body.length>32000000)throw Error()}
   const {id,rev,data}=JSON.parse(body)
   if(!id)return res.end(JSON.stringify(list.all(owner)))
   if(!/^[a-z0-9-]{1,100}$/.test(id))throw Error()
   if(data!==undefined){
    if(typeof data!=='string'||!Number.isSafeInteger(rev)||rev<0)throw Error()
    const saved=rev?cas.run(data,owner,id,rev):add.run(owner,id,data)
    if(!saved.changes){res.writeHead(409);return res.end()}
    return res.end(JSON.stringify({rev:rev+1}))
   }
   res.end(JSON.stringify(get.get(owner,id)))
  }catch{res.writeHead(400);res.end()}
 })
 server.on('close',()=>db.close())
 return server
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)service(process.env.DB_PATH||'pro.sqlite').listen(8787,'127.0.0.1')
