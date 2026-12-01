/**
 * URL encodée dans un QR code et génération de son image (côté serveur, à la volée).
 * Aucune donnée n'est stockée : l'URL et l'image sont recalculées à chaque demande.
 */
import { toBuffer, toString, type QRCodeErrorCorrectionLevel } from "qrcode";

import { defaultLocale, isLocale } from "@/i18n/config";

import type { QrCodeFormat } from "./schemas";

/** Niveau M : ~15 % de redondance, bon compromis densité / résistance (impression, salissures). */
export const QR_ERROR_CORRECTION: QRCodeErrorCorrectionLevel = "M";
/** Marge blanche autour du code, en modules (4 = recommandation de la norme). */
const QR_MARGIN = 4;
/** Largeur du PNG en pixels (assez pour une impression A6 nette). */
const QR_PNG_WIDTH = 1024;

/**
 * URL publique du menu pointée par un QR :
 *   {appUrl}/{locale}/m/{slug}?qr={qrCodeId}
 * `locale` : langue par défaut du restaurant, ou la langue par défaut de l'app si elle est inconnue.
 */
export function buildQrCodeUrl(options: {
  appUrl: string;
  locale: string;
  slug: string;
  qrCodeId: string;
}): string {
  const base = options.appUrl.replace(/\/+$/, "");
  const locale = isLocale(options.locale) ? options.locale : defaultLocale;
  const query = new URLSearchParams({ qr: options.qrCodeId });
  return `${base}/${locale}/m/${encodeURIComponent(options.slug)}?${query.toString()}`;
}

/** Image du QR code encodant `url` : SVG (texte, impression) ou PNG (octets, téléchargement). */
export async function renderQrCode(
  url: string,
  format: QrCodeFormat,
): Promise<{ contentType: string; body: string | Uint8Array }> {
  if (format === "svg") {
    const svg = await toString(url, {
      type: "svg",
      errorCorrectionLevel: QR_ERROR_CORRECTION,
      margin: QR_MARGIN,
    });
    return { contentType: "image/svg+xml; charset=utf-8", body: svg };
  }
  const png = await toBuffer(url, {
    type: "png",
    errorCorrectionLevel: QR_ERROR_CORRECTION,
    margin: QR_MARGIN,
    width: QR_PNG_WIDTH,
  });
  return { contentType: "image/png", body: new Uint8Array(png) };
}
