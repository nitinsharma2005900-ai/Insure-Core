import { Router } from 'express';
import { z } from 'zod';
import { PaymentStatus, PolicyStatus, QuoteStatus, Role } from '@prisma/client';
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
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const status = req.query.status as PolicyStatus | undefined;
    const where: any = {};
    if (status) where.status = status;

    if (user.role === Role.POLICYHOLDER) {
      const cust = await prisma.customer.findUnique({ where: { userId: user.userId } });
      if (!cust) return res.json({ policies: [] });
      where.customerId = cust.id;
    } else if (user.role === Role.AGENT) {
      where.customer = { assignedAgentId: user.userId };
    }

    const policies = await prisma.policy.findMany({
      where,
      include: {
        product: true,
        customer: { include: { user: { select: { fullName: true, email: true } } } },
        endorsements: true,
        renewals: true,
        payments: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.json({ policies });
  })
);

// Purchase approved quote -> Sandbox payment + Policy Issuance in atomic transaction
router.post(
  '/issue',
  authenticate,
  requireRole(Role.POLICYHOLDER, Role.AGENT, Role.ADMIN),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const body = z
      .object({
        quoteId: z.string().min(1),
        idempotencyKey: z.string().min(6),
        paymentMethodToken: z.string().default('tok_sandbox_visa'),
      })
      .parse(req.body);

    const existingPayment = await prisma.payment.findUnique({
      where: { idempotencyKey: body.idempotencyKey },
      include: { policy: { include: { customer: true } } },
    });
    if (existingPayment) {
      const customer = existingPayment.policy.customer;
      if ((req.user!.role === Role.POLICYHOLDER && customer.userId !== req.user!.userId) ||
          (req.user!.role === Role.AGENT && customer.assignedAgentId !== req.user!.userId)) {
        throw new AppError(403, 'Forbidden', 'FORBIDDEN');
      }
      if (existingPayment.policy.quoteId !== body.quoteId) throw new AppError(409, 'Idempotency key already used for a different quote', 'IDEMPOTENCY_CONFLICT');
      const { customer: _customer, ...replayPolicy } = existingPayment.policy;
      return res.status(200).json({ policy: replayPolicy, payment: { ...existingPayment, policy: replayPolicy }, idempotentReplay: true });
    }

    const quote = await prisma.quote.findUnique({
      where: { id: body.quoteId },
      include: { product: true, customer: true },
    });
    if (!quote) throw new AppError(404, 'Quote not found', 'NOT_FOUND');
    if ((req.user!.role === Role.POLICYHOLDER && quote.customer.userId !== req.user!.userId) ||
      (req.user!.role === Role.AGENT && quote.customer.assignedAgentId !== req.user!.userId)) {
      throw new AppError(403, 'Forbidden', 'FORBIDDEN');
    }
    if (quote.status !== QuoteStatus.APPROVED) {
      throw new AppError(400, `Quote must be APPROVED before purchase (currently ${quote.status})`, 'QUOTE_NOT_APPROVED');
    }

    const now = new Date();
    if (quote.validUntil < now) throw new AppError(400, 'Quote has expired; request a new quote', 'QUOTE_EXPIRED');
    const effectiveDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const expiryDate = new Date(effectiveDate);
    expiryDate.setUTCMonth(expiryDate.getUTCMonth() + quote.termMonths);
    const policyNumber = `POL-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;

    const result = await prisma.$transaction(async (tx) => {
      const updatedQuote = await tx.quote.update({
        where: { id: quote.id, status: QuoteStatus.APPROVED },
        data: { status: QuoteStatus.CONVERTED },
      });

      const policy = await tx.policy.create({
        data: {
          policyNumber,
          quoteId: updatedQuote.id,
          customerId: quote.customerId,
          productId: quote.productId,
          coverageAmount: quote.coverageAmount,
          deductible: quote.deductible,
          totalPremium: quote.totalPremium,
          effectiveDate,
          expiryDate,
          status: PolicyStatus.ACTIVE,
          exclusions: quote.product.exclusions as any,
        },
        include: { product: true },
      });

      const payment = await tx.payment.create({
        data: {
          policyId: policy.id,
          amount: quote.totalPremium,
          currency: 'USD',
          providerRef: `SBX-PAY-${Date.now()}`,
          idempotencyKey: body.idempotencyKey,
          status: PaymentStatus.SUCCEEDED,
          paidAt: new Date(),
        },
      });

      return { policy, payment };
    });

    await enqueueJob('policy.issued.notification', { policyId: result.policy.id, policyNumber }, body.idempotencyKey);

    await prisma.notification.create({
      data: {
        userId: quote.customer.userId,
        title: `Policy ${policyNumber} Issued`,
        message: `Your ${quote.product.name} policy is now ACTIVE through ${expiryDate.toISOString().slice(0, 10)}.`,
      },
    });

    await recordAuditLog({
      actorId: req.user!.userId,
      actorRole: req.user!.role,
      action: 'POLICY_ISSUED',
      entityType: 'POLICY',
      entityId: result.policy.id,
      requestId: req.requestId,
      metadata: { policyNumber, amount: quote.totalPremium.toString() },
    });

    res.status(201).json(result);
  })
);

router.post(
  '/:id/endorsements',
  authenticate,
  requireRole(Role.POLICYHOLDER, Role.AGENT, Role.ADMIN),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id);
    const body = z
      .object({
        type: z.enum(['COVERAGE_INCREASE', 'BENEFICIARY_UPDATE', 'DEDUCTIBLE_CHANGE', 'ADDRESS_UPDATE']),
        description: z.string().min(5),
        requestedDelta: z.coerce.number().default(0),
      })
      .parse(req.body);

    const policy = await prisma.policy.findUnique({ where: { id }, include: { customer: true } });
    if (!policy) throw new AppError(404, 'Policy not found', 'NOT_FOUND');
    if ((req.user!.role === Role.POLICYHOLDER && policy.customer.userId !== req.user!.userId) ||
      (req.user!.role === Role.AGENT && policy.customer.assignedAgentId !== req.user!.userId)) {
      throw new AppError(403, 'Forbidden', 'FORBIDDEN');
    }

    const endorsement = await prisma.endorsement.create({
      data: {
        policyId: id,
        type: body.type,
        description: body.description,
        requestedDelta: body.requestedDelta.toFixed(2),
      },
    });

    await recordAuditLog({
      actorId: req.user!.userId,
      actorRole: req.user!.role,
      action: 'ENDORSEMENT_REQUESTED',
      entityType: 'POLICY',
      entityId: id,
      requestId: req.requestId,
      metadata: { endorsementId: endorsement.id, type: body.type },
    });

    res.status(201).json({ endorsement });
  })
);

router.post(
  '/:id/renew',
  authenticate,
  requireRole(Role.POLICYHOLDER, Role.AGENT, Role.ADMIN),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id);
    const policy = await prisma.policy.findUnique({ where: { id }, include: { customer: true } });
    if (!policy) throw new AppError(404, 'Policy not found', 'NOT_FOUND');
    if ((req.user!.role === Role.POLICYHOLDER && policy.customer.userId !== req.user!.userId) ||
      (req.user!.role === Role.AGENT && policy.customer.assignedAgentId !== req.user!.userId)) {
      throw new AppError(403, 'Forbidden', 'FORBIDDEN');
    }

    const newExpiryDate = new Date(policy.expiryDate);
    newExpiryDate.setFullYear(newExpiryDate.getFullYear() + 1);

    const [renewal, updatedPolicy] = await prisma.$transaction([
      prisma.renewal.create({
        data: {
          policyId: id,
          newExpiryDate,
          renewalPremium: policy.totalPremium,
          status: 'COMPLETED',
        },
      }),
      prisma.policy.update({
        where: { id },
        data: { expiryDate: newExpiryDate, status: PolicyStatus.ACTIVE },
      }),
    ]);

    await recordAuditLog({
      actorId: req.user!.userId,
      actorRole: req.user!.role,
      action: 'POLICY_RENEWED',
      entityType: 'POLICY',
      entityId: id,
      requestId: req.requestId,
      metadata: { newExpiryDate: newExpiryDate.toISOString() },
    });

    res.status(201).json({ renewal, policy: updatedPolicy });
  })
);

router.get(
  '/:id/pdf',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id);
    const docType = (req.query.type as string) || 'certificate';
    const policy = await prisma.policy.findUnique({
      where: { id },
      include: {
        product: true,
        customer: { include: { user: true } },
        payments: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });
    if (!policy) throw new AppError(404, 'Policy not found', 'NOT_FOUND');
    if ((req.user!.role === Role.POLICYHOLDER && policy.customer.userId !== req.user!.userId) ||
      (req.user!.role === Role.AGENT && policy.customer.assignedAgentId !== req.user!.userId)) {
      throw new AppError(403, 'Unauthorized to access this policy document', 'FORBIDDEN');
    }

    const title =
      docType === 'receipt'
        ? 'Premium Payment Receipt'
        : docType === 'coverage'
          ? 'Policy Coverage Summary'
          : 'Official Policy Certificate';

    const pdf = await generateInsureCorePdf(
      title,
      `${policy.product.name} (${policy.product.category})`,
      policy.policyNumber,
      [
        {
          heading: 'Insured & Policy Schedule',
          rows: [
            ['Policyholder', policy.customer.user.fullName],
            ['Email', policy.customer.user.email],
            ['Policy Number', policy.policyNumber],
            ['Status', policy.status],
            ['Effective Date', policy.effectiveDate.toISOString().slice(0, 10)],
            ['Expiry Date', policy.expiryDate.toISOString().slice(0, 10)],
          ],
        },
        {
          heading: 'Financials & Exclusions',
          rows: [
            ['Coverage Limit', `$${policy.coverageAmount.toString()}`],
            ['Deductible', `$${policy.deductible.toString()}`],
            ['Annual Premium', `$${policy.totalPremium.toString()}`],
            ['Total Claims Paid', `$${policy.totalPaidOut.toString()}`],
            ['Latest Payment Ref', policy.payments[0]?.providerRef ?? 'N/A'],
            ['Exclusions', Array.isArray(policy.exclusions) ? (policy.exclusions as string[]).join(', ') : 'Standard'],
          ],
        },
      ]
    );

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="InsureCore-${docType}-${policy.policyNumber}.pdf"`);
    res.send(pdf);
  })
);

export default router;
