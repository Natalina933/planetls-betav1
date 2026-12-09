# PLS-DROITS-01 — Autorisations PlanetLS

Décisions validées par Nathalie le 9 décembre 2026. **✅ Terminé pour la consolidation de conception. Implémentation partielle selon les chantiers, qualification à poursuivre. NO-GO bêta maintenu.**

Sources de rapprochement : [Master Plan](master-plan-planetls.md), [70 arbitrages du 8 décembre](master-consolidation-0812.md) et [matrice commerciale PLS-BILL-001](matrice-offres-droits-pls-bill-001.md). Cette référence détaille les droits métier. Le Master Plan reste le registre de pilotage et la matrice PLS-BILL-001 reste la référence pour les offres.

## 1. Registre des 60 arbitrages validés

### Série 1 — Utilisateurs, équipes et confidentialité

DROITS-001 : Compte unique avec plusieurs espaces et droits distincts.

DROITS-002 : Comptes individuels des collaborateurs avec permissions personnalisables.

DROITS-003 : Modèles de permissions prédéfinis et personnalisables.

DROITS-004 : Plusieurs copropriétaires avec droits et responsabilités configurables.

DROITS-005 : Accès aux données voyageurs limité aux informations nécessaires à chaque intervention.

DROITS-006 : Partage financier sélectif par catégorie financière et utilisateur.

DROITS-007 : Délégation limitée aux droits détenus, datée et révocable.

DROITS-008 : Accès aux clés et codes selon mission, horaires, autorisation et historique.

DROITS-009 : Confirmation renforcée et réauthentification selon le risque des actions sensibles.

DROITS-010 : Administration avec accès minimal, justifié, journalisé et renforcé par MFA.

### Série 2 — Permissions détaillées par espace

DROITS-011 : Modification des logements par propriétaire et conciergerie selon les permissions accordées.

DROITS-012 : Archivage par un propriétaire habilité avec contrôle des engagements en cours.

DROITS-013 : Invitation de professionnels par propriétaire ou conciergerie dans les limites du mandat.

DROITS-014 : Sous-traitance selon autorisation contractuelle, avec traçabilité et droits limités.

DROITS-015 : Visibilité entre professionnels limitée à leur identité professionnelle et aux informations opérationnelles strictement nécessaires.

DROITS-016 : Espace interne privé à chaque entreprise, avec partage volontaire ciblé.

DROITS-017 : Circuit de validation configurable selon l'action, le mandat et les seuils.

DROITS-018 : Permissions configurables par agence, zone, équipe et logement.

DROITS-019 : Accès historique configurable selon la fonction et les besoins.

DROITS-020 : Centre des permissions avec droits détenus, droits accordés et possibilité de révocation selon autorisation.

### Série 3 — Réservations, voyageurs, missions et planning

DROITS-021 : Création et modification des réservations par propriétaire et conciergerie habilitée, selon le mandat et l'origine de la réservation.

DROITS-022 : Annulation selon les droits accordés, avec confirmation et aperçu des conséquences avant validation.

DROITS-023 : Interlocuteur principal des voyageurs configurable, autres interlocuteurs autorisés selon les besoins.

DROITS-024 : Création des missions indépendantes par propriétaire et conciergerie habilitée ; artisan autorisé à proposer une intervention.

DROITS-025 : Réaffectation par responsable habilité, notification des parties et révocation des accès devenus inutiles.

DROITS-026 : Planning filtré selon les droits, avec créneaux occupés anonymisés si nécessaire.

DROITS-027 : Notes compartimentées par destinataire, avec visibilité clairement indiquée.

DROITS-028 : Fin de mission déclarée par l'intervenant et validée par le responsable selon les règles de collaboration.

DROITS-029 : Protocole d'urgence configurable, droits exceptionnels limités, notification et traçabilité.

DROITS-030 : Partage des preuves et rapports selon les droits, la nature du document et sa finalité, avec conservation contrôlée.

### Série 4 — Finances, stocks, équipements et documents

DROITS-031 : Budget validé par propriétaire habilité ; conciergerie autorisée à proposer et gérer dans ses limites.

DROITS-032 : Autorisation des dépenses selon catégorie, plafond unitaire, budget cumulé et mandat.

DROITS-033 : Correction financière traçable, conservation des versions précédentes et validation si nécessaire.

DROITS-034 : Règlement direct déclaré par le payeur, confirmé par le bénéficiaire, avec possibilité de contestation.

DROITS-035 : Mouvements de stock selon emplacements et missions autorisés ; ajustements sensibles validés et tracés.

