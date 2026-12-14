# Développer PlanetLS sur deux ordinateurs

## Poste personnel — Supabase manuel et préparation B4C, 14 décembre 2026

Mesures rapportées par Nathalie : Docker Desktop 4.102.0 / Engine 29.10.1 desktop-linux, 7,24 Gio et 8 CPU ; Windows 14,95 Gio,
mémoire libre 1,95 Gio initialement, 8,06 Gio sans Docker/WSL, 3,69 Gio avec Docker seul. Douze conteneurs Supabase conservés,
arrêtés avec Restart=no ; aucun actif au dernier contrôle. Storage/Vector avaient des boucles de redémarrage non diagnostiquées.
Le démarrage du moteur Docker ne doit pas servir de commande de démarrage de Supabase. Conserver un démarrage manuel explicite
de la pile lorsque nécessaire et autorisé. Une recréation par CLI/Compose peut rétablir les politiques de restart définies par l'outil :
contrôler IDs/état/Restart après toute recréation future, sans `reset`, suppression de volume ni modification automatique des politiques.
Ne pas recréer ou redémarrer les douze conteneurs pour B4C.

Le [harnais B4C](../scripts/sec-mfa-b4c/README.md) prépare deux cibles indépendantes séquentielles, une fraîche puis une copie représentative
désidentifiée autorisée. PG17.6 disponible ne remplace pas Supabase PG17.11 représentatif ; versions Auth/PostgREST et digests à approuver,
aucun téléchargement automatique. Enveloppe proposée de 2 048 Mio plus réserve Docker 768 Mio ; Windows libre >=3 584 Mio,
disque >=16 Gio hors copie, deux CPU. Mesurer à nouveau mémoire Windows et VM réellement disponible avant toute création.
Plan et prévol uniquement, **NO-GO campagne** tant que bootstrap, transports/assertions/concurrence, restauration et autorisation manquent.

```powershell
node --preserve-symlinks --preserve-symlinks-main --test scripts/sec-mfa-b4c/check.test.mjs
node --preserve-symlinks --preserve-symlinks-main scripts/sec-mfa-b4c/run.mjs --plan
```

Ces options Node évitent l'EPERM de résolution du chemin parent dans le sandbox observé ; elles n'élargissent pas les permissions.
S0 et SEC-MFA-01C restent partiels P0, NO-GO staging/bêta maintenu. Aucune archive privée ni pile existante utilisée par la préparation.

## CLOUD-02 — Restaurer le fichier privé sur Windows

Sur chaque poste, ouvrir le dossier PlanetLS dans VS Code, puis ouvrir un terminal PowerShell dans ce dossier. `git rev-parse --show-toplevel` doit indiquer la racine du dépôt et `git check-ignore -- .env.cloud.local` doit afficher `.env.cloud.local`. Si le fichier est absent, créer un fichier portant exactement ce nom dans l’explorateur de VS Code, au même niveau que `package.json`. Enregistrer en **UTF-8 sans BOM**.

Copier ce modèle dans l’éditeur. Les champs vides sont à compléter localement.

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://rhvyvpuqnsgrgacbwwqf.supabase.co
SUPABASE_URL=https://rhvyvpuqnsgrgacbwwqf.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
WORKSPACE_QUICK_LOGIN_ENABLED=true
PLS_STAGING_OWNER_EMAIL=
PLS_STAGING_OWNER_PASSWORD=
PLS_STAGING_CONCIERGE_EMAIL=
PLS_STAGING_CONCIERGE_PASSWORD=
PLS_STAGING_PROVIDER_EMAIL=
PLS_STAGING_PROVIDER_PASSWORD=
PLS_STAGING_ADMIN_EMAIL=
PLS_STAGING_ADMIN_PASSWORD=
```

1. Dans le tableau de bord Supabase, sélectionner **planetls-staging** et vérifier la référence **rhvyvpuqnsgrgacbwwqf** avant d’ouvrir **Settings → API Keys**. Utiliser les clés JWT existantes `anon` et `service_role` de ce projet. Le lanceur actuel attend ces deux formats hérités. Récupérer les clés sur chaque poste depuis le tableau de bord. [Documentation Supabase sur les clés API](https://supabase.com/docs/guides/getting-started/api-keys)
2. Reporter les huit valeurs des **quatre comptes de test existants** depuis le coffre chiffré déjà utilisé par la responsable. Si elles n’y sont pas encore, les enregistrer depuis le fichier déjà configuré sur le premier poste, via un éditeur privé. Coller les valeurs uniquement dans le coffre et l’éditeur local. Éviter les dossiers partagés et conserver les permissions du fichier limitées au compte Windows de travail. Si une valeur manque, suspendre la recette du compte concerné.
3. Enregistrer, puis lancer `npm run dev:cloud`. Le message attendu indique **mode CLOUD** et l’adresse locale `http://127.0.0.1:3000`. Ouvrir `/login` sur cette adresse. Tester les quatre espaces un à un, vérifier le profil affiché et utiliser « Se déconnecter » entre chaque session. Le mode Cloud ne lance ni Docker ni la CLI Supabase. `npm run dev` utilise le même lanceur.
4. Pour la recette automatisée, arrêter le serveur avec Ctrl+C et lancer `npm run dev:cloud -- --port 3118 --isolated`. Dans un deuxième terminal à la même racine, lancer `node scripts/verify-staging-test-login.mjs --real-staging`. Relever la date, le SHA et le résultat sur chaque poste. Garder l’artefact généré dans son dossier ignoré par Git. Cette recette utilise les comptes existants et lit les profils, sans provisionnement ni écriture métier.

| Message de démarrage | Vérification à faire dans l’éditeur |
| --- | --- |
| `ENOENT` suivi de `.env.cloud.local` | Vérifier le nom exact, l’absence d’extension `.txt` et l’emplacement à côté de `package.json`. |
| Configuration incomplète, doublon ou BOM | Vérifier les quatre paramètres Supabase, une occurrence par variable et l’encodage UTF-8 sans BOM. |
| URL incohérentes, rôles ou projet des clés différents, cible interdite | Reprendre les deux URL et les deux clés ensemble depuis le seul projet staging. Fermer le lanceur tant que la cible demeure incertaine. |
| Variables Supabase héritées ignorées | Le fichier dédié validé est prioritaire pour le processus Next.js. Les variables de Windows et VS Code ne nécessitent aucune modification. |
| Diagnostic du sélecteur signalant des variables manquantes | Vérifier le drapeau et les huit champs privés dans le fichier dédié, puis redémarrer. |

Conserver ce modèle dans le guide et les identifiants de test dans le coffre chiffré. Le fichier privé reste propre à chaque poste. Les fichiers `.env` et `.env.local` historiques sont exclus de cette procédure. Si les clés JWT existantes deviennent indisponibles, traiter leur remplacement dans un lot distinct et recetter la validation de cible avant d’adopter un nouveau format.

## P2-08F — Correctif propre profil appliqué — 29 novembre 2026

La migration ciblée `20261129120000_profiles_authenticated_self_read.sql` est qualifiée sur une base fraîche et une base existante représentative du schéma staging, puis appliquée au seul staging après autorisation explicite. Elle ajoute seulement SELECT pour `authenticated` lorsque `id = auth.uid()`, sans exception de compte de test ni lecture privilégiée de secours. La version et son texte exact sont enregistrés dans le registre de migrations. Aucune autre migration en attente appliquée, aucun `db push` global. Les quatre connexions PlanetLS et déconnexions via le menu applicatif sont maintenant validées réellement.

Le code Credentials utilise un client anon isolé par connexion et une projection sans la colonne historique `password`, toujours soumis à RLS. Le chargement du profil courant sait seulement traiter l'absence connue de la colonne nullable `service_mode` en renvoyant null ; il ne transforme pas un refus de permission en succès. Aucun changement des comptes ni des mots de passe nécessaire sur le deuxième ordinateur : transférer les huit mêmes champs privés comme décrit ci-dessous, avec cette version du code. Le MFA Administration et le durcissement historique des ACL restent à réaliser ; NO-GO bêta maintenu.

Reproduire les tests locaux : `npm run test:profiles:rls:local` avec le moteur Docker Desktop Linux et l'image PostgreSQL de qualification disponible. Le harnais utilise le catalogue avant application conservé dans `.next-dev-cloud/p2-08f/catalog-before-apply.json`, reconstitue uniquement `profiles` et ses dépendances minimales sur des données synthétiques, sans secret Cloud ni réseau. Il supprime ses conteneurs à la fin. Sur un nouveau poste sans ce catalogue, reprendre les preuves de qualification non sensibles depuis un transfert privé ou requalifier explicitement le modèle ; ne pas fabriquer un résultat de test à partir du seul catalogue déjà corrigé.

`scripts/p2-08f/inspect-staging.ps1` et `verify-staging.ps1` sont en lecture seule. `apply-staging.ps1` n'est pas une commande quotidienne : elle exige l'empreinte approuvée et les preuves locales, prévisualise par défaut, puis demande le commutateur explicite d'application ; une nouvelle exécution sur une version déjà enregistrée est refusée. Le catalogue et les preuves restent dans `.next-dev-cloud/p2-08f`, ignoré par Git. `scripts/p2-08f/rollback.sql` fournit un retour fermé testé, qui retire seulement la politique et bloque de nouveau la lecture sans modifier les profils ; aucune exécution distante sans nouvelle validation, et le registre doit aussi être réconcilié explicitement. Le statut de sauvegarde globale S0 reste partiel. Les scripts PowerShell doivent être lus en UTF-8 ; utiliser PowerShell 7, ou charger leur texte avec `[IO.File]::ReadAllText(..., [Text.Encoding]::UTF8)` sous Windows PowerShell 5, sans convertir les fichiers en BOM.

## P2-08 — Comptes de test staging permanents et deuxième ordinateur — 29 novembre 2026

Cette section remplace les anciennes interdictions de création des quatre comptes pour le seul périmètre explicitement autorisé par la propriétaire le 29 novembre : quatre comptes de test staging et leurs profils, sans modification des deux comptes existants. La cible autorisée reste `planetls-staging` (`rhvyvpuqnsgrgacbwwqf`), jamais la production. Les comptes sont identifiés par leurs noms « Test permanent PlanetLS », leur nom d'utilisateur `staging-test-<rôle>` et les métadonnées serveur `planetls_staging_test=true`, `is_test_account=true`, `environment=staging`. Aucun mot de passe n'est stocké dans `profiles`.

Les quatre comptes existent désormais. Leurs quatre mots de passe sécurisés distincts sont conservés uniquement dans `.env.cloud.local`, ignoré par Git, avec activation `WORKSPACE_QUICK_LOGIN_ENABLED=true`. Le préremplissage et les quatre sessions/tableaux de bord/déconnexions ont été validés réellement après P2-08F. Chaque JWT peut lire son seul profil ; les trois autres profils de test restent invisibles. Ne pas remplacer un refus RLS futur par une lecture service_role ni modifier les politiques à l'aveugle. Le MFA Administration n'est pas implémenté dans le parcours courant et aucun facteur n'est inscrit ; aucune preuve MFA n'est revendiquée. NO-GO bêta maintenu.

### Installer les mêmes comptes sur le deuxième ordinateur

1. Récupérer la même version du code par le circuit Git habituel ; cette mission ne réalise aucun push. Les fichiers privés ne sont pas synchronisés par Git. Préparer séparément les quatre paramètres Supabase staging dans `.env.cloud.local` en suivant la validation de cible existante ; ne pas copier `.env` de production ni `.env.supabase-local.local`.
2. Depuis un éditeur privé sur le premier ordinateur, enregistrer les huit valeurs de comptes de test dans un coffre de mots de passe avec synchronisation chiffrée de bout en bout déjà maîtrisé par la propriétaire. Utiliser huit champs nommés exactement comme ci-dessous, ou une note sécurisée. Ne pas les afficher avec `Get-Content`, ne pas les saisir dans une commande ou un historique de terminal, ni les transmettre par chat, email ou Git. Ne pas exporter tout le fichier avec la clé service_role pour transférer seulement ces huit valeurs.
3. Sur le deuxième ordinateur, vérifier d'abord `git check-ignore --quiet .env.cloud.local` : le code de sortie doit être zéro. Renseigner les huit valeurs depuis le coffre dans un éditeur local, en UTF-8 sans BOM, sans doublons. Conserver des valeurs distinctes pour chaque mot de passe et les mêmes comptes que sur le premier ordinateur. Vérifier les droits Windows du fichier privé et éviter un dossier partagé publiquement ; aucune modification automatique d'ACL n'est réalisée par ces scripts.

```dotenv
WORKSPACE_QUICK_LOGIN_ENABLED=true
PLS_STAGING_OWNER_EMAIL=
PLS_STAGING_OWNER_PASSWORD=
PLS_STAGING_CONCIERGE_EMAIL=
PLS_STAGING_CONCIERGE_PASSWORD=
PLS_STAGING_PROVIDER_EMAIL=
PLS_STAGING_PROVIDER_PASSWORD=
PLS_STAGING_ADMIN_EMAIL=
PLS_STAGING_ADMIN_PASSWORD=
```

4. Arrêter l'ancien serveur PlanetLS du poste, puis lancer `npm run dev:cloud`. Vérifier les quatre boutons et changer plusieurs fois d'espace. Ne pas activer de variable `NEXT_PUBLIC_*` contenant un mot de passe. La politique staging est déjà appliquée : aucune migration ni recréation des comptes sur le deuxième poste. Utiliser « Se déconnecter » dans le menu du compte PlanetLS pour quitter chaque espace ; la page technique Auth de confirmation n'est pas le parcours retenu.
5. Exécuter `npm run test:dev-login` (Edge installé requis pour la configuration navigateur actuelle). Les 27 tests serveur et le contrôle navigateur synthétique ne remplacent pas une connexion réelle. Exécuter séparément `node scripts/verify-staging-test-login.mjs --real-staging` contre une instance dédiée lancée avec `npm run dev:cloud -- --port 3118 --isolated`. Elle utilise les seuls comptes privés dédiés, n'imprime pas les secrets et retourne un code non nul si la session PlanetLS ou l'accès au profil reste refusé. Les preuves sans secrets sont écrites dans `.next-dev-cloud-3118/p2-08-real-validation.json`, ignoré par Git. Le deuxième poste doit encore être recetté séparément.

### Reprise du provisionnement sans doublons

`node scripts/setup-staging-test-accounts.mjs` prévisualise seulement. La commande avec `--apply-staging-test-accounts` est réservée au périmètre d'écriture staging explicitement autorisé ; elle ne vise jamais un autre projet. Elle réutilise les identités déterministes et les secrets privés, refuse une identité non marquée comme compte staging dédié, ne réinitialise aucun mot de passe et ne met à jour aucun profil existant. Une reprise réelle a conservé exactement six comptes/six profils. Ne pas la lancer sur le deuxième poste avant d'y avoir installé les huit valeurs : un compte existant sans mot de passe privé provoque un arrêt, pas une réinitialisation. Aucun compte supplémentaire, politique RLS, catégorie ou migration n'est créé pour masquer une incohérence. En cas d'échec partiel, conserver le fichier privé et relancer uniquement après résolution de la cause. Aucune suppression ou remise à zéro automatique n'est effectuée.

