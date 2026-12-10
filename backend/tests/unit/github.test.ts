import crypto from 'crypto';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/config/env.js', () => ({
  env: {
    NODE_ENV: 'test',
    GITHUB_WEBHOOK_SECRET: 'test-webhook-secret-123',
  },
}));

import { extractTaskCode, verifyGitHubSignature } from '../../src/services/github.service.js';

describe('GitHub Service', () => {
  it('verifies valid HMAC-SHA256 webhook signatures', () => {
    const payload = Buffer.from(JSON.stringify({ ref: 'refs/heads/feature/GCS-104-thermal' }));
    const sig =
      'sha256=' +
      crypto.createHmac('sha256', 'test-webhook-secret-123').update(payload).digest('hex');

    expect(verifyGitHubSignature(payload, sig)).toBe(true);
  });

  it('rejects tampered or missing webhook signatures', () => {
    const payload = Buffer.from(JSON.stringify({ ref: 'refs/heads/main' }));
    expect(verifyGitHubSignature(payload, undefined)).toBe(false);
    expect(verifyGitHubSignature(payload, 'sha256=deadbeef')).toBe(false);
  });

  it('extracts task codes from branches, commits, and PR titles', () => {
    expect(extractTaskCode('feature/GCS-104-thermal-camera')).toBe('GCS-104');
    expect(extractTaskCode(null, 'GCS-205: Fix telemetry reconnect')).toBe('GCS-205');
    expect(extractTaskCode('main', 'chore: update readme')).toBeNull();
  });
});
