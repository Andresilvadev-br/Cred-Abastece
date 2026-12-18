import { emptyData, validateBackup } from '../../public/data.js';

const cookieName = '__Host-cred_session';
const sessionLifetime = 60 * 60 * 24 * 14;
const limitWindow = 15 * 60;
const encoder = new TextEncoder();
const maxFleetBytes = 750_000;

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function reply(data, status = 200, headers = {}) {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers },
  });
}

async function body(request, limit) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type') ?? '')) {
    throw new ApiError(415, 'Envie os dados no formato JSON.');
  }
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError(400, 'Informe os dados da solicitação.');
  const decoder = new TextDecoder();
  let size = 0;
  let json = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new ApiError(413, 'Os dados excedem o tamanho permitido.');
    }
    json += decoder.decode(value, { stream: true });
  }
  try {
    return JSON.parse(json + decoder.decode());
  } catch {
    throw new ApiError(400, 'Os dados enviados são inválidos.');
  }
}

function hex(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function randomHex(length) {
  return hex(crypto.getRandomValues(new Uint8Array(length)));
}

async function digest(value) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))));
}

async function passwordHash(password, salt) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(salt), iterations: 100_000 },
    key,
    256,
  );
  return hex(new Uint8Array(bits));
}

function matches(a, b) {
  let mismatch = 0;
  for (let index = 0; index < a.length; index++) mismatch |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return mismatch === 0;
}

function cookie(token, age) {
  return `${cookieName}=${token}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`;
}

async function sessionHash(request) {
  const pair = (request.headers.get('Cookie') ?? '').split(';').map((item) => item.trim())
    .find((item) => item.startsWith(cookieName + '='));
  const token = pair?.slice(cookieName.length + 1);
  return /^[a-f0-9]{64}$/.test(token ?? '') ? digest(token) : null;
}

async function authorize(db, request, now) {
  const hash = await sessionHash(request);
  if (!hash) throw new ApiError(401, 'Entre na sua conta para acessar a frota.');
  const account = await db.prepare(
    'SELECT accounts.id, email, fleet, revision FROM accounts JOIN sessions ON sessions.account_id = accounts.id WHERE token_hash = ? AND expires_at > ?',
  ).bind(hash, now).first();
  if (!account) throw new ApiError(401, 'Sua sessão expirou. Entre novamente.');
  return account;
}

async function rateLimit(db, key, now, max) {
  const expires = (Math.floor(now / limitWindow) + 1) * limitWindow;
  const bucket = await digest(key + ':' + expires);
  const row = await db.prepare(
    'INSERT INTO auth_limits (bucket, expires_at, attempts) VALUES (?, ?, 1) ON CONFLICT(bucket) DO UPDATE SET attempts = attempts + 1 RETURNING attempts',
  ).bind(bucket, expires).first();
  if (row.attempts > max) throw new ApiError(429, 'Muitas tentativas. Aguarde até 15 minutos e tente novamente.');
}

function accountView(account) {
  return { id: account.id, email: account.email, fleet: JSON.parse(account.fleet), revision: account.revision };
}

async function signIn(context, now, register) {
  const { request, env } = context;
  const db = env.DB;
  const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
  await rateLimit(db, (register ? 'register:' : 'login:') + ip, now, register ? 10 : 35);
  const fields = await body(request, 2048);
  const email = typeof fields?.email === 'string' ? fields.email.trim().toLowerCase() : '';
  const password = fields?.password;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || typeof password !== 'string' || password.length < 12 || password.length > 128) {
    throw new ApiError(400, 'Informe um e-mail válido e uma senha de 12 a 128 caracteres.');
  }
  let account;
  if (register) {
    const salt = randomHex(16);
    const hash = await passwordHash(password, salt);
    account = await db.prepare(
      'INSERT INTO accounts (id, email, salt, password_hash, fleet) VALUES (?, ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING RETURNING id, email, fleet, revision',
    ).bind(crypto.randomUUID(), email, salt, hash, JSON.stringify(emptyData())).first();
    if (!account) throw new ApiError(409, 'Este e-mail já está cadastrado. Entre na sua conta.');
  } else {
    await rateLimit(db, 'email:' + email, now, 12);
    account = await db.prepare('SELECT * FROM accounts WHERE email = ?').bind(email).first();
    const hash = await passwordHash(password, account?.salt ?? '00000000000000000000000000000000');
    if (!matches(hash, account?.password_hash ?? '0'.repeat(64)) || !account) throw new ApiError(401, 'E-mail ou senha inválidos.');
  }
  const token = randomHex(32);
  const previousHash = await sessionHash(request);
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE expires_at <= ? OR token_hash = ?').bind(now, previousHash),
    db.prepare('INSERT INTO sessions (token_hash, account_id, expires_at) VALUES (?, ?, ?)').bind(await digest(token), account.id, now + sessionLifetime),
    db.prepare('DELETE FROM auth_limits WHERE expires_at <= ?').bind(now),
  ]);
  return reply(accountView(account), register ? 201 : 200, { 'Set-Cookie': cookie(token, sessionLifetime) });
}

async function updateFleet(db, request, account) {
  const payload = await body(request, maxFleetBytes);
  if (payload?.accountId !== account.id) throw new ApiError(401, 'A conta desta sessão mudou. Entre novamente.');
  if (!Number.isSafeInteger(payload.revision) || payload.revision < 0) throw new ApiError(400, 'Revisão inválida.');
  try {
    validateBackup(payload.fleet);
  } catch (error) {
    throw new ApiError(400, error.message);
  }
  const changed = await db.prepare(
    'UPDATE accounts SET fleet = ?, revision = revision + 1 WHERE id = ? AND revision = ? RETURNING revision',
  ).bind(JSON.stringify(payload.fleet), account.id, payload.revision).first();
  if (!changed) throw new ApiError(409, 'A frota foi atualizada em outro dispositivo. Atualize a página e tente novamente.');
  return reply(changed);
}

export async function onRequest(context) {
  const { request, env, params } = context;
  const route = params.route;
  const method = request.method;
  const now = Math.floor(Date.now() / 1000);
  try {
    if (method !== 'GET' && request.headers.get('Origin') !== new URL(request.url).origin) {
      throw new ApiError(403, 'Abra o Cred Abastece para continuar.');
    }
    if (!env.DB) throw new ApiError(503, 'O armazenamento das contas está indisponível.');
    if (method === 'POST' && (route === 'register' || route === 'login')) {
      return await signIn(context, now, route === 'register');
    }
    if (method === 'POST' && route === 'logout') {
      const hash = await sessionHash(request);
      if (hash) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(hash).run();
      return reply({}, 200, { 'Set-Cookie': cookie('', 0) });
    }
    if (route === 'fleet' && (method === 'GET' || method === 'PUT')) {
      const account = await authorize(env.DB, request, now);
      return method === 'GET' ? reply(accountView(account)) : await updateFleet(env.DB, request, account);
    }
    throw new ApiError(404, 'Rota indisponível.');
  } catch (error) {
    if (error instanceof ApiError) return reply({ error: error.message }, error.status);
    console.error('Cred Abastece API', error);
    return reply({ error: 'O serviço de contas está indisponível. Tente novamente.' }, 503);
  }
}