## Clôture du 28 novembre — export PostgreSQL réel réussi, S0 PARTIEL

La propriétaire rapporte le succès de la sauvegarde dans **`C:\Users\Nathalie CHARBONNEL\PlanetLS-prive\database-20261128-214557-580a5ac9-060c-4156-9f84-1c3c20d22f7d`**, après correction TLS et retrait des droits CodexSandboxUsers. Le terminal confirme également la suppression de pgpass.conf et la conservation des journaux. C'est la preuve **manuelle C07** du Master Plan ; cette clôture n'a pas ouvert le dump, ses journaux ou ses fichiers de connexion. Les descriptions antérieures « export non réalisé » restent historiques et sont remplacées par cette preuve.

**Un export réussi ne suffit pas à valider une sauvegarde restaurable. S0 reste PARTIEL.** Taille/empreinte réelle, complétude, permissions, rôles et restauration isolée doivent être validés. L'export Storage réel existe séparément et son instantané n'est pas présumé atomique avec la DB. Aucun GO staging ou bêta, aucun compte ni migration Cloud autorisé par cette clôture.

### Droits CodexSandboxUsers : sécurisation durable à préparer

La réapparition des droits et leur retrait sont rapportés manuellement ; la cause exacte n'est pas démontrée. La [documentation Windows officielle OpenAI](https://learn.chatgpt.com/docs/windows/windows-sandbox) décrit des frontières de permissions et, selon le mode, des comptes sandbox dédiés ; elle ne prouve pas l'origine de cet incident sur cet ordinateur. Aucun changement de mode, profil global ou ACL effectué ici.

Pour la suite : fermer les sessions agent avant les opérations privées, travailler dans le terminal de la propriétaire et conserver les sauvegardes hors des workspaces. Vérifier que le profil d'autorisations effectif de l'agent exclut réellement ce dossier ; l'ignorance Git seule n'est pas un contrôle d'accès. Préparer une exclusion/deny-read compatible avec la version et les règles gérées, sans l'appliquer à l'aveugle ni désactiver le sandbox. Si cela ne suffit pas, étudier un compte Windows/coffre séparé pour les sauvegardes, sans donner à l'agent accès à ses secrets.

Lors de la reprise, comparer **manuellement** les ACL avant/après relance de l'agent ou de VS Code, en conservant date, version, mode et SID/permissions sous forme privée. Ne pas lire les données pour diagnostiquer les droits. Si le groupe réapparaît, arrêter l'opération privée et identifier le processus responsable ; pas de tâche automatique qui retire/réaccorde les droits en boucle. Ne pas ajouter CodexSandboxUsers, ne pas passer en full access, ne pas supprimer le contrôle fail-closed du script de sauvegarde. Les permissions actuelles ne sont pas contrôlées automatiquement pendant cette clôture.

### CLOUD-SCHEMA-02B — Contrôles propriétaire du 5 décembre et préparation de restauration

Les nouvelles archives sont des **preuves manuelles**, consignées dans le Master Plan. Codex n’en a lu aucun contenu pendant 02B : seul le chemin d’un manifeste et l’ACL de la racine ont été examinés. L’autorisation du groupe CodexSandboxUsers est de nouveau observée ; son origine reste indéterminée. Ne pas profiter de cet accès, modifier les ACL depuis l’agent ni relancer une élévation. Fermer les sessions agent avant les opérations privées, puis vérifier les droits dans le terminal propriétaire ; si le groupe est présent, arrêter l’opération privée et identifier le mécanisme de réapparition, conformément à la procédure ci-dessus. Les commandes suivantes ne corrigent aucun droit et ne contactent pas Supabase.

**Contrôle indépendant Storage préparé**, à exécuter uniquement après résolution de ce prérequis, dans le terminal propriétaire :

```powershell
Set-Location -LiteralPath 'C:\Users\Nathalie CHARBONNEL\Desktop\Projet code\planetls-betav1'
$privateRoot = Join-Path $env:USERPROFILE 'PlanetLS-prive'
$privateAcl = Get-Acl -LiteralPath $privateRoot
if (@($privateAcl.Access | Where-Object { $_.AccessControlType -eq 'Allow' -and $_.IdentityReference.Value -match '\\CodexSandboxUsers$' }).Count) {
  throw 'Accès sandbox présent : arrêter et identifier sa réapparition, sans réaccorder de droits.'
}
$dbFolder = Join-Path $privateRoot 'database-20261205-195100-340f571f-550f-446d-8155-a28aecea6691'
$storageFolder = Join-Path $privateRoot 'storage-2026-12-05T18-56-04-993Z-94fdf285-c48b-4780-aa12-3fb5a8397b1d'
node scripts/diagnostics/dev-cloud-05c-verify-storage.mjs $storageFolder
if ($LASTEXITCODE -ne 0) { throw 'Intégrité Storage non validée : arrêter.' }
```

Résultat attendu : `storageIntegrity:PASS`, un bucket et deux fichiers. L’outil lit intégralement les octets, compare les tailles et SHA-256, vérifie les références de bucket, les doublons, les fichiers non référencés, les chemins dérivés bucket/clé et les liens ; il ne charge ni dotenv ni clé, ne fait aucune requête, écriture ou modification ACL. Il ne publie ni noms de fichiers métier ni clés Storage. Le hash de manifeste produit permet de figer cette preuve, pas d’authentifier rétrospectivement sa provenance. `databaseSnapshotConsistencyVerified` et `restoreVerified` restent false, même après PASS d’intégrité.

**Consolider la preuve DB sans afficher les archives**, dans le même terminal, variables précédentes conservées :

```powershell
$dbManifest = Get-Content -LiteralPath (Join-Path $dbFolder 'manifest.json') -Raw -Encoding utf8 | ConvertFrom-Json
if ($dbManifest.projectRef -cne 'rhvyvpuqnsgrgacbwwqf' -or $dbManifest.databaseExportCompleted -ne $true) { throw 'Manifeste DB non conforme.' }
$dumpFile = Join-Path $dbFolder 'staging.dump'
if ((Get-Item -LiteralPath $dumpFile).Length -ne 865526) { throw 'Taille DB différente de la preuve manuelle.' }
if ((Get-FileHash -LiteralPath $dumpFile -Algorithm SHA256).Hash -ine $dbManifest.sha256) { throw 'Empreinte DB différente.' }
if (Test-Path -LiteralPath (Join-Path $dbFolder 'pgpass.conf')) { throw 'pgpass présent : arrêter, ne pas afficher.' }
foreach ($logName in @('database.log','roles.log')) {
  if ((Get-Item -LiteralPath (Join-Path $dbFolder $logName)).Length -ne 0) { throw 'Journal non vide : examen privé requis.' }
}
[pscustomobject]@{ ExportTermine=$dbManifest.databaseExportCompleted; IntegriteSHA256=$true; FinExportDB=$dbManifest.createdAt; RestaurationValidee=$false }
```

Recalculer ensuite la TOC par la commande Docker RO/sans réseau déjà documentée ci-dessous, en utilisant `$backupFolder = $dbFolder`, sans modifier les ACL ni exposer le contenu dans le chat. Le dump PostgreSQL couvre un snapshot transactionnel de la base (dont Auth et métadonnées Storage si inclus dans la TOC), pas un snapshot commun avec les rôles exportés séparément et les octets Storage copiés par API. Le nom du dossier DB ne fournit pas son instant de snapshot. Le manifeste ne contient que la fin d’export, pas l’instant exact de snapshot ; conserver toute preuve disponible de début/fin et absence de changements concurrents. Le second essai réussi avec le même mot de passe n’identifie pas la cause du premier échec ; aucun reset ni changement TLS justifié par cette seule observation.

**Cohérence à démontrer.** Rapprocher le snapshot DB restauré et le manifeste Storage : ensemble des buckets/objets, identités/noms privés, tailles, versions/métadonnées et dates de modification ; vérifier les suppressions/ajouts et la correspondance des fichiers réellement copiés. Le script de sauvegarde Storage a listé puis téléchargé les objets sans snapshot commun ni lecture conditionnelle de version : un SHA-256 calculé après téléchargement ne prouve pas l’identité de version avec le snapshot DB. Un petit intervalle horaire ou des comptes identiques ne suffisent pas. Obtenir preuve d’absence d’écritures DB/Auth/Storage/rôles sur la fenêtre ou une traçabilité des versions permettant le rapprochement. En cas d’écart non réconciliable, organiser une nouvelle fenêtre cohérente sous autorisation appropriée ; ne pas effacer l’écart en modifiant staging. `consistentDatabaseSnapshot:false` reste une limite réelle.

**Restauration : préparation, pas commande immédiatement autorisée sur une cible inconnue.** Réutiliser la recette DEV-CLOUD-05C ci-après et le modèle d’isolation Docker de `scripts/diagnostics/dev-cloud-05b-local.mjs`, mais **ne pas lancer ce dernier avec les vraies archives** : il fabrique un socle synthétique et ses fichiers de résultat sont dans le dépôt. La restauration représentative doit garder les données/journaux privés hors dépôt et conserver les owners/ACL réels, sans `--no-owner`, `--no-acl`, `--clean`, `--create` ni suppression de contraintes pour faire passer l’import.

Préparer une cible nommée `planetls-s0-restore-20261205`, jetable, aucune base existante partagée, **réseau none et aucun port publié**, connexions PostgreSQL uniquement sur socket Unix `/tmp`. Image locale épinglée et contrôlée PG17 compatible avec les extensions du dump ; le catalogue Phase A mentionne plpgsql 1.0, pg_stat_statements 1.11, uuid-ossp 1.1, pgcrypto 1.3 et **supabase_vault 0.3.1**. L’image PG17.6 pure des tests synthétiques ne prouve pas la disponibilité de Vault ; ne pas créer un substitut fictif ni exclure cette extension à l’aveugle. PG17.11 est la référence représentative. Aucun téléchargement/image de remplacement lancé dans 02B. Prévoir stockage de données/journaux privé protégé, contrôle de capacité, filesystem en lecture seule hors zones nécessaires, cap-drop, aucun montage Docker socket/host réseau et aucune variable Cloud transmise.

Avant import, comparer TOC, extensions et schémas gérés avec le bootstrap de la cible. Revoir **privément** `roles-without-passwords.sql` et préparer `roles-reviewed-isolated.sql` : préserver attributs/héritages nécessaires sur l’instance jetable, traiter explicitement les rôles système déjà présents, aucun mot de passe distant et aucun changement de rôle sur l’hôte. Ne pas importer aveuglément le fichier globals dans une pile Supabase déjà initialisée. Si des objets Auth/Storage/Vault existent déjà, préparer une TOC de sélection approuvée avec justification et preuve d’équivalence pour chaque objet omis ; sinon arrêter. Pas de sélection qui masque un objet manquant. `toc-approved.list` et le SQL de rôles revu restent exclusivement dans le dossier privé de préparation.

Une fois **ces prérequis vérifiés** et le conteneur identifié/inspecté (réseau none, aucun port, sources privées montées RO sous `/backup`, préparation privée sous `/review`, sortie privée sous `/work`), la séquence de restauration proposée est :

```powershell
# Ne pas exécuter tant que cible, extensions, rôles et TOC ne sont pas revus.
$restoreContainer = 'planetls-s0-restore-20261205'
$target = @((docker --host npipe:////./pipe/dockerDesktopLinuxEngine inspect $restoreContainer | ConvertFrom-Json))[0]
if ($LASTEXITCODE -ne 0 -or $target.Name -cne "/$restoreContainer" -or $target.HostConfig.NetworkMode -ne 'none' -or @($target.HostConfig.PortBindings.PSObject.Properties).Count -gt 0) { throw 'Isolation non confirmée.' }
docker --host npipe:////./pipe/dockerDesktopLinuxEngine exec $restoreContainer /bin/sh -c 'psql -X -h /tmp -U postgres -d postgres --set ON_ERROR_STOP=1 --file /review/roles-reviewed-isolated.sql > /work/roles-restore.log 2>&1'
if ($LASTEXITCODE -ne 0) { throw 'Import rôles non validé : arrêter et examiner le journal privé.' }
docker --host npipe:////./pipe/dockerDesktopLinuxEngine exec $restoreContainer /bin/sh -c 'unset PGOPTIONS; pg_restore --host=/tmp --username=postgres --dbname=postgres --exit-on-error --single-transaction --use-list=/review/toc-approved.list /backup/staging.dump > /work/restore.log 2>&1'
if ($LASTEXITCODE -ne 0) { throw 'Restauration échouée : ne pas ignorer ni filtrer les erreurs.' }
```

Cette séquence est une **proposition non exécutée**, dépendante des montages et de la préparation privée ; elle ne crée pas implicitement une cible conforme. Le snapshot de données doit être transactionnel ; les rôles sont une étape préalable séparée et une erreur exige d’abandonner/repréparer la cible jetable plutôt que de reprendre au milieu. Conserver logs et code retour, sans les envoyer bruts dans le chat. Aucune commande de suppression automatique du conteneur/volume n’est proposée : conserver la cible pour comparaison et ne supprimer que cette copie après vérification d’identité et décision locale.

**Contrôles après import, avant tout PASS.** Comparer chaque table (comptes, PK, empreintes privées déterministes), FK/CHECK validées, index, séquences, ledger, vues, schémas, rôles/memberships, propriétaires, grants/default ACL/ACL de colonnes, RLS et définitions restrictives/permissives, fonctions/signatures/SECURITY DEFINER/search_path/EXECUTE et triggers/état. Réutiliser l’inventaire read-only Phase A adapté explicitement au socket local, sans son lanceur Management API distant ; ne pas afficher de lignes métier. Toute différence de propriétaire/mapping ou exclusion TOC doit être expliquée et vérifiée. Aucune migration candidate n’est requise pour qualifier la fidélité de la restauration.

**Auth et Storage restent deux gates fonctionnelles.** Une base restaurée ne prouve pas GoTrue, sessions JWT/NextAuth, MFA, configuration d’instance, secrets de chiffrement Vault, mots de passe des rôles exclus, ni serveur Storage. Préparer séparément les services isolés compatibles, endpoints loopback uniquement et flux sortants bloqués ; ils ne sont pas inclus dans le conteneur PG réseau none. Aucun service Auth réel ne doit être lancé à partir des données restaurées avec des identifiants Cloud. Ne pas réutiliser les secrets JWT/SMTP/OAuth distants : config locale et stratégie de validation compatibles, différences tracées. Restaurer les octets dans le service Storage isolé via ses mécanismes supportés ; les copier dans un volume arbitraire ne prouve pas la restitution. Vérifier fichiers/permissions/refus inter-comptes, cohérence Auth/profiles et isolation RLS sur cette cible, puis anonymiser la copie avant les tests métier. Sans ces preuves, fidélité SQL partielle possible, mais S0 global reste PARTIEL.

### Contrôles manuels préparés pour le 29 novembre — sans restauration

À exécuter demain depuis un terminal PowerShell personnel, **hors session agent active**. Ces commandes n'ont pas été exécutées sur l'archive C07 pendant la clôture. Elles restent locales, sans réseau ni mot de passe :

