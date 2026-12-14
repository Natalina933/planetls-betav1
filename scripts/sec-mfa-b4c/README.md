# SEC-MFA-01C-B4C — préparation du 14 décembre 2026

**Préparation uniquement. NO-GO campagne.** Aucun pilote Docker/SQL/Auth n'est branché.
Le plan et le prévol ne créent rien, ne chargent aucun `.env`, ne contactent ni Docker ni réseau.
Le prévol évalue des mesures fournies : il ne certifie pas leur origine. Un PASS de prévol n'est pas un PASS B4C.

## Réutilisation

- Proposition inchangée `docs/sql-proposals/sec-mfa-01b-admin-grants.sql`, empreinte calculée dans le plan.
- Tests `src/tests/admin-mfa.test.mts`, `admin-mfa-runtime.test.mts`, `admin-authorization.test.mts` : contrats sur doubles, pas preuve SQL.
- Évaluation pure des ressources et contrôle strict des reçus de nettoyage de `scripts/sec-g03-http` ; aucun appel de son orchestrateur.
- Procédure B4C du Master Plan et restauration `scripts/diagnostics/cloud-schema-02c-*` : références, pas exécution ni lecture d'archives.

## Ressources et versions

Deux campagnes **séquentielles** : `fresh`, puis `existing` désidentifiée. Jamais deux piles simultanées.
Limites proposées : DB 1 280 Mio, Auth 384 Mio, PostgREST 256 Mio, sondes 128 Mio, total 2 048 Mio ;
réserve Docker 768 Mio, Windows libre >= 3 584 Mio, disque >= 16 Gio hors volume requis par la copie, >= 2 CPU.
Mesurer la mémoire réellement disponible de la VM, pas seulement ses 7,24 Gio de capacité.
Les 3,69 Gio Windows rapportés sont proches du seuil : recontrôler juste avant création puis pendant les essais.
Arrêt sur pression mémoire/OOM, swap incontrôlé ou erreurs de disponibilité ; un essai interrompu n'est pas PASS.

DB requise : image **Supabase PostgreSQL 17.11** avec extensions/owners réels approuvés ; 17.6 ne suffit pas à la représentativité.
Auth/GoTrue et PostgREST : versions compatibles avec le catalogue staging à identifier et épingler par ID/digest local avant exécution.
Les références historiques GoTrue v2.186.0/PostgREST v13.0.7 sont des candidats, pas des versions approuvées pour B4C.
Aucun pull automatique ; `--pull=never` obligatoire dans le futur pilote. Examiner taille et compatibilité avant tout téléchargement autorisé.
Pas de Vector, Studio, Analytics, Realtime ou Edge requis. Storage/API applicative seront une extension de recette distincte,
avec budget réévalué : les accès directs Storage et les quatre espaces ne sont pas prouvés par la pile minimale.

## Contrat du futur pilote — à raccorder avant GO

1. Confirmer `desktop-linux`, endpoint npipe local, ID daemon, images locales/digests, ports 58430/58431 libres,
   liste exacte des 12 conteneurs arrêtés et leurs IDs/Restart=no. Refuser toute cible inconnue ou distante.
2. Créer uniquement des ressources à UUID B4C, labels de campagne, reçu avec IDs complets, image et daemon.
   Réseau Docker interne dédié, aucun réseau hôte, aucune sortie Internet ; ports publiés uniquement sur 127.0.0.1.
   Pas de montage du dépôt, du socket Docker, des profils utilisateur ou archives privées. Pas de mode privilégié.
   Limites mémoire/CPU/PID et Restart=no. Ne pas appeler `supabase start`, reset ou un compose de la pile existante.
3. Bootstrap Supabase réel revu : rôles, schémas Auth, migrations GoTrue, profiles et dépendances minimales exactes.
   Secrets aléatoires locaux en mémoire, jamais secrets Cloud ; services mail/OAuth/webhooks désactivés.
   Aucun JWT AAL2 fabriqué comme preuve MFA : mot de passe puis challenge TOTP par GoTrue réel.
4. `fresh` : base neuve. `existing` : source désidentifiée autorisée, provenance, catalogue, owners/ACL et distributions nécessaires conservés,
   absence de secrets et restauration sur copie prouvées. Une fixture synthétique n'est pas une copie représentative.
   Même matrice sur les deux, sans réutiliser leurs sessions. Snapshot/restauration testé avant proposition.
5. Capturer `catalog.sql` avant/après ; comparer empreinte SQL revue au plan. Vérifier absence initiale des objets proposés.
   Exécuter avec arrêt première erreur, sans changer le SQL pour contourner un échec. Pas de migration distante ni registre modifié.
6. Implémenter les assertions ci-dessous avec transport SQL local, client Auth isolé et deux connexions indépendantes.
   Les barrières doivent observer l'attente de verrou réelle, sans se contenter de lancer deux promesses.
7. Journal par cible/scénario, versions/digests et résultat attendu/obtenu sous codes contrôlés.
   `evidence()` projette uniquement ID, cible, statut, empreinte. Ne jamais journaliser requêtes/réponses Auth,
   emails, IDs utilisateur réels, QR, mots de passe, seeds TOTP, cookies ou jetons. Pas d'erreur brute.
   Captures de catalogue à examiner avant conservation. Garder les preuves expurgées hors Git sous dossier dédié identifié.
