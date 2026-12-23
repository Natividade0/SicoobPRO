'use client'
import {useEffect,useRef,useState, type FormEvent} from 'react'
import {Moon,Sun,LogOut,Eye,EyeOff,Mail,LockKeyhole,Check,FolderClosed,NotebookPen,ClipboardList,House,Pencil,Trash2,Plus,CalendarDays,X} from 'lucide-react'
import Paper from './paper'

const pas=['Matriz','Guariba','Jaboticabal','Pradópolis','Dumont','Taquaritinga','Matão','Lençóis Paulista']
type User={email:string,id:string}
type Task={id:string,title:string,details:string,day:string,done:number}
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
 function home(){select(-1);open(false);list([]);edit(null);warn('');ready(false);saving(false)}
 function reset(){home();setUser(null);sessionStorage.removeItem('access');show(false);register(false)}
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
 function modify(t:Task,del=false){warn('');ask(del);edit(t)}
 function save(t:Task,del=false){
  run(async()=>{
   const data={...t,id:t.id||crypto.randomUUID(),title:t.title.trim()}
   await send(del?'delete':t.id?'edit':'create',{...data,pa})
   list(old=>{const rows=del?old.filter(x=>x.id!==t.id):t.id?old.map(x=>x.id===t.id?data:x):[data,...old];return rows.sort((a,b)=>a.done-b.done)})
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
 <main className="home"><h1>Meus PAs</h1>{alert}
 <div className="folders">{pas.map((name,i)=><button disabled={busy} key={name} onClick={()=>enter(i)}><span className="folder"><FolderClosed/></span>{name}</button>)}</div></main></>:
 <div className="inside">
 <header><div className="row"><button className="square" disabled={busy||pending} title="Voltar aos PAs" aria-label="Voltar aos PAs" onClick={home}><House/></button><h2>{pas[pa]}</h2></div>
 <nav>{['Atividades','Anotações'].map((title,i)=><button key={title} disabled={busy||pending} aria-pressed={book===!!i} onClick={()=>{warn('');open(!!i)}}>{i?<NotebookPen/>:<ClipboardList/>}{title}</button>)}</nav>{toggle}</header>
 {book?<Paper pa={pa} uid={user.id} send={send} dark={dark} saving={saving} local={local}/>:<main className="activities">
 <div className="between"><h1>Atividades</h1><button className="primary" disabled={!loaded||busy} onClick={()=>modify({id:'',title:'',details:'',day:'',done:0})}><Plus/>Adicionar atividade</button></div>
 {!draft&&alert}
 {!loaded?busy?<p>Carregando…</p>:<button onClick={()=>enter(pa)}>Tentar novamente</button>:!tasks.length?<div className="empty"><ClipboardList size={48}/><h3>Nenhuma atividade neste PA</h3></div>:tasks.map(t=><article key={t.id}>
 <div className="copy"><h3>{t.title}</h3>{t.details&&<p>{t.details}</p>}{t.day&&<small><CalendarDays size={17}/>{t.day.split('-').reverse().join('/')}</small>}</div>
 <div className="row"><button disabled={busy} className={t.done?'done':'waiting'} title={t.done?'Marcar como pendente':'Concluir atividade'} onClick={()=>save({...t,done:1-t.done})}>{t.done?<><Check/>Concluída</>:<><span className="circle"/>Pendente</>}</button>
 <button className="square" aria-label="Editar" disabled={busy} onClick={()=>modify(t)}><Pencil/></button>
 <button className="square" aria-label="Excluir" disabled={busy} onClick={()=>modify(t,true)}><Trash2/></button></div>
 </article>)}
 </main>}
 {draft&&<dialog ref={dialog} onCancel={e=>{e.preventDefault();if(!busy){edit(null);warn('')}}}>
 <form onSubmit={e=>{e.preventDefault();save(draft,remove)}}>
 <div className="between"><h2>{remove?'Excluir atividade?':draft.id?'Editar atividade':'Adicionar atividade'}</h2><button type="button" aria-label="Fechar" disabled={busy} onClick={()=>{edit(null);warn('')}}><X/></button></div>
 {remove?<p>{draft.title}</p>:<>
 <label>Título<input autoFocus required pattern={".*\\S.*"} maxLength={160} value={draft.title} onChange={e=>edit({...draft,title:e.target.value})}/></label>
 <label>Descrição (opcional)<textarea rows={3} maxLength={5000} value={draft.details} onChange={e=>edit({...draft,details:e.target.value})}/></label>
 <label>Data (opcional)<input type="date" value={draft.day} onChange={e=>edit({...draft,day:e.target.value})}/></label>
 <div className="row">{['Pendente','Concluída'].map((v,i)=><button key={v} type="button" className={draft.done===i?(i?'done':'waiting'):'square'} onClick={()=>edit({...draft,done:i})}>{v}</button>)}</div></>}
 {alert}<button className={remove?'delete':'primary'} disabled={busy}>{remove?'Excluir':'Salvar'}</button>
 </form></dialog>}
 </div>}
 </div>
}