```powershell
$backupFolder = Join-Path $env:USERPROFILE 'PlanetLS-prive\database-20261128-214557-580a5ac9-060c-4156-9f84-1c3c20d22f7d'
$dumpFile = Join-Path $backupFolder 'staging.dump'

# Métadonnées uniquement ; ne pas afficher les fichiers privés de connexion ou les logs
Get-Item -LiteralPath $dumpFile | Select-Object Name, Length, LastWriteTime
if ((Get-Item -LiteralPath $dumpFile).Length -le 0) { throw 'Dump vide : S0 non validé' }
if (Test-Path -LiteralPath (Join-Path $backupFolder 'pgpass.conf')) { throw 'pgpass présent : contrôle privé nécessaire, ne pas afficher son contenu' }

# Examiner les droits sans changer les permissions
Get-Acl -LiteralPath $backupFolder | Format-List Owner, AreAccessRulesProtected, AccessToString
Get-Acl -LiteralPath $dumpFile | Format-List Owner, AreAccessRulesProtected, AccessToString

# Comparer l'empreinte au manifeste généré ; ne pas publier le manifeste complet
$actualHash = (Get-FileHash -LiteralPath $dumpFile -Algorithm SHA256).Hash
$backupManifest = Get-Content -LiteralPath (Join-Path $backupFolder 'manifest.json') -Encoding UTF8 -Raw | ConvertFrom-Json
if ($backupManifest.projectRef -cne 'rhvyvpuqnsgrgacbwwqf') { throw 'Référence de manifeste incorrecte' }
if ($actualHash -ine $backupManifest.sha256) { throw 'Empreinte différente du manifeste' }
'Empreinte conforme au manifeste ; provenance attestée séparément'

# Lire seulement la table des matières, avec montage RO et réseau désactivé
$imageId = 'sha256:b3bfedb107413abb3b8cb0d0874b0414a1dceb3d55bc0c778de6ad22d1f7dc86'
$tocLines = & docker --host npipe:////./pipe/dockerDesktopLinuxEngine run --rm --pull=never --network none --read-only --user postgres --cap-drop=ALL --security-opt=no-new-privileges --mount "type=bind,source=$backupFolder,target=/backup,readonly" --entrypoint pg_restore $imageId --list /backup/staging.dump
if ($LASTEXITCODE -ne 0) { throw 'Archive illisible ou montage refusé ; ne pas élargir les ACL pour Codex' }
$privateToc = Join-Path $backupFolder 'toc-control-20261129.txt'
if (Test-Path -LiteralPath $privateToc) { throw 'Contrôle déjà présent : choisir un nouveau nom privé, ne pas écraser' }
[IO.File]::WriteAllText($privateToc, (($tocLines -join "`n") + "`n"), (New-Object Text.UTF8Encoding($false)))
$tocText = $tocLines -join "`n"
foreach ($item in @('TABLE DATA auth users', 'TABLE DATA auth identities', 'TABLE DATA public profiles', 'TABLE DATA supabase_migrations schema_migrations', 'TABLE DATA storage buckets', 'TABLE DATA storage objects')) {
  [pscustomobject]@{ ObjetAttendu = $item; ReferenceTOCPresente = $tocText.Contains($item) }
}
```

Une référence TOC absente impose une revue privée ; elle ne justifie ni migration ni exclusion improvisée. Compléter la revue par les schémas et données métier, séquences, index/FK/CHECK, RLS/politiques, triggers/fonctions/RPC, grants/owners et le fichier `roles-without-passwords.sql` (attributs, memberships, INHERIT/SET/ADMIN OPTION). Ne pas afficher ce fichier ou une sortie contenant des valeurs sensibles dans la conversation. Le hash comparé au manifeste détecte une modification relative à ce manifeste, sans certifier à lui seul l'origine ou une absence de corruption initiale. `pg_restore --list` ne lit pas tous les blocs et ne prouve pas la restauration des données.

### Planning de reprise — dimanche 29 novembre

| Ordre | Action | Résultat nécessaire pour continuer |
| --- | --- | --- |
| 1 | Propriétaire : ACL et contrôles locaux C07 ci-dessus | Dump non vide, pgpass absent, empreinte conforme, TOC lisible ; aucune permission élargie. |
| 2 | Revue privée de complétude et cohérence DB/Auth/ledger/Storage, rôles et configurations non exportées | Liste des éléments présents, manquants et non vérifiables ; comparaison des fichiers Storage avec C04 et différence de dates documentée. |
| 3 | Préparer la cible isolée PG17/Supabase compatible, effets externes neutralisés, restauration autorisée | Restauration complète testée avec données et sécurité conservées ; pas de contact production/staging depuis l'instance restaurée. |
| 4 | Appliquer seulement sur restauration le diff minimal des huit candidats, contrôler profils/rôles/TRUNCATE et workflows contractuels | Données conservées, accès autorisés/refus inter-comptes, RPC/signatures, dépendances et rollback qualifiés. |
| 5 | Présenter DEV-CLOUD-05D, diff final et plan de retour | Autorisation d'écriture staging distincte requise ; GO technique staging séparé du NO-GO bêta. |

La configuration du deuxième ordinateur reste à valider séparément ; le commit ne synchronise ni clés, ni mots de passe, ni sauvegardes. Aucun nouveau seed, chantier P0/P1, login Cloud de diagnostic ou migration pendant cette clôture.

### Checkpoint Git de la journée

Périmètre relu : DEV-LOGIN-01/02 et DEV-CLOUD-01 à 05C-FIX-TLS, lanceurs/configurations, scripts de diagnostic/qualification/sauvegarde et leurs tests, guide et Master Plan. `.gitignore` protège en plus les dumps et fichiers privés de connexion ; cela ne remplace pas leur conservation hors dépôt. Contrôles ciblés et scan des contenus candidats avant indexation, puis contrôle du contenu réellement indexé avant commit local. Aucun dump, fichier d'environnement réel, clé, certificat, export brut ou fichier Storage autorisé dans l'index. Aucun push/merge/déploiement. Le hash final est fourni dans le compte rendu et consultable avec `git log -1`.

Contrôles de clôture : **26/26 tests ciblés réussis**, zéro ignoré ; `npm run typecheck` réussi pour l'application et Playwright ; 12 vérifications syntaxiques Node, deux parsings PowerShell et parsing du bloc de contrôle ci-dessus réussis. ESLint sur les huit fichiers applicatifs/tests/E2E candidats : **zéro erreur et deux avertissements** de navigation du LoginPage, également constatés en lintant sa version HEAD. **`npm run lint` global échoue : 110 erreurs et 10 avertissements dans l'ensemble du dépôt** ; les erreurs concernent d'autres fichiers, non modifiés dans le checkpoint. Aucune suppression de règle ou correction hors chantier pour masquer cet échec ; NO-GO bêta conservé. Pas de build, recette navigateur, E2E réelle ou nouvelle qualification SQL pour cette clôture.

Le scan local porte sur les **28 fichiers candidats**, sans lecture des fichiers .env réels, du coffre ou de l'archive C07 : chemins privés interdits, clés connues par format, JWT, clés privées, URL PostgreSQL avec mot de passe, dumps bruts, UTF-8 sans BOM et caractère régulier des fichiers. Les huit empreintes du plan 05D et ses gates fermés sont contrôlés. Aucun résultat sensible affiché ; seules les métadonnées de contrôle sont conservées dans test-results. Le contrôle est borné et ne certifie pas tous les secrets possibles ou l'historique Git. Indexation par liste explicite après réussite, puis nouveau scan des blobs réellement indexés ; aucun `git add .` ni inclusion forcée de fichier ignoré.

## DEV-CLOUD-05C-FIX-TLS — Certificat explicite pour la sauvegarde PostgreSQL

**Correction TLS locale validée ; S0 PostgreSQL et restauration restent PARTIELS. NO-GO bêta maintenu.** Cette section remplace l'utilisation de `sslrootcert=system` décrite dans les étapes historiques 05B/05C. Ne pas reprendre cette ancienne configuration pour relancer le dump.

**Cause :** le service libpq utilisait le magasin système de l'image Docker, qui ne validait pas la chaîne du Session pooler. Le certificat téléchargé n'était ni référencé dans le service ni monté dans le conteneur. Supabase recommande le certificat téléchargé avec `verify-full` et `sslrootcert` explicite : [documentation SSL officielle](https://supabase.com/docs/guides/platform/ssl-enforcement).

Certificat examiné : `C:\Users\Nathalie CHARBONNEL\PlanetLS-prive\prod-ca-2021 (1).crt`, **1 367 octets**, racine autosignée CA « Supabase Root 2021 CA », valide du **28 avril 2021 au 26 avril 2031**. Signature propre, contrainte CA et dates vérifiées. SHA-256 du fichier : `700723581420dd1ac98fd7e9ac529f0ef210eadcaf87fc868a3ad7d114c2f3b7`. Certificat public conservé hors Git ; aucune installation dans le magasin Windows ni modification de permissions.

### Relancer depuis PowerShell VS Code

À la racine du projet, Docker démarré :

```powershell
# Prévol local : fichier CA valide et image Docker ; pas de connexion ni de secret
node scripts/diagnostics/dev-cloud-05c.mjs backup --check --ca "$env:USERPROFILE\PlanetLS-prive\prod-ca-2021 (1).crt"

# Contrôle facultatif TLS seul : chaîne et nom DNS, sans authentification/SQL
node scripts/diagnostics/dev-cloud-05c.mjs tls --ca "$env:USERPROFILE\PlanetLS-prive\prod-ca-2021 (1).crt"

# Sauvegarde réelle guidée, à relancer manuellement
node scripts/diagnostics/dev-cloud-05c.mjs backup --ca "$env:USERPROFILE\PlanetLS-prive\prod-ca-2021 (1).crt"
```

Quand demandé : Host **aws-1-eu-west-3.pooler.supabase.com**, User **postgres.rhvyvpuqnsgrgacbwwqf** ; le port reste fixé à **5432**. Saisir ensuite le mot de passe PostgreSQL staging dans la saisie masquée du terminal uniquement. Aucun mot de passe dans les arguments ni dans le chat. Le contrôle de chaîne/nom DNS est exécuté automatiquement avant cette saisie ; la commande `tls` séparée n'est pas obligatoire avant chaque dump.

Le chemin Windows est transmis comme un argument unique, espaces et parenthèses compris. Le certificat est monté **en lecture seule**, individuellement, à `/run/planetls-ca.crt`. Le service du nouveau dossier contient impérativement `sslmode=verify-full` et `sslrootcert=/run/planetls-ca.crt`. Le conteneur n'hérite pas des PG* du terminal. Chaque exécution crée un nouveau dossier : ne pas modifier ou réutiliser les anciens dumps vides pour faire croire à un export réussi.

Sur le deuxième ordinateur, télécharger le certificat depuis le Dashboard staging et le placer dans son propre dossier privé ; adapter `--ca` si son nom diffère. Ne pas copier le mot de passe via Git. Si Codex ne peut pas lire le fichier, effectuer le même prévol dans le terminal de la propriétaire. **Ne pas rétablir CodexSandboxUsers ni élargir les ACL** pour donner accès à l'agent. Un échec d'accès, de certificat, de date ou de DNS arrête l'opération ; aucun fallback `require`/`prefer` ou désactivation SSL.

### Nettoyage limité des mots de passe temporaires

Les **trois anciens pgpass.conf** des tentatives échouées à dumps vides ont été supprimés sans lecture de leur contenu, après contrôle qu'aucun conteneur de sauvegarde n'était actif. Journaux, services libpq, dumps vides, certificat et sauvegarde Storage conservés. Contrôle après nettoyage : zéro pgpass dans ces trois dossiers, trois journaux et trois dumps présents. Aucun autre fichier supprimé, aucune permission modifiée. Une suppression de fichier ne garantit pas l'effacement physique sur SSD ou dans des sauvegardes externes.

Le script supprime désormais son nouveau pgpass dans un bloc `finally`, succès ou erreur normale, avant le nettoyage de son conteneur. Les journaux restent privés. En cas d'arrêt brutal du processus ou de refus Windows, vérifier localement les temporaires. La commande ciblée suivante ne supprime que les pgpass des dossiers de tentatives avec dump vide et journal, sans manifeste de succès ; elle refuse d'intervenir si l'état Docker est inconnu ou si une sauvegarde est active :

```powershell
node scripts/diagnostics/dev-cloud-05c.mjs cleanup
```

### Preuves de cette correction

- Six tests ciblés **6/6, aucun ignoré** : montage RO et chemin avec espaces/parenthèses, cibles interdites, certificat invalide/clé privée, dates, suppression sélective/idempotente préservant les journaux, refus de nettoyage en cas de sauvegarde active. Commande : `node --test src/tests/dev-cloud-backup-tls.test.mjs`.
- Prévol réel via le lanceur Windows et parsing PowerShell réussis ; certificat lisible depuis ce poste sans modification des ACL.
- Montage RO du certificat réellement testé dans l'image épinglée. Chaîne et nom DNS du pooler **réellement validés** via Node TLS, CA explicite, `rejectUnauthorized: true` et vérification DNS normale, après la seule négociation PostgreSQL SSLRequest. Aucun StartupMessage utilisateur, mot de passe, authentification, SQL ou écriture distante. L'image n'embarque pas le binaire openssl ; aucune installation ajoutée.
- Preuve sans secret dans `test-results/dev-cloud-05c-fix-tls/tls-proof.json`, ignorée par Git. Ce contrôle valide le certificat côté client/pooler ; il ne prouve pas le transport interne pooler/base et ne modifie aucun paramètre SSL Supabase.
- **Dump libpq réel non relancé automatiquement** : la saisie manuelle du mot de passe et un export non vide restent nécessaires. La validation Node TLS n'est pas présentée comme un pg_dump terminé, une restauration ou un GO staging. Aucun audit, migration ou test métier 05A/05B rejoué.
- Contrôles finaux : parsing PowerShell et syntaxe Node réussis, quatre refus de cible reconfirmés avant Docker/secret, `git diff --check` réussi ; six fichiers de mission UTF-8 sans BOM. Scan des 2 325 fichiers suivis et 19 candidats contre 20 valeurs sensibles configurées : aucune correspondance/JWT détecté (contrôle borné, pas certification de l'historique). Preuves ignorées par Git ; aucun ajout à l'index.

## DEV-CLOUD-05C — Sauvegarde réelle partielle et préparation de DEV-CLOUD-05D

**PARTIEL ; application staging ⚠️ Bloqué ; NO-GO bêta maintenu.** Aucune écriture distante, opération production, création de compte ou migration. Les tests DEV-CLOUD-05B restent des preuves synthétiques conservées, pas des tests sur une restauration staging. Ne pas relancer ces tests pour prétendre avoir levé le blocage.

### Ce qui est réellement disponible

- Recherche limitée aux dossiers privés du projet `test-results`, `.codex`, `.agents`, `supabase/.temp`, à la pièce jointe explicitement fournie et aux chemins standards libpq/CLI. Aucun balayage du profil Windows ou de Downloads. Pas d'export catalogue staging complet trouvé. Le fichier `export-local-syntax.json` est explicitement local ; les JSON de réconciliation sont des synthèses, pas des exports du catalogue. Intégrité/provenance d'un export staging indisponible : non vérifiables. Un autre emplacement pourra être examiné après indication de son chemin.
- `GET /v1/projects/rhvyvpuqnsgrgacbwwqf/database/backups` : **HTTP 200, liste vide, PITR false**. Session CLI existante utilisée en mémoire, aucune clé enregistrée ou affichée. Cela ne démontre pas l'offre souscrite, l'absence de toutes sauvegardes internes fournisseur ou une possibilité de téléchargement. Le champ de sauvegarde physique n'est pas renseigné dans la réponse exploitée. L'offre doit être vérifiée dans Dashboard.
- Accès PostgreSQL absent des variables de processus et chemins standards examinés ; aucun secret PostgreSQL associé à staging dans le coffre CLI ciblé. `psql`, `pg_dump`, `pg_restore` non trouvés dans PATH Windows. Les outils PostgreSQL **17.6** sont disponibles dans l'image Docker locale épinglée ; aucun téléchargement nécessaire. Les clés API staging ne suffisent pas pour pg_dump.
- **Sauvegarde Storage réelle effectuée** : un bucket et un fichier téléchargés en lecture seule, métadonnées et SHA-256 enregistrés sous `C:\Users\Nathalie CHARBONNEL\PlanetLS-prive\storage-2026-11-28T18-24-16-000Z-83d8f631-8026-41d9-b2bc-32c560b005d3`. Dossier privé hors Git, héritage ACL désactivé à la racine et accès accordé uniquement au compte Windows courant. Noms d'objets et données personnelles restent dans le manifeste privé, aucun contenu restitué dans les rapports. Empreinte du fichier vérifiée après sauvegarde. Chiffrement disque non vérifié ; ne pas copier ce dossier dans un emplacement partagé.

**S0 PostgreSQL NON RÉALISÉ ; restauration réelle NON EXÉCUTÉE.** La sauvegarde Storage ne fournit pas Auth, données métier, RLS ou historique. Elle n'est pas atomique avec une future sauvegarde DB et devra être recoupée à cette date. Aucun dump PostgreSQL réel placé dans le dépôt, même ignoré. Seul le dump synthétique antérieur reste dans test-results.

### Étape manuelle simple pour débloquer PostgreSQL

1. Ouvrir **planetls-staging**, vérifier la référence `rhvyvpuqnsgrgacbwwqf`. Dans les réglages de l'organisation, relever seulement le nom de l'offre. Dans **Database → Backups**, constater les possibilités proposées, sans lancer Restore. Ne pas modifier l'offre ou activer PITR dans cette mission.
2. Ouvrir **Connect**. Choisir **Session pooler**, port **5432**, pour éviter les contraintes IPv6 de la connexion directe. Relever uniquement les champs **Host** et **User**. User doit être `postgres.rhvyvpuqnsgrgacbwwqf`. La connexion directe `db.rhvyvpuqnsgrgacbwwqf.supabase.co`, user `postgres`, est aussi acceptée. Le transaction pooler 6543 est refusé.
3. Utiliser le mot de passe PostgreSQL staging déjà connu ou conservé dans votre gestionnaire privé. Ce n'est pas le mot de passe du compte Supabase ni une clé API. **S'il est inconnu, arrêter sans le réinitialiser** : cette mission n'autorise aucun changement distant. Ne rien transmettre dans le chat.
4. Dans le terminal PowerShell VS Code, à la racine du projet, avec Docker démarré, lancer :

```powershell
# Prévol sans secret, sans connexion distante et sans création de fichier privé
node scripts/diagnostics/dev-cloud-05c.mjs backup --check

