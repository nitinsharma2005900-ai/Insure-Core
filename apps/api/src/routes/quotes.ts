import { Router } from 'express';
import { z } from 'zod';
import { QuoteStatus, Role } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { authenticate, AuthenticatedRequest, requireRole } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/error';
import { calculateQuoteViaEngine } from '../lib/engineClient';
import { recordAuditLog } from '../lib/audit';
import { generateInsureCorePdf } from '../lib/pdf';

const router = Router();

const createQuoteSchema = z.object({
  productId: z.string().min(1),
  customerId: z.string().optional(),
  coverageAmount: z.coerce.number().positive(),
  deductible: z.coerce.number().min(0),
  termMonths: z.coerce.number().int().min(1).max(360).default(12),
  applicantAge: z.coerce.number().int().min(1).max(120),
  riskTier: z.enum(['LOW', 'STANDARD', 'ELEVATED', 'HIGH']).default('STANDARD'),
  priorClaimsCount: z.coerce.number().int().min(0).max(50).default(0),
  submitForUnderwriting: z.boolean().default(false),
});

// Public interactive quote preview (landing page calculator) — does not persist PII
router.post(
  '/preview',
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        category: z.enum(['HEALTH', 'MOTOR', 'LIFE', 'TRAVEL', 'HOME']),
        coverageAmount: z.coerce.number().positive(),
        deductible: z.coerce.number().min(0),
        termMonths: z.coerce.number().int().min(1).max(360).default(12),
        applicantAge: z.coerce.number().int().min(1).max(120),
        riskTier: z.enum(['LOW', 'STANDARD', 'ELEVATED', 'HIGH']).default('STANDARD'),
        priorClaimsCount: z.coerce.number().int().min(0).max(50).default(0),
      })
      .parse(req.body);

    const calc = await calculateQuoteViaEngine({
      category: body.category,
      coverage_amount: body.coverageAmount.toFixed(2),
      deductible: body.deductible.toFixed(2),
      term_months: body.termMonths,
      applicant_age: body.applicantAge,
      risk_tier: body.riskTier,
      prior_claims_count: body.priorClaimsCount,
    });
    res.json({ calculation: calc });
  })
);

