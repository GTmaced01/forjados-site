export type RegistrationCategory = 'participante' | 'equipe';
export type RegistrationProof = { category: RegistrationCategory; nonce: string; expiresAt: number };
const ttl = 300;
const encoder = new TextEncoder();

export function validCategory(value: unknown): value is RegistrationCategory {
  return value === 'participante' || value === 'equipe';
}

async function key(secret: string) {
  if (secret.length < 64) throw new Error('Missing registration challenge secret');
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function issueRegistrationProof(secret: string, category: RegistrationCategory, now = Date.now()) {
  const prefix = `v1.${category}.${Math.floor(now / 1000) + ttl}.${crypto.randomUUID().replace(/-/g, '')}`;
  const signature = await crypto.subtle.sign('HMAC', await key(secret), encoder.encode(prefix));
  return prefix + '.' + Array.from(new Uint8Array(signature), n => n.toString(16).padStart(2, '0')).join('');
}

export async function verifyRegistrationProof(secret: string, token: string, now = Date.now()): Promise<RegistrationProof | null> {
  const match = /^v1\.(participante|equipe)\.(\d{10})\.([a-f0-9]{32})\.([a-f0-9]{64})$/.exec(token);
  if (!match) return null;
  const [, category, expiry, nonce, signature] = match;
  const expiresAt = Number(expiry) * 1000;
  if (!validCategory(category) || expiresAt <= now || expiresAt > now + (ttl + 5) * 1000) return null;
  const bytes = Uint8Array.from(signature.match(/../g)!, hex => parseInt(hex, 16));
  if (!await crypto.subtle.verify('HMAC', await key(secret), bytes, encoder.encode(token.slice(0, -65)))) return null;
  return { category, nonce, expiresAt };
}
