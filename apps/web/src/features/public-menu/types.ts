import type { LocalizedText } from "@/lib/db/schema/menu";

/**
 * Contrat du menu public (QR code), consulté sans session.
 * UNIQUEMENT des champs publics, construits champ par champ par le repository :
 * jamais d'organization_id, de dates, de position, d'is_published / is_active ni de clé de
 * stockage. Voir README.md du module.
 */

export type PublicRestaurant = {
  name: string;
  slug: string;
  /** Code ISO 4217 (MAD, EUR...) : devise de tous les prix. */
  currency: string;
  /** Langue de repli des textes LocalizedText. */
  defaultLocale: string;
  /** Langues proposées par le restaurant. */
  enabledLocales: string[];
};

export type PublicDish = {
  id: string;
  name: LocalizedText;
  description: LocalizedText | null;
  /** Prix en centimes dans la devise du restaurant (4500 = 45,00 MAD). */
  priceCents: number;
  /** false = plat épuisé : l'afficher grisé avec la mention « épuisé » (non commandable). */
  isAvailable: boolean;
  /** URL publique de la photo (/api/public-menu/{slug}/dishes/{id}/image) ou null. */
  imageUrl: string | null;
};

export type PublicCategory = {
  id: string;
  name: LocalizedText;
  description: LocalizedText | null;
  /** Tous les plats (disponibles et épuisés), triés ; jamais vide (catégorie sans plat omise). */
  dishes: PublicDish[];
};

export type PublicMenuSection = {
  id: string;
  name: LocalizedText;
  /** Catégories triées ; jamais vide (un menu sans aucun plat est omis). */
  categories: PublicCategory[];
};

export type PublicMenu = {
  restaurant: PublicRestaurant;
  /** Menus actifs, triés. */
  menus: PublicMenuSection[];
};
