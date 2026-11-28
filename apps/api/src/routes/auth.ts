import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { Role } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { env } from '../config/env';
import { authenticate, AuthenticatedRequest, signAccessToken, signRefreshToken } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/error';
import { recordAuditLog } from '../lib/audit';
import { ensureBootstrapSeed } from '../lib/bootstrapSeed';

const router = Router();

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(100),
  fullName: z.string().min(2).max(100),
  phone: z.string().optional(),
  dateOfBirth: z.string().refine((d) => !isNaN(Date.parse(d)), 'Invalid dateOfBirth'),
  address: z.string().min(3),
  city: z.string().min(2),
  country: z.string().default('US'),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

router.post(
  '/register',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await ensureBootstrapSeed();
    const body = registerSchema.parse(req.body);
    const existing = await prisma.user.findUnique({ where: { email: body.email.toLowerCase() } });
    if (existing) {
      throw new AppError(409, 'An account with this email already exists', 'EMAIL_EXISTS');
    }

    const passwordHash = await bcrypt.hash(body.password, 10);
    const user = await prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          email: body.email.toLowerCase(),
          passwordHash,
          fullName: body.fullName,
          phone: body.phone ?? null,
          role: Role.POLICYHOLDER,
        },
      });
      await tx.customer.create({
        data: {
          userId: createdUser.id,
          dateOfBirth: new Date(body.dateOfBirth),
          address: body.address,
          city: body.city,
          country: body.country,
        },
      });
      return createdUser;
    });

    const authUser = { userId: user.id, email: user.email, role: user.role, fullName: user.fullName };
    const accessToken = signAccessToken(authUser);
    const refreshToken = signRefreshToken(user.id);

    await prisma.refreshToken.create({
      data: {
        tokenHash: hashToken(refreshToken),
        userId: user.id,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    await recordAuditLog({
      actorId: user.id,
      actorRole: user.role,
      action: 'USER_REGISTERED',
      entityType: 'USER',
      entityId: user.id,
      requestId: req.requestId,
    });

    res.status(201).json({
      user: { id: user.id, email: user.email, fullName: user.fullName, role: user.role },
      accessToken,
      refreshToken,
    });
  })
);

router.post(
  '/login',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await ensureBootstrapSeed();
    const body = loginSchema.parse(req.body);
    const user = await prisma.user.findUnique({ where: { email: body.email.toLowerCase() } });
    if (!user || !user.isActive) {
      throw new AppError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
    }
    const valid = await bcrypt.compare(body.password, user.passwordHash);
    if (!valid) {
      throw new AppError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
    }

    const authUser = { userId: user.id, email: user.email, role: user.role, fullName: user.fullName };
    const accessToken = signAccessToken(authUser);
    const refreshToken = signRefreshToken(user.id);

    await prisma.refreshToken.create({
      data: {
        tokenHash: hashToken(refreshToken),
        userId: user.id,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    await recordAuditLog({
      actorId: user.id,
      actorRole: user.role,
      action: 'USER_LOGIN',
      entityType: 'USER',
      entityId: user.id,
      requestId: req.requestId,
    });

    res.json({
      user: { id: user.id, email: user.email, fullName: user.fullName, role: user.role },
      accessToken,
      refreshToken,
    });
  })
);

router.post(
  '/refresh',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const { refreshToken } = z.object({ refreshToken: z.string().min(1) }).parse(req.body);
    let payload: { userId: string };
    try {
      payload = jwt.verify(refreshToken, env.JWT_REFRESH_SECRET) as { userId: string };
    } catch {
      throw new AppError(401, 'Invalid refresh token', 'INVALID_REFRESH');
    }

    const existing = await prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(refreshToken) },
      include: { user: true },
    });
    if (!existing || existing.revokedAt || existing.expiresAt < new Date() || !existing.user.isActive) {
      throw new AppError(401, 'Refresh token expired or revoked', 'REVOKED_REFRESH');
    }

    const newRefresh = signRefreshToken(existing.userId);
    await prisma.$transaction(async (tx) => {
      const consumed = await tx.refreshToken.updateMany({
        where: { id: existing.id, revokedAt: null, expiresAt: { gt: new Date() } },
        data: { revokedAt: new Date() },
      });
      if (consumed.count !== 1) throw new AppError(401, 'Refresh token expired or revoked', 'REVOKED_REFRESH');
      await tx.refreshToken.create({
        data: {
          tokenHash: hashToken(newRefresh),
          userId: existing.userId,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        },
      });
    });

    const accessToken = signAccessToken({
      userId: existing.user.id,
      email: existing.user.email,
      role: existing.user.role,
      fullName: existing.user.fullName,
    });

    res.json({ accessToken, refreshToken: newRefresh });
  })
);

router.post(
  '/logout',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const { refreshToken } = req.body || {};
    if (refreshToken && typeof refreshToken === 'string') {
      await prisma.refreshToken.updateMany({
        where: { tokenHash: hashToken(refreshToken), userId: req.user!.userId },
        data: { revokedAt: new Date() },
      });
    }
    res.json({ message: 'Logged out successfully' });
  })
);

router.get(
  '/me',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.userId },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        phone: true,
        createdAt: true,
        customerProfile: true,
      },
    });
    res.json({ user });
  })
);

router.patch(
  '/me',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const body = z
      .object({
        fullName: z.string().min(2).max(100).optional(),
        phone: z.string().max(30).optional(),
        address: z.string().min(3).optional(),
        city: z.string().min(2).optional(),
      })
      .parse(req.body);

    const updated = await prisma.user.update({
      where: { id: req.user!.userId },
      data: {
        ...(body.fullName ? { fullName: body.fullName } : {}),
        ...(body.phone !== undefined ? { phone: body.phone } : {}),
      },
      select: { id: true, email: true, fullName: true, role: true, phone: true },
    });

    if (body.address || body.city) {
      await prisma.customer.updateMany({
        where: { userId: req.user!.userId },
        data: {
          ...(body.address ? { address: body.address } : {}),
          ...(body.city ? { city: body.city } : {}),
        },
      });
    }

    res.json({ user: updated });
  })
);

export default router;
