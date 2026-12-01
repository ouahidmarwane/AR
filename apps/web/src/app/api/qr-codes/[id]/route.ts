import { getQrCodeDownload, qrCodeFormatSchema } from "@/features/qr-codes";
import { ForbiddenError, NotFoundError, UnauthenticatedError } from "@/lib/errors";

/**
 * Téléchargement d'un QR code : GET /api/qr-codes/{id}?format=svg|png (svg par défaut).
 * Réservé aux membres de l'organisation du QR (session + requireTenant). Un QR d'une autre
 * organisation répond 404, comme un QR inexistant.
 */

/** En-têtes communs : pas d'interprétation du contenu, jamais en cache partagé. */
const BASE_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; sandbox",
  "Cache-Control": "private, no-store",
  Vary: "Cookie",
} as const;

function errorResponse(status: 400 | 401 | 404, error: string): Response {
  return Response.json({ error }, { status, headers: BASE_HEADERS });
}

export async function GET(request: Request, ctx: RouteContext<"/api/qr-codes/[id]">) {
  const { id } = await ctx.params;
  const format = qrCodeFormatSchema.safeParse(
    new URL(request.url).searchParams.get("format") ?? "svg",
  );
  if (!format.success) return errorResponse(400, "Format invalide (svg ou png)");

  try {
    const image = await getQrCodeDownload(id, format.data);
    const body =
      typeof image.body === "string"
        ? image.body
        : new Blob([image.body as Uint8Array<ArrayBuffer>]);
    return new Response(body, {
      headers: {
        ...BASE_HEADERS,
        "Content-Type": image.contentType,
        "Content-Disposition": `attachment; filename="${image.fileName}"`,
      },
    });
  } catch (error) {
    if (error instanceof UnauthenticatedError)
      return errorResponse(401, "Authentification requise");
    if (error instanceof ForbiddenError || error instanceof NotFoundError) {
      return errorResponse(404, "QR code introuvable");
    }
    throw error;
  }
}
