import { Router } from 'express';
import { z } from 'zod';
import { ClaimStatus, PolicyStatus, Role } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { authenticate, AuthenticatedRequest, requireRole } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/error';
import { calculateClaimViaEngine } from '../lib/engineClient';
import { generateClaimAdvisorySummary } from '../lib/gemini';
import { recordAuditLog } from '../lib/audit';
import { generateInsureCorePdf } from '../lib/pdf';

const router = Router();

const ALLOWED_TRANSITIONS: Record<ClaimStatus, ClaimStatus[]> = {
  SUBMITTED: [ClaimStatus.COMPLETENESS_CHECK, ClaimStatus.UNDER_REVIEW, ClaimStatus.INFO_REQUESTED, ClaimStatus.REJECTED],
  COMPLETENESS_CHECK: [ClaimStatus.UNDER_REVIEW, ClaimStatus.INFO_REQUESTED, ClaimStatus.REJECTED],
  UNDER_REVIEW: [ClaimStatus.INFO_REQUESTED, ClaimStatus.ASSESSED, ClaimStatus.REJECTED],
  INFO_REQUESTED: [ClaimStatus.UNDER_REVIEW, ClaimStatus.ASSESSED, ClaimStatus.REJECTED],
  ASSESSED: [ClaimStatus.APPROVED, ClaimStatus.REJECTED, ClaimStatus.INFO_REQUESTED],
  APPROVED: [ClaimStatus.SETTLED],
  REJECTED: [ClaimStatus.APPEALED, ClaimStatus.CLOSED],
  APPEALED: [ClaimStatus.UNDER_REVIEW, ClaimStatus.APPROVED, ClaimStatus.REJECTED],
  SETTLED: [ClaimStatus.CLOSED],
  CLOSED: [],
};

function assertTransition(from: ClaimStatus, to: ClaimStatus) {
  if (!ALLOWED_TRANSITIONS[from]?.includes(to)) {
    throw new AppError(400, `Invalid claim state transition from ${from} to ${to}`, 'INVALID_STATE_TRANSITION');
  }
}

router.get(
  '/',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const status = req.query.status as ClaimStatus | undefined;
    const where: any = {};
    if (status) where.status = status;

    if (user.role === Role.POLICYHOLDER) {
      const cust = await prisma.customer.findUnique({ where: { userId: user.userId } });
      if (!cust) return res.json({ claims: [] });
      where.customerId = cust.id;
    } else if (user.role === Role.AGENT) {
      where.customer = { assignedAgentId: user.userId };
    }

    const claims = await prisma.claim.findMany({
      where,
      include: {
        policy: { include: { product: true } },
        customer: { include: { user: { select: { fullName: true, email: true } } } },
        documents: { select: { id: true, fileName: true, mimeType: true, sizeBytes: true, category: true, createdAt: true } },
        assessments: { orderBy: { createdAt: 'desc' } },
        appeals: { orderBy: { createdAt: 'desc' } },
        settlement: true,
      },
      orderBy: { submittedAt: 'desc' },
      take: 100,
    });
    res.json({ claims });
  })
);

