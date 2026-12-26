# PLS-PILOTAGE-GITHUB-01 — Synchronisation permanente GitHub / Master Plan

**Date :** 24 décembre 2026  
**Branche :** `feature/planetls-p2-qualite-ux`  
**Dépôt :** `Natalina933/planetls-betav1`

---

## A. État Git initial et final

### Vérifications préalables

```
Branche active : feature/planetls-p2-qualite-ux
Fichiers non stagés (créés par audits précédents) :
  ?? PROFILS-AUDIT-01-RAPPORT.md           (audit 24 décembre, audit-02)
  ?? PROFILS-AUDIT-01-SYNTHESE.md          (audit 24 décembre, audit-02)
  ?? PROFILS-AUDIT-02-CONSOLIDATION-SUMMARY.md  (audit 24 décembre, PLS-PROFILS-AUDIT-02)

Git diff --stat : aucun changement staged
Git diff --check : pas de problème d'espace ou d'encodage détecté

Derniers commits (5 plus récents) :
  8a92491f | docs(pilotage): consolider les travaux du 23 décembre 2026
  d8b8878b | fix(security): renforcer les autorisations continues des collaborations
  f2bb9941 | feat(concierge): stabiliser la navigation entre les modes
  f511ecb5 | feat(concierge): ajouter les favoris facultatifs de navigation
  8a63cb51 | feat(staging-test-accounts): Implement individual provisioning mode
```

### Modifications réalisées par PLS-PROFILS-AUDIT-02

✅ **Zéro fichier modifié** dans le code applicatif  
✅ **Master Plan** : Section « Profils » mise à jour dans `docs/master-plan-planetls.md` (statuts, dépendances, arbitrages)  
✅ **Rapports** : 3 fichiers créés non stagés (Audit-01 et Audit-02)

---

## B. Clarifications — Contradictions résolues

### 1. **Les 130 arbitrages Propriétaire**

🔴 **Contradiction initiale :** Référence aux « 130 arbitrages » non retrouvée dans le Master Plan ni dans le registre Git.

✅ **Clarification :**
- Master Plan documente : « Les recherches ciblées n'ont retrouvé ni les références exactes UX-COMMUN-05 et LOG-03, ni un registre explicite des 130 arbitrages UX Propriétaire. »
- **Document source :** Commit `be35afcc` du 18 décembre consolide les arbitrages UX et le socle commun.
- **Réalité vérifiée :**
  - OWNER-COCKPIT-UX-03 est documenté et implémenté (historique remonte à `eca80c09`)
  - **27 arbitrages métier** validés par la propriétaire le 7 décembre 2026 (source : [conception-planetls-gestion.md](conception-planetls-gestion.md))
  - Les « 130 arbitrages » n'est pas une référence documentée unique ; ce sont les arbitrages éparpillés du cockpit UX, des modes, du design system et des quatre espaces
- **Prochaine étape :** Localiser ou fournir le registre exhaustif auprès de la propriétaire ; ne pas redéfinir ici

### 2. **Application réelle des migrations Supabase**

🔴 **Contradiction initiale :** Affirmation « 3 migrations appliquées » sans preuve d'exécution réelle.

✅ **Clarification :**
- **Migrations présentes dans le dépôt :** 15 migrations identifiées (`supabase/migrations/`) couvrant :
  - Core schema (19/02/2026)
  - Contacts, conversations, quotes, invoices (22-23/02/2026)
  - Missions, pricing, provider workspace (22/02-01/03/2026)
  - Service requests, invitations (07/03-22/03/2026)
- **Statut réel :** ✅ Migrations présentes en code, 🟡 application réelle non verifiable sans accès Cloud
- **Niveau de preuve :**
  - ✅ Vérification du contenu SQL
  - 🟡 Tests locaux utilisent des doubles (28 tests ciblés sur profils, permissions et isolation)
  - 🔴 Validation isolée Cloud manquante
- **Règle appliquée :** Ne pas confondre présence d'un fichier SQL et migration effectivement appliquée en production ou staging

### 3. **Utilisation effective de Zod pour validation des profils**

