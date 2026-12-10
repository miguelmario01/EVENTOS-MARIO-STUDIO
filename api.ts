// Cliente da API (/api/*). A sessão do administrador vive num cookie HttpOnly; nada secreto fica no browser.
export class ApiError extends Error {
  status: number;
  data: any;
  constructor(status: number, message: string, data: any) { super(message); this.status = status; this.data = data; }
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch('/api' + path, {
      method: opts.method || 'GET',
      headers: opts.body !== undefined ? { 'content-type': 'application/json' } : undefined,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      credentials: 'same-origin',
    });
  } catch {
    throw new ApiError(0, 'Sem ligação ao servidor. Verifique a Internet e tente novamente.', null);
  }
  let data: any = null;
  try { data = await res.json(); } catch { /* resposta sem corpo */ }
  if (!res.ok) throw new ApiError(res.status, (data && data.error) || (data && data.message) || 'Erro no servidor.', data);
  return data as T;
}

export const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Erro inesperado.');
export const fmtDate = (d: string | null) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('pt-PT', { dateStyle: 'long' }) : 'Data por definir');
