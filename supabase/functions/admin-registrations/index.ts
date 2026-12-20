import { createClient } from 'npm:@supabase/supabase-js@2.110.2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
const db = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '', {
  auth: { persistSession: false, autoRefreshToken: false },
});
const kinds = {
  foto: { field: 'foto_url', bucket: 'fotos' },
  comprovante: { field: 'comprovante_url', bucket: 'comprovantes' },
  autorizacao: { field: 'autorizacao_menor_url', bucket: 'autorizacoes' },
  pastoral: { field: 'autorizacao_pastoral_url', bucket: 'autorizacoes' },
} as const;
type Kind = keyof typeof kinds;
type Registration = Record<string, unknown> & { id: string };
type Token = { token: string; registration_id: string; bucket_id: string; object_name: string; file_kind: Kind; revoked_at: string | null };
class RequestError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
function headers(req: Request) {
  const origin = req.headers.get('origin') || '';
  return {
    'Cache-Control': 'private, no-store, max-age=0',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    ...(origin ? {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'authorization,content-type,apikey,x-client-info',
      Vary: 'Origin',
    } : {}),
  };
}
function allowed(req: Request) {
  const origin = req.headers.get('origin');
  if (!origin) return true;
  try {
    const url = new URL(origin);
    return url.protocol === 'https:' && (url.hostname === 'forjados-site-theta.vercel.app' ||
      url.hostname === 'forjados-site-medeiros-dev1.vercel.app' || /^forjados-site-[a-z0-9-]+-medeiros-dev1\.vercel\.app$/.test(url.hostname));
  } catch { return false; }
}
function json(req: Request, value: unknown, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { ...headers(req), 'Content-Type': 'application/json' } });
}
function validId(id: string) {
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)) {
    throw new RequestError('Inscrição inválida.');
  }
  return id;
}
function safeObject(value: string) {
  return value.length > 0 && !value.split('/').some(part => !part || part === '..' || part === '.') && !value.includes('\\');
}
async function authorize(req: Request) {
  const match = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') || '');
  if (!match) throw new RequestError('Entre novamente no painel.', 401);
  const { data, error } = await db.auth.getUser(match[1]);
  if (error || !data.user) throw new RequestError('Sessão inválida ou expirada. Entre novamente.', 401);
  const membership = await db.from('site_admins').select('user_id').eq('user_id', data.user.id).maybeSingle();
  if (membership.error) throw new RequestError('Não foi possível verificar a permissão.', 503);
  if (!membership.data) throw new RequestError('Acesso restrito à administração.', 403);
  const { data: verified, error: claimsError } = await db.auth.getClaims(match[1]);
  if (claimsError || verified?.claims.sub !== data.user.id) throw new RequestError('Sessão inválida.', 401);
  return { adminId: data.user.id, aal2: verified.claims.aal === 'aal2', sessionId: verified.claims.session_id };
}
async function readAll<T>(table: string, fields: string, key: string, pending = false) {
  const rows: T[] = [];
  let cursor = '';
  for (;;) {
    let query = db.from(table).select(fields).order(key).limit(500);
    if (cursor) query = query.gt(key, cursor);
    if (pending) query = query.is('completed_at', null);
    const { data, error } = await query;
    if (error) throw new RequestError('Não foi possível consultar os dados.', 503);
    const batch = (data || []) as unknown as T[];
    rows.push(...batch);
    if (batch.length < 500) return rows;
    cursor = String((batch[batch.length - 1] as Record<string, unknown>)[key]);
  }
}
function attachment(row: Registration, kind: Kind, tokens: Map<string, Token>) {
  const raw = row[kinds[kind].field];
  if (!raw) return null;
  let token: Token | undefined;
  try {
    const url = new URL(String(raw));
    if (url.origin !== new URL(SUPABASE_URL).origin || url.pathname !== '/functions/v1/registration-file') throw new Error();
    token = tokens.get(url.searchParams.get('token') || '');
  } catch { throw new RequestError('Há um anexo com referência inválida. O backup não foi concluído.', 409); }
  if (!token || token.revoked_at || token.registration_id !== row.id || token.file_kind !== kind ||
      token.bucket_id !== kinds[kind].bucket || !safeObject(token.object_name)) {
    throw new RequestError('Não foi possível localizar todos os anexos. O backup não foi concluído.', 409);
  }
  const extension = token.object_name.split('.').pop()?.toLowerCase() || 'bin';
  const suffix = ['jpg','jpeg','png','webp','pdf'].includes(extension) ? extension : 'bin';
  return {
    registration_id: row.id, kind, expected_token: token.token,
    archive_path: 'anexos/' + row.id + '/' + kind + '.' + suffix,
    bucket: token.bucket_id, object: token.object_name,
  };
}
async function cleanup(id: string) {
  const { data: job, error } = await db.from('registration_deletion_jobs').select('files,completed_at').eq('registration_id', id).maybeSingle();
  if (error) throw new RequestError('Não foi possível consultar a limpeza dos anexos.', 503);
  if (!job) throw new RequestError('Exclusão não encontrada.', 404);
  if (job.completed_at) return false;
  try {
    const groups = new Map<string, string[]>();
    for (const file of job.files as { bucket_id: string; object_name: string }[]) {
      if (!['fotos','comprovantes','autorizacoes'].includes(file.bucket_id) || !safeObject(file.object_name)) throw new Error();
      groups.set(file.bucket_id, [...(groups.get(file.bucket_id) || []), file.object_name]);
    }
    for (const [bucket, objects] of groups) {
      const result = await db.storage.from(bucket).remove(objects);
      if (result.error && String(result.error.statusCode || result.error.status) !== '404') return true;
    }
    const result = await db.from('registration_deletion_jobs').update({ completed_at: new Date().toISOString() }).eq('registration_id', id);
    return Boolean(result.error);
  } catch { return true; }
}
Deno.serve(async req => {
  if (!allowed(req)) return new Response(null, { status: 403 });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: headers(req) });
  if (!['GET','POST'].includes(req.method)) return json(req, { error: 'Método não permitido.' }, 405);
  try {
    const { adminId, aal2, sessionId } = await authorize(req);
    const url = new URL(req.url);
    const sessionCheck=req.method==='GET'&&url.searchParams.get('action')==='session';
    if(!aal2){if(sessionCheck)return json(req,{ok:true,mfa_required:true});throw new RequestError('Confirme o segundo fator de autenticação.',403);}
    if(typeof sessionId!=='string'||!/^[-a-f0-9]{36}$/i.test(sessionId))throw new RequestError('Sessão inválida.',401);
    const control=req.method==='POST'&&['trust','revoke'].includes(url.searchParams.get('action')||'') ? url.searchParams.get('action')! : 'status';
    const state=await db.rpc('site_admin_session_control',{p_user_id:adminId,p_session_id:sessionId,p_action:control});
    if(state.error||!state.data)throw new RequestError('Não foi possível validar a sessão.',503);
    if(control==='revoke')return json(req,{ok:true});
    if(sessionCheck)return json(req,{ok:true,mfa_required:false,reauth_required:!state.data.active,expires_at:state.data.expires_at,trusted_until:state.data.trusted_until});
    if(!state.data.active)throw new RequestError('Sessão expirada. Entre novamente e confirme o código.',403);
    if(control==='trust')return json(req,{ok:true,trusted_until:state.data.trusted_until});
    if (req.method === 'GET') {
      const action = url.searchParams.get('action');
      if (action === 'whatsapp-settings') {
        const result = await db.from('participant_group_settings').select('invite_url,enabled,revision').eq('id',1).single();
        if (result.error || !result.data) throw new RequestError('Não foi possível carregar o grupo.',503);
        return json(req,result.data);
      }
      if(action==='participation-settings'){
        const result=await db.from('participation_settings').select('deadline').eq('id',1).single();
        if(result.error||!result.data)throw new RequestError('Não foi possível consultar o prazo.',503);
        return json(req,{deadline:result.data.deadline});
      }
      if(action==='participation-statuses'){
        const rows=await readAll('inscritos','id,categoria,participacao_status,participacao_atualizada_em,participacao_origem','id');
        return json(req,{rows});
      }
      if(action==='participation-history'){
        const id=validId(url.searchParams.get('id')||'');
        const result=await db.from('participation_history').select('previous_status,new_status,source,created_at').eq('registration_id',id).order('created_at',{ascending:false}).limit(30);
        if(result.error)throw new RequestError('Não foi possível consultar o histórico.',503);
        return json(req,{history:result.data||[]});
      }
      if (action === 'pending') {
        const jobs = await readAll('registration_deletion_jobs', 'registration_id,created_at', 'registration_id', true);
        return json(req, { jobs });
      }
      if (action === 'backup') {
        const exportedAt = new Date().toISOString();
        const registrations = await readAll<Registration>('inscritos', '*', 'id');
        const tokenRows = await readAll<Token>('registration_file_tokens', 'token,registration_id,bucket_id,object_name,file_kind,revoked_at', 'token');
        const tokens = new Map(tokenRows.map(token => [token.token, token]));
        const files = registrations.flatMap(row => (Object.keys(kinds) as Kind[]).flatMap(kind => {
          const file = attachment(row, kind, tokens);
          if (!file) return [];
          const { bucket: _bucket, object: _object, ...entry } = file;
          return [entry];
        }));
        return json(req, { version: 1, exported_at: exportedAt, registrations, files });
      }
      if (action === 'file') {
        const id = validId(url.searchParams.get('id') || '');
        const kind = url.searchParams.get('kind') as Kind;
        if (!Object.hasOwn(kinds, kind)) throw new RequestError('Tipo de anexo inválido.');
        const result = await db.from('inscritos').select('*').eq('id', id).maybeSingle();
        if (result.error) throw new RequestError('Falha ao consultar a inscrição.', 503);
        if (!result.data) throw new RequestError('A inscrição foi alterada durante o backup. Tente novamente.', 409);
        const tokenValue = url.searchParams.get('expected_token') || '';
        const tokenResult = await db.from('registration_file_tokens').select('token,registration_id,bucket_id,object_name,file_kind,revoked_at').eq('token', tokenValue).maybeSingle();
        if (tokenResult.error) throw new RequestError('Falha ao consultar o anexo.', 503);
        const map = new Map<string, Token>(tokenResult.data ? [[tokenValue, tokenResult.data as Token]] : []);
        const file = attachment(result.data as Registration, kind, map);
        if (!file) throw new RequestError('O anexo foi alterado durante o backup. Tente novamente.', 409);
        const downloaded = await db.storage.from(file.bucket).download(file.object);
        if (downloaded.error || !downloaded.data) throw new RequestError('Um anexo não pôde ser baixado. O backup não foi concluído.', 409);
        return new Response(downloaded.data.stream(), { headers: {
          ...headers(req), 'Content-Type': ['image/jpeg','image/png','image/webp','application/pdf'].includes(downloaded.data.type) ? downloaded.data.type : 'application/octet-stream',
          'Content-Security-Policy': "default-src 'none'; sandbox",
          'Content-Disposition': 'attachment; filename="' + file.archive_path.split('/').pop() + '"',
        } });
      }
      throw new RequestError('Operação inválida.');
    }
    if (!(req.headers.get('content-type') || '').includes('application/json')) throw new RequestError('Formato inválido.', 415);
    if (Number(req.headers.get('content-length') || '0') > 4096) throw new RequestError('Requisição muito grande.', 413);
    const body = await req.json().catch(() => null);
    if (body?.action === 'whatsapp-settings') {
      const raw = typeof body.link === 'string' ? body.link.trim() : '';
      // WhatsApp sometimes appends a sharing-source query parameter. Never retain it.
      const match = /^(https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9_-]{16,64})\/?(?:\?[^\s#]*)?$/.exec(raw);
      if (typeof body.link !== 'string' || typeof body.enabled !== 'boolean' || (!match && (raw || body.enabled))) {
        throw new RequestError('Cole um link de grupo válido de https://chat.whatsapp.com/.');
      }
      const saved = await db.from('participant_group_settings')
        .update({ invite_url: match?.[1] ?? null, enabled: body.enabled, revision: crypto.randomUUID() })
        .eq('id',1).eq('revision',validId(body.revision)).select('invite_url,enabled,revision').maybeSingle();
      if (saved.error) throw new RequestError('Falha ao salvar o grupo.',503);
      if (!saved.data) throw new RequestError('Outro administrador alterou o grupo. Atualize a página.',409);
      return json(req,saved.data);
    }
    if (body?.action === 'whatsapp-invite') {
      const result = await db.rpc('issue_participant_invite',{p_id:validId(body.id)});
      if (result.error) throw new RequestError('Não foi possível preparar o convite.',503);
      if (!result.data) throw new RequestError('Confira se o grupo está ativo e a ficha é de participante.',409);
      return json(req,{ ticket:result.data });
    }
    if (body?.action === 'whatsapp-confirm') {
      if (typeof body.confirmed !== 'boolean') throw new RequestError('Confirmação inválida.');
      const result = await db.from('inscritos')
        .update({ whatsapp_confirmado_em: body.confirmed ? new Date().toISOString() : null })
        .eq('id',validId(body.id)).eq('categoria','participante')
        .select('whatsapp_confirmado_em,whatsapp_aberto_em').maybeSingle();
      if (result.error) throw new RequestError('Falha ao registrar a confirmação.',503);
      if (!result.data) throw new RequestError('Participante não encontrado.',404);
      return json(req,result.data);
    }
    if(body?.action==='participation-deadline'){
      const deadline=body.deadline;
      if(typeof deadline!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(deadline)||deadline<'2020-01-01'||deadline>'2100-12-31')throw new RequestError('Informe uma data válida.');
      const parsed=new Date(deadline+'T00:00:00Z');
      if(!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==deadline)throw new RequestError('Informe uma data válida.');
      const result=await db.from('participation_settings').update({deadline}).eq('id',1).select('deadline').single();
      if(result.error||!result.data)throw new RequestError('Não foi possível salvar o prazo.',503);
      return json(req,{ok:true,deadline:result.data.deadline});
    }
    if (!body || !['delete','cleanup'].includes(body.action)) throw new RequestError('Operação inválida.');
    const id = validId(typeof body.id === 'string' ? body.id : '');
    if (body.action === 'delete') {
      if (body.confirmation !== 'EXCLUIR') throw new RequestError('Confirme a exclusão digitando EXCLUIR.');
      const result = await db.rpc('admin_delete_registration', { p_registration_id: id, p_admin_id: adminId });
      if (result.error) {
        if (result.error.message.includes('REGISTRATION_NOT_FOUND')) throw new RequestError('Inscrição não encontrada.', 404);
        if (result.error.message.includes('ATTACHMENT_METADATA_MISSING')) throw new RequestError('Não foi possível identificar todos os anexos. Nada foi excluído.', 409);
        throw new RequestError('Não foi possível excluir. Nenhuma exclusão foi confirmada.', 503);
      }
    }
    let cleanupPending = true;
    try { cleanupPending = await cleanup(id); }
    catch (error) { if (body.action === 'cleanup') throw error; }
    return json(req, { ok: true, deleted: true, registration_id: id, cleanup_pending: cleanupPending });
  } catch (error) {
    if (error instanceof RequestError) return json(req, { error: error.message }, error.status);
    console.error('Admin registration operation failed');
    return json(req, { error: 'Serviço temporariamente indisponível.' }, 503);
  }
});
