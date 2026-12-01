/**
 * QR codes (issue #11) via les server actions, queries et la route réelles :
 * requireTenant() (appartenance et rôle relus en base) → Zod → repository.
 * Seule la session Better Auth est simulée (tests/session-mock.ts).
 */
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", async () => (await import("./session-mock")).nextHeadersModule);
vi.mock("@/lib/auth/server", async () => (await import("./session-mock")).authServerModule);

import { GET as downloadQrCode } from "@/app/api/qr-codes/[id]/route";
import {
  createQrCode,
  deleteQrCode,
  getQrCodeImage,
  listQrCodes,
  updateQrCode,
} from "@/features/qr-codes";
import { renderQrCode } from "@/features/qr-codes/render";
import { closePool, db } from "@/lib/db/client";
import { member, qrCodes, restaurants } from "@/lib/db/schema";

import { createTenantFixture } from "./fixtures";
import { actAs } from "./session-mock";

type Fixture = Awaited<ReturnType<typeof createTenantFixture>> & { slug: string };

const APP_URL = "http://localhost:3000"; // NEXT_PUBLIC_APP_URL des tests (vitest.config.ts)
const NOT_FOUND = { ok: false, error: "NOT_FOUND" };
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

let a: Fixture;
let b: Fixture;
let staffA: string;

function unwrap<T>(result: { ok: true; data: T } | { ok: false; error: string }): T {
  if (!result.ok) throw new Error(`action refusée : ${result.error}`);
  return result.data;
}

async function fixture(role: "manager" | "owner"): Promise<Fixture> {
  const created = await createTenantFixture(role);
  const [row] = await db
    .select({ slug: restaurants.slug })
    .from(restaurants)
    .where(eq(restaurants.id, created.restaurantId));
  return { ...created, slug: row!.slug };
}

/** Un QR de A, créé par le manager de A. */
async function createQrA(label?: string): Promise<string> {
  actAs(a.userId);
  return unwrap(await createQrCode(a.orgSlug, { restaurantId: a.restaurantId, label })).id;
}

function download(id: string, format?: string): Promise<Response> {
  const url = `http://localhost/api/qr-codes/${id}${format ? `?format=${format}` : ""}`;
  return downloadQrCode(new Request(url), { params: Promise.resolve({ id }) });
}

async function rowOf(id: string) {
  const [row] = await db.select().from(qrCodes).where(eq(qrCodes.id, id));
  return row;
}

beforeAll(async () => {
  a = await fixture("manager");
  b = await fixture("manager");
  staffA = (await createTenantFixture("staff")).userId;
  await db.insert(member).values({
    id: crypto.randomUUID(),
    organizationId: a.organizationId,
    userId: staffA,
    role: "staff",
    createdAt: new Date(),
  });
});

beforeEach(() => actAs(null));

afterAll(async () => {
  await closePool();
});

describe("CRUD (manager)", () => {
  it("crée, liste, renomme, désactive (QR conservé) et supprime", async () => {
    const id = await createQrA("Table 4");
    const general = await createQrA();

    let list = await listQrCodes(a.orgSlug, a.restaurantId);
    expect(list.map((qr) => [qr.id, qr.label, qr.isActive])).toEqual(
      expect.arrayContaining([
        [id, "Table 4", true],
        [general, null, true],
      ]),
    );
    expect(list.every((qr) => qr.organizationId === a.organizationId)).toBe(true);

    unwrap(await updateQrCode(a.orgSlug, { qrCodeId: id, label: "Terrasse" }));
    unwrap(await updateQrCode(a.orgSlug, { qrCodeId: id, isActive: false }));
    list = await listQrCodes(a.orgSlug, a.restaurantId);
    // Désactivé mais conservé (historique, statistiques #13).
    expect(list.find((qr) => qr.id === id)).toMatchObject({ label: "Terrasse", isActive: false });

    unwrap(await updateQrCode(a.orgSlug, { qrCodeId: id, label: null }));
    expect((await rowOf(id))?.label).toBeNull();

    unwrap(await deleteQrCode(a.orgSlug, { qrCodeId: id }));
    expect(await rowOf(id)).toBeUndefined();
    expect(await rowOf(general)).toBeDefined();
  });

  it("valide les entrées (libellé vide ou trop long, mise à jour sans champ, id mal formé)", async () => {
    actAs(a.userId);
    const id = await createQrA();
    for (const result of [
      await createQrCode(a.orgSlug, { restaurantId: a.restaurantId, label: "   " }),
      await createQrCode(a.orgSlug, { restaurantId: a.restaurantId, label: "x".repeat(121) }),
      await createQrCode(a.orgSlug, { restaurantId: "pas-un-uuid" }),
      await updateQrCode(a.orgSlug, { qrCodeId: id }),
    ]) {
      expect(result).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    }
  });
});

