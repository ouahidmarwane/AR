/**
 * Menu public par slug (issue #8) : exception documentée à la règle du TenantContext
 * (docs/security.md § 5). Lecture seule, restaurants publiés, champs publics uniquement,
 * jamais de mélange entre organisations.
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { GET as getDishImage } from "@/app/api/public-menu/[slug]/dishes/[dishId]/image/route";
import { getPublicDishImage, getPublicMenu, type PublicMenu } from "@/features/public-menu";
import { closePool, db } from "@/lib/db/client";
import { categories, dishes, menus, restaurants } from "@/lib/db/schema";
import { getStorage } from "@/lib/storage";

import { createTenantFixture } from "./fixtures";

type Tenant = Awaited<ReturnType<typeof createTenantFixture>> & { slug: string };

/** Ids créés pour une organisation, par nom logique. */
type Ids = Record<string, string>;

let storageDir: string;
let a: Tenant;
let b: Tenant;
let unpublished: Tenant;
let idsA: Ids;
let idsB: Ids;

const RESTAURANT_KEYS = ["currency", "defaultLocale", "enabledLocales", "name", "slug"];
const MENU_KEYS = ["categories", "id", "name"];
const CATEGORY_KEYS = ["description", "dishes", "id", "name"];
const DISH_KEYS = ["description", "id", "imageUrl", "isAvailable", "name", "priceCents"];

async function tenant(published: boolean): Promise<Tenant> {
  const fixture = await createTenantFixture("owner");
  await db
    .update(restaurants)
    .set({ isPublished: published })
    .where(eq(restaurants.id, fixture.restaurantId));
  const [row] = await db
    .select({ slug: restaurants.slug })
    .from(restaurants)
    .where(eq(restaurants.id, fixture.restaurantId));
  return { ...fixture, slug: row!.slug };
}

/**
 * Même carte pour chaque organisation (mêmes noms, mêmes positions), insérée dans le
 * désordre pour vérifier le tri :
 *  Carte (pos 0, actif) : Entrées (pos 1) [Harira pos 1, Zaalouk épuisé pos 0],
 *                         Plats (pos 0) [Tajine pos 0, avec photo publique],
 *                         Vide (pos 2) [aucun plat]
 *  Brunch (pos 1, actif) : Vide aussi (aucun plat) -> menu omis
 *  Archives (pos 2, INACTIF) : Anciens [Couscous]
 */
async function seedMenu(t: Tenant): Promise<Ids> {
  const ids: Ids = {};
  const newId = (name: string) => (ids[name] = crypto.randomUUID());
  const org = t.organizationId;

  const menu = (name: string, position: number, isActive = true) =>
    db.insert(menus).values({
      id: newId(name),
      organizationId: org,
      restaurantId: t.restaurantId,
      name: { fr: name },
      position,
      isActive,
    });
  const category = (name: string, menuName: string, position: number) =>
    db.insert(categories).values({
      id: newId(name),
      organizationId: org,
      menuId: ids[menuName]!,
      name: { fr: name },
      description: { fr: `Description ${name}` },
      position,
    });
  const dish = (name: string, categoryName: string, position: number, extra = {}) =>
    db.insert(dishes).values({
      id: newId(name),
      organizationId: org,
      categoryId: ids[categoryName]!,
      name: { fr: name },
      priceCents: 1000 + position,
      position,
      ...extra,
    });

  await menu("Archives", 2, false);
  await menu("Brunch", 1);
  await menu("Carte", 0);
  await category("Vide", "Carte", 2);
  await category("Entrées", "Carte", 1);
  await category("Plats", "Carte", 0);
  await category("Brunch vide", "Brunch", 0);
  await category("Anciens", "Archives", 0);
  await dish("Harira", "Entrées", 1);
  await dish("Zaalouk", "Entrées", 0, {
    isAvailable: false,
    imageKey: `${org}/${t.restaurantId}/public/zaalouk.webp`,
  });
  await dish("Tajine", "Plats", 0, { imageKey: `${org}/${t.restaurantId}/public/tajine.png` });
  await dish("Couscous", "Anciens", 0);
  // Photos non servables : fichier privé, et clé d'un autre restaurant (non publique ici).
  await dish("Privé", "Plats", 1, { imageKey: `${org}/${t.restaurantId}/private/import.png` });
  await dish("Ailleurs", "Plats", 2, { imageKey: `${org}/autre-restaurant/public/x.png` });
  return ids;
}

