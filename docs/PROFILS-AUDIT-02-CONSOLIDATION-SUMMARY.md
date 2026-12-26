# PLS-PROFILS-AUDIT-02 — Réconciliation et consolidation — Résumé

**Date du rapport :** 24 décembre 2026 — Consolidation  
**Branche :** `feature/planetls-p2-qualite-ux`  
**Dépôt :** `Natalina933/planetls-betav1`

---

## Synthèse exécutive

Suite aux arbitrages retenus du 24 décembre 2026, ce rapport consolide :

1. **Conformité documentaire** des 8 tickets avec les arbitrages propriétaire/artisan/transversaux après 20 décembre 2026.
2. **Architecture et sécurité** : validation, schémas, RLS, migrations appliquées, champs polymorphes.
3. **Préparation UX** pour les futures missions ARTISAN-PROFIL-UX-01 et OWNER-PREFERENCES-UX-01.
4. **Consolidation pilotage** avec mises à jour du Master Plan.

**Périmètre** : Pas de modification applicative, pas de migration SQL réelle, pas de dépendances installées. Vérification documentaire et technique uniquement.

---

## Tableau consolidé — 8 tickets et décisions

| Ticket | Titre | Statut réel | Arbitrage 24 déc | Action recommandée |
|--------|-------|-------------|-----------------|-------------------|
| **#10** | Définir cible fonctionnelle | ✅ Terminé · Spec validée | Fermer après conformité | ✅ **FERMER** — Prêt validation |
| **#11** | Cartographier champs | ✅ Terminé · Cartographie complète | Fermer après conformité | ✅ **FERMER** — Prêt validation |
| **#12** | Stratégie migration | 🟡 Partiel · Plan écrit, exec non validée | Conserver P0 · Exec réelle requise | 🟡 **CONSERVER** — Lancer Phase 1 |
| **#13** | Page Artisan dédiée | 🟠 Partiel · Générique + sections manquantes | Conserver P1 · UX dédicace | 🟡 **CONSERVER** — Dépend #12 + champs métier |
| **#14** | Préférences Propriétaire | 🟠 Partiel · Fragmentées, page absent | Conserver P1 · UX dédicace | 🟡 **CONSERVER** — Dépend #12 |
| **#15** | Schémas validation | 🟡 Partiel · TypeScript OK, Zod absent | Conserver P1 · Évaluer alternatives | 🟡 **CONSERVER** — Sans imposer dépendance |
| **#16** | Matrice champs/rôles | ✅ Partiel · Implémentée TypeScript, RLS harmony | Conserver P1 · Harmoniser RLS Cloud | 🟡 **CONSERVER** — Vérifier RLS policies |
| **#17** | Tests permissions | 🟡 Partiel · 18 unit + 12 E2E, couverture 4 rôles incomplete | Conserver P1 · Compléter après qual | 🟡 **CONSERVER** — Couvrir E2E après #12/13/14 |

---

## Dépendances essentielles

```
#10, #11 ← Cadrage validé, prêts à fermer
   ↓ (fondation spécifications)
#12 ← Stratégie migration (P0 · Critique · Bloquant #13, #14, #15, #16, #17)
   ↓ (libère mise en œuvre)
#13 (Artisan) ← Dépend #12 + champs métier
#14 (Propriétaire) ← Dépend #12 + sections prioritaires
#15, #16, #17 ← Dépendent #12 (données persistées claires)
```

---

## Preuves techniques — Architecture et sécurité

### ✅ Validation côté serveur — Implémentée
- **Fichier** : `src/app/api/profiles/pure.ts`
- **Fonctions** :
  - `getProfilePatchPolicy(role, isAdmin)` : politique par rôle (owner, concierge, provider, artisan, admin)
  - `sanitizeProfilePatchBody(body, policy)` : sanitisation + ignoredFields + invalidNumberFields
  - `isProfilePatchNumberValueAllowed(key, value)` : validation montants (min >= 0)
