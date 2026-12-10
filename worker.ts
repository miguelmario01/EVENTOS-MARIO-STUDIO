// EVENTOS STUDIO MÁRIO — API (Cloudflare Worker + D1). Sem dependências externas.

interface D1Result<T = unknown> { results: T[]; meta: { changes: number; last_row_id: number } }
interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<D1Result<T>>;
  run(): Promise<D1Result>;
}
export interface D1Database { prepare(sql: string): D1PreparedStatement }
export interface Env {
  DB: D1Database;
  ASSETS?: { fetch(request: Request): Promise<Response> };
  ADMIN_EMAIL: string;
  ADMIN_PASSWORD: string;
  SESSION_SECRET: string;
}

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

const enc = new TextEncoder();
const COOKIE = 'esm_session';
const SESSION_SECONDS = 60 * 60 * 12;

function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers },
  });
}

// ---------- criptografia / sessão ----------
function b64u(input: ArrayBuffer | Uint8Array): string {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64u(s: string): string {
  let t = s.replace(/-/g, '+').replace(/_/g, '/');
  while (t.length % 4) t += '=';
  return atob(t);
}
async function hmac(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}
async function safeEqual(a: string, b: string, secret: string): Promise<boolean> {
  const [x, y] = await Promise.all([hmac(secret, a), hmac(secret, b)]);
  let diff = x.length ^ y.length;
  for (let i = 0; i < x.length && i < y.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}
function requireConfigured(env: Env): void {
  if (!env.ADMIN_EMAIL || !env.ADMIN_PASSWORD || !env.SESSION_SECRET || env.SESSION_SECRET.length < 32) {
    throw new HttpError(500, 'Servidor não configurado: defina ADMIN_EMAIL, ADMIN_PASSWORD e SESSION_SECRET (mín. 32 caracteres).');
  }
}
async function makeSession(env: Env): Promise<string> {
  const payload = b64u(enc.encode(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS })));
  return payload + '.' + (await hmac(env.SESSION_SECRET, payload));
}
function readCookie(request: Request, name: string): string | null {
  const raw = request.headers.get('cookie');
  if (!raw) return null;
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}
async function isAdmin(request: Request, env: Env): Promise<boolean> {
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32) return false;
  const token = readCookie(request, COOKIE);
  if (!token) return false;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return false;
  if (!(await safeEqual(sig, await hmac(env.SESSION_SECRET, payload), env.SESSION_SECRET))) return false;
  try {
    const data = JSON.parse(fromB64u(payload)) as { exp?: number };
    return typeof data.exp === 'number' && data.exp > Math.floor(Date.now() / 1000);
  } catch { return false; }
}
async function requireAdmin(request: Request, env: Env): Promise<void> {
  if (!(await isAdmin(request, env))) throw new HttpError(401, 'Sessão inválida ou expirada.');
}
function cookieHeader(value: string, maxAge: number): string {
  return `${COOKIE}=${value}; HttpOnly; Secure; SameSite=Strict; Path=/api; Max-Age=${maxAge}`;
}
function checkOrigin(request: Request, url: URL): void {
  const origin = request.headers.get('origin');
  if (origin && new URL(origin).host !== url.host) throw new HttpError(403, 'Origem não permitida.');
}

// ---------- limite de pedidos ----------
async function clientKey(request: Request, env: Env): Promise<string> {
  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  return (await hmac(env.SESSION_SECRET || 'x', ip)).slice(0, 22);
}
async function rateLimit(env: Env, key: string, max: number, windowSec: number): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  const bucket = Math.floor(now / windowSec);
  const k = `${key}:${bucket}`;
  await env.DB.prepare('INSERT INTO rate_limits(key,count,expires_at) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1')
    .bind(k, (bucket + 1) * windowSec).run();
  const row = await env.DB.prepare('SELECT count FROM rate_limits WHERE key=?').bind(k).first<{ count: number }>();
  if (row && row.count > max) throw new HttpError(429, 'Demasiados pedidos. Tente novamente mais tarde.');
  if (Math.random() < 0.02) await env.DB.prepare('DELETE FROM rate_limits WHERE expires_at < ?').bind(now).run();
}