router.get(
  '/',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const status = req.query.status as QuoteStatus | undefined;
    const where: any = {};
    if (status) where.status = status;

    if (user.role === Role.POLICYHOLDER) {
      const customer = await prisma.customer.findUnique({ where: { userId: user.userId } });
      if (!customer) return res.json({ quotes: [] });
      where.customerId = customer.id;
    } else if (user.role === Role.AGENT) {
      where.OR = [{ agentId: user.userId }, { customer: { assignedAgentId: user.userId } }];
    }

    const quotes = await prisma.quote.findMany({
      where,
      include: {
        product: true,
        ruleVersion: true,
        customer: { include: { user: { select: { fullName: true, email: true } } } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.json({ quotes });
  })
);

router.post(
  '/',
  authenticate,
  requireRole(Role.POLICYHOLDER, Role.AGENT, Role.ADMIN),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const body = createQuoteSchema.parse(req.body);
    const product = await prisma.insuranceProduct.findUnique({ where: { id: body.productId } });
    if (!product || !product.isActive) {
      throw new AppError(404, 'Insurance product not found or inactive', 'PRODUCT_NOT_FOUND');
    }

    let customerId = body.customerId;
    if (req.user!.role === Role.POLICYHOLDER) {
      const cust = await prisma.customer.findUnique({ where: { userId: req.user!.userId } });
      if (!cust) throw new AppError(400, 'Customer profile not found', 'NO_CUSTOMER');
      customerId = cust.id;
    } else if (!customerId) {
      throw new AppError(400, 'customerId is required for agent quote creation', 'MISSING_CUSTOMER');
    }

    if (req.user!.role === Role.AGENT) {
      const assigned = await prisma.customer.findFirst({ where: { id: customerId, assignedAgentId: req.user!.userId } });
      if (!assigned) throw new AppError(403, 'Customer is not assigned to this agent', 'FORBIDDEN');
    }

    const activeRule =
      (await prisma.ruleVersion.findFirst({ where: { isActive: true }, orderBy: { effectiveFrom: 'desc' } })) ??
      (await prisma.ruleVersion.findFirst());
    if (!activeRule) throw new AppError(500, 'No active rating rule version configured', 'NO_RULES');

    const calc = await calculateQuoteViaEngine({
      category: product.category,
      coverage_amount: body.coverageAmount.toFixed(2),
      deductible: body.deductible.toFixed(2),
      term_months: body.termMonths,
      applicant_age: body.applicantAge,
      risk_tier: body.riskTier,
      prior_claims_count: body.priorClaimsCount,
      rule_version: activeRule.version,
    });

    if (!calc.eligible) {
      throw new AppError(400, calc.eligibility_reasons.join('; '), 'INELIGIBLE_QUOTE');
    }

    const quoteNumber = `QT-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;
    const quote = await prisma.quote.create({
      data: {
        quoteNumber,
        customerId,
        productId: product.id,
        ruleVersionId: activeRule.id,
        agentId: req.user!.role === Role.AGENT ? req.user!.userId : null,
        coverageAmount: body.coverageAmount.toFixed(2),
        deductible: body.deductible.toFixed(2),
        termMonths: body.termMonths,
        applicantAge: body.applicantAge,
        riskTier: body.riskTier,
        priorClaimsCount: body.priorClaimsCount,
        basePremium: calc.base_premium,
        riskAdjustment: calc.risk_adjustment,
        deductibleDiscount: calc.deductible_discount,
        taxAmount: calc.tax_amount,
        totalPremium: calc.total_premium,
        riskScore: calc.risk_score,
        riskIndicators: calc.risk_indicators,
        status: body.submitForUnderwriting ? QuoteStatus.PENDING_UNDERWRITING : QuoteStatus.DRAFT,
        validUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      },
      include: { product: true, ruleVersion: true },
    });

    await recordAuditLog({
      actorId: req.user!.userId,
      actorRole: req.user!.role,
      action: 'QUOTE_CREATED',
      entityType: 'QUOTE',
      entityId: quote.id,
      requestId: req.requestId,
      metadata: { quoteNumber, totalPremium: calc.total_premium, ruleVersion: activeRule.version },
    });

    res.status(201).json({ quote, calculation: calc });
  })
);

router.post(
  '/:id/submit',
  authenticate,
  requireRole(Role.POLICYHOLDER, Role.AGENT, Role.ADMIN),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id);
    const quote = await prisma.quote.findUnique({ where: { id }, include: { customer: true } });
    if (!quote) throw new AppError(404, 'Quote not found', 'NOT_FOUND');

    if ((req.user!.role === Role.POLICYHOLDER && quote.customer.userId !== req.user!.userId) ||
      (req.user!.role === Role.AGENT && quote.agentId !== req.user!.userId && quote.customer.assignedAgentId !== req.user!.userId)) {
      throw new AppError(403, 'Forbidden', 'FORBIDDEN');
    }
    if (quote.status !== QuoteStatus.DRAFT && quote.status !== QuoteStatus.INFO_REQUESTED) {
      throw new AppError(400, `Cannot submit quote in status ${quote.status}`, 'INVALID_TRANSITION');
    }

    const updated = await prisma.quote.update({
      where: { id },
      data: { status: QuoteStatus.PENDING_UNDERWRITING },
    });

    await recordAuditLog({
      actorId: req.user!.userId,
      actorRole: req.user!.role,
      action: 'QUOTE_SUBMITTED_FOR_UNDERWRITING',
      entityType: 'QUOTE',
      entityId: id,
      requestId: req.requestId,
    });

    res.json({ quote: updated });
  })
);

router.post(
  '/:id/underwrite',
  authenticate,
  requireRole(Role.UNDERWRITER, Role.ADMIN),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id);
    const body = z
      .object({
        decision: z.enum(['APPROVE', 'REJECT', 'REQUEST_INFO']),
        notes: z.string().min(5),
      })
      .parse(req.body);

    const quote = await prisma.quote.findUnique({ where: { id }, include: { customer: true } });
    if (!quote) throw new AppError(404, 'Quote not found', 'NOT_FOUND');
    if (quote.status !== QuoteStatus.PENDING_UNDERWRITING) {
      throw new AppError(400, `Quote must be PENDING_UNDERWRITING (currently ${quote.status})`, 'INVALID_TRANSITION');
    }

    const nextStatus =
      body.decision === 'APPROVE'
        ? QuoteStatus.APPROVED
        : body.decision === 'REJECT'
          ? QuoteStatus.REJECTED
          : QuoteStatus.INFO_REQUESTED;

    const updated = await prisma.quote.update({
      where: { id, status: QuoteStatus.PENDING_UNDERWRITING },
      data: {
        status: nextStatus,
        underwriterId: req.user!.userId,
        underwritingNotes: body.notes,
        infoRequestMessage: body.decision === 'REQUEST_INFO' ? body.notes : quote.infoRequestMessage,
      },
    });

    await prisma.notification.create({
      data: {
        userId: quote.customer.userId,
        title: `Quote ${quote.quoteNumber} ${body.decision}`,
        message: `Underwriter update: ${body.notes}`,
      },
    });

    await recordAuditLog({
      actorId: req.user!.userId,
      actorRole: req.user!.role,
      action: `UNDERWRITING_${body.decision}`,
      entityType: 'QUOTE',
      entityId: id,
      requestId: req.requestId,
      metadata: { notes: body.notes },
    });

    res.json({ quote: updated });
  })
);

router.get(
  '/:id/pdf',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id);
    const quote = await prisma.quote.findUnique({
      where: { id },
      include: {
        product: true,
        ruleVersion: true,
        customer: { include: { user: true } },
      },
    });
    if (!quote) throw new AppError(404, 'Quote not found', 'NOT_FOUND');
    if ((req.user!.role === Role.POLICYHOLDER && quote.customer.userId !== req.user!.userId) ||
      (req.user!.role === Role.AGENT && quote.agentId !== req.user!.userId && quote.customer.assignedAgentId !== req.user!.userId)) {
      throw new AppError(403, 'Unauthorized to download this quotation', 'FORBIDDEN');
    }

    const pdf = await generateInsureCorePdf(
      'Insurance Quotation Summary',
      `${quote.product.name} (${quote.product.category})`,
      quote.quoteNumber,
      [
        {
          heading: 'Applicant & Coverage Details',
          rows: [
            ['Applicant Name', quote.customer.user.fullName],
            ['Applicant Email', quote.customer.user.email],
            ['Product', `${quote.product.name} (${quote.product.code})`],
            ['Rule Version', quote.ruleVersion.version],
            ['Coverage Limit', `$${quote.coverageAmount.toString()}`],
            ['Deductible', `$${quote.deductible.toString()}`],
            ['Term', `${quote.termMonths} months`],
            ['Status', quote.status],
          ],
        },
        {
          heading: 'Premium Breakdown',
          rows: [
            ['Base Premium', `$${quote.basePremium.toString()}`],
            ['Risk Adjustment', `$${quote.riskAdjustment.toString()}`],
            ['Deductible Discount', `-$${quote.deductibleDiscount.toString()}`],
            ['Tax Amount', `$${quote.taxAmount.toString()}`],
            ['Total Annualized Premium', `$${quote.totalPremium.toString()}`],
            ['Valid Until', quote.validUntil.toISOString().slice(0, 10)],
          ],
        },
      ]
    );

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="InsureCore-Quote-${quote.quoteNumber}.pdf"`);
    res.send(pdf);
  })
);

export default router;
