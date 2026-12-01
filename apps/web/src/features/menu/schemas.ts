/**
 * Schémas Zod des entrées du module menu (actions serveur).
 * Aucun organizationId ici : il vient toujours de requireTenant(), jamais du client.
 */
import { z } from "zod";

import {
  hasChanges,
  localizedDescriptionSchema,
  localizedNameSchema,
  NO_CHANGES,
  priceCentsSchema,
} from "@/lib/validation";

/** Identifiant (UUID) reçu du client : toujours relu avec tenantWhere() avant usage. */
export const menuEntityIdSchema = z.uuid();

/** Nombre maximal d'éléments réordonnés en une fois (menus, catégories ou plats d'un parent). */
export const REORDER_MAX_ITEMS = 500;

/**
 * Nouvel ordre d'affichage : la liste COMPLÈTE des enfants du parent, sans doublon.
 * Le repository vérifie qu'elle correspond exactement aux enfants existants.
 */
const orderedIdsSchema = z
  .array(menuEntityIdSchema)
  .min(1)
  .max(REORDER_MAX_ITEMS)
  .refine((ids) => new Set(ids).size === ids.length, { message: "identifiants en double" });

/** Description facultative : `null` l'efface. */
const optionalDescriptionSchema = localizedDescriptionSchema.nullable().optional();

// --- Menus ---------------------------------------------------------------------------

export const createMenuSchema = z.object({
  restaurantId: menuEntityIdSchema,
  name: localizedNameSchema,
  isActive: z.boolean().optional(),
});

export const updateMenuSchema = z
  .object({
    menuId: menuEntityIdSchema,
    name: localizedNameSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .refine(hasChanges, NO_CHANGES);

export const deleteMenuSchema = z.object({ menuId: menuEntityIdSchema });

export const reorderMenusSchema = z.object({
  restaurantId: menuEntityIdSchema,
  orderedIds: orderedIdsSchema,
});

// --- Catégories ----------------------------------------------------------------------

export const createCategorySchema = z.object({
  menuId: menuEntityIdSchema,
  name: localizedNameSchema,
  description: optionalDescriptionSchema,
});

export const updateCategorySchema = z
  .object({
    categoryId: menuEntityIdSchema,
    name: localizedNameSchema.optional(),
    description: optionalDescriptionSchema,
  })
  .refine(hasChanges, NO_CHANGES);

export const deleteCategorySchema = z.object({ categoryId: menuEntityIdSchema });

export const reorderCategoriesSchema = z.object({
  menuId: menuEntityIdSchema,
  orderedIds: orderedIdsSchema,
});

// --- Plats ---------------------------------------------------------------------------

export const createDishSchema = z.object({
  categoryId: menuEntityIdSchema,
  name: localizedNameSchema,
  description: optionalDescriptionSchema,
  priceCents: priceCentsSchema,
  isAvailable: z.boolean().optional(),
});

export const updateDishSchema = z
  .object({
    dishId: menuEntityIdSchema,
    name: localizedNameSchema.optional(),
    description: optionalDescriptionSchema,
    priceCents: priceCentsSchema.optional(),
    isAvailable: z.boolean().optional(),
  })
  .refine(hasChanges, NO_CHANGES);

export const deleteDishSchema = z.object({ dishId: menuEntityIdSchema });

export const setDishAvailabilitySchema = z.object({
  dishId: menuEntityIdSchema,
  isAvailable: z.boolean(),
});

export const reorderDishesSchema = z.object({
  categoryId: menuEntityIdSchema,
  orderedIds: orderedIdsSchema,
});

export type CreateMenuInput = z.infer<typeof createMenuSchema>;
export type UpdateMenuInput = z.infer<typeof updateMenuSchema>;
export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
export type CreateDishInput = z.infer<typeof createDishSchema>;
export type UpdateDishInput = z.infer<typeof updateDishSchema>;