// ---------- validação ----------
function text(v: unknown, field: string, max: number, required = false): string | null {
  if (v === undefined || v === null) { if (required) throw new HttpError(400, `${field} é obrigatório.`); return null; }
  if (typeof v !== 'string') throw new HttpError(400, `${field} inválido.`);
  const t = v.trim().replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  if (!t) { if (required) throw new HttpError(400, `${field} é obrigatório.`); return null; }
  if (t.length > max) throw new HttpError(400, `${field} demasiado longo (máx. ${max}).`);
  return t;
}
function urlValue(v: unknown, field: string): string | null {
  const t = text(v, field, 600);
  if (t === null) return null;
  try {
    const u = new URL(t);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('x');
  } catch { throw new HttpError(400, `${field} deve ser um endereço http(s) válido.`); }
  return t;
}
function colorValue(v: unknown, field: string): string | null {
  const t = text(v, field, 7);
  if (t !== null && !/^#[0-9a-fA-F]{6}$/.test(t)) throw new HttpError(400, `${field} deve ter o formato #RRGGBB.`);
  return t;
}
function intValue(v: unknown, field: string, min: number, max: number): number {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < min || n > max) throw new HttpError(400, `${field} deve ser um número entre ${min} e ${max}.`);
  return n;
}
function slugify(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'evento';
}
function randomSuffix(): string {
  const a = new Uint8Array(3);
  crypto.getRandomValues(a);
  return Array.from(a, (x) => (x % 36).toString(36)).join('');
}
function escapeLike(s: string): string { return s.replace(/[\\%_]/g, (c) => '\\' + c); }
function isUnique(e: unknown): boolean { return e instanceof Error && /UNIQUE/i.test(e.message); }

async function readJson(request: Request): Promise<Record<string, unknown>> {
  const len = Number(request.headers.get('content-length') || 0);
  if (len > 64_000) throw new HttpError(413, 'Pedido demasiado grande.');
  let raw: string;
  try { raw = await request.text(); } catch { throw new HttpError(400, 'Corpo inválido.'); }
  if (raw.length > 64_000) throw new HttpError(413, 'Pedido demasiado grande.');
  try {
    const data = JSON.parse(raw || '{}');
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('x');
    return data as Record<string, unknown>;
  } catch { throw new HttpError(400, 'JSON inválido.'); }
}

// ---------- eventos ----------
const EVENT_COLS = ['title', 'slug', 'category', 'host_names', 'event_date', 'time', 'venue_name', 'venue_address', 'venue_city', 'venue_maps_url', 'description', 'subtitle', 'status', 'cover_image', 'gallery', 'schedule', 'template_id', 'animation_id', 'rsvp_enabled', 'rsvp_note', 'accent', 'accent_soft'] as const;

