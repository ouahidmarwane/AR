# public-menu

Menu public consulté par les clients via QR code (`/[locale]/m/[slug]`), **sans session**.
C'est la seule exception à la règle du `TenantContext` (voir [docs/security.md](../../../../../docs/security.md), § 5) : lecture seule, par slug, restaurants publiés, champs publics explicitement listés.

## API publique (`@/features/public-menu`)

| Fonction                           | Retour                    | Usage                                                                      |
| ---------------------------------- | ------------------------- | -------------------------------------------------------------------------- |
| `getPublicMenu(slug)`              | `PublicMenu \| null`      | Server Components de la page publique                                      |
| `getPublicDishImage(slug, dishId)` | clé de stockage `\| null` | Serveur uniquement : route `/api/public-menu/[slug]/dishes/[dishId]/image` |

`getPublicMenu` renvoie `null` (→ `notFound()`) si le slug est invalide, inconnu, ou si le restaurant n'est **pas publié** : même réponse dans tous les cas. Aucune action serveur : module en lecture seule.

## Contrat `PublicMenu` (forme exacte)

```ts
type LocalizedText = { fr?: string; ar?: string; en?: string };

type PublicMenu = {
  restaurant: {
    name: string;
    slug: string;
    currency: string; // ISO 4217 (MAD, EUR...), devise de tous les prix
    defaultLocale: string; // langue de repli des LocalizedText
    enabledLocales: string[]; // langues proposées
  };
  menus: {
    id: string;
    name: LocalizedText;
    categories: {
      id: string;
      name: LocalizedText;
      description: LocalizedText | null;
      dishes: {
        id: string;
        name: LocalizedText;
        description: LocalizedText | null;
        priceCents: number; // centimes : 4500 = 45,00 dans la devise du restaurant
        isAvailable: boolean; // false = épuisé
        imageUrl: string | null; // /api/public-menu/{slug}/dishes/{id}/image
      }[];
    }[];
  }[];
};
```

Ce sont les **seules** clés renvoyées (vérifié par `tests/public-menu.test.ts`) : jamais d'`organization_id`, de dates, de `position`, d'`is_published` / `is_active`, ni de clé de stockage.

## Règles d'affichage

- **Ordre** : menus, catégories et plats arrivent déjà triés par `position` (puis par id) : les afficher dans l'ordre reçu.
- **Menus inactifs** : jamais renvoyés.
- **Plats épuisés** : renvoyés avec `isAvailable: false`. Les afficher **grisés avec la mention « épuisé »** (non commandables), à leur place dans la catégorie.
- **Catégories et menus vides** : une catégorie sans aucun plat est omise, ainsi qu'un menu sans catégorie à afficher. Les tableaux `categories` et `dishes` ne sont donc jamais vides.
- **Textes** : `LocalizedText` peut ne pas avoir la langue courante. Prendre la langue de l'interface, sinon `restaurant.defaultLocale`, sinon la première valeur présente.
- **Photos** : `imageUrl` est `null` si le plat n'a pas de photo publique. L'URL ne contient ni `organization_id` ni clé de stockage. La route sert l'image d'un plat disponible **ou épuisé** d'un menu actif d'un restaurant publié, si sa clé est rangée sous `{organizationId}/{restaurantId}/public/...` de ce restaurant ; sinon 404. Cache public de 5 minutes.

## Cache

TODO(cache) : le projet n'a pas encore de pattern `"use cache"` / `cacheTag`. Quand il en aura un, mettre en cache `getPublicMenu(slug)` avec un tag par slug, invalidé par les actions de `features/menu` et la publication du restaurant. Ne pas l'ajouter sans ce mécanisme d'invalidation (un plat épuisé doit apparaître rapidement).
