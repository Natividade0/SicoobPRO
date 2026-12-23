const enc=new TextEncoder()
const hex=buffer=>Array.from(new Uint8Array(buffer),v=>v.toString(16).padStart(2,'0')).join('')
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)))
const digest=async value=>hex(await crypto.subtle.digest('SHA-256',enc.encode(value)))
async function verifier(password,salt){
 const key=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits'])
 return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode(salt),iterations:100000},key,256))
}
function equal(a,b){
 let diff=a.length^b.length
 for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i)
 return diff===0
}
const reply=(result,status=200)=>Response.json(result,{status,headers:{'Cache-Control':'private, no-store'}})
const fail=(error='Dados inválidos.',status=400)=>reply({error},status)
const expired=()=>fail('Entre novamente para continuar.',401)
const validId=id=>typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id)
function validStroke(s){
 if(['clear','undo','redo'].includes(s))return true
 return s && Number.isInteger(s.color)&&s.color>=0&&s.color<5&&typeof s.erase==='boolean'&&
 Array.isArray(s.points)&&s.points.length>0&&s.points.every(p=>Array.isArray(p)&&p.length===3&&p.every(v=>Number.isFinite(v)&&v>=0&&v<=20000))
}
export async function handle(req,db,owner){
 const sql=(q,...args)=>db.prepare(q).bind(...args)
 try{
  if(req.headers.get('content-type')!=='application/json'||req.headers.get('sec-fetch-site')==='cross-site')return fail()
  const raw=await req.text()
  if(raw.length>420000)return fail('Envio muito grande.',413)
  const b=JSON.parse(raw),{op,pa,id}=b,now=Date.now()
  if(op==='register'||op==='login'){
   const email=String(b.email||'').trim().toLowerCase(),pass=b.password
   if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||typeof pass!=='string'||pass.length<10||pass.length>200)
    return fail('Confira o e-mail e use uma senha com pelo menos 10 caracteres.')
   const bucket=await digest(owner+'|'+email)
   await db.batch([sql('DELETE FROM attempts WHERE until<?',now),sql('DELETE FROM sessions WHERE until<?',now)])
   const attempts=await sql('INSERT INTO attempts VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET n=n+1 RETURNING n',bucket,now+600000).first()
   if(attempts.n>10)return fail('Muitas tentativas. Aguarde 10 minutos.',429)
   let user=await sql('SELECT * FROM accounts WHERE owner=? AND email=?',owner,email).first()
   const salt=user?.salt||random(),hash=await verifier(pass,salt)
   if(op==='register'){
    if(user)return fail('Já existe uma conta com este e-mail.',409)
    user={id:crypto.randomUUID(),email}
    await sql('INSERT INTO accounts VALUES(?,?,?,?,?)',user.id,owner,email,salt,hash).run()
   }else if(!user||!equal(hash,user.verifier))return fail('E-mail ou senha incorretos.',401)
   const token=random()
   await db.batch([sql('DELETE FROM attempts WHERE key=?',bucket),sql('INSERT INTO sessions VALUES(?,?,?)',await digest(token),user.id,now+86400000)])
   return reply({token,email,id:user.id})
  }
  const auth=req.headers.get('authorization')
  if(!auth?.startsWith('Bearer '))return expired()
  const hash=await digest(auth.slice(7))
  const user=await sql('SELECT a.id,a.email FROM accounts a JOIN sessions s ON a.id=s.account WHERE s.token=? AND s.until>? AND a.owner=?',hash,now,owner).first()
  if(!user)return expired()
  const uid=user.id
  if(op==='me')return reply(user)
  if(op==='logout'){await sql('DELETE FROM sessions WHERE token=?',hash).run();return reply({ok:true})}
  if(!Number.isInteger(pa)||pa<0||pa>7)return fail()
  if(op==='list')return reply((await sql('SELECT id,title,details,day,done FROM activities WHERE account=? AND pa=? ORDER BY done,created DESC',uid,pa).all()).results)
  if(op==='read'){
   const cursor=b.cursor??0
   if(!Number.isSafeInteger(cursor)||cursor<0)return fail()
   const rows=(await sql('SELECT seq,id,data FROM ink WHERE account=? AND pa=? AND seq>? ORDER BY seq LIMIT 64',uid,pa,cursor).all()).results
   return reply(rows.map(r=>({...r,data:JSON.parse(r.data)})))
  }
  if(op==='write'){
   if(!Array.isArray(b.events)||!b.events.length||b.events.length>48)return fail()
   const batch=[]
   for(const event of b.events){
    if(!validId(event.id)||!validStroke(event.data))return fail()
    batch.push(sql('INSERT INTO ink(id,account,pa,data) VALUES(?,?,?,?) ON CONFLICT(account,pa,id) DO NOTHING',event.id,uid,pa,JSON.stringify(event.data)))
   }
   await db.batch(batch)
   return reply({ok:true})
  }
  if(!validId(id))return fail()
  if(op==='delete'){
   await sql('DELETE FROM activities WHERE account=? AND pa=? AND id=?',uid,pa,id).run()
   return reply({ok:true})
  }
  if(op==='create'||op==='edit'){
   const {title,details,day,done}=b
   if(typeof title!=='string'||!title.trim()||title.length>160||typeof details!=='string'||details.length>5000||typeof day!=='string'||(day&&(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(Date.parse(day))||new Date(day).toISOString().slice(0,10)!==day))||![0,1].includes(done))return fail()
   if(op==='create')await sql('INSERT INTO activities VALUES(?,?,?,?,?,?,?,?)',id,uid,pa,title.trim(),details,day,done,now).run()
   else if(!(await sql('UPDATE activities SET title=?, details=?, day=?, done=? WHERE id=? AND account=? AND pa=? RETURNING id',title.trim(),details,day,done,id,uid,pa).first()))return fail('Atividade indisponível.',404)
   return reply({ok:true})
  }
  return fail()
 }catch(e){return fail('Não foi possível concluir. Tente novamente.',503)}
}