# Sauvegarde guidée : Host, User, puis mot de passe masqué demandés dans le terminal
node scripts/diagnostics/dev-cloud-05c.mjs backup
```

Le script refuse les couples hôte/utilisateur hors staging avant connexion ; utilise TLS `verify-full`, trust store système du client libpq 17, service explicite et session SQL read-only. Ne pas contourner une erreur de certificat. Les variables Windows PG* héritées ne sont pas injectées dans le conteneur. Il ne lie pas le projet CLI, ne crée pas de rôle distant temporaire et n'utilise aucun db push/reset/repair. Un conteneur client éphémère a besoin du réseau pour lire staging mais ne publie aucun port ni serveur. Le seul montage est le nouveau dossier privé de sauvegarde. Nettoyage limité au conteneur identifié par nom/label/image.

La commande crée un **nouveau dossier privé**, sans écraser les sauvegardes : `staging.dump` (custom, tous schémas accessibles), `roles-without-passwords.sql`, `toc.txt`, journaux privés, manifeste/empreinte et les deux fichiers libpq de connexion. Le mot de passe PostgreSQL reste dans `pgpass.conf` sous les ACL privées ; ne pas partager ce dossier ni ses journaux. La copie temporaire interne est mode 600. Aucun secret dans les arguments, l'historique de commande ou la configuration Git. Un échec de droits ou de dump conserve les artefacts incomplets à titre privé et **ne valide jamais S0**. La saisie réelle, la connexion TLS et l'export complet n'ont pas été testés faute de mot de passe disponible : seul le prévol est validé ici.

Le lanceur Node encode explicitement les scripts pour Windows PowerShell 5.1 : accents corrects avec sources UTF-8 sans BOM. Ne pas remplacer ces commandes par `powershell -File`, qui lit mal cet encodage sur ce poste.

5. Conserver aussi l'export catalogue déjà exécuté, s'il existe, dans `PlanetLS-prive`, avec son nom d'origine/date et la référence de projet attestée. Un SHA-256 vérifie l'intégrité d'un fichier, pas à lui seul sa provenance. Il suffit de communiquer le **chemin du dossier**, jamais les mots de passe ou chaînes complètes, pour reprendre la mission.
6. Avant de déclarer la sauvegarde complète, examiner **en privé** la table des matières : public, auth, storage, supabase_migrations, contraintes/index/séquences, policies/ACL/fonctions/triggers ; comparer les objets et données attendus aux preuves A/B. Le dump des rôles conserve les attributs et memberships sans mots de passe ; revoir notamment INHERIT, SET et ADMIN OPTION PostgreSQL 17. Les personnalisations auth/storage, clés de chiffrement éventuelles et configurations de plateforme demandent un inventaire séparé. Un export réussi n'est pas une restauration réussie. Les [limites Supabase](https://supabase.com/docs/guides/platform/backups) et la [procédure officielle de restauration](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore) restent applicables ; ne pas appliquer leurs opérations distantes à staging dans cette mission.

### DEV-CLOUD-05D — Plan candidat exact, pas un diff déployable

`config/dev-cloud-05d-plan.json` fixe huit références, l'ordre proposé et leurs SHA-256. `deploymentBlocked: true`, `remoteWritesAuthorized: false`, `stagingRestoreVerified: false` ; aucun lanceur ne les applique. L'ordre sépare la garde de sécurité des attributs puis les dépendances contractuelles :

| Ordre | Version | Objectif / validation restante sur restauration réelle |
| --- | --- | --- |
| 1 | 20261016100000 | profiles, protection rôle/catégorie/statut ; vérifier policies existantes, héritages et TRUNCATE effectif après REVOKE, y compris PUBLIC et rôles parents. |
| 2 | 20260922120000 | service_mode nullable ; rechercher valeurs incompatibles si colonne déjà partiellement présente. |
| 3 | 20261005143000 | latitude/longitude/geocoded_at ; contraintes et conservation des valeurs. |
| 4 | 20260920120000 | collaboration_id, brouillons/versions ; comparer FK/index/fonctions, pas seulement la colonne. |
| 5 | 20260920130000 | accords/gel et RPC ; dépend 4 ; tester participants, révision et refus tiers. |
| 6 | 20260920140000 | attribution devis ; dépend demandes/devis/statuts ; tester erreurs/concurrence et absence d'effets sur l'existant. |
| 7 | 20260921120000 | multi-collaborations ; prévisualiser l'unicité existante et les couples de participants. |
| 8 | 20260921130000 | signatures/activation ; dépend 4/5/7 ; vérifier EXECUTE effectif, transitions, preuves de signature et calendrier. |

**Le diff final n'est pas déterminable sans catalogue complet et restauration représentative.** Ces huit sources sont des candidats ; une version absente du registre peut avoir ses objets déjà présents. Ne pas les concaténer ni les exécuter sur staging. Le script de reconstitution 05B et ses 59 sources historiques ne sont jamais une procédure d'upgrade. Inspections historiques exclues du rejeu ; source Storage non inventée. La migration Storage historique manquante peut être traitée par comparaison des objets restaurés et conservation explicite de l'existant, sans reconstruction arbitraire ni repair du registre. Aucun ajout de missions.service_label.

**Avant :** prouver cible staging et séparation production, disposer de S0 réellement restauré en environnement isolé, neutraliser les effets externes, analyser les privilèges hérités/SECURITY DEFINER et les triggers auth, comparer les données existantes et tous les effets des huit sources. Pour le test SQL, un PostgreSQL isolé permet l'inspection des données ; pour les tests Auth/API/Storage, il faut aussi des services Supabase compatibles. Ne pas déclarer le MFA testé avec PostgreSQL seul.

**Pendant qualification isolée :** conserver un état avant, appliquer le diff adapté avec arrêt sur erreur ; tester identité réelle SQL (pas un JWT forgé), SELECT/INSERT/UPDATE propres et interdits, champs d'autorisation immuables, DELETE/TRUNCATE refusés aux clients et rôles hérités, accès serveur après authentification normale. Tester création et reprise de brouillon, accord, signature, activation, rejet des tiers, montants/statuts, duplication et révisions concurrentes. Comparer profils/Auth/logements et toutes les lignes préexistantes, séquences, FK/index, RLS/grants/owners/search_path/EXECUTE, Storage privé et empreintes. Documenter les écarts avec les doublures auth.uid/storage.buckets du modèle synthétique.

**Retour arrière :** rollback avant commit à vérifier pour chaque lot sur restauration représentative. Après commit, aucun DROP de colonnes/tables ni inverse des REVOKE improvisé. Une restauration de S0 implique fenêtre de maintenance, perte potentielle des écritures postérieures, DB/Auth/Storage cohérents et autorisation distincte ; la tester d'abord sur une autre cible isolée. Aucun rollback complet des contrats validé dans 05B. Les effets externes ne sont pas annulés par une restauration DB.

**GO technique staging** seulement si tous ces contrôles passent, S0 restauré et récent, diff SQL final/empreintes et plan de retour approuvés, écriture staging explicitement autorisée. **NO-GO** tant qu'un de ces gates manque, ou qu'un accès croisé/grant dangereux persiste. Après application autorisée, vérifier registre/objets, comptages/empreintes et parcours réels ; ne pas réparer le ledger pour masquer un échec. **GO bêta publique distinct : NO-GO maintenu**, sans déplacement des autres P0/P1 ni activation automatique de connexion rapide Cloud/MFA admin.

### Vérifications propres à cette mission

Réellement exécutés : GET ciblé des métadonnées backup ; sauvegarde et contrôle d'intégrité Storage ; parsing des deux scripts PowerShell ; prévol Docker du client 17.6 ; syntaxe shell du dump dans un conteneur sans réseau ; quatre refus avant Docker pour production directe, production via pooler, loopback et utilisateur altéré. Les tests synthétiques 05B ne sont pas relancés. Aucune restauration réelle, application des huit sources sur staging restauré, recette Auth/contrats/MFA, typecheck applicatif, E2E ou navigateur revendiqués. Les scripts et documents sont les seuls changements 05C ; les corrections applicatives antérieures restent préservées.

Checkpoint contrôlé : huit empreintes du plan conformes aux sources, manifest et octets Storage privés vérifiés, scripts Node syntaxiquement valides, fichiers 05C UTF-8 strict sans BOM et `git diff --check` réussi. Scan local des **2 325 fichiers suivis et 17 candidats non suivis** contre 19 valeurs sensibles configurées : zéro correspondance de secret/JWT ; seul marqueur de clé privée dans le test négatif fictif déjà revu en 05B. Pas de certification exhaustive de l'historique Git. Dossier privé de backup hors dépôt, fichiers d'environnement et test-results ignorés ; aucun ajout à l'index. La création d'une racine privée neuve sur un autre ordinateur est prévue par l'assistant ; ce parcours non exécuté ici reste à qualifier sur cet ordinateur. Le fonctionnement quotidien Cloud sur le deuxième ordinateur reste à vérifier indépendamment.

## DEV-CLOUD-05B — Qualification et sauvegarde, clôture du 28 novembre 2026

**Verdict PARTIEL, NO-GO bêta maintenu.** Le registre des preuves B01–B07 et le plan minimal S0–S4 sont dans le Master Plan. La comparaison exacte annoncée manuellement est 75 locales / 61 distantes / 59 communes / 16 locales seules / deux distantes seules. Elle remplace les estimations DEV-CLOUD-05A conservées plus bas. Aucun changement staging ou production dans cette mission.

### Utilisation sur chacun des deux ordinateurs

Le quotidien reste `npm run dev` ou `npm run dev:cloud`, configuration staging privée `.env.cloud.local`. Docker n'est nécessaire que pour les tests isolés. `npm run dev:local` et `npm run dev:setup` restent strictement locaux. Ne pas copier des configurations globales Windows pour résoudre une erreur de cible : le lanceur valide le fichier choisi et neutralise les anciennes variables héritées dans son enfant. La connexion rapide Cloud et l'administration rapide restent désactivées sans les preuves de comptes dédiés et MFA.

Pour reproduire uniquement la qualification SQL, depuis PowerShell à la racine :

```powershell
node scripts/diagnostics/dev-cloud-05b-local.mjs
node scripts/diagnostics/dev-cloud-05b-local.mjs --execute --fresh
node scripts/diagnostics/dev-cloud-05b-local.mjs --execute
```

La première commande prépare seulement un manifeste privé. Les deux autres utilisent l'image locale épinglée par SHA-256 dans le pilote, Docker Desktop Linux sur son named pipe local, aucun réseau/port/montage hôte, et suppriment seulement leur propre conteneur identifié par UUID/label/image. Aucun téléchargement automatique. Sur le deuxième ordinateur, vérifier la disponibilité de cette image ; une image différente impose revue et nouvelle qualification, pas suppression du contrôle. Les rapports `qualification-fresh.json` et `qualification-existing.json`, sources/empreintes et dump fictif sont ignorés dans `test-results/dev-cloud-05b/`. Ce n'est pas Supabase complet : Auth réel, API, services Storage, migrations Storage historiques et héritages staging ne sont pas reproduits.

### S0 : procédure de sauvegarde préparée, non exécutée

L'export SQL Editor de catalogue est un inventaire, **pas une sauvegarde restaurable**. L'offre et les sauvegardes disponibles doivent être vérifiées dans Dashboard **planetls-staging** → Database → Backups ; ne pas cliquer Restore sur staging. Selon l'offre, les possibilités diffèrent. Les backups PostgreSQL excluent les fichiers Storage et les mots de passe de certains rôles personnalisés : [documentation Supabase](https://supabase.com/docs/guides/platform/backups). Ne pas déclarer S0 acquis sur la seule présence d'une sauvegarde dans Dashboard.

1. Dans Dashboard staging → Connect, choisir la connexion directe ou le **session pooler**, relever localement hôte, port, utilisateur et base. Vérifier la référence rhvyvpuqnsgrgacbwwqf (hôte direct ou suffixe utilisateur du pooler). Ne jamais sélectionner le projet dyqlixssykeecvtqmcxh. Les clés API ne remplacent pas le mot de passe PostgreSQL. Si ce mot de passe n'est pas disponible, arrêter : ne pas le réinitialiser dans cette mission et ne pas l'envoyer dans le chat.
2. Installer/utiliser les outils PostgreSQL 17 compatibles 17.6. Créer **hors dépôt**, dans un dossier privé chiffré, un fichier de service libpq et un fichier pgpass protégé par les ACL Windows du seul utilisateur. Le service nommé `planetls_staging_backup` définit host/port/dbname/user et TLS `sslmode=verify-full` avec le certificat requis par le fournisseur. Le fichier pgpass contient le mot de passe localement saisi. Ne mettre aucun secret dans les arguments de commande ou l'historique PowerShell. Configurer PGSERVICEFILE et PGPASSFILE pour ces fichiers privés, seulement dans ce terminal ; vérifier TLS et la référence avant toute connexion. Si verify-full échoue, corriger la chaîne de confiance, pas dégrader TLS.
3. Créer un dossier de sortie privé hors Git. La commande indicative ci-dessous doit être exécutée seulement après vérification de cible, droits, chemins et versions ; elle n'a pas été exécutée par cette mission. Le mode read-only renforce l'interdiction d'écriture. Conserver ACL/propriétaires : ne pas ajouter --no-acl/--no-owner pour masquer des erreurs.

```powershell
$env:PGSERVICEFILE = 'C:\PlanetLS-prive\pg_service.conf'
$env:PGPASSFILE = 'C:\PlanetLS-prive\pgpass.conf'
$env:PGOPTIONS = '-c default_transaction_read_only=on -c statement_timeout=0'
pg_dump --dbname=service=planetls_staging_backup --format=custom --verbose --file='C:\PlanetLS-prive\staging-20261128.dump'
if ($LASTEXITCODE -ne 0) { throw 'Sauvegarde incomplète : ne pas poursuivre' }
pg_restore --list 'C:\PlanetLS-prive\staging-20261128.dump' > 'C:\PlanetLS-prive\staging-20261128-toc.txt'
Get-FileHash -Algorithm SHA256 'C:\PlanetLS-prive\staging-20261128.dump'
Remove-Item Env:PGOPTIONS
```

4. Contrôler dans la table des matières et le journal : schéma public, données métier, **auth** (identités, utilisateurs et autres tables nécessaires), **supabase_migrations.schema_migrations**, **storage** (buckets/objets/métadonnées), fonctions, triggers, policies, grants et extensions. Sans filtre de schéma pg_dump vise les objets accessibles non système ; les objets gérés par extensions, exclusions du fournisseur ou droits insuffisants peuvent limiter l'archive. Une erreur d'accès n'autorise ni élargissement de droits ni archive présentée comme complète. Noter toute omission et choisir avec le fournisseur un export autorisé complémentaire. Auth contient des données sensibles, notamment des empreintes : archive privée uniquement, aucune inspection de mots de passe ou publication. Les rôles globaux ne sont pas contenus dans pg_dump : inventorier leurs attributs, memberships et ACL depuis l'export de catalogue, préparer un mapping explicite pour l'instance isolée, sans extraire de mots de passe globaux.
5. **Storage fichiers :** avec un outil de lecture autorisé limité au staging, inventorier tous les buckets, paginer les objets (y compris imbriqués), télécharger les octets dans le stockage privé et produire bucket/chemin/taille/SHA-256. Ne pas enregistrer de liens signés ni de clés dans le manifeste. Distinguer objets privés/publics, politiques SQL, réglages MIME/taille du bucket et configuration du service. Métadonnées et fichiers doivent correspondre à une fenêtre cohérente ; si l'application écrit durant la sauvegarde, documenter cette limite ou planifier une fenêtre sans écritures. Aucun téléchargement Storage réel réalisé ici.
6. Consigner séparément la configuration de plateforme non incluse : Auth providers, redirect URLs, secrets de services, SMTP, paramètres Storage, extensions/publications et configuration des rôles. Export sensible chiffré et privé, jamais Git. Vérifier date, complétude et lisibilité de l'archive, pas seulement le hash.

### Restauration de qualification, jamais sur staging

Préparer une instance **Supabase isolée** compatible PG17.6 avec services et extensions nécessaires ; PostgreSQL nu ne suffit pas pour valider Auth/Storage. Cible sans accès réseau à production/staging pour les flux sortants, emails/webhooks/paiements externes neutralisés. Utiliser un service libpq distinct désignant uniquement l'instance isolée, prouver son identité avant restauration. Préparer rôles/extensions et mapping d'owners à partir du manifeste, traiter les collisions des schémas gérés par Supabase dans un plan revu. Ne jamais utiliser --clean ou supprimer des objets pour faire passer une restauration sur une base existante.

Sur cible vierge préparée seulement : prévisualiser `pg_restore --list`, restaurer avec `pg_restore --exit-on-error --single-transaction --dbname=service=planetls_restore_isole <archive>`, sans PGOPTIONS read-only hérité. En cas d'incompatibilité d'objets gérés, arrêter et préparer une sélection TOC documentée ; aucune exclusion improvisée. Restaurer les fichiers Storage uniquement dans le service isolé, puis comparer nombres, empreintes, références Auth/profiles, ledger, séquences, contraintes/index, RLS/ACL/héritages, owners/search_path des fonctions, triggers et RPC. Tester accès propres/refus inter-comptes, connexion normale et MFA sans produire d'effets externes. Aucune restauration réelle staging préparée ici ; le rollback futur exige S0 restauré et une décision distincte. Conserver l'instance de validation et les sauvegardes selon une rétention privée explicite.

### Résultats et limites de clôture

Le pilote passe sur base fraîche et sur modèle existant : dépendances des huit corrections minimales, conservation des deux profils et du logement préexistants, garde de rôle, isolation de lecture profiles, privilèges TRUNCATE retirés, contraintes service_mode/géographiques, droits EXECUTE des RPC signatures. Idempotence service_mode/géolocalisation et rollback transactionnel service_mode testés. Dump/restore **synthétiques** passent avec comparaison profils et contrôle ACL TRUNCATE ; aucun backup réel staging réalisé. Les politiques/ACL des contrats et transitions métier ne sont pas intégralement validées par ces tests SQL.

Les 15 tests de configuration/environnement et setup passent. Le premier lancement Node dans le sandbox a rencontré EPERM sur le chemin utilisateur Windows ; relance hors restriction réussie. Pas de nouveau build, typecheck global ou navigateur : aucun code applicatif/TSX modifié dans DEV-CLOUD-05B. Validation de l'autre ordinateur restante ; les tests de cet ordinateur ne la remplacent pas. L'export intégral privé, les memberships effectifs distants, la source historique Storage et la restauration S0 réelle restent les gates de DEV-CLOUD-05C. Aucun diagnostic manuel déjà effectué n'a été redemandé ni réexécuté sur staging.

Clôture technique : **80 étapes terminées pour chacun des deux scénarios**, dont les applications du socle ; ce nombre n'est pas un nombre de tests unitaires indépendants. Les deux conteneurs ont été supprimés après vérification de leur propriété. `git diff --check` et décodage UTF-8 strict sans BOM des trois fichiers de mission réussis. Scan des **2 325 fichiers suivis et 12 candidats non suivis**, contre 19 valeurs sensibles configurées et des signatures de clés : une alerte dans `src/tests/isolated-search-run.test.mts`, revue comme marqueurs privés volontairement fictifs de tests négatifs (pas de clé réelle). Les fichiers d'environnement et le dump sont bien ignorés. Ce contrôle ne certifie pas l'historique Git ni toutes les formes possibles de secret ; relire le diff et appliquer le contrôle habituel avant tout checkpoint autorisé. Aucun fichier ajouté à l'index.

État DEV-CLOUD-02 du 28 novembre 2026 : les cibles staging et production sont identifiées sur preuve manuelle de la propriétaire. **Le mode Cloud est configuré pour `planetls-staging`**. Les clés staging ont été obtenues par la session CLI Supabase existante, validées puis enregistrées uniquement dans `.env.cloud.local`, sans affichage. Le NO-GO bêta reste en vigueur ; la compatibilité applicative et la connexion rapide Cloud restent partielles.

## Commandes PowerShell

| Commande | Usage | État actuel |
| --- | --- | --- |
| `npm run dev` | Développement quotidien Cloud | `planetls-staging` exclusivement, protections actives |
| `npm run dev:cloud` | Même lancement Cloud, explicite | Même cible staging |
| `npm run dev:local` | Application avec Supabase local pour tests isolés | Disponible, Docker et Supabase local requis |
| `npm run dev:setup` | Initialiser les quatre comptes de test locaux | Conservé, ne prépare jamais le Cloud ; ne pas lancer pour le travail quotidien |

Les lanceurs affichent `CLOUD` ou `LOCAL`, sans clé ni mot de passe. Ils écoutent uniquement sur `127.0.0.1`, port 3000 par défaut. Exemple pour un port libre : `npm run dev:local -- --port 3103`.

`npm run dev:webpack` est un alias du mode Cloud protégé. Ne pas utiliser directement `next dev`, ni remplacer les variables pour contourner le refus de démarrage.

## Configuration de chaque ordinateur

Après l'installation des dépendances du dépôt, préparer deux fichiers **ignorés par Git**, en UTF-8 sans BOM. Ne pas transférer leurs secrets dans un commit, un ticket ou une conversation.

### Cloud : `.env.cloud.local`

Ce fichier contient les quatre variables du **même projet Supabase de développement confirmé** :

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://rhvyvpuqnsgrgacbwwqf.supabase.co
SUPABASE_URL=https://rhvyvpuqnsgrgacbwwqf.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
```

