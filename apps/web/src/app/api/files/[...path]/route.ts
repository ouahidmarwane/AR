import { getStoredFileOwner } from "@/lib/db/files";
import { requireTenant } from "@/lib/db/tenant";
import { ForbiddenError, UnauthenticatedError } from "@/lib/errors";
import { getStorage, parseStorageKey } from "@/lib/storage";
import { fileErrorResponse as errorResponse, fileResponse } from "@/lib/storage/response";

/**
 * Fichiers stockés, servis après contrôle d'accès (voir docs/security.md, section Fichiers).
 *  - clé {organizationId}/{restaurantId}/public/... d'un restaurant PUBLIÉ : accès public ;
 *  - tout autre fichier : requireTenant() sur l'organisation propriétaire (membre, tout rôle).
 * Une organisation ou un fichier inaccessible répond 404, comme un fichier absent : on ne
 * révèle pas son existence.
 */

export async function GET(_request: Request, ctx: RouteContext<"/api/files/[...path]">) {
  // Les segments arrivent décodés (%2e%2e -> ..) : la validation porte sur la clé décodée.
  const key = (await ctx.params).path.join("/");

  let parsed: ReturnType<typeof parseStorageKey>;
  try {
    parsed = parseStorageKey(key);
  } catch {
    return errorResponse(400, "Chemin de fichier invalide");
  }

  const owner = await getStoredFileOwner(parsed.organizationId, parsed.restaurantId);
  if (!owner) return errorResponse(404, "Fichier introuvable");

  const isPublic = parsed.isPublic && owner.isPublished;
  if (!isPublic) {
    try {
      await requireTenant(owner.orgSlug);
    } catch (error) {
      if (error instanceof UnauthenticatedError) {
        return errorResponse(401, "Authentification requise");
      }
      if (error instanceof ForbiddenError) return errorResponse(404, "Fichier introuvable");
      throw error;
    }
  }

  const data = await getStorage().get(key);
  if (!data) return errorResponse(404, "Fichier introuvable");

  return fileResponse(key, data, { isPublic });
}