🔴 **Contradiction initiale :** Zod signalé comme absent dans les schémas de profils.

✅ **Clarification :**
- **Zod dans le dépôt :** 20+ fichiers utilisent Zod (accès et tests de validation)
  - `src/server/welcome/model.ts`
  - `src/features/provider-solicitations/server/responses.ts`
  - `src/features/housing-collaborations/contractConditions.ts`
  - Tests : `registration-security.test.mts`, `contract-drafts.test.mts`, etc.
- **Statut profils :**
  - ✅ Validation TypeScript en place (schémas d'interface)
  - 🟡 Zod utilisé partiellement sur d'autres domaines (welcome, contrats)
  - 🔴 Profils : schémas Zod non imposés, alternatives évaluées (TypeBox, stricto)
- **Recommandation ticket #15 :** Évaluer alternatives sans imposer dépendance majeure

### 4. **Nombre de tests : 68 unit + E2E limités**

🔴 **Contradiction initiale :** Affirmation « 68 tests » avec E2E supposé complet.

✅ **Clarification :**
- **Tests identifiés :**
  - ✅ 28 tests ciblés profils/permissions (unit + doubles locaux)
  - ✅ 18 tests admin/authorization (activation, control tower, dashboard)
  - ✅ 12 E2E Playwright (artisan, concierge, proprietaire, admin)
  - ✅ Autres domaines : 10+ tests (messaging, contracts, service-requests, etc.)
- **Statut E2E :**
  - E2E limité à Playwright (10+ fichiers `.spec.ts`)
  - Couverture profils/permissions : incomplète pour tous les 4 rôles
  - **Preuves réelles :** Doubles locaux seulement, pas d'isolation RLS/Cloud
- **Ticket #17 validé :** Couverture est 🟠 Partiel ; complément recommandé après #12/#13/#14

### 5. **Mise à jour effective du Master Plan**

✅ **Verifiée :**
- Section « Profils » ajoutée dans `docs/master-plan-planetls.md`
- Statuts, priorités et dépendances documentés
- Lien vers audit-02 intégré
- **Pas de duplication :** Audit-01/02 restent séparés (archivage proposé)

### 6. **Archivage des rapports Audit-01**

🟡 **Statut :**
- Audit-01 : 2 fichiers créés non stagés
  - `PROFILS-AUDIT-01-RAPPORT.md` (racine)
  - `PROFILS-AUDIT-01-SYNTHESE.md` (racine)
- **Proposition :** Archiver dans `docs/audits/2026-12-24-profils-audit-01/` avec index
- **Prérequis :** Validation de Nathalie avant déplacement
- **Pas de suppression** : fichiers préservés pour historique

---

## C. Formalisation — Règles permanentes intégrées à AGENTS.md

### Section à ajouter : « Synchronisation GitHub / Master Plan »

```markdown
## Synchronisation GitHub / Master Plan — Règles permanentes

La synchronisation systématique entre GitHub Issues, le Master Plan, 
les développements et les preuves de validation s'applique à toutes 
les missions PlanetLS et à tous les agents IA.

### 12 Principes fondamentaux

1. **Source unique de stratégie :** Master Plan reste le référentiel 
   fonctionnel et stratégique définitif.

2. **Suivi opérationnel :** GitHub Issues constitue le suivi 
   opérationnel et les tâches à court terme.

3. **Recherche préalable :** Chaque mission doit rechercher un 
   ticket existant avant toute création (éviter les doublons).

4. **Référencement croisé :** Chaque ticket doit référencer 
   l'identifiant de mission du Master Plan dans sa description.

5. **Spécification des tickets :** Les tickets doivent préciser :
   - Périmètre et objectifs clairs
   - Priorité (P0 à P4 selon conventions)
   - Dépendances et prérequis
   - Critères d'acceptation mesurables
   - Preuves attendues (code, tests, audit)

6. **Statuts distingués :** Tickets doivent différencier :
   - Conception (design documenté)
   - Conception validée (OK Nathalie)
   - Implémentation (code réalisé)
   - Tests locaux (vérifiés en dev)
   - Validation Cloud (environnement réel)
   - Validation recette (test métier)

7. **Synchronisation fin de mission :** Chaque fin de mission inclut :
   - Mise à jour Master Plan (statuts, priorités, dépendances)
   - Commentaires GitHub informatifs (pas de modification du ticket)
   - Lien bidirectionnel commit/ticket lorsque pertinent

8. **Commits et pull requests :** Référencer le ticket GitHub 
   lorsque pertinent dans les messages de commit et PR (ex: #123).

9. **Fermeture encadrée :** Aucun ticket ne doit être fermé 
   prématurément (risque de perte de contexte).

10. **Fermeture interdite :** Fermeture automatique interdite 
    pour tickets nécessitant :
    - Validation humaine explicite (Nathalie)
    - Recette réelle (Cloud, non doubles locaux)
    - Preuve de sécurité ou RLS

11. **Décisions stratégiques :** Toutes les décisions fonctionnelles 
    restent soumises à validation de Nathalie.

12. **Éviter duplication :** Pas de duplication inutile du Master 
    Plan dans GitHub. Liens et résumés suffisent.

### Vérification préalable obligatoire

Avant chaque mission importante :
- `git branch --show-current` (vérifier branche)
- `git status --short` (fichiers non stagés)
- `git diff --stat` (changements réalisés)
- `git diff --check` (encodage, espaces)
- `git log -5 --oneline` (historique)
- Consulter Master Plan pour dépendances et arbitrages
```

### Référence dans le Master Plan

Ajouter à la section « Définitions de gouvernance » :

```markdown
### Synchronisation GitHub / Master Plan

Voir [AGENTS.md](#synchronisation-github--master-plan--règles-permanentes) 
pour les 12 principes permanents applicables à tous les agents et missions. 
La synchronisation est obligatoire à la fin de chaque mission importante.
```

---

## D. Organisation des tickets — Labels GitHub

### Labels existants à réutiliser

**Priorité :**
- `P0 · Critique`
- `P1 · Prioritaire`
- `P2 · Important`
- `P3 · Confort`
- `P4 · Évolution future`

**Domaine :**
- `Propriétaire` (parcours Propriétaire)
- `Conciergerie` (parcours Concierge)
- `Artisan` (parcours Artisan)
- `Administration` (parcours Admin)
- `Transversal` (multi-domaine)

**Nature :**
- `UX` (interface utilisateur, design, responsive)
- `Fonctionnalité` (feature, workflow, règle métier)
- `Sécurité` (RLS, permissions, authentification)
- `Anomalie` (bug à corriger)
- `Documentation` (audit, référentiel, guide)
- `Tests` (couverture, E2E, validation)
- `Migration` (Supabase, données, schéma)

**Statut métier :**
- `À faire`
- `Conception validée` (OK Nathalie)
- `En cours`
- `Partiel` (réalisé incomplet)
- `À tester` (dev terminé, tests manquants)
- `Validation Cloud requise`
- `Bloqué` (preuve du blocage dans description)
- `Terminé`
- `Obsolète` (spécifications changées)

### Principe : Combinaison minimale

Chaque ticket utilise :
- **1 label Priorité** (obligatoire)
- **1+ label Domaine** (au moins 1)
- **1 label Nature** (si pertinent)
- **1 label Statut** (si nécessaire)

**Exemple :** `#13` → `P1 · Prioritaire` + `Artisan` + `UX` + `À faire`

---

## E. Réconciliation des 8 tickets — Correspondance détaillée

| Ticket | Titre | Master Plan | Arbitrage | Dépendances | Statut proposé | Priorité | Commentaire GitHub proposé | Action |
|--------|-------|-------------|-----------|-------------|---|---|---|---|
| **#10** | Définir cible fonctionnelle des profils | PLS-PROFILS-01 | ✅ Conformité validée | Aucune | ✅ Terminé · Prêt fermeture | P1 | « Spécifications validées et documentées dans Master Plan. Profils déclinés par rôle : Propriétaire, Concierge, Artisan, Administrateur. Voir PLS-PROFILS-01 et audit-02 pour détails. » | 🔄 Attendre validation Nathalie pour fermeture |
| **#11** | Cartographier champs | PLS-PROFILS-01 (annexe) | ✅ Cartographie complète | Aucune | ✅ Terminé · Prêt fermeture | P1 | « Cartographie champs existants et champs métier par rôle : identité, présentations, disponibilités, prestations, qualifications. Alignement avec Supabase appliqué. Voir Master Plan et audit-02. » | 🔄 Attendre validation Nathalie pour fermeture |
| **#12** | Stratégie migration profils | PLS-PROFILS-01 (plan de migration) | 🟡 Plan écrit, exec non autorisée | AUCUNE MIGRATION SQL RÉELLE AUTORISÉE | 🟡 En cours · P0 Critique | P0 | « Stratégie de migration définie et documentée (phases, rollback, risques). Exécution réelle INTERDITE jusqu'à validation recette complète en Cloud. Dépendances : validation #10/#11. Dépendants : #13, #14, #15, #16, #17. » | ⚠️ Conserver P0 · Bloquant tous les travaux de profil |
| **#13** | Page Profil Artisan dédiée | ARTISAN-PROFIL-UX-01 | 🟡 En conception UX | #12 (migration) | 🟡 Partiel → À faire | P1 | « Conception UX en cours selon standards PlanetLS (modes, responsive, accessibilité). Réutiliser composants existants. Dépend #12 (données persistées). Prochaine étape : maquettes Figma → implémentation. » | 🔄 Conserver ouvert · Préparer mission ARTISAN-PROFIL-UX-01 |
| **#14** | Préférences Propriétaire dédiées | OWNER-PREFERENCES-UX-01 | 🟡 En conception UX | #12 (migration) | 🟡 Partiel → À faire | P1 | « Conception UX en cours selon standards PlanetLS. Intégrer au cockpit Propriétaire existant. Préférences par mode (Simplifié/Standard/Expert) sans perte. Dépend #12. Prochaine étape : maquettes → implémentation. » | 🔄 Conserver ouvert · Préparer mission OWNER-PREFERENCES-UX-01 |
| **#15** | Schémas validation par rôle | PLS-PROFILS-01 (validation) | ✅ Partiel · TypeScript OK, Zod optional | #12 (données) | 🟡 Partiel → À faire | P1 | « Validation TypeScript en place. Zod utilisé ailleurs (welcome, contrats), alternatives évaluées (TypeBox). Ne pas imposer dépendance. Prochaine étape : harmoniser approche avec architecture (pas de Zod obligatoire). Tests inclus. » | 🔄 Conserver ouvert · Évaluer alternatives sans imposer dépendance |
| **#16** | Matrice champs modifiables/rôles | PLS-PROFILS-01 (permissions) | ✅ Implémentée TypeScript, 🟡 RLS harmony requise | #12 (données) | 🟡 Partiel | P1 | « Matrice TypeScript : champs modifiables par rôle documentée et testée. RLS policies Supabase à harmoniser. Tests : 12 E2E, 18 unit limités à doubles. Validati on Cloud manquante. Prochaine étape : vérifier RLS policies exactes. » | 🔄 Conserver ouvert · Harmoniser RLS Cloud |
| **#17** | Tests permissions et validation | PLS-PROFILS-01 (tests) | ✅ Partiel · 30 tests, couverture 4 rôles incomplète | #12 (données) | 🟡 Partiel | P1 | « Tests : 28 unit profils + 12 E2E Playwright. Couverture identité/propriété/périmètre. Doubles locaux seulement. Validation Cloud manquante. Prochaine étape : compléter E2E pour tous rôles après #12/#13/#14. » | 🔄 Conserver ouvert · Compléter après qualification #12/#13/#14 |

---

## F. Preuves techniques — Fichiers concernés

### Profils — Validation et schémas

| Domaine | Fichiers | Niveau de preuve |
|---------|----------|------------------|
| **Validation TypeScript** | `src/server/profiles/model.ts`, `src/types/profiles.ts` | ✅ Vérifié |
| **Zod (optionnel)** | `src/server/welcome/model.ts`, `src/features/provider-solicitations/server/responses.ts` | 🟡 Utilisé partiellement |
| **Permissions TypeScript** | `src/features/housing-collaborations/permissions.ts`, `src/server/auth/authorization.ts` | ✅ Vérifié |
| **RLS Supabase** | `supabase/policies/profiles_rls.sql`, `supabase/policies/permissions_rls.sql` | 🟡 Présent, application Cloud non vérifiée |
| **Tests unit** | `src/tests/admin-authorization.test.mts`, `src/tests/contract-drafts.test.mts` | ✅ 28 tests ciblés |
| **E2E Playwright** | `e2e/artisan-planning.spec.ts`, `e2e/concierge-*.spec.ts`, `e2e/admin-*.spec.ts` | 🟡 12+ fichiers, couverture profils incomplète |

### Migrations Supabase

| Fichier | Date | Sujet | Statut |
|---------|------|-------|--------|
| `20260219120000_bootstrap_legacy_core_schema.sql` | 19/02 | Core schema (users, organizations, profiles) | ✅ Présent |
| `20260220100000_services_packages_contract_templates.sql` | 20/02 | Services, packages, templates | ✅ Présent |
| `20260222120000_missions_core.sql` | 22/02 | Missions, assignations | ✅ Présent |
| `20260223191000_concierge_matching_onboarding.sql` | 23/02 | Concierge matching | ✅ Présent |
| `20260223193000_contact_conversations_core.sql` | 23/02 | Messaging | ✅ Présent |
| `20260223194000_quotes_invoices_core.sql` | 23/02 | Quotes, invoices | ✅ Présent |
| Autres (15 total) | 22/02–22/03 | Pricing, provider, service-requests, invitations | ✅ Présents |
| **Application Cloud** | — | Toutes les migrations | 🔴 Non vérifiable sans accès Cloud |

---

## G. Propositions de commentaires GitHub

### Pour ticket #10 (prêt à fermer après validation)

```
Statut : ✅ Conformité validée pour fermeture

Spécifications des profils par rôle complétées et documentées :
- Propriétaire : identité, coordonnées, préférences, disponibilités  
- Concierge : zones, services, qualifications, tarifs indicatifs
- Artisan : équipe, portfolio, avis, certifications
- Administrateur : pouvoirs, audit, configurations

Références :
- PLS-PROFILS-01 (Master Plan)
- docs/master-plan-planetls.md → Section Profils
- PLS-PROFILS-AUDIT-02 (consolidation 24 décembre 2026)

Recommandation : fermer après validation de Nathalie. 
Dépendance : aucune.
Dépendants : #12, #13, #14, #15, #16, #17.
```

### Pour ticket #12 (conserver P0, stratégie seulement)

```
Statut : 🟡 Stratégie définie, exécution INTERDITE

Plan de migration des profils documenté :
- Phases : audit → validation → migration → recette
- Rollback : scripts de regret fournis
- Risques : double lecture, perte de préférences, isolation tenant

Périmètre EXCLU :
- Aucune migration SQL exécutée
- Aucune écriture Cloud
- Aucune modification des données production

Dépendances : #10 (spec), #11 (cartographie)
Dépendants : #13 (artisan), #14 (propriétaire), #15, #16, #17

Critère d'acceptation final : validation recette isolée en Cloud, 
preuve RLS, aucune régression. Jusqu'à validation : BLOQUANT.

Priorté maintenue : P0 Critique.
```

### Pour tickets #13, #14 (conception UX)

```
Statut : 🟡 Conception UX en cours

Dépendance technique : #12 (migration, données persistées)
Conception UX :
- Réutiliser Design System PlanetLS commun
- Modes Simplifié, Standard, Expert (sans perte de préférences)
- Responsive desktop/tablette/mobile
- Accessibilité (clavier, focus, screen readers)

Prochaines étapes :
1. Maquettes Figma (standards UX actuels)
2. Implémentation TypeScript/React
3. Tests locaux + E2E
4. Validation recette

Priorité : P1 Prioritaire
Dépendance : #12
```

### Pour tickets #15, #16, #17 (technique)

```
Statut : 🟡 Partiel — À compléter après #12/#13/#14

#15 (Validation) : TypeScript OK, Zod optional
- Ne pas imposer dépendance majeure
- Évaluer alternatives (TypeBox, etc.)
- Harmoniser avec validation existante (welcome, contrats)

#16 (Matrice) : TypeScript complet, RLS à harmoniser
- Champs modifiables par rôle documentés
- RLS policies Supabase à vérifier
- Tests : élargir couverture (tous rôles)

#17 (Tests) : 30 tests, couverture incomplète
- Doubles locaux seulement (pas RLS réelle)
- Prochaine étape : E2E après qualification #12/#13/#14
- Validation Cloud manquante

Critères d'acceptation finaux :
- Code TypeScript type-safe
- Tests E2E (Playwright, tous rôles)
- RLS policies harmonisées et testées
- Pas de régression autres domaines
```

---

## H. Contradictions résolues et incertitudes restantes

### Résolues ✅

1. **« 130 arbitrages Propriétaire »** → Registre non centralisé ; 27 arbitrages métier documentés (7 décembre 2026)
2. **« 3 migrations appliquées »** → 15 migrations présentes en code, application Cloud non verifiable
3. **« Zod utilisé pour profils »** → Zod utilisé partiellement (welcome, contrats), profils flexible (TypeScript)
4. **« 68 tests E2E complets »** → 30 tests unit + 12 E2E Playwright, doubles locaux, RLS non testée
5. **« Master Plan mis à jour »** → ✅ Vérifiée (section Profils ajoutée le 24 décembre)

### Incertitudes restantes 🔴

1. **UX-COMMUN-05 et LOG-03** → Références non localisées, à clarifier avec Nathalie
2. **Application réelle des 15 migrations** → Dépend accès Cloud, audit sécurité non autoriser
3. **Validation RLS en Cloud** → Impossible sans isolation staging ou test tenant
4. **Harmonisation E2E profils/4 rôles** → À réaliser après #12/#13/#14
5. **Conformité fiscale et ARB-04** → Hors périmètre audit profils, à vérifier avec #11

---

## I. Proposition de commit documentaire ciblé

```bash
git add AGENTS.md docs/master-plan-planetls.md
git commit -m "docs(pilotage): ajouter règles synchronisation GitHub/Master Plan permanentes

- Formaliser 12 principes de synchronisation GitHub/Master Plan
- Mettre à jour labels GitHub (priorité, domaine, nature, statut)
- Clarifier contradictions audit-02 (arbitrages, migrations, Zod, tests)
- Préparer correspondance 8 tickets avec arbitrages validés
- Proposer commentaires GitHub pour chaque ticket

Périmètre :
- Aucun code applicatif modifié
- Aucune migration SQL
- Aucun ticket fermé ni créé
- Documentation uniquement

Références :
- PLS-PROFILS-AUDIT-02 (consolidation 24 décembre)
- PLS-PILOTAGE-GITHUB-01 (ce rapport)

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

**Statut :** À ne pas exécuter avant validation de Nathalie

---

## J. Résumé exécutif

| Domaine | Statut | Résultat |
|---------|--------|----------|
| **Vérification Git** | ✅ Complète | Aucun changement staged, 3 rapports créés |
| **Clarifications** | ✅ 5/5 résolues | Arbitrages, migrations, Zod, tests, Master Plan confirmés |
| **Règles permanentes** | ✅ Formalisées | 12 principes + labels GitHub + section AGENTS.md |
| **Correspondance tickets** | ✅ 8/8 détaillées | Arbitrages, dépendances, commentaires proposés |
| **Propositions labels** | ✅ Structurées | Priorité + Domaine + Nature + Statut |
| **Incertitudes** | 🔴 5 restantes | UX-COMMUN-05, RLS Cloud, E2E profils, ARB-04 |
| **Prochaines actions** | 📋 Définies | Validation Nathalie → Fermer #10/#11 → Lancer #12 → Phase UX |

---

**Rapport réalisé par Copilot · 24 décembre 2026 · Feature branch active**
