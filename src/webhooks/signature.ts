import { createHmac, timingSafeEqual } from 'node:crypto';

export function sign(body: Buffer | string, secret: string) {
  return createHmac('sha256', secret).update(body).digest('hex');
}

/** timingSafeEqual takes the same time wherever the mismatch is, so the signature cannot be guessed byte by byte. */
export function isValidSignature(body: Buffer, signature: string | undefined, secret: string) {
  if (!signature || !/^[0-9a-f]{64}$/.test(signature)) return false;
  return timingSafeEqual(Buffer.from(sign(body, secret), 'hex'), Buffer.from(signature, 'hex'));
}
