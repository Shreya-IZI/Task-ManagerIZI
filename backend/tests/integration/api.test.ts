import crypto from 'crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountStatus, ProofReviewStatus, RoleName } from '@prisma/client';

const mockPrisma = vi.hoisted(() => {
  const client: any = {
    session: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    user: { findUnique: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), findMany: vi.fn() },
    role: { findUnique: vi.fn() },
    userRole: { create: vi.fn() },
    invitation: { create: vi.fn() },
    project: { findFirst: vi.fn(), findUnique: vi.fn(), findMany: vi.fn() },
    task: { findUnique: vi.fn(), update: vi.fn() },
    proofSubmission: { findUnique: vi.fn(), update: vi.fn(), delete: vi.fn() },
    gitActivity: { create: vi.fn() },
    activityLog: { create: vi.fn(), findMany: vi.fn() },
    $transaction: vi.fn(async (cb: any) => (typeof cb === 'function' ? cb(client) : cb)),
    $disconnect: vi.fn(),
  };
  return client;
});

vi.mock('../../src/config/prisma.js', () => ({ prisma: mockPrisma }));
vi.mock('../../src/config/env.js', () => ({
  env: {
    NODE_ENV: 'test',
    PORT: 4000,
    FRONTEND_URL: 'http://localhost:5173',
    APP_NAME: 'DevTrack',
    DATABASE_URL: 'postgresql://localhost:5432/test',
    JWT_SECRET: 'test-jwt-secret-key-at-least-32-characters',
    COOKIE_SECRET: 'test-cookie-secret-key-at-least-32-chars',
    SESSION_TTL_HOURS: 24,
    BCRYPT_ROUNDS: 8,
    RATE_LIMIT_WINDOW_MS: 900000,
    RATE_LIMIT_MAX: 1000,
    STORAGE_DRIVER: 'local',
    UPLOAD_DIR: './uploads',
    MAX_FILE_SIZE_MB: 10,
    GITHUB_WEBHOOK_SECRET: 'test-gh-secret',
  },
}));

import { createApp } from '../../src/app.js';
import { hashToken, SESSION_COOKIE_NAME, signSessionJwt } from '../../src/middleware/auth.js';

const app = createApp();

function mockAuthenticatedSession(role: RoleName, permissions: string[]) {
  const sessionId = 'sess-1';
  const userId = role === RoleName.DEVELOPER ? 'dev-1' : 'admin-1';
  const jwt = signSessionJwt({ userId, sessionId });
  mockPrisma.session.findUnique.mockResolvedValue({
    id: sessionId,
    userId,
    tokenHash: hashToken(jwt),
    revokedAt: null,
    expiresAt: new Date(Date.now() + 3600_000),
    user: {
      id: userId,
      employeeId: role === RoleName.DEVELOPER ? 'EMP-200' : 'EMP-001',
      email: `${role.toLowerCase()}@devtrack.internal`,
      fullName: `Test ${role}`,
      designation: role,
      departmentId: null,
      status: AccountStatus.ACTIVE,
      deletedAt: null,
      userRoles: [
        {
          role: {
            name: role,
            rolePermissions: permissions.map((key) => ({ permission: { key } })),
          },
        },
      ],
    },
  });
  return `${SESSION_COOKIE_NAME}=${jwt}`;
}

