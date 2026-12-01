import type { ActionResult, CommonActionError } from "@/lib/actions";
import type { QrCode } from "@/lib/db/schema";

import type { QrCodeFormat } from "./schemas";

export type { QrCode };
export type { CreateQrCodeInput, QrCodeFormat, UpdateQrCodeInput } from "./schemas";

/** Résultat d'une création : l'identifiant du nouveau QR code. */
export type CreateQrCodeResult = ActionResult<{ id: string }, CommonActionError>;

/** Résultat d'une modification ou d'une suppression. */
export type QrCodeMutationResult = ActionResult<void, CommonActionError>;

/** Image d'un QR code, générée à la volée (jamais stockée). */
export type QrCodeImage = {
  format: QrCodeFormat;
  /** image/svg+xml ou image/png. */
  contentType: string;
  /** SVG (texte) ou PNG (octets). */
  body: string | Uint8Array;
  /** URL encodée : {NEXT_PUBLIC_APP_URL}/{locale}/m/{slug}?qr={id}. */
  url: string;
  /** Nom de fichier proposé au téléchargement (caractères sûrs uniquement). */
  fileName: string;
};
