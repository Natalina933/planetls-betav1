# Instructions projet PlanetLS

## Master Plan — règles de pilotage

### Encodage et langue

- PlanetLS est un site francophone. Tous les fichiers texte doivent rester en `UTF-8 sans BOM`.
- Les textes visibles par l'utilisateur doivent utiliser les accents français corrects. Il est interdit de supprimer les accents pour contourner un problème d'encodage.
- Avant toute modification automatisée de texte, vérifier l'encodage réel du fichier et éviter les conversions globales ou doubles conversions.
- Les routes, identifiants techniques et clés existantes ne doivent pas être renommés uniquement pour ajouter des accents.

### Definitions de gouvernance

- Une **mission importante** modifie un parcours utilisateur, une regle metier, une API, un schema de donnees, une permission, une integration externe, une dependance majeure ou un risque produit/technique.
- Une **evolution significative** est une modification qui peut changer le statut, la priorite, les preuves, les dependances, les limites connues ou la roadmap d'un sujet du Master Plan.
- Un **audit** est une analyse factuelle et datee du code, des migrations, des tests et, si applicable, des donnees ou integrations. Il produit des preuves, ecarts et prochaines actions ; il ne remplace pas le Master Plan.
- Un **workflow** est une chaine de transitions metier ou techniques, avec declencheur, acteur ou systeme responsable, permissions, donnees persistantes, erreurs et resultat attendu.


### Niveau de preuve

Dans les audits et les conclusions techniques, qualifier les constats importants :

- ✅ Vérifié dans le code : citer les fichiers concernés et préciser les tests exécutés, le cas échéant.
- 🟡 Déduit du code mais non testé : expliciter le raisonnement et la vérification restante.
- 🔴 Hypothèse à confirmer : indiquer les éléments manquants pour conclure.

Une lecture du code ne prouve pas le fonctionnement en exécution ni l'état de la production. Ne pas présenter une déduction ou une hypothèse comme un résultat testé.

### Préservation du comportement existant

- Avant toute modification, identifier les fonctionnalités directement impactées, dans le périmètre de la demande.
- Ne pas modifier volontairement un comportement existant sans demande explicite.
- Vérifier la non-régression des comportements concernés avec des contrôles proportionnés.
- Signaler toute régression potentielle et toute vérification restante dans le compte rendu final.

### Réutilisation avant création

- Avant de créer un composant, un hook, un service, un type, une modal ou une page, rechercher un équivalent existant dans les dossiers concernés.
- Privilégier sa réutilisation ou son extension lorsque cela répond au besoin, sans refactorisation hors périmètre.
- Éviter les duplications de logique métier.

### Migrations et permissions Supabase

- Toute migration doit etre testee sur une base locale fraiche et sur une base existante representative avant d'etre declaree terminee. Si un rollback, une sauvegarde ou une previsualisation est necessaire, son statut doit etre documente.
- Toute fonctionnalite qui lit ou ecrit des donnees Supabase doit inclure une verification RLS dans sa checklist : acces autorise, acces refuse entre roles ou tenants, et parcours serveur lorsque pertinent.

Le document officiel de pilotage est `docs/master-plan-planetls.md`.

Après toute évolution fonctionnelle, technique ou métier significative, analyser les fichiers modifiés et mettre à jour ce Master Plan dans la même mission. La mise à jour doit refléter l'état réel du code, le statut de la fonctionnalité, les priorités, la roadmap, les dépendances, les limites, les nouvelles idées et les décisions importantes. Ne pas créer un nouvel audit lorsque l'information peut être intégrée au document principal.

## Synchronisation GitHub / Master Plan — Règles permanentes

La synchronisation systématique entre GitHub Issues, le Master Plan, les développements et les preuves de validation s'applique à toutes les missions PlanetLS et à tous les agents IA (Copilot, Codex, et futurs agents). Validée par Nathalie le 24 décembre 2026.

