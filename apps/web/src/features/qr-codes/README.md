# qr-codes

QR codes d'un restaurant (un par table, ou général) qui pointent vers le menu public (issue #11). Schéma : `src/lib/db/schema/qr-codes.ts` (migration `0002_qr_codes`).

## URL encodée

```
{NEXT_PUBLIC_APP_URL}/{locale}/m/{slug}?qr={qrCodeId}
```

- `locale` : langue par défaut du restaurant (`restaurants.default_locale`), sinon `fr`.
- `slug` : slug du restaurant de **la même organisation** que le QR.
- `qr` : id du QR code, pour les statistiques de scan (#13).
- **Rien n'est stocké** : ni l'URL ni l'image. Elles sont régénérées à chaque demande, donc un changement de domaine ou de slug est pris en compte sans migration. Attention : les QR déjà imprimés pointent, eux, toujours vers l'ancienne URL.

## API publique (`@/features/qr-codes`)

### Lectures (Server Components) — tout membre de l'organisation

| Fonction                                    | Retour                                                               |
| ------------------------------------------- | -------------------------------------------------------------------- |
| `listQrCodes(orgSlug, restaurantId)`        | `QrCode[]` (actifs **et** désactivés), du plus ancien au plus récent |
| `getQrCodeImage(orgSlug, qrCodeId, format)` | `QrCodeImage` : `{ format, contentType, body, url, fileName }`       |

- `format` : `"svg"` pour l'**impression** (vectoriel, net à toute taille), `"png"` pour le **téléchargement** (1024 px). Correction d'erreur **M** (~15 %), marge de 4 modules.
- `QrCode` : `{ id, organizationId, restaurantId, label, isActive, createdAt, updatedAt }` (`label` peut être `null`).
- Elles lèvent `UnauthenticatedError` (401), `ForbiddenError` (403, pas membre) ou `NotFoundError` (404, id inexistant, mal formé ou d'une autre organisation).

### Actions (`"use server"`) — `action(orgSlug, input)`, rôle **manager** minimum

| Action         | Entrée                                                     | Succès   |
| -------------- | ---------------------------------------------------------- | -------- |
| `createQrCode` | `{ restaurantId, label? }`                                 | `{ id }` |
| `updateQrCode` | `{ qrCodeId, label?, isActive? }` (`label: null` l'efface) | —        |
| `deleteQrCode` | `{ qrCodeId }`                                             | —        |

- `label` : texte trimé, 1 à 120 caractères (« Table 4 », « Terrasse »). Sans libellé : QR général.
- **Désactiver plutôt que supprimer** : un QR désactivé (`isActive: false`) reste en base, dans la liste et téléchargeable (historique, statistiques). La suppression est définitive.
- Une mise à jour sans aucun champ à modifier renvoie `INVALID_INPUT`.

**Codes d'erreur** : `INVALID_INPUT` (avec `fieldErrors`), `UNAUTHENTICATED`, `FORBIDDEN` (pas membre ou rôle insuffisant : le staff ne peut que lire et télécharger), `NOT_FOUND` (QR ou restaurant absent ou d'une autre organisation).

### Téléchargement : `GET /api/qr-codes/{id}?format=svg|png`

- `format` facultatif (`svg` par défaut) ; autre valeur : 400.
- Réservé aux membres de l'organisation du QR (session, puis `requireTenant`) : sans session 401, QR inconnu ou d'une autre organisation 404.
- Réponse : `Content-Disposition: attachment; filename="qr-{slug}-{id}.{format}"`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`.

## Sécurité

- Ordre imposé dans chaque action (`tenantAction`, `src/lib/tenant-action.ts`) : `requireTenant(orgSlug, "manager")` → Zod → repository.
- Le repository relit le restaurant (`assertRestaurantInTenant`) ou le QR (`tenantWhere`) avant d'écrire ; la clé étrangère composite `(restaurant_id, organization_id)` refuse en plus tout QR rattaché au restaurant d'une autre organisation.
- La route n'a que l'id du QR : l'organisation est cherchée **uniquement parmi celles dont l'utilisateur connecté est membre** (`findQrCodeOrganizationSlugForUser`), puis `requireTenant` s'applique.
- Tests : `tests/qr-codes.test.ts` (CRUD, rôles, URL encodée, QR désactivé, route, isolation A/B).
