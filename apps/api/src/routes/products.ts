import { Router } from 'express';
import { z } from 'zod';
import { ProductCategory, Role } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { authenticate, AuthenticatedRequest, requireRole } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/error';
import { recordAuditLog } from '../lib/audit';
import { ensureBootstrapSeed } from '../lib/bootstrapSeed';

const router = Router();

router.get(
  '/',
  asyncHandler(async (req, res) => {
    await ensureBootstrapSeed();
    const category = req.query.category as ProductCategory | undefined;
    const products = await prisma.insuranceProduct.findMany({
      where: {
        isActive: true,
        ...(category ? { category } : {}),
      },
      orderBy: { category: 'asc' },
    });
    res.json({ products });
  })
);

router.get(
  '/rules',
  asyncHandler(async (_req, res) => {
    const ruleVersions = await prisma.ruleVersion.findMany({ orderBy: { effectiveFrom: 'desc' } });
    res.json({ ruleVersions });
  })
);

router.post(
  '/',
  authenticate,
  requireRole(Role.ADMIN),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      code: z.string().min(3),
      name: z.string().min(3),
      category: z.nativeEnum(ProductCategory),
      description: z.string().min(10),
      baseRate: z.string(),
      taxRate: z.string(),
      minCoverage: z.string(),
      maxCoverage: z.string(),
      minDeductible: z.string(),
      maxDeductible: z.string(),
      minAge: z.number().int().min(0),
      maxAge: z.number().int().max(120),
      exclusions: z.array(z.string()),
      coverageTerms: z.record(z.any()),
    });
    const body = schema.parse(req.body);
    const product = await prisma.insuranceProduct.create({ data: body as any });
    await recordAuditLog({
      actorId: req.user!.userId,
      actorRole: req.user!.role,
      action: 'PRODUCT_CREATED',
      entityType: 'INSURANCE_PRODUCT',
      entityId: product.id,
      requestId: req.requestId,
      metadata: { code: product.code },
    });
    res.status(201).json({ product });
  })
);

router.patch(
  '/:id',
  authenticate,
  requireRole(Role.ADMIN),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id);
    const body = z
      .object({
        name: z.string().optional(),
        description: z.string().optional(),
        baseRate: z.string().optional(),
        taxRate: z.string().optional(),
        isActive: z.boolean().optional(),
      })
      .parse(req.body);

    const existing = await prisma.insuranceProduct.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, 'Product not found', 'NOT_FOUND');

    const product = await prisma.insuranceProduct.update({ where: { id }, data: body as any });
    await recordAuditLog({
      actorId: req.user!.userId,
      actorRole: req.user!.role,
      action: 'PRODUCT_UPDATED',
      entityType: 'INSURANCE_PRODUCT',
      entityId: id,
      requestId: req.requestId,
      metadata: body,
    });
    res.json({ product });
  })
);

export default router;
