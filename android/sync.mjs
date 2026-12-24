export async function request(url,token,body={}){
 const r=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)})
 if(!r.ok)throw Error('Sincronização pendente')
 return r.json()
}
export async function reconcile(items,remote,seal,open,save){
 const versions=new Map((await remote({})).map(r=>[r.id,r.rev]))
 const byId=new Map(items.map(t=>[t.id,t]))
 for(const id of new Set([...versions.keys(),...byId.keys()])){
  const t=byId.get(id),rev=versions.get(id)||0
  if(t&&rev===(t.base||0)){
   if(!rev||!t.synced){
    const result=await remote({id,rev,data:await seal(t)})
    await save({...t,base:result.rev,synced:true},t)
   }
  }else if(rev){
   const row=await remote({id}),next=await open(id,row.data)
   if(next.id!==id)throw Error('Registro inválido')
   await save({...next,base:row.rev,synced:true},t,t&&!t.synced&&t.version!==next.version)
  }else throw Error('Servidor sem histórico')
 }
}
