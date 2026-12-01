import { z } from "zod";

import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/lib/auth/constants";
import { ORG_ROLES } from "@/lib/auth/permissions";
import type { LocalizedText } from "@/lib/db/schema/menu";

/**
 * Schémas Zod élémentaires partagés par plusieurs modules (auth, organizations).
 * Utilisables côté client et serveur : aucun import serveur ici.
 */

export const emailSchema = z.email().trim().toLowerCase().max(255);

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `au moins ${PASSWORD_MIN_LENGTH} caractères`)
  .max(PASSWORD_MAX_LENGTH);

export const personNameSchema = z.string().trim().min(1).max(255);

export const organizationNameSchema = z.string().trim().min(2).max(120);

/** Slug d'organisation : utilisé dans les URL (/[locale]/app/[slug]). */
export const organizationSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(48)
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "lettres minuscules, chiffres et tirets uniquement (pas de tiret au début ni à la fin)",
  );

/** Rôle d'organisation obligatoire : owner | manager | staff. */
export const orgRoleSchema = z.enum(ORG_ROLES);

export const localeSchema = z.enum(["fr", "ar", "en"]).default("fr");

/** Longueurs maximales des textes traduisibles du menu (par langue). */
export const LOCALIZED_NAME_MAX = 120;
export const LOCALIZED_DESCRIPTION_MAX = 1000;

/**
 * Texte traduisible { fr?, ar?, en? } (colonnes JSON du menu, type LocalizedText du schéma).
 * - langues inconnues refusées (strict) ;
 * - chaque valeur est trimée, une valeur vide est retirée ;
 * - au moins une langue doit rester renseignée.
 */
export function localizedTextSchema(maxLength: number) {
  const value = z.string().trim().max(maxLength).optional();
  return z
    .strictObject({ fr: value, ar: value, en: value })
    .transform((text) => {
      const entries = Object.entries(text).filter(
        (entry): entry is [keyof typeof text, string] =>
          typeof entry[1] === "string" && entry[1] !== "",
      );
      return Object.fromEntries(entries) as LocalizedText;
    })
    .refine((text) => Object.keys(text).length > 0, {
      message: "au moins une langue est obligatoire",
    });
}

export const localizedNameSchema = localizedTextSchema(LOCALIZED_NAME_MAX);
export const localizedDescriptionSchema = localizedTextSchema(LOCALIZED_DESCRIPTION_MAX);

/** Prix en centimes : entier positif ou nul, plafonné à 1 000 000,00. */
export const priceCentsSchema = z.number().int().min(0).max(100_000_000);

/** Position d'affichage dans le parent. */
export const positionSchema = z.number().int().min(0).max(10_000);

/**
 * Une mise à jour doit modifier au moins un champ en plus des identifiants (clés en `...Id`).
 * Usage : `z.object({...}).refine(hasChanges, NO_CHANGES)`.
 */
export function hasChanges(input: Record<string, unknown>): boolean {
  return Object.entries(input).some(([key, value]) => !key.endsWith("Id") && value !== undefined);
}
export const NO_CHANGES = { message: "aucun champ à modifier" };
