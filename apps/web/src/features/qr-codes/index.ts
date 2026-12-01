// API publique du module qr-codes : seul point d'entrée autorisé depuis l'extérieur (@/features/qr-codes).
// Le repository n'est PAS exporté : passer par les queries/actions, qui appellent requireTenant().
export { createQrCode, deleteQrCode, updateQrCode } from "./actions";
export { getQrCodeDownload, getQrCodeImage, listQrCodes } from "./queries";
export {
  createQrCodeSchema,
  deleteQrCodeSchema,
  QR_LABEL_MAX,
  qrCodeFormatSchema,
  updateQrCodeSchema,
} from "./schemas";
export type {
  CreateQrCodeInput,
  CreateQrCodeResult,
  QrCode,
  QrCodeFormat,
  QrCodeImage,
  QrCodeMutationResult,
  UpdateQrCodeInput,
} from "./types";