Les deux URL doivent être identiques, sous la forme `https://<référence>.supabase.co`. La clé publique doit être une clé JWT `anon` et la clé serveur une clé JWT `service_role`, toutes deux portant la référence du même projet. Les nouvelles clés opaques ne sont pas prises en charge par ce contrôle : le démarrage les refuse plutôt que de supposer leur provenance. La lecture des claims vérifie leur cohérence, pas leur signature ; Supabase reste responsable de leur authentification.

La configuration initiale de DEV-CLOUD-01, copiée depuis `.env`, était en réalité celle de **production** (`dyqlixssykeecvtqmcxh`). Le verrou l'a refusée avant tout démarrage. DEV-CLOUD-02 a remplacé ensemble les quatre valeurs de `.env.cloud.local` par celles de `planetls-staging`, après lecture des clés via le CLI authentifié et contrôle de leurs références. `.env` et ses autres paramètres sont conservés sans modification ; ne pas l'utiliser directement pour développer. Ne jamais changer uniquement les URL en conservant les clés de production : ce mélange est refusé. Ne jamais coller les clés dans une conversation.

Sur l'autre ordinateur, renseigner le même projet staging, avec ses clés, dans `.env.cloud.local`. Ne pas recopier automatiquement `.env`, qui contient ici la configuration de production. Aucun fichier secret n'est synchronisé par Git.

### Tests locaux : `.env.supabase-local.local`

Ce fichier contient uniquement les identifiants de test propres à la base locale du poste :

```dotenv
PLS_LOCAL_OWNER_EMAIL=
PLS_LOCAL_OWNER_PASSWORD=
PLS_LOCAL_CONCIERGE_EMAIL=
PLS_LOCAL_CONCIERGE_PASSWORD=
PLS_LOCAL_PROVIDER_EMAIL=
PLS_LOCAL_PROVIDER_PASSWORD=
PLS_LOCAL_ADMIN_EMAIL=
PLS_LOCAL_ADMIN_PASSWORD=
```

Sur ce poste, les huit valeurs de DEV-LOGIN-02 ont été copiées dans ce fichier. Les quatre comptes locaux restent conservés. Sur un nouveau poste de tests, l'initialisation locale peut générer les comptes manquants et enregistrer ces valeurs avec `npm run dev:setup`, uniquement lorsqu'un provisionnement local est effectivement voulu. Les comptes existants ne sont pas réinitialisés et les incohérences provoquent un arrêt.

Les URL et clés locales ne viennent pas de ce fichier : `dev:local` et `dev:setup` les obtiennent de la CLI Supabase installée dans le projet, après `npx supabase start`. La seule API acceptée est `http://127.0.0.1:54321`. Aucun `db reset` n'est nécessaire ni exécuté.

`dev:setup` écrit désormais exclusivement `.env.supabase-local.local` ; il ne modifie plus `.env.local` et ne touche jamais `.env.cloud.local`.

## Confirmation du projet Cloud

Le fichier sans secret `config/dev-cloud-target.json` contient la confirmation de développement suivante, déclarée manuellement par la propriétaire le 28 novembre 2026 :

| Environnement | Projet | Référence | Source |
| --- | --- | --- | --- |
| Développement | Supabase `planetls-staging`, Healthy | `rhvyvpuqnsgrgacbwwqf` | Tableau de bord Supabase vérifié manuellement |
| Production | Vercel `planetls-betav1`, branche `master` | `dyqlixssykeecvtqmcxh` | SUPABASE_URL et NEXT_PUBLIC_SUPABASE_URL vérifiées manuellement |

Ce sont des preuves manuelles fournies par la propriétaire, **pas une lecture automatique réussie de Vercel**. Le statut `confirmed-development` autorise la seule référence staging ; il ne certifie pas que les secrets locaux sont corrects. La référence de production reste dans la liste interdite.

Pour toute future modification des cibles, une revue doit établir :

1. La référence exacte du projet destiné au développement.
2. Les références effectivement utilisées par la production Vercel et les autres environnements de production concernés.
3. L'absence de partage du projet de développement avec ces environnements.
4. La provenance de ces preuves et la date de vérification.

Les références ne sont pas des secrets ; aucune clé ne doit figurer dans ce fichier. Un projet figurant dans la liste de production reste refusé avant le démarrage, même s'il possède des clés techniquement cohérentes.

Les échecs automatiques Vercel de DEV-CLOUD-01 restent des échecs : connecteur 403 et CLI Vercel sans identifiants. La nouvelle preuve manuelle lève l'incertitude sur les deux références, sans transformer ces échecs en succès. La session du **CLI Supabase**, distincte de celle du CLI Vercel, a permis la lecture des clés staging. Le serveur Cloud a ensuite démarré avec cette configuration.

**Correction de provenance :** les 200 comptes Auth, 166 profils et quatre alias historiques recensés auparavant ont été lus avec la configuration `.env`, qui correspond à la production. Ils ne constituent donc ni un inventaire staging ni une preuve de comptes staging dédiés aux tests. L'inventaire GET réel de staging compte **2 utilisateurs Auth et 2 profils actifs : owner et provider**. Les quatre alias historiques y sont absents. Aucune nouvelle requête de production n'a été effectuée pour confirmer l'ancien inventaire.

## Priorités et isolation

Next.js recherche normalement : `process.env`, `.env.development.local`, `.env.local`, `.env.development`, puis `.env`. Les fichiers historiques sont conservés, avec leurs autres variables.

Les lanceurs valident d'abord **ensemble les quatre variables Supabase** de la source du mode choisi : `.env.cloud.local` pour CLOUD, statut de la CLI Supabase pour LOCAL. Une configuration dédiée absente, incohérente, ambiguë ou de production provoque toujours un refus ; les variables du terminal ne servent jamais de repli.