/** Tous les ids (menus, catégories, plats) présents dans un menu public. */
function allIds(menu: PublicMenu): string[] {
  return menu.menus.flatMap((section) => [
    section.id,
    ...section.categories.flatMap((category) => [
      category.id,
      ...category.dishes.map((dish) => dish.id),
    ]),
  ]);
}

function imageRequest(slug: string, dishId: string): Promise<Response> {
  return getDishImage(new Request("http://localhost/api/public-menu"), {
    params: Promise.resolve({ slug, dishId }),
  });
}

beforeAll(async () => {
  storageDir = await mkdtemp(path.join(tmpdir(), "ar-public-menu-"));
  process.env.STORAGE_LOCAL_PATH = storageDir;

  a = await tenant(true);
  b = await tenant(true);
  unpublished = await tenant(false);
  idsA = await seedMenu(a);
  idsB = await seedMenu(b);
  await seedMenu(unpublished);

  const storage = getStorage();
  for (const t of [a, b]) {
    await storage.put(
      `${t.organizationId}/${t.restaurantId}/public/tajine.png`,
      new Uint8Array([1]),
    );
    await storage.put(
      `${t.organizationId}/${t.restaurantId}/public/zaalouk.webp`,
      new Uint8Array([2]),
    );
    await storage.put(
      `${t.organizationId}/${t.restaurantId}/private/import.png`,
      new Uint8Array([3]),
    );
  }
});

afterAll(async () => {
  await closePool();
  await rm(storageDir, { recursive: true, force: true });
});

describe("restaurants introuvables", () => {
  it("restaurant non publié : null", async () => {
    expect(await getPublicMenu(unpublished.slug)).toBeNull();
  });

  it("slug inconnu ou invalide : null (sans erreur)", async () => {
    for (const slug of ["restaurant-inconnu", "", "a", "../etc", "Atlas Paris", "x".repeat(300)]) {
      expect(await getPublicMenu(slug), slug).toBeNull();
    }
  });
});

describe("contenu du menu public", () => {
  let menu: PublicMenu;

  beforeAll(async () => {
    menu = (await getPublicMenu(a.slug))!;
  });

  it("menus actifs seulement ; menus et catégories sans plat omis ; ordre par position", () => {
    expect(menu.menus.map((section) => section.name.fr)).toEqual(["Carte"]);
    const [carte] = menu.menus;
    expect(carte!.categories.map((category) => category.name.fr)).toEqual(["Plats", "Entrées"]);
    expect(carte!.categories[0]!.dishes.map((dish) => dish.name.fr)).toEqual([
      "Tajine",
      "Privé",
      "Ailleurs",
    ]);
    expect(carte!.categories[1]!.dishes.map((dish) => dish.name.fr)).toEqual(["Zaalouk", "Harira"]);
    expect(allIds(menu)).not.toContain(idsA.Couscous);
    expect(allIds(menu)).not.toContain(idsA.Archives);
  });

  it("plat épuisé PRÉSENT avec isAvailable: false", () => {
    const entrees = menu.menus[0]!.categories[1]!;
    const zaalouk = entrees.dishes.find((dish) => dish.id === idsA.Zaalouk);
    expect(zaalouk).toMatchObject({ isAvailable: false, priceCents: 1000 });
    expect(entrees.dishes.find((dish) => dish.id === idsA.Harira)?.isAvailable).toBe(true);
  });

  it("n'expose que les champs publics (clés exactes) et jamais l'organization_id", () => {
    expect(Object.keys(menu).sort()).toEqual(["menus", "restaurant"]);
    expect(Object.keys(menu.restaurant).sort()).toEqual(RESTAURANT_KEYS);
    for (const section of menu.menus) {
      expect(Object.keys(section).sort()).toEqual(MENU_KEYS);
      for (const category of section.categories) {
        expect(Object.keys(category).sort()).toEqual(CATEGORY_KEYS);
        for (const dish of category.dishes) {
          expect(Object.keys(dish).sort()).toEqual(DISH_KEYS);
        }
      }
    }
    const serialized = JSON.stringify(menu);
    expect(serialized).not.toContain(a.organizationId);
    expect(serialized).not.toContain(a.restaurantId);
    expect(serialized).not.toContain("public/"); // aucune clé de stockage
  });

  it("photo : URL publique par plat, seulement pour une clé publique de ce restaurant", () => {
    const dishesById = new Map(
      menu.menus.flatMap((s) => s.categories.flatMap((c) => c.dishes)).map((d) => [d.id, d]),
    );
    expect(dishesById.get(idsA.Tajine!)?.imageUrl).toBe(
      `/api/public-menu/${a.slug}/dishes/${idsA.Tajine}/image`,
    );
    expect(dishesById.get(idsA.Zaalouk!)?.imageUrl).toBe(
      `/api/public-menu/${a.slug}/dishes/${idsA.Zaalouk}/image`,
    );
    expect(dishesById.get(idsA.Harira!)?.imageUrl).toBeNull();
    expect(dishesById.get(idsA["Privé"]!)?.imageUrl).toBeNull();
    expect(dishesById.get(idsA.Ailleurs!)?.imageUrl).toBeNull();
  });
});