DROITS-036 : Séparation des stocks propres et mutualisés ; propriétaire limité à ses allocations et consommations.

DROITS-037 : Ajouts et corrections d'inventaire selon permissions ; sortie définitive d'un équipement soumise à validation habilitée.

DROITS-038 : Accès aux documents techniques par type, équipement, mission et finalité, avec masquage des données inutiles.

DROITS-039 : Partage externe par liens sécurisés, révocables, à durée limitée et avec authentification selon sensibilité.

DROITS-040 : Permission d'export distincte, périmètre autorisé, confirmation selon sensibilité et journalisation.

### Série 5 — Welcome, IA et automatisations

DROITS-041 : Accès IA limité aux droits de l'utilisateur, à la tâche demandée et aux données strictement nécessaires.

DROITS-042 : Minimisation et anonymisation lorsque possible des données transmises aux fournisseurs IA, exclusion des secrets et contrôle des fournisseurs autorisés.

DROITS-043 : Activation des automatisations par responsable habilité, par logement, action et périmètre autorisé.

DROITS-044 : Vérification des permissions à chaque exécution et suspension automatique si l'autorisation disparaît.

DROITS-045 : Contexte IA cloisonné par utilisateur, entreprise, logement et conversation selon les droits.

DROITS-046 : Aucune réutilisation des données clients pour entraîner des modèles par défaut ; accord distinct si cette possibilité est proposée.

DROITS-047 : Quota global IA selon abonnement, limites individuelles configurables et suivi par fonctionnalité.

DROITS-048 : Classification des rubriques Welcome et accès privé sécurisé limité au séjour, avec expiration et révocation.

DROITS-049 : Autorisation distincte par connexion externe, périmètre minimal, responsable identifié et révocation possible.

DROITS-050 : Arrêt immédiat des automatisations par une personne habilitée, historique des actions et correction ou annulation lorsque possible.

### Série 6 — Administration, sécurité et incidents

DROITS-051 : Permissions administratives distinctes par fonction, cumulables selon habilitation.

DROITS-052 : Session d'assistance distincte, temporaire, autorisée et journalisée, en lecture seule par défaut.

DROITS-053 : Journal protégé contre les modifications non autorisées, horodaté et consultable selon permissions.

DROITS-054 : Détection des comportements inhabituels, alertes automatiques, protections proportionnées et examen humain des incidents importants.

DROITS-055 : Suspension proportionnée, motivée et tracée, avec procédure de recours et réactivation contrôlée.

DROITS-056 : Consultation des sessions actives, révocation individuelle ou globale et invalidation lors des incidents.

DROITS-057 : Durées de conservation définies par catégorie et finalité, suppression ou anonymisation contrôlée et exceptions justifiées.

DROITS-058 : Sauvegardes protégées, restauration contrôlée, tests réguliers et réévaluation des permissions.

DROITS-059 : Registre des incidents, qualification, confinement, investigation, correction et notifications selon obligations applicables.

DROITS-060 : Revue périodique configurable des permissions, alertes sur les droits inutilisés ou excessifs et révocation validée.

## 2. Architecture cible

Le serveur évalue l’action et la ressource demandées à partir de l’identité authentifiée, de la session et du rôle actif. Il résout le périmètre réel — organisation, agence, équipe et logement — puis les relations utiles : propriété, mandat, collaboration, affectation ou délégation. Il vérifie l’habilitation, la confidentialité, la durée et les restrictions propres à l’action. L’abonnement et la capacité commerciale sont vérifiés en plus si la fonctionnalité les requiert. Le résultat est **autorisé dans un périmètre précis**, **refusé** ou **soumis à validation avant exécution**.

- Refus par défaut. Une délégation datée et révocable reste bornée aux droits détenus par son auteur. Un changement de rôle ne déclenche aucun élargissement automatique. Une validation ou réauthentification requise doit être acquise avant effet, avec revérification des droits à l’exécution.
- Supabase Auth et les sessions applicatives restent les points d’entrée de l’identité. Le contrôle serveur filtre les lignes, champs et fichiers retournés. Les politiques RLS et Storage protègent les accès directs selon l’identité Supabase. Toute lecture ou écriture via un client privilégié exige une autorisation serveur explicite et un filtrage tenant par tenant. L’interface applique la décision pour guider l’utilisateur.
- Les droits métier et les privilèges administratifs restent distincts. L’accès administratif est fonctionnel, minimal, motivé, journalisé et soumis au MFA. Une autorisation commerciale, même active, ne confère aucun accès métier. ARB-04 maintient le règlement direct des prestations entre les parties.
- Les automatisations recontrôlent les droits à chaque exécution et se suspendent si l’autorisation disparaît. Les actions IA sensibles exigent une validation humaine. Les sorties agrégées ou masquées, comme un créneau occupé, restent limitées aux données nécessaires.
- La cartographie doit justifier toute substitution. Conserver les gardes, la RLS, les contrôles de collaboration, le pilote MFA et le résolveur Welcome existants comme points d’intégration à qualifier.