Après cette validation seulement, les quatre variables héritées du terminal sont remplacées **dans le processus enfant**, quelle que soit leur casse sous Windows. Les paramètres NextAuth et identifiants contrôlés par le lanceur sont normalisés de la même façon. Les autres variables (dont PATH) sont préservées. Une ancienne injection d'extension VS Code ou de PowerShell ne peut donc ni choisir la production ni empêcher un démarrage staging valide. Un avertissement affiche uniquement les noms des variables ignorées, jamais leur contenu. Aucune variable du terminal parent, de Windows ou de VS Code n'est modifiée.

### Windows / VS Code : correction DEV-CLOUD-04A

Cause identifiée sur le poste personnel : la collection persistée `terminal.integrated.environmentVariableCollectionsV2` du workspace PlanetLS contient les quatre variables Supabase sous l'extension **Python Environments** (`ms-python.vscode-python-envs`). Elles correspondent exactement aux quatre valeurs de `.env` historique, donc aux URL/clés de production. Les valeurs n'ont pas été affichées. Les scopes Windows utilisateur/système et le processus Codex inspecté ne portent pas ces variables ; aucune injection correspondante n'a été trouvée dans les paramètres VS Code utilisateur/workspace ni dans les profils PowerShell inspectés. Le terminal intégré de l'utilisateur reçoit une collection d'extension différente de l'environnement de contrôle propre, ce qui explique la validation précédente et l'échec ultérieur dans VS Code.

L'ancien lanceur rejetait toute différence avec `process.env` avant de construire son environnement. Depuis DEV-CLOUD-04A, **la source dédiée validée est prioritaire**, puis les valeurs héritées et leurs alias de casse sont retirés du seul environnement enfant. Il ne faut plus supprimer manuellement les variables du terminal pour démarrer PlanetLS.

Procédure sur chacun des deux ordinateurs :

1. Utiliser les lanceurs mis à jour du projet et renseigner les quatre paramètres staging dans `.env.cloud.local`, ignoré par Git. Ne pas copier les anciennes clés de `.env` production.
2. Dans le terminal PowerShell de VS Code, lancer directement `npm run dev` (ou `npm run dev:cloud`). Aucun `Remove-Item Env:...`, changement global Windows ou désactivation d'extension n'est requis.
3. Pour les tests isolés, démarrer Docker/Supabase local puis `npm run dev:local`. Les éventuelles clés Cloud héritées seront remplacées par les clés locales validées de la CLI.

Le mécanisme est commun aux deux ordinateurs ; la source d'injection n'a été inspectée que sur le poste personnel. Le refus de production, les validations de clés/ref/rôles, les doublons dans un fichier et les incohérences entre les deux URL restent bloquants. Ne pas utiliser `next dev` directement pour contourner ces validations. Le rappel de sécurité Next.js préexistant peut interrompre un premier lancement ; relancer la même commande dans ce cas, sans changer les variables. Sa mise à niveau reste dans le chantier de sécurité existant.

Chaque lancement génère un secret de session de développement temporaire, utilisé à la fois pour `NEXTAUTH_SECRET` et `AUTH_SECRET`. Les URL NextAuth, Auth et site sont fixées à l'adresse loopback du port choisi. Une session ouverte avant un redémarrage peut donc demander une nouvelle connexion. Les secrets historiques et variables non concernées ne sont pas réécrits.

Les caches Next.js sont séparés : `.next-dev-cloud` et `.next-dev-local`, ignorés par Git. Un changement de mode nécessite de fermer l'ancien serveur et d'ouvrir une session normale dans le nouveau. Ne pas lancer deux serveurs du même mode partageant le même cache.

## Destination des inscriptions et données

Le formulaire appelle `/api/auth/register`, qui utilise `NEXT_PUBLIC_SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY`. Auth, profils et données serveur utilisent donc le projet choisi par le lanceur. Le client navigateur reçoit son URL et sa clé publique du même ensemble. Les routes Storage examinées utilisent `SUPABASE_URL` ou `NEXT_PUBLIC_SUPABASE_URL`, rendues identiques.

| Mode | Inscription, profils, données et nouveaux accès Storage |
| --- | --- |
| Cloud correctement configuré | `planetls-staging` sur `rhvyvpuqnsgrgacbwwqf` exclusivement |
| Local | Instance Supabase de tests sur `127.0.0.1:54321` |

Le contrôle porte sur les clients configurés ; il ne réécrit pas les URL de médias déjà persistées dans les données. Une mauvaise clé ou une origine contradictoire bloque le lancement. La séparation de configuration ne remplace ni les permissions applicatives ni les RLS. Aucune inscription Cloud de diagnostic n'a été créée.

## Connexion rapide

Le mécanisme DEV-LOGIN-01 reste limité à Supabase local et au serveur de développement loopback. Il utilise les comptes de `.env.supabase-local.local`, puis le parcours normal NextAuth/Supabase. Il ne prouve pas l'application d'un MFA administrateur.

En mode Cloud, le lanceur force le drapeau de connexion rapide à `false` et neutralise les identifiants locaux et mots de passe de repli. Le verrou d'URL locale de la route est conservé. Aucun mot de passe Cloud n'est prérempli ou transmis par cette route.

Solution Cloud à étudier après confirmation : liste explicite des comptes exclusivement de test ; sélection d'un espace sans mot de passe dans le navigateur ; opération serveur contrôlant mode, Host, Origin et liste autorisée, puis authentification réelle via NextAuth et Supabase à partir d'identifiants serveur autorisés. Aucun secret dans la réponse ou les journaux, aucune création de compte ou réinitialisation implicite. Le rôle vient toujours du profil authentifié, jamais du choix de l'espace. **Cette solution n'est ni implémentée ni activée.** Le compte administrateur reste exclu tant que le parcours MFA complet n'est pas démontré.

Les alias historiques identifiés appartiennent à l'inventaire désormais attribué à la production. Ils ne doivent pas être importés automatiquement comme comptes staging. La variable historique `WORKSPACE_PASSWORD` ne constitue pas une preuve de mot de passe staging valide. Aucune tentative d'authentification distante ni récupération d'empreinte n'a été effectuée dans DEV-CLOUD-02.

## Diagnostic applicatif : portée des preuves

La lecture staging réelle renvoie `42703` pour `profiles.service_mode`. La comparaison de l'OpenAPI staging aux **57 colonnes** de `CURRENT_PROFILE_SELECT` identifie **service_mode comme seule colonne manquante dans cette projection**. Cela ne certifie pas tout le schéma de l'application. L'anomalie connue en local existe donc aussi sur staging. Aucune migration appliquée.

- `/api/profiles/current` requiert une session et lit notamment `service_mode` via `CURRENT_PROFILE_SELECT`. Sans session, la route renvoie 401. La projection SQL réelle staging échoue ; un chargement HTTP authentifié reste à réaliser, sans inventer de session ni contourner NextAuth.
- `/api/billing/history` refuse les rôles propriétaire et artisan avec 403 avant toute lecture de facturation. Les rôles autorisés sont concierge, concierge_pro, admin et super_admin. Un 403 dans un espace propriétaire/artisan peut donc correspondre à la règle actuelle ; l'origine exacte d'un incident staging reste non reproduite.
- `/api/weather` renvoie 422 lorsque les trois champs city, location et service_area sont vides. Ces colonnes existent sur staging et les deux profils ont ces champs non renseignés. La condition de 422 est donc présente dans les données staging ; son HTTP authentifié n'a pas été rejoué. Les deux profils ont aussi un onboarding incomplet.

Les constats distinguent lectures GET staging et interprétation du code : aucune réponse authentifiée n'est simulée pour établir un succès. La table stripe_events existe dans l'OpenAPI staging. Aucune migration ni correction de permission, météo ou facturation n'est appliquée dans cette mission.

## Limites conservées

RLS local, absence de `profiles.service_mode` dans les deux bases examinées et exigences MFA restent dans leurs chantiers existants. Le serveur Next.js installé émet également son avertissement de sécurité connu ; aucune dépendance n'est modifiée ici. Le code Cloud ne consulte pas le statut Docker/Supabase local : seule la branche LOCAL appelle la CLI. `npm run dev` a démarré et servi `/login` en HTTP 200 avec `DOCKER_HOST=tcp://127.0.0.1:1` pour ce seul processus ; aucun conteneur n'a été arrêté ou modifié. Docker n'est donc pas requis par le lancement Cloud testé.

Validation DEV-CLOUD-02 : `dev:cloud` et `dev` démarrent sur staging ; 16 tests ciblés réussis, typechecks application/Playwright réussis, ESLint ciblé réussi. Edge desktop et mobile : formulaire visible, pas de débordement horizontal, sélecteur rapide absent ; API de connexion rapide 404 et trois API privées 401 sans session. Captures ignorées dans `test-results/dev-cloud-02/`. Les connexions authentifiées aux quatre espaces ne sont pas validées, faute de comptes staging correspondants. La préparation du second ordinateur n'a pas été exécutée. Le verdict global reste PARTIEL et le NO-GO bêta est maintenu.

## Inventaire staging DEV-CLOUD-03 — 28 novembre 2026

La saisie manuelle des quatre variables est confirmée : URL, références et rôles JWT concordent pour `rhvyvpuqnsgrgacbwwqf` ; la configuration de production reste refusée et les secrets restent ignorés par Git. La production Supabase est nommée `planetls-beta-v2`, selon la vérification manuelle de la propriétaire. Aucun inventaire de production n'est relancé.

Les décomptes suivants viennent de lectures GET staging et de compteurs exacts REST, sans copie de données personnelles dans le rapport :

| Élément | Quantité | Limite ou conséquence |
| --- | ---: | --- |
| Utilisateurs Auth | 2 | Pagination effective ; le compteur estimé à 10 de l'interface n'est pas un décompte exact |
| Profils | 2 | 1 owner et 1 provider, actifs, Auth correspondant, onboarding incomplet |
| Conciergeries | 0 | Décompte des profils concierge ; aucun espace connecté de ce rôle à recetter |
| Artisans | 1 | Profil provider existant, non certifié comme compte de test |
| Logements `housing` | 1 | Contenu et appartenance métier non qualifiés dans ce contrôle |
| Biens `properties` | 0 | Table distincte de housing, ne pas confondre les deux décomptes |
| Missions | 0 | Aucune mission représentative |
| Collaborations | 0 | Aucune collaboration représentative |
| Devis / demandes | 0 / 0 | Aucun parcours commercial alimenté |
| Interventions artisan | 0 | Aucun planning artisan alimenté |
| Séjours / factures | 0 / 0 | Aucun scénario alimenté |
| Contrats de service | 0 | Les versions ne sont pas trouvées dans le cache REST |
| Catégories / rôles de référence | 6 / 0 | user_roles vide, sans préjuger du résolveur de rôles du code |

Les deux utilisateurs sont confirmés. Aucun n'a le marqueur serveur de test inspecté (`planetls_dev_test`), et aucune preuve métier ne les qualifie comme comptes exclusivement de test. Leurs emails et identifiants ne sont pas publiés. Aucun profil concierge/admin, aucun des quatre alias historiques. Aucun transfert depuis la production n'est proposé.

### Compatibilité et migrations

- Le profil courant attend 57 colonnes ; seule service_mode manque dans cette projection.
- Les projections réelles testées de collaboration, devis (avec relations) et interventions répondent 200, même si les tables sont vides. Cela ne valide pas les écritures ni toutes les contraintes.
- `services_contracts.collaboration_id`, utilisé dans le détail des collaborations, manque. `services_contract_versions` n'est pas trouvée dans le cache PostgREST (PGRST205) ni dans l'OpenAPI ; cela ne remplace pas une inspection du catalogue SQL.
- La projection principale des missions répond 200. La projection de repli attend service_label, absente. Une sonde exploratoire sur missions.provider_profile_id a aussi échoué, mais cette colonne n'est pas dans la projection principale actuelle : ce résultat ne justifie pas une migration à lui seul.
- Le dépôt contient 75 fichiers de migration. Le journal distant supabase_migrations n'est pas exposé : REST renvoie 406/PGRST106. Aucune connexion SQL staging n'a été trouvée dans les fichiers examinés. L'historique réellement appliqué ne peut donc pas être certifié ni déclaré synchronisé à partir du seul OpenAPI. Aucune migration, liaison de projet CLI ou réinitialisation n'est exécutée.

### RLS : preuves et limites

Avec la clé anon, les GET limités aux identifiants de profiles, housing, missions, housing_collaborations, quotes et provider_interventions répondent 200 avec zéro ligne. Le service role trouve deux profils et un logement. C'est un comportement de filtrage compatible avec des protections de lecture anonyme ; cela ne démontre pas à lui seul la valeur de relrowsecurity, les politiques exactes, les droits d'écriture ou les refus entre utilisateurs authentifiés.

Sans accès au catalogue PostgreSQL ni session utilisateur de test autorisée, les RLS restent **partiellement vérifiées**. Ne pas présenter l'accès service role comme une preuve RLS ; il est privilégié. Aucune politique n'est modifiée, aucun JWT de session n'est fabriqué.

### Plan proposé de données fictives — non exécuté

1. **Précondition schéma/sécurité :** confronter le catalogue et le journal réel aux migrations dans une mission autorisée ; tester les évolutions nécessaires sur base fraîche et existante représentative, prévoir sauvegarde/rollback puis valider les permissions. Ne pas lancer automatiquement les 75 migrations sur staging.
2. **Comptes, après autorisation explicite :** proposer quatre identités fictives « Recette Propriétaire A », « Recette Conciergerie A », « Recette Artisan A » et « Recette Administration ». Emails contrôlés à valider, rôles owner/concierge/provider/admin et catégories canoniques. Ne réutiliser les deux comptes existants que si la propriétaire confirme explicitement leur nature de test ; ne pas réinitialiser leurs mots de passe. Stocker les nouveaux secrets uniquement dans une configuration serveur ignorée, sans API de restitution. L'enrôlement et la vérification MFA administrateur doivent être démontrés avant tout accès rapide admin.
3. **Petit jeu cohérent :** deux logements fictifs sans modifier le logement existant non qualifié ; pour le premier, demande/devis accepté puis contrat et collaboration active via les transitions normales ; pour le second, demande avec devis en attente. Ajouter un séjour fictif, trois missions dans des états représentatifs et deux interventions artisan via les mécanismes d'affectation autorisés. Dates de recette contrôlées, montants fictifs et aucune donnée personnelle réelle. Définir d'abord les préconditions exactes du workflow dans le schéma corrigé.
4. **Traçabilité et garde-fous :** identifiant de jeu de recette, manifeste des seuls objets créés, reprise idempotente sans écrasement, vérification de cible avant toute écriture, prévisualisation des opérations et absence d'envoi externe/paiement réel. Pas de db reset, pas d'import production, pas de nettoyage automatique de données préexistantes.
5. **Recette négative :** vérifier accès autorisés et refus entre les quatre rôles, puis prévoir sous autorisation distincte un second propriétaire et un second artisan si une preuve d'isolation entre utilisateurs de même rôle est requise. Ne pas déclarer cette isolation acquise à partir des seuls tests anonymes.
6. **Connexion rapide serveur :** seulement après désignation des comptes et disponibilité de leurs identifiants autorisés, sélection d'espace → contrôle loopback/Origin/liste serveur → authentification réelle NextAuth/Supabase. Aucun mot de passe au navigateur ; drapeau Cloud inactif jusqu'à cette recette ; administrateur exclu tant que le MFA n'est pas démontré.