describe("rôles", () => {
  it("le staff lit et télécharge, mais ne crée, ne modifie ni ne supprime", async () => {
    const id = await createQrA("Bar");
    actAs(staffA);

    expect(await createQrCode(a.orgSlug, { restaurantId: a.restaurantId })).toEqual({
      ok: false,
      error: "FORBIDDEN",
    });
    expect(await updateQrCode(a.orgSlug, { qrCodeId: id, label: "X" })).toEqual({
      ok: false,
      error: "FORBIDDEN",
    });
    expect(await deleteQrCode(a.orgSlug, { qrCodeId: id })).toEqual({
      ok: false,
      error: "FORBIDDEN",
    });
    expect((await listQrCodes(a.orgSlug, a.restaurantId)).map((qr) => qr.id)).toContain(id);
    expect((await download(id)).status).toBe(200);
    expect((await rowOf(id))?.label).toBe("Bar");
  });

  it("sans session : UNAUTHENTICATED", async () => {
    expect(await createQrCode(a.orgSlug, { restaurantId: a.restaurantId })).toEqual({
      ok: false,
      error: "UNAUTHENTICATED",
    });
  });
});

describe("URL encodée et image", () => {
  it("pointe vers {NEXT_PUBLIC_APP_URL}/{langue du restaurant}/m/{slug}?qr={id}", async () => {
    const id = await createQrA("Table 1");
    const expectedUrl = `${APP_URL}/fr/m/${a.slug}?qr=${id}`;

    const svg = await getQrCodeImage(a.orgSlug, id, "svg");
    expect(svg.url).toBe(expectedUrl);
    expect(svg.contentType).toBe("image/svg+xml; charset=utf-8");
    expect(svg.fileName).toBe(`qr-${a.slug}-${id}.svg`);
    // Le SVG encode exactement cette URL (même rendu que pour l'URL attendue, niveau M).
    expect(svg.body).toBe((await renderQrCode(expectedUrl, "svg")).body);
    expect(svg.body).toMatch(/^<svg[\s\S]*<\/svg>\s*$/);

    const png = await getQrCodeImage(a.orgSlug, id, "png");
    expect(png.contentType).toBe("image/png");
    expect([...(png.body as Uint8Array).slice(0, 8)]).toEqual(PNG_SIGNATURE);
  });

  it("utilise la langue par défaut du restaurant", async () => {
    await db
      .update(restaurants)
      .set({ defaultLocale: "ar" })
      .where(eq(restaurants.id, a.restaurantId));
    const id = await createQrA();
    expect((await getQrCodeImage(a.orgSlug, id, "svg")).url).toBe(
      `${APP_URL}/ar/m/${a.slug}?qr=${id}`,
    );
    await db
      .update(restaurants)
      .set({ defaultLocale: "fr" })
      .where(eq(restaurants.id, a.restaurantId));
  });

  it("un QR désactivé reste téléchargeable (réimpression)", async () => {
    const id = await createQrA();
    unwrap(await updateQrCode(a.orgSlug, { qrCodeId: id, isActive: false }));
    expect((await getQrCodeImage(a.orgSlug, id, "svg")).url).toContain(`?qr=${id}`);
  });
});

