/**
 * Accès base de données du module menu (menus → catégories → plats).
 *
 * Règles (docs/security.md) :
 *  - SEUL fichier du module autorisé à importer drizzle-orm et @/lib/db/client.
 *  - Chaque fonction prend un TenantContext en PREMIER paramètre et applique tenantWhere()
 *    sur CHAQUE requête (select, update, delete).
 *  - Un parent ou un id reçu du client est relu avec tenantWhere() avant toute écriture :
 *    une ressource d'une autre organisation lève NotFoundError (404, existence non révélée).
 *  - Filet de sécurité en base : les clés étrangères composites (parent_id, organization_id)
 *    refusent un enfant rattaché au parent d'une autre organisation.
 */
import { and, asc, eq, inArray, max } from "drizzle-orm";

import { db } from "@/lib/db/client";
import { categories, dishes, menus, type Category, type Dish, type Menu } from "@/lib/db/schema";
import {
  assertRestaurantInTenant,
  firstInTenant,
  tenantWhere,
  type TenantContext,
} from "@/lib/db/tenant";

import type {
  CreateCategoryInput,
  CreateDishInput,
  CreateMenuInput,
  UpdateCategoryInput,
  UpdateDishInput,
  UpdateMenuInput,
} from "./schemas";
import type { MenuTree } from "./types";

/** Transaction Drizzle (premier argument du callback de db.transaction). */
type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

// --- Lectures unitaires (lèvent NotFoundError hors de l'organisation) ------------------

export async function getMenu(ctx: TenantContext, menuId: string): Promise<Menu> {
  const rows = await db
    .select()
    .from(menus)
    .where(and(tenantWhere(menus, ctx), eq(menus.id, menuId)))
    .limit(1);
  return firstInTenant(rows, ctx, "Menu introuvable");
}

export async function getCategory(ctx: TenantContext, categoryId: string): Promise<Category> {
  const rows = await db
    .select()
    .from(categories)
    .where(and(tenantWhere(categories, ctx), eq(categories.id, categoryId)))
    .limit(1);
  return firstInTenant(rows, ctx, "Catégorie introuvable");
}

export async function getDish(ctx: TenantContext, dishId: string): Promise<Dish> {
  const rows = await db
    .select()
    .from(dishes)
    .where(and(tenantWhere(dishes, ctx), eq(dishes.id, dishId)))
    .limit(1);
  return firstInTenant(rows, ctx, "Plat introuvable");
}

// --- Listes ----------------------------------------------------------------------------

/** Menus d'un restaurant de l'organisation, dans l'ordre d'affichage. */
export async function listMenus(ctx: TenantContext, restaurantId: string): Promise<Menu[]> {
  await assertRestaurantInTenant(ctx, restaurantId);
  return db
    .select()
    .from(menus)
    .where(and(tenantWhere(menus, ctx), eq(menus.restaurantId, restaurantId)))
    .orderBy(asc(menus.position), asc(menus.createdAt));
}

/** Un menu avec ses catégories et ses plats, triés par position. */
export async function getMenuTree(ctx: TenantContext, menuId: string): Promise<MenuTree> {
  const menu = await getMenu(ctx, menuId);

  const categoryRows = await db
    .select()
    .from(categories)
    .where(and(tenantWhere(categories, ctx), eq(categories.menuId, menu.id)))
    .orderBy(asc(categories.position), asc(categories.createdAt));

  const dishRows =
    categoryRows.length === 0
      ? []
      : await db
          .select()
          .from(dishes)
          .where(
            and(
              tenantWhere(dishes, ctx),
              inArray(
                dishes.categoryId,
                categoryRows.map((category) => category.id),
              ),
            ),
          )
          .orderBy(asc(dishes.position), asc(dishes.createdAt));

  return {
    ...menu,
    categories: categoryRows.map((category) => ({
      ...category,
      dishes: dishRows.filter((dish) => dish.categoryId === category.id),
    })),
  };
}

// --- Écritures : menus -----------------------------------------------------------------

export async function createMenu(ctx: TenantContext, input: CreateMenuInput): Promise<string> {
  await assertRestaurantInTenant(ctx, input.restaurantId);
  const [last] = await db
    .select({ value: max(menus.position) })
    .from(menus)
    .where(and(tenantWhere(menus, ctx), eq(menus.restaurantId, input.restaurantId)));

  const id = crypto.randomUUID();
  await db.insert(menus).values({
    id,
    organizationId: ctx.organizationId,
    restaurantId: input.restaurantId,
    name: input.name,
    isActive: input.isActive ?? true,
    position: (last?.value ?? -1) + 1,
  });
  return id;
}

export async function updateMenu(ctx: TenantContext, input: UpdateMenuInput): Promise<void> {
  const menu = await getMenu(ctx, input.menuId);
  await db
    .update(menus)
    .set({ name: input.name, isActive: input.isActive })
    .where(and(tenantWhere(menus, ctx), eq(menus.id, menu.id)));
}

/** Supprime le menu, ses catégories et ses plats (cascade en base). */
export async function deleteMenu(ctx: TenantContext, menuId: string): Promise<void> {
  const menu = await getMenu(ctx, menuId);
  await db.delete(menus).where(and(tenantWhere(menus, ctx), eq(menus.id, menu.id)));
}

// --- Écritures : catégories ------------------------------------------------------------

