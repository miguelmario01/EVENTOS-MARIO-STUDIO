import {useCallback,useEffect,useState} from 'react';
import type {FormEvent} from 'react';
import {Link} from 'react-router-dom';
import {LayoutDashboard,CalendarDays,Users,LogOut,Plus,ArrowUpRight,ShieldCheck,Trash2,Edit3,CheckCircle2,KeyRound,ScanLine,Copy,Search,Activity} from 'lucide-react';
import Brand from './Brand';
import {api,errMsg,fmtDate} from './api';
import {themes} from './themes';
import type {EventRecord,GuestRecord,Stats} from './types';

/* ---------- formulário de evento ---------- */
type EForm={title:string;slug:string;category:string;host_names:string;event_date:string;time:string;venue_name:string;venue_address:string;venue_city:string;venue_maps_url:string;description:string;subtitle:string;status:'draft'|'published';cover_image:string;gallery:string;schedule:string;template_id:string;animation_id:string;rsvp_enabled:boolean;rsvp_note:string;accent:string;accent_soft:string};
const blankEvent:EForm={title:'',slug:'',category:'Casamento',host_names:'',event_date:'',time:'',venue_name:'',venue_address:'',venue_city:'',venue_maps_url:'',description:'',subtitle:'',status:'draft',cover_image:'',gallery:'',schedule:'',template_id:'',animation_id:'envelope',rsvp_enabled:true,rsvp_note:'',accent:'#C6A15B',accent_soft:'#F6F0E5'};
const categories=['Casamento','Aniversário','Festa infantil','Batizado','Corporativo','Outro'];
function toForm(e:EventRecord):EForm{return {title:e.title,slug:e.slug,category:e.category,host_names:e.host_names||'',event_date:e.event_date||'',time:e.time||'',venue_name:e.venue_name||'',venue_address:e.venue_address||'',venue_city:e.venue_city||'',venue_maps_url:e.venue_maps_url||'',description:e.description||'',subtitle:e.subtitle||'',status:e.status,cover_image:e.cover_image||'',gallery:e.gallery.join('\n'),schedule:e.schedule.map(s=>s.time?`${s.time} | ${s.title}`:s.title).join('\n'),template_id:e.template_id||'',animation_id:e.animation_id||'envelope',rsvp_enabled:e.rsvp_enabled,rsvp_note:e.rsvp_note||'',accent:e.accent||'#C6A15B',accent_soft:e.accent_soft||'#F6F0E5'}}
function toPayload(f:EForm){
  const lines=(s:string)=>s.split('\n').map(x=>x.trim()).filter(Boolean);
  return {...f,gallery:lines(f.gallery),schedule:lines(f.schedule).map(l=>{const i=l.indexOf('|');return i>=0?{time:l.slice(0,i).trim(),title:l.slice(i+1).trim()}:{time:'',title:l}})};
}
const publicLink=(slug:string)=>`${location.origin}/convite/${slug}`;
const statusLabel={pending:'Sem resposta',yes:'Confirmado',no:'Não vai'} as const;

