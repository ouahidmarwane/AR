/**
 * Accès base de données du module qr-codes.
 *
 * Règles (docs/security.md) :
 *  - SEUL fichier du module autorisé à importer drizzle-orm et @/lib/db/client.
 *  - Chaque fonction prend un TenantContext en PREMIER paramètre et applique tenantWhere()
 *    sur CHAQUE requête ; un parent ou un id reçu du client est relu dans le tenant avant
 *    toute écriture (NotFoundError sinon : existence non révélée).
 *  - Seule exception : findQrCodeOrganizationSlugForUser(), pour la route de téléchargement
 *    qui n'a que l'id du QR. Elle est bornée aux organisations DONT L'UTILISATEUR EST MEMBRE
 *    (userId issu de la session) et ne renvoie que le slug, avant requireTenant().
 *  - Filet de sécurité en base : clé étrangère composite (restaurant_id, organization_id).
 */
import { and, asc, eq } from "drizzle-orm";

import { db } from "@/lib/db/client";
import { member, organization, qrCodes, restaurants, type QrCode } from "@/lib/db/schema";
import {
  assertRestaurantInTenant,
  firstInTenant,
  tenantWhere,
  type TenantContext,
} from "@/lib/db/tenant";

import type { CreateQrCodeInput, UpdateQrCodeInput } from "./schemas";

/** Restaurant cible d'un QR code : de quoi construire l'URL du menu public. */
export type QrCodeTarget = { id: string; slug: string; defaultLocale: string };

/** QR codes d'un restaurant de l'organisation (actifs et désactivés), du plus ancien au plus récent. */
export async function listQrCodes(ctx: TenantContext, restaurantId: string): Promise<QrCode[]> {
  await assertRestaurantInTenant(ctx, restaurantId);
  return db
    .select()
    .from(qrCodes)
    .where(and(tenantWhere(qrCodes, ctx), eq(qrCodes.restaurantId, restaurantId)))
    .orderBy(asc(qrCodes.createdAt), asc(qrCodes.id));
}

export async function getQrCode(ctx: TenantContext, qrCodeId: string): Promise<QrCode> {
  const rows = await db
    .select()
    .from(qrCodes)
    .where(and(tenantWhere(qrCodes, ctx), eq(qrCodes.id, qrCodeId)))
    .limit(1);
  return firstInTenant(rows, ctx, "QR code introuvable");
}

/** QR code de l'organisation et slug / langue de son restaurant (même organisation). */
export async function getQrCodeTarget(ctx: TenantContext, qrCodeId: string): Promise<QrCodeTarget> {
  const rows = await db
    .select({
      id: qrCodes.id,
      organizationId: qrCodes.organizationId,
      slug: restaurants.slug,
      defaultLocale: restaurants.defaultLocale,
    })
    .from(qrCodes)
    .innerJoin(
      restaurants,
      and(
        eq(restaurants.id, qrCodes.restaurantId),
        eq(restaurants.organizationId, qrCodes.organizationId),
      ),
    )
    .where(and(tenantWhere(qrCodes, ctx), eq(qrCodes.id, qrCodeId)))
    .limit(1);
  const row = firstInTenant(rows, ctx, "QR code introuvable");
  return { id: row.id, slug: row.slug, defaultLocale: row.defaultLocale };
}

export async function createQrCode(ctx: TenantContext, input: CreateQrCodeInput): Promise<string> {
  await assertRestaurantInTenant(ctx, input.restaurantId);
  const id = crypto.randomUUID();
  await db.insert(qrCodes).values({
    id,
    organizationId: ctx.organizationId,
    restaurantId: input.restaurantId,
    label: input.label ?? null,
  });
  return id;
}

export async function updateQrCode(ctx: TenantContext, input: UpdateQrCodeInput): Promise<void> {
  await getQrCode(ctx, input.qrCodeId);
  await db
    .update(qrCodes)
    .set({ label: input.label, isActive: input.isActive })
    .where(and(tenantWhere(qrCodes, ctx), eq(qrCodes.id, input.qrCodeId)));
}

export async function deleteQrCode(ctx: TenantContext, qrCodeId: string): Promise<void> {
  await getQrCode(ctx, qrCodeId);
  await db.delete(qrCodes).where(and(tenantWhere(qrCodes, ctx), eq(qrCodes.id, qrCodeId)));
}

/**
 * Slug de l'organisation d'un QR code, UNIQUEMENT si l'utilisateur en est membre ; null sinon
 * (QR inexistant ou d'une organisation dont il n'est pas membre : même réponse).
 * Sert seulement à choisir l'organisation : l'accès est ensuite vérifié par requireTenant().
 * @param userId TOUJOURS issu de requireSession(), jamais du client.
 */
export async function findQrCodeOrganizationSlugForUser(
  userId: string,
  qrCodeId: string,
): Promise<string | null> {
  const rows = await db
    .select({ slug: organization.slug })
    .from(qrCodes)
    .innerJoin(organization, eq(organization.id, qrCodes.organizationId))
    .innerJoin(
      member,
      and(eq(member.organizationId, qrCodes.organizationId), eq(member.userId, userId)),
    )
    .where(eq(qrCodes.id, qrCodeId))
    .limit(1);
  return rows[0]?.slug ?? null;
}
