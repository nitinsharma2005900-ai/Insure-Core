## Summary
Describe the insurance feature, rule change, or defect fix.

## Issue Traceability
- Ticket / Assessment ID: 

## Governance Checklist
- [ ] Rating/eligibility rule changes (`services/engine/app/rules.py`) include version bump & `pytest` regression tests.
- [ ] Database schema changes (`apps/api/prisma/schema.prisma`) include backward-compatible migration review.
- [ ] No secrets, `.env` files, or real PII/PHI committed.
- [ ] Server-side RBAC and idempotency verified.
