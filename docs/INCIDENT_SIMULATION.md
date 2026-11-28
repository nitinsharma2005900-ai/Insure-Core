# Assessment 15 — Insurance Incident Simulation & Root-Cause Runbooks

## Incident 1: Duplicate Claim Settlement Attempt (Double Payout)
- **Simulation**: Finance Officer or retry job submits two `POST /api/v1/settlements` requests for the same `APPROVED` claim.
- **Root-Cause Prevention**:
  1. `Settlement.claimId` has a PostgreSQL `@unique` constraint.
  2. `Settlement.idempotencyKey` has a PostgreSQL `@unique` constraint.
  3. Claim status transitions atomically from `APPROVED` -> `SETTLED` inside `prisma.$transaction`.
- **Verification**: `api.test.ts` asserts HTTP `409 Conflict` on duplicate settlement.

## Incident 2: Concurrent Claim Approval Race Condition
- **Simulation**: Two Claims Officers click Approve simultaneously on the same `ASSESSED` claim.
- **Root-Cause Prevention**: Optimistic concurrency control using `where: { id, version: targetVersion, status: claim.status }` in `prisma.claim.updateMany`. Only the first writer increments `version`; the second receives `count === 0` and HTTP `409 Conflict`.

## Incident 3: Payment Webhook Signature Spoofing
- **Simulation**: Untrusted caller posts `payment.succeeded` to `/api/v1/integrations/webhooks/payment` with an invalid `X-InsureCore-Signature`.
- **Root-Cause Prevention**: Constant-time `crypto.timingSafeEqual` HMAC-SHA256 verification logs `REJECTED_SIGNATURE` in `IntegrationEvent` and returns HTTP `401`.

## Incident 4: Claim Filed Outside Policy Coverage Window or Excluded Peril
- **Simulation**: Policyholder submits a claim with `incidentDate > policy.expiryDate` or `claimedPeril = "driving_under_influence"`.
- **Root-Cause Prevention**: Server validates dates against `Policy` and calls FastAPI `/api/v1/engine/claim-calculation` before persisting the claim, returning HTTP `400`.

## Incident 5: Unauthorized Document / PDF Access
- **Simulation**: Policyholder B requests Policyholder A's policy certificate PDF (`/api/v1/policies/:id/pdf`).
- **Root-Cause Prevention**: Resource-level authorization verifies `policy.customer.userId === req.user.userId` for `POLICYHOLDER` role and returns HTTP `403`.
