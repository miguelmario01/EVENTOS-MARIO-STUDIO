import {useEffect,useState} from 'react'; import type {FormEvent} from 'react';
import {useParams} from 'react-router-dom';
import {CalendarDays,MapPin,Heart,Check,Clock,MessageCircle,Share2,Copy} from 'lucide-react';
import {api,errMsg,fmtDate} from './api';
import {themes} from './themes';
import type {PublicEvent} from './types';

export default function Invitation(){
  const {slug}=useParams();
  const [event,setEvent]=useState<PublicEvent|null>(null);
  const [loading,setLoading]=useState(true);
  const [opened,setOpened]=useState(false);
  const [name,setName]=useState(''),[contact,setContact]=useState(''),[attending,setAttending]=useState('yes'),[count,setCount]=useState(0),[message,setMessage]=useState(''),[website,setWebsite]=useState('');
  const [sent,setSent]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  useEffect(()=>{if(!slug)return;api<{event:PublicEvent}>(`/public/events/${slug}`).then(d=>setEvent(d.event)).catch(()=>setEvent(null)).finally(()=>setLoading(false))},[slug]);
  async function submit(e:FormEvent){
    e.preventDefault();setError('');setBusy(true);
    try{await api(`/public/events/${slug}/rsvp`,{method:'POST',body:{name,contact:contact||undefined,attending:attending==='yes',companions:attending==='yes'?count:0,message:message||undefined,website}});setSent(true)}
    catch(err){setError(errMsg(err))}finally{setBusy(false)}
  }
  if(loading)return <main className="invite-missing"><span>EVENTOS STUDIO MÁRIO</span><p>A carregar convite…</p></main>;
  if(!event)return <main className="invite-missing"><span>EVENTOS STUDIO MÁRIO</span><h1>Um momento especial<br/><em>está a caminho.</em></h1><p>Este convite não está disponível ou ainda não foi publicado.</p></main>;
  const theme=themes.find(t=>t.id===event.template_id)||themes[0];
  const accent=event.accent||theme.accent, soft=event.accent_soft||'#f6f0e5';
  const place=[event.venue_name,event.venue_address,event.venue_city].filter(Boolean).join(' · ');
  return <main className={`invite-page animation-${event.animation_id||'envelope'}`} style={{backgroundImage:`linear-gradient(#17130fb0,#17130fbb),url(${event.cover_image||theme.image})`}}>
    {!opened?<div className="envelope-wrap"><div className="envelope"><div className="envelope-flap"></div><div className="envelope-letter">E<span>✦</span>M</div></div><p>Tem uma celebração à sua espera</p><button className="button-gold" onClick={()=>setOpened(true)}>Abrir convite <Heart size={16}/></button></div>
    :<section className="invite-card" style={{background:soft}}>
      <span className="invite-brand">EVENTOS STUDIO MÁRIO</span><div className="invite-ornament" style={{color:accent}}>✦</div>
      <p className="invite-pretitle">COM ALEGRIA, CONVIDAMOS PARA</p>
      <h1>{event.title}</h1>
      {event.subtitle&&<p className="invite-sub">{event.subtitle}</p>}
      {event.host_names&&<p className="invite-hosts">{event.host_names}</p>}
      <div className="invite-divider" style={{background:accent}}></div>
      {event.cover_image&&<img className="invite-cover" src={event.cover_image} alt={event.title}/>}
      {event.description&&<p className="invite-desc">{event.description}</p>}
      <div className="invite-meta"><span><CalendarDays style={{color:accent}}/>{fmtDate(event.event_date)}</span>{event.time&&<span><Clock style={{color:accent}}/>{event.time}</span>}<span><MapPin style={{color:accent}}/>{place||'Local a confirmar'}</span></div>
      {event.venue_maps_url&&<a className="button-gold maps-btn" href={event.venue_maps_url} target="_blank" rel="noopener noreferrer">Abrir no mapa <MapPin size={15}/></a>}
      {event.schedule.length>0&&<div className="invite-schedule"><h2>Programa</h2>{event.schedule.map((s,i)=><div key={i}><b>{s.time}</b><span>{s.title}</span></div>)}</div>}
      {event.gallery.length>0&&<div className="invite-gallery">{event.gallery.map((g,i)=><img key={i} src={g} alt={`Foto ${i+1}`} loading="lazy"/>)}</div>}
      <div className="rsvp-box"><h2>Confirme a sua presença</h2>
        {!event.rsvp_enabled?<p className="muted">As confirmações de presença estão encerradas.</p>
        :sent?<div className="success"><Check/> Obrigado! A sua resposta foi registada.</div>
        :<form onSubmit={submit}>
          {event.rsvp_note&&<p className="muted">{event.rsvp_note}</p>}
          <input value={name} onChange={e=>setName(e.target.value)} required maxLength={120} placeholder="Nome completo"/>
          <input value={contact} onChange={e=>setContact(e.target.value)} maxLength={120} placeholder="Contacto (telefone ou email)"/>
          <select value={attending} onChange={e=>setAttending(e.target.value)}><option value="yes">Estarei presente</option><option value="no">Não poderei comparecer</option></select>
          {attending==='yes'&&<label className="party-count">Acompanhantes <input type="number" min="0" max="10" value={count} onChange={e=>setCount(Number(e.target.value))}/></label>}
          <textarea value={message} onChange={e=>setMessage(e.target.value)} maxLength={500} placeholder="Mensagem (opcional)"/>
          <input className="hp" tabIndex={-1} autoComplete="off" aria-hidden="true" value={website} onChange={e=>setWebsite(e.target.value)} placeholder="Não preencher"/>
          {error&&<p className="error">{error}</p>}
          <button className="button-gold full" disabled={busy}>{busy?'A enviar…':'Enviar confirmação'}</button>
        </form>}
      </div>
      <div className="invite-share">
        <a className="button-gold" href={`https://wa.me/?text=${encodeURIComponent(`Olá! Tenho o prazer de te convidar para ${event.title}. Consulta o convite aqui: ${window.location.href}`)}`} target="_blank" rel="noopener noreferrer"><MessageCircle size={15}/> Enviar pelo WhatsApp</a>
        <button className="button-outline" type="button" onClick={()=>{navigator.clipboard?.writeText(window.location.href).then(()=>alert('Link copiado.')).catch(()=>alert('Não foi possível copiar automaticamente.'))}}><Copy size={15}/> Copiar link</button>
        <button className="button-outline" type="button" onClick={()=>{if(navigator.share) navigator.share({title:event.title,text:`Convite: ${event.title}`,url:window.location.href}).catch(()=>undefined); else navigator.clipboard?.writeText(window.location.href).then(()=>alert('Link copiado.')).catch(()=>undefined)}}><Share2 size={15}/> Partilhar</button>
      </div>
      <small>COM CARINHO · EVENTOS STUDIO MÁRIO</small></section>}
  </main>;
}
