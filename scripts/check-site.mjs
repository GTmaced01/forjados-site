import assert from 'node:assert/strict';
import http from 'node:http';
import { createHash } from 'node:crypto';

const base = new URL(process.env.SITE_URL || 'http://localhost:3100');
const api = new URL('https://oxdskhrbfslrjakutoye.supabase.co/functions/v1/');
const pages = ['/', '/equipe', '/inscricao', '/inscricao-segura', '/inscricaoequipe', '/confirmacao', '/pagamento', '/admin', '/admin/redefinir-senha', '/termo-de-ciencia', '/politica-de-privacidade'];

// Allow a freshly started local server to become ready before checking pages.
if (['localhost', '127.0.0.1'].includes(base.hostname)) {
  let ready = false;
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      const response = await fetch(base, { signal: AbortSignal.timeout(2000) });
      if (response.ok) { ready = true; break; }
    } catch { /* Server is still starting. */ }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  assert.ok(ready, 'Local server did not become ready.');
}

const editionResponse=await fetch(new URL("/api/edition",base),{signal:AbortSignal.timeout(10000)});
const allowUnconfigured=process.env.ALLOW_UNCONFIGURED_EDITION==="1";
assert.ok(editionResponse.status===200 || (allowUnconfigured && editionResponse.status===503),"Public edition configuration available or explicitly pre-migration");
const {edition}=await editionResponse.json();
if(editionResponse.ok)assert.ok(edition?.start_date && edition?.end_date && edition.start_date<=edition.end_date);
else assert.equal(edition,null);
assert.match(editionResponse.headers.get("cache-control")||"","no-store");