Validation DEV-CLOUD-03 : démarrage `dev:cloud` avec Docker inaccessible au processus, `/` redirige vers `/home` puis répond 200, `/login` répond 200. Captures Edge desktop/mobile dans `test-results/dev-cloud-03/`, sans débordement horizontal ; aucune inscription soumise. Un avertissement d'hydratation a été observé pendant la capture (style de caret), sans cause applicative établie ni correction hors périmètre. 16 tests ciblés et deux typechecks réussis ; ESLint sans erreur, deux avertissements de navigation préexistants. La configuration de `dev` utilise le même lanceur que `dev:cloud`, validé lors de DEV-CLOUD-02. Les tableaux métier, les écritures et les connexions aux quatre rôles ne sont pas déclarés validés.

## DEV-CLOUD-05A — Réconciliation avant mise à niveau

Les corrections Windows de DEV-CLOUD-04A sont conservées : démarrer avec `npm run dev` sans retirer les variables injectées par Python Environments. Aucune migration distante n'est autorisée par DEV-CLOUD-05A.

### Ce que les nouvelles preuves permettent de conclure

La propriétaire a exécuté les diagnostics dans SQL Editor staging : **61 versions enregistrées**, dernière version annoncée `20260903110000`, RLS activé sur les tables publiques retournées, 27 politiques retournées sur sept tables ciblées, aucune politique retournée sur profiles/properties/user_roles. Ces constats restent des preuves **manuelles**, pas une lecture automatique du catalogue par Codex. La liste exacte des 61 versions, les définitions des politiques, les grants, les triggers et les corps/ACL des fonctions ne sont pas encore fournis.

Le dépôt compte **59 versions au plus égales à cette borne et 16 versions postérieures**. Si `20260903110000` est bien le maximum des 61 versions distinctes, au moins 16 versions locales ne sont pas enregistrées et au moins deux versions distantes n'ont pas de fichier correspondant dans le dossier actuel. La version `20260903110000` elle-même n'y figure pas ; elle est mentionnée dans l'ancien Master Plan comme compatibilité Storage, sans fichier source retrouvé dans l'historique local examiné. **75 − 61 = 14 ne constitue donc pas une liste d'application.**

Autre point décisif : les six tables d'inspection sont exposées sur staging alors que la version canonique `20260912193000` dépasse la borne distante. Son SQL est identique octet pour octet à l'archive `database/migrations/20260312_checkout_inspections_disputes_core.sql`. Il faut rechercher sa provenance dans le registre exact ; ne pas rejouer automatiquement cette migration pour corriger son seul numéro. Présence des tables ne signifie pas conformité de toutes les contraintes et fonctions.

### Un export SQL complémentaire, une ligne JSON

Utiliser `scripts/diagnostics/dev-cloud-05a-staging-export-readonly.sql` :

1. Vérifier visuellement SQL Editor dans **planetls-staging / rhvyvpuqnsgrgacbwwqf**, jamais planetls-beta-v2. Le nom de base postgres et la référence attendue écrite dans le résultat ne prouvent pas la cible.
2. Exécuter la requête complète. C'est une unique instruction `WITH ... SELECT`, sans migration, DDL/DML, changement de rôle ou appel RPC métier. Elle inclut les 75 références locales et leurs empreintes.
3. Exporter la ligne complète, cellule `diagnostic`, avec la fonction d'export des résultats. Le JSON inclut registre exact, versions distantes sans fichier local, classification d'enregistrement par fichier, colonnes/contraintes/index, politiques y compris les listes vides, grants de tables et colonnes, privilèges par défaut, rôles/héritages, triggers, signatures/ACL/propriétaires des fonctions, empreintes de définitions et buckets. Les corps des fonctions ne sont pas publiés et aucune ligne métier, clé API, session ou empreinte de mot de passe Auth n'est sélectionnée.
4. Conserver l'export privé et vérifier les littéraux des expressions de politiques avant partage. Si le rôle SQL n'a pas accès à un catalogue, conserver l'erreur ; ne pas élargir ses droits pour obtenir artificiellement un résultat.

La requête a été validée sur le PostgreSQL **local**, dans une transaction READ ONLY terminée par ROLLBACK, sans fixtures ou migrations nouvelles. Elle renvoie les 75 lignes attendues dans un seul JSON. Ce contrôle ne constitue ni une exécution staging ni une validation fonctionnelle des politiques. Les résultats locaux sont explicitement marqués `stagingProof: false` dans l'artefact ignoré `test-results/dev-cloud-05a/export-local-syntax.json`. Le script DEV-CLOUD-04 reste conservé ; ce complément évite d'en exporter séparément les nombreux tableaux.

### RLS, authentification et ancienne colonne password

RLS activé n'est pas synonyme de politique complète ou correcte. Si l'absence de politique sur profiles est exhaustive, un rôle ordinaire soumis à RLS est refusé par défaut, même s'il a SELECT ; owner/superuser/BYPASSRLS sont des cas distincts. Les tables vides ne prouvent pas une isolation entre participants. Les 27 politiques seules ne suffisent pas à évaluer la modification des propriétaires JSON, des participants, montants ou statuts.

Le code NextAuth utilise actuellement un même client Supabase global pour `signInWithPassword` puis la lecture du profil. Le SDK installé privilégie le jeton de la session utilisateur pour la requête suivante. La lecture peut donc être soumise au RLS utilisateur et échouer en l'absence de politique appropriée. Le client partagé doit aussi être testé avec deux connexions concurrentes. Ce risque est déduit du code/SDK et des preuves RLS manuelles ; aucune connexion staging n'a été tentée pour le reproduire. La recette ne devra pas le masquer en forçant une clé privilégiée.

La propriétaire confirme `profiles.password` : deux profils, zéro valeur non NULL et zéro valeur non vide. L'authentification examinée vérifie le mot de passe via Supabase Auth ; les mots de passe envoyés à Auth ne sont pas un stockage dans profiles. La colonne reste toutefois dans les types et dans le `select("*")` interne de NextAuth. Les réponses utilisateur y sont construites par projection et le profil courant a une liste explicite sans password. **Pas de suppression proposée dans le lot minimal** : vérifier auparavant toutes les lectures génériques et dépendances SQL, puis préparer une dépréciation séparée. Aucun mot de passe, hash ou compte n'est modifié.

### Ordre minimal proposé pour DEV-CLOUD-05B

