import { contentTypeFor } from "./content-type";

/**
 * Réponses HTTP des routes qui servent des fichiers stockés (/api/files, images du menu public).
 * Un seul endroit pour les en-têtes de sécurité : jamais d'interprétation du contenu par le
 * navigateur, jamais d'exécution de script.
 */
const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  // Un fichier ouvert directement ne peut ni exécuter de script ni charger de ressource.
  "Content-Security-Policy": "default-src 'none'; sandbox",
  "Cross-Origin-Resource-Policy": "same-origin",
} as const;

/** Cache public court : le restaurant peut être dépublié ou le plat retiré. */
export const PUBLIC_FILE_CACHE_CONTROL = "public, max-age=300, must-revalidate";

/** Erreur JSON, jamais mise en cache. */
export function fileErrorResponse(status: 400 | 401 | 404, error: string): Response {
  return Response.json(
    { error },
    { status, headers: { ...SECURITY_HEADERS, "Cache-Control": "no-store" } },
  );
}

/**
 * Fichier stocké sous `key` : Content-Type d'après l'extension (liste fermée, sinon
 * téléchargement en application/octet-stream), cache public court ou privé sans stockage.
 */
export function fileResponse(
  key: string,
  data: Uint8Array,
  { isPublic }: { isPublic: boolean },
): Response {
  const { contentType, inline } = contentTypeFor(key);
  const fileName = key.slice(key.lastIndexOf("/") + 1);
  return new Response(new Blob([data as Uint8Array<ArrayBuffer>]), {
    headers: {
      ...SECURITY_HEADERS,
      "Content-Type": contentType,
      "Content-Length": String(data.byteLength),
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${fileName}"`,
      "Cache-Control": isPublic ? PUBLIC_FILE_CACHE_CONTROL : "private, no-store",
      ...(isPublic ? {} : { Vary: "Cookie" }),
    },
  });
}
