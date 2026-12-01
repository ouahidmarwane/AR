import { boolean, foreignKey, index, mysqlTable, timestamp, varchar } from "drizzle-orm/mysql-core";

import { organization } from "./auth";
import { restaurants } from "./restaurants";

/**
 * QR codes d'un restaurant (un par table, ou général).
 *
 * Un QR encode l'URL publique du menu : {NEXT_PUBLIC_APP_URL}/{locale}/m/{slug}?qr={id}.
 * Ni l'URL ni l'image ne sont stockées : elles sont régénérées à la volée (le slug ou le
 * domaine peuvent changer). L'id du QR servira aux statistiques de scan (#13).
 *
 * Isolation multi-tenant : organization_id NOT NULL indexé, et clé étrangère COMPOSITE
 * (restaurant_id, organization_id) → restaurants(id, organization_id), comme menus :
 * MySQL refuse un QR rattaché au restaurant d'une autre organisation.
 */
export const qrCodes = mysqlTable(
  "qr_codes",
  {
    id: varchar("id", { length: 36 })
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    organizationId: varchar("organization_id", { length: 36 })
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    restaurantId: varchar("restaurant_id", { length: 36 }).notNull(),
    /** Libellé affiché au restaurateur (« Table 4 », « Terrasse »...), facultatif. */
    label: varchar("label", { length: 120 }),
    /** Un QR désactivé est conservé (historique, statistiques) mais n'est plus proposé. */
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { fsp: 3 }).notNull().defaultNow(),
    // Mis à jour par Drizzle ($onUpdate) : MySQL refuse ON UPDATE CURRENT_TIMESTAMP
    // sur un timestamp(3) avec DEFAULT (now()).
    updatedAt: timestamp("updated_at", { fsp: 3 })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("qr_codes_organization_id_idx").on(table.organizationId),
    // Sert la clé étrangère composite et la liste des QR d'un restaurant.
    index("qr_codes_restaurant_idx").on(table.restaurantId, table.organizationId),
    foreignKey({
      name: "qr_codes_restaurant_fk",
      columns: [table.restaurantId, table.organizationId],
      foreignColumns: [restaurants.id, restaurants.organizationId],
    }).onDelete("cascade"),
  ],
);

export type QrCode = typeof qrCodes.$inferSelect;
export type NewQrCode = typeof qrCodes.$inferInsert;
