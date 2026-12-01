/**
 * Lectures des QR codes (Server Components et route de téléchargement).
 * Tout membre de l'organisation (staff compris) peut lire : requireTenant() puis repository.
 * Une ressource d'une autre organisation lève NotFoundError (404).
 */
import { requireSession, requireTenant } from "@/lib/db/tenant";
import { getPublicEnv } from "@/lib/env";
import { NotFoundError } from "@/lib/errors";

import { buildQrCodeUrl, renderQrCode } from "./render";
import * as repository from "./repository";
import { qrCodeFormatSchema, qrEntityIdSchema, type QrCodeFormat } from "./schemas";
import type { QrCode, QrCodeImage } from "./types";

/** Identifiant reçu de l'URL : un id mal formé est traité comme introuvable. */
function parseId(id: string): string {
  const parsed = qrEntityIdSchema.safeParse(id);
  if (!parsed.success) throw new NotFoundError("QR code introuvable");
  return parsed.data;
}

/** QR codes (actifs et désactivés) d'un restaurant de l'organisation de l'URL. */
export async function listQrCodes(orgSlug: string, restaurantId: string): Promise<QrCode[]> {
  const ctx = await requireTenant(orgSlug);
  return repository.listQrCodes(ctx, parseId(restaurantId));
}

/**
 * Image d'un QR code de l'organisation de l'URL, générée côté serveur (correction d'erreur M).
 * `svg` pour l'impression, `png` pour le téléchargement.
 */
export async function getQrCodeImage(
  orgSlug: string,
  qrCodeId: string,
  format: QrCodeFormat,
): Promise<QrCodeImage> {
  const ctx = await requireTenant(orgSlug);
  const checkedFormat = qrCodeFormatSchema.parse(format);
  const target = await repository.getQrCodeTarget(ctx, parseId(qrCodeId));

  const url = buildQrCodeUrl({
    appUrl: getPublicEnv().NEXT_PUBLIC_APP_URL,
    locale: target.defaultLocale,
    slug: target.slug,
    qrCodeId: target.id,
  });
  const { contentType, body } = await renderQrCode(url, checkedFormat);
  return {
    format: checkedFormat,
    contentType,
    body,
    url,
    fileName: `qr-${target.slug}-${target.id}.${checkedFormat}`,
  };
}

/**
 * Image d'un QR code pour la route de téléchargement, qui n'a que son id : l'organisation est
 * retrouvée parmi celles DONT L'UTILISATEUR CONNECTÉ EST MEMBRE, puis requireTenant() s'applique.
 * @throws UnauthenticatedError sans session ; NotFoundError si le QR est inconnu ou d'une
 *         organisation dont l'utilisateur n'est pas membre.
 */
export async function getQrCodeDownload(
  qrCodeId: string,
  format: QrCodeFormat,
): Promise<QrCodeImage> {
  const { userId } = await requireSession();
  const id = parseId(qrCodeId);
  const orgSlug = await repository.findQrCodeOrganizationSlugForUser(userId, id);
  if (!orgSlug) throw new NotFoundError("QR code introuvable");
  return getQrCodeImage(orgSlug, id, format);
}
