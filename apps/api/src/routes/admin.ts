import { Router } from 'express';
import { z } from 'zod';
import { ClaimStatus, PolicyStatus, QuoteStatus, Role } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { authenticate, AuthenticatedRequest, requireRole } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/error';
import { recordAuditLog } from '../lib/audit';
import { getJobHistory } from '../lib/queue';
import { generateInsureCorePdf } from '../lib/pdf';

const router = Router();

// Role-aware dashboard KPIs and chart data from real PostgreSQL records
router.get(
  '/dashboard',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const isCustomer = user.role === Role.POLICYHOLDER;
    const customer = isCustomer ? await prisma.customer.findUnique({ where: { userId: user.userId } }) : null;
    const customerFilter = isCustomer && customer ? { customerId: customer.id } : {};

    const [
      totalPolicies,
      activePolicies,
      totalQuotes,
      pendingQuotes,
      totalClaims,
      approvedClaims,
      settledClaims,
      rejectedClaims,
      premiumAgg,
      settlementAgg,
      policiesByCat,
      recentAudit,
      notifications,
      expiringPolicies,
    ] = await Promise.all([
      prisma.policy.count({ where: customerFilter }),
      prisma.policy.count({ where: { ...customerFilter, status: PolicyStatus.ACTIVE } }),
      prisma.quote.count({ where: customerFilter }),
      prisma.quote.count({ where: { ...customerFilter, status: QuoteStatus.PENDING_UNDERWRITING } }),
      prisma.claim.count({ where: customerFilter }),
      prisma.claim.count({ where: { ...customerFilter, status: ClaimStatus.APPROVED } }),
      prisma.claim.count({ where: { ...customerFilter, status: ClaimStatus.SETTLED } }),
      prisma.claim.count({ where: { ...customerFilter, status: ClaimStatus.REJECTED } }),
      prisma.payment.aggregate({
        where: isCustomer && customer ? { policy: { customerId: customer.id }, status: 'SUCCEEDED' } : { status: 'SUCCEEDED' },
        _sum: { amount: true },
      }),
      prisma.settlement.aggregate({
        where: isCustomer && customer ? { claim: { customerId: customer.id }, status: 'PAID' } : { status: 'PAID' },
        _sum: { amount: true },
      }),
      prisma.policy.findMany({
        where: customerFilter,
        include: { product: { select: { category: true } } },
      }),
      prisma.auditLog.findMany({
        where: isCustomer ? { actorId: user.userId } : {},
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
      prisma.notification.findMany({
        where: { userId: user.userId },
        orderBy: { createdAt: 'desc' },
        take: 15,
      }),
      prisma.policy.findMany({
        where: {
          ...customerFilter,
          status: PolicyStatus.ACTIVE,
          expiryDate: { lte: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000) },
        },
        include: { product: { select: { name: true, category: true } } },
        take: 5,
      }),
    ]);

    const categoryMap: Record<string, { category: string; count: number; premium: number }> = {};
    for (const p of policiesByCat) {
      const cat = p.product.category;
      if (!categoryMap[cat]) categoryMap[cat] = { category: cat, count: 0, premium: 0 };
      categoryMap[cat].count += 1;
      categoryMap[cat].premium += Number(p.totalPremium);
    }

    res.json({
      kpis: {
        totalPolicies,
        activePolicies,
        totalQuotes,
        pendingQuotes,
        totalClaims,
        approvedClaims,
        settledClaims,
        rejectedClaims,
        totalPremiumCollected: Number(premiumAgg._sum.amount ?? 0),
        totalSettledPaid: Number(settlementAgg._sum.amount ?? 0),
      },
      policyDistribution: Object.values(categoryMap),
      claimOutcomes: [
        { name: 'Settled', value: settledClaims },
        { name: 'Approved', value: approvedClaims },
        { name: 'Rejected', value: rejectedClaims },
        { name: 'In Progress', value: Math.max(0, totalClaims - settledClaims - approvedClaims - rejectedClaims) },
      ],
      recentActivity: recentAudit,
      notifications,
      expiringPolicies,
    });
  })
);

router.post(
  '/notifications/:id/read',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id);
    await prisma.notification.updateMany({
      where: { id, userId: req.user!.userId },
      data: { isRead: true },
    });
    res.json({ ok: true });
  })
);

// Admin: Users, Audit Trails, System Health, Jobs, Analytics PDF
router.get(
  '/users',
  authenticate,
  requireRole(Role.ADMIN, Role.AGENT),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const where = req.user!.role === Role.AGENT ? { role: Role.POLICYHOLDER } : {};
    const users = await prisma.user.findMany({
      where,
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        isActive: true,
        phone: true,
        createdAt: true,
        customerProfile: { select: { id: true, kycStatus: true, riskTier: true, city: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ users });
  })
);

router.patch(
  '/users/:id',
  authenticate,
  requireRole(Role.ADMIN),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id);
    const body = z
      .object({
        role: z.nativeEnum(Role).optional(),
        isActive: z.boolean().optional(),
      })
      .parse(req.body);

    const existing = await prisma.user.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, 'User not found', 'NOT_FOUND');

    const updated = await prisma.user.update({
      where: { id },
      data: body,
      select: { id: true, email: true, fullName: true, role: true, isActive: true },
    });

    await recordAuditLog({
      actorId: req.user!.userId,
      actorRole: req.user!.role,
      action: 'ADMIN_USER_UPDATED',
      entityType: 'USER',
      entityId: id,
      requestId: req.requestId,
      metadata: body,
    });

    res.json({ user: updated });
  })
);

router.get(
  '/audit-logs',
  authenticate,
  requireRole(Role.ADMIN),
  asyncHandler(async (_req, res) => {
    const logs = await prisma.auditLog.findMany({
      include: { actor: { select: { email: true, fullName: true } } },
      orderBy: { createdAt: 'desc' },
      take: 150,
    });
    res.json({ logs });
  })
);

router.get(
  '/jobs',
  authenticate,
  requireRole(Role.ADMIN),
  asyncHandler(async (_req, res) => {
    res.json(getJobHistory());
  })
);

router.get(
  '/report/pdf',
  authenticate,
  requireRole(Role.ADMIN, Role.FINANCE_OFFICER),
  asyncHandler(async (_req, res) => {
    const [policies, claims, settlements, payments] = await Promise.all([
      prisma.policy.count(),
      prisma.claim.count(),
      prisma.settlement.aggregate({ _sum: { amount: true }, _count: true }),
      prisma.payment.aggregate({ _sum: { amount: true }, _count: true }),
    ]);

    const pdf = await generateInsureCorePdf(
      'Executive Portfolio & Financial Analytics Report',
      'InsureCore Platform Operational Summary',
      `RPT-${new Date().toISOString().slice(0, 10)}`,
      [
        {
          heading: 'Portfolio & Claims Overview',
          rows: [
            ['Total Policies Issued', String(policies)],
            ['Total Claims Filed', String(claims)],
            ['Premium Transactions', String(payments._count)],
            ['Total Premium Collected', `$${Number(payments._sum.amount ?? 0).toFixed(2)}`],
            ['Settlements Disbursed', String(settlements._count)],
            ['Total Claims Settled', `$${Number(settlements._sum.amount ?? 0).toFixed(2)}`],
          ],
        },
      ]
    );

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="InsureCore-Analytics-Report.pdf"`);
    res.send(pdf);
  })
);

export default router;
