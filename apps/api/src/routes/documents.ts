import { Router } from 'express';
import multer from 'multer';
import crypto from 'crypto';
import { Role } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { authenticate, AuthenticatedRequest } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/error';
import { recordAuditLog } from '../lib/audit';

const router = Router();

const ALLOWED_MIME = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME.has(file.mimetype)) {
      cb(new AppError(400, `Unsupported file type: ${file.mimetype}`, 'INVALID_FILE_TYPE'));
    } else {
      cb(null, true);
    }
  },
});

router.post(
  '/upload',
  authenticate,
  upload.single('file'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    if (!req.file) throw new AppError(400, 'File is required', 'MISSING_FILE');
    const claimId = req.body.claimId ? String(req.body.claimId) : null;
    const policyId = req.body.policyId ? String(req.body.policyId) : null;
    const category = req.body.category ? String(req.body.category) : 'EVIDENCE';

    if (claimId) {
      const claim = await prisma.claim.findUnique({ where: { id: claimId }, include: { customer: true } });
      if (!claim) throw new AppError(404, 'Claim not found', 'NOT_FOUND');
      if (req.user!.role === Role.POLICYHOLDER && claim.customer.userId !== req.user!.userId) {
        throw new AppError(403, 'Unauthorized to upload evidence to this claim', 'FORBIDDEN');
      }
    }

    const sha256 = crypto.createHash('sha256').update(req.file.buffer).digest('hex');
    const storageKey = `evidence/${Date.now()}-${crypto.randomUUID()}-${req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`;

    const doc = await prisma.document.create({
      data: {
        uploaderId: req.user!.userId,
        claimId,
        policyId,
        fileName: req.file.originalname,
        mimeType: req.file.mimetype,
        sizeBytes: req.file.size,
        storageKey,
        sha256,
        category,
        contentBase64: req.file.buffer.toString('base64'),
      },
      select: {
        id: true,
        fileName: true,
        mimeType: true,
        sizeBytes: true,
        storageKey: true,
        sha256: true,
        category: true,
        createdAt: true,
      },
    });

    await recordAuditLog({
      actorId: req.user!.userId,
      actorRole: req.user!.role,
      action: 'DOCUMENT_UPLOADED',
      entityType: 'DOCUMENT',
      entityId: doc.id,
      requestId: req.requestId,
      metadata: { fileName: doc.fileName, claimId, policyId, sha256 },
    });

    res.status(201).json({ document: doc });
  })
);

router.get(
  '/:id/download',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id);
    const doc = await prisma.document.findUnique({
      where: { id },
      include: {
        claim: { include: { customer: true } },
        policy: { include: { customer: true } },
      },
    });
    if (!doc) throw new AppError(404, 'Document not found', 'NOT_FOUND');

    // Resource-level authorization
    if (req.user!.role === Role.POLICYHOLDER) {
      const ownerUserId = doc.claim?.customer.userId ?? doc.policy?.customer.userId ?? doc.uploaderId;
      if (ownerUserId !== req.user!.userId) {
        throw new AppError(403, 'Unauthorized to download this document', 'FORBIDDEN');
      }
    }

    const buffer = doc.contentBase64 ? Buffer.from(doc.contentBase64, 'base64') : Buffer.from('Synthetic Document Placeholder');
    res.setHeader('Content-Type', doc.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${doc.fileName}"`);
    res.send(buffer);
  })
);

export default router;
