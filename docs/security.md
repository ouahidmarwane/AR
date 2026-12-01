# Sécurité : isolation entre organisations

## Pourquoi l'isolation est dans le code

La base MySQL (hébergement Hostinger) n'offre **aucune sécurité au niveau des lignes** : l'application se connecte avec un seul utilisateur MySQL qui voit toutes les données de toutes les organisations. Une requête qui oublie un filtre `organization_id` exposerait les données d'un client à un autre.

L'isolation est donc garantie par le code, de façon **centralisée** (`apps/web/src/lib/db/tenant.ts`) et **difficile à contourner par erreur** (règles ESLint, conventions de signature, tests obligatoires, relecture).

## Les règles

### 1. L'`organizationId` vient toujours de la session

- Le `TenantContext` (`organizationId`, `userId`, `role`) n'est construit **que** par `requireTenant(orgSlug, minRole)`.
- `requireTenant` lit la session Better Auth côté serveur, vérifie dans la table `member` que l'utilisateur appartient à l'organisation et a le rôle minimum (`owner > manager > staff`), sinon lève une erreur 401/403.
- Le slug de l'URL (`/[locale]/app/[org]`) sert seulement à **choisir** l'organisation ; l'appartenance est toujours vérifiée en base.
- **Jamais** d'`organizationId` lu depuis un formulaire, un paramètre, un header ou un body.
- Back-office : `requireSuperAdmin()` (champ `user.is_super_admin`, relu en base, non modifiable par l'utilisateur).

### Rôles d'organisation

Les seuls rôles d'organisation valides sont **`owner`, `manager`, `staff`** (`ORG_ROLES`, `src/lib/auth/permissions.ts`).

- **Créateur** : le créateur d'une organisation reçoit le rôle `owner` (option `creatorRole` du plugin organization) et passe donc `requireTenant(orgSlug, "owner")`.
- **Rôle obligatoire et limité** : par défaut, Better Auth accepte aussi ses rôles intégrés (`member`, `admin`) et donne `member` quand aucun rôle n'est fourni. Les hooks `beforeCreateInvitation`, `beforeAddMember` et `beforeUpdateMemberRole` (`src/lib/auth/server.ts`) **rejettent avec une erreur 400** tout rôle absent, vide, `member`, `admin` ou toute autre valeur, y compris dans une liste (`"owner,member"`). Il faut donc toujours passer un rôle explicite à l'invitation, à l'ajout et au changement de rôle d'un membre.
- **Fail closed** : si une ligne `member` contient malgré tout un rôle hors liste (écriture directe en base, ancienne donnée), `requireTenant()` refuse l'accès (403) : un rôle inconnu ne donne aucun droit.
- Couvert par `apps/web/tests/organization-roles.test.ts` (créateur owner, rejets à l'invitation, à l'ajout et au changement de rôle, rôle hors liste en base).

### Invitations et gestion des membres

Les règles sont appliquées dans `features/organizations/actions.ts` (après `requireTenant()` et lecture de la cible via le repository) **et** par Better Auth (défense en profondeur). Tests : `apps/web/tests/auth-organizations.test.ts`.

| Action                                                              | owner | manager | staff |
| ------------------------------------------------------------------- | ----- | ------- | ----- |
| Inviter un `owner`                                                  | oui   | non     | non   |
| Inviter un `manager` ou un `staff`                                  | oui   | oui     | non   |
| Changer le rôle d'un `manager` / `staff` (vers `manager` / `staff`) | oui   | oui     | non   |
| Nommer un `owner`, modifier ou retirer un `owner`                   | oui   | non     | non   |
| Retirer un `manager` / `staff`                                      | oui   | oui     | non   |

- **Dernier owner** : il ne peut être **ni retiré ni rétrogradé** (`LAST_OWNER`) ; il faut d'abord nommer un autre owner.
- **Invitation** : rôle obligatoire, lien `/[locale]/invitation/[id]` **valable 48 h** ; une invitation expirée, annulée ou déjà traitée est refusée. Réinviter la même adresse remplace l'invitation en attente.
- **Acceptation** : il faut être connecté avec **la même adresse email que l'invitation, et cette adresse doit être vérifiée** (`requireEmailVerificationOnInvitation`). Sans cette vérification, n'importe qui pourrait s'inscrire avec l'adresse d'un invité (sans la posséder) et rejoindre l'organisation à sa place.
- Un id de membre ou d'invitation d'une autre organisation est **introuvable** (`NOT_FOUND`) ; agir sur une organisation dont on n'est pas membre renvoie `FORBIDDEN`.

### Authentification

- **Mot de passe** : 10 caractères minimum (128 maximum), haché par Better Auth (scrypt).
- **Messages génériques** : une connexion échouée renvoie toujours `INVALID_CREDENTIALS`, que l'email existe ou non ; une demande de réinitialisation répond toujours la même chose. _Limite connue_ : l'inscription renvoie `EMAIL_UNAVAILABLE` pour une adresse déjà utilisée (choix d'ergonomie), atténué par le rate limit.
- **Vérification d'email** : envoyée à l'inscription ; la connexion est possible avant vérification (passer `requireEmailVerification: true` dans `src/lib/auth/server.ts` pour l'exiger partout), mais l'acceptation d'une invitation l'exige.
- **Réinitialisation** : lien valable 1 h, à usage unique ; un mot de passe réinitialisé **révoque toutes les sessions**.
- **Déconnexion** : la session est supprimée en base (le cookie seul ne suffit plus).
- **Rate limiting** :
  - requêtes HTTP vers `/api/auth/*` : rate limit intégré de Better Auth (connexion, inscription, réinitialisation, renvoi de vérification) ;
  - server actions : `src/lib/rate-limit.ts` (connexion par IP et par email, inscription, réinitialisation, vérification, invitations), car les appels `auth.api.*` ne passent pas par le rate limit HTTP ;
  - stockage **en mémoire** : valable pour une instance Node unique ; à passer sur un stockage partagé si l'app tourne sur plusieurs instances. L'IP est lue dans `X-Forwarded-For` / `X-Real-IP`, fiables uniquement derrière le proxy de l'hébergeur.
- **Cookies** : `Secure` en production (`useSecureCookies`), `HttpOnly` et `SameSite=Lax` (défauts de Better Auth).
- **Origines de confiance** : `trustedOrigins` = `BETTER_AUTH_URL` et `NEXT_PUBLIC_APP_URL` ; toute autre origine est refusée (403) sur `/api/auth/*`, et les URL de redirection doivent appartenir à ces origines.
- **Emails** : pilote `console` en local (les liens, qui contiennent des jetons, s'affichent dans les logs : **jamais en production**) ; pilote Resend à venir.

### 2. Toutes les requêtes passent par un repository

- Seuls `src/features/*/repository.ts` (et `src/lib/db/**`, `src/lib/auth/server.ts`) peuvent importer `drizzle-orm`, `mysql2` ou `@/lib/db/client`. **ESLint bloque** tout autre import.
- Chaque fonction de repository prend un `TenantContext` en **premier paramètre**.
- Les actions et queries suivent toujours l'ordre : `requireTenant()` → validation Zod → repository.

### 3. `tenantWhere` est obligatoire

- Chaque requête (select, update, delete) sur une table métier inclut `tenantWhere(table, ctx)`, combiné avec `and(...)` aux autres filtres.
- Un id reçu du client n'est **jamais** suffisant seul : `where(and(tenantWhere(t, ctx), eq(t.id, id)))`.
- Les insertions renseignent `organizationId: ctx.organizationId`.
- Une ressource d'une autre organisation est traitée comme **introuvable** (404), pour ne pas révéler son existence.
- `assertSameTenant(row, ctx)` vérifie en plus toute ligne obtenue par un autre chemin (jointure, lecture indirecte).
- **Tables hiérarchiques** (menus → catégories → plats) : l'enfant référence son parent par une clé étrangère **composite** `(parent_id, organization_id) → parent(id, organization_id)`. MySQL refuse alors tout rattachement à un parent d'une autre organisation. C'est un filet de sécurité : le repository doit quand même lire le parent avec `tenantWhere()` avant d'écrire, et répondre 404 s'il est introuvable. Toute nouvelle table enfant (ex. `dish_models`) suit le même modèle.

### 4. Tests d'isolation obligatoires

- Chaque nouvelle fonction de repository a un test dans `apps/web/tests/` qui crée **deux organisations** et vérifie que A ne lit, ne modifie et ne supprime **jamais** les données de B (exemple : `tests/tenant-isolation.test.ts`).
- Ces tests tournent dans la CI sur une vraie base MySQL ; une PR ne peut pas être mergée s'ils échouent.

### 5. Exception : le menu public

- `features/public-menu/repository.ts` est la **seule** exception à la règle du `TenantContext` : le menu est consulté sans compte (QR code).
- Il est limité à de la **lecture seule**, par **slug**, sur les restaurants **publiés**, et ne sélectionne que des **champs publics explicitement listés** (jamais `organization_id`, jamais de `select()` complet).
- Les objets renvoyés (`PublicMenu`, `features/public-menu/types.ts`) sont **construits champ par champ** : jamais d'`organization_id`, de dates, de `position`, d'`is_published` / `is_active`, ni de clé de stockage. Les clés exactes sont vérifiées par `tests/public-menu.test.ts`.
- Seuls les menus **actifs** sont lus. Les plats épuisés sont renvoyés avec `isAvailable: false` (décision produit : affichés « épuisé »).
- Jointures par clé **et** par organisation (menu → restaurant, catégorie → menu, plat → catégorie), en plus des clés étrangères composites du schéma : deux organisations ne se mélangent jamais.
- **Photos** : servies par `/api/public-menu/[slug]/dishes/[dishId]/image`, sans `organization_id` dans l'URL. La clé de stockage est relue côté serveur et doit être sous `{organizationId}/{restaurantId}/public/...` de ce restaurant ; seuls les types `image/*` sont servis.
- Toute nouvelle exception doit être documentée ici et validée en relecture.

### Fichiers

- Les clés de stockage sont toujours `{organizationId}/{restaurantId}/{visibilité}/...`, construites par `tenantStorageKey(ctx, ...)`. Le code métier passe par `getTenantStorage(ctx)`, qui préfixe chaque clé par l'`organizationId` du contexte : une clé visant une autre organisation est rangée sous la sienne et ne peut jamais l'atteindre.
- **Path traversal** : toute clé est refusée si elle contient un octet nul, un antislash, un `%` (segment encodé comme `%2e%2e`), un segment vide, `.`, `..` ou commençant par un point, ou si elle est absolue (`/...`, `C:...`). Le pilote local vérifie en plus, après `path.resolve`, que le chemin reste sous la racine de stockage.
- Les fichiers ne sont jamais servis directement : `/api/files/...` lit via le pilote et vérifie l'accès avant de répondre :
  - `{org}/{restaurant}/public/...` d'un restaurant **publié** : accès public (photos, modèles 3D du menu), `Cache-Control: public, max-age=300` ;
  - tout le reste (dont les imports de menus) : `requireTenant()` sur l'organisation propriétaire, `Cache-Control: private, no-store` ;
  - sans session : 401 ; autre organisation, restaurant incohérent avec la clé ou fichier absent : 404 (existence non révélée) ; clé invalide : 400.
- Réponses : `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, `Content-Type` tiré d'une liste fermée d'extensions. Tout autre type (dont SVG et HTML, qui peuvent exécuter du script) est servi en `application/octet-stream` et en téléchargement.
- **Dossier du pilote local** : hors du dossier de l'app et hors de `public/`. En production, `STORAGE_LOCAL_PATH` est obligatoire et absolu, et ne peut pas être sous la racine du repo ni sous `hbuilds/` (dossiers remplacés à chaque déploiement) : sinon le serveur refuse de démarrer (`src/instrumentation.ts`). Dossiers créés en `0o750`, fichiers en `0o640`, écriture atomique (fichier temporaire puis `rename`).

### Back-office (super admin)

- L'accès à `/[locale]/admin` repose sur `user.is_super_admin`, **relu en base** à chaque requête par `requireSuperAdmin()` (`src/lib/db/tenant.ts`).
- **Pages** : le layout `(admin)/admin/layout.tsx` (`AdminGate`) **et** chaque page appellent `requireAdminAccess(locale)` (`src/features/admin/access.ts`) : un layout ne protège pas seul ses pages, qui s'affichent en parallèle. Sans session : redirection vers `/[locale]/login?next=…` ; session sans droit : `forbidden()`, page 403 `app/[locale]/forbidden.tsx` (`experimental.authInterrupts`).
  - Avec Cache Components, la session est lue sous `<Suspense>` : le shell est envoyé avant la vérification, donc le statut HTTP reste 200 et la page 403 est streamée (avec `noindex`). Aucun contenu admin n'est rendu.
- **Queries et actions** de `features/admin` : chacune commence par `await requireSuperAdmin()`, même si la page l'a déjà vérifié (une server action est appelable directement par POST). Le repository admin lit toutes les organisations : il n'est jamais exporté hors du module.
- **Personne ne devient super admin par l'app** : le champ est déclaré `input: false` dans Better Auth (refusé à `sign-up` et `update-user`), et aucune action ni route ne l'écrit. `tests/super-admin-escalation.test.ts` le vérifie par l'API HTTP de Better Auth et par une analyse du code (seul `scripts/seed.ts`, local uniquement, écrit le champ).

**Créer un super admin en production** : uniquement par une requête SQL manuelle, jamais via l'app.

1. Le compte s'inscrit normalement (email vérifié de préférence).
2. Depuis le terminal SSH Hostinger (identifiants dans `~/.my.cnf`) :

   ```sh
   mysql u134372215_armenu -e "UPDATE user SET is_super_admin = 1 WHERE email = 'personne@exemple.com';"
   mysql u134372215_armenu -e "SELECT email, is_super_admin FROM user WHERE is_super_admin = 1;"
   ```

3. Retirer le droit : même requête avec `is_super_admin = 0`. Garder la liste des super admins la plus courte possible et la revoir régulièrement.

### Proxy

`src/proxy.ts` ne vérifie que la **présence** du cookie de session pour rediriger vers la page de connexion. Ce n'est pas un contrôle d'accès : chaque page, action et route serveur appelle `requireTenant()` ou `requireSuperAdmin()`.

## Checklist de relecture sécurité d'une PR

- [ ] Toute nouvelle table métier a `organization_id` NOT NULL + index (et une clé étrangère vers `organization`).
- [ ] Aucun import de `drizzle-orm`, `mysql2` ou `@/lib/db/client` hors des fichiers autorisés (lint vert).
- [ ] Chaque nouvelle fonction de repository prend un `TenantContext` en 1er paramètre et applique `tenantWhere()` sur **chaque** requête (y compris update/delete et sous-requêtes).
- [ ] Les insertions utilisent `ctx.organizationId`, jamais une valeur venant du client.
- [ ] Chaque action/query appelle `requireTenant()` (avec le bon rôle minimum) **avant** tout accès au repository.
- [ ] Les entrées client sont validées par Zod.
- [ ] Aucun rôle d'organisation autre que `owner | manager | staff` n'est introduit, et les hooks de rôle de `src/lib/auth/server.ts` ne sont ni retirés ni contournés.
- [ ] Les nouvelles actions sensibles (authentification, envoi d'email, invitation) sont limitées en fréquence, et les messages d'erreur ne révèlent pas l'existence d'un compte.
- [ ] Les jointures vers une autre table métier filtrent aussi sur l'organisation, ou le résultat passe par `assertSameTenant()`.
- [ ] Un test d'isolation A/B couvre chaque nouvelle fonction de repository, et il passe en CI.
- [ ] Les erreurs ne révèlent pas l'existence de ressources d'une autre organisation (404 plutôt que 403 sur un id).
- [ ] Pas de nouvelle lecture publique hors de `public-menu`, ou exception documentée ici.
- [ ] Toute page sous `/admin` appelle `requireAdminAccess()` ; toute query/action de `features/admin` commence par `requireSuperAdmin()`.
- [ ] Aucun code n'écrit `is_super_admin` (seul le seed local le fait).
- [ ] Les clés de stockage passent par `tenantStorageKey()` ou `getTenantStorage(ctx)`, jamais par une concaténation à la main.
- [ ] Aucun secret ni fichier `.env` commité.