describe("route /api/qr-codes/[id]", () => {
  it("télécharge le SVG (défaut) ou le PNG, en pièce jointe, privé, nosniff", async () => {
    const id = await createQrA();

    const svg = await download(id);
    expect(svg.status).toBe(200);
    expect(svg.headers.get("Content-Type")).toBe("image/svg+xml; charset=utf-8");
    expect(svg.headers.get("Content-Disposition")).toBe(
      `attachment; filename="qr-${a.slug}-${id}.svg"`,
    );
    expect(svg.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(svg.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await svg.text()).toContain("<svg");

    const png = await download(id, "png");
    expect(png.status).toBe(200);
    expect(png.headers.get("Content-Type")).toBe("image/png");
    expect([...new Uint8Array(await png.arrayBuffer()).slice(0, 8)]).toEqual(PNG_SIGNATURE);
  });

  it("400 format inconnu, 401 sans session, 404 id inconnu ou mal formé", async () => {
    const id = await createQrA();
    expect((await download(id, "gif")).status).toBe(400);
    actAs(null);
    expect((await download(id)).status).toBe(401);
    actAs(a.userId);
    expect((await download(crypto.randomUUID())).status).toBe(404);
    expect((await download("pas-un-uuid")).status).toBe(404);
  });
});

describe("isolation entre organisations A et B", () => {
  it("B ne lit, ne modifie, ne supprime ni ne télécharge les QR de A ; données de A intactes", async () => {
    const id = await createQrA("Table A");
    const before = await rowOf(id);

    actAs(b.userId);
    expect(await updateQrCode(b.orgSlug, { qrCodeId: id, label: "Piraté" })).toEqual(NOT_FOUND);
    expect(await updateQrCode(b.orgSlug, { qrCodeId: id, isActive: false })).toEqual(NOT_FOUND);
    expect(await deleteQrCode(b.orgSlug, { qrCodeId: id })).toEqual(NOT_FOUND);
    expect(await createQrCode(b.orgSlug, { restaurantId: a.restaurantId })).toEqual(NOT_FOUND);
    await expect(listQrCodes(b.orgSlug, a.restaurantId)).rejects.toMatchObject({ status: 404 });
    await expect(getQrCodeImage(b.orgSlug, id, "svg")).rejects.toMatchObject({ status: 404 });
    expect((await download(id)).status).toBe(404);
    expect((await download(id, "png")).status).toBe(404);

    // B ne peut pas non plus passer par le slug de A (pas membre).
    expect(await updateQrCode(a.orgSlug, { qrCodeId: id, label: "Piraté" })).toEqual({
      ok: false,
      error: "FORBIDDEN",
    });
    await expect(listQrCodes(a.orgSlug, a.restaurantId)).rejects.toMatchObject({ status: 403 });

    // Les QR de B ne contiennent jamais ceux de A, et inversement.
    unwrap(await createQrCode(b.orgSlug, { restaurantId: b.restaurantId, label: "Table A" }));
    const listB = await listQrCodes(b.orgSlug, b.restaurantId);
    expect(listB.map((qr) => qr.id)).not.toContain(id);
    expect(listB.every((qr) => qr.organizationId === b.organizationId)).toBe(true);
    actAs(a.userId);
    const listA = await listQrCodes(a.orgSlug, a.restaurantId);
    expect(listA.every((qr) => qr.organizationId === a.organizationId)).toBe(true);

    expect(await rowOf(id)).toEqual(before);
  });

  it("MySQL refuse un QR de B rattaché au restaurant de A (clé étrangère composite)", async () => {
    await expect(
      db.insert(qrCodes).values({
        id: crypto.randomUUID(),
        organizationId: b.organizationId,
        restaurantId: a.restaurantId,
      }),
    ).rejects.toThrow();
  });
});
