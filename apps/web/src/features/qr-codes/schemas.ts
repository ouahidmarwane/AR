/**
 * Schémas Zod des entrées du module qr-codes.
 * Aucun organizationId ici : il vient toujours de requireTenant(), jamais du client.
 */
import { z } from "zod";

import { hasChanges, NO_CHANGES } from "@/lib/validation";

/** Identifiant (UUID) reçu du client : toujours relu avec tenantWhere() avant usage. */
export const qrEntityIdSchema = z.uuid();

/** Libellé affiché au restaurateur (« Table 4 », « Terrasse »...). */
export const QR_LABEL_MAX = 120;
const labelSchema = z.string().trim().min(1).max(QR_LABEL_MAX);

/** Format de l'image : SVG pour l'impression (vectoriel), PNG pour le téléchargement. */
export const qrCodeFormatSchema = z.enum(["svg", "png"]);

export const createQrCodeSchema = z.object({
  restaurantId: qrEntityIdSchema,
  label: labelSchema.optional(),
});

export const updateQrCodeSchema = z
  .object({
    qrCodeId: qrEntityIdSchema,
    /** `null` efface le libellé. */
    label: labelSchema.nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .refine(hasChanges, NO_CHANGES);

export const deleteQrCodeSchema = z.object({ qrCodeId: qrEntityIdSchema });

export type CreateQrCodeInput = z.infer<typeof createQrCodeSchema>;
export type UpdateQrCodeInput = z.infer<typeof updateQrCodeSchema>;
export type QrCodeFormat = z.infer<typeof qrCodeFormatSchema>;