## 3. Matrice générale cible

**P** droit propre dans le périmètre autorisé · **C** conditionnel · **V** validation requise · **?** règle détaillée à arbitrer · **—** refus par défaut. Une action omise est refusée par défaut. Un cas **?** reste fermé jusqu’à validation. Les droits **P**, **C** et **V** sont des cibles de conception.

Actions : **Co** consulter · **Cr** créer · **Mo** modifier · **Ar** archiver · **Su** supprimer · **Va** valider · **Af** affecter · **Dé** déléguer · **Pa** partager · **Ex** exporter · **Pu** publier · **Ré** révoquer. Pour tout droit envisagé, vérifier identité, rôle actif, périmètre, mandat ou habilitation, abonnement si applicable, confidentialité et durée. Le partage, l’export, la finance et les documents exigent une habilitation propre. Les opérations sensibles peuvent exiger confirmation renforcée et réauthentification.

| Ressource | Propriétaire | Conciergerie | Artisan | Administration | Conditions et limites |
|---|---|---|---|---|---|
| Logement | P Co · C Cr/Mo/Dé · V Ar · ? Su | C Co/Mo/Dé | C Co | C Co audit | Propriété, mandat et champ autorisé. Archivage après contrôle des engagements. |
| Réservation | P Co · C Cr/Mo · V Va annulation | C Co/Cr/Mo · V Va annulation | — | C Co audit | Origine et mandat. Aperçu des impacts avant annulation. |
| Séjour | P Co · C Mo/Pa/Af | C Co/Mo/Pa/Af | C Co projection mission | C Co audit | Données dérivées de la réservation et destinataires autorisés. |
| Voyageur | C Co/Mo/Pa | C Co/Mo/Pa | C Co minimum opérationnel | C Co audit | Finalité, interlocuteur désigné et besoin par intervention. Export direct à arbitrer. |
| Mission | C Co/Cr/Mo/Af · V Va | C Co/Cr/Mo/Af · V Va | C Co/Cr proposition/Mo exécution | C Co audit | Affectation et réaffectation habilitées, notifications, révocation des accès devenus inutiles. L’artisan déclare la fin, le responsable valide selon les règles de collaboration. |
| Planning | P Co · C Mo/Af | C Co/Mo/Af | C Co créneau affecté | C Co audit | Filtrage par périmètre et créneaux occupés anonymisés si nécessaire. |
| Finance | C Co/Cr/Pa/Ex · V Mo/Va | C Co/Cr/Mo/Pa/Ex · V Va selon mandat | C Co/Cr/Ex sur ses pièces et déclarations | C Co audit | Catégorie, payeur/bénéficiaire, seuil unitaire, budget cumulé. Corrections versionnées, contestation et règlement direct. |
| Stock | C Co/Cr/Mo · V Va ajustement sensible | C Co/Cr/Mo · V Va ajustement sensible | C Co/Mo sur mouvement autorisé | C Co audit | Emplacement et mission. Mutualisé : le propriétaire voit ses allocations et consommations. |
| Équipement | C Co/Cr/Mo · V Ar/Va sortie | C Co/Cr/Mo · V Ar/Va sortie | C Co/Mo sur équipement confié | C Co audit | Inventaire, historique et validation habilitée pour sortie définitive. Suppression physique à arbitrer. |
| Document | C Co/Cr/Mo/Pa/Ex/Ré · ? Su | C Co/Cr/Mo/Pa/Ex/Ré · ? Su | C Co/Cr/Pa sur prestation | C Co audit | Type, équipement, mission et finalité. Liens distincts, expirables, révocables et authentifiés selon sensibilité. |
| Welcome | C Co/Cr/Mo/Pa/Pu/Ré | C Co/Cr/Mo/Pa/Pu/Ré | — | C Co audit | Éditeur autorisé, couverture le cas échéant, public/privé explicites et privé borné au séjour. |
| IA | C Cr demande/Co résultat · V Va sensible | C Cr demande/Co résultat · V Va sensible | C Cr demande/Co résultat · V Va sensible | C Co supervision habilitée | Droits hérités de l’action, contexte cloisonné, minimisation, fournisseur autorisé et quota applicable. |
| Automatisation | C Co/Cr/Mo/Ré · V Va sensible | C Co/Cr/Mo/Ré · V Va sensible | ? activation · C Co sur tâche affectée | C Co/Ré selon habilitation | Responsable autorisé, logement, action, durée, recontrôle et arrêt immédiat. Connexion tierce autorisée séparément. |
| Organisation | C Co/Cr/Mo/Dé/Ré sur droits accordables · ? Ar/Su | C Co/Cr/Mo/Dé/Ré sur droits accordables · ? Ar/Su | C Co/Cr/Mo/Dé/Ré dans son entreprise · ? Ar/Su | C Co/Ré pour fonction autorisée | Entreprise privée, comptes individuels, périmètres et modèles versionnés. Revue des habilitations. |
| Compte et session | P Co/Mo/Ré sur soi · ? Su | P Co/Mo/Ré sur soi · ? Su | P Co/Mo/Ré sur soi · ? Su | C Co/Ré sessions · V Va suspension/réactivation | Aucun changement de rôle n’élargit les droits. Session d’assistance distincte, temporaire et en lecture seule par défaut. |