for (const path of pages) {
  const response = await fetch(new URL(path, base), { signal: AbortSignal.timeout(20000) });
  assert.equal(response.status, 200, path);
  assert.match(response.headers.get('content-type') || '', /text\/html/, path);
  const html = await response.text();
  assert.equal(response.headers.get('x-frame-options'), 'DENY', path);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff', path);
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer', path);
  const policy = response.headers.get('content-security-policy') || '';
  const nonce = /'nonce-([^']+)'/.exec(policy)?.[1];
  assert.ok(nonce && policy.includes("'strict-dynamic'") && policy.includes("frame-ancestors 'none'") && policy.includes("object-src 'none'"), path + ': CSP');
  assert.ok(!/script-src[^;]*'unsafe-inline'/.test(policy), path + ': no unrestricted inline scripts');
  const scripts = [...html.matchAll(/<script\b[^>]*>/g)];
  assert.ok(scripts.length && scripts.every(match => match[0].includes('nonce="' + nonce + '"') || /type="application\/ld\+json"/.test(match[0])), path + ': script nonces');
  assert.match(response.headers.get('cache-control') || '', /no-store/, path + ': nonce responses must not be cached');
  if (path.startsWith('/admin') || path === '/inscricaoequipe' || path === '/equipe' || path === '/confirmacao') assert.match(response.headers.get('x-robots-tag') || '', /noindex/, path);
  if (!['/termo-de-ciencia', '/politica-de-privacidade'].includes(path)) {
    const footers = html.match(/<footer\b[^>]*>[\s\S]*?<\/footer>/g) || [];
    assert.equal(footers.length, 1, path + ': one shared footer');
    const footer = footers[0];
    assert.ok(html.indexOf(footer) > html.indexOf('</main>'), path + ': footer outside main');
    for (const href of ['#topo', '/politica-de-privacidade', '/termo-de-ciencia', '/modelo-autorizacao-menor.pdf', '/modelo-autorizacao-pastoral.pdf', 'mailto:forjados.ofc@gmail.com', 'https://www.instagram.com/forjadosoficial_/', 'https://www.tiktok.com/@forjados.oficiall']) {
      assert.ok(footer.includes('href="' + href + '"'), path + ': ' + href);
    }
    for (const [, id] of footer.matchAll(/href="#([^"]+)"/g)) assert.ok(html.includes('id="' + id + '"'), path + ': anchor ' + id);
    if (['/equipe', '/inscricaoequipe', '/confirmacao'].includes(path)) {
      assert.ok(footer.includes('href="/equipe#duvidas"'));
      assert.ok(footer.includes('href="' + (path === '/confirmacao' ? '#confirmar-presenca' : '/confirmacao') + '"'));
      assert.ok(footer.includes('href="' + (path === '/inscricaoequipe' ? '#ficha-inscricao' : '/inscricaoequipe') + '"'));
    } else {
      assert.doesNotMatch(footer, /href="\/(equipe|confirmacao|inscricaoequipe|admin)/, path + ': no private navigation');
    }
    if (path !== '/' && path !== '/equipe') {
      for (const [tag] of footer.matchAll(/<a\b[^>]*href="\/[^"]*"[^>]*>/g)) {
        assert.match(tag, /target="_blank"/, path + ': keep form and session open');
        assert.match(tag, /rel="noopener noreferrer"/);
      }
    }
  }
  if (path === '/') {
    for (const id of ['sobre', 'informacoes', 'duvidas']) assert.ok(html.includes('id="' + id + '"'));
  }
  if (path === '/' || path === '/equipe') {
    assert.ok(html.includes('data-edition-countdown'),path+': edition countdown');
    if(edition)assert.ok(html.includes('data-edition-start="'+edition.start_date+'"') && html.includes('data-edition-end="'+edition.end_date+'"'),path+': edition dates');
    else assert.ok(!html.includes('data-edition-start=') && html.includes('Data a confirmar'),path+': fail closed while date is unconfigured');
  }
  if(path === '/equipe'){
    assert.match(html, /name="robots" content="noindex, nofollow"/);
    assert.ok(!html.includes('data-role=') && !html.includes('14 ÁREAS'),'team landing omits role catalogue');
    for (const confidential of ['Infiltrado','Inimigo','Invisível','Encenação','Logística','Cozinha','Intercessão','Espírito Santo','Mídia','Recepção','Crianças']) assert.ok(!html.includes(confidential),'team landing omits role label');
    assert.ok(html.includes('href="/inscricaoequipe"') && html.includes('href="/modelo-autorizacao-menor.pdf"') && html.includes('href="/modelo-autorizacao-pastoral.pdf"'),'team registration and documents');
    for(const anchor of ['proposito','preparacao','ficha','duvidas'])assert.ok(html.includes('id="'+anchor+'"'),'team section '+anchor);
    assert.ok(html.includes('Pesquisar dúvidas frequentes')&&html.includes('Interesse não é escala confirmada.'));
    assert.ok(html.includes('official-footer'));
  }
  if(path === '/pagamento') { assert.match(response.headers.get('x-robots-tag') || '', /noindex/); assert.ok(html.includes('name="cpf"') && html.includes('Central de pagamentos')); }
  if(path === '/confirmacao') { assert.ok(html.includes('name="cpf"') && html.includes('href="/inscricaoequipe"')); }
  if (path === '/inscricao' || path === '/inscricao-segura' || path === '/inscricaoequipe') {
    for (const field of ['nome', 'cpf', 'foto', 'sexo', 'aceitou_termo', 'aceitou_politica']) {
      assert.ok(html.includes('name="' + field + '"'), path + ': ' + field);
    }
    assert.ok(!html.includes('name="comprovante"'), 'Registration must not require a payment receipt.');
    const category = path === '/inscricaoequipe' ? 'equipe' : 'participante';
    assert.match(html, new RegExp('name="categoria"[^>]*value="' + category + '"'), path + ': category');
    assert.ok(!html.includes('/pagamento'), 'Registration must not link to a checkout.');
    for (const value of ['homem', 'mulher', 'prefiro_nao_responder']) assert.ok(html.includes('value="' + value + '"'), path + ': sex choice');
    assert.ok(!html.includes('name="gestante"'), path + ': pregnancy starts hidden');
    assert.ok(html.includes('official-footer') && html.includes('forjados.ofc@gmail.com'), path + ': shared footer');
    assert.ok(html.includes('bg-[#C79A4A]'), path + ': golden CTA');
    assert.ok(html.includes('são obrigatórios.'), path + ': required-field instructions');
    assert.match(html, new RegExp('name="form_version"[^>]*value="' + (category === 'equipe' ? '6' : '5') + '"'), path + ': form version');
    assert.equal(html.includes('name="participacao_status"'),category === 'equipe');
    if (category === 'equipe') {
      assert.equal((html.match(/name="equipe_areas_interesse"/g) || []).length, 14, path + ': all team interests');
      assert.ok(!html.includes('name="equipe_experiencia_saude"'), path + ': health experience starts hidden until Saúde is selected');
      assert.ok(html.includes('não garantem que você atuará nessas funções'), path + ': interest disclaimer');
    } else {
      assert.ok(!html.includes('name="equipe_areas_interesse"') && !html.includes('name="equipe_experiencia_saude"'), path + ': team questions must not be shown to participants');
    }
    assert.equal(html.includes('name="participacao_status"'),category === 'equipe');
    if (category === 'equipe') {
      assert.ok(html.includes('FICHA DE INSCRIÇÃO · EQUIPE'));
      assert.match(html, /name="robots" content="noindex, nofollow"/);
    }
  }
  console.log('OK page ' + path);
}

