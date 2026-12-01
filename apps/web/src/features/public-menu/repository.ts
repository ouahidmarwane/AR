/**
 * EXCEPTION DOCUMENTÉE à la règle "TenantContext obligatoire" (docs/security.md, § 5).
 *
 * Le menu public est consulté sans compte (QR code) : il n'y a ni session ni organisation.
 * Pour rester sûr, ce repository est volontairement limité :
 *  - LECTURE SEULE : aucune fonction d'écriture ne doit être ajoutée ici ;
 *  - accès uniquement par slug public, restaurants publiés (is_published = true) ;
 *  - menus actifs uniquement ; TOUS leurs plats, disponibles ou épuisés (isAvailable: false,
 *    affichés grisés « épuisé » : décision produit, issue #8) ;
 *  - jointures par clés ET organisation (menu → restaurant, catégorie → menu, plat → catégorie) :
 *    deux organisations ne peuvent jamais se mélanger ;
 *  - sélection explicite des champs, puis objets PUBLICS construits champ par champ : jamais
 *    d'organization_id, de date, de position, de drapeau interne ni de clé de stockage.
 */
import { and, asc, eq, type SQL } from "drizzle-orm";

import { db } from "@/lib/db/client";
import { categories, dishes, menus, restaurants } from "@/lib/db/schema";
import { parseStorageKey } from "@/lib/storage/keys";

import type { PublicCategory, PublicMenu, PublicMenuSection, PublicRestaurant } from "./types";

/** Restaurant publié : champs publics + id/organisation, utilisés seulement pour les jointures. */
type PublishedRestaurant = { id: string; organizationId: string; publicFields: PublicRestaurant };

async function findPublishedRestaurant(slug: string): Promise<PublishedRestaurant | null> {
  const rows = await db
    .select({
      id: restaurants.id,
      organizationId: restaurants.organizationId,
      name: restaurants.name,
      slug: restaurants.slug,
      currency: restaurants.currency,
      defaultLocale: restaurants.defaultLocale,
      enabledLocales: restaurants.enabledLocales,
    })
    .from(restaurants)
    .where(and(eq(restaurants.slug, slug), eq(restaurants.isPublished, true)))
    .limit(1);

  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id,
    organizationId: row.organizationId,
    publicFields: {
      name: row.name,
      slug: row.slug,
      currency: row.currency,
      defaultLocale: row.defaultLocale,
      enabledLocales: [...row.enabledLocales],
    },
  };
}

/**
 * Plats VISIBLES d'un restaurant publié (menus actifs ; plats disponibles ET épuisés), avec
 * leur catégorie et leur menu, dans l'ordre d'affichage. Les jointures internes omettent
 * d'elles-mêmes les catégories sans plat et les menus sans catégorie.
 * Seule requête de lecture des plats : partagée par le menu et par les images.
 */
function selectVisibleDishes(restaurant: PublishedRestaurant, extraCondition?: SQL) {
  return db
    .select({
      menuId: menus.id,
      menuName: menus.name,
      categoryId: categories.id,
      categoryName: categories.name,
      categoryDescription: categories.description,
      dishId: dishes.id,
      dishName: dishes.name,
      dishDescription: dishes.description,
      priceCents: dishes.priceCents,
      isAvailable: dishes.isAvailable,
      imageKey: dishes.imageKey,
    })
    .from(menus)
    .innerJoin(
      categories,
      and(eq(categories.menuId, menus.id), eq(categories.organizationId, menus.organizationId)),
    )
    .innerJoin(
      dishes,
      and(
        eq(dishes.categoryId, categories.id),
        eq(dishes.organizationId, categories.organizationId),
      ),
    )
    .where(
      and(
        eq(menus.restaurantId, restaurant.id),
        eq(menus.organizationId, restaurant.organizationId),
        eq(menus.isActive, true),
        extraCondition,
      ),
    )
    .orderBy(
      // L'id départage les positions égales : ordre stable d'une requête à l'autre.
      asc(menus.position),
      asc(menus.id),
      asc(categories.position),
      asc(categories.id),
      asc(dishes.position),
      asc(dishes.id),
    );
}

/**
 * Clé de photo servable publiquement : clé valide, rangée sous
 * {organizationId}/{restaurantId}/public/... de CE restaurant. Toute autre clé (fichier privé,
 * autre restaurant, autre organisation) n'est jamais servie.
 */
function isPublicImageKey(key: string | null, restaurant: PublishedRestaurant): key is string {
  if (!key) return false;
  try {
    const parsed = parseStorageKey(key);
    return (
      parsed.isPublic &&
      parsed.organizationId === restaurant.organizationId &&
      parsed.restaurantId === restaurant.id
    );
  } catch {
    return false;
  }
}

/** URL publique de la photo d'un plat (sans organization_id ni clé de stockage). */
export function publicDishImageUrl(slug: string, dishId: string): string {
  return `/api/public-menu/${encodeURIComponent(slug)}/dishes/${encodeURIComponent(dishId)}/image`;
}

/**
 * Menu public complet d'un restaurant par slug.
 * @returns null si le restaurant n'existe pas OU n'est pas publié (même réponse).
 */
export async function getPublicMenuBySlug(slug: string): Promise<PublicMenu | null> {
  const restaurant = await findPublishedRestaurant(slug);
  if (!restaurant) return null;

  const rows = await selectVisibleDishes(restaurant);

  // Lignes triées : un nouveau menu / une nouvelle catégorie commence quand l'id change.
  const sections: PublicMenuSection[] = [];
  let section: PublicMenuSection | undefined;
  let category: PublicCategory | undefined;
  for (const row of rows) {
    if (section?.id !== row.menuId) {
      section = { id: row.menuId, name: row.menuName, categories: [] };
      sections.push(section);
      category = undefined;
    }
    if (category?.id !== row.categoryId) {
      category = {
        id: row.categoryId,
        name: row.categoryName,
        description: row.categoryDescription ?? null,
        dishes: [],
      };
      section.categories.push(category);
    }
    category.dishes.push({
      id: row.dishId,
      name: row.dishName,
      description: row.dishDescription ?? null,
      priceCents: row.priceCents,
      isAvailable: row.isAvailable,
      imageUrl: isPublicImageKey(row.imageKey, restaurant)
        ? publicDishImageUrl(restaurant.publicFields.slug, row.dishId)
        : null,
    });
  }

  return { restaurant: restaurant.publicFields, menus: sections };
}

/**
 * Clé de stockage de la photo d'un plat VISIBLE (restaurant publié, menu actif ; plat
 * disponible OU épuisé) dont la photo est publique. Usage serveur uniquement (route de l'image) :
 * la clé n'est jamais envoyée au navigateur.
 */
export async function getPublicDishImageKey(slug: string, dishId: string): Promise<string | null> {
  const restaurant = await findPublishedRestaurant(slug);
  if (!restaurant) return null;

  const [row] = await selectVisibleDishes(restaurant, eq(dishes.id, dishId)).limit(1);
  return row && isPublicImageKey(row.imageKey, restaurant) ? row.imageKey : null;
}