Notes et preuves ont une audience explicite, un accès filtré et une conservation contrôlée. Les clés et codes exigent une mission, une plage horaire, une autorisation et un historique. Une urgence peut ouvrir une exception bornée avec notification et trace. Son seuil et son autorité restent à préciser. Les zones **C** et **V** organisent la recette et restent tributaires des règles d’habilitation détaillées.

## 4. Correspondances et arbitrages à préciser

| Arbitrages du 9 décembre | Rapprochement du 8 décembre et chantier existant | Effet de la consolidation |
|---|---|---|
| 001–004, 007, 011–020 | COLLAB-ARB-01/02/06/07/11–13/18/20, RESEAU-ARB-24/26/30 · OWNER-01B, collaborations, PFC-COL-01 | Réutiliser mandat, transition et invitation. Ajouter le besoin de périmètres internes et de délégations conditionnelles à la cartographie. |
| 005, 008, 021–030 | COLLAB-ARB-08/09/14–18, MAINT-ARB-31–33/38/39, AUTO-ARB-53–55, OFFRE-ARB-63/64 · SEJOUR, G03 | Conserver réservation, séjour et mission indépendante comme objets distincts. Réutiliser les contrôles de projection et de cycle de vie. |
| 006, 031–034, 040 | COLLAB-ARB-04/05/10/19/20, MAINT-ARB-35/37/40, OFFRE-ARB-68/69 · ARB-04, PFC-FAC-02, FIN-OWNER-03 | Séparer budget, permission de dépense, pièce financière, export et déclaration de règlement. |
| 035–039, 048 | INV-ARB-41–50, MAINT-ARB-32/39, OFFRE-ARB-65/69 · GES-01/04/05/08/10, WELCOME-01/02/08 | Réutiliser fiches, pièces et flux existants. Publication Welcome bornée à un contenu sélectionné et validé. |
| 041–047, 049–050 | MAINT-ARB-34, INV-ARB-42, AUTO-ARB-51–60, OFFRE-ARB-61/67/70 · IA-COM-01/02/03, PLS-BILL-001 | Même frontière d’autorisation pour une action directe ou automatisée. Mesure et quota dans la chaîne commerciale existante. |
| 009–010, 051–060 | COLLAB-ARB-18/20, AUTO-ARB-56/60, OFFRE-ARB-69/70 · SEC-MFA-01C, S0, G01/G02, CLOUD-02 | Mutualiser session, révocation et traces existantes. Qualifier les protections et l’accès d’assistance par fonction. |

**Offres.** PLS-BILL-001 et PLS-BIZ-001 conservent leurs offres et conditions validées. OFFRE-ARB-63 distingue la saisie manuelle selon les droits des imports et automatisations avancés. OFFRE-ARB-67 et DROITS-047 s’alignent sur le quota par offre et le suivi. L’allocation individuelle reste dans ce plafond global. OFFRE-ARB-69 n’autorise que l’export des données permises. Les arbitrages de couverture Welcome, de cumul et de continuité restent ceux de PLS-BILL-001 et WELCOME-08. L’accès privé d’un voyageur est borné au séjour, indépendamment de la couverture éditoriale.