const passwordCheck = await fetch(new URL('/api/admin/password-check', base), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prefix: 'ABCDE' }) });
assert.equal(passwordCheck.status, 401, 'password-check proxy must require authentication');
assert.match(passwordCheck.headers.get('cache-control') || '', /no-store/);
console.log('OK password-check proxy rejects unauthenticated requests');

const pdf = await fetch(new URL('/modelo-autorizacao-menor.pdf', base));
assert.equal(pdf.status, 200);
assert.match(pdf.headers.get('content-type') || '', /application\/pdf/);
const minorBytes = new Uint8Array(await pdf.arrayBuffer());
assert.equal(createHash('sha256').update(minorBytes).digest('hex'), '3b18b9203b63e84c95e307f9620753efc3dd6c6fd686ecabd68c9457673f1cbe');
console.log('OK minor authorization PDF matches the supplied original');

const pastoralPdf = await fetch(new URL('/modelo-autorizacao-pastoral.pdf', base));
assert.equal(pastoralPdf.status, 200);
assert.match(pastoralPdf.headers.get('content-type') || '', /application\/pdf/);
const pastoralBytes = new Uint8Array(await pastoralPdf.arrayBuffer());
assert.equal(createHash('sha256').update(pastoralBytes).digest('hex'), '4e3c3f273296a402e2822d7d922b6c014e3eb5b4e677f5605fb79c67412fc718');
console.log('OK pastoral authorization PDF matches the supplied original');

const missing = await fetch(new URL('/pagina-inexistente-verificacao', base));
assert.equal(missing.status, 404);
console.log('OK missing page returns 404');

if (['localhost', '127.0.0.1'].includes(base.hostname)) {
  for (const host of ['forjados-site-medeiros-dev1.vercel.app', 'forjados-site-git-main-medeiros-dev1.vercel.app']) {
    // http.get preserves the explicit Host header; fetch may replace it.
    const response = await new Promise((resolve, reject) => {
      const request = http.get(new URL('/inscricao?origem=teste', base), {
        headers: { host }, timeout: 20000,
      }, (result) => { result.resume(); resolve(result); });
      request.on('error', reject);
      request.on('timeout', () => request.destroy(new Error('Redirect request timed out.')));
    });
    assert.equal(response.statusCode, 308, host);
    assert.equal(response.headers.location, 'https://forjados-site-theta.vercel.app/inscricao?origem=teste');
    console.log('OK canonical redirect ' + host);
  }
}

for (const [slug, status] of [['submit-registration', 405], ['registration-file', 404], ['site-payment', 410], ['mercado-pago-webhook', 405], ['admin-registrations', 401]]) {
  const response = await fetch(new URL(slug, api), { signal: AbortSignal.timeout(20000) });
  assert.equal(response.status, status, slug);
  console.log('OK API method/access guard ' + slug);
}
const invalidCep = await fetch(new URL('/api/cep?cep=123', base));
assert.equal(invalidCep.status, 400);
console.log('OK invalid CEP rejected before provider lookup');
console.log('Read-only checks passed; no registrations, notifications or payments were created.');
