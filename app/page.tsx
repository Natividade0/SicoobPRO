'use client'
import Organizer from './organizer'
async function send(op:string,body:object={}){
 const res=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+(sessionStorage.getItem('access')||'')},body:JSON.stringify({op,...body}),signal:AbortSignal.timeout(18000)})
 if(res.status===401&&op!=='login'){
  sessionStorage.removeItem('access')
  window.dispatchEvent(new Event('expired'))
 }
 const result:any=await res.json().catch(()=>null)
 if(!res.ok||!result)throw Error(result?.error||'Falha de conexão. Tente novamente.')
 return result
}

export default function Page(){return <Organizer send={send}/> }
