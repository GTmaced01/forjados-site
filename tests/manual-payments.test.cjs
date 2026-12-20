const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"),
  ts = require("typescript");
const { webcrypto } = require("node:crypto");
function moduleFor(path, imports = {}, globals = {}) {
  const source = ts.transpileModule(fs.readFileSync(path, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const out = {};
  require("vm").runInNewContext(source, {
    exports: out,
    require: (id) => imports[id],
    crypto: webcrypto,
    Uint8Array,
    TextEncoder,
    AbortSignal,
    URL,
    File,
    Buffer,
    Response,
    ...globals,
  });
  return out;
}
const shared = moduleFor("supabase/functions/_shared/manual-payment.ts");
const auth = moduleFor("supabase/functions/_shared/participation-security.ts");
const sample = {
  category: "equipe",
  status: "pendente",
  ticket: "a".repeat(64),
  recipient: "Associação",
  city: "São Paulo",
  pix: "pix@example.org",
  cents: 8990,
  link: "https://example.org/cartao",
  installments: "Até 3x",
};
test("Pix contém o valor em reais, nome e cidade normalizados e CRC", () => {
  assert.equal(
    shared.pixCode(sample.pix, sample.recipient, sample.city, 8990),
    "00020126370014br.gov.bcb.pix0115pix@example.org520400005303986540589.905802BR5910ASSOCIACAO6009SAO PAULO62070503***6304D6C4",
  );
  assert.match(
    shared.pixCode(sample.pix, sample.recipient, sample.city, 17990),
    /5406179\.90/,
  );
  for (const amount of [0, -100, 89.9, NaN])
    assert.throws(() => shared.pixCode(sample.pix, "Nome", "Cidade", amount));
  assert.throws(() => shared.pixCode("invalida", "Nome", "Cidade", 8990));
});
test("cartão permite HTTPS sem credenciais e anexo exige assinatura de arquivo", () => {
  for (const link of [
    "javascript:alert(1)",
    "http://example.org",
    "https://example.org@bad.example",
    "data:text/html,X",
  ])
    assert.equal(shared.safeLink(link), false);
  assert.equal(shared.safeLink(sample.link), true);
  assert.equal(
    shared.receiptType(Buffer.from("<html>fake receipt</html>")),
    null,
  );
  assert.equal(
    shared.receiptType(Buffer.from("%PDF-1.4 document...")).ext,
    "pdf",
  );
  assert.equal(shared.receiptType(Buffer.alloc(shared.MAX_RECEIPT + 1)), null);
});
const secret = "c".repeat(64);
function endpoint(output, human = true) {
  const calls = [];
  const { POST } = moduleFor(
    "app/api/pagamento/route.ts",
    {
      "botid/server": {
        checkBotId: async () => ({
          isBot: !human,
          isHuman: human,
          isVerifiedBot: false,
          bypassed: false,
        }),
      },
      "../../../supabase/functions/_shared/participation-security": auth,
      "../../../supabase/functions/_shared/manual-payment": shared,
    },
    {
      process: {
        env: {
          VERCEL: "1",
          REGISTRATION_CHALLENGE_SECRET: secret,
          NEXT_PUBLIC_SUPABASE_URL: "https://test.example.org",
        },
      },
      fetch: async (url, init) => {
        calls.push(init);
        return Response.json(output);
      },
    },
  );
  return {
    calls,
    post: (fields) => {
      const form = new FormData();
      for (const [k, v] of Object.entries(fields)) form.set(k, v);
      return POST(
        new Request("https://example.org/api/pagamento", {
          method: "POST",
          body: form,
        }),
      );
    },
  };
}
test("consulta assinada ignora valor e categoria do navegador e filtra dados pessoais", async () => {
  const { calls, post } = endpoint({
    ...sample,
    nome: "segredo",
    cpf: "segredo",
    comprovante_url: "segredo",
  });
  const res = await post({
    cpf: "529.982.247-25",
    category: "participante",
    cents: "1",
  });
  assert.deepEqual(await res.json(), sample);
  assert.deepEqual(JSON.parse(calls[0].body), {
    cpf: "52998224725",
    ip: "unknown",
    recent: null,
  });
  assert.ok(
    await auth.verifyParticipationRequest(
      secret,
      "manual-payment|" + calls[0].body,
      calls[0].headers["X-Payment-Signature"],
    ),
  );
  assert.equal(
    await auth.verifyParticipationRequest(
      secret,
      calls[0].body,
      calls[0].headers["X-Payment-Signature"],
    ),
    null,
  );
});
test("não expõe dados de cobrança após pagamento ou envio", async () => {
  for (const status of [
    "pago",
    "em_analise",
    "blocked",
    "missing",
    "disabled",
    "limited",
  ]) {
    const { post } = endpoint({ ...sample, status });
    assert.deepEqual(await (await post({ cpf: "52998224725" })).json(), {
      status,
    });
  }
});
test("CPF inválido, bot e arquivo disfarçado não chegam ao Supabase", async () => {
  const { post, calls } = endpoint(sample);
  assert.equal((await post({ cpf: "00000000000" })).status, 400);
  assert.equal(
    (
      await post({
        ticket: sample.ticket,
        receipt: new File(["html"], "fake.pdf", { type: "application/pdf" }),
      })
    ).status,
    400,
  );
  assert.equal(calls.length, 0);
  assert.equal(
    (await endpoint(sample, false).post({ cpf: "52998224725" })).status,
    403,
  );
});
test("upload só repassa ticket e bytes e não aceita aprovação do cliente", async () => {
  const { post, calls } = endpoint({ status: "em_analise" });
  const file = new File(["%PDF-1.4 document..."], "privado.pdf", {
    type: "application/pdf",
  });
  const res = await post({
    ticket: sample.ticket,
    receipt: file,
    status: "pago",
  });
  assert.deepEqual(await res.json(), { status: "em_analise" });
  assert.deepEqual(Object.keys(JSON.parse(calls[0].body)).sort(), [
    "receipt",
    "ticket",
  ]);
});
