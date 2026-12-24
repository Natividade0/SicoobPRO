'use client'
import {useEffect,useRef,useState, type FormEvent} from 'react'
import {Moon,Sun,LogOut,Eye,EyeOff,Mail,LockKeyhole,Check,FolderClosed,NotebookPen,ClipboardList,House,Pencil,Trash2,Plus,CalendarDays,X} from 'lucide-react'
import {sync} from './local.mjs'
import Paper from '../app/paper'

const pas=['Matriz','Guariba','Jaboticabal','Pradópolis','Dumont','Taquaritinga','Matão','Lençóis Paulista']
type User={email:string,id:string}
type Task={pa?:number,ink?:any[],id:string,title:string,details:string,day:string,done:number}
function message(e:unknown){return e instanceof Error&&!(e instanceof TypeError)?e.message:'Verifique sua conexão e tente novamente.'}
function Logo(){return <div className="brand"><span className="logo"><Check size={24} strokeWidth={3}/></span>Sicoob <b>PRO</b></div>}
function Art(){return <div className="art" aria-hidden="true">
 <div className="orbit"/><div className="book"><div className="pages"/><div className="cover"><i/><i/><i/><i/><i/><i/><i/>
 <div className="seal"><Check strokeWidth={3} size={50}/></div><div className="strap"/></div></div>
 <div className="stylus"/><span className="spark">✦</span><span className="dot">✦</span>
</div>}
export default function Organizer({send,local=false}:{send:(op:string,body?:object)=>Promise<any>,local?:boolean}){
 const [user,setUser]=useState<User|null>(null),[signup,register]=useState(false),[visible,show]=useState(false)
 const [busy,setBusy]=useState(false),[error,warn]=useState(''),[dark,theme]=useState(false)
 const [pa,select]=useState(-1),[book,open]=useState(false),[tasks,list]=useState<Task[]>([])
 const [draft,edit]=useState<Task|null>(null),[remove,ask]=useState(false),dialog=useRef<HTMLDialogElement>(null)
 const [pending,saving]=useState(false),[loaded,ready]=useState(false)
 const [connection,status]=useState('')
 useEffect(()=>{
  function refresh(){
   if(pa>=0&&!draft&&!busy)send('list',{pa}).then(list).catch(()=>{})
  }
  function state(e:any){status(e.detail)}
  window.addEventListener('refreshPA',refresh);window.addEventListener('syncstatus',state)
  return ()=>{window.removeEventListener('refreshPA',refresh);window.removeEventListener('syncstatus',state)}
 },[pa,draft,busy,send])
 const [settings,configure]=useState(false)
 const note=useRef<any[]>([]),taskRef=useRef<Task|null>(null)
 const latest=useRef({draft,pa})
 latest.current={draft,pa}
 const inkSend=useRef(async(op:string,b:any)=>{
   if(op==='read')return note.current.slice(b.cursor,b.cursor+64).map((e,i)=>({...e,seq:b.cursor+i+1}))
   const events=[...note.current,...b.events.filter((e:any)=>!note.current.some(x=>x.id===e.id))]
   const t=taskRef.current!
   if(t.id){
    try{taskRef.current=await send('edit',{...t,ink:events})}
    catch(e){if(!message(e).startsWith('Conflito'))throw e;warn(message(e))}
    list(old=>old.map(x=>x.id===t.id?taskRef.current!:x))
   }
   else await send('draft',{...latest.current.draft,pa:latest.current.pa,ink:events})
   note.current=events
   return {}
 }).current
 function home(){select(-1);open(false);list([]);edit(null);warn('');ready(false);saving(false)}
 function reset(){status('');configure(false);delete (window as any).receber;home();setUser(null);sessionStorage.removeItem('access');show(false);register(false)}
 useEffect(()=>{
  theme(localStorage.getItem('mode')==='dark'||(!localStorage.getItem('mode')&&matchMedia('(prefers-color-scheme:dark)').matches))
  function expire(){reset();warn('Sessão expirada. Entre novamente.')}
  function restore(e:PageTransitionEvent){if(e.persisted)location.reload()}
  window.addEventListener('expired',expire);window.addEventListener('pageshow',restore)
  if(!local&&sessionStorage.getItem('access')){setBusy(true);send('me').then(setUser).catch(()=>{}).finally(()=>setBusy(false))}
  return ()=>{window.removeEventListener('expired',expire);window.removeEventListener('pageshow',restore)}
 },[])
 useEffect(()=>{
  if(!local)return
  const host=window as Window & {proBack?:()=>boolean}
  host.proBack=()=>{
   if(pending||busy)return true
   if(settings&&pa<0){configure(false);return true}
   if(draft){edit(null);warn('');return true}
   if(book){open(false);return true}
   if(pa>=0){home();return true}
   if(signup){register(false);warn('');return true}
   return false
  }
  return ()=>{delete host.proBack}
 })
 useEffect(()=>{if(draft)dialog.current?.showModal()},[draft])
 async function run(action:()=>Promise<void>){
  if(busy)return
  setBusy(true);warn('')
  try{await action()}catch(e){warn(message(e))}finally{setBusy(false)}
 }
 function auth(e:FormEvent<HTMLFormElement>){
  e.preventDefault()
  const values=new FormData(e.currentTarget)
  run(async()=>{
   const v=await send(signup?'register':'login',Object.fromEntries(values))
   if(!local)sessionStorage.setItem('access',v.token)
   setUser({id:v.id,email:v.email});show(false)
  })
 }
 const toggle=<button className="square" title="Alternar tema" aria-label="Alternar tema" onClick={()=>{localStorage.setItem('mode',dark?'light':'dark');theme(!dark)}}>{dark?<Sun/>:<Moon/>}</button>
 const alert=error&&<p role="alert">{error}</p>
 function enter(i:number){
  select(i);ready(false)
  run(async()=>{list(await send('list',{pa:i}));ready(true)})
 }
 function modify(t:Task,del=false){taskRef.current=t;note.current=t.ink||[];warn('');ask(del);edit(t)}
 function save(t:Task,del=false){
  run(async()=>{
   const data={...t,...(draft?{version:(taskRef.current as any)?.version}:{}),id:t.id||crypto.randomUUID(),pa:t.pa??pa,title:t.title.trim(),ink:draft?note.current:t.ink}
   await send(del?'delete':t.id?'edit':'create',data)
   if(!t.id)await send('dismiss',{pa})
   list(await send('list',{pa}))
   edit(null)
  })
 }
 return <div className={'app '+(dark?'dark':'')}>
 {!user?<main className="login">
  <div className="switch">{toggle}</div>
  <section className="access">
   <div className="intro"><Logo/><Art/><h2>Atividades e<br/>anotações por PA</h2></div>
   <form onSubmit={auth} className="auth">
    <div className="mobile"><Logo/></div>
    <h1>{signup?'Criar conta':'Entrar'}</h1>
    {local&&<small>Conta e dados salvos neste aparelho.</small>}
    <label>E-mail<div className="field"><Mail/><input required name="email" type="email" placeholder="seu@email.com" autoComplete="username" maxLength={254}/></div></label>
    <label>Senha<div className="field"><LockKeyhole/><input required name="password" minLength={10} maxLength={200} type={visible?'text':'password'} placeholder={signup?'Mínimo de 10 caracteres':'Sua senha'} autoComplete={signup?'new-password':'current-password'}/><button type="button" aria-label={visible?'Ocultar senha':'Mostrar senha'} onClick={()=>show(!visible)}>{visible?<EyeOff/>:<Eye/>}</button></div></label>
    {signup&&<small>Use uma senha exclusiva para este organizador. Não use sua senha bancária.</small>}
    {alert}<button disabled={busy} className="primary">{busy?'Aguarde…':signup?'Criar conta':'Entrar'}</button>
    <p>{signup?'Já tem conta?':'Primeiro acesso?'} <button type="button" className="link" disabled={busy} onClick={()=>{register(!signup);show(false);warn('')}}>{signup?'Entrar':'Criar conta'}</button></p>
   </form>
  </section>
 </main>:pa<0?<><header><Logo/><div className="row"><small className="email">{user.email}</small>{toggle}<button disabled={busy} onClick={()=>run(async()=>{await send('logout');reset()})}><LogOut/>Sair</button></div></header>
 <main className="home"><div className="between"><h1>Meus PAs</h1><button onClick={()=>{warn('');configure(true)}}>Configurações</button></div>
 <div className="row quick"><button className="waiting" onClick={()=>enter(8)}>Pendentes</button><button className="done" onClick={()=>enter(9)}>Concluídas</button></div>
 {settings&&<div className="backup"><div className="between"><h2>Backup e restauração</h2><button onClick={()=>configure(false)}><X/></button></div>
 <p>Arquivo protegido pelo e-mail e pela senha desta conta. Restaure com as mesmas credenciais.</p>
 <button disabled={busy} onClick={()=>run(async()=>{(window as any).Arquivos.exportar(await send('export'))})}>Exportar backup</button>
 <button disabled={busy} onClick={()=>{(window as any).receber=(file:string)=>{delete (window as any).receber;run(async()=>{const result=await send('import',{file});window.alert(result)})};(window as any).Arquivos.importar()}}>Importar backup</button>
 <label>Servidor de sincronização<input type="url" placeholder="https://servidor/sync" defaultValue={localStorage.getItem('sync-server:'+user.id)||''} id="server"/></label>
 <button onClick={()=>{
 const v=(document.getElementById('server') as HTMLInputElement).value.trim()
 if(v&&!/^https:\/\/[^/?#@]+\/sync$/.test(v)){warn('Use HTTPS e o caminho /sync.');return}
 if(v&&!confirm('Use somente um servidor de confiança. Autorizar a sincronização desta conta?'))return
 localStorage.setItem('sync-server:'+user.id,v);status(v?'Sincronizando…':'Desativado');sync()
 }}>Salvar servidor</button><button onClick={()=>run(async()=>window.alert(await send('recover')))}>Revisar conflitos</button><small>{connection}</small>
 </div>}{alert}
 <div className="folders">{pas.map((name,i)=><button disabled={busy} key={name} onClick={()=>enter(i)}><span className="folder"><FolderClosed/></span>{name}</button>)}</div></main></>:
 <div className="inside">
 <header><div className="row"><button className="square" disabled={busy||pending} title="Voltar aos PAs" aria-label="Voltar aos PAs" onClick={home}><House/></button><h2>{pas[pa]||['Pendentes','Concluídas'][pa-8]}</h2></div>
 {toggle}</header>
 <main className="activities">
 <div className="between"><h1>Atividades</h1>{pa<8&&<button className="primary" disabled={!loaded||busy} onClick={()=>run(async()=>{
 const last=await send('resume',{pa})
 if(last&&confirm('Retomar a atividade que ficou em rascunho?'))modify(last)
 else {await send('dismiss',{pa});modify({id:'',title:'',details:'',day:'',done:0})}
 })}><Plus/>Adicionar atividade</button>}</div>
 {!draft&&alert}
 {!loaded?busy?<p>Carregando…</p>:<button onClick={()=>enter(pa)}>Tentar novamente</button>:!tasks.length?<div className="empty"><ClipboardList size={48}/><h3>Nenhuma atividade</h3></div>:tasks.map(t=><article key={t.id}>
 <div className="copy" onClick={()=>modify(t)}>{pa>=8&&<small>{pas[t.pa!]}</small>}<h3>{t.title}</h3>{t.details&&<p>{t.details}</p>}{!t.day&&pa>=8&&<small>Sem data</small>}{t.day&&<small><CalendarDays size={17}/>{t.day.split('-').reverse().join('/')}</small>}</div>
 <div className="row"><button disabled={busy} className={t.done?'done':'waiting'} title={t.done?'Marcar como pendente':'Concluir atividade'} onClick={()=>save({...t,done:1-t.done})}>{t.done?<><Check/>Concluída</>:<><span className="circle"/>Pendente</>}</button>
 <button className="square" aria-label="Editar" disabled={busy} onClick={()=>modify(t)}><Pencil/></button>
 <button className="square" aria-label="Excluir" disabled={busy} onClick={()=>modify(t,true)}><Trash2/></button></div>
 </article>)}
 </main>
 {draft&&<dialog ref={dialog} onCancel={e=>{e.preventDefault();if(!busy&&!pending){edit(null);warn('')}}}>
 <form onSubmit={e=>{e.preventDefault();if(!pending)save(draft,remove)}}>
 <div className="between"><h2>{remove?'Excluir atividade?':draft.id?'Editar atividade':'Adicionar atividade'}</h2><button type="button" aria-label="Fechar" disabled={busy||pending} onClick={()=>{edit(null);warn('')}}><X/></button></div>
 {remove?<p>{draft.title}</p>:<>
 <label>Título<input autoFocus required pattern={".*\\S.*"} maxLength={160} value={draft.title} onChange={e=>edit({...draft,title:e.target.value})}/></label>
 <label>Descrição (opcional)<textarea rows={3} maxLength={5000} value={draft.details} onChange={e=>edit({...draft,details:e.target.value})}/></label>
 <div className="inline"><strong>Observações manuscritas</strong><Paper uid={user.id+':'+(draft.id||'new')} pa={draft.pa??pa} send={inkSend} dark={dark} saving={saving} local/></div>
 <label>Data (opcional)<input type="date" value={draft.day} onChange={e=>edit({...draft,day:e.target.value})}/></label>
 <div className="row">{['Pendente','Concluída'].map((v,i)=><button key={v} type="button" className={draft.done===i?(i?'done':'waiting'):'square'} onClick={()=>edit({...draft,done:i})}>{v}</button>)}</div></>}
 {alert}<button className={remove?'delete':'primary'} disabled={busy||pending}>{remove?'Excluir':'Salvar'}</button>
 </form></dialog>}
 </div>}
 </div>
}