function parseEvent(b: Record<string, unknown>) {
  const status = b.status === undefined || b.status === null ? 'draft' : b.status;
  if (status !== 'draft' && status !== 'published') throw new HttpError(400, 'Estado inválido.');
  const date = text(b.event_date, 'Data', 10);
  if (date !== null && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)))) throw new HttpError(400, 'Data inválida (AAAA-MM-DD).');
  const time = text(b.time, 'Hora', 5);
  if (time !== null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new HttpError(400, 'Hora inválida (HH:MM).');
  const slug = text(b.slug, 'Slug', 80);
  if (slug !== null && (slug.length < 3 || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug))) throw new HttpError(400, 'Slug inválido (use letras minúsculas, números e hífenes).');
  const galleryIn = b.gallery === undefined || b.gallery === null ? [] : b.gallery;
  if (!Array.isArray(galleryIn) || galleryIn.length > 12) throw new HttpError(400, 'Galeria inválida (máx. 12 imagens).');
  const gallery = galleryIn.map((g) => urlValue(g, 'Imagem da galeria')).filter((g): g is string => g !== null);
  const scheduleIn = b.schedule === undefined || b.schedule === null ? [] : b.schedule;
  if (!Array.isArray(scheduleIn) || scheduleIn.length > 20) throw new HttpError(400, 'Programação inválida (máx. 20 itens).');
  const schedule = scheduleIn.map((s) => {
    const o = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>;
    return { time: text(o.time, 'Hora da programação', 20) || '', title: text(o.title, 'Título da programação', 120, true) as string };
  });
  return {
    title: text(b.title, 'Título', 120, true) as string,
    slug,
    category: text(b.category, 'Categoria', 60) || 'Outro',
    host_names: text(b.host_names, 'Anfitriões', 160),
    event_date: date,
    time,
    venue_name: text(b.venue_name, 'Local', 160),
    venue_address: text(b.venue_address, 'Endereço', 240),
    venue_city: text(b.venue_city, 'Cidade', 100),
    venue_maps_url: urlValue(b.venue_maps_url, 'Link do Google Maps'),
    description: text(b.description, 'Descrição', 2000),
    subtitle: text(b.subtitle, 'Subtítulo', 200),
    status: status as 'draft' | 'published',
    cover_image: urlValue(b.cover_image, 'Imagem de capa'),
    gallery,
    schedule,
    template_id: text(b.template_id, 'Modelo', 40),
    animation_id: text(b.animation_id, 'Animação', 30) || 'envelope',
    rsvp_enabled: b.rsvp_enabled === false || b.rsvp_enabled === 0 ? 0 : 1,
    rsvp_note: text(b.rsvp_note, 'Nota de confirmação', 300),
    accent: colorValue(b.accent, 'Cor principal'),
    accent_soft: colorValue(b.accent_soft, 'Cor secundária'),
  };
}
function eventValues(e: ReturnType<typeof parseEvent> & { slug: string | null }): unknown[] {
  return EVENT_COLS.map((c) => (c === 'gallery' || c === 'schedule' ? JSON.stringify(e[c]) : e[c]));
}
function presentEvent(row: Record<string, unknown>) {
  const parse = (v: unknown) => { try { return JSON.parse(String(v || '[]')); } catch { return []; } };
  return { ...row, gallery: parse(row.gallery), schedule: parse(row.schedule), rsvp_enabled: row.rsvp_enabled === 1 };
}
async function uniqueSlug(env: Env, title: string): Promise<string> {
  const base = slugify(title);
  for (let i = 0; i < 8; i++) {
    const candidate = i === 0 ? base : `${base}-${randomSuffix()}`;
    const hit = await env.DB.prepare('SELECT 1 AS x FROM events WHERE slug=?').bind(candidate).first();
    if (!hit) return candidate;
  }
  throw new HttpError(500, 'Não foi possível gerar um endereço único.');
}