describe('DevTrack API Integration & Security Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('GET /api/health returns 200 OK', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  it('rejects unauthenticated access to protected routes', async () => {
    const res = await request(app).get('/api/projects');
    expect(res.status).toBe(401);
  });

  it('blocks Developer from accessing Admin audit logs and user creation', async () => {
    const cookie = mockAuthenticatedSession(RoleName.DEVELOPER, ['projects:read_assigned', 'tasks:read_assigned']);

    const auditRes = await request(app).get('/api/audit-logs').set('Cookie', cookie);
    expect(auditRes.status).toBe(403);

    const createUserRes = await request(app)
      .post('/api/users')
      .set('Cookie', cookie)
      .send({ fullName: 'Bob', email: 'bob@devtrack.internal', employeeId: 'EMP-99' });
    expect(createUserRes.status).toBe(403);
  });

  it('allows Admin to invite a Developer, but blocks Admin from inviting SUPER_ADMIN', async () => {
    const cookie = mockAuthenticatedSession(RoleName.ADMIN, ['users:create', 'users:read']);
    mockPrisma.user.findFirst.mockResolvedValue(null);
    mockPrisma.role.findUnique.mockResolvedValue({ id: 'r-dev', name: RoleName.DEVELOPER, displayName: 'Developer' });
    mockPrisma.user.create.mockResolvedValue({
      id: 'u-new',
      employeeId: 'EMP-301',
      fullName: 'Alice Dev',
      email: 'alice@devtrack.internal',
      status: AccountStatus.PENDING_INVITE,
    });
    mockPrisma.invitation.create.mockResolvedValue({ id: 'inv-1' });

    const okRes = await request(app)
      .post('/api/users')
      .set('Cookie', cookie)
      .send({
        fullName: 'Alice Dev',
        email: 'alice@devtrack.internal',
        employeeId: 'EMP-301',
        roleName: 'DEVELOPER',
      });
    expect(okRes.status).toBe(201);
    expect(okRes.body.user.email).toBe('alice@devtrack.internal');

    const escalateRes = await request(app)
      .post('/api/users')
      .set('Cookie', cookie)
      .send({
        fullName: 'Evil Super',
        email: 'evil@devtrack.internal',
        employeeId: 'EMP-999',
        roleName: 'SUPER_ADMIN',
      });
    expect(escalateRes.status).toBe(403);
  });

  it('prevents users from accessing unauthorized projects', async () => {
    const cookie = mockAuthenticatedSession(RoleName.DEVELOPER, ['projects:read_assigned']);
    mockPrisma.project.findFirst.mockResolvedValue(null);

    const res = await request(app).get('/api/projects/proj-secret').set('Cookie', cookie);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('PROJECT_ACCESS_DENIED');
  });

  it('prevents modifying or deleting approved Proof of Work submissions', async () => {
    const cookie = mockAuthenticatedSession(RoleName.DEVELOPER, ['proofs:submit']);
    mockPrisma.proofSubmission.findUnique.mockResolvedValue({
      id: 'proof-1',
      submittedById: 'dev-1',
      reviewStatus: ProofReviewStatus.APPROVED,
    });

    const patchRes = await request(app)
      .patch('/api/proofs/proof-1')
      .set('Cookie', cookie)
      .send({ workDescription: 'Silent edit' });
    expect(patchRes.status).toBe(403);
    expect(patchRes.body.error.code).toBe('PROOF_IMMUTABLE');

    const delRes = await request(app).delete('/api/proofs/proof-1').set('Cookie', cookie);
    expect(delRes.status).toBe(403);
    expect(delRes.body.error.code).toBe('PROOF_IMMUTABLE');
  });

  it('processes valid GitHub webhook push events and links task codes', async () => {
    const body = JSON.stringify({
      ref: 'refs/heads/feature/GCS-104-thermal-camera',
      repository: { full_name: 'org/gcs-core' },
      commits: [
        {
          id: 'abc123456',
          message: 'GCS-104: Integrate thermal RTSP stream',
          author: { name: 'Jane Dev', email: 'jane@devtrack.internal' },
          timestamp: '2026-12-10T10:00:00Z',
        },
      ],
    });
    const sig = 'sha256=' + crypto.createHmac('sha256', 'test-gh-secret').update(body).digest('hex');

    mockPrisma.project.findFirst.mockResolvedValue({ id: 'proj-1' });
    mockPrisma.task.findUnique.mockResolvedValue({ id: 'task-104', projectId: 'proj-1' });
    mockPrisma.gitActivity.create.mockResolvedValue({ id: 'git-1' });

    const res = await request(app)
      .post('/api/webhooks/github')
      .set('Content-Type', 'application/json')
      .set('x-github-event', 'push')
      .set('x-hub-signature-256', sig)
      .send(body);

    expect(res.status).toBe(200);
    expect(res.body.recordsCreated).toBe(1);
    expect(mockPrisma.gitActivity.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          taskCodeMatched: 'GCS-104',
          taskId: 'task-104',
          repository: 'org/gcs-core',
        }),
      })
    );
  });
});