### 12 Principes fondamentaux

1. **Source unique de stratégie :** Master Plan reste le référentiel fonctionnel et stratégique définitif.
2. **Suivi opérationnel :** GitHub Issues constitue le suivi opérationnel et les tâches à court terme.
3. **Recherche préalable :** Chaque mission doit rechercher un ticket existant avant toute création (éviter doublons).
4. **Référencement croisé :** Chaque ticket référence l'identifiant de mission du Master Plan dans sa description.
5. **Spécification des tickets :** Périmètre clair, priorité (P0–P4), dépendances, critères d'acceptation, preuves attendues.
6. **Statuts distingués :** Conception → Conception validée → Implémentation → Tests locaux → Validation Cloud → Recette.
7. **Synchronisation fin de mission :** Mise à jour Master Plan + commentaires GitHub informatifs + liens commits.
8. **Commits et pull requests :** Référencer le ticket GitHub dans les messages (ex: `#123`).
9. **Fermeture encadrée :** Aucun ticket ne doit être fermé prématurément (risque de perte de contexte).
10. **Fermeture interdite :** Validation humaine (Nathalie), recette réelle (Cloud, non doubles), preuve sécurité obligatoires.
11. **Décisions stratégiques :** Toutes les décisions fonctionnelles restent soumises à validation de Nathalie.
12. **Éviter duplication :** Pas de duplication inutile du Master Plan dans GitHub. Liens et résumés suffisent.

### Vérification préalable obligatoire

Avant chaque mission importante, exécuter :
```bash
git branch --show-current
git status --short
git diff --stat
git diff --check
git log -5 --oneline
```
Consulter Master Plan pour dépendances et arbitrages existants.

### Labels GitHub — Organisation commune

**Priorité :** `P0 · Critique`, `P1 · Prioritaire`, `P2 · Important`, `P3 · Confort`, `P4 · Évolution future`<br>
**Domaine :** `Propriétaire`, `Conciergerie`, `Artisan`, `Administration`, `Transversal`<br>
**Nature :** `UX`, `Fonctionnalité`, `Sécurité`, `Anomalie`, `Documentation`, `Tests`, `Migration`<br>
**Statut métier :** `À faire`, `Conception validée`, `En cours`, `Partiel`, `À tester`, `Validation Cloud requise`, `Bloqué`, `Terminé`, `Obsolète`

Chaque ticket utilise minimum 1 label Priorité + 1+ Domaine + 1 Nature (si pertinent).

Le code, les migrations réellement appliquées et les tests sont les sources de vérité. La présence d'une page, d'un composant ou d'une route ne suffit pas pour déclarer une fonctionnalité terminée.

Statuts autorisés : `✅ Terminé`, `🟡 En cours`, `🟠 Partiel`, `🔴 À faire`, `⚠️ Bloqué`, `⏸️ Reporté`, `❌ Abandonné`.

Priorités : `P0 Critique`, `P1 Prioritaire`, `P2 Important`, `P3 Confort`, `P4 Évolution future`.

Les petites corrections typographiques ou purement visuelles ne nécessitent pas de mise à jour, sauf si elles changent une règle commune du design system.

## Principes d'architecture PlanetLS

Ces principes guident les évolutions ; ils ne constituent pas une preuve de conformité de tous les parcours existants.

- Source de vérité des données métier persistées : Supabase.
- Frontend : Next.js.
- Authentification : Supabase Auth ; sessions applicatives gérées par NextAuth.
- Permissions : politiques RLS et contrôles serveur adaptés aux parcours ; les accès privilégiés doivent être explicitement autorisés.
- Isolation multi-tenant obligatoire pour les données et parcours concernés, à vérifier dans chaque évolution.
- Pas de duplication de logique métier ; privilégier la réutilisation des composants existants.
- Les workflows sont pilotés par les statuts métiers et leurs transitions autorisées.

### Navigation, modes et préférences partagés

