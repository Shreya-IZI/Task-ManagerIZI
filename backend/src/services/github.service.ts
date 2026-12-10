import crypto from 'crypto';
import { env } from '../config/env.js';

/**
 * Verifies GitHub X-Hub-Signature-256 HMAC signature using timing-safe comparison.
 */
export function verifyGitHubSignature(rawBody: Buffer, signatureHeader: string | undefined): boolean {
  if (!env.GITHUB_WEBHOOK_SECRET) {
    return false;
  }
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) {
    return false;
  }
  const expected =
    'sha256=' +
    crypto.createHmac('sha256', env.GITHUB_WEBHOOK_SECRET).update(rawBody).digest('hex');

  const sigBuf = Buffer.from(signatureHeader);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

/**
 * Extracts a task code like GCS-104 or DT-12 from branch names, commit messages, or PR titles.
 */
export function extractTaskCode(...texts: Array<string | undefined | null>): string | null {
  const pattern = /\b([A-Z]{2,10}-\d{1,6})\b/;
  for (const text of texts) {
    if (!text) continue;
    const match = text.match(pattern);
    if (match?.[1]) {
      return match[1];
    }
  }
  return null;
}
