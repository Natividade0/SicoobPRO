'use client'
import {useEffect,useRef,useState} from 'react'
import {PenLine,Eraser,Undo2,Redo2,Trash2} from 'lucide-react'
type Point=[number,number,number]
type Stroke={color:number,erase:boolean,points:Point[]}
type Ink=Stroke|'undo'|'redo'|'clear'
type Entry={id:string,data:Ink,seq?:number}
type Props={local?:boolean,uid:string,pa:number,dark:boolean,send:(op:string,body:object)=>Promise<any>,saving:(v:boolean)=>void}
const colors=['#153b41','#007e64','#2c56cd','#bd3449','#8443bc']
const night=['#efffff','#51dbbb','#8fb4ff','#ff8893','#dba6ff']
const names=['Grafite','Verde','Azul','Vermelho','Violeta']
export default function Paper({local,uid,pa,dark,send,saving}:Props){
 const canvas=useRef<HTMLCanvasElement>(null)
 const tool=useRef({erase:false,color:0,size:3,dark})
 const [opts,change]=useState(tool.current)
 tool.current={...opts,dark}
 const [status,set]=useState('Abrindo…'),[can,buttons]=useState([false,false,false])
 const command=useRef((op:Ink)=>{}),refresh=useRef(()=>{}),retry=useRef(()=>{})
 useEffect(()=>{refresh.current()},[dark])
 useEffect(()=>{
  const sheet=canvas.current!,ctx=sheet.getContext('2d')!
  let alive=true,loaded=false,working=false,timer=0,scale=1,penTime=0
  let active:{id:number,type:string,line:Stroke}|null=null
  const past:(Stroke|'clear')[]=[],future:(Stroke|'clear')[]=[]
  const key='draft:'+uid+':'+pa
  let queue:Entry[]=JSON.parse(sessionStorage.getItem(key)||'[]')
  let rect=sheet.getBoundingClientRect()
  function controls(){buttons([!!past.length,!!future.length,!!past.length&&past.at(-1)!=='clear'])}
  function apply(data:Ink){
   if(data==='undo'){if(past.length)future.push(past.pop()!)}
   else if(data==='redo'){if(future.length)past.push(future.pop()!)}
   else{past.push(data);future.length=0}
  }
  function cache(){
   try{if(queue.length)sessionStorage.setItem(key,JSON.stringify(queue));else sessionStorage.removeItem(key)}catch{set('Mantenha a aba aberta')}
  }
  async function flush(){
   if(!alive||working||!queue.length||!loaded)return
   working=true
   try{
    while(queue.length&&alive){
     let n=0,bytes=0
     for(const e of queue){bytes+=JSON.stringify(e).length;if(n&&(bytes>320000||n===48))break;n++}
     await send('write',{pa,events:queue.slice(0,n)})
     if(!alive)return
     queue.splice(0,n);cache()
    }
    if(alive){saving(false);set('Salvo')}
   }catch{if(alive){set('Tentar salvar');timer=window.setTimeout(flush,4000)}}
   finally{working=false}
  }
  function record(data:Ink){
   apply(data);controls()
   queue.push({data,id:crypto.randomUUID()});cache()
   saving(true);set('Salvando…');clearTimeout(timer);if(local)void flush();else timer=window.setTimeout(flush,160)
  }
  function style(line:Stroke){
   ctx.globalCompositeOperation=line.erase?'destination-out':'source-over'
   ctx.fillStyle=ctx.strokeStyle=(tool.current.dark?night:colors)[line.color]
   ctx.lineCap=ctx.lineJoin='round'
  }
  function segment(points:Point[],i:number,end=false){
   const [x,y,w]=points[i]
   ctx.beginPath()
   if(!i){ctx.arc(x,y,w/2,0,Math.PI*2);ctx.fill();return}
   const [a,b,r]=points[i-1],prev=points[Math.max(0,i-2)]
   ctx.lineWidth=(w+r)/2
   if(end){ctx.moveTo((a+x)/2,(b+y)/2);ctx.lineTo(x,y)}
   else{ctx.moveTo((prev[0]+a)/2,(prev[1]+b)/2);ctx.quadraticCurveTo(a,b,(a+x)/2,(b+y)/2)}
   ctx.stroke()
  }
  function redraw(){
   finish()
   rect=sheet.getBoundingClientRect()
   if(!rect.width||!rect.height)return
   const dpr=Math.min(3,devicePixelRatio||1)
   sheet.width=Math.round(rect.width*dpr);sheet.height=Math.round(rect.height*dpr)
   const lines=past.slice(past.lastIndexOf('clear')+1) as Stroke[]
   let w=0,h=0
   for(const line of lines)for(const [x,y] of line.points){w=Math.max(x,w);h=Math.max(y,h)}
   scale=Math.min(1,rect.width/(w||1),rect.height/(h||1))
   ctx.scale(dpr*scale,dpr*scale)
   for(const line of lines){
    style(line)
    line.points.forEach((_,i)=>segment(line.points,i))
    if(line.points.length>1)segment(line.points,line.points.length-1,true)
   }
  }
  function add(e:PointerEvent){
   if(!active)return
   const {line}=active,p=line.points,last=p.at(-1)
   const x=Math.round(10*Math.max(0,Math.min(rect.width,e.clientX-rect.left))/scale)/10
   const y=Math.round(10*Math.max(0,Math.min(rect.height,e.clientY-rect.top))/scale)/10
   if(last&&Math.hypot(x-last[0],y-last[1])*scale<.35)return
   const size=tool.current.size
   const width=(line.erase?Math.max(18,size*5):size*(e.pointerType==='pen'&&e.pressure>0?0.38+1.24*e.pressure:1))/scale
   p.push([x,y,Math.round(100*(last?last[2]*.55+width*.45:width))/100])
   segment(p,p.length-1)
   if(p.length>=6500){record(line);active.line={...line,points:[p[p.length-1]]}}
  }
  function finish(e?:PointerEvent){
   if(!active||(e&&active.id!==e.pointerId))return
   if(e?.type==='pointerup')add(e)
   const p=active.line.points
   if(p.length>1)segment(p,p.length-1,true)
   if(p.length)record(active.line)
   active=null
  }
  sheet.onpointerdown=e=>{
   if(!loaded||![0,5].includes(e.button))return
   if(e.pointerType==='touch'&&performance.now()<penTime)return
   if(e.pointerType==='pen'){
    penTime=performance.now()+500
    if(active?.type==='touch'){active=null;redraw()}
   }
   if(active)return
   sheet.setPointerCapture(e.pointerId);e.preventDefault()
   rect=sheet.getBoundingClientRect()
   active={id:e.pointerId,type:e.pointerType,line:{color:tool.current.color,erase:tool.current.erase||e.button===5,points:[]}}
   style(active.line);add(e)
  }
  sheet.onpointermove=e=>{
   if(e.pointerType==='pen')penTime=performance.now()+500
   if(active?.id!==e.pointerId)return
   for(const sample of e.getCoalescedEvents?.()||[])add(sample)
   add(e)
  }
  sheet.onpointercancel=sheet.onlostpointercapture=sheet.onpointerup=finish
  const observer=new ResizeObserver(redraw);observer.observe(sheet)
  refresh.current=redraw
  command.current=op=>{if(loaded){finish();record(op);redraw()}}
  async function load(){
   set('Abrindo…')
   try{
    const seen=new Set<string>()
    let cursor=0
    past.length=future.length=0
    while(alive){
     const rows:Entry[]=await send('read',{pa,cursor})
     if(!alive)return
     for(const row of rows){apply(row.data);seen.add(row.id);cursor=row.seq!}
     if(rows.length<64)break
    }
    queue=queue.filter(e=>!seen.has(e.id));cache()
    queue.forEach(e=>apply(e.data));loaded=true;controls();redraw()
    saving(!!queue.length);set(queue.length?'Salvando…':'Salvo');flush()
   }catch{if(alive)set('Tentar abrir')}
  }
  retry.current=()=>loaded?flush():load()
  function hide(){if(document.hidden){finish();flush()}}
  function leave(e:BeforeUnloadEvent){finish();if(queue.length){e.preventDefault();e.returnValue=true}}
  document.addEventListener('visibilitychange',hide);window.addEventListener('beforeunload',leave)
  load()
  return ()=>{alive=false;clearTimeout(timer);observer.disconnect();document.removeEventListener('visibilitychange',hide);window.removeEventListener('beforeunload',leave);sheet.onpointerdown=sheet.onpointermove=sheet.onpointerup=sheet.onlostpointercapture=sheet.onpointercancel=null}
 },[local,uid,pa,send,saving])
 return <section className="paper"><div className="tools">
 <button type="button" aria-pressed={!opts.erase} aria-label="Caneta" onClick={()=>change({...opts,erase:false})}><PenLine/></button>
 <button type="button" aria-pressed={opts.erase} aria-label="Borracha" onClick={()=>change({...opts,erase:true})}><Eraser/></button>
 <div className="palette">{(dark?night:colors).map((c,i)=><button type="button" key={i} aria-label={names[i]} aria-pressed={!opts.erase&&opts.color===i} onClick={()=>change({...opts,color:i,erase:false})}><i style={{background:c}}/></button>)}</div>
 <input aria-label="Espessura" type="range" min="1" max="12" value={opts.size} onChange={e=>change({...opts,size:+e.target.value})}/>
 <div className="row"><button type="button" disabled={!can[0]} aria-label="Desfazer" onClick={()=>command.current('undo')}><Undo2/></button>
 <button type="button" disabled={!can[1]} aria-label="Refazer" onClick={()=>command.current('redo')}><Redo2/></button>
 <button type="button" disabled={!can[2]} aria-label="Limpar folha" onClick={()=>{if(confirm('Limpar esta folha?'))command.current('clear')}}><Trash2/></button></div>
 {status.startsWith('Tentar')?<button type="button" onClick={()=>retry.current()}>{status}</button>:<small role="status">{status}</small>}
 </div><canvas ref={canvas} aria-label="Folha de anotações" onContextMenu={e=>e.preventDefault()}/></section>
}