1. Lire l'export exact et réconcilier les ensembles de versions, y compris les versions distantes sans fichier, les effets physiques déjà présents et les 27 politiques/grants réels. Ne pas toucher au registre pour le rendre artificiellement conforme.
2. Préparer et éprouver une sauvegarde restaurable **de staging seulement**, puis qualifier les lots sur PostgreSQL isolé frais et existant représentatif. L'export JSON de diagnostic n'est pas une sauvegarde. Les fichiers Storage doivent être sauvegardés séparément de la base : ils ne sont pas inclus dans les sauvegardes DB ([documentation Supabase](https://supabase.com/docs/guides/platform/backups)). Aucune sauvegarde ni restauration exécutée dans DEV-CLOUD-05A.
3. Priorité quotidienne : `20260922120000_add_profiles_service_mode.sql`, contrat de lecture Auth/profiles et protections d'autorisation. `20261016100000_profiles_authorization_guard.sql` est un candidat à examiner intégralement, pas une autorisation d'ajouter des politiques/grants sans analyse. Préparer séparément la correction éventuelle du client Auth partagé, sans changer le mécanisme NextAuth/MFA.
4. Géolocalisation si le parcours l'exige : `20261005143000_profiles_geocoding_fields.sql`. Pour les scénarios de collaboration/contrat, qualifier la chaîne contrats → accords → attribution → multi-collaborations → signatures (`20260920120000`, `20260920130000`, `20260920140000`, `20260921120000`, `20260921130000`). Ne pas appliquer un fichier dont les effets seraient déjà partiellement présents.
5. Garder reportables les contextes de demandes de séjour, les affectations/sollicitations prestataires avancées et avatars tant que leurs parcours ne sont pas dans la recette autorisée. Dès qu'un parcours les requiert, leurs guards, dépendances et tests deviennent des préconditions obligatoires. Ne pas exposer une API sans son socle de sécurité. Le repli missions.service_label et les types historiques demandent une décision de compatibilité de code, pas un ajout automatique de colonnes.
6. Obtenir une autorisation explicite et bornée avant toute application staging, puis une autorisation distincte pour les quatre comptes et données fictives. Aucun transfert production ; aucun reset ; aucune connexion rapide admin avant preuve MFA. Les deux comptes et le logement existants sont conservés.

Le Master Plan contient le détail par lot : fichiers, dépendances, risques, sauvegarde, contrôles avant/après, retour arrière et tests. Les harnais locaux existants ne sont pas à lancer tels quels : leurs manifestes figés portent sur 73 et 74 migrations, et leur adéquation au sous-ensemble retenu doit être revue. Aucun harnais PostgreSQL fonctionnel ou provisionnement n'a été exécuté dans DEV-CLOUD-05A. **Verdict PARTIEL ; NO-GO bêta maintenu.**

### CLOUD-SCHEMA-02C — Préparation sécurisée S0 — 6 décembre 2026

#### Reprise du 7 décembre sans Docker

Privilégier une **VM Linux jetable existante sur un poste interne autorisé**, sans coût additionnel si la capacité et les paquets approuvés sont déjà disponibles. Préparer PostgreSQL **17.11** et les extensions exactes listées ci-dessous avant tout transfert privé. Déconnecter ensuite la carte réseau au niveau de l’hyperviseur, retirer les dossiers partagés et autres canaux de transfert, et conserver les fichiers dans un espace privé chiffré. Le poste professionnel reste un poste de développement Cloud. Aucun outil PostgreSQL natif n’a été trouvé dans le PATH, les deux dossiers d’installation ou les clés de registre standard vérifiés le 7 décembre.

1. Depuis le terminal propriétaire indépendant, vérifier les ACL récursives comme dans 02C. Si l’autorisation inattendue réapparaît, arrêter avant de lire les archives. Conserver les originaux et préparer les trois dossiers privés distincts et les revues TOC/rôles/extensions/effets externes de 02C. Vérifier les empreintes des fichiers revus contre `approval.json` et celles des archives contre leurs manifestes. Le vérificateur Storage existant peut confirmer l’intégrité après transfert si les fichiers ont été copiés. Conserver les journaux et les inventaires dans la VM.
2. Créer un cluster jetable depuis le compte OS non privilégié PostgreSQL, avec l’administrateur distinct `s0_restore_bootstrap`, aucune base métier préexistante, `listen_addresses = ''`, socket Unix privé et marqueur de configuration `planetls.s0_isolated = 'on'`. Vérifier l’espace disponible selon la taille décompressée, les index et les journaux. Tester d’abord le dump et la restauration synthétiques sur ce même socle 17.11, avec assertions de données, ACL et RLS. Repartir ensuite d’un cluster vierge pour l’archive réelle.
3. Dans PowerShell 7 **à l’intérieur de cette VM**, renseigner `$s0Bin` et `$s0Socket` avec les répertoires absolus approuvés des binaires et du socket. Utiliser `$s0Backup`, `$s0Review` et `$s0Logs` pour les trois dossiers privés déjà vérifiés, la sortie étant vide. Les commandes suivantes réutilisent l’ordre et les options du pilote 02C. Elles sont à exécuter uniquement après vérification de l’isolation dans l’hyperviseur et validation des revues par la propriétaire.

```powershell
if (-not $IsLinux) { throw 'Exécuter uniquement dans la VM Linux isolée.' }
Get-ChildItem Env: | Where-Object Name -Like 'PG*' | ForEach-Object {
  Remove-Item -LiteralPath ("Env:" + $_.Name)
}
$psql = Join-Path $s0Bin psql
$pgRestore = Join-Path $s0Bin pg_restore
$connection = @('-h', $s0Socket, '-U', 's0_restore_bootstrap', '-d', 'postgres', '-w')
if (-not [IO.Path]::IsPathFullyQualified($s0Socket) -or
    @(Get-ChildItem -LiteralPath $s0Logs -Force).Count) { throw 'Socket privé ou sortie vide requis.' }
$dump = Join-Path $s0Backup 'staging.dump'
function Assert-S0Inputs {
  if (Test-Path -LiteralPath (Join-Path $s0Backup 'pgpass.conf')) { throw 'Mot de passe temporaire encore présent.' }
  $manifest = Get-Content -LiteralPath (Join-Path $s0Backup 'manifest.json') -Raw -Encoding UTF8 -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop
  $approval = Get-Content -LiteralPath (Join-Path $s0Review 'approval.json') -Raw -Encoding UTF8 -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop
  if ($manifest.projectRef -cne 'rhvyvpuqnsgrgacbwwqf' -or $manifest.databaseExportCompleted -isnot [bool] -or
      -not $manifest.databaseExportCompleted -or $manifest.sha256 -cne $approval.dumpSha256) {
    throw 'Manifeste DB ou approbation incompatible.'
  }
  foreach ($gate in 'rolesMappingReviewed','collisionsReviewed','membershipsReviewed','tocReviewed','extensionsReviewed','capacityReviewed','externalEffectsReviewed') {
    if ($approval.$gate -isnot [bool] -or -not $approval.$gate) { throw "Revue manquante ou invalide ($gate)." }
  }
  $reviewedFiles = @{
    dumpSha256 = $dump
    rolesSourceSha256 = Join-Path $s0Backup 'roles-without-passwords.sql'
    rolesReviewedSha256 = Join-Path $s0Review 'roles-reviewed-isolated.sql'
    tocSha256 = Join-Path $s0Review 'toc-approved.list'
    checksSha256 = Join-Path $s0Review 'post-restore.sql'
  }
  foreach ($key in $reviewedFiles.Keys) {
    $actual = (Get-FileHash -LiteralPath $reviewedFiles[$key] -Algorithm SHA256 -ErrorAction Stop).Hash.ToLowerInvariant()
    if ($actual -cne $approval.$key) { throw "Empreinte refusée ($key)." }
  }
}
$preflight = @'
SELECT current_setting('server_version_num') = '170011'
  AND current_setting('listen_addresses') = ''
  AND inet_server_addr() IS NULL
  AND current_setting('planetls.s0_isolated', true) = 'on'
  AND current_user = 's0_restore_bootstrap'
  AND current_database() = 'postgres'
  AND NOT EXISTS (SELECT FROM pg_database WHERE datname NOT IN ('postgres','template0','template1'))
  AND NOT EXISTS (SELECT FROM pg_namespace WHERE nspname IN ('auth','storage','supabase_migrations'))
  AND NOT EXISTS (SELECT FROM pg_class WHERE relnamespace = 'public'::regnamespace)
  AND NOT EXISTS (
    VALUES ('supabase_vault','0.3.1'), ('pg_stat_statements','1.11'),
           ('uuid-ossp','1.1'), ('pgcrypto','1.3'), ('plpgsql','1.0')
    EXCEPT SELECT name, version FROM pg_available_extension_versions
  );
'@
function Assert-S0Target {
  $ready = & $psql -X @connection -qAt -v ON_ERROR_STOP=1 -c $preflight
  if ($LASTEXITCODE -ne 0 -or $ready -cne 't') { throw 'Cible, état initial ou extensions non conformes.' }
}
Assert-S0Inputs
Assert-S0Target
& $pgRestore --list $dump *> (Join-Path $s0Logs 'toc-source.list')
if ($LASTEXITCODE -ne 0) { throw 'TOC illisible. Consulter le journal privé.' }
# Avant de poursuivre, comparer cette TOC à la TOC approuvée selon la revue 02C.
```

Après comparaison privée et approbation de cette TOC, poursuivre dans la même VM et dans la même session immédiatement après avoir revérifié la cible et l’intégrité des fichiers. Les erreurs arrêtent la séquence. En cas d’échec, conserver les journaux et repartir d’un cluster jetable neuf après diagnostic.

```powershell
Assert-S0Inputs
Assert-S0Target
& $psql -X @connection -v ON_ERROR_STOP=1 --single-transaction -f (Join-Path $s0Review 'roles-reviewed-isolated.sql') *> (Join-Path $s0Logs 'roles-restore.log')
if ($LASTEXITCODE -ne 0) { throw 'Import des rôles interrompu.' }
& $pgRestore @connection --exit-on-error --single-transaction --use-list (Join-Path $s0Review 'toc-approved.list') $dump *> (Join-Path $s0Logs 'restore.log')
if ($LASTEXITCODE -ne 0) { throw 'Restauration SQL interrompue.' }
& $psql -X @connection -v ON_ERROR_STOP=1 -f (Join-Path $s0Review 'post-restore.sql') *> (Join-Path $s0Logs 'post-restore.log')
if ($LASTEXITCODE -ne 0) { throw 'Vérifications après restauration interrompues.' }
```

Comparer ensuite le catalogue, les comptages, clés et empreintes déterministes, le registre des migrations, les séquences et les contraintes. Vérifier les propriétaires, ACL, héritages, politiques, accès autorisés, refus par rôle et tenant et parcours serveur. Conserver séparément le résultat de restitution Auth/MFA, Vault, Storage (octets et accès) et le rapprochement temporel avec le snapshot DB. La procédure VM est préparée, sans cible représentative provisionnée ni exécution SQL dans cette reprise. Le PASS synthétique propriétaire sous 17.6 figure déjà au Master Plan.

**🟠 Partiel — P0 Critique ; NO-GO distant et bêta maintenus.** Cette mise à jour complète 02B sans rejouer ses contrôles. Les preuves suivantes sont **manuelles, fournies par la propriétaire**, pas des mesures Codex : retrait de CodexSandboxUsers depuis PowerShell indépendant, 49 éléments, zéro échec/occurrence SID ; 23 processus VS Code constatés puis arrêtés. Cause de réapparition inconnue : incident ACL non clos. Export DB de 865 526 octets, SHA-256 conforme, journaux vides, pgpass absent. Storage : vérificateur indépendant PASS, 1 bucket, 2 fichiers, 10 014 octets, retour 0. Cela remplace le contrôle Storage « à exécuter » de 02B ; aucune cohérence temporelle ni restauration réelle démontrée.

Docker 29.9.3 ; RAM totale 14,95 Go, disponible 6,93 Go après fermeture des services/VS Code ; C: disponible 724,62 Go. Mesures ponctuelles, à revalider au lancement. Conteneurs Supabase arrêtés et conservés, volumes conservés. Redémarrages antérieurs de Storage/Vector : anomalie distincte, non traitée ici. Image locale `public.ecr.aws/supabase/postgres:17.6.1.166`, ID `sha256:b3bfedb107413abb3b8cb0d0874b0414a1dceb3d55bc0c778de6ad22d1f7dc86`, serveur 17.6. Versions déclarées concordantes staging : supabase_vault 0.3.1, pg_stat_statements 1.11, uuid-ossp 1.1, pgcrypto 1.3, plpgsql 1.0 ; ni présence déclarée ni disponibilité ne prouvent le comportement des extensions ou la représentativité 17.11.

**TOC manuelle :** 63 tables publiques et 63 TABLE DATA, 6 séquences et 32 fonctions publiques ; 183 POLICY, 47 TRIGGER, 214 FUNCTION, 263 ACL ; Auth users/identities, Storage buckets/objects, ledger migrations, profils/housing/missions/invoices présents ; 4 EXTENSION et 4 commentaires associés. Ces comptes ne prouvent pas la complétude des lignes.

**Rôles manuels :** 16 CREATE ROLE, 32 ALTER ROLE, 23 GRANT, zéro référence PASSWORD détectée. Liste : anon, authenticated, authenticator, cli_login_postgres, dashboard_user, pgbouncer, postgres, service_role, supabase_admin, supabase_auth_admin, supabase_etl_admin, supabase_privileged_role, supabase_read_only_user, supabase_realtime_admin, supabase_replication_admin, supabase_storage_admin. BYPASSRLS : postgres, service_role, supabase_admin, supabase_etl_admin, supabase_read_only_user ; SUPERUSER : supabase_admin ; anon/authenticated : NOSUPERUSER/NOBYPASSRLS/NOLOGIN ; cli_login_postgres expiré. Ne jamais prolonger sa validité pour faciliter l'import.

**Outil propriétaire :** `scripts/diagnostics/cloud-schema-02c-restore.ps1` réutilise l'image, le socket et l'isolation 05B, le manifeste DB 05C et la vérification Storage 02B. Sans `-Execute`, prévol uniquement. Avec `-Synthetic -Execute`, nouvelle cible sans montage privé, fixture fictive, dump custom/restauration dans une seconde base, assertions données/ACL/RLS (tenant autorisé, autre tenant refusé, privilège INSERT refusé). Aucun conteneur/volume supprimé, aucun service existant relancé. Nom aléatoire affiché, cible conservée ; PGDATA est en tmpfs : **arrêter Docker/la cible perd les données de cette copie**, donc exporter les preuves privées avant arrêt. Une panne/expiration de 30 secondes arrête le pilote, sans reprise automatique ; vérifier l'état de la cible avant toute autre action. Ne pas arrêter une cible inconnue.

Pour le réel, trois dossiers existants, distincts et non imbriqués hors dépôt : sauvegarde RO `/backup`, revue RO `/review`, sortie vide RW `/work`. Prévol refuse reparse points, ACL autorisant un compte autre que propriétaire, racine non protégée, pgpass présent, hash DB différent, image absente/non conforme, approbation manquante/périmée. Il ne modifie aucun droit. Session agent fermée avant les opérations privées ; ne pas réutiliser l'ancien script de sauvegarde pour créer les dossiers (il comporte sa propre gestion ACL). Aucun secret Cloud à placer dans les dossiers montés. Capacité de la copie : mémoire 2 Go, tmpfs 1,5 Go, 2 CPU, 128 PID ; confirmer que l'expansion dump/index et les journaux tiennent dans ces limites, sinon arrêter et revoir le dimensionnement, sans contournement silencieux.

**Revue privée préalable obligatoire, non automatisée par un filtre SQL :**

1. Conserver les originaux. Depuis le terminal propriétaire, générer une TOC privée avec le même `pg_restore --list` que 02B (`--pull=never`, réseau none, archive RO), puis comparer à toc.txt. Constituer `toc-approved.list` sans supprimer owners, ACL, contraintes ou extensions. Toute entrée commentée exige une justification et un contrôle d'équivalence ; absence de justification = arrêt.
2. À partir du bootstrap synthétique, inventorier pg_roles/pg_auth_members/pg_namespace/pg_extension et les collisions avec les 16 rôles source. Écrire en privé une matrice source → cible, attributs avant/après, grantor, memberships INHERIT/SET/ADMIN OPTION, propriétaires et objets dépendants. Le pilote crée un administrateur distinct `s0_restore_bootstrap` (réservé, collision interdite) et utilise ce rôle pour les imports ; il ne donne pas implicitement SUPERUSER au rôle source postgres. Tracer cet administrateur supplémentaire, le propriétaire de la base postgres et leur devenir après qualification, ainsi que l'ordre des changements postgres/supabase_admin ; aucune substitution automatique, suppression globale de CREATE ROLE ou élévation temporaire non tracée. Vérifier l'absence de mots de passe et de commandes psql/shell/réseau étrangères au dump. Ne jamais importer le fichier source de rôles aveuglément.
3. Produire `roles-reviewed-isolated.sql` ; faire réussir le même mapping sur une fixture avant l'import réel. L'import rôles est transactionnel, distinct de la restauration DB ; tout échec interdit la reprise dans cette cible partiellement préparée. Revue des effets externes : fonctions/triggers/FDW/extensions/jobs neutralisés par isolation et configuration approuvée, sans modifier la sémantique restaurée pour obtenir un succès.
4. Constituer `post-restore.sql` privé à partir de `cloud-schema-01-readonly.sql` (exécution locale psql, **jamais son lanceur Management API**) et `cloud-schema-02c-post-restore.sql`. Ajouter les comparaisons de comptes/PK/empreintes déterministes privées par table, ledger exact, owners/ACL/default ACL/colonnes, contraintes/index validés, état des séquences (sans nextval), fonctions SECURITY DEFINER/search_path/EXECUTE, triggers et assertions RLS. Matrice réelle : accès autorisé, refus inter-rôles et inter-tenants, chemin serveur ; annuler les transactions de test. L'inventaire seul ne prouve aucun PASS. Aucun affichage de lignes métier dans le chat.
5. Créer `approval.json` privé : booléens `rolesMappingReviewed`, `collisionsReviewed`, `membershipsReviewed`, `tocReviewed`, `extensionsReviewed`, `capacityReviewed`, `externalEffectsReviewed` tous vrais **uniquement après la revue correspondante** ; empreintes SHA-256 minuscules `dumpSha256`, `rolesSourceSha256`, `rolesReviewedSha256`, `tocSha256`, `checksSha256` pour staging.dump, roles-without-passwords.sql, roles-reviewed-isolated.sql, toc-approved.list, post-restore.sql respectivement. Calculer via `(Get-FileHash -LiteralPath ... -Algorithm SHA256).Hash.ToLowerInvariant()`. Ces déclarations lient la revue aux fichiers ; elles ne vérifient pas automatiquement leur sémantique. Toute modification exige nouvelle revue et empreintes. Ne pas cocher en bloc pour franchir les gates.

**Commandes minimales, PowerShell propriétaire indépendant à la racine du dépôt :** charger explicitement UTF-8 pour Windows PowerShell 5. Aucun accès privé dans la première commande.

```powershell
$restore = [scriptblock]::Create([IO.File]::ReadAllText((Join-Path (Get-Location) 'scripts/diagnostics/cloud-schema-02c-restore.ps1'), [Text.Encoding]::UTF8))
& $restore -Synthetic -Execute
# Après préparation privée de trois dossiers et de l'approbation : prévol uniquement.
& $restore -BackupFolder $backupFolder -ReviewFolder $reviewFolder -WorkFolder $workFolder
# Restauration RÉELLE réservée à la propriétaire, après validation des gates :
# & $restore -BackupFolder $backupFolder -ReviewFolder $reviewFolder -WorkFolder $workFolder -Execute
```

Les variables désignent des chemins absolus privés préparés localement ; ne pas les coller dans le chat. Le prévol réel lit les archives et n'est donc jamais à exécuter depuis Codex. L'outil vérifie version et disponibilité des cinq extensions dans la nouvelle cible avant import, sans installation/substitution automatique. L'échec ne lance aucun téléchargement. Les journaux réels restent `/work/roles-restore.log`, `restore.log`, `post-restore.log` ; un import terminé ne vaut pas fidélité démontrée.

**Qualification 17.11 et gates complémentaires :** obtenir sous autorisation une image locale épinglée PG17.11 de provenance vérifiée, versions exactes des cinq extensions et fichiers/binaires compatibles ; prévoir explicitement l'adaptation du pilote actuellement figé 17.6. Rejouer le test synthétique, puis une restauration isolée représentative avec comparaison des catalogues, des données et permissions, sans ignorer les erreurs. Aucun téléchargement implicite autorisé ici. Vault : existence de l'extension et données chiffrées ne prouvent pas déchiffrement ; inventorier dépendance à la clé racine/configuration hors dump et décider d'une stratégie privée sans clés Cloud dans le conteneur ; sans preuve de restitution, gate bloquée. Auth : compatibilité GoTrue, users/identities/profiles, sessions JWT/NextAuth, MFA/récupération et refus entre comptes, configuration locale sans SMTP/OAuth sortants et sans secrets Cloud. Storage : service compatible isolé, restitution supportée des octets/manifeste et métadonnées DB, hashes/tailles/versions, liens Auth, buckets privés et accès autorisés/refus inter-comptes. Ne pas démarrer ces services dans cette phase SQL réseau none. Cohérence DB/Auth/rôles/Storage : mêmes limites de snapshot que 02B ; obtenir traçabilité ou fenêtre cohérente autorisée. Aucune anonymisation silencieuse avant la comparaison de fidélité ; copie anonymisée distincte pour recette métier ensuite.

**Vérifications 02C par Codex :** UTF-8 strict sans BOM, analyse syntaxique PowerShell et diff ciblé. Vérificateur Storage existant et test relus ; `node --experimental-strip-types --test src/tests/storage-backup-integrity.test.mts` : **3/3 PASS** sur fixtures temporaires synthétiques, sans accès aux archives ; la vérification finale du test restée en attente dans 02B est donc acquise, sans qualification des archives réelles. Premier essai synthétique interrompu pendant le prévol sans résultat Docker ; second avec délai borné échoue au prévol avant création (cause non établie, aucune adaptation de droits). Donc aucun test SQL synthétique exécuté avec succès, aucune archive privée lue, aucune restauration réelle. Prochaine action minimale : lancer le synthétique dans PowerShell propriétaire, conserver la cible et son résultat expurgé, puis terminer la revue privée. Ne pas répéter les contrôles d'intégrité déjà acquis sauf si un fichier change.
**Clôture des vérifications et checkpoint 02C :** prévol testé également avec une réponse Docker simulée (sans processus Docker ni archives) : image attendue avec Volumes null acceptée, image différente refusée, une seule inspection et aucune création sans `-Execute`. Ce contrôle a permis de corriger le comptage PowerShell d'une propriété nulle ; syntaxe relue ensuite. Il ne prouve aucune exécution SQL. `git diff --check` PASS. Indexation des six fichiers ci-dessous tentée puis refusée : `.git/index.lock: Permission denied`. Index resté vide, aucun commit ; aucune élévation ou modification des permissions. Le rapport financier préexistant est exclu. Après lecture des différences, la propriétaire peut préparer le checkpoint local :

```powershell
git add -- docs/master-plan-planetls.md docs/developpement-cloud-local.md scripts/diagnostics/cloud-schema-02c-restore.ps1 scripts/diagnostics/cloud-schema-02c-post-restore.sql scripts/diagnostics/dev-cloud-05c-verify-storage.mjs src/tests/storage-backup-integrity.test.mts
git diff --cached --check
git diff --cached --stat
# Relire également git diff --cached ; commit local seulement après cette revue, aucun push.
```

Les deux fichiers Storage et les ajouts 02B dans les documents préexistaient à 02C ; relus et préservés comme dépendances du checkpoint. Aucun autre fichier à indexer.
