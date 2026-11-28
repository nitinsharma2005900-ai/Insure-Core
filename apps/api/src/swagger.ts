import swaggerUi from 'swagger-ui-express';
import { Express } from 'express';

export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'InsureCore Enterprise Insurance API',
    version: '1.0.0',
    description:
      'REST API for InsureCore Digital Policy, Underwriting, Claims Workflow, Settlements, Documents & Integrations.',
  },
  servers: [{ url: '/api/v1', description: 'InsureCore API v1' }],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    '/auth/register': { post: { summary: 'Register policyholder account', tags: ['Auth'] } },
    '/auth/login': { post: { summary: 'Authenticate & issue JWT + refresh token', tags: ['Auth'] } },
    '/auth/refresh': { post: { summary: 'Rotate refresh token', tags: ['Auth'] } },
    '/products': { get: { summary: 'List active insurance products', tags: ['Products'] } },
    '/quotes/preview': { post: { summary: 'Public deterministic quote preview via FastAPI', tags: ['Quotes'] } },
    '/quotes': {
      get: { summary: 'List role-scoped quotes', tags: ['Quotes'] },
      post: { summary: 'Create quote', tags: ['Quotes'] },
    },
    '/quotes/{id}/underwrite': { post: { summary: 'Underwriter approve/reject/request info', tags: ['Quotes'] } },
    '/quotes/{id}/pdf': { get: { summary: 'Download Quotation PDF', tags: ['Quotes'] } },
    '/policies/issue': { post: { summary: 'Purchase approved quote & issue policy', tags: ['Policies'] } },
    '/policies/{id}/endorsements': { post: { summary: 'Request policy endorsement', tags: ['Policies'] } },
    '/policies/{id}/renew': { post: { summary: 'Renew policy', tags: ['Policies'] } },
    '/policies/{id}/pdf': { get: { summary: 'Download Policy Certificate / Coverage / Receipt PDF', tags: ['Policies'] } },
    '/claims': {
      get: { summary: 'List role-scoped claims', tags: ['Claims'] },
      post: { summary: 'Submit new claim (idempotent)', tags: ['Claims'] },
    },
    '/claims/{id}/assess': { post: { summary: 'Assess claim via FastAPI + optional Gemini advisory', tags: ['Claims'] } },
    '/claims/{id}/decision': { post: { summary: 'Approve or reject claim (optimistic lock)', tags: ['Claims'] } },
    '/claims/{id}/appeals': { post: { summary: 'Submit appeal on rejected claim', tags: ['Claims'] } },
    '/claims/{id}/pdf': { get: { summary: 'Download Claim Receipt or Assessment Report PDF', tags: ['Claims'] } },
    '/documents/upload': { post: { summary: 'Upload claim/policy evidence', tags: ['Documents'] } },
    '/documents/{id}/download': { get: { summary: 'Authorized document download', tags: ['Documents'] } },
    '/settlements': {
      get: { summary: 'List settlements & approved claims', tags: ['Settlements'] },
      post: { summary: 'Process idempotent claim payout', tags: ['Settlements'] },
    },
    '/settlements/{id}/pdf': { get: { summary: 'Download Settlement Receipt PDF', tags: ['Settlements'] } },
    '/integrations/webhooks/payment': { post: { summary: 'HMAC-SHA256 verified payment webhook', tags: ['Integrations'] } },
    '/integrations/kyc/verify': { post: { summary: 'Sandbox identity verification', tags: ['Integrations'] } },
    '/admin/dashboard': { get: { summary: 'Role-specific KPIs & analytics', tags: ['Admin & Analytics'] } },
    '/admin/audit-logs': { get: { summary: 'Immutable audit trail', tags: ['Admin & Analytics'] } },
  },
};

export function mountSwagger(app: Express) {
  app.get('/api/openapi.json', (_req, res) => res.json(openApiSpec));
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));
}
