import { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import {
  validateVoucher,
  applyVoucher,
} from '../services/redemptionService.js';
import {
  perkRepository,
  type CreatePerkInput,
} from '../repositories/perkRepository.js';
import { voucherRepository } from '../repositories/voucherRepository.js';
import {
  redeemPerk,
  RedemptionError,
} from '../services/redemptionTransactionService.js';
import { normalizeSrCode } from '../services/members.js';

const DATA_IMAGE_RE = /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const MAX_IMAGE_LENGTH = 500_000;

function isSafeImageUrl(value: string): boolean {
  if (value.length > MAX_IMAGE_LENGTH) return false;
  if (DATA_IMAGE_RE.test(value)) return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

const optionalDateField = z
  .union([z.string().trim().min(1), z.null(), z.literal('')])
  .optional()
  .transform((value, ctx): Date | undefined => {
    if (!value) return undefined;
    const parsed = new Date(value);
    if (!Number.isFinite(parsed.getTime())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Invalid date value',
      });
      return z.NEVER;
    }
    return parsed;
  });

const optionalImageField = z
  .union([z.string().trim(), z.null()])
  .optional()
  .transform((value, ctx): string | null | undefined => {
    if (value === undefined) return undefined;
    if (value === null || value === '') return null;
    if (!isSafeImageUrl(value)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Image must be an HTTP(S) URL or PNG/JPEG/WebP/GIF data URL under 500 KB',
      });
      return z.NEVER;
    }
    return value;
  });

const perkUpsertSchema = z
  .object({
    title: z.string().trim().min(1, 'Perk name is required').max(120),
    partnerName: z.string().trim().min(1, 'Partner name is required').max(120),
    pointsCost: z.number().int().min(1, 'Price must be at least 1 PTS').max(100_000),
    stock: z.number().int().min(0).max(100_000).nullable().default(null),
    validityDays: z.number().int().min(1).max(3650).default(30),
    instructions: z.string().trim().max(2000).default(''),
    isActive: z.boolean().default(true),
    category: z.enum(['discount', 'merch', 'workshop', 'food']).default('discount'),
    eyebrow: z.string().trim().max(80).optional(),
    headline: z.string().trim().max(120).optional(),
    subline: z.string().trim().max(160).optional(),
    description: z.string().trim().max(500).optional(),
    bannerLabel: z.string().trim().max(60).optional(),
    claimLimit: z.number().int().min(1).max(100).default(1),
    featured: z.boolean().default(false),
    availableFrom: optionalDateField,
    availableUntil: optionalDateField,
    imageUrl: optionalImageField,
  })
  .superRefine((data, ctx) => {
    if (
      data.availableFrom &&
      data.availableUntil &&
      data.availableUntil < data.availableFrom
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['availableUntil'],
        message: 'End date must be on or after start date',
      });
    }
  });

const perkIdParamSchema = z.string().trim().min(1).max(128);

// ---------------------------------------------------------------------------
// Member & Officer perk and voucher handlers
// ---------------------------------------------------------------------------

export async function getPerks(
  _req: Request,
  res: Response
): Promise<void> {
  try {
    const perks = await perkRepository.listActive();
    res.status(200).json({ perks });
  } catch (error) {
    console.error('[getPerks] Failed to load perks:', error);
    res.status(500).json({ error: 'Failed to load perks' });
  }
}

export async function getManagedPerks(
  _req: Request,
  res: Response
): Promise<void> {
  try {
    const perks = await perkRepository.listAll();
    res.status(200).json({ perks });
  } catch (error) {
    console.error('[getManagedPerks] Failed to load perks:', error);
    res.status(500).json({ error: 'Failed to load perks' });
  }
}

export async function createPerkHandler(
  req: Request,
  res: Response
): Promise<void> {
  const parsed = perkUpsertSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid perk data', details: parsed.error.flatten() });
    return;
  }
  try {
    const input: CreatePerkInput = {
      ...parsed.data,
      imageUrl: parsed.data.imageUrl ?? null,
    };
    const perk = await perkRepository.create(input);
    res.status(201).json({ perk });
  } catch (error) {
    console.error('[createPerkHandler] Failed to create perk:', error);
    res.status(500).json({ error: 'Failed to create perk' });
  }
}