router.post(
  '/',
  authenticate,
  requireRole(Role.POLICYHOLDER, Role.AGENT, Role.ADMIN),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const body = z
      .object({
        policyId: z.string().min(1),
        incidentDate: z.string().refine((d) => !isNaN(Date.parse(d)), 'Invalid incidentDate'),
        claimedPeril: z.string().min(2).max(100),
        description: z.string().min(10).max(2000),
        claimedAmount: z.coerce.number().positive(),
        idempotencyKey: z.string().min(6),
      })
      .parse(req.body);

    const existing = await prisma.claim.findUnique({ where: { idempotencyKey: body.idempotencyKey } });
    if (existing) {
      const customer = await prisma.customer.findUnique({ where: { id: existing.customerId } });
      if (!customer || (req.user!.role === Role.POLICYHOLDER && customer.userId !== req.user!.userId) ||
          (req.user!.role === Role.AGENT && customer.assignedAgentId !== req.user!.userId)) throw new AppError(403, 'Forbidden', 'FORBIDDEN');
      if (existing.policyId !== body.policyId) throw new AppError(409, 'Idempotency key already used for a different policy', 'IDEMPOTENCY_CONFLICT');
      return res.status(200).json({ claim: existing, idempotentReplay: true });
    }

    const policy = await prisma.policy.findUnique({
      where: { id: body.policyId },
      include: { customer: true, product: true },
    });
    if (!policy) throw new AppError(404, 'Policy not found', 'POLICY_NOT_FOUND');
    if ((req.user!.role === Role.POLICYHOLDER && policy.customer.userId !== req.user!.userId) ||
      (req.user!.role === Role.AGENT && policy.customer.assignedAgentId !== req.user!.userId)) {
      throw new AppError(403, 'Unauthorized to submit a claim on this policy', 'FORBIDDEN');
    }

    const incidentDate = new Date(body.incidentDate);
    const incidentYmd = incidentDate.toISOString().slice(0, 10);
    if (incidentYmd > new Date().toISOString().slice(0, 10)) throw new AppError(400, 'Incident date cannot be in the future', 'FUTURE_INCIDENT');
    const effectiveYmd = policy.effectiveDate.toISOString().slice(0, 10);
    const expiryYmd = policy.expiryDate.toISOString().slice(0, 10);

    if (policy.status !== PolicyStatus.ACTIVE) {
      throw new AppError(400, `Policy is ${policy.status}; claims require an ACTIVE policy`, 'POLICY_INACTIVE');
    }
    if (incidentYmd < effectiveYmd || incidentYmd > expiryYmd) {
      throw new AppError(
        400,
        `Incident date ${incidentYmd} is outside policy coverage window [${effectiveYmd}, ${expiryYmd}]`,
        'OUTSIDE_COVERAGE_DATES'
      );
    }

    // Check exclusions via deterministic FastAPI engine
    const calc = await calculateClaimViaEngine({
      category: policy.product.category,
      coverage_limit: policy.coverageAmount.toString(),
      deductible: policy.deductible.toString(),
      claimed_amount: body.claimedAmount.toFixed(2),
      prior_paid_on_policy: policy.totalPaidOut.toString(),
      policy_effective_date: policy.effectiveDate.toISOString().slice(0, 10),
      policy_expiry_date: policy.expiryDate.toISOString().slice(0, 10),
      incident_date: incidentDate.toISOString().slice(0, 10),
      policy_status: policy.status,
      claimed_peril: body.claimedPeril,
    });

    if (!calc.eligible) {
      throw new AppError(400, calc.rejection_reasons.join('; '), 'CLAIM_INELIGIBLE');
    }

    const claimNumber = `CLM-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;
    const claim = await prisma.claim.create({
      data: {
        claimNumber,
        policyId: policy.id,
        customerId: policy.customerId,
        incidentDate,
        claimedPeril: body.claimedPeril,
        description: body.description,
        claimedAmount: body.claimedAmount.toFixed(2),
        eligibleAmount: calc.eligible_claim_amount,
        status: ClaimStatus.SUBMITTED,
        idempotencyKey: body.idempotencyKey,
      },
      include: { policy: { include: { product: true } } },
    });

    await recordAuditLog({
      actorId: req.user!.userId,
      actorRole: req.user!.role,
      action: 'CLAIM_SUBMITTED',
      entityType: 'CLAIM',
      entityId: claim.id,
      requestId: req.requestId,
      metadata: { claimNumber, claimedAmount: body.claimedAmount, eligibleAmount: calc.eligible_claim_amount },
    });

    res.status(201).json({ claim, engineCalculation: calc });
  })
);

router.post(
  '/:id/assign',
  authenticate,
  requireRole(Role.CLAIMS_OFFICER, Role.ADMIN),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id);
    const claim = await prisma.claim.findUnique({ where: { id } });
    if (!claim) throw new AppError(404, 'Claim not found', 'NOT_FOUND');

    const nextStatus =
      claim.status === ClaimStatus.SUBMITTED || claim.status === ClaimStatus.COMPLETENESS_CHECK
        ? ClaimStatus.UNDER_REVIEW
        : claim.status;

    const updated = await prisma.claim.update({
      where: { id },
      data: {
        assignedOfficerId: req.user!.userId,
        status: nextStatus,
        completenessOk: true,
        version: { increment: 1 },
      },
    });

    await recordAuditLog({
      actorId: req.user!.userId,
      actorRole: req.user!.role,
      action: 'CLAIM_ASSIGNED',
      entityType: 'CLAIM',
      entityId: id,
      requestId: req.requestId,
    });

    res.json({ claim: updated });
  })
);

router.post(
  '/:id/request-info',
  authenticate,
  requireRole(Role.CLAIMS_OFFICER, Role.ADMIN),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id);
    const { message } = z.object({ message: z.string().min(5) }).parse(req.body);
    const claim = await prisma.claim.findUnique({ where: { id }, include: { customer: true } });
    if (!claim) throw new AppError(404, 'Claim not found', 'NOT_FOUND');
    assertTransition(claim.status, ClaimStatus.INFO_REQUESTED);

    const updated = await prisma.claim.update({
      where: { id, version: claim.version },
      data: {
        status: ClaimStatus.INFO_REQUESTED,
        missingDocsNote: message,
        completenessOk: false,
        version: { increment: 1 },
      },
    });

    await prisma.notification.create({
      data: {
        userId: claim.customer.userId,
        title: `Documents Requested for ${claim.claimNumber}`,
        message,
      },
    });

    await recordAuditLog({
      actorId: req.user!.userId,
      actorRole: req.user!.role,
      action: 'CLAIM_INFO_REQUESTED',
      entityType: 'CLAIM',
      entityId: id,
      requestId: req.requestId,
      metadata: { message },
    });

    res.json({ claim: updated });
  })
);

router.post(
  '/:id/assess',
  authenticate,
  requireRole(Role.CLAIMS_OFFICER, Role.ADMIN),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id);
    const body = z
      .object({
        notes: z.string().min(5),
        includeAiAdvisory: z.boolean().default(true),
      })
      .parse(req.body);

    const claim = await prisma.claim.findUnique({
      where: { id },
      include: { policy: { include: { product: true } }, documents: true },
    });
    if (!claim) throw new AppError(404, 'Claim not found', 'NOT_FOUND');

    if (claim.status === ClaimStatus.SUBMITTED) {
      assertTransition(claim.status, ClaimStatus.UNDER_REVIEW);
    } else if (claim.status !== ClaimStatus.UNDER_REVIEW && claim.status !== ClaimStatus.INFO_REQUESTED) {
      assertTransition(claim.status, ClaimStatus.ASSESSED);
    }

    const calc = await calculateClaimViaEngine({
      category: claim.policy.product.category,
      coverage_limit: claim.policy.coverageAmount.toString(),
      deductible: claim.policy.deductible.toString(),
      claimed_amount: claim.claimedAmount.toString(),
      prior_paid_on_policy: claim.policy.totalPaidOut.toString(),
      policy_effective_date: claim.policy.effectiveDate.toISOString().slice(0, 10),
      policy_expiry_date: claim.policy.expiryDate.toISOString().slice(0, 10),
      incident_date: claim.incidentDate.toISOString().slice(0, 10),
      policy_status: claim.policy.status,
      claimed_peril: claim.claimedPeril,
    });

    const advisory = body.includeAiAdvisory
      ? await generateClaimAdvisorySummary({
          claimNumber: claim.claimNumber,
          category: claim.policy.product.category,
          claimedPeril: claim.claimedPeril,
          claimedAmount: claim.claimedAmount.toString(),
          description: claim.description,
          documentCount: claim.documents.length,
        })
      : null;

    const [assessment, updatedClaim] = await prisma.$transaction([
      prisma.claimAssessment.create({
        data: {
          claimId: claim.id,
          officerId: req.user!.userId,
          coverageVerified: calc.eligible,
          exclusionClear: calc.eligible,
          dateEligible: calc.eligible,
          calculatedEligible: calc.eligible_claim_amount,
          notes: body.notes,
          aiAdvisorySummary: advisory?.summary ?? null,
        },
      }),
      prisma.claim.update({
        where: { id: claim.id, version: claim.version },
        data: {
          status: ClaimStatus.ASSESSED,
          eligibleAmount: calc.eligible_claim_amount,
          assignedOfficerId: req.user!.userId,
          completenessOk: true,
          version: { increment: 1 },
        },
      }),
    ]);

    await recordAuditLog({
      actorId: req.user!.userId,
      actorRole: req.user!.role,
      action: 'CLAIM_ASSESSED',
      entityType: 'CLAIM',
      entityId: claim.id,
      requestId: req.requestId,
      metadata: { eligibleAmount: calc.eligible_claim_amount, usedGemini: advisory?.usedGemini ?? false },
    });

    res.json({ claim: updatedClaim, assessment, engineCalculation: calc });
  })
);

router.post(
  '/:id/decision',
  authenticate,
  requireRole(Role.CLAIMS_OFFICER, Role.ADMIN),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id);
    const body = z
      .object({
        decision: z.enum(['APPROVE', 'REJECT']),
        reason: z.string().min(5),
        expectedVersion: z.number().int().optional(),
      })
      .parse(req.body);

    const claim = await prisma.claim.findUnique({ where: { id }, include: { customer: true } });
    if (!claim) throw new AppError(404, 'Claim not found', 'NOT_FOUND');

    if (claim.status === ClaimStatus.APPROVED || claim.status === ClaimStatus.SETTLED) {
      throw new AppError(409, 'Claim has already been approved or settled; duplicate approval blocked', 'DUPLICATE_APPROVAL');
    }

    const nextStatus = body.decision === 'APPROVE' ? ClaimStatus.APPROVED : ClaimStatus.REJECTED;
    assertTransition(claim.status, nextStatus);
    if (nextStatus === ClaimStatus.APPROVED && (!claim.eligibleAmount || claim.eligibleAmount.lte(0))) {
      throw new AppError(400, 'A positive assessed eligible amount is required before approval', 'NO_ELIGIBLE_AMOUNT');
    }

    const targetVersion = body.expectedVersion ?? claim.version;

    // Atomic optimistic concurrency update: prevents concurrent double-approval
    const result = await prisma.claim.updateMany({
      where: { id, version: targetVersion, status: claim.status },
      data: {
        status: nextStatus,
        decisionReason: body.reason,
        assignedOfficerId: req.user!.userId,
        version: { increment: 1 },
      },
    });

    if (result.count === 0) {
      throw new AppError(409, 'Concurrent modification detected; claim state already changed', 'CONCURRENT_CONFLICT');
    }

    const updated = await prisma.claim.findUnique({ where: { id } });

    await prisma.notification.create({
      data: {
        userId: claim.customer.userId,
        title: `Claim ${claim.claimNumber} ${nextStatus}`,
        message: body.reason,
      },
    });

    await recordAuditLog({
      actorId: req.user!.userId,
      actorRole: req.user!.role,
      action: `CLAIM_${body.decision}D`,
      entityType: 'CLAIM',
      entityId: id,
      requestId: req.requestId,
      metadata: { reason: body.reason, eligibleAmount: updated?.eligibleAmount?.toString() },
    });

    res.json({ claim: updated });
  })
);

router.post(
  '/:id/appeals',
  authenticate,
  requireRole(Role.POLICYHOLDER, Role.AGENT, Role.ADMIN),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id);
    const { reason } = z.object({ reason: z.string().min(10) }).parse(req.body);
    const claim = await prisma.claim.findUnique({ where: { id }, include: { customer: true } });
    if (!claim) throw new AppError(404, 'Claim not found', 'NOT_FOUND');
    if ((req.user!.role === Role.POLICYHOLDER && claim.customer.userId !== req.user!.userId) ||
      (req.user!.role === Role.AGENT && claim.customer.assignedAgentId !== req.user!.userId)) {
      throw new AppError(403, 'Forbidden', 'FORBIDDEN');
    }
    assertTransition(claim.status, ClaimStatus.APPEALED);

    const [appeal, updatedClaim] = await prisma.$transaction([
      prisma.appeal.create({ data: { claimId: id, reason } }),
      prisma.claim.update({
        where: { id, version: claim.version },
        data: { status: ClaimStatus.APPEALED, version: { increment: 1 } },
      }),
    ]);

    await recordAuditLog({
      actorId: req.user!.userId,
      actorRole: req.user!.role,
      action: 'CLAIM_APPEALED',
      entityType: 'CLAIM',
      entityId: id,
      requestId: req.requestId,
      metadata: { appealId: appeal.id },
    });

    res.status(201).json({ appeal, claim: updatedClaim });
  })
);

router.post(
  '/:id/appeals/:appealId/review',
  authenticate,
  requireRole(Role.CLAIMS_OFFICER, Role.ADMIN),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id);
    const appealId = String(req.params.appealId);
    const body = z
      .object({
        decision: z.enum(['UPHOLD_REJECTION', 'OVERTURN_TO_APPROVE']),
        reviewNotes: z.string().min(5),
      })
      .parse(req.body);

    const claim = await prisma.claim.findUnique({ where: { id }, include: { customer: true } });
    if (!claim) throw new AppError(404, 'Claim not found', 'NOT_FOUND');
    const nextClaimStatus = body.decision === 'OVERTURN_TO_APPROVE' ? ClaimStatus.APPROVED : ClaimStatus.REJECTED;
    assertTransition(claim.status, nextClaimStatus);

    const [appeal, updatedClaim] = await prisma.$transaction([
      prisma.appeal.update({
        where: { id: appealId },
        data: { status: body.decision === 'OVERTURN_TO_APPROVE' ? 'APPROVED' : 'REJECTED', reviewNotes: body.reviewNotes },
      }),
      prisma.claim.update({
        where: { id, version: claim.version },
        data: { status: nextClaimStatus, decisionReason: body.reviewNotes, version: { increment: 1 } },
      }),
    ]);

    await recordAuditLog({
      actorId: req.user!.userId,
      actorRole: req.user!.role,
      action: `APPEAL_${body.decision}`,
      entityType: 'CLAIM',
      entityId: id,
      requestId: req.requestId,
      metadata: { appealId, reviewNotes: body.reviewNotes },
    });

    res.json({ appeal, claim: updatedClaim });
  })
);

router.get(
  '/:id/pdf',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id);
    const docType = (req.query.type as string) || 'receipt';
    const claim = await prisma.claim.findUnique({
      where: { id },
      include: {
        policy: { include: { product: true } },
        customer: { include: { user: true } },
        assessments: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });
    if (!claim) throw new AppError(404, 'Claim not found', 'NOT_FOUND');
    if ((req.user!.role === Role.POLICYHOLDER && claim.customer.userId !== req.user!.userId) ||
      (req.user!.role === Role.AGENT && claim.customer.assignedAgentId !== req.user!.userId)) {
      throw new AppError(403, 'Unauthorized to download this claim document', 'FORBIDDEN');
    }

    const title = docType === 'assessment' ? 'Claim Assessment Report' : 'Claim Submission Receipt';
    const pdf = await generateInsureCorePdf(
      title,
      `Policy ${claim.policy.policyNumber} — ${claim.policy.product.name}`,
      claim.claimNumber,
      [
        {
          heading: 'Claim Details',
          rows: [
            ['Claim Number', claim.claimNumber],
            ['Policyholder', claim.customer.user.fullName],
            ['Policy Number', claim.policy.policyNumber],
            ['Incident Date', claim.incidentDate.toISOString().slice(0, 10)],
            ['Claimed Peril', claim.claimedPeril],
            ['Claimed Amount', `$${claim.claimedAmount.toString()}`],
            ['Eligible Amount', claim.eligibleAmount ? `$${claim.eligibleAmount.toString()}` : 'Pending Assessment'],
            ['Status', claim.status],
          ],
        },
        {
          heading: 'Assessment & Decision',
          rows: [
            ['Officer Notes', claim.assessments[0]?.notes ?? 'Pending officer review'],
            ['Decision Reason', claim.decisionReason ?? 'Pending decision'],
            ['Advisory Summary', claim.assessments[0]?.aiAdvisorySummary ?? 'N/A'],
          ],
        },
      ]
    );

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="InsureCore-${docType}-${claim.claimNumber}.pdf"`);
    res.send(pdf);
  })
);

export default router;