export default function Admin(){
  const [auth,setAuth]=useState<'loading'|'out'|'in'>('loading');
  const [adminEmail,setAdminEmail]=useState('');
  const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[busy,setBusy]=useState(false);
  const [tab,setTab]=useState<'overview'|'events'|'guests'|'system'>('overview');
  const [events,setEvents]=useState<EventRecord[]>([]);
  const [stats,setStats]=useState<Stats|null>(null);
  const [error,setError]=useState('');
  const [form,setForm]=useState<EForm>(blankEvent);
  const [editing,setEditing]=useState<number|null>(null);

  const loadAll=useCallback(async()=>{
    try{const [e,s]=await Promise.all([api<{events:EventRecord[]}>('/admin/events'),api<Stats>('/admin/stats')]);setEvents(e.events);setStats(s)}
    catch(err){setError(errMsg(err))}
  },[]);
  useEffect(()=>{api<{email:string}>('/me').then(d=>{setAdminEmail(d.email);setAuth('in')}).catch(()=>setAuth('out'))},[]);
  useEffect(()=>{if(auth==='in')loadAll()},[auth,loadAll]);

  async function login(e:FormEvent){
    e.preventDefault();setError('');setBusy(true);
    try{const d=await api<{email:string}>('/login',{method:'POST',body:{email,password}});setAdminEmail(d.email);setPassword('');setAuth('in')}
    catch(err){setError(errMsg(err))}finally{setBusy(false)}
  }
  async function logout(){await api('/logout',{method:'POST'}).catch(()=>undefined);setAuth('out');setEvents([]);setStats(null)}
  async function saveEvent(e:FormEvent){
    e.preventDefault();setError('');
    try{
      await api(editing?`/admin/events/${editing}`:'/admin/events',{method:editing?'PUT':'POST',body:toPayload(form)});
      setForm(blankEvent);setEditing(null);await loadAll();
    }catch(err){setError(errMsg(err))}
  }
  async function togglePublish(ev:EventRecord){
    setError('');
    try{await api(`/admin/events/${ev.id}/publish`,{method:'POST',body:{status:ev.status==='published'?'draft':'published'}});await loadAll()}catch(err){setError(errMsg(err))}
  }
  async function deleteEvent(ev:EventRecord){
    if(!confirm(`Arquivar "${ev.title}"? O evento deixa de aparecer publicamente, mas todos os convidados, PINs, confirmações e check-ins serão preservados.`))return;
    setError('');
    try{await api(`/admin/events/${ev.id}`,{method:'DELETE'});if(editing===ev.id){setEditing(null);setForm(blankEvent)}await loadAll()}catch(err){setError(errMsg(err))}
  }
  function copy(t:string){navigator.clipboard?.writeText(t).catch(()=>undefined)}

  if(auth==='loading')return <div className="auth-screen"><p>A carregar…</p></div>;
  if(auth==='out')return <div className="auth-screen"><Link to="/" className="back-home">← Voltar ao site</Link><div className="auth-card"><Brand/><span className="section-kicker">ÁREA RESERVADA</span><h1>Bem-vindo<br/><em>de volta.</em></h1><p>Entre com a conta de administrador.</p>
    <form onSubmit={login}><label>Email de acesso</label><input type="email" value={email} onChange={e=>setEmail(e.target.value)} required autoComplete="username"/><label>Palavra-passe</label><input type="password" value={password} onChange={e=>setPassword(e.target.value)} required autoComplete="current-password"/><button className="button-gold full" disabled={busy}>{busy?'A entrar…':'Entrar no painel'} <ArrowUpRight size={16}/></button></form>{error&&<p className="error">{error}</p>}</div></div>;

  const nav=[['overview','Visão geral',LayoutDashboard],['events','Eventos',CalendarDays],['guests','Convidados',Users],['system','Verificador do sistema',Activity]] as const;
  return <div className="dashboard"><aside className="sidebar"><Brand/><div className="side-label">ESPAÇO DE TRABALHO</div>
    {nav.map(([id,label,Icon])=><button key={id} className={tab===id?'selected':''} onClick={()=>setTab(id)}><Icon size={17}/>{label}</button>)}
    <Link className="side-link" to="/checkin"><ScanLine size={17}/>Check-in</Link>
    <div className="side-bottom"><span><ShieldCheck size={15}/> Sessão iniciada</span><button onClick={logout}><LogOut size={16}/> Terminar sessão</button></div></aside>
    <section className="dash-main"><header className="dash-header"><div><span className="section-kicker">EVENTOS STUDIO MÁRIO / ADMINISTRAÇÃO</span><h1>{nav.find(n=>n[0]===tab)?.[1]}</h1></div><span className="user-chip">{adminEmail}</span></header>
    {error&&<p className="error">{error}</p>}

    {tab==='overview'&&<><div className="stat-grid">
      <div><span>EVENTOS</span><b>{stats?.events??'–'}</b><CalendarDays/></div><div><span>PUBLICADOS</span><b>{stats?.published??'–'}</b><CheckCircle2/></div>
      <div><span>CONVIDADOS</span><b>{stats?.guests??'–'}</b><Users/></div><div><span>PESSOAS ESPERADAS</span><b>{stats?.expected_people??'–'}</b><Users/></div>
      <div><span>CONFIRMADOS</span><b>{stats?.yes??'–'}</b><CheckCircle2/></div><div><span>NÃO VÃO</span><b>{stats?.no??'–'}</b><Users/></div>
      <div><span>SEM RESPOSTA</span><b>{stats?.pending??'–'}</b><Users/></div><div><span>JÁ ENTRARAM</span><b>{stats?.checked_in??'–'}</b><ScanLine/></div></div>
      <div className="dash-panel"><div className="panel-head"><div><span className="section-kicker">A SUA AGENDA</span><h2>Eventos</h2></div><button className="button-gold" onClick={()=>{setEditing(null);setForm(blankEvent);setTab('events')}}><Plus size={16}/> Criar evento</button></div>
        {events.length===0?<p className="muted">Ainda não existem eventos.</p>:events.map(ev=><div className="event-row" key={ev.id}><div><b>{ev.title}</b><span>{fmtDate(ev.event_date)}{ev.time?` · ${ev.time}`:''} · {ev.guest_count||0} convidado(s) · {ev.yes_count||0} confirmado(s) · {ev.checked_in_count||0} entrada(s)</span></div><span className="status">{ev.status==='published'?'Publicado':'Rascunho'}</span></div>)}</div></>}

    {tab==='events'&&<div className="dash-panel"><div className="panel-head"><div><span className="section-kicker">GESTÃO DE EVENTOS</span><h2>{editing?'Editar evento':'Novo evento'}</h2></div><button className="button-outline" onClick={()=>{setEditing(null);setForm(blankEvent)}}>Limpar</button></div>
      <form className="event-form" onSubmit={saveEvent}>
        <label>Nome do evento<input value={form.title} onChange={e=>setForm({...form,title:e.target.value})} required maxLength={120}/></label>
        <div className="form-two"><label>Anfitriões<input value={form.host_names} onChange={e=>setForm({...form,host_names:e.target.value})} maxLength={160}/></label><label>Categoria<select value={form.category} onChange={e=>setForm({...form,category:e.target.value})}>{categories.map(c=><option key={c}>{c}</option>)}</select></label></div>
        <label>Subtítulo<input value={form.subtitle} onChange={e=>setForm({...form,subtitle:e.target.value})} maxLength={200}/></label>
        <div className="form-two"><label>Data<input type="date" value={form.event_date} onChange={e=>setForm({...form,event_date:e.target.value})}/></label><label>Hora<input type="time" value={form.time} onChange={e=>setForm({...form,time:e.target.value})}/></label></div>
        <div className="form-two"><label>Local<input value={form.venue_name} onChange={e=>setForm({...form,venue_name:e.target.value})} maxLength={160}/></label><label>Cidade<input value={form.venue_city} onChange={e=>setForm({...form,venue_city:e.target.value})} maxLength={100}/></label></div>
        <label>Endereço<input value={form.venue_address} onChange={e=>setForm({...form,venue_address:e.target.value})} maxLength={240}/></label>
        <label>Link do Google Maps<input type="url" value={form.venue_maps_url} onChange={e=>setForm({...form,venue_maps_url:e.target.value})} placeholder="https://maps.google.com/…"/></label>
        <label>Descrição<textarea value={form.description} onChange={e=>setForm({...form,description:e.target.value})} maxLength={2000}/></label>
        <label>Imagem de capa (endereço da imagem)<input type="url" value={form.cover_image} onChange={e=>setForm({...form,cover_image:e.target.value})} placeholder="https://…"/></label>
        <label>Galeria (um endereço de imagem por linha, máx. 12)<textarea value={form.gallery} onChange={e=>setForm({...form,gallery:e.target.value})}/></label>
        <label>Programação (uma linha por momento: 16:00 | Cerimónia)<textarea value={form.schedule} onChange={e=>setForm({...form,schedule:e.target.value})}/></label>
        <label>Modelo visual do convite<select value={form.template_id} onChange={e=>{const t=themes.find(x=>x.id===e.target.value);setForm({...form,template_id:e.target.value,accent:t?t.accent:form.accent})}}><option value="">Predefinido</option>{themes.map(t=><option key={t.id} value={t.id}>{t.category} — {t.name}</option>)}</select></label>
        <label>Animação de abertura<select value={form.animation_id} onChange={e=>setForm({...form,animation_id:e.target.value})}>
          <option value="envelope">Envelope clássico</option><option value="cinematic">Revelação cinematográfica</option><option value="zoom">Zoom suave</option><option value="fade">Desvanecer elegante</option><option value="gold">Brilho dourado</option><option value="curtain">Cortinas</option>
        </select></label>
        <div className="form-two"><label>Cor principal<input type="color" value={form.accent} onChange={e=>setForm({...form,accent:e.target.value})}/></label><label>Cor secundária<input type="color" value={form.accent_soft} onChange={e=>setForm({...form,accent_soft:e.target.value})}/></label></div>
        <label className="check-row"><input type="checkbox" checked={form.rsvp_enabled} onChange={e=>setForm({...form,rsvp_enabled:e.target.checked})}/> Permitir confirmações de presença</label>
        <label>Nota junto às confirmações (opcional)<input value={form.rsvp_note} onChange={e=>setForm({...form,rsvp_note:e.target.value})} maxLength={300}/></label>
        {editing&&<label>Endereço do convite (slug)<input value={form.slug} onChange={e=>setForm({...form,slug:e.target.value})}/></label>}
        <label>Estado<select value={form.status} onChange={e=>setForm({...form,status:e.target.value as 'draft'|'published'})}><option value="draft">Rascunho</option><option value="published">Publicado</option></select></label>
        <button className="button-gold">{editing?'Guardar alterações':'Criar evento'} <ArrowUpRight size={16}/></button></form>
      <div className="event-list">{events.map(ev=><div className="event-row" key={ev.id}><div><b>{ev.title}</b><span>{ev.category} · {ev.status==='published'?'Publicado':'Rascunho'}</span>{ev.status==='published'&&<span className="link-box">{publicLink(ev.slug)} <button type="button" onClick={()=>copy(publicLink(ev.slug))} aria-label="Copiar link"><Copy size={13}/></button> <a href={publicLink(ev.slug)} target="_blank" rel="noopener noreferrer">abrir</a></span>}</div>
        <div className="row-actions"><button onClick={()=>{setEditing(ev.id);setForm(toForm(ev));window.scrollTo({top:0,behavior:'smooth'})}} aria-label="Editar"><Edit3 size={16}/></button><button onClick={()=>togglePublish(ev)}>{ev.status==='published'?'Despublicar':'Publicar'}</button><button onClick={()=>deleteEvent(ev)} aria-label="Eliminar"><Trash2 size={16}/></button></div></div>)}</div></div>}

    {tab==='guests'&&<GuestsTab events={events} onChanged={loadAll} setError={setError}/>}
    {tab==='system'&&<SystemCheckTab setError={setError}/>}
    </section></div>;
}

