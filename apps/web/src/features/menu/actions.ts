"use server";

/**
 * Server actions du menu (dashboard). Contrat pour le front : README.md du module.
 *
 * Ordre IMPOSÉ dans chaque action : requireTenant(orgSlug, rôle) → validation Zod →
 * repository (qui relit chaque parent et chaque id avec tenantWhere()).
 *
 * Rôles :
 *  - manager (et owner) : créer, modifier, supprimer, réordonner menus, catégories et plats ;
 *  - staff : seulement marquer un plat disponible / épuisé (opération de service).
 *
 * Une ressource d'une autre organisation renvoie NOT_FOUND (existence non révélée).
 */
import type { z } from "zod";

import { fail, ok, type ActionResult } from "@/lib/actions";
import type { Role, TenantContext } from "@/lib/db/tenant";
import { tenantAction } from "@/lib/tenant-action";

import * as repository from "./repository";
import {
  createCategorySchema,
  createDishSchema,
  createMenuSchema,
  deleteCategorySchema,
  deleteDishSchema,
  deleteMenuSchema,
  reorderCategoriesSchema,
  reorderDishesSchema,
  reorderMenusSchema,
  setDishAvailabilitySchema,
  updateCategorySchema,
  updateDishSchema,
  updateMenuSchema,
} from "./schemas";
import type { CreateResult, MutationResult, ReorderResult } from "./types";

/**
 * tenantAction() (requireTenant → Zod → repository), avec en plus le cas propre au menu :
 * le handler renvoie `false` pour un réordonnancement refusé (INVALID_ORDER).
 */
function handle<S extends z.ZodType, T>(
  orgSlug: string,
  minRole: Role,
  schema: S,
  input: unknown,
  handler: (ctx: TenantContext, data: z.output<S>) => Promise<T | false>,
): Promise<ActionResult<T, string>> {
  return tenantAction(orgSlug, minRole, schema, input, async (ctx, data) => {
    const result = await handler(ctx, data);
    return result === false ? fail("INVALID_ORDER") : ok(result);
  });
}

// --- Menus ---------------------------------------------------------------------------

export async function createMenu(orgSlug: string, input: unknown): Promise<CreateResult> {
  return handle(orgSlug, "manager", createMenuSchema, input, async (ctx, data) => ({
    id: await repository.createMenu(ctx, data),
  })) as Promise<CreateResult>;
}

export async function updateMenu(orgSlug: string, input: unknown): Promise<MutationResult> {
  return handle(orgSlug, "manager", updateMenuSchema, input, (ctx, data) =>
    repository.updateMenu(ctx, data),
  ) as Promise<MutationResult>;
}

export async function deleteMenu(orgSlug: string, input: unknown): Promise<MutationResult> {
  return handle(orgSlug, "manager", deleteMenuSchema, input, (ctx, data) =>
    repository.deleteMenu(ctx, data.menuId),
  ) as Promise<MutationResult>;
}

export async function reorderMenus(orgSlug: string, input: unknown): Promise<ReorderResult> {
  return handle(
    orgSlug,
    "manager",
    reorderMenusSchema,
    input,
    async (ctx, data) =>
      (await repository.reorderMenus(ctx, data.restaurantId, data.orderedIds)) && undefined,
  ) as Promise<ReorderResult>;
}

// --- Catégories ----------------------------------------------------------------------

export async function createCategory(orgSlug: string, input: unknown): Promise<CreateResult> {
  return handle(orgSlug, "manager", createCategorySchema, input, async (ctx, data) => ({
    id: await repository.createCategory(ctx, data),
  })) as Promise<CreateResult>;
}

export async function updateCategory(orgSlug: string, input: unknown): Promise<MutationResult> {
  return handle(orgSlug, "manager", updateCategorySchema, input, (ctx, data) =>
    repository.updateCategory(ctx, data),
  ) as Promise<MutationResult>;
}

export async function deleteCategory(orgSlug: string, input: unknown): Promise<MutationResult> {
  return handle(orgSlug, "manager", deleteCategorySchema, input, (ctx, data) =>
    repository.deleteCategory(ctx, data.categoryId),
  ) as Promise<MutationResult>;
}

export async function reorderCategories(orgSlug: string, input: unknown): Promise<ReorderResult> {
  return handle(
    orgSlug,
    "manager",
    reorderCategoriesSchema,
    input,
    async (ctx, data) =>
      (await repository.reorderCategories(ctx, data.menuId, data.orderedIds)) && undefined,
  ) as Promise<ReorderResult>;
}

// --- Plats ---------------------------------------------------------------------------

export async function createDish(orgSlug: string, input: unknown): Promise<CreateResult> {
  return handle(orgSlug, "manager", createDishSchema, input, async (ctx, data) => ({
    id: await repository.createDish(ctx, data),
  })) as Promise<CreateResult>;
}

export async function updateDish(orgSlug: string, input: unknown): Promise<MutationResult> {
  return handle(orgSlug, "manager", updateDishSchema, input, (ctx, data) =>
    repository.updateDish(ctx, data),
  ) as Promise<MutationResult>;
}

export async function deleteDish(orgSlug: string, input: unknown): Promise<MutationResult> {
  return handle(orgSlug, "manager", deleteDishSchema, input, (ctx, data) =>
    repository.deleteDish(ctx, data.dishId),
  ) as Promise<MutationResult>;
}

/** Plat disponible / épuisé : ouvert au staff (rôle minimum), contrairement au reste. */
export async function setDishAvailability(
  orgSlug: string,
  input: unknown,
): Promise<MutationResult> {
  return handle(orgSlug, "staff", setDishAvailabilitySchema, input, (ctx, data) =>
    repository.setDishAvailability(ctx, data.dishId, data.isAvailable),
  ) as Promise<MutationResult>;
}

export async function reorderDishes(orgSlug: string, input: unknown): Promise<ReorderResult> {
  return handle(
    orgSlug,
    "manager",
    reorderDishesSchema,
    input,
    async (ctx, data) =>
      (await repository.reorderDishes(ctx, data.categoryId, data.orderedIds)) && undefined,
  ) as Promise<ReorderResult>;
}