export async function updatePerkHandler(
  req: Request,
  res: Response
): Promise<void> {
  const idParsed = perkIdParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid perk ID' });
    return;
  }
  const parsed = perkUpsertSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid perk data', details: parsed.error.flatten() });
    return;
  }
  try {
    const updated = await perkRepository.update(idParsed.data, {
      ...parsed.data,
      imageUrl: parsed.data.imageUrl ?? null,
    });
    if (!updated) {
      res.status(404).json({ error: 'Perk not found' });
      return;
    }
    res.status(200).json({ perk: updated });
  } catch (error) {
    console.error('[updatePerkHandler] Failed to update perk:', error);
    res.status(500).json({ error: 'Failed to update perk' });
  }
}

export async function deletePerkHandler(
  req: Request,
  res: Response
): Promise<void> {
  const idParsed = perkIdParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid perk ID' });
    return;
  }
  try {
    const deleted = await perkRepository.delete(idParsed.data);
    if (!deleted) {
      res.status(404).json({ error: 'Perk not found' });
      return;
    }
    res.status(200).json({ deleted: true, id: idParsed.data });
  } catch (error) {
    console.error('[deletePerkHandler] Failed to delete perk:', error);
    res.status(500).json({ error: 'Failed to delete perk' });
  }
}

export async function redeemPerkHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  if (!req.user.srCode) {
    res.status(409).json({ error: 'MEMBER_LINK_REQUIRED', code: 'MEMBER_LINK_REQUIRED' });
    return;
  }
  const parsed = z.object({
    idempotencyKey: z.string().trim().min(1).max(100),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten() });
    return;
  }
  try {
    const result = await redeemPerk({
      memberId: req.user.srCode,
      perkId: req.params.id,
      idempotencyKey: parsed.data.idempotencyKey,
    });
    res.status(result.replay ? 200 : 201).json({ voucher: result.voucher });
  } catch (error) {
    if (error instanceof RedemptionError) {
      res.status(error.statusCode).json({ error: error.message, code: error.code });
      return;
    }
    next(error);
  }
}

export async function getVouchersMe(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  if (!req.user.srCode) {
    res.status(409).json({ error: 'MEMBER_LINK_REQUIRED', code: 'MEMBER_LINK_REQUIRED' });
    return;
  }
  try {
    const vouchers = await voucherRepository.listByMember(normalizeSrCode(req.user.srCode));
    res.status(200).json({ vouchers });
  } catch (error) {
    console.error('[getVouchersMe] Failed to load vouchers:', error);
    res.status(500).json({ error: 'Failed to load vouchers' });
  }
}

export async function getVoucherById(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  if (!req.user.srCode) {
    res.status(409).json({ error: 'MEMBER_LINK_REQUIRED', code: 'MEMBER_LINK_REQUIRED' });
    return;
  }
  try {
    const voucher = await voucherRepository.getById(req.params.id);
    if (!voucher || normalizeSrCode(voucher.memberId ?? '') !== normalizeSrCode(req.user.srCode)) {
      res.status(404).json({ error: 'Voucher not found' });
      return;
    }
    res.status(200).json({ voucher });
  } catch {
    res.status(500).json({ error: 'Failed to load voucher' });
  }
}

// ---------------------------------------------------------------------------
// Partner Redemption handlers
// ---------------------------------------------------------------------------

const voucherInputSchema = z.object({
  code: z.string().min(1, 'code is required'),
  partner: z.string().min(1, 'partner is required'),
});

/**
 * POST /api/partner/validate
 * Role: partner | admin
 *
 * Body: { code: string, partner: string }
 *
 * Returns HTTP 200 with validation result (business failures are 200).
 * Returns HTTP 400 for malformed input.
 * NEVER returns member personal data.
 */
export async function validateVoucherHandler(
  req: Request,
  res: Response
): Promise<void> {
  const parsed = voucherInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res
      .status(400)
      .json({ error: 'Invalid input', details: parsed.error.flatten() });
    return;
  }

  const { code, partner } = parsed.data;
  const result = await validateVoucher(code, partner);
  res.status(200).json(result);
}

/**
 * POST /api/partner/apply
 * Role: partner | admin
 *
 * Body: { code: string, partner: string }
 *
 * Marks the voucher as used. Returns HTTP 200 with apply result.
 * Returns HTTP 400 for malformed input.
 */
export async function applyVoucherHandler(
  req: Request,
  res: Response
): Promise<void> {
  const parsed = voucherInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res
      .status(400)
      .json({ error: 'Invalid input', details: parsed.error.flatten() });
    return;
  }

  const { code, partner } = parsed.data;
  const result = await applyVoucher(code, partner);
  res.status(200).json(result);
}