8. Nettoyage uniquement des ressources créées par cette campagne après inspection de tout l'ensemble puis nouvelle inspection avant chaque suppression.
   Réutiliser `assertResource`/`cleanupOwned`, adapter et tester le transport avant branchement ; vérifier absence après retrait.
   Aucun prune, suppression par préfixe, volume/image préexistant ou suppression forcée. Si création incertaine, conserver l'identité et bloquer la reprise.
   Preuves conservées avant nettoyage ; secrets éphémères détruits. Comparer les 12 IDs/états/Restart avant/après sans les modifier.

## Matrice d'assertions à implémenter et exécuter sur chaque cible

| ID | Déclencheur et résultat attendu |
|---|---|
| B4C-01 | Installation puis catalogue : quatre tables, huit fonctions, trigger profiles ; owners approuvés, SECURITY DEFINER/search_path vide, contraintes et ACL exacts. Contrôler default ACL, memberships, droits hérités et TRUNCATE/TRIGGER ; pas de déduction depuis RLS seule. |
| B4C-02 | SET ROLE anon/authenticated et rôle sans BYPASSRLS : aucun accès direct aux tables ni RPC. service_role : SELECT grants/enrollment seulement, RPC prévues seulement, aucun DML direct. PUBLIC via rôle sans grant. Tester table owner et FORCE RLS sans lui attribuer arbitrairement BYPASSRLS. |
| B4C-03 | Deux principaux, trois sessions Auth réellement créées : lien croisé refusé, compte inactif/non-admin refusé à l'émission ; contrôle serveur autorisé pour le titulaire seulement. Les RPC service_role sont de confiance : documenter leur autorité, pas une isolation RLS utilisateur fictive. |
| B4C-04 | AAL1 refusé ; mot de passe + challenge TOTP GoTrue valide accepté ; signature altérée, mauvais issuer/principal/session, AMR ancien, code faux/expiré/rejoué refusés. Effet de validation du premier facteur sur les sessions antérieures mesuré. |
| B4C-05 | Six tentatives concurrentes : cinq réservées au plus ; fenêtre expirée réouverte. Deux réservations d'enrôlement : une seule, puis réessai après fenêtre. Permission absente/expirée refusée au parcours serveur. |
| B4C-06 | Deux insertions même session applicative ou même session Supabase : un seul grant. Expiration passée ou >15 min refusée ; grant expiré/révoqué non réémis pour la même session, reconnexion requise. |
| B4C-07 | Deux ordres sous verrou : émission puis fermeture ; fermeture puis émission. Aucun grant utilisable après marqueur validé. Observer Lock avec deux connexions et délais bornés ; contrôler les autres sessions. |
| B4C-08 | Commit marqueur séparé, erreur injectée pendant nettoyage : rollback nettoyage, marqueur toujours visible depuis troisième connexion, garde refusé. Perte de réponse après commit, réessai idempotent ; fermeture sans marqueur refusée. Échec avant commit : ne pas revendiquer fermeture durable. |
| B4C-09 | Retrait/rétablissement rôle ou statut : grant révoqué ne revit pas ; émission concurrente au changement profil ; suppression/recréation profil ne réactive pas la preuve. Comparer profils/sessions étrangers avant/après. |
| B4C-10 | Nettoyage : session liée supprimée uniquement ; FK/triggers refresh_tokens inspectés, refresh réel refusé ensuite. Faire concourir refresh et suppression dans les deux ordres ; toute session survivante est analysée. JWT résiduel testé jusqu'à exp, refus du garde malgré signature valide. |
| B4C-11 | Panne Auth/registre, timeout, réponse perdue : refus 503 sans succès fictif ; déconnexion réessayable. Expiration pendant lectures asynchrones et contrôle suspendu pendant fermeture ; opération déjà autorisée pouvant terminer documentée. |
| B4C-12 | Restaurer la sauvegarde isolée sur copie, comparer données/owners/ACL ; conservation marqueur >8h avec marge 9h évaluée sans activer de purge. Nettoyage avec reçu, refus d'ID/daemon/image/label étranger, état préexistant conservé. |

Les requêtes ACL effectives, fixtures, orchestrateur concurrent et appels Auth restent à coder/revoir ; `catalog.sql` est un inventaire,
pas une suite d'assertions. Ne déclarer aucun scénario PASS depuis cette documentation.

## Commandes disponibles maintenant — sans campagne

```powershell
node --test scripts/sec-mfa-b4c/check.test.mjs
node scripts/sec-mfa-b4c/run.mjs --plan
node scripts/sec-mfa-b4c/run.mjs --preflight C:\chemin-approuve\b4c-measures.json
```

Le JSON de mesures doit contenir `measuredAt` (epoch ms), `context`, `daemonId`, `activeContainers`, `dockerFreeMiB`,
`windowsFreeMiB`, `diskFreeGiB`, `cpu`, `occupiedPorts`, `postgresVersion`, `authCompatibilityReviewed`,
`images` (db/auth/rest : IDs sha256) et `sqlSha256` issu du plan. Pas de secret.
Aucune commande réelle de qualification n'est disponible : `--run`, `--apply`, `--cleanup` sont refusés.
Prochaine mission : raccorder/revoir les transports et assertions, puis autorisation humaine avant création des deux cibles.
Prérequis communs S0 réutilisables : versions/extensions, rôle installateur/owners, isolation, reçus, preuves expurgées et restauration comparée.
Cela n'ouvre ni n'achève S0 ; aucune archive privée utilisée ici.
