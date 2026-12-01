import { z } from "zod";

import { restaurantSlugSchema } from "@/lib/validation";

export { restaurantSlugSchema };

/** Identifiant de plat (UUID généré par la base, 36 caractères). */
export const dishIdSchema = z.uuid();