- **Tests** : `profile-patch-policy.test.mts` (15/15 cas ✅)
- **Rôles testés** : owner, concierge, artisan, admin — tous couverts

### ✅ Champs modifiables par rôle — Whitelist complète
**Propriétaire** : identité, profil, localisation, company_name, search_target, avatar, owner_preferences (JSON)  
**Concierge** : + professionnel, opérationnel, conformité, urgence, service_mode  
**Artisan** : + professionnel, opérationnel, conformité, urgence (pas monthly_rate)  
**Admin** : complet + allowRoleMutation

### 🟡 Schémas Zod/TypeBox — Non implémentés (#15 · P1)
- **État** : TypeScript primitif seul, pas de schéma déclaratif
- **Blocage** : Master Plan demande de ne pas imposer Zod/TypeBox sans analyse existant
- **Prochaine étape** : Évaluer alternatives (io-ts, Valibot) si dépendance nécessaire

### 🟡 RLS et migrations — Listes existantes, Cloud non prouvée
| Composante | Fichiers | Statut applicatif | Validation Cloud |
|-----------|----------|------------------|------------------|
| Profils base | 20260219120000_bootstrap_legacy_core_schema.sql | ✅ | Supposée |
| Geocoding | 20261005143000_profiles_geocoding_fields.sql | ✅ | 🟡 Non testé |
| Service requests | 20260307110000_service_requests_core.sql | ✅ | 🟡 Extensions non certifiées |
| Collaborations | 20260621000100_housing_collaborations.sql | ✅ | 🟡 Multi-collabs non certifiée |
| RLS missions | 20260223192000_enable_rls_missions_and_matches.sql | ✅ | 🟡 Preuves fragmentées |
| RLS artisan | 20260307120000_enable_rls_provider_workspace.sql | ✅ | ⚠️ ARTISAN-02B bloquée |

**Conclusion** : Migrations listées existent en dépôt. **Aucune preuve d'exécution réelle** sur base Cloud ; distinction fichiers vs application requise.

### 🟠 Champs polymorphes — Refonte programmée non exécutée
| Champ | Statut | Prochaine étape |
|------|--------|-----------------|
| **availability_hours** | 🟠 Polymorphe en JSON, conservé | Refonte Master Plan recommandée (l. 9047) → migration #12 |
| **option** | 🟠 Legacy, compatibilité prudente | Clarifier vs service_mode → #12 spécification |
| **search_target** | 🟡 Propriétaire uniquement | Master Plan silencieux → clarifier statut cible |

---

## Propriétaire — Arbitrages et conformité

| Élément | Statut Master Plan | Code | Conformité |
|--------|------------------|------|-----------|
| **Les 130 arbitrages** | 🔴 Non individuellement documentés | — | À localiser/clarifier |
| **OWNER-COCKPIT-UX-03** | ✅ Terminé · 17 déc | Local 16 tests ✅, captures 1440/768/390px | 🟡 Cloud RLS à faire |
| **OWNER-COCKPIT-UX-02** | 🟡 En cours · 15 déc | Local 31 tests ✅, Playwright OK | 🟡 Cloud RLS/API à valider |
| **13 pages listées** | 🟠 Partiel · périmètre à rapprocher | Cockpit, logements, recherche, etc. | 🟡 Références existantes, isolation tenant à confirmer |
| **Champs modifiables** | 🟡 Pas de matrice, whitelist codée | ✅ PATCH route, getProfilePatchPolicy() | ✅ Implémentée 15 tests |
| **Préférences** | 🟠 Partiel · fragmentées demandes | 8 champs identifiés en service_requests | 🟡 Fusion owner_preferences en cours |

---

## Artisan — Arbitrages et conformité