- Avant une évolution transversale, lire les décisions applicables du Master Plan, inventorier les composants et mécanismes existants, et préserver les travaux concurrents.
- Réutiliser la navigation, le Design System, les modes, les préférences et le tiroir « Aperçu rapide » existants; spécialiser selon le métier seulement si nécessaire.
- Distinguer mode d’interface, mode métier, abonnement et autorisation. Simplifié, Standard et Expert ne changent jamais les droits; conserver les préférences par compte, espace et mode sans perte lors d’un changement.
- Vérifier les permissions côté serveur et l’isolation compte/organisation. Masquer un lien, enregistrer un favori ou filtrer la recherche n’est pas un contrôle d’accès; réévaluer les droits lors des changements et révocations.
- Concevoir responsive et accessible dès le départ. Préférer les traitements déterministes et gratuits; ne pas présenter une fonctionnalité indisponible comme opérationnelle ni déclencher d’action métier sans ses validations.
- Tester les régressions dans les espaces concernés et rapporter les preuves réellement obtenues et les limites restantes. Une décision validée n’est pas une implémentation livrée.

## Vérification de fin de mission importante

- [ ] Le développement demandé est réalisé et les fichiers concernés ont été relus.
- [ ] Les tests, le lint, le build ou les vérifications pertinentes ont été exécutés.
- [ ] Les permissions, erreurs, chargements, états vides et données persistées ont été contrôlés selon le contexte.
- [ ] Le statut, la priorité, les preuves et la prochaine action ont été actualisés dans le Master Plan.
- [ ] La roadmap, les dépendances et les limites connues ont été réévaluées.
- [ ] Les idées nouvelles ont été enregistrées sans doublon, sans être implémentées hors demande.
- [ ] Les décisions significatives ont été ajoutées au journal.
- [ ] Aucun audit ou document redondant n'a été créé.

- [ ] Toute migration concernee a ete validee sur une base fraiche et une base existante representative, avec rollback, sauvegarde ou previsualisation documente si necessaire.
- [ ] Toute fonctionnalite impliquant Supabase a une verification RLS documentee : acces autorise, refus entre roles ou tenants, et parcours serveur si pertinent.

## Compte rendu final

Toute mission importante se termine par une section `Mise à jour du pilotage PlanetLS` indiquant le fichier mis à jour, les statuts et priorités déplacés, les tâches ou idées ajoutées, les contradictions détectées et les vérifications restantes. Si aucun impact significatif n'existe, l'indiquer explicitement.
## Mode d'intervention légère — économie de tokens

