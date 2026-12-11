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
      (url.hostname === 'forjados-site.vercel.app' ||
        url.hostname === 'forjados-site-theta.vercel.app' ||
        url.hostname.endsWith('-medeiros-dev1.vercel.app'))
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
        'Access-Control-Allow-Headers': 'content-type',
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
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(request) });
  }

  if (request.method !== 'GET') {
    return errorResponse(request, 'M�todo n�o permitido.', 405);
  }

  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    return errorResponse(request, 'Servi�o indispon�vel.', 500);
  }

  const url = new URL(request.url);
  const token = (url.searchParams.get('token') || '').trim();

  if (!/^[A-Za-z0-9_-]{40,160}$/.test(token)) {
    return errorResponse(request, 'Arquivo n�o encontrado.', 404);
  }

  const { data: access, error: accessError } = await supabase
    .from('registration_file_tokens')
    .select('bucket_id,object_name,revoked_at')
    .eq('token', token)
    .maybeSingle();

  if (accessError) {
    console.error('Falha ao consultar token de arquivo:', accessError.message);
    return errorResponse(request, 'Servi�o indispon�vel.', 500);
  }

  if (!access || access.revoked_at) {
    return errorResponse(request, 'Arquivo n�o encontrado.', 404);
  }

  if (!['fotos', 'comprovantes', 'autorizacoes'].includes(access.bucket_id)) {
    return errorResponse(request, 'Arquivo n�o encontrado.', 404);
  }

  const { data: file, error: downloadError } = await supabase.storage
    .from(access.bucket_id)
    .download(access.object_name);

  if (downloadError || !file) {
    if (downloadError) console.error('Falha ao baixar arquivo privado:', downloadError.message);
    return errorResponse(request, 'Arquivo n�o encontrado.', 404);
  }

  const contentType = file.type || 'application/octet-stream';
  const disposition = contentType.startsWith('image/') || contentType === 'application/pdf'
    ? 'inline'
    : 'attachment';

  return new Response(file.stream(), {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Content-Length': String(file.size),
      'Content-Disposition': `${disposition}; filename="${safeFilename(access.object_name)}"`,
      'Cache-Control': 'private, no-store, max-age=0',
      'Pragma': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      ...corsHeaders(request),
    },
  });
});