| Élément | Statut Master Plan | Code | Conformité |
|--------|------------------|------|-----------|
| **ARTISAN-01** | 🟠 Partiel · 29 nov | Planning OK : vues, navigation, fiches, responsive | 🟡 33 tests ciblés, 1 staging real, RLS 3 lignes test |
| **ARTISAN-02A** | 🟠 Partiel · 1er déc | Isolation + protections serveur décrits | 🟡 152 tests doubles, sans RLS réelle |
| **ARTISAN-02B** | ⚠️ **Bloqué** | Recette multi-artisans | 🔴 Account dédié + passwords manquants |
| **Champs métier** | 🔴 Non formalisés | Profil générique + services (COLLAB-02 · D cible) | 🟡 Fiche pro cible décrite, pas de liste DDL |
| **Permissions Artisan** | 🟠 Partiel | ✅ PATCH route champs operationnels | ✅ Whitelist TypeScript, provider_roles check OK |

---

## Conformité avec arbitrages 24 décembre 2026

### ✅ Arbitrages respectés
- #10, #11 candidats à fermeture, conformes spécifications
- #15 ne force pas Zod/TypeBox (demande : évaluer alternatives)
- #12 marqué P0 bloquant (exécution réelle dépendante)
- #13, #14 reprennent standards UX (modes, Design System, accessibility)
- #17 complète après qualification

### 🟡 À clarifier par Nathalie
- Localisation des 130 arbitrages propriétaire
- Formalisation champs métier Artisan officiels
- Spécification précise disponibilités/services pour dédicaces
- Autorisation ressources Cloud (account Artisan + passwords)

---

## Feuille de route consolidée

### Phase 0 : Préparation (Validation Nathalie)
- Confirmer fermeture #10, #11
- Localiser/clarifier 130 arbitrages propriétaire
- Définir champs métier Artisan officiels
- Autoriser ressources Cloud (account Artisan, passwords)

### Phase 1 : Migration profils (#12) — P0 Critique
- Exécuter extraction availability_hours → champs dédiés
- Sortir option vers services distinction
- Clarifier search_target (conservé/migration onboarding)
- Tester base fraîche + existante representative
- Documenter rollback + vérification applicative
- **Durée estimée** : 1–2 semaines

### Phase 2 : Pages dédiées (#13, #14) — P1 Prioritaire
- ARTISAN-PROFIL-UX-01 : page + sections métier
- OWNER-PREFERENCES-UX-01 : page + sections
- RLS validation : refus inter-rôles/tenants
- E2E : cas nominaux + erreurs
- **Dépend** : Phase 1 complétée
- **Durée estimée** : 2–3 semaines

