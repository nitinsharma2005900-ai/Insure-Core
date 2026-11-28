<div align="center">

# INSURECORE
**Digital Insurance · Underwriting · Claims Management**

A full-stack insurance operations platform built around deterministic financial calculations, human approval workflows and secure, role-based access.

[![Live Application](https://img.shields.io/badge/LIVE_APPLICATION-075E47?style=for-the-badge&logo=vercel&logoColor=white)](https://web-ivory-alpha-56.vercel.app)
[![API Documentation](https://img.shields.io/badge/API_DOCUMENTATION-24292F?style=for-the-badge&logo=swagger&logoColor=white)](https://api-sigma-ten-35.vercel.app/api/docs)
[![CI Pipeline](https://github.com/nitinsharma2005900-ai/Insure-Core/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/nitinsharma2005900-ai/Insure-Core/actions/workflows/ci.yml)

**6 user roles** · **5 insurance categories** · **15 assessment areas** · **3 deployed services**

</div>

> **Educational demonstration:** All customer records, identity checks, premiums and payouts are synthetic or simulated. Do not submit real insurance, medical, identity or payment information.

## 01 / Explore the live platform

| Resource | Access |
| --- | --- |
| Customer and staff application | [Launch InsureCore](https://web-ivory-alpha-56.vercel.app) |
| Express REST API | [Health endpoint](https://api-sigma-ten-35.vercel.app/health) · [Database readiness](https://api-sigma-ten-35.vercel.app/ready) |
| Python calculation engine | [Health endpoint](https://engine-nu-neon.vercel.app/health) |
| API reference | [Interactive Swagger](https://api-sigma-ten-35.vercel.app/api/docs) |
| Build and test evidence | [GitHub Actions](https://github.com/nitinsharma2005900-ai/Insure-Core/actions) |

Hosting availability depends on the deployment provider. Evaluator access to privileged roles must be provisioned privately.

## 02 / Product capabilities

| Workspace | Core workflow |
| --- | --- |
| Policyholder | Compare quotations, purchase policies using sandbox payments, submit claims and appeals, download documents |
| Insurance Agent | Assist assigned customers with quotes, policies and renewals |
| Underwriter | Review applications, request information, approve or reject quotations |
| Claims Officer | Review evidence, assess eligibility, record decisions and review appeals |
| Finance Officer | Process approved sandbox settlements and review payment records |
| Administrator | User management, role controls, governance, audit records and reporting |

Insurance categories: Health, Motor, Life, Travel and Home.

## 03 / Technology stack

![Next.js](https://img.shields.io/badge/Next.js-000000?style=flat-square&logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-20232A?style=flat-square&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind_CSS-0F766E?style=flat-square&logo=tailwindcss&logoColor=white)
![Express](https://img.shields.io/badge/Express-303030?style=flat-square&logo=express&logoColor=white)
![Python](https://img.shields.io/badge/Python-3776AB?style=flat-square&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-2D3748?style=flat-square&logo=prisma&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?style=flat-square&logo=docker&logoColor=white)

- **Frontend:** Next.js App Router, React, Tailwind CSS, Framer Motion and TanStack Query.
- **Business API:** Express, Zod, Prisma, JWT sessions and PDFKit.
- **Calculation service:** Python FastAPI, Pydantic and Decimal-based insurance rules.
- **Data:** Neon PostgreSQL; Redis/BullMQ support in the local architecture.
- **Testing and delivery:** Vitest, Supertest, pytest, Playwright, Docker, GitHub Actions and Vercel.

## 04 / System architecture

```mermaid
flowchart LR
  U["Browser · six roles"] -->|HTTPS| W["Next.js · Vercel"]
  W -->|REST + JWT| A["Express API · Vercel"]
  A -->|Deterministic rating| E["FastAPI engine · Vercel"]
  A -->|Prisma| D[("Neon PostgreSQL")]
  A -.->|Local queue support| Q[("Redis / BullMQ")]
  A --> P["PDF documents"]
```

The three deployed applications share a persistent PostgreSQL database through the business API. External Gemini calls are disabled; claim advisory summaries use a deterministic fallback. No LLM key is needed for the insurance workflow.

### Business lifecycle

```mermaid
flowchart TD
  A[Request quotation] --> B[Calculate premium]
  B --> C{Underwriting review}
  C -->|Approved| D[Sandbox payment and policy issuance]
  C -->|Rejected or information requested| X[Review outcome]
  D --> E[Submit claim and evidence]
  E --> F[Claims assessment]
  F --> G{Human decision}
  G -->|Approved| H[Sandbox settlement]
  G -->|Rejected| I[Appeal]
  I --> F
  H --> J[Audit and reporting]
```

## 05 / Data and integrity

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

- Deterministic premium and eligible-claim calculation using versioned rules.
- Record-level ownership checks, role-based authorization and protected downloads.
- Unique JWT refresh identifiers and atomic one-time token rotation.
- Idempotency safeguards, optimistic claim concurrency and transactional payout coverage checks.
- Document upload validation and database-backed evidence storage.

## 06 / Repository layout

```text
Insure-Core/
├── apps/
│   ├── web/           # Next.js UI and browser tests
│   └── api/           # Express routes, Prisma schema and API tests
├── services/
│   └── engine/        # FastAPI rules, calculations and analytics
├── docs/              # Assessment checklist, API contracts and runbooks
├── scripts/           # Local development and operational scripts
├── .github/           # Continuous integration
└── docker-compose.yml
```

## 07 / Run locally

Prerequisites: Node.js 20+ (22 recommended), Python, Git and PostgreSQL. Docker Compose is optional for local infrastructure.

```bash
git clone https://github.com/nitinsharma2005900-ai/Insure-Core.git
cd Insure-Core
npm install
pip install -r services/engine/requirements.txt
```

Copy `.env.example` to `.env` and configure local-only database credentials and secrets. Never commit the populated file.

```bash
docker compose up -d postgres redis
npm --workspace=apps/api run db:generate
npx --workspace=apps/api prisma db push
npm --workspace=apps/api run db:seed
```

The schema and seed commands above are for a disposable **local** demo database, not a production database.

Start each service in a separate terminal:

| Service | Command | Local port |
| --- | --- | --- |
| Engine | `cd services/engine && python -m uvicorn app.main:app --port 8000` | 8000 |
| API | `npm run dev:api` | 4000 |
| Web | `npm run dev:web` | 3000 |

Use the local seed configuration to provision demo accounts. Set unique passwords for any publicly hosted privileged accounts; do not publish administrator credentials.

## 08 / Quality and verification

```bash
npm run typecheck
npm run build
npm run test:api
npm run test:web
cd services/engine && python -m pytest -v
```

On 28 November 2026, the authentication-fix release ([commit 9d55425](https://github.com/nitinsharma2005900-ai/Insure-Core/commit/9d554255a9d19a9963fa5e8874df3fc5b5ee5caa)) passed **11/11 API tests**, all four GitHub CI jobs and all three Vercel deployment checks. Live frontend, API readiness and engine health returned HTTP 200.

[View the verification run](https://github.com/nitinsharma2005900-ai/Insure-Core/actions/runs/46161753771). The current pipeline badge reflects the latest workflow, not a permanently fixed result.

**Known limitations:** full authenticated browser coverage is not independently verified for the deployed release. Durable cloud workers, private external object storage, production credential rotation and stricter dependency-audit enforcement remain improvement areas. The current audit job is informational, not a zero-vulnerability certification.

## 09 / Technical documentation

- [15 assessment areas and evidence mapping](docs/ASSESSMENT_CHECKLIST.md)
- [Deployment guide](docs/DEPLOYMENT.md)
- [Incident simulation and runbooks](docs/INCIDENT_SIMULATION.md)
- [Postman collection](docs/postman_collection.json)
- [Prisma database schema](apps/api/prisma/schema.prisma)
- [CI workflow](.github/workflows/ci.yml)

---

<div align="center">

**Built by [Nitin Sharma](https://github.com/nitinsharma2005900-ai)**

Full-stack development · Python backend engineering · AI agents · Cloud deployment

[Explore more projects](https://github.com/nitinsharma2005900-ai?tab=repositories)

</div>
