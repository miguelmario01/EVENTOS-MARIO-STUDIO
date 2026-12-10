import {useEffect,useRef,useState} from 'react'; import type {FormEvent} from 'react';
import {Link} from 'react-router-dom';
import {ShieldCheck,CheckCircle2,XCircle,LogIn} from 'lucide-react';
import {api,ApiError,errMsg} from './api';
import type {EventRecord} from './types';

type Result={status:string;message:string;guest_name?:string;event_title?:string;party_size?:number};
export default function Checkin(){
  const [auth,setAuth]=useState<'loading'|'yes'|'no'>('loading');
  const [events,setEvents]=useState<EventRecord[]>([]);
  const [eventId,setEventId]=useState('');
  const [pin,setPin]=useState('');
  const [result,setResult]=useState<Result|null>(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const input=useRef<HTMLInputElement>(null);
  useEffect(()=>{api('/me').then(()=>api<{events:EventRecord[]}>('/admin/events')).then(d=>{setEvents(d.events);setAuth('yes')}).catch(()=>setAuth('no'))},[]);
  async function verify(e:FormEvent){
    e.preventDefault();setResult(null);setError('');setBusy(true);
    try{
      const r=await api<Result>('/admin/checkin',{method:'POST',body:{pin:pin.trim(),event_id:eventId||undefined}});
      setResult(r);setPin('');input.current?.focus();
    }catch(err){
      if(err instanceof ApiError&&err.data&&err.data.status)setResult(err.data as Result);
      else if(err instanceof ApiError&&err.status===401)setAuth('no');
      else setError(errMsg(err));
    }finally{setBusy(false)}
  }
  if(auth==='loading')return <main className="checkin-screen"><div className="checkin-card"><p>A carregar…</p></div></main>;
  if(auth==='no')return <main className="checkin-screen"><div className="checkin-card"><div className="checkin-logo"><ShieldCheck size={26}/><span>EVENTOS STUDIO MÁRIO</span></div><span className="section-kicker">OPERAÇÃO DE PORTA</span><h1>Acesso <em>restrito.</em></h1><p>Para validar entradas, inicie sessão na área reservada.</p><Link className="button-gold full" to="/admin">Iniciar sessão</Link></div></main>;
  const ok=result?.status==='authorized';
  return <main className="checkin-screen"><div className="checkin-card"><div className="checkin-logo"><ShieldCheck size={26}/><span>EVENTOS STUDIO MÁRIO</span></div><span className="section-kicker">OPERAÇÃO DE PORTA</span><h1>Validar <em>entrada.</em></h1><p>Introduza o PIN apresentado pelo convidado.</p>
    <form onSubmit={verify}>
      <label>Evento (opcional)<select value={eventId} onChange={e=>setEventId(e.target.value)}><option value="">Qualquer evento</option>{events.map(ev=><option key={ev.id} value={ev.id}>{ev.title}</option>)}</select></label>
      <label>PIN individual<input ref={input} className="pin-input" value={pin} onChange={e=>setPin(e.target.value.toUpperCase())} required autoFocus autoComplete="off" inputMode="text" placeholder="MS-000000" maxLength={9}/></label>
      <button className="button-gold full" disabled={busy}>{busy?'A verificar…':'Verificar PIN'} <LogIn size={16}/></button>
    </form>
    {error&&<div className="result invalid"><XCircle/><span>{error}</span></div>}
    {result&&<div className={`result ${ok?'valid':'invalid'}`}>{ok?<CheckCircle2/>:<XCircle/>}<div><b>{result.message}</b>{result.guest_name&&<span>{result.guest_name} · {result.party_size} pessoa(s){result.event_title?` · ${result.event_title}`:''}</span>}</div></div>}
    <small>ACESSO RESTRITO A ADMINISTRADORES AUTORIZADOS · <Link to="/admin">PAINEL</Link></small></div></main>;
}
