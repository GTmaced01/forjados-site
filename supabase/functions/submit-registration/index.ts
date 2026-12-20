import { createClient } from 'npm:@supabase/supabase-js@2.110.2';
import { requiresPastoralAuthorization } from '../_shared/church.ts';
import { parseTeamDetails } from '../_shared/team.ts';
import { parseAddress } from '../_shared/address.ts';
import { verifyRegistrationProof } from '../_shared/registration-proof.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const FILE_PROXY_BASE = `${SUPABASE_URL}/functions/v1/registration-file?token=`;
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const MAX_REQUEST_SIZE = 21 * 1024 * 1024; // Four legacy/current 5 MB documents plus multipart overhead.

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

type UploadRecord = { bucket: string; path: string };
type DetectedFile = { ext: 'jpg' | 'png' | 'webp' | 'pdf'; mime: string };

function allowedOrigin(origin: string) {
  if (!origin) return true;
  try {
    const url = new URL(origin);
    return (
      url.protocol === 'https:' &&
      (url.hostname === 'forjados-site-theta.vercel.app' ||
        url.hostname === 'forjados-site-medeiros-dev1.vercel.app' ||
        /^forjados-site-[a-z0-9-]+-medeiros-dev1\.vercel\.app$/.test(url.hostname))
    );
  } catch {
    return false;
  }
}

function corsHeaders(request: Request) {
  const origin = request.headers.get('origin') || '';
  return origin && allowedOrigin(origin)
    ? {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'POST,OPTIONS',
        'Access-Control-Allow-Headers': 'content-type,authorization,apikey,x-client-info,x-registration-proof',
        Vary: 'Origin',
      }
    : {};
}

function jsonResponse(request: Request, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...corsHeaders(request),
    },
  });
}

function cleanText(value: FormDataEntryValue | null, maxLength: number, required = false) {
  if (value !== null && typeof value !== 'string') throw new Error('Informe um valor de texto válido.');
  const text = String(value ?? '').replace(/\u0000/g, '').trim();
  if (required && !text) throw new Error('Campo obrigatório não preenchido.');
  if (text.length > maxLength) throw new Error('Um dos campos excede o tamanho permitido.');
  return text;
}

class FieldError extends Error {
  constructor(public field: string, message: string) { super(message); }
}

function readText(form: FormData, name: string, maxLength: number, required = false) {
  try { return cleanText(form.get(name), maxLength, required); }
  catch (error) { throw new FieldError(name, error instanceof Error ? error.message : 'Confira este campo.'); }
}

function boolField(form: FormData, name: string) {
  const value = String(form.get(name) ?? '').toLowerCase();
  return ['true', '1', 'sim', 'on', 'yes'].includes(value);
}

function onlyDigits(value: string) {
  return value.replace(/\D/g, '');
}

function validCpf(value: string) {
  const cpf = onlyDigits(value);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;

  const digit = (baseLength: number) => {
    let sum = 0;
    for (let i = 0; i < baseLength; i += 1) {
      sum += Number(cpf[i]) * (baseLength + 1 - i);
    }
    const result = 11 - (sum % 11);
    return result >= 10 ? 0 : result;
  };

  return digit(9) === Number(cpf[9]) && digit(10) === Number(cpf[10]);
}

function formatCpf(value: string) {
  const cpf = onlyDigits(value);
  return `${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9, 11)}`;
}

function calculateAge(dateValue: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateValue)) return -1;
  const [year, month, day] = dateValue.split('-').map(Number);
  const birth = new Date(Date.UTC(year, month - 1, day));
  if (
    birth.getUTCFullYear() !== year ||
    birth.getUTCMonth() !== month - 1 ||
    birth.getUTCDate() !== day
  ) return -1;

  const now = new Date();
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  if (birth > today) return -1;

  let age = today.getUTCFullYear() - year;
  if (
    today.getUTCMonth() < month - 1 ||
    (today.getUTCMonth() === month - 1 && today.getUTCDate() < day)
  ) age -= 1;
  return age;
}

function validEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 254;
}

function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function detectFile(file: File, allowPdf: boolean): Promise<DetectedFile | null> {
  if (file.size <= 0 || file.size > MAX_FILE_SIZE) return null;
  const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());

  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }

  if (
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }

  if (
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }

  if (
    allowPdf && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 &&
    bytes[3] === 0x46 && bytes[4] === 0x2d
  ) {
    return { ext: 'pdf', mime: 'application/pdf' };
  }

  return null;
}

async function hmacHex(secret: string, message: string) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function getClientIp(request: Request) {
  return (
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-real-ip') ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown'
  );
}

