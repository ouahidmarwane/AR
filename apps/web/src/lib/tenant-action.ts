import type { z } from "zod";

import { appErrorCode, fail, invalidInput, type ActionResult } from "@/lib/actions";
import { requireTenant, type Role, type TenantContext } from "@/lib/db/tenant";

/**
 * Squelette commun des server actions d'un espace organisation (serveur uniquement) :
 *   requireTenant(orgSlug, rôle) → validation Zod → handler (repository).
 * L'ordre est imposé : aucune entrée n'est lue avant le contrôle d'appartenance et de rôle.
 * Les erreurs attendues (401, 403, 404) deviennent des codes d'action ; toute autre erreur
 * est relancée (error boundary de Next.js).
 */
export async function tenantAction<S extends z.ZodType, T, E extends string>(
  orgSlug: string,
  minRole: Role,
  schema: S,
  input: unknown,
  handler: (ctx: TenantContext, data: z.output<S>) => Promise<ActionResult<T, E>>,
): Promise<ActionResult<T, E | string>> {
  try {
    const ctx = await requireTenant(orgSlug, minRole);
    const parsed = schema.safeParse(input);
    if (!parsed.success) return invalidInput(parsed.error);
    return await handler(ctx, parsed.data);
  } catch (error) {
    const code = appErrorCode(error);
    if (code) return fail(code);
    throw error;
  }
}