export async function createCategory(
  ctx: TenantContext,
  input: CreateCategoryInput,
): Promise<string> {
  const menu = await getMenu(ctx, input.menuId);
  const [last] = await db
    .select({ value: max(categories.position) })
    .from(categories)
    .where(and(tenantWhere(categories, ctx), eq(categories.menuId, menu.id)));

  const id = crypto.randomUUID();
  await db.insert(categories).values({
    id,
    organizationId: ctx.organizationId,
    menuId: menu.id,
    name: input.name,
    description: input.description ?? null,
    position: (last?.value ?? -1) + 1,
  });
  return id;
}

export async function updateCategory(
  ctx: TenantContext,
  input: UpdateCategoryInput,
): Promise<void> {
  const category = await getCategory(ctx, input.categoryId);
  await db
    .update(categories)
    .set({ name: input.name, description: input.description })
    .where(and(tenantWhere(categories, ctx), eq(categories.id, category.id)));
}

/** Supprime la catégorie et ses plats (cascade en base). */
export async function deleteCategory(ctx: TenantContext, categoryId: string): Promise<void> {
  const category = await getCategory(ctx, categoryId);
  await db
    .delete(categories)
    .where(and(tenantWhere(categories, ctx), eq(categories.id, category.id)));
}

// --- Écritures : plats -----------------------------------------------------------------

export async function createDish(ctx: TenantContext, input: CreateDishInput): Promise<string> {
  const category = await getCategory(ctx, input.categoryId);
  const [last] = await db
    .select({ value: max(dishes.position) })
    .from(dishes)
    .where(and(tenantWhere(dishes, ctx), eq(dishes.categoryId, category.id)));

  const id = crypto.randomUUID();
  await db.insert(dishes).values({
    id,
    organizationId: ctx.organizationId,
    categoryId: category.id,
    name: input.name,
    description: input.description ?? null,
    priceCents: input.priceCents,
    isAvailable: input.isAvailable ?? true,
    position: (last?.value ?? -1) + 1,
  });
  return id;
}

export async function updateDish(ctx: TenantContext, input: UpdateDishInput): Promise<void> {
  const dish = await getDish(ctx, input.dishId);
  await db
    .update(dishes)
    .set({
      name: input.name,
      description: input.description,
      priceCents: input.priceCents,
      isAvailable: input.isAvailable,
    })
    .where(and(tenantWhere(dishes, ctx), eq(dishes.id, dish.id)));
}

export async function setDishAvailability(
  ctx: TenantContext,
  dishId: string,
  isAvailable: boolean,
): Promise<void> {
  const dish = await getDish(ctx, dishId);
  await db
    .update(dishes)
    .set({ isAvailable })
    .where(and(tenantWhere(dishes, ctx), eq(dishes.id, dish.id)));
}

export async function deleteDish(ctx: TenantContext, dishId: string): Promise<void> {
  const dish = await getDish(ctx, dishId);
  await db.delete(dishes).where(and(tenantWhere(dishes, ctx), eq(dishes.id, dish.id)));
}

// --- Réordonnancement ------------------------------------------------------------------

/**
 * Applique position = index dans `orderedIds`, en une transaction.
 * `orderedIds` doit contenir exactement les enfants existants du parent (ni plus, ni moins).
 * @returns false si ce n'est pas le cas (rien n'est modifié).
 */
async function applyOrder(
  existing: { id: string }[],
  orderedIds: string[],
  setPosition: (tx: Transaction, id: string, position: number) => Promise<unknown>,
): Promise<boolean> {
  const wanted = new Set(orderedIds);
  if (existing.length !== orderedIds.length || !existing.every((row) => wanted.has(row.id))) {
    return false;
  }
  await db.transaction(async (tx) => {
    for (const [position, id] of orderedIds.entries()) await setPosition(tx, id, position);
  });
  return true;
}

export async function reorderMenus(
  ctx: TenantContext,
  restaurantId: string,
  orderedIds: string[],
): Promise<boolean> {
  await assertRestaurantInTenant(ctx, restaurantId);
  const scope = and(tenantWhere(menus, ctx), eq(menus.restaurantId, restaurantId));
  const existing = await db.select({ id: menus.id }).from(menus).where(scope);
  return applyOrder(existing, orderedIds, (tx, id, position) =>
    tx
      .update(menus)
      .set({ position })
      .where(and(scope, eq(menus.id, id))),
  );
}

export async function reorderCategories(
  ctx: TenantContext,
  menuId: string,
  orderedIds: string[],
): Promise<boolean> {
  const menu = await getMenu(ctx, menuId);
  const scope = and(tenantWhere(categories, ctx), eq(categories.menuId, menu.id));
  const existing = await db.select({ id: categories.id }).from(categories).where(scope);
  return applyOrder(existing, orderedIds, (tx, id, position) =>
    tx
      .update(categories)
      .set({ position })
      .where(and(scope, eq(categories.id, id))),
  );
}

export async function reorderDishes(
  ctx: TenantContext,
  categoryId: string,
  orderedIds: string[],
): Promise<boolean> {
  const category = await getCategory(ctx, categoryId);
  const scope = and(tenantWhere(dishes, ctx), eq(dishes.categoryId, category.id));
  const existing = await db.select({ id: dishes.id }).from(dishes).where(scope);
  return applyOrder(existing, orderedIds, (tx, id, position) =>
    tx
      .update(dishes)
      .set({ position })
      .where(and(scope, eq(dishes.id, id))),
  );
}
