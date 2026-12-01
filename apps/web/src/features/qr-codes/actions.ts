"use server";

/**
 * Server actions des QR codes (dashboard). Contrat pour le front : README.md du module.
 * Ordre IMPOSÉ (tenantAction) : requireTenant(orgSlug, "manager") → Zod → repository
 * (qui relit le restaurant ou le QR dans l'organisation avant d'écrire).
 * Un QR code ou un restaurant d'une autre organisation renvoie NOT_FOUND.
 */
import { ok } from "@/lib/actions";
import { tenantAction } from "@/lib/tenant-action";

import * as repository from "./repository";
import { createQrCodeSchema, deleteQrCodeSchema, updateQrCodeSchema } from "./schemas";
import type { CreateQrCodeResult, QrCodeMutationResult } from "./types";

export async function createQrCode(orgSlug: string, input: unknown): Promise<CreateQrCodeResult> {
  return tenantAction(orgSlug, "manager", createQrCodeSchema, input, async (ctx, data) =>
    ok({ id: await repository.createQrCode(ctx, data) }),
  ) as Promise<CreateQrCodeResult>;
}

export async function updateQrCode(orgSlug: string, input: unknown): Promise<QrCodeMutationResult> {
  return tenantAction(orgSlug, "manager", updateQrCodeSchema, input, async (ctx, data) => {
    await repository.updateQrCode(ctx, data);
    return ok();
  }) as Promise<QrCodeMutationResult>;
}

export async function deleteQrCode(orgSlug: string, input: unknown): Promise<QrCodeMutationResult> {
  return tenantAction(orgSlug, "manager", deleteQrCodeSchema, input, async (ctx, data) => {
    await repository.deleteQrCode(ctx, data.qrCodeId);
    return ok();
  }) as Promise<QrCodeMutationResult>;
}