// ---------- convidados / PIN ----------
function makePin(): string {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return 'MS-' + String(a[0] % 1_000_000).padStart(6, '0');
}
interface GuestIn { event: number; name: string; contact: string | null; allowed: number; status: string; message: string | null }
async function insertGuest(env: Env, g: GuestIn): Promise<Record<string, unknown>> {
  for (let i = 0; i < 10; i++) {
    try {
      const r = await env.DB.prepare('INSERT INTO guests(event,name,contact,allowed_companions,rsvp_status,rsvp_message,checkin_pin) VALUES(?,?,?,?,?,?,?)')
        .bind(g.event, g.name, g.contact, g.allowed, g.status, g.message, makePin()).run();
      return (await env.DB.prepare('SELECT * FROM guests WHERE id=?').bind(r.meta.last_row_id).first()) as Record<string, unknown>;
    } catch (e) { if (!isUnique(e)) throw e; }
  }
  throw new HttpError(500, 'Não foi possível gerar um PIN único.');
}
function parseGuest(b: Record<string, unknown>) {
  const status = b.rsvp_status === undefined || b.rsvp_status === null ? 'pending' : b.rsvp_status;
  if (status !== 'pending' && status !== 'yes' && status !== 'no') throw new HttpError(400, 'Estado de confirmação inválido.');
  return {
    name: text(b.name, 'Nome', 120, true) as string,
    contact: text(b.contact, 'Contacto', 120),
    allowed: b.allowed_companions === undefined || b.allowed_companions === null || b.allowed_companions === '' ? 0 : intValue(b.allowed_companions, 'Acompanhantes', 0, 20),
    status: status as string,
    message: text(b.rsvp_message, 'Mensagem', 500),
  };
}
async function eventExists(env: Env, id: number): Promise<void> {
  if (!(await env.DB.prepare('SELECT 1 AS x FROM events WHERE id=?').bind(id).first())) throw new HttpError(404, 'Evento não encontrado.');
}
function normalizePin(v: unknown): string {
  const t = (typeof v === 'string' ? v : '').trim().toUpperCase();
  const pin = /^\d{6}$/.test(t) ? 'MS-' + t : t;
  if (!/^MS-\d{6}$/.test(pin)) throw new HttpError(400, 'PIN inválido. Formato: MS-000000.');
  return pin;
}

// ---------- rotas ----------
const num = (s: string) => Number(s);

