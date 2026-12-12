import { createClient } from 'npm:@supabase/supabase-js@2.110.2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function corsHeaders(request: Request) {
  const origin = request.headers.get('origin') || '';
  let allowedOrigin = '';

  try {
    const url = origin ? new URL(origin) : null;
    if (
      url &&
      url.protocol === 'https:' &&
      (url.hostname === 'forjados-site-theta.vercel.app' ||
        url.hostname === 'forjados-site-medeiros-dev1.vercel.app' || /^forjados-site-[a-z0-9-]+-medeiros-dev1\.vercel\.app$/.test(url.hostname))
    ) {
      allowedOrigin = origin;
    }
  } catch {
    allowedOrigin = '';
  }

  return allowedOrigin
    ? {
        'Access-Control-Allow-Origin': allowedOrigin,
        'Access-Control-Allow-Methods': 'GET,OPTIONS',
        'Access-Control-Allow-Headers': 'content-type,authorization,apikey,x-client-info',
        Vary: 'Origin',
      }
    : {};
}

function errorResponse(request: Request, message: string, status: number) {
  return new Response(JSON.stringify({ ok: false, error: message }), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...corsHeaders(request),
    },
  });
}

function safeFilename(value: string) {
  const raw = value.split('/').pop() || 'arquivo';
  return raw.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'arquivo';
}

Deno.serve(async (request) => {
  if (request.headers.has('origin') && !Object.keys(corsHeaders(request)).length) return errorResponse(request, 'Origem não permitida.', 403);
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(request) });
  }

  if (request.method !== 'GET') {
    return errorResponse(request, 'Método não permitido.', 405);
  }

  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    return errorResponse(request, 'Serviço indisponível.', 500);
  }

  const url = new URL(request.url);
  const token = (url.searchParams.get('token') || '').trim();

  if (!/^[A-Za-z0-9_-]{40,160}$/.test(token)) {
    return errorResponse(request, 'Arquivo não encontrado.', 404);
  }

  // File tokens are identifiers, never standalone credentials.
  const bearer = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') || '');
  if (!bearer) return errorResponse(request, 'Acesso restrito à administração.', 401);
  const user = await supabase.auth.getUser(bearer[1]);
  if (user.error || !user.data.user) return errorResponse(request, 'Sessão inválida.', 401);
  const admin = await supabase.from('site_admins').select('user_id').eq('user_id', user.data.user.id).maybeSingle();
  if (admin.error) return errorResponse(request, 'Serviço indisponível.', 503);
  if (!admin.data) return errorResponse(request, 'Acesso restrito à administração.', 403);

  const { data: verified, error: claimsError } = await supabase.auth.getClaims(bearer[1]);
  if (claimsError || verified?.claims.sub !== user.data.user.id) return errorResponse(request, 'Sessão inválida.', 401);
  if (verified.claims.aal !== 'aal2') return errorResponse(request, 'Confirme o segundo fator de autenticação.', 403);

  const sessionId=verified.claims.session_id;
  if(typeof sessionId!=='string'||!/^[-a-f0-9]{36}$/i.test(sessionId))return errorResponse(request,'Sessão inválida.',401);
  const state=await supabase.rpc('site_admin_session_control',{p_user_id:user.data.user.id,p_session_id:sessionId,p_action:'status'});
  if(state.error||!state.data)return errorResponse(request,'Serviço indisponível.',503);
  if(!state.data.active)return errorResponse(request,'Sessão expirada. Entre novamente.',403);

  const { data: access, error: accessError } = await supabase
    .from('registration_file_tokens')
    .select('bucket_id,object_name,revoked_at')
    .eq('token', token)
    .maybeSingle();

  if (accessError) {
    console.error('Falha ao consultar token de arquivo:', accessError.message);
    return errorResponse(request, 'Serviço indisponível.', 500);
  }

  if (!access || access.revoked_at) {
    return errorResponse(request, 'Arquivo não encontrado.', 404);
  }

  if (!['fotos', 'comprovantes', 'autorizacoes'].includes(access.bucket_id)) {
    return errorResponse(request, 'Arquivo não encontrado.', 404);
  }

  const { data: file, error: downloadError } = await supabase.storage
    .from(access.bucket_id)
    .download(access.object_name);

  if (downloadError || !file) {
    if (downloadError) console.error('Falha ao baixar arquivo privado:', downloadError.message);
    return errorResponse(request, 'Arquivo não encontrado.', 404);
  }

  const contentType = file.type || 'application/octet-stream';
  const safeType = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(contentType) ? contentType : 'application/octet-stream';

  return new Response(file.stream(), {
    status: 200,
    headers: {
      'Content-Type': safeType,
      'Content-Length': String(file.size),
      'Content-Disposition': `attachment; filename="${safeFilename(access.object_name)}"`,
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': 'private, no-store, max-age=0',
      'Pragma': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      ...corsHeaders(request),
    },
  });
});