describe("isolation entre organisations (mêmes noms, mêmes positions)", () => {
  it("le menu de A ne contient rien de B, et inversement", async () => {
    const menuA = (await getPublicMenu(a.slug))!;
    const menuB = (await getPublicMenu(b.slug))!;
    const fromA = allIds(menuA);
    const fromB = allIds(menuB);

    expect(fromA.length).toBe(fromB.length);
    expect(fromA.filter((id) => fromB.includes(id))).toEqual([]);
    expect(fromA.every((id) => Object.values(idsA).includes(id))).toBe(true);
    expect(fromB.every((id) => Object.values(idsB).includes(id))).toBe(true);
    expect(JSON.stringify(menuA)).not.toContain(b.organizationId);
    expect(JSON.stringify(menuB)).not.toContain(a.organizationId);
  });

  it("la photo d'un plat de B n'est jamais servie via le slug de A", async () => {
    expect(await getPublicDishImage(a.slug, idsB.Tajine!)).toBeNull();
    expect((await imageRequest(a.slug, idsB.Tajine!)).status).toBe(404);
  });
});

describe("route de la photo d'un plat", () => {
  it("sert l'image (plat disponible ou épuisé) avec les en-têtes de sécurité", async () => {
    for (const [dishId, type] of [
      [idsA.Tajine!, "image/png"],
      [idsA.Zaalouk!, "image/webp"],
    ]) {
      const response = await imageRequest(a.slug, dishId!);
      expect(response.status).toBe(200);
      expect(response.headers.get("Content-Type")).toBe(type);
      expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(response.headers.get("Cache-Control")).toBe("public, max-age=300, must-revalidate");
    }
  });

  it("404 : photo privée, d'un autre restaurant, plat sans photo, menu inactif ou restaurant non publié", async () => {
    const unpublishedIds = Object.values(
      await db
        .select({ id: dishes.id })
        .from(dishes)
        .where(eq(dishes.organizationId, unpublished.organizationId)),
    ).map((row) => row.id);

    const cases: [string, string][] = [
      [a.slug, idsA["Privé"]!],
      [a.slug, idsA.Ailleurs!],
      [a.slug, idsA.Harira!],
      [a.slug, idsA.Couscous!],
      [unpublished.slug, unpublishedIds[0]!],
      [a.slug, "pas-un-uuid"],
      ["../etc", idsA.Tajine!],
    ];
    for (const [slug, dishId] of cases) {
      expect((await imageRequest(slug, dishId)).status, `${slug} ${dishId}`).toBe(404);
    }
  });
});
