import * as crypto from 'crypto';
import { BadRequestException } from '@nestjs/common';

const ALGO = 'aes-256-gcm';

function getKey(): Buffer {
  const raw = process.env.ENCRYPTION_KEY ?? '0123456789abcdef0123456789abcdef';
  return Buffer.from(raw.padEnd(32, '0').slice(0, 32));
}

export function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGO, getKey(), iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`;
}

export function decryptSecret(stored: string): string {
  const [ivHex, tagHex, dataHex] = stored.split(':');
  const decipher = crypto.createDecipheriv(
    ALGO,
    getKey(),
    Buffer.from(ivHex, 'hex'),
  );
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  return Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]).toString('utf8');
}

function parseRtsp(value: string): URL {
  try {
    const url = new URL(value);
    if (url.hostname && ['rtsp:', 'rtsps:'].includes(url.protocol)) return url;
  } catch {
    // Do not include credentials or query tokens in errors.
  }
  throw new BadRequestException('Enter a valid RTSP or RTSPS address.');
}

// Some devices embed secrets in the path or query, not only in userinfo.
export function storeRtsp(value: string) {
  return `enc:${encryptSecret(parseRtsp(value).href)}`;
}

export function previewRtsp(value: string) {
  const url = parseRtsp(value);
  return `${url.protocol}//${url.host}/…`;
}

export function buildRtspSource(
  rtspUrl: string,
  username?: string | null,
  passwordEnc?: string | null,
): string {
  // Read pre-migration plaintext URLs until the admin replaces them.
  const url = parseRtsp(rtspUrl.startsWith('enc:') ? decryptSecret(rtspUrl.slice(4)) : rtspUrl);
  if (username) url.username = encodeURIComponent(username);
  if (passwordEnc) url.password = encodeURIComponent(decryptSecret(passwordEnc));
  return url.href;
}