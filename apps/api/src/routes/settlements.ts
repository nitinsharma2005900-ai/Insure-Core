import { Router } from 'express';
import { z } from 'zod';
import { ClaimStatus, Role, SettlementStatus } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { authenticate, AuthenticatedRequest, requireRole } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/error';
import { recordAuditLog } from '../lib/audit';
import { generateInsureCorePdf } from '../lib/pdf';
import { enqueueJob } from '../lib/queue';

const router = Router();

router.get(
  '/',
  authenticate,
  requireRole(Role.FINANCE_OFFICER, Role.ADMIN, Role.POLICYHOLDER),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const where: any = {};
    if (req.user!.role === Role.POLICYHOLDER) {
      const cust = await prisma.customer.findUnique({ where: { userId: req.user!.userId } });
      if (!cust) return res.json({ settlements: [], readyClaims: [] });
      where.claim = { customerId: cust.id };
    }

    const [settlements, readyClaims, payments] = await Promise.all([
      prisma.settlement.findMany({
        where,
        include: {
          claim: { include: { policy: { include: { product: true } }, customer: { include: { user: { select: { fullName: true, email: true } } } } } },
          processedBy: { select: { fullName: true, email: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      req.user!.role === Role.POLICYHOLDER
        ? Promise.resolve([])
        : prisma.claim.findMany({
            where: { status: ClaimStatus.APPROVED, settlement: null },
            include: {
              policy: { include: { product: true } },
              customer: { include: { user: { select: { fullName: true, email: true } } } },
            },
            orderBy: { updatedAt: 'asc' },
          }),
      prisma.payment.findMany({
        where: req.user!.role === Role.POLICYHOLDER ? { policy: { customer: { userId: req.user!.userId } } } : {},
        include: { policy: { include: { product: true, customer: { include: { user: { select: { fullName: true } } } } } } },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    ]);

    res.json({ settlements, readyClaims, payments });
  })
);

router.post(
  '/',
  authenticate,
  requireRole(Role.FINANCE_OFFICER, Role.ADMIN),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const body = z
      .object({
        claimId: z.string().min(1),
        idempotencyKey: z.string().min(6),
      })
      .parse(req.body);

    const existingByIdem = await prisma.settlement.findUnique({ where: { idempotencyKey: body.idempotencyKey } });
    if (existingByIdem) {
      if (existingByIdem.claimId !== body.claimId) throw new AppError(409, 'Idempotency key already used for a different claim', 'IDEMPOTENCY_CONFLICT');
      return res.status(200).json({ settlement: existingByIdem, idempotentReplay: true });
    }

    const existingByClaim = await prisma.settlement.findUnique({ where: { claimId: body.claimId } });
    if (existingByClaim) {
      throw new AppError(409, 'Claim has already been settled; duplicate payout blocked', 'DUPLICATE_SETTLEMENT');
    }

    const claim = await prisma.claim.findUnique({
      where: { id: body.claimId },
      include: { policy: true, customer: true },
    });
    if (!claim) throw new AppError(404, 'Claim not found', 'NOT_FOUND');
    if (claim.status !== ClaimStatus.APPROVED) {
      throw new AppError(400, `Claim must be APPROVED for settlement (currently ${claim.status})`, 'CLAIM_NOT_APPROVED');
    }

    const payoutAmount = claim.eligibleAmount;
    if (!payoutAmount || payoutAmount.lte(0)) throw new AppError(400, 'A positive assessed eligible amount is required', 'NO_ELIGIBLE_AMOUNT');
    const maxPriorPaid = claim.policy.coverageAmount.minus(payoutAmount);
    if (maxPriorPaid.lt(0)) throw new AppError(409, 'Settlement exceeds policy coverage', 'COVERAGE_LIMIT_EXCEEDED');
    const payoutRef = `SBX-SET-${Date.now()}`;

    const settlement = await prisma.$transaction(async (tx) => {
      const created = await tx.settlement.create({
        data: {
          claimId: claim.id,
          processedById: req.user!.userId,
          amount: payoutAmount,
          currency: 'USD',
          payoutRef,
          idempotencyKey: body.idempotencyKey,
          status: SettlementStatus.PAID,
          settledAt: new Date(),
        },
      });

      await tx.claim.update({
        where: { id: claim.id, version: claim.version },
        data: { status: ClaimStatus.SETTLED, version: { increment: 1 } },
      });

      const coverageUpdate = await tx.policy.updateMany({
        where: { id: claim.policyId, coverageAmount: claim.policy.coverageAmount, totalPaidOut: { lte: maxPriorPaid } },
        data: { totalPaidOut: { increment: payoutAmount } },
      });
      if (coverageUpdate.count !== 1) throw new AppError(409, 'Remaining policy coverage is insufficient; reassess claim', 'COVERAGE_LIMIT_EXCEEDED');

      return created;
    });

    await enqueueJob('settlement.disbursed', { settlementId: settlement.id, claimId: claim.id }, body.idempotencyKey);

    await prisma.notification.create({
      data: {
        userId: claim.customer.userId,
        title: `Settlement Paid for ${claim.claimNumber}`,
        message: `Disbursement of $${payoutAmount.toString()} completed (Ref: ${payoutRef}).`,
      },
    });

    await recordAuditLog({
      actorId: req.user!.userId,
      actorRole: req.user!.role,
      action: 'SETTLEMENT_PAID',
      entityType: 'SETTLEMENT',
      entityId: settlement.id,
      requestId: req.requestId,
      metadata: { claimId: claim.id, amount: payoutAmount.toString(), payoutRef },
    });

    res.status(201).json({ settlement });
  })
);

router.get(
  '/:id/pdf',
  authenticate,
  requireRole(Role.FINANCE_OFFICER, Role.ADMIN, Role.POLICYHOLDER),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id);
    const settlement = await prisma.settlement.findUnique({
      where: { id },
      include: {
        claim: { include: { policy: { include: { product: true } }, customer: { include: { user: true } } } },
        processedBy: true,
      },
    });
    if (!settlement) throw new AppError(404, 'Settlement not found', 'NOT_FOUND');
    if (req.user!.role === Role.POLICYHOLDER && settlement.claim.customer.userId !== req.user!.userId) {
      throw new AppError(403, 'Unauthorized', 'FORBIDDEN');
    }

    const pdf = await generateInsureCorePdf(
      'Official Claim Settlement Receipt',
      `Claim ${settlement.claim.claimNumber} — ${settlement.claim.policy.product.name}`,
      settlement.payoutRef,
      [
        {
          heading: 'Settlement & Disbursement Details',
          rows: [
            ['Payout Reference', settlement.payoutRef],
            ['Claim Number', settlement.claim.claimNumber],
            ['Policy Number', settlement.claim.policy.policyNumber],
            ['Beneficiary', settlement.claim.customer.user.fullName],
            ['Disbursed Amount', `$${settlement.amount.toString()} ${settlement.currency}`],
            ['Status', settlement.status],
            ['Settled At', settlement.settledAt?.toISOString() ?? 'N/A'],
            ['Finance Officer', settlement.processedBy.fullName],
          ],
        },
      ]
    );

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="InsureCore-Settlement-${settlement.payoutRef}.pdf"`);
    res.send(pdf);
  })
);

export default router;