async function route(request: Request, env: Env, url: URL): Promise<Response> {
  const m = request.method;
  const p = url.pathname.replace(/\/+$/, '');
  if (m !== 'GET' && m !== 'HEAD') checkOrigin(request, url);
  let r: RegExpMatchArray | null;

  // --- públicas ---
  if (m === 'GET' && (r = p.match(/^\/api\/public\/events\/([a-z0-9-]{1,80})$/))) {
    const row = await env.DB.prepare('SELECT * FROM events WHERE slug=? AND status=\'published\' AND archived_at IS NULL').bind(r[1]).first<Record<string, unknown>>();
    if (!row) throw new HttpError(404, 'Convite não encontrado.');
    const { id: _id, status: _s, ...pub } = presentEvent(row) as Record<string, unknown>;
    return json({ event: pub });
  }
  if (m === 'POST' && (r = p.match(/^\/api\/public\/events\/([a-z0-9-]{1,80})\/rsvp$/))) {
    await rateLimit(env, `rsvp:${r[1]}:${await clientKey(request, env)}`, 6, 600);
    const ev = await env.DB.prepare('SELECT id, rsvp_enabled FROM events WHERE slug=? AND status=\'published\'').bind(r[1]).first<{ id: number; rsvp_enabled: number }>();
    if (!ev) throw new HttpError(404, 'Convite não encontrado.');
    if (ev.rsvp_enabled !== 1) throw new HttpError(403, 'As confirmações de presença estão fechadas para este evento.');
    const b = await readJson(request);
    if (typeof b.website === 'string' && b.website !== '') return json({ ok: true }, 201); // isco anti-spam
    if (typeof b.attending !== 'boolean') throw new HttpError(400, 'Indique se vai comparecer.');
    const name = text(b.name, 'Nome', 120, true) as string;
    const contact = text(b.contact, 'Contacto', 120);
    const companions = b.attending ? (b.companions === undefined || b.companions === null || b.companions === '' ? 0 : intValue(b.companions, 'Acompanhantes', 0, 10)) : 0;
    const message = text(b.message, 'Mensagem', 500);
    if (contact) {
      const dup = await env.DB.prepare('SELECT 1 AS x FROM guests WHERE event=? AND contact=?').bind(ev.id, contact).first();
      if (dup) throw new HttpError(409, 'Já recebemos uma resposta com este contacto.');
    }
    await insertGuest(env, { event: ev.id, name, contact, allowed: companions, status: b.attending ? 'yes' : 'no', message });
    return json({ ok: true }, 201);
  }

  // --- sessão ---
  if (m === 'POST' && p === '/api/login') {
    requireConfigured(env);
    await rateLimit(env, `login:${await clientKey(request, env)}`, 8, 900);
    const b = await readJson(request);
    const okEmail = await safeEqual(String(b.email || '').trim().toLowerCase(), env.ADMIN_EMAIL.trim().toLowerCase(), env.SESSION_SECRET);
    const okPass = await safeEqual(String(b.password || ''), env.ADMIN_PASSWORD, env.SESSION_SECRET);
    if (!okEmail || !okPass) throw new HttpError(401, 'Credenciais inválidas.');
    return json({ ok: true, email: env.ADMIN_EMAIL }, 200, { 'set-cookie': cookieHeader(await makeSession(env), SESSION_SECONDS) });
  }
  if (m === 'POST' && p === '/api/logout') return json({ ok: true }, 200, { 'set-cookie': cookieHeader('', 0) });
  if (m === 'GET' && p === '/api/me') {
    await requireAdmin(request, env);
    return json({ email: env.ADMIN_EMAIL });
  }

  if (!p.startsWith('/api/admin/')) throw new HttpError(404, 'Rota não encontrada.');
  await requireAdmin(request, env);

  // --- admin: verificador real do sistema (sem expor valores secretos) ---
  if (m === 'GET' && p === '/api/admin/system-checks') {
    const checks: Array<{ name: string; status: 'ok' | 'warning' | 'error'; detail: string; action?: string }> = [];
    try {
      await env.DB.prepare('SELECT 1 AS ok').first();
      await env.DB.prepare('SELECT COUNT(*) AS n FROM events').first();
      await env.DB.prepare('SELECT COUNT(*) AS n FROM guests').first();
      await env.DB.prepare('SELECT COUNT(*) AS n FROM rate_limits').first();
      checks.push({ name: 'Base de dados D1', status: 'ok', detail: 'Ligação e tabelas principais acessíveis.' });
    } catch {
      checks.push({ name: 'Base de dados D1', status: 'error', detail: 'Não foi possível consultar uma ou mais tabelas necessárias.', action: 'Verifique o binding DB e as migrações D1 aplicadas.' });
    }
    checks.push(env.ASSETS
      ? { name: 'Cloudflare Workers Assets', status: 'ok', detail: 'Binding de assets disponível.' }
      : { name: 'Cloudflare Workers Assets', status: 'error', detail: 'Binding ASSETS não encontrado.', action: 'Verifique a configuração assets no wrangler.jsonc.' });
    const configured = (key: string) => Boolean((env as unknown as Record<string, unknown>)[key]);
    checks.push(configured('ADMIN_EMAIL') && configured('ADMIN_PASSWORD') && configured('SESSION_SECRET')
      ? { name: 'Autenticação administrativa', status: 'ok', detail: 'Variáveis obrigatórias presentes; os valores não são apresentados.' }
      : { name: 'Autenticação administrativa', status: 'error', detail: 'Faltam variáveis obrigatórias de autenticação.', action: 'Configure ADMIN_EMAIL, ADMIN_PASSWORD e SESSION_SECRET como secrets.' });
    checks.push(configured('R2')
      ? { name: 'Armazenamento R2', status: 'ok', detail: 'Binding R2 detetado.' }
      : { name: 'Armazenamento R2', status: 'warning', detail: 'R2 ainda não está ligado ao Worker.', action: 'Criar o bucket e configurar o binding quando a funcionalidade de upload for ativada.' });
    checks.push(configured('AI_API_KEY')
      ? { name: 'MÁRIO AI', status: 'warning', detail: 'Chave de IA configurada; ainda é necessário validar uma chamada real ao fornecedor.' }
      : { name: 'MÁRIO AI', status: 'warning', detail: 'Fornecedor de IA ainda não configurado.', action: 'Escolher o fornecedor e guardar a chave como secret no Cloudflare.' });
    checks.push({ name: 'Pagamentos', status: 'warning', detail: 'Nenhum gateway é considerado ativo sem credenciais, webhook e validação de uma transação real.', action: 'Concluir a integração comercial e técnica de cada fornecedor antes de aceitar pagamentos.' });
    return json({ checked_at: new Date().toISOString(), checks });
  }

  // --- admin: estatísticas ---
  if (m === 'GET' && p === '/api/admin/stats') {
    const ev = url.searchParams.get('event');
    const hasEventFilter = Boolean(ev && /^\d+$/.test(ev));
    const where = hasEventFilter ? 'WHERE g.event=? AND e.archived_at IS NULL' : 'WHERE e.archived_at IS NULL';
    const stmt = env.DB.prepare(`SELECT COUNT(*) AS guests,
      COALESCE(SUM(rsvp_status='yes'),0) AS yes, COALESCE(SUM(rsvp_status='no'),0) AS no, COALESCE(SUM(rsvp_status='pending'),0) AS pending,
      COALESCE(SUM(checked_in),0) AS checked_in,
      COALESCE(SUM(CASE WHEN rsvp_status!='no' THEN 1+allowed_companions ELSE 0 END),0) AS expected_people FROM guests g JOIN events e ON e.id=g.event ${where}`);
    const g = await (hasEventFilter ? stmt.bind(num(ev as string)) : stmt).first<Record<string, number>>();
    const e = await env.DB.prepare('SELECT COUNT(*) AS events, COALESCE(SUM(status=\'published\'),0) AS published FROM events WHERE archived_at IS NULL').first<Record<string, number>>();
    return json({ ...e, ...g });
  }

  // --- admin: eventos ---
  if (p === '/api/admin/events') {
    if (m === 'GET') {
      const { results } = await env.DB.prepare(`SELECT e.*,
        (SELECT COUNT(*) FROM guests g WHERE g.event=e.id) AS guest_count,
        (SELECT COUNT(*) FROM guests g WHERE g.event=e.id AND g.rsvp_status='yes') AS yes_count,
        (SELECT COUNT(*) FROM guests g WHERE g.event=e.id AND g.checked_in=1) AS checked_in_count
        FROM events e WHERE e.archived_at IS NULL ORDER BY e.event_date IS NULL, e.event_date ASC, e.id DESC`).all<Record<string, unknown>>();
      return json({ events: results.map(presentEvent) });
    }
    if (m === 'POST') {
      const e = parseEvent(await readJson(request));
      const slug = e.slug ?? (await uniqueSlug(env, e.title));
      try {
        const res = await env.DB.prepare(`INSERT INTO events(${EVENT_COLS.join(',')}) VALUES(${EVENT_COLS.map(() => '?').join(',')})`).bind(...eventValues({ ...e, slug })).run();
        const row = await env.DB.prepare('SELECT * FROM events WHERE id=?').bind(res.meta.last_row_id).first<Record<string, unknown>>();
        return json({ event: presentEvent(row as Record<string, unknown>) }, 201);
      } catch (err) { if (isUnique(err)) throw new HttpError(409, 'Já existe um evento com esse endereço (slug).'); throw err; }
    }
  }
  if ((r = p.match(/^\/api\/admin\/events\/(\d+)$/))) {
    const id = num(r[1]);
    if (m === 'GET') {
      const row = await env.DB.prepare('SELECT * FROM events WHERE id=? AND archived_at IS NULL').bind(id).first<Record<string, unknown>>();
      if (!row) throw new HttpError(404, 'Evento não encontrado.');
      return json({ event: presentEvent(row) });
    }
    if (m === 'PUT') {
      const cur = await env.DB.prepare('SELECT slug FROM events WHERE id=?').bind(id).first<{ slug: string }>();
      if (!cur) throw new HttpError(404, 'Evento não encontrado.');
      const e = parseEvent(await readJson(request));
      const slug = e.slug ?? cur.slug;
      try {
        await env.DB.prepare(`UPDATE events SET ${EVENT_COLS.map((c) => c + '=?').join(',')} WHERE id=?`).bind(...eventValues({ ...e, slug }), id).run();
      } catch (err) { if (isUnique(err)) throw new HttpError(409, 'Já existe um evento com esse endereço (slug).'); throw err; }
      const row = await env.DB.prepare('SELECT * FROM events WHERE id=? AND archived_at IS NULL').bind(id).first<Record<string, unknown>>();
      return json({ event: presentEvent(row as Record<string, unknown>) });
    }
    if (m === 'DELETE') {
      // Arquivamento lógico: mantém eventos, convidados, PINs, RSVP e check-ins na D1.
      const res = await env.DB.prepare("UPDATE events SET archived_at=datetime('now'), status='draft' WHERE id=? AND archived_at IS NULL").bind(id).run();
      if (!res.meta.changes) throw new HttpError(404, 'Evento não encontrado ou já arquivado.');
      return json({ ok: true, archived: true, message: 'Evento arquivado. Os convidados e respetivos registos foram preservados.' });
    }
  }
  if (m === 'POST' && (r = p.match(/^\/api\/admin\/events\/(\d+)\/publish$/))) {
    const b = await readJson(request);
    if (b.status !== 'draft' && b.status !== 'published') throw new HttpError(400, 'Estado inválido.');
    const res = await env.DB.prepare('UPDATE events SET status=? WHERE id=?').bind(b.status, num(r[1])).run();
    if (!res.meta.changes) throw new HttpError(404, 'Evento não encontrado.');
    return json({ ok: true, status: b.status });
  }

  // --- admin: convidados ---
  if (m === 'GET' && (p === '/api/admin/guests' || (r = p.match(/^\/api\/admin\/events\/(\d+)\/guests$/)))) {
    r = p.match(/^\/api\/admin\/events\/(\d+)\/guests$/);
    const conds: string[] = [];
    const args: unknown[] = [];
    if (r) { conds.push('g.event=?'); args.push(num(r[1])); }
    const q = (url.searchParams.get('q') || '').trim().slice(0, 60);
    if (q) {
      const like = `%${escapeLike(q)}%`;
      conds.push("(g.name LIKE ? ESCAPE '\\' OR g.contact LIKE ? ESCAPE '\\' OR g.checkin_pin LIKE ? ESCAPE '\\')");
      args.push(like, like, like);
    }
    const f = url.searchParams.get('filter');
    if (f === 'in') conds.push('g.checked_in=1');
    if (f === 'out') conds.push("g.checked_in=0 AND g.rsvp_status!='no'");
    if (f === 'yes' || f === 'no' || f === 'pending') { conds.push('g.rsvp_status=?'); args.push(f); }
    const { results } = await env.DB.prepare(`SELECT g.*, e.title AS event_title FROM guests g JOIN events e ON e.id=g.event
      ${conds.length ? 'WHERE ' + conds.join(' AND ') : ''} ORDER BY g.id DESC LIMIT 500`).bind(...args).all();
    return json({ guests: results });
  }
  if (m === 'POST' && (r = p.match(/^\/api\/admin\/events\/(\d+)\/guests$/))) {
    const id = num(r[1]);
    await eventExists(env, id);
    const g = parseGuest(await readJson(request));
    return json({ guest: await insertGuest(env, { event: id, ...g }) }, 201);
  }
  if ((r = p.match(/^\/api\/admin\/guests\/(\d+)$/))) {
    const id = num(r[1]);
    if (m === 'PUT') {
      const g = parseGuest(await readJson(request));
      const res = await env.DB.prepare('UPDATE guests SET name=?, contact=?, allowed_companions=?, rsvp_status=?, rsvp_message=? WHERE id=?')
        .bind(g.name, g.contact, g.allowed, g.status, g.message, id).run();
      if (!res.meta.changes) throw new HttpError(404, 'Convidado não encontrado.');
      return json({ guest: await env.DB.prepare('SELECT * FROM guests WHERE id=?').bind(id).first() });
    }
    if (m === 'DELETE') {
      const res = await env.DB.prepare('DELETE FROM guests WHERE id=?').bind(id).run();
      if (!res.meta.changes) throw new HttpError(404, 'Convidado não encontrado.');
      return json({ ok: true });
    }
  }
  if (m === 'POST' && (r = p.match(/^\/api\/admin\/guests\/(\d+)\/pin$/))) {
    const id = num(r[1]);
    for (let i = 0; i < 10; i++) {
      try {
        const res = await env.DB.prepare('UPDATE guests SET checkin_pin=? WHERE id=?').bind(makePin(), id).run();
        if (!res.meta.changes) throw new HttpError(404, 'Convidado não encontrado.');
        return json({ guest: await env.DB.prepare('SELECT * FROM guests WHERE id=?').bind(id).first() });
      } catch (e) { if (!isUnique(e)) throw e; }
    }
    throw new HttpError(500, 'Não foi possível gerar um PIN único.');
  }
  if (m === 'POST' && (r = p.match(/^\/api\/admin\/guests\/(\d+)\/checkin$/))) {
    const b = await readJson(request);
    if (typeof b.checked_in !== 'boolean') throw new HttpError(400, 'Valor inválido.');
    const res = await env.DB.prepare('UPDATE guests SET checked_in=?, checked_in_at=' + (b.checked_in ? "datetime('now')" : 'NULL') + ' WHERE id=?')
      .bind(b.checked_in ? 1 : 0, num(r[1])).run();
    if (!res.meta.changes) throw new HttpError(404, 'Convidado não encontrado.');
    return json({ guest: await env.DB.prepare('SELECT * FROM guests WHERE id=?').bind(num(r[1])).first() });
  }

  // --- admin: check-in por PIN ---
  if (m === 'POST' && p === '/api/admin/checkin') {
    const b = await readJson(request);
    const pin = normalizePin(b.pin);
    const g = await env.DB.prepare('SELECT g.*, e.title AS event_title FROM guests g JOIN events e ON e.id=g.event WHERE g.checkin_pin=?')
      .bind(pin).first<Record<string, unknown>>();
    if (!g) return json({ status: 'invalid', message: 'PIN não encontrado.' }, 404);
    const base = { guest_name: g.name, event_title: g.event_title, party_size: 1 + (g.allowed_companions as number) };
    if (b.event_id !== undefined && b.event_id !== null && b.event_id !== '' && Number(b.event_id) !== g.event) {
      return json({ status: 'wrong_event', message: 'Este PIN pertence a outro evento.', ...base }, 409);
    }
    if (g.rsvp_status === 'no') return json({ status: 'declined', message: 'Este convidado indicou que não comparece.', ...base }, 409);
    const res = await env.DB.prepare("UPDATE guests SET checked_in=1, checked_in_at=datetime('now') WHERE id=? AND checked_in=0").bind(g.id).run();
    if (!res.meta.changes) return json({ status: 'duplicate', message: 'Entrada já registada anteriormente.', checked_in_at: g.checked_in_at, ...base }, 409);
    return json({ status: 'authorized', message: 'Entrada autorizada.', ...base });
  }

  throw new HttpError(404, 'Rota não encontrada.');
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) {
      return env.ASSETS ? env.ASSETS.fetch(request) : new Response('Not found', { status: 404 });
    }
    try {
      return await route(request, env, url);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: 'Erro interno.' }, 500);
    }
  },
};
