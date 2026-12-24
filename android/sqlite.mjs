// The native bridge accepts encrypted envelopes only. IndexedDB is read once
// during upgrade and retained unchanged as a recovery source.
function native(op){
 const response=JSON.parse(globalThis.BancoLocal.call(JSON.stringify(op)))
 if(response.error)throw Error(response.error)
 return response.value
}
export const available=()=>!!globalThis.BancoLocal
export function binaryJSON(value){
 if(value instanceof ArrayBuffer||ArrayBuffer.isView(value)){
  const bytes=value instanceof ArrayBuffer?new Uint8Array(value):new Uint8Array(value.buffer,value.byteOffset,value.byteLength)
  let s=''
  for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192))
  return {$bytes:btoa(s)}
 }
 if(Array.isArray(value))return value.map(binaryJSON)
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,binaryJSON(v)]))
 return value
}
function decode(value){
 if(value?.$bytes!==undefined)return Uint8Array.from(atob(value.$bytes),c=>c.charCodeAt(0))
 if(Array.isArray(value))return value.map(decode)
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,decode(v)]))
 return value
}
export function sqliteRead(kind,owner,pa){
 return decode(native({op:'read',kind,owner,pa}))
}
export function sqliteWrite(rows,migrate=false){
 return native({op:'batch',migrate,rows:binaryJSON(rows)})
}
export async function migrateSQLite(open,read){
 if(native({op:'ready'}))return
 const db=await open()
 for(const kind of ['users','tasks','ink']){
  const rows=await read(db.transaction(kind).objectStore(kind).getAll())
  for(const row of rows)sqliteWrite([{kind,row}],true)
 }
 native({op:'finish'})
}
