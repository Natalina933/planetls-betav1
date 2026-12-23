# Sécurité des collaborations et des quatre espaces

**23 décembre 2026 · PLS-COLLAB-SEC-CONSOLIDATION-01** — Référentiel de conception lié au [Master Plan et à son registre des recettes](master-plan-planetls.md#registre-des-recettes-à-réutiliser-ou-préparer). Nathalie a validé l’option D pour chacune des six décisions suivantes. Les douze décisions du 22 décembre restent en vigueur. **18/18 en conception. SEC-COLLAB 🟠 Partiel · P0 Critique. NO-GO sécurité COLLAB et bêta PlanetLS.**

## Matrice de couverture au 23 décembre

Les statuts portent sur la cible complète. Les références de tests désignent les recettes existantes à compléter. Le registre conserve ses résultats antérieurs.

| Référence | Décision validée | Existant | Écart | Risque | Priorité | Dépendances | Tests attendus | Statut réel |
|---|---|---|---|---|---|---|---|---|
| SEC-COLLAB-01D | D · Révoquer par usage | Filtrage des notes, préavis | Lecture historique et liens après retrait | Divulgation voyageur | P0 Critique | F, règles de conservation | 24–30, refus et export légitime | 🟠 Partiel |
| SEC-COLLAB-01E | D · Exiger la passation | État d’attente, signature, programmation SQL | Aucune preuve de checklist bloquante commune aux activations | Ouverture anticipée | P0 Critique | F, contrat versionné, G | 07–09, 23–26, 30 | 🟠 Partiel |
| SEC-COLLAB-01F | D · Aligner les contrôles | Gardes API, MFA, politiques SQL | Parité des accès directs et privilégiés à établir | Accès inter-organisations | P0 Critique | Identités, mandats, D | 03, 17, 29 dans chaque espace | 🟠 Partiel |
| SEC-COLLAB-01G | D · Rendre les opérations critiques atomiques | Reprise par devis et clés de mission | Autorisation et écriture séparées | Droits périmés, doublons | P0 Critique | F, transitions E, contraintes | 06, 13, 18–23 en concurrence | 🟠 Partiel |
| SEC-COLLAB-01H | D · Qualifier les dossiers hérités | Refus ciblés sur continu identifiable | Diagnostic et restauration à préparer | Droits induits ou perte de continuité | P0 Critique si sécurité, P1 Prioritaire sinon | D–G, référentiels versionnés | 08, 23–30 avant et après reprise | 🔴 À faire |
| SEC-COLLAB-01I | D · Prouver chaque niveau | Registre, tests locaux, pilotage | Recette réelle et preuves continues incomplètes | Faux GO | P0 Critique pour les preuves, P2 Important pour le centre | D–H, environnement autorisé | 01–30 et contrôles transversaux | 🟠 Partiel |

## Existant réutilisable et limites des preuves

- ✅ **Code consulté.** Dans `src/app/api/_shared/`, réutiliser `housingCollaboration.ts` pour la création et la reprise, `continuousAuthorization.ts` pour les parties, signatures, période et prestations, `collaborationLifecycle.ts` pour la prise d’effet et `missionCreationAuthorization.ts` pour les créations libres. Les contrôles de période de 01C concernent `collaborationInterventions.ts`, `stayMissionAssignments.ts` et `src/app/api/owner/reservations/route.ts`. Cette dernière vérifie aussi l’UUID de propriété fourni contre la demande. Cela ne qualifie pas toutes les anciennes correspondances logement/propriété.
- ✅ **Identité et confidentialité.** Réutiliser dans `src/server/auth/` les modules `apiAuth`, `roleGuards`, `principalRights`, `businessAuthorization`, `adminAccess` et `adminMfaPolicy`. Inventorier les pouvoirs et délégations effectivement couverts avant extension. Reprendre le filtrage de `src/app/api/reservations/[id]/route.ts`, les tests `reservation-detail-privacy` et `concierge-reservations-list-privacy`, ainsi que les liens temporaires de `src/app/api/provider/profile-documents/[id]/download/route.ts`. L’expiration seule ne prouve pas une révocation immédiate.
- ✅ **Contradiction d’activation.** Dans `supabase/migrations/20260921130000_contract_internal_signatures.sql` (139, 196, 221–252), la signature peut passer directement à actif ou programmé selon la date. La RPC `activate_due_signed_collaborations` peut ensuite activer à échéance. Aucun des deux chemins ne démontre la passation exigée par E. Conserver les signatures et soumettre les deux transitions au même contrôle, y compris lors d’une reprise. 🔴 Planification réelle et version déployée inconnues.
- 🟡 **Écart d’isolation.** Dans le même dossier, `20260621000100_housing_collaborations.sql` (30–43) et `20260729153000_reservations_core.sql` (85–130) s’appuient notamment sur le propriétaire ou les participants. Le détail API vérifie aussi la participation hors administration. Ces conditions ne prouvent ni le mandat actuel ni la révocation. Vérifier politiques cumulées, privilèges, colonnes et chemins serveur sur base isolée avant de conclure à une fuite réelle.
- **Provenance.** SEC-01B, 74 tests réussis rapportés. SEC-01C, 57/57 et TypeScript rapportés séparément. Le diff local à `f866cfc0` comprend les quatre fichiers de contrôle de période et `src/tests/concierge-operational-workflow.test.mts`. Les cinq fichiers 01C et ce référentiel ont ensuite été enregistrés dans le commit mixte `8a63cb51`. Aucun test applicatif rejoué pour cette consolidation.

## Règles cibles communes

**01D — Confidentialité et révocation.** Décider pour chaque identité, organisation, profil, rôle, mandat ou délégation, logement, prestation, période, catégorie de données, action, statut contractuel et motif légitime. Séparer opérations, contrat, finance, historique et clôture/litige. À la suspension ou fin effective, retirer sur le périmètre touché les coordonnées voyageurs, codes, clés, consignes privées et réservations futures. Limiter devis, contrats, factures et justificatifs aux usages encore justifiés. Qualifier durées et exceptions avec Nathalie pour conservation, désaccord, litige et passation. Invalider les habilitations, sessions concernées, caches, téléchargements, accès fichiers et intégrations, y compris OTA. Contrôler à nouveau chaque réactivation. Minimiser les données et protéger les traces de décision.

**01E — Passation.** Devis accepté → contrat signé → préparation → validation des prérequis → activation programmée → activation effective. Conserver le verrou `pending_handover` dès l’acceptation tant que les conditions manquent. Générer une checklist déterministe personnalisable et versionnée selon le contrat, les biens, les prestations et responsabilités. Distinguer éléments bloquants, recommandés et facultatifs. Associer preuve, validateur habilité, date et version à chaque validation. Prévoir relances et notifications déterministes.

Inclure selon le cas clés, accès, consignes, accueil, départ, ménage, linge, inventaire, stocks, réservations, urgences, assurances, documents, tarifs, plafonds, RSE, habilitations et intégrations. Au serveur et en base, revérifier à l’échéance et après avenant. Activation progressive et suspension par prestation uniquement si prévues au contrat, sans déroger aux blocages communs. Appliquer aux remplacements et sorties avec ENTRAIDE, STOCKS et CHANNEL.

**01F — Contrôles communs.** Refuser par défaut. Adapter l’interface aux droits, authentifier chaque requête, contrôler l’organisation active et la ressource côté serveur puis aligner RLS et contraintes PostgreSQL. Étendre les mécanismes existants par métier. Délimiter et tracer tout accès privilégié, y compris Administration avec MFA et traitements automatiques. Filtrer fichiers, pièces jointes, recherches, exports, notifications, intégrations et contexte IA avant diffusion. Isoler les caches par périmètre de droits et vérifier index et performances.

| Espace | Autorisation à démontrer | Refus à démontrer |
|---|---|---|
| Propriétaire | Partager son bien avec le mandataire prévu | Autre bien ou destinataire |
| Conciergerie | Traiter le séjour délégué sur la période | Ancien collaborateur ou prestation suspendue |
| Artisan | Lire les seules consignes de sa mission | Autre intervention ou coordonnées superflues |
| Administration | Action justifiée, habilitée, MFA et tracée | Profil restreint ou changement de contexte indu |

**01G — Concurrence.** Dans une transaction PostgreSQL, relire les droits et versions, verrouiller les lignes exposées si nécessaire, contrôler la transition et écrire ensemble les effets liés. Prévoir unicité métier, clé d’idempotence, détection des conflits, trace et reprise sans mutation partielle. Couvrir devis, contrats, collaborations, réservations, planning, missions, artisans, commandes, stocks, finances et documents. Tester deux créations simultanées et une révocation concurrente.

Une transaction locale ne garantit pas l’effet externe. Pour Welcome, messagerie, channel managers, automatisations et IA, suivre les opérations, dédupliquer, traiter les événements désordonnés, borner les reprises et compenser si possible. Éviter boucles, relances et débits de crédits multiples. En conflit, proposer relecture guidée en Simplifié, comparaison en Standard, détail des versions en Expert. Conserver les mêmes permissions dans les trois modes.

**01H — Compatibilité.** Classer par diagnostic déterministe les dossiers compatibles, incomplets, à vérifier, bloqués ou historiques. Maintenir les opérations déjà justifiées et l’intégrité des engagements, factures et preuves. Ne déduire aucun droit d’une lacune. Préremplir un assistant de régularisation et faire valider humainement chaque pouvoir ou condition manquante. Étendre aux offres, finances, stocks, Welcome, documents, intégrations, IA et préférences des quatre espaces.

Versionner les référentiels. Avant migration progressive reproductible et idempotente, mesurer l’impact, simuler à blanc, sauvegarder et tester la restauration. Vérifier sur base locale fraîche puis existante représentative, compléter en environnement isolé autorisé. Comparer droits, données et compteurs après reprise. Prévoir accompagnement et retour arrière sans rouvrir les accès ni écraser les nouvelles données. Toute faille reste P0, une incompatibilité fonctionnelle seule relève de P1.

**01I — Preuves continues.** Distinguer pour chaque fonctionnalité **conception validée → implémentation réalisée → validation automatisée → validation réelle isolée → autorisation explicite de mise en ligne**. Documenter indépendamment chaque niveau avec critères, couverture, référence Git, résultats attendus et observés, migrations, nettoyage, risques, restauration et décision. Réutiliser les comptes fictifs existants après vérification, `test:e2e:local`, `.github/workflows/e2e.yml` et le modèle de `test:profiles:rls:local` sans extrapoler sa couverture. Étendre progressivement `src/server/admin/dailyPilotage.ts` et son registre au centre qualité, à la supervision et aux contrôles de publication progressive.

## Correspondance avec les 30 recettes du Master Plan

| Décisions initiales | Recettes existantes | Compléments de sécurité attendus |
|---|---|---|
| COLLAB-01 recherche, 02 fiche | 01–02 | D/F · Résultats publics et privés, isolation des recherches et caches |
| COLLAB-03 demande, 04 qualification | 03–04 | D/F · Partage sélectif, réponses, pièces et changements autorisés |
| COLLAB-05 devis, 06 négociation | 05–06 | F/G · Version négociée, acceptation concurrente et rejeu |
| COLLAB-07 contrat, 08 signature | 07 | E/F/G · Pouvoirs des signataires et version commune |
| COLLAB-09 activation | 08–09 | E/G · Passation incomplète, refus prématuré, ouverture progressive et échéance |
| COLLAB-10 prise en charge | 10–18 | D–G · Réservation, confidentialité voyageurs, accueil, départ, ménage, linge, stocks, horaires, organisations et doublons |
| COLLAB-11 suivi et finance | 19–22 | D/F/G · Artisan mandaté, clôture, facture unique, règlement et avoir |
| COLLAB-12 évolution et sortie | 23–30 | D–H · Avenant, suspension, remplacement, résiliation, révocation, historique, accès directs inter-organisations et réactivation |

**Matrice à exécuter.** Croiser chaque recette applicable avec visiteur anonyme, deux propriétaires et deux conciergeries indépendants, collaborateurs habilité et non habilité, ancien collaborateur, artisan mandaté et extérieur, Administration habilitée et restreinte, utilisateur multiprofil et service automatisé. Pour chaque identité, comparer lecture et écriture autorisées ou refusées via session API, accès RLS non privilégié et traitement serveur pertinent. Relire après refus et rejeu, vérifier absence de fuite et de mutation métier, compteurs, fichiers et effets externes. Ajouter MFA, panne et reprise, migration, intégrations simulées et maîtrise des coûts IA. Priorité aux recettes 06–13, 18 et 29 déjà prévues, puis 23–30 pour la sortie.

## Feuille de route et responsabilités

| Lot | Mission et ordre de dépendance | Critère de passage |
|---|---|---|
| 0 · P0 | Codex inventorie routes, RPC, politiques, données et preuves. Doty / Nathalie arbitrent conservation, blocages et choix restrictifs 01B | Matrice acteur × action × périmètre × état et transitions approuvées |
| 1 · P0 | Après 0, Codex précise les contrôles communs F puis traite D et E en parallèle sur périmètres séparés. Copilot prépare la checklist et ses états fictifs | Refus avant passation et après retrait, maintien de l’historique justifié |
| 2 · P0 | Après définition des droits, Codex aligne RLS, accès directs et fichiers par ressource | Cas positifs et négatifs par tenant documentés et testables |
| 3 · P0 | Après définition des transitions, Codex traite activation, partage puis effets financiers et stocks. Parallèle au lot 2 hors tables communes | Rejeu unique, conflit explicite et aucune écriture partielle |
| 4 · P0/P1 | Codex prépare le diagnostic dès 0 pour identifier les exceptions avant durcissement. Après 1–3, Doty / Nathalie valident la régularisation, Copilot prépare l’accompagnement | Simulation, restauration et compatibilité prouvées avant toute reprise autorisée |
| 5 · P0 | Après 1–4 et autorisation explicite, Codex exécute la recette réelle sur Cloud de test isolé de préférence. Doty / Nathalie valident les résultats métier | Dossier de preuves par fonction et risques restants qualifiés |
| 6 · P2 pour les enrichissements | Après 5, généraliser par espace, automatiser et superviser. Copilot étend le pilotage Administration, Codex vérifie les contrôles | Couverture suivie, alertes et restauration vérifiées |

Les contrôles P0 des espaces ouverts s’appliquent avant publication, même si le centre qualité arrive plus tard. Design system et composants mutualisés, adaptations métier, RSE et assistants déterministes sont communs. Les modes d’affichage ne confèrent aucun droit. IA facultative, consultative et plafonnée, exclue des décisions critiques. Aucun appel payant requis pour les contrôles récurrents.

**Seuil de publication.** Aucun P0 ouvert sur le périmètre publié. Tout P1 d’un parcours inclus bloque sa publication. P2/P3 reportables si compatibles. Désactiver réellement côté serveur les fonctions exclues. Exiger les preuves réelles API et RLS et l’autorisation explicite de Nathalie avant déploiement.
