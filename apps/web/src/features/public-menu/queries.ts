/**
 * Lectures du menu public (sans session). Les entrées viennent de l'URL : elles sont validées
 * avant tout accès à la base ; une entrée invalide donne le même résultat qu'un menu absent.
 * TODO(cache) : voir README.md (aucun pattern "use cache" dans le projet pour l'instant).
 */
import { getPublicDishImageKey, getPublicMenuBySlug } from "./repository";
import { dishIdSchema, restaurantSlugSchema } from "./schemas";
import type { PublicMenu } from "./types";

/** Menu public d'un restaurant publié ; null si slug invalide, inconnu ou non publié. */
export async function getPublicMenu(slug: string): Promise<PublicMenu | null> {
  const parsed = restaurantSlugSchema.safeParse(slug);
  return parsed.success ? getPublicMenuBySlug(parsed.data) : null;
}

/**
 * Clé de stockage de la photo publique d'un plat visible ; null sinon.
 * Serveur uniquement (route /api/public-menu/[slug]/dishes/[dishId]/image).
 */
export async function getPublicDishImage(slug: string, dishId: string): Promise<string | null> {
  const parsedSlug = restaurantSlugSchema.safeParse(slug);
  const parsedDishId = dishIdSchema.safeParse(dishId);
  if (!parsedSlug.success || !parsedDishId.success) return null;
  return getPublicDishImageKey(parsedSlug.data, parsedDishId.data);
}