Pour une demande explicitement limitée à une petite modification locale
(visuel, CSS, texte, icône, espacement, responsive local, état d'affichage
ou ajustement mineur d'un composant existant) :

- Ne pas auditer le projet.
- Ne pas lire le Master Plan sauf si la modification révèle un impact
  fonctionnel, métier ou technique significatif.
- Ne pas explorer les fichiers sans rapport direct avec la demande.
- Commencer par le fichier ou composant explicitement indiqué par l'utilisateur.
- Lire uniquement ses dépendances directes si nécessaire.
- Réutiliser les composants, styles et tokens existants.
- Ne pas refactoriser du code hors périmètre.
- Ne pas créer de dépendance.
- Ne pas modifier l'architecture.
- Ne pas créer de documentation ou d'audit supplémentaire.
- Ne pas mettre à jour le Master Plan pour une modification purement visuelle locale.
- Exécuter uniquement les tests ou vérifications ciblés nécessaires.
- Ne pas lancer la suite complète, le build global ou les E2E complets sauf nécessité réelle.

Si la modification nécessite finalement une évolution significative au sens
des règles de gouvernance ci-dessous, quitter ce mode et appliquer les règles
complètes du projet.

### Compte rendu léger

Pour une intervention légère, terminer avec seulement :

- Fichiers modifiés
- Modification réalisée
- Vérification/test effectué
- Problème éventuel restant

Réponse concise.

## Classification rapide des missions Codex

Avant toute intervention, identifier la catégorie de la demande pour ajuster
la lecture du contexte, les vérifications et le compte rendu.

### A — Visuel local

CSS, SCSS, textes, icônes, composants de présentation ou ajustement mineur
d'une interface existante.

- Lire uniquement les fichiers ciblés et les dépendances nécessaires.
- Ne pas relire le Master Plan sans impact métier, technique ou sécurité.
- Préserver la logique existante et les composants, fonctions, styles et tokens déjà en place.
- Effectuer des vérifications proportionnées : diff, `git diff --check`,
  et vérification visuelle si le rendu le justifie.
- Pour du TSX, lancer un typecheck seulement si des imports, types, props ou hooks sont concernés.

### B — Fonctionnalité métier

Onboarding, recherche, demandes, devis, contrats, séjours, missions,
facturation ou tout parcours utilisateur significatif.

- Examiner le parcours concerné et ses dépendances utiles.
- Vérifier les API, états d'erreur, chargements, permissions et données persistées selon le contexte.
- Exécuter les tests ciblés, puis un typecheck ; lancer un build seulement si le risque technique le justifie.
- Mettre à jour le Master Plan selon les règles de pilotage existantes.

### C — Base de données et sécurité

Supabase, migrations, RLS, authentification, permissions, rôles, tenants ou
écriture distante.

- Faire un diagnostic préalable et vérifier les impacts avant toute action.
- Prévoir le rollback, la sauvegarde ou la prévisualisation quand une migration est concernée.
- Exécuter les tests de sécurité et de permissions adaptés.
- Ne jamais effectuer d'écriture distante sans validation explicite.

### D — Audit

Analyse, cadrage, revue ou rapport sans demande de modification.

- Travailler en lecture seule.
- Limiter les recherches aux fichiers et dossiers concernés.
- Produire un rapport sourcé et distinguer ce qui est vérifié de ce qui reste à confirmer.
- Ne modifier aucun fichier et ne lancer aucun test d'exécution inutile.

Si une mission A révèle un impact métier, technique ou sécurité, signaler le
changement de catégorie avant d'élargir le périmètre.

## Économie de contexte et de vérifications

- Commencer par les fichiers nommés dans la demande.
- Privilégier les recherches bornées au dossier concerné.
- Éviter les sorties terminal volumineuses.
- Ne pas relire intégralement les documents de gouvernance pour une modification mineure.
- Ne pas relancer plusieurs fois les mêmes tests sans raison.
- Ne pas créer de documentation redondante.
- Préserver l'encodage UTF-8 sans BOM et les accents français ; ne pas effectuer
  de conversion globale d'encodage.
- Ne jamais supprimer un test nécessaire uniquement pour économiser des crédits.

Pour une refonte importante de page, dashboard ou popup, réaliser une
vérification navigateur desktop et mobile si l'outil est disponible, comparer
avec la maquette lorsqu'elle est fournie, puis corriger les écarts dans le
périmètre autorisé. Ne jamais prétendre avoir vérifié le rendu si aucune
capture réelle n'a été réalisée. Pour un simple changement de couleur ou
d'espacement, une capture n'est pas systématiquement nécessaire.

Adapter le rapport final à la catégorie : court pour A, centré sur les impacts
métier pour B, détaillé sur les preuves techniques et sécurité pour C, structuré
et sourcé pour D. Ne pas répéter les instructions de la mission dans le rapport
final.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Connexion rapide de développement

La connexion rapide aux quatre espaces est une fonctionnalité obligatoire de développement PlanetLS. Toute modification susceptible de l'affecter doit préserver son fonctionnement et réussir les tests de non-régression. Elle reste strictement désactivée sur les environnements publics. Ne pas supprimer cette fonctionnalité sans accord explicite de la responsable du projet.
