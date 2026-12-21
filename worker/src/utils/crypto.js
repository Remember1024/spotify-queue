const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toHex(bytes) {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function fromHex(hex) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

export function timingSafeEqualBytes(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function deriveAesKey(secret) {
  const hash = await crypto.subtle.digest('SHA-256', encoder.encode(secret));
  return crypto.subtle.importKey('raw', hash, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export async function encryptText(plainText, secret) {
  if (!plainText) return null;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(secret);
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoder.encode(plainText)
  );
  return `${toHex(iv)}:${toHex(new Uint8Array(encrypted))}`;
}

export async function decryptText(payload, secret) {
  if (!payload) return null;
  const [ivHex, dataHex] = payload.split(':');
  if (!ivHex || !dataHex) throw new Error('Invalid encrypted payload');
  const key = await deriveAesKey(secret);
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromHex(ivHex) },
    key,
    fromHex(dataHex)
  );
  return decoder.decode(decrypted);
}

async function hmacSha256(secret, message) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return new Uint8Array(sig);
}

export async function signSessionToken(payloadObj, secret) {
  const payload = toBase64Url(encoder.encode(JSON.stringify(payloadObj)));
  const sigBytes = await hmacSha256(secret, payload);
  return `${payload}.${toBase64Url(sigBytes)}`;
}

export async function verifySessionToken(token, secret) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;

  try {
    const expectedSig = await hmacSha256(secret, payload);
    const actualSig = fromBase64Url(sig);
    if (!timingSafeEqualBytes(actualSig, expectedSig)) return null;

    const decoded = JSON.parse(decoder.decode(fromBase64Url(payload)));
    if (!decoded.exp || Date.now() > decoded.exp) return null;
    return decoded;
  } catch {
    return null;
  }
}

export async function verifyTwitchEventSubSignature({
  messageId,
  timestamp,
  rawBody,
  signatureHeader,
  secret,
}) {
  if (!messageId || !timestamp || !signatureHeader || !secret) return false;
  if (!signatureHeader.startsWith('sha256=')) return false;

  // Reject messages older than 10 minutes to prevent replay attacks
  const msgTime = Date.parse(timestamp);
  if (Number.isNaN(msgTime) || Math.abs(Date.now() - msgTime) > 10 * 60 * 1000) {
    return false;
  }

  const expectedBytes = await hmacSha256(secret, `${messageId}${timestamp}${rawBody}`);
  const actualBytes = fromHex(signatureHeader.slice(7));
  return timingSafeEqualBytes(actualBytes, expectedBytes);
}

export function randomHex(byteLength = 16) {
  return toHex(crypto.getRandomValues(new Uint8Array(byteLength)));
}