async function enforceRateLimit(request: Request) {
  const { data: secretRow, error: secretError } = await supabase
    .from('site_runtime_secrets')
    .select('secret_value')
    .eq('secret_name', 'registration_webhook')
    .maybeSingle();

  if (secretError || !secretRow?.secret_value) {
    throw new Error('Rate limiter indisponível.');
  }

  const ipHash = await hmacHex(secretRow.secret_value, getClientIp(request));
  const { data, error } = await supabase.rpc('registration_reserve_attempt', { p_hash: ipHash });
  if (error || typeof data !== 'boolean') throw new Error('Rate limiter indisponível.');
  return data;
}

class RequestTooLarge extends Error {}
async function boundedFormData(request: Request) {
  if (Number(request.headers.get('content-length') || '0') > MAX_REQUEST_SIZE) throw new RequestTooLarge();
  const reader = request.body?.getReader();
  if (!reader) throw new Error('Informe os dados do formulário.');
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const result = await reader.read();
      if (result.done) break;
      total += result.value.byteLength;
      if (total > MAX_REQUEST_SIZE) { await reader.cancel(); throw new RequestTooLarge(); }
      chunks.push(result.value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  const form = await new Response(bytes, { headers: { 'Content-Type': request.headers.get('content-type') || '' } }).formData();
  if (Array.from(form).length > 80) throw new Error('Informe apenas os campos do formulário.');
  return form;
}

async function uploadFile(
  bucket: 'fotos' | 'comprovantes' | 'autorizacoes',
  file: File,
  detected: DetectedFile,
  uploaded: UploadRecord[]
) {
  const path = `${crypto.randomUUID()}.${detected.ext}`;
  const bytes = await file.arrayBuffer();
  const { error } = await supabase.storage.from(bucket).upload(path, bytes, {
    contentType: detected.mime,
    cacheControl: '0',
    upsert: false,
  });
  if (error) throw new Error(`Falha ao armazenar ${bucket}.`);
  uploaded.push({ bucket, path });
  return path;
}

async function cleanup(uploaded: UploadRecord[], registrationId?: string) {
  for (const item of uploaded) {
    await supabase.storage.from(item.bucket).remove([item.path]).catch(() => undefined);
  }
  if (registrationId) {
    await supabase.from('registration_file_tokens').delete().eq('registration_id', registrationId);
    await supabase.from('inscritos').delete().eq('id', registrationId);
  }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(request) });
  }

  if (request.method !== 'POST') {
    return jsonResponse(request, { ok: false, error: 'Método não permitido.' }, 405);
  }

  const origin = request.headers.get('origin') || '';
  if (origin && !allowedOrigin(origin)) {
    return jsonResponse(request, { ok: false, error: 'Origem não permitida.' }, 403);
  }

  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    return jsonResponse(request, { ok: false, error: 'Serviço indisponível.' }, 500);
  }

  // A ticket is only issued after a successful participant registration or by an MFA admin.
  if (new URL(request.url).searchParams.get('action') === 'whatsapp') {
    if (request.headers.get('content-type') !== 'text/plain' || Number(request.headers.get('content-length')) > 36) {
      return jsonResponse(request, {ok:false},400);
    }
    const ticket = await request.text();
    if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(ticket)) {
      return jsonResponse(request,{ok:false},400);
    }
    const opened = await supabase.rpc('open_participant_invite',{p_ticket:ticket});
    if (opened.error) return jsonResponse(request,{ok:false},503);
    if (!opened.data) return jsonResponse(request,{ok:false},410);
    return jsonResponse(request,{ok:true,link:opened.data});
  }

  if (!(request.headers.get('content-type') || '').toLowerCase().includes('multipart/form-data')) {
    return jsonResponse(request, { ok: false, error: 'Formato de envio inválido.' }, 415);
  }

  try {
    if (!(await enforceRateLimit(request))) {
      return jsonResponse(
        request,
        { ok: false, error: 'Muitas tentativas de inscrição. Aguarde antes de tentar novamente.' },
        429
      );
    }
  } catch (error) {
    console.error('Registration rate limiter unavailable');
    return jsonResponse(request, { ok: false, error: 'Serviço temporariamente indisponível.' }, 503);
  }

  // A signed, single-use proof is mandatory even when the Edge Function is called directly.
  const token = request.headers.get('x-registration-proof') || '';
  const denied = () => jsonResponse(request, { ok: false, error: 'Verificação de segurança necessária. Atualize a página e tente novamente.' }, 403);
  if (!token || token.length > 160) return denied();
  let proof;
  try {
    const { data: row, error } = await supabase.from('site_runtime_secrets').select('secret_value').eq('secret_name', 'registration_captcha').maybeSingle();
    if (error || !row?.secret_value) throw new Error('Challenge secret unavailable');
    proof = await verifyRegistrationProof(row.secret_value, token);
    if (!proof) return denied();
    const consumed = await supabase.rpc('registration_consume_challenge', { p_nonce: proof.nonce, p_expires_at: new Date(proof.expiresAt).toISOString() });
    if (consumed.error || typeof consumed.data !== 'boolean') throw new Error('Challenge replay guard unavailable');
    if (!consumed.data) return denied();
  } catch {
    return jsonResponse(request, { ok: false, error: 'Verificação de segurança temporariamente indisponível.' }, 503);
  }

  const uploaded: UploadRecord[] = [];
  let registrationId = '';

  try {
    const form = await boundedFormData(request);

    // Honeypot for simple automated submissions.
    if (readText(form, 'website', 200, false)) {
      return jsonResponse(request, { ok: true });
    }

    const categoria = readText(form, 'categoria', 20) || 'participante';
    if (!['participante', 'equipe'].includes(categoria)) throw new Error('Informe uma categoria válida.');

    if (categoria !== proof.category) return denied();
    const teamDetails = parseTeamDetails(form, categoria, ['4','5','6'].includes(String(form.get('form_version'))));
    const teamError = Object.entries(teamDetails.errors)[0];
    if (teamError) throw new FieldError(teamError[0], teamError[1]);

    // Older team forms did not ask about attendance. Preserve NULL for them.
    const participacao = categoria === 'equipe' && form.get('form_version') === '6' ? readText(form,'participacao_status',20,true) : null;
    if(participacao!==null&&!['sim','nao','indefinido'].includes(participacao))throw new FieldError('participacao_status','Informe se você vai participar da próxima edição.');
    const nome = readText(form, 'nome', 160, true);
    const cpfInput = readText(form, 'cpf', 20, true);
    const telefone = readText(form, 'telefone', 40, true);
    const email = readText(form, 'email', 254, true).toLowerCase();
    const address = ['5','6'].includes(String(form.get('form_version'))) ? parseAddress(form) : null;
    const addressError = address && Object.entries(address.errors)[0];
    if(addressError) throw new FieldError(addressError[0],addressError[1]);
    const endereco = address?.values.endereco ?? readText(form, 'endereco', 240, true);
    const cidade = address?.values.cidade ?? readText(form, 'cidade', 120, true);
    const dataNascimento = readText(form, 'data_nascimento', 10, true);
    const congrega = readText(form, 'congrega', 10, true);
    const igrejaInput = readText(form, 'igreja', 160, false);
    const sexo = readText(form, 'sexo', 30, ['2', '3', '4', '5', '6'].includes(String(form.get('form_version')))) || null;
    if (sexo && !['homem', 'mulher', 'prefiro_nao_responder'].includes(sexo)) {
      throw new FieldError('sexo', 'Selecione Homem, Mulher ou Prefiro não responder.');
    }
    // Older cached forms did not ask about sex. Preserve their original validation.
    const perguntaGravidez = sexo === 'mulher' || sexo === null;
    const gestante = perguntaGravidez ? readText(form, 'gestante', 10, true) : null;
    const camisa = readText(form, 'camisa', 8, true);
    const alergias = readText(form, 'alergias', 1000, true);
    const medicamentos = readText(form, 'medicamentos', 1000, true);
    const condicaoSaude = readText(form, 'condicao_saude', 1500, true);
    const restricaoAlimentar = readText(form, 'restricao_alimentar', 1000, true);
    const contatoNome = readText(form, 'contato_emergencia_nome', 160, true);
    const contatoTelefone = readText(form, 'contato_emergencia_telefone', 40, true);

    if (!validCpf(cpfInput)) throw new FieldError('cpf', 'Informe um CPF válido.');
    if (!validEmail(email)) throw new FieldError('email', 'Informe um e-mail válido.');
    if (!['sim', 'nao'].includes(congrega)) throw new FieldError('congrega', 'Informe se congrega em alguma igreja.');
    if (congrega === 'sim' && !igrejaInput) throw new FieldError('igreja', 'Informe qual igreja você congrega.');
    if (perguntaGravidez && !['sim', 'nao'].includes(gestante || '')) throw new FieldError('gestante', 'Informe se está grávida.');
    if (gestante === 'sim') throw new FieldError('gestante', 'A inscrição não pode ser concluída para participante gestante.');
    if (!['PP', 'P', 'M', 'G', 'GG', 'XG', 'EXG'].includes(camisa)) {
      throw new FieldError('camisa', 'Tamanho de camisa inválido.');
    }

    const age = calculateAge(dataNascimento);
    if (age < 0 || age > 120) throw new FieldError('data_nascimento', 'Informe uma data de nascimento válida.');

    const aceitouTermo = boolField(form, 'aceitou_termo');
    const aceitouPolitica = boolField(form, 'aceitou_politica');
    const autorizaUsoImagem = boolField(form, 'autoriza_uso_imagem');
    if (!aceitouTermo) throw new FieldError('aceitou_termo', 'É necessário aceitar o Termo de Participação.');
    if (!aceitouPolitica) throw new FieldError('aceitou_politica', 'É necessário aceitar a Política de Privacidade.');

    const cpf = formatCpf(cpfInput);

    const { data: cpfExisting, error: cpfError } = await supabase
      .from('inscritos')
      .select('id')
      .eq('cpf', cpf)
      .limit(1);
    if (cpfError) throw new Error('Não foi possível validar a inscrição.');
    if (cpfExisting && cpfExisting.length > 0) throw new FieldError('cpf', 'Já existe uma inscrição para este CPF.');

    const { data: emailExisting, error: emailError } = await supabase
      .from('inscritos')
      .select('id')
      .eq('email', email)
      .limit(1);
    if (emailError) throw new Error('Não foi possível validar a inscrição.');
    if (emailExisting && emailExisting.length > 0) throw new FieldError('email', 'Já existe uma inscrição para este e-mail.');

    const foto = form.get('foto');
    const comprovante = form.get('comprovante');
    const autorizacao = form.get('autorizacao_menor');
    const pastoral = form.get('autorizacao_pastoral');
    if (!(foto instanceof File)) throw new FieldError('foto', 'A foto de rosto é obrigatória.');
    // Accept receipts from older clients, but registration no longer requires payment.
    const comprovanteFile = comprovante instanceof File && comprovante.size > 0 ? comprovante : null;

    const fotoType = await detectFile(foto, false);
    const comprovanteType = comprovanteFile ? await detectFile(comprovanteFile, true) : null;
    if (!fotoType) throw new FieldError('foto', 'Foto inválida. Use JPG, PNG ou WebP com até 5 MB.');
    if (comprovanteFile && !comprovanteType) throw new FieldError('comprovante', 'Comprovante inválido. Use imagem ou PDF com até 5 MB.');

    let autorizacaoFile: File | null = null;
    let autorizacaoType: DetectedFile | null = null;
    if (age < 18) {
      if (!(autorizacao instanceof File)) {
        throw new FieldError('autorizacao_menor', 'A autorização assinada é obrigatória para menor de idade.');
      }
      autorizacaoFile = autorizacao;
      autorizacaoType = await detectFile(autorizacaoFile, true);
      if (!autorizacaoType) {
        throw new FieldError('autorizacao_menor', 'Autorização inválida. Use imagem ou PDF com até 5 MB.');
      }
    }

    let pastoralFile: File | null = null;
    let pastoralType: DetectedFile | null = null;
    if (requiresPastoralAuthorization(congrega, igrejaInput)) {
      if (!(pastoral instanceof File) || !pastoral.size) throw new FieldError('autorizacao_pastoral', 'Envie a autorização pastoral assinada. Atualize a página se o campo não aparecer.');
      pastoralFile = pastoral;
      pastoralType = await detectFile(pastoralFile, true);
      if (!pastoralType) throw new FieldError('autorizacao_pastoral', 'Autorização pastoral inválida. Use JPG, PNG, WebP ou PDF com até 5 MB.');
    }

    const fotoPath = await uploadFile('fotos', foto, fotoType, uploaded);
    const comprovantePath = comprovanteFile && comprovanteType
      ? await uploadFile('comprovantes', comprovanteFile, comprovanteType, uploaded)
      : '';
    const autorizacaoPath = autorizacaoFile && autorizacaoType
      ? await uploadFile('autorizacoes', autorizacaoFile, autorizacaoType, uploaded)
      : '';
    const pastoralPath = pastoralFile && pastoralType
      ? await uploadFile('autorizacoes', pastoralFile, pastoralType, uploaded)
      : '';

    registrationId = crypto.randomUUID();
    const fotoToken = randomToken();
    const comprovanteToken = comprovantePath ? randomToken() : '';
    const autorizacaoToken = autorizacaoPath ? randomToken() : '';
    const pastoralToken = pastoralPath ? randomToken() : '';

    const row = {
      id: registrationId,
      nome,
      categoria,
      ...teamDetails.values,
      ...(participacao ? {participacao_status:participacao,participacao_atualizada_em:new Date().toISOString(),participacao_origem:'ficha'} : {}),
      cpf,
      telefone,
      email,
      ...(address?.values || {}),
      endereco,
      cidade,
      data_nascimento: dataNascimento,
      idade: String(age),
      igreja: congrega === 'sim' ? igrejaInput : 'Não congrega',
      sexo,
      gestante,
      camisa,
      alergias,
      medicamentos,
      condicao_saude: condicaoSaude,
      restricao_alimentar: restricaoAlimentar,
      contato_emergencia_nome: contatoNome,
      contato_emergencia_telefone: contatoTelefone,
      foto_url: `${FILE_PROXY_BASE}${fotoToken}`,
      comprovante_url: comprovanteToken ? `${FILE_PROXY_BASE}${comprovanteToken}` : null,
      autorizacao_menor_url: autorizacaoToken ? `${FILE_PROXY_BASE}${autorizacaoToken}` : '',
      autorizacao_pastoral_url: pastoralToken ? `${FILE_PROXY_BASE}${pastoralToken}` : null,
      pagamento_status: 'pendente',
      observacao_admin: '',
      aceitou_termo: aceitouTermo,
      aceitou_politica: aceitouPolitica,
      autoriza_uso_imagem: autorizaUsoImagem,
    };

    const { error: insertError } = await supabase.from('inscritos').insert(row);
    if (insertError) {
      if (insertError.code === '23505') throw new Error('Esta inscrição já foi registrada.');
      console.error('Falha ao inserir inscrição:', insertError.message);
      throw new Error('Não foi possível salvar a inscrição.');
    }

    const tokenRows = [
      ...(pastoralToken ? [{
        token: pastoralToken, registration_id: registrationId,
        bucket_id: 'autorizacoes', object_name: pastoralPath, file_kind: 'pastoral',
      }] : []),
      {
        token: fotoToken,
        registration_id: registrationId,
        bucket_id: 'fotos',
        object_name: fotoPath,
        file_kind: 'foto',
      },
      ...(comprovanteToken
        ? [{
            token: comprovanteToken,
            registration_id: registrationId,
            bucket_id: 'comprovantes',
            object_name: comprovantePath,
            file_kind: 'comprovante',
          }]
        : []),
      ...(autorizacaoToken
        ? [{
            token: autorizacaoToken,
            registration_id: registrationId,
            bucket_id: 'autorizacoes',
            object_name: autorizacaoPath,
            file_kind: 'autorizacao',
          }]
        : []),
    ];

    const { error: tokenError } = await supabase.from('registration_file_tokens').insert(tokenRows);
    if (tokenError) {
      console.error('Falha ao registrar tokens de arquivo:', tokenError.message);
      throw new Error('Não foi possível concluir a proteção dos arquivos.');
    }

    // An optional invitation outage must never roll back a completed registration.
    let whatsapp_ticket: string | undefined;
    if (categoria === 'participante') {
      try {
        const issued = await supabase.rpc('issue_participant_invite',{p_id:registrationId}).abortSignal(AbortSignal.timeout(4000));
        if (!issued.error && typeof issued.data === 'string') whatsapp_ticket = issued.data;
        if (issued.error) console.error('WhatsApp invite unavailable');
      } catch { console.error('WhatsApp invite unavailable'); }
    }
    return jsonResponse(request, { ok: true, registration_id: registrationId, whatsapp_ticket }, 201);
  } catch (error) {
    if (error instanceof RequestTooLarge) return jsonResponse(request, { ok: false, error: 'Envio muito grande. Confira o tamanho dos anexos.' }, 413);
    const message = error instanceof Error ? error.message : 'Erro inesperado ao enviar inscrição.';
    console.error('Falha na inscrição:', error instanceof FieldError ? 'validation' : 'submission');
    await cleanup(uploaded, registrationId || undefined);

    const clientError = error instanceof FieldError || [
      'Informe ',
      'É necessário ',
      'Já existe ',
      'A inscrição ',
      'A foto ',
      'O comprovante ',
      'Foto inválida',
      'Comprovante inválido',
      'Autorização inválida',
      'A autorização ',
      'Tamanho de camisa inválido',
      'Um dos campos ',
      'Campo obrigatório',
      'Esta inscrição ',
    ].some((prefix) => message.startsWith(prefix));

    return jsonResponse(
      request,
      { ok: false, error: clientError ? message : 'Não foi possível concluir a inscrição. Tente novamente.',
        ...(error instanceof FieldError ? { field_errors: { [error.field]: message } } : {}) },
      clientError ? 400 : 500
    );
  }
});
