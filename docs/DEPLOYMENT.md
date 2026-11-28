# InsureCore Vercel & Cloud Deployment Guide

InsureCore is architected as a multi-service monorepo compatible with **Vercel** (3 separate Vercel projects from one Git repository) plus managed PostgreSQL, Redis, and object storage.

## 1. Required Cloud Services (Free-Tier Compatible)
| Component | Recommended Managed Service | Purpose |
|---|---|---|
| Frontend (`apps/web`) | Vercel (Next.js) | SSR/App Router UI |
| Core API (`apps/api`) | Vercel (`@vercel/node`) or Render/Railway | Express REST API + PDFKit |
| Actuarial Engine (`services/engine`) | Vercel (`@vercel/python`) | FastAPI Decimal Engine |
| PostgreSQL | Neon / Supabase | System of record (`DATABASE_URL` + `DIRECT_URL`) |
| Redis | Upstash Redis | BullMQ / rate limiting / caching (`REDIS_URL`) |
| Object Storage | Cloudflare R2 / AWS S3 / Vercel Blob | Persistent evidence storage |

## 2. Vercel Project Roots
1. **Web Project**: Root Directory = `apps/web`, Build Command = `npm run build`, Env = `NEXT_PUBLIC_API_URL=https://api.yourdomain.com/api/v1`
2. **API Project**: Root Directory = `apps/api`, `vercel.json` routes all requests to `api/index.ts`.
3. **Engine Project**: Root Directory = `services/engine`, `vercel.json` routes all requests to `api/index.py`.

## 3. Production Security Checklist
- Set `NEXT_PUBLIC_DEMO_MODE="false"` in production if you do not want non-admin demo buttons shown.
- Provision strong 64-char random secrets for `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `WEBHOOK_SIGNING_SECRET`.
- Run `npx prisma migrate deploy` against Neon `DIRECT_URL` during release.
- Enable Neon automated backups and test restore quarterly using `scripts/backup.sh` and `scripts/restore.sh`.
