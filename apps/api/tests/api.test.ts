import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { computeWebhookSignature } from '../src/routes/integrations';

const app = createApp();
const DEMO_PASS = process.env.SEED_DEFAULT_PASSWORD || 'InsureCore!Demo2026';

let policyholderToken = '';
let claimsOfficerToken = '';
let financeOfficerToken = '';

beforeAll(async () => {
  const [pRes, cRes, fRes] = await Promise.all([
    request(app).post('/api/v1/auth/login').send({ email: 'policyholder@insurecore.demo', password: DEMO_PASS }),
    request(app).post('/api/v1/auth/login').send({ email: 'claims@insurecore.demo', password: DEMO_PASS }),
    request(app).post('/api/v1/auth/login').send({ email: 'finance@insurecore.demo', password: DEMO_PASS }),
  ]);
  expect(pRes.status).toBe(200);
  expect(cRes.status).toBe(200);
  expect(fRes.status).toBe(200);
  policyholderToken = pRes.body.accessToken;
  claimsOfficerToken = cRes.body.accessToken;
  financeOfficerToken = fRes.body.accessToken;
});

describe('InsureCore API & Assessment 02/04/07/08/12 Verification', () => {
  it('returns healthy and ready status', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  it('issues distinct refresh tokens for rapid repeated logins and allows one-time rotation', async () => {
    const credentials = { email: 'policyholder@insurecore.demo', password: DEMO_PASS };
    const first = await request(app).post('/api/v1/auth/login').send(credentials);
    const second = await request(app).post('/api/v1/auth/login').send(credentials);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(first.body.refreshToken).not.toBe(second.body.refreshToken);
    const responses = await Promise.all([
      request(app).post('/api/v1/auth/refresh').send({ refreshToken: first.body.refreshToken }),
      request(app).post('/api/v1/auth/refresh').send({ refreshToken: first.body.refreshToken }),
    ]);
    expect(responses.map((res) => res.status).sort()).toEqual([200, 401]);
    expect(responses.find((res) => res.status === 200)!.body.refreshToken).not.toBe(first.body.refreshToken);
  });

  it('enforces RBAC: policyholder cannot access admin audit logs', async () => {
    const res = await request(app)
      .get('/api/v1/admin/audit-logs')
      .set('Authorization', `Bearer ${policyholderToken}`);
    expect(res.status).toBe(403);
  });

  it('rejects webhook with invalid HMAC signature', async () => {
    const res = await request(app)
      .post('/api/v1/integrations/webhooks/payment')
      .set('X-InsureCore-Signature', 'bad-signature-0000')
      .send({ eventId: 'evt-bad-1', eventType: 'payment.succeeded' });
    expect(res.status).toBe(401);
  });

  it('accepts webhook with valid HMAC signature and handles idempotency', async () => {
    const payload = { eventId: `evt-ok-${Date.now()}`, eventType: 'payment.succeeded', amount: 1500 };
    const sig = computeWebhookSignature(JSON.stringify(payload));
    const res1 = await request(app)
      .post('/api/v1/integrations/webhooks/payment')
      .set('X-InsureCore-Signature', sig)
      .send(payload);
    expect(res1.status).toBe(200);
    expect(res1.body.received).toBe(true);

    const res2 = await request(app)
      .post('/api/v1/integrations/webhooks/payment')
      .set('X-InsureCore-Signature', sig)
      .send(payload);
    expect(res2.status).toBe(200);
    expect(res2.body.idempotentReplay).toBe(true);
  });

  it('prevents duplicate settlement on already settled claim', async () => {
    const settled = await prisma.claim.findFirst({ where: { status: 'SETTLED' } });
    expect(settled).toBeTruthy();

    const res = await request(app)
      .post('/api/v1/settlements')
      .set('Authorization', `Bearer ${financeOfficerToken}`)
      .send({ claimId: settled!.id, idempotencyKey: `dup-set-${Date.now()}` });
    expect(res.status).toBe(409);
  });

  it('prevents duplicate claim approval', async () => {
    const approved = await prisma.claim.findFirst({ where: { status: 'APPROVED' } });
    expect(approved).toBeTruthy();

    const res = await request(app)
      .post(`/api/v1/claims/${approved!.id}/decision`)
      .set('Authorization', `Bearer ${claimsOfficerToken}`)
      .send({ decision: 'APPROVE', reason: 'Attempting second approval' });
    expect(res.status).toBe(409);
  });

  it('prevents unauthorized document download by another policyholder', async () => {
    const res2 = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'policyholder2@insurecore.demo', password: DEMO_PASS });
    const otherToken = res2.body.accessToken;

    const pol1 = await prisma.policy.findFirst({ where: { policyNumber: 'POL-2026-8801' } });
    expect(pol1).toBeTruthy();

    const pdfRes = await request(app)
      .get(`/api/v1/policies/${pol1!.id}/pdf?type=certificate`)
      .set('Authorization', `Bearer ${otherToken}`);
    expect(pdfRes.status).toBe(403);
  });

  it('rejects a replay of another customer’s claim key', async () => {
    const other = await request(app).post('/api/v1/auth/login').send({ email: 'policyholder2@insurecore.demo', password: DEMO_PASS });
    const claim = await prisma.claim.findFirst({ where: { idempotencyKey: 'seed-clm-5001' }, include: { customer: { include: { user: true } } } });
    expect(claim).toBeTruthy();
    const token = claim!.customer.user.email === 'policyholder2@insurecore.demo' ? policyholderToken : other.body.accessToken;
    const res = await request(app).post('/api/v1/claims').set('Authorization', `Bearer ${token}`).send({ policyId: claim!.policyId, incidentDate: '2026-01-01', claimedPeril: 'accident', description: 'Regression test claim replay', claimedAmount: 100, idempotencyKey: claim!.idempotencyKey });
    expect(res.status).toBe(403);
  });

  it('rejects evidence upload to another customer’s policy', async () => {
    const other = await request(app).post('/api/v1/auth/login').send({ email: 'policyholder2@insurecore.demo', password: DEMO_PASS });
    const policy = await prisma.policy.findFirst({ where: { policyNumber: 'POL-2026-8801' } });
    expect(policy).toBeTruthy();
    const res = await request(app).post('/api/v1/documents/upload').set('Authorization', `Bearer ${other.body.accessToken}`).field('policyId', policy!.id).attach('file', Buffer.from('test evidence'), { filename: 'test.txt', contentType: 'text/plain' });
    expect(res.status).toBe(403);
  });

  it('generates valid non-empty PDF policy certificate for authorized policyholder', async () => {
    const pol1 = await prisma.policy.findFirst({ where: { policyNumber: 'POL-2026-8801' } });
    const pdfRes = await request(app)
      .get(`/api/v1/policies/${pol1!.id}/pdf?type=certificate`)
      .set('Authorization', `Bearer ${policyholderToken}`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(pdfRes.body.length).toBeGreaterThan(500);
  });
});