**Points à arbitrer.** Aucune contradiction de principe identifiée entre les deux séries et la matrice d’offres. Les divergences d’application suivantes doivent être résolues avant activation.

- Accords de confirmation automatique et validation humaine des exceptions (COLLAB-ARB-09/14, AUTO-ARB-54/55, DROITS-017/022/029/043/044). Définir les actions préautorisables, les seuils, l’autorité d’urgence et l’effet d’une révocation sur un travail déjà engagé.
- Fin de collaboration et maintien des engagements existants (COLLAB-ARB-15/18/20, DROITS-019/025/057). Définir les droits résiduels d’historique, de clôture financière et de preuve, par destinataire et par finalité. Distinguer annulation, archivage et suppression.
- Compte unique et rôle actif (DROITS-001–004/007/018/051). Définir modèle d’organisation, arbitrage des périmètres qui se recouvrent, copropriété, délégation et séparation des fonctions administratives. Qualifier le passage d’espace, la révocation et la réauthentification.
- Données sensibles (DROITS-005/006/008/023/026/027/030/038–040/048/052/057). Fixer les audiences, la visibilité entre partenaires, le détail minimal artisan, le masquage, les conditions d’assistance et la classification des pièces et rubriques. Les durées de conservation, exceptions et obligations de notification restent à valider selon la catégorie et la finalité.
- Offre, quotas et intégrations (DROITS-041–050). Arbitrer la répartition des limites individuelles, la priorité des couvertures, les fournisseurs, les modalités d’accord distinct pour l’entraînement et les modalités de révocation des connexions. Les montants, volumes et durées restent dans leurs sources de décision respectives.

## 5. Lots et dépendances

Les suffixes A–R sont ceux proposés pour la cartographie. Ils servent de repères de correspondance et ne créent pas de tickets concurrents. Les états ci-dessous reflètent les preuves documentées, sans nouvelle recette ni promotion de statut. Un lot P1 conditionne l’ouverture de son module. Les protections P0 s’appliquent aux parcours de la bêta.