/* ---------- verificador do sistema ---------- */
type SystemCheck = { name:string; status:'ok'|'warning'|'error'; detail:string; action?:string };
function SystemCheckTab({setError}:{setError:(m:string)=>void}){
  const [checks,setChecks]=useState<SystemCheck[]>([]);
  const [checkedAt,setCheckedAt]=useState('');
  const [loading,setLoading]=useState(false);
  const run=useCallback(async()=>{
    setLoading(true);setError('');
    try{const result=await api<{checks:SystemCheck[];checked_at:string}>('/admin/system-checks');setChecks(result.checks);setCheckedAt(result.checked_at)}
    catch(err){setError(errMsg(err))}
    finally{setLoading(false)}
  },[setError]);
  useEffect(()=>{void run()},[run]);
  const labels={ok:'Aprovado',warning:'Aviso',error:'Erro'};
  return <div className="dash-panel system-checks">
    <div className="panel-head"><div><span className="section-kicker">DIAGNÓSTICO TÉCNICO</span><h2>Verificador do Sistema</h2><p className="muted">Os resultados abaixo são obtidos através de verificações executadas no servidor.</p></div><button className="button-gold" onClick={()=>void run()} disabled={loading}><Activity size={15}/>{loading?'A verificar…':'Executar novamente'}</button></div>
    {checkedAt&&<p className="muted">Última verificação: {new Date(checkedAt).toLocaleString('pt-PT')}</p>}
    {checks.map((item)=><div className="system-check-row" key={item.name}><div><b>{item.name}</b><p>{item.detail}</p>{item.action&&<small>Sugestão: {item.action}</small>}</div><span className={`system-status ${item.status}`}>{labels[item.status]}</span></div>)}
    {!checks.length&&!loading&&<p className="muted">Ainda não existem resultados. Execute a verificação.</p>}
  </div>;
}

