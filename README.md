# InsureCore — Enterprise Digital Insurance Policy, Underwriting & Claims Platform

InsureCore is a full-stack, multi-service enterprise insurance SaaS platform built with **Next.js App Router**, **Express.js**, **Python FastAPI (Decimal)**, **PostgreSQL + Prisma**, and **Redis/BullMQ**.

> **Synthetic Educational Demonstration**: All customers, policies, claims, KYC checks, and payouts use synthetic data and sandbox integrations.

## Architecture Diagram

```mermaid
flowchart LR
  User["Browser (6 Roles)"] -->|HTTPS| Web["Next.js App Router (apps/web)"]
  Web -->|REST + JWT| API["Express.js API (apps/api)"]
  API -->|HTTP + Decimal| Engine["FastAPI Actuarial & Analytics Engine (services/engine)"]
  API -->|Prisma ORM| PG[("PostgreSQL 16")]
  API -->|BullMQ| Redis[("Redis 7")]
  API -->|Optional Advisory| Gemini["Gemini AI (Fallback if no key)"]
```

## Database ER Overview

```mermaid
erDiagram
  User ||--o| Customer : profile
  Customer ||--o{ Quote : requests
  InsuranceProduct ||--o{ Quote : prices
  RuleVersion ||--o{ Quote : versions
  Quote ||--o| Policy : converts_to
  Policy ||--o{ Claim : covers
  Policy ||--o{ Payment : receives
  Claim ||--o{ Document : evidence
  Claim ||--o{ ClaimAssessment : reviewed_by
  Claim ||--o{ Appeal : disputed_by
  Claim ||--o| Settlement : unique_payout
```

## Local Setup & Run Commands

1. **Install dependencies**:
   ```bash
   npm install
   pip install -r services/engine/requirements.txt
   ```
2. **Configure environment**:
   Copy `.env.example` to `.env`.
3. **Start PostgreSQL & seed**:
   - With Docker: `docker compose up -d postgres redis`
   - Without Docker (Windows/local): `node scripts/start-local-db.mjs`
   - Push schema & seed:
     ```bash
     npm --workspace=apps/api run db:generate
     npx --workspace=apps/api prisma db push
     npm --workspace=apps/api run db:seed
     ```
4. **Run all 3 services**:
   - Python FastAPI Engine (`:8000`): `cd services/engine && python -m uvicorn app.main:app --port 8000`
   - Express API (`:4000`): `npm run dev:api`
   - Next.js Web (`:3000`): `npm run dev:web`

## Local Synthetic Demo Accounts
Default password (from `.env.example`): `InsureCore!Demo2026`
- Policyholder: `policyholder@insurecore.demo`
- Insurance Agent: `agent@insurecore.demo`
- Underwriter: `underwriter@insurecore.demo`
- Claims Officer: `claims@insurecore.demo`
- Finance Officer: `finance@insurecore.demo`
- Administrator (manual login only): `admin@insurecore.local`

## Documentation Index
- [15 Assessments Checklist](docs/ASSESSMENT_CHECKLIST.md)
- [Incident Simulation & Runbooks](docs/INCIDENT_SIMULATION.md)
- [Vercel & Cloud Deployment Guide](docs/DEPLOYMENT.md)
- [Postman Collection](docs/postman_collection.json)
- Swagger/OpenAPI: `http://localhost:4000/api/docs`