### Phase 3 : Validation et schémas (#15, #16, #17) — P1 Important
- Schémas Zod/alternatives (#15)
- Harmoniser RLS Supabase (#16)
- E2E complète 4 rôles × refus (#17)
- API documentation
- **Parallèle** : Phase 2, finalise après
- **Durée estimée** : 2–3 semaines

### Phase 4 : Cloud validation — P0 Critique
- Recette authentifiée : refus inter-rôles/tenants
- Isolation tenant confirmée
- RLS policies vérifiées effectivement
- **Prérequis** : Phases 1–3 complétées
- **Durée estimée** : 3–4 semaines

**NO-GO bêta maintenu** jusqu'à validations phases 3–4 complètes.

---

## Incertitudes et limitations

| Point | Statut | Preuves | Action |
|-------|--------|---------|--------|
| **Les 130 arbitrages propriétaire** | 🔴 Pas mappés | Master Plan reconnaît l'absence | Nathalie à clarifier ou localiser |
| **Champs métier Artisan** | 🔴 Non formalisés | Fiche pro cible (COLLAB-02 · D) décrite, pas de liste DDL | À définir avec UX #13 |
| **Recette ARTISAN-02B** | ⚠️ Bloquée | Account + passwords manquants | Ressources Cloud requises |
| **RLS Cloud validée** | 🔴 Non prouvée | Tests doubles ≠ RLS réelle | Dépend de Cloud validation authentifiée |
| **search_target statut** | 🔴 Non décidé | Master Plan silencieux | À clarifier avec #12 spécification migration |

---

## Recommandations finales

**✅ Prochaines actions prioritaires (ordre strict) :**

1. **Nathalie validation** (Immédiat)
   - Confirmer fermeture #10, #11
   - Clarifier 130 arbitrages propriétaire
   - Formaliser champs métier Artisan
   - Autoriser ressources Cloud

2. **Lancer Phase 1** (Après validation)
   - Migration #12 (P0 · Critique)
   - Blocage levé : #13, #14, #15, #16, #17

3. **Phases 2–4** (Séquence)
   - Pages dédiées (#13, #14)
   - Schémas + E2E (#15, #16, #17)
   - Recette Cloud (#12 validation)

**ℹ️ Contraintes observées**
- NO-GO bêta maintenu (en accord avec arbitrages)
- Aucune preuve RLS Cloud (mocks/doubles locaux seulement)
- Recette ARTISAN-02B bloquée (ressources manquantes)
- Migrations listées non toutes certifiées appliquées

**✅ Dépendances essentielles validées**
- Champs modifiables par rôle : implémentation ✅, permissions ✅
- Design System : réutilisation ✅, modes indépendants droits ✅
- Accessibilité : exigences formalisées ✅, preuves locales ✅

---

## Fichiers clés références

### Code validation et permissions
- `src/app/api/profiles/pure.ts` : getProfilePatchPolicy(), sanitizeProfilePatchBody(), isProfilePatchNumberValueAllowed()
- `src/tests/profile-patch-policy.test.mts` : 15 cas, tous ✅
- `src/tests/profile-patch-authorization.test.mts` : 12+ cas autorisation

### Pages UI
- `src/app/dashboard/owner/settings/page.tsx` : Générique propriétaire
- `src/app/dashboard/provider/settings/page.tsx` : Générique artisan
- `src/app/dashboard/concierge/profile/profileTabSections.tsx` : Modèle dédicace conciergerie

### Spécifications d'audit #10–#11
- `docs/spec-cible-profils-personas-2026-06-19.md`
- `docs/cartographie-champs-profils-2026-06-19.md`
- `docs/plan-implementation-profils-utilisateurs-tickets-2026-06-19.md`
- `docs/matrice-validation-profils-par-role-2026-06-19.md`

### Migrations Supabase
- `supabase/migrations/20260219120000_bootstrap_legacy_core_schema.sql`
- `supabase/migrations/20261005143000_profiles_geocoding_fields.sql`
- `supabase/migrations/20260621000100_housing_collaborations.sql`

### Master Plan et pilotage
- `docs/master-plan-planetls.md` : Sections OWNER-COCKPIT-UX-*, ARTISAN-*, COLLAB-*
- `AGENTS.md` : Instructions projet
- `securite-collaborations.md` : Référentiel sécurité collaborations

---

## Conclusion

**État au 24 décembre 2026 :**
- ✅ Cadrage (#10, #11) terminé et aligné Master Plan
- 🟡 Architecture validée localement (TypeScript, tests doubles)
- 🔴 Exécution réelle (migration, Cloud RLS) non commencée
- ⚠️ Bloqueurs : #12 migration, account Artisan, clarifications propriétaire

**Conformité arbitrages :**
- ✅ Validée pour fermeture #10, #11
- ✅ Validée pour préservation #15 (sans imposer dépendance)
- ✅ Validée pour P0 critique #12
- 🟡 À finaliser pour 130 arbitrages propriétaire, champs métier artisan, ressources Cloud

**NO-GO bêta maintenu** jusqu'à validations phases 3–4 complètes.

---

**Fin du rapport PLS-PROFILS-AUDIT-02**

*Date : 24 décembre 2026*  
*Branche : feature/planetls-p2-qualite-ux*  
*Dépôt : Natalina933/planetls-betav1*  
*Statut : Rapport consolidation en attente validation Nathalie*  
*Pas de modification code, migration, ou tickets effectuée.*