/* ---------- convidados ---------- */
type GForm={id:number|null;name:string;contact:string;allowed:number;status:'pending'|'yes'|'no';message:string};
const blankGuest:GForm={id:null,name:'',contact:'',allowed:0,status:'pending',message:''};

function GuestsTab({events,onChanged,setError}:{events:EventRecord[];onChanged:()=>void;setError:(m:string)=>void}){
  const [eventId,setEventId]=useState('');
  const [q,setQ]=useState(''),[filter,setFilter]=useState('all');
  const [guests,setGuests]=useState<GuestRecord[]>([]);
  const [stats,setStats]=useState<Stats|null>(null);
  const [g,setG]=useState<GForm>(blankGuest);
  useEffect(()=>{if(!eventId&&events.length)setEventId(String(events[0].id))},[events,eventId]);

  const load=useCallback(async()=>{
    if(!eventId)return;
    try{
      const qs=new URLSearchParams();if(q.trim())qs.set('q',q.trim());if(filter!=='all')qs.set('filter',filter);
      const [list,st]=await Promise.all([api<{guests:GuestRecord[]}>(`/admin/events/${eventId}/guests?${qs}`),api<Stats>(`/admin/stats?event=${eventId}`)]);
      setGuests(list.guests);setStats(st);
    }catch(err){setError(errMsg(err))}
  },[eventId,q,filter,setError]);
  useEffect(()=>{const t=setTimeout(load,250);return()=>clearTimeout(t)},[load]);

  async function save(e:FormEvent){
    e.preventDefault();setError('');
    const body={name:g.name,contact:g.contact,allowed_companions:g.allowed,rsvp_status:g.status,rsvp_message:g.message};
    try{await api(g.id?`/admin/guests/${g.id}`:`/admin/events/${eventId}/guests`,{method:g.id?'PUT':'POST',body});setG(blankGuest);await load();onChanged()}catch(err){setError(errMsg(err))}
  }
  async function toggle(x:GuestRecord){setError('');try{await api(`/admin/guests/${x.id}/checkin`,{method:'POST',body:{checked_in:!x.checked_in}});await load();onChanged()}catch(err){setError(errMsg(err))}}
  async function newPin(x:GuestRecord){if(!confirm(`Gerar um novo PIN para ${x.name}? O PIN anterior deixa de funcionar.`))return;setError('');try{await api(`/admin/guests/${x.id}/pin`,{method:'POST'});await load()}catch(err){setError(errMsg(err))}}
  async function remove(x:GuestRecord){if(!confirm(`Eliminar ${x.name}?`))return;setError('');try{await api(`/admin/guests/${x.id}`,{method:'DELETE'});await load();onChanged()}catch(err){setError(errMsg(err))}}

  return <div className="dash-panel"><span className="section-kicker">GESTÃO DE CONVIDADOS</span><h2>Convidados & check-in</h2>
    {events.length===0?<p className="muted">Crie primeiro um evento.</p>:<>
    <label className="event-picker">Evento<select value={eventId} onChange={e=>{setEventId(e.target.value);setG(blankGuest)}}>{events.map(ev=><option key={ev.id} value={ev.id}>{ev.title}</option>)}</select></label>
    {stats&&<p className="muted">{stats.guests} convidado(s) · {stats.yes} confirmado(s) · {stats.no} não vão · {stats.pending} sem resposta · <b>{stats.checked_in} já entraram</b> · {stats.expected_people} pessoa(s) esperadas</p>}
    <form className="guest-form" onSubmit={save}>
      <input value={g.name} onChange={e=>setG({...g,name:e.target.value})} required placeholder="Nome do convidado" maxLength={120}/>
      <input value={g.contact} onChange={e=>setG({...g,contact:e.target.value})} placeholder="Contacto" maxLength={120}/>
      <label>Acompanhantes<input type="number" min="0" max="20" value={g.allowed} onChange={e=>setG({...g,allowed:Number(e.target.value)})}/></label>
      <select value={g.status} onChange={e=>setG({...g,status:e.target.value as GForm['status']})}><option value="pending">Sem resposta</option><option value="yes">Confirmado</option><option value="no">Não vai</option></select>
      <button className="button-gold"><Plus size={15}/> {g.id?'Guardar':'Adicionar'}</button>
      {g.id&&<button type="button" className="button-outline" onClick={()=>setG(blankGuest)}>Cancelar</button>}
    </form>
    <div className="toolbar"><label className="search"><Search size={14}/><input value={q} onChange={e=>setQ(e.target.value)} placeholder="Pesquisar por nome, contacto ou PIN"/></label>
      <select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Todos</option><option value="in">Já entraram</option><option value="out">Ainda não entraram</option><option value="yes">Confirmados</option><option value="no">Não vão</option><option value="pending">Sem resposta</option></select></div>
    <div className="guest-table"><div className="guest-table-head"><b>Nome</b><b>PIN</b><b>Entrada</b><b>Ações</b></div>
      {guests.map(x=><div className="guest-table-row" key={x.id}>
        <span>{x.name}<small>{x.contact||'Sem contacto'} · {statusLabel[x.rsvp_status]} · +{x.allowed_companions}{x.rsvp_message?` · “${x.rsvp_message}”`:''}</small></span>
        <span className="pin-chip"><KeyRound size={12}/> {x.checkin_pin}</span>
        <button className={x.checked_in?'checked':'pending'} onClick={()=>toggle(x)}>{x.checked_in?'Presente':'Marcar entrada'}</button>
        <span className="row-actions"><button onClick={()=>setG({id:x.id,name:x.name,contact:x.contact||'',allowed:x.allowed_companions,status:x.rsvp_status,message:x.rsvp_message||''})} aria-label="Editar convidado"><Edit3 size={15}/></button><button onClick={()=>newPin(x)} aria-label="Novo PIN"><KeyRound size={15}/></button><button onClick={()=>remove(x)} aria-label="Eliminar convidado"><Trash2 size={15}/></button></span></div>)}
      {guests.length===0&&<p className="muted">Sem convidados para esta pesquisa.</p>}</div></>}</div>;
}