| Repère | DROITS | Réutilisation, dépendance et état connu | Priorité et critère de validation | Porte bêta |
|---|---|---|---|---|
| A · Cartographie | 001–060 | Master Plan, 0812, PLS-BILL-001, S0 et inventaires existants. Conception consolidée. Cartographie route/action/preuve à faire. | P0 · Identifier décideur, rôle, ressource, source, privilège et preuve par parcours critique. | Baseline des gates existants. |
| B · Autorisations | 001–004, 007, 009–020, 021–030, 041, 044, 051 | A, gardes serveur, contrôles de collaboration et WELCOME-08. Contrôles ponctuels implémentés. Composition commune à cadrer. | P0 · Tester refus par défaut, rôle courant, intersection du mandat et du droit commercial, délégation et validation. | Gardes et permissions des parcours ouverts. |
| C · Isolation/RLS | 005–006, 008, 015–016, 018–019, 026–027, 030, 038–040, 045, 048 | A/B, S0/G02, CLOUD-02, SEJOUR-01C-B. Tests ciblés sur doubles et fixtures consignés. Matrice RLS réelle non acquise pour ce périmètre. | P0 · Qualifier lectures et refus entre tenants/rôles sur Cloud, API privilégiée, PostgREST et Storage selon ressource. | Isolation, données voyageurs et documents. |
| D · MFA et révocation | 009–010, 025, 044, 049–052, 055–056, 060 | A/B/C, SEC-MFA-01C et COLLAB-ARB-18. Pilote et preuves locales partielles. Recette réelle restante. | P0 · Vérifier MFA, expiration, retrait d’habilitation, révocation de session et échec fermé. | S0, G01/G02 et accès privilégiés. |
| E · Journal et sécurité | 008–010, 029–030, 033, 040, 050, 053–059 | C/D, S0, sauvegarde/restauration et traces existantes. Qualification opérationnelle partielle selon preuve du Master Plan. | P0 · Prouver l’intégrité du journal, la restauration représentative et la procédure de confinement et notification. | Journal essentiel, restauration et incidents. |
| F · Logements et collaborations | 011–019, 021, 025 | B–D, OWNER-01B, COLLAB-ARB-01–20, PFC-COL-01. Gestion logement et cycle de vie partiellement qualifiés. | P1 · Recetter habilitation logement, invitation, sous-traitance, échéance et archivage selon engagements. | Avant ouverture du module. |
| G · Séjours et missions | 005, 008, 021–030 | C/F, SEJOUR-01C-B, G03, AUTO-ARB-53–55. Vue et tests sur fixtures réalisés. Recette Cloud et CTA indépendant ouverts. | P1 · Vérifier autorité par origine, aperçu d’annulation, séparation mission/séjour, réaffectation, validation et projection minimale. | Confidentialité P0 et qualification du module. |
| H · Finances | 006, 031–034, 040 | B/C/F, ARB-04, PFC-FAC-02, FIN-OWNER-03, PLS-BILL-001 pour droits commerciaux. Suivi partiel et qualification du workflow restant. | P1 · Vérifier droit catégoriel, plafonds, versions, déclaration par payeur, confirmation et contestation. | Avant ouverture du module. |
| I · Documents | 030, 038–040, 053, 057 | C/E, Storage et parcours documentaires existants. Qualification d’accès privé et de révocation à compléter. | P1 · Tester document autorisé, refus croisé, lien expiré/révoqué et export distinct tracé. | Confidentialité P0 et ouverture du module. |
| J · Welcome | 038–039, 048 | B/C/I, WELCOME-01/02/08, PLS-BILL-001. Résolveur serveur sur doubles, couverture réelle et liens privés à qualifier. | P1 si activé · Prouver séparation public/privé, édition, publication, expiration et révocation. | Avant activation. |
| K · IA et automatisations | 041–047, 049–050 | B–E, IA-COM-01/02/03, AUTO-ARB-51–60, PLS-BILL-001. Pilotes/doubles, fournisseur réel et quotas à qualifier. | P1 si activé · Prouver minimisation, cloisonnement, suivi du quota, confirmation humaine et suspension immédiate. | Avant activation. |
| L · Centre des permissions | 007, 020, 060 | B/D/E. Cible validée, existence d’un centre complet à confirmer. | P2 · Vérifier lecture de ses droits, révocation ciblée et traces par acteur. | Après qualification du socle. |
| M · Équipes et multirôles | 001–004, 016, 018–019, 051 | B–D/L, matrice commerciale. Conception, granularité et implémentation à qualifier. | P2 · Vérifier changement d’espace, droits individuels, modèles et responsabilités de copropriété. | Après qualification du socle. |
| N · Gestion avancée | 031–038 | F/H/I, GES-01/04/05/08/10. Conception validée, lots Gestion avancés à faire selon registre. | P2 · Tester mouvements et allocations isolés, seuils, inventaire et sortie validée. | Après qualification du socle. |
| O · Délégation et validation avancées | 007, 013–014, 017, 025, 028–029, 032 | B/D/F/L, collaboration et sollicitations existantes. Circuits configurables à préciser. | P2 · Tester limites de délégation, durée, seuils, confirmation et effet de révocation. | Après qualification du socle. |
| P · Administration avancée | 010, 051–055, 060 | D/E, SEC-MFA et fonctions Administration existantes. Assistance temporaire à qualifier. | P2 · Prouver autorisation, lecture seule par défaut, fin de session et journal. | Après qualification du socle. |
| Q · Multi-agences | 002–004, 016, 018–019 | B/C/M. Cible avancée, qualification à faire. | P3 · Prouver cloisonnement entre agences, zones et organisations, y compris droits cumulés. | Croissance. |
| R · Supervision avancée | 049–050, 053–054, 056, 058–060 | D/E/K/P/Q, alertes et incident existants à cartographier. Supervision avancée à qualifier. | P3 · Tester revue périodique, alertes utiles, révocation validée et connexions distinctes. | Croissance, après socle d’incidents P0. |

**Droits commerciaux P1.** PLS-BILL-001 conserve le chantier canonique des couvertures, de la consommation et du cycle de vie. Les lots B, J et K consomment son autorité qualifiée. Les fonctions avancées P2/P3 sont proposées après qualification du socle ou pour la croissance, hors périmètre initial de bêta. Une fonction reportée reste désactivée tant que ses protections nécessaires ne sont pas qualifiées.

**Prochaine action technique proposée.** PLS-DROITS-01A, limitée aux parcours P0 prioritaires. Partir de la liste et du détail des réservations, d’un document privé et d’une action d’administration. Relever les points d’entrée, garde, principal, périmètre, décision, projection et preuve existante. Préparer la matrice de recette Cloud en lecture seule distinguant API applicative, PostgREST et Storage, avec deux tenants fictifs, un rôle hors périmètre et les cas MFA/révocation déjà prévus par SEC-MFA-01C.
