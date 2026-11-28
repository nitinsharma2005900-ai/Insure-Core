# InsureCore — 15 Mandatory Assessments Completion Checklist

| # | Assessment | Implementation Location | Automated Tests & Verification | Known Limitations / Scope Notes |
|---|---|---|---|---|
| 01 | Insurance frontend | `apps/web/src/app/` (Landing, Login/Register, Role-Specific Dashboard) | Vitest RTL (`apps/web/tests/`), Playwright E2E (`apps/web/e2e/`) | Synthetic educational UI; uses sandbox data |
| 02 | Insurance backend REST APIs | `apps/api/src/routes/` (Auth, Products, Quotes, Policies, Claims, Documents, Settlements) | Supertest suite (`apps/api/tests/api.test.ts`) | Requires FastAPI engine running for live rating |
| 03 | Insurance database | `apps/api/prisma/schema.prisma`, `apps/api/prisma/seed.ts` | PostgreSQL constraints (`@unique claimId` on Settlement, `idempotencyKey`) | Local dev uses `embedded-postgres` if Docker/Postgres absent |
| 04 | Insurance access security | `apps/api/src/middleware/auth.ts`, resource ownership checks | RBAC 403 & cross-user PDF 403 tests in `api.test.ts` | Admin quick-login intentionally omitted from UI |
| 05 | Python premium & eligibility engine | `services/engine/app/calculator.py`, `rules.py` | `services/engine/tests/test_engine.py` (`pytest`) | Uses `Decimal` with `ROUND_HALF_UP`; rule versions `v1.0.0`, `v1.1.0` |
| 06 | FastAPI claims analytics | `services/engine/app/analytics.py` | `test_analytics_advisory_only` in `test_engine.py` | Strictly advisory-only (`advisory_only: true`) |
| 07 | Claims workflow engine | `apps/api/src/routes/claims.ts`, `settlements.ts` | Optimistic `version` lock + state machine transition guards | Appeals & multi-step officer review enforced |
| 08 | Insurance integrations | `apps/api/src/routes/integrations.ts`, `apps/api/src/lib/gemini.ts` | HMAC-SHA256 webhook signature & idempotency tests | Payment/KYC/Email are sandboxed; Gemini is optional with fallback |
| 09 | Docker insurance stack | `docker-compose.yml`, `apps/*/Dockerfile`, `services/engine/Dockerfile` | Health checks configured for all 5 services | Docker CLI not installed on current Windows host |
| 10 | Git change governance | `CODEOWNERS`, `.github/PULL_REQUEST_TEMPLATE.md` | PR checklist enforces rule versioning & migration review | GitHub branch protection configured on remote repo |
| 11 | Insurance CI/CD | `.github/workflows/ci.yml` | Runs `pytest`, `prisma db push`, `vitest`, `next build`, `npm audit` | Triggered on GitHub push/PR |
| 12 | Claims & policy testing | `apps/api/tests/api.test.ts`, `services/engine/tests/test_engine.py` | Policy expiry, exclusions, duplicate claim/payout, concurrent lock | Verified locally against PostgreSQL |
| 13 | Insurance API documentation | `apps/api/src/swagger.ts` (`/api/docs`), `docs/postman_collection.json` | Live Swagger UI & OpenAPI JSON endpoint | Covers all v1 contracts |
| 14 | Insurance deployment | `apps/*/vercel.json`, `services/engine/vercel.json`, `docs/DEPLOYMENT.md` | Serverless-safe PDFKit buffers & Prisma pooling | Ready for Vercel + Neon + Upstash Redis |
| 15 | Insurance incident simulation | `docs/INCIDENT_SIMULATION.md` | 5 incident runbooks + regression tests in `api.test.ts` | Covers duplicate payout, bad HMAC, expired policy, unauthorized PDF |
