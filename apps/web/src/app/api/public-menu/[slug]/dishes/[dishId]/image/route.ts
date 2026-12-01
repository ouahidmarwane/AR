import { getPublicDishImage } from "@/features/public-menu";
import { contentTypeFor, getStorage } from "@/lib/storage";
import { fileErrorResponse, fileResponse } from "@/lib/storage/response";

/**
 * Photo d'un plat du menu public, sans session ni organization_id dans l'URL.
 * Servie si le restaurant est publié, le menu actif (plat disponible ou épuisé) et la clé
 * rangée sous {organizationId}/{restaurantId}/public/... de ce restaurant (voir le repository
 * de features/public-menu). Tout autre cas : 404, sans révéler pourquoi.
 */
export async function GET(
  _request: Request,
  ctx: RouteContext<"/api/public-menu/[slug]/dishes/[dishId]/image">,
) {
  const { slug, dishId } = await ctx.params;
  const key = await getPublicDishImage(slug, dishId);
  // Uniquement des images (Content-Type de la liste fermée commençant par image/).
  if (!key || !contentTypeFor(key).contentType.startsWith("image/")) {
    return fileErrorResponse(404, "Image introuvable");
  }

  const data = await getStorage().get(key);
  if (!data) return fileErrorResponse(404, "Image introuvable");
  return fileResponse(key, data, { isPublic: true });
}
