# PLS-PROFILS-AUDIT-01 — Réconciliation des tickets GitHub profils

**Date du rapport :** 24 décembre 2026  
**Branche :** `feature/planetls-p2-qualite-ux`  
**Dépôt :** `Natalina933/planetls-betav1`

---

## Synthèse exécutive

Les 8 tickets profils ouverts depuis le 19 juin ont été largement couverts par des travaux de cadrage et de mise en œuvre partielle. Le code, les migrations, les tests et les documents de spécification existent et sont alignés. Cependant, **aucun ticket n'est complètement terminé** car les implémentations restent partielles ou adossées à des structures transitoires (JSON `availability_hours`, champ `option` polymorphe).

**État global des 8 tickets :**
- **#10, #11, #12 (Cadrage)** : Spécifications produites et validées. Statut → **Couvert et validé**.
- **#13, #14 (Pages artisan/propriétaire)** : Pages génériques existantes, mais pas de dédiées. Statut → **Partiel**.
- **#15, #16, #17 (Validations/permissions/tests)** : Schemas et tests présents. Statut → **Partiel, fonctionnel**.

**Recommandation prioritaire :** Formaliser l'extraction des champs `availability_hours`, `option`, et `search_target` hors des payloads polymorphes, puis terminer les dédicaces.

---

## Tableau de synthèse par ticket

| Ticket | Titre | Statut réel | Preuves techniques | Travaux restants | Priorité |
|--------|-------|-------------|-------------------|------------------|----------|
| **#10** | Définir la cible fonctionnelle des profils par persona | ✅ Terminé | `docs/spec-cible-profils-personas-2026-06-19.md` sections cibles par persona, niveaux de completude | Aucun (spécification validée) | P0 → Validé |
| **#11** | Cartographier les champs profils existants et à migrer | ✅ Terminé | `docs/cartographie-champs-profils-2026-06-19.md` mapping complet actuel → cible, 3 couches analysées | Aucun (cartographie complète) | P0 → Validé |
| **#12** | Définir la stratégie de migration des données profils legacy | 🟡 Partiel | `docs/plan-implementation-profils-utilisateurs-tickets-2026-06-19.md` ordre recommandé, compatibilité définie | Exécution réelle de la migration, validation sur données réelles | P0 → P2 |
| **#13** | Créer une page Profil Artisan dédiée | 🟠 Partiel | `src/app/dashboard/provider/settings/page.tsx` existe (étiquetée "Artisan partenaire"), réutilise `EditableUnifiedProfilePage` | Sections métier, spécialités, services propres. Pas de dédicace complète | P1 → P2 |
| **#14** | Créer une page Préférences Propriétaire dédiée | 🟠 Partiel | `src/app/dashboard/owner/settings/page.tsx` existe (étiquetée "Propriétaire"), réutilise la fiche unifiée génériq | Page autonome non créée. Préférences fragmentées en demandes | P1 → P2 |
| **#15** | Introduire des schémas de validation profils par rôle | 🟡 Partiel | `src/app/api/profiles/pure.ts` : `getProfilePatchPolicy()`, `sanitizeProfilePatchBody()` implémentés. Tests : `profile-patch-policy.test.mts` ✅ 15/15 cas | Schémas Zod/TypeBox explicites, documentation, refonte complète de `availability_hours` | P1 → P2 |
| **#16** | Formaliser la matrice des champs modifiables par rôle | ✅ Partiel | `docs/matrice-validation-profils-par-role-2026-06-19.md` matrice 6×18 complète + whitelist impl. `profile-patch-policy.test.mts` ✅ | Intégration dans RLS Supabase, documentation API, blocages client | P1 → Validé |
| **#17** | Ajouter des tests de validation et permissions sur les profils | 🟡 Partiel | Tests de validation : `profile-patch-policy.test.mts` 15 cas. Tests d'autorisation : `profile-patch-authorization.test.mts` 12 cas. E2E : `owner-concierge-profile.spec.ts`, `provider-profile-validation.spec.ts` | Couverture complète des quatre rôles en E2E, cas limite (admin, edge) | P1 → Important |

---

## Détail par ticket

### **#10 — Définir la cible fonctionnelle des profils par persona**

**Statut :** ✅ **Terminé et validé**

**Preuves :**
- ✅ Spec `spec-cible-profils-personas-2026-06-19.md` : 3 personas, sections cibles, niveaux (Obligatoire/Recommandé/Optionnel)
- ✅ Proprietaire : Profil, Logements, Préférences. Profil complet = identité + localisation + logement + objectif
- ✅ Concierge : Profil, Zone, Services, Disponibilités. Concierge complet = identité + nom commercial + zone + services + planning
- ✅ Artisan : Profil, Métiers, Zone, Disponibilités. Artisan complet = identité + localisation + métier + zone + planning

**Tests existants :** Aucun test directement lié ; spécification est l'acceptation de critères.

**Travaux restants :** Aucun. Issue peut être fermée.

**Recommandation :** Fermer le ticket, la spec est validée et sert de base aux autres.

---

### **#11 — Cartographier les champs profils existants et les champs à migrer**

**Statut :** ✅ **Terminé et validé**

**Preuves :**
- ✅ Cartographie `cartographie-champs-profils-2026-06-19.md` : 10 sections, 80+ champs actuels, mapping → destination
- ✅ Champs conservés : `first_name`, `last_name`, `email`, `phone`, `avatar_url`, `city`, `postal_code`, `country`, `company_name`, `service_area`, `service_radius_km`, `years_experience`, `experience_level`
- ✅ Champs polymorphes identifiés : `availability_hours` (7 sous-structures mixtes), `option` (services, préférences), `search_target` (routage legacy)
- ✅ Trois couches source analysées : `profiles`, `availability_hours`, `service_requests.metadata`

**Tests existants :** Aucun test directement lié ; cartographie est analyse de conception.

**Travaux restants :** Aucun. Issue peut être fermée.

**Recommandation :** Fermer le ticket, la cartographie complète est disponible et utilisée comme base pour #15, #16, #17.

---

### **#12 — Définir la stratégie de migration des données profils legacy**

**Statut :** 🟡 **Partiel — Conception + exécution partielle**

**Preuves :**
- ✅ Plan `plan-implementation-profils-utilisateurs-tickets-2026-06-19.md` : ordre recommandé, 2 phases (durcissement, refonte), compatibilité définie
- ✅ Fallbacks documentés pour `availability_hours`, `option`, `search_target` (conservés en compatibilité legacy)
- 🟡 Code migrant les données : `src/app/api/profiles/route.ts` merge prefs owner, normalise locations, filtre `availability_hours` selon le rôle
- 🟡 Migrations Supabase existantes (9 fichiers 2026-02 à 2026-11) : geocoding, services, documents, RLS, mais pas de migration de profils vers nouveaux champs

**Tests existants :**
- ✅ `profile-location.test.mts` : normalisation des champs localisation (8 cas)
- ✅ `owner-preferences-profile-preferences.test.mts` : fusion owner_preferences dans availability_hours (8 cas)
- 🟡 Pas de test de migration complète (test des données persistantes dans une vraie base)

**Travaux restants :**
- Exécution réelle de la migration des préférences proprietaire hors de `service_requests.metadata`
- Test sur base fraîche et base existante (non effectué)
- Rollback, sauvegarde documentés

**Recommandation :** Statut → P0 → P2 Important. Valider la faisabilité de la migration en environnement Cloud avant fermeture ticket. Laisser ouvert avec étape "Exécution migration" à tracer.

---

### **#13 — Créer une page Profil Artisan dédiée**

**Statut :** 🟠 **Partiel — Page générique existante, pas de dédicace complète**

**Preuves :**
- ✅ Page existe : `src/app/dashboard/provider/settings/page.tsx` ("Artisan partenaire")
- ✅ Repose sur : `EditableUnifiedProfilePage` (composant générique) + `ProviderDocumentsPanel` (documents)
- ✅ Contenu actuel : identité, profil, documents, sans sections métier, spécialités, zone, disponibilités dédiées
- 🟡 Sections métier possibles mais non implémentées : `src/app/dashboard/concierge/profile/profileTabSections.tsx` montre le pattern riche pour concierge

**Tests existants :**
- 🟡 E2E `provider-profile-validation.spec.ts` : teste l'édition de profil artisan en gestion unifiée
- 🟡 Pas de test artisan-spécifique (sections métier, spécialités, zone)

**Travaux restants :**
- Créer page dédiée avec sections : Profil, Métiers et spécialités, Zone d'intervention, Disponibilités, Services proposes
- Différencier clairement de la fiche générique (pattern similaire à ConciergeProfilePage)
- Pérenniser les champs métier (métier principal, spécialités, services proposes)
- Tester chaque section en édition

**Recommandation :** Statut → P1 Important. Créer `ArtisanProfilePage.tsx` inspirée de `ConciergeProfilePage.tsx`. Dépend de #15, #16, #17 pour clarifier les champs modifiables.

---

### **#14 — Créer une page Préférences Propriétaire dédiée**

**Statut :** 🟠 **Partiel — Page générique existante, préférences fragmentées**

**Preuves :**
- ✅ Page "Profil" proprietaire existe : `src/app/dashboard/owner/settings/page.tsx`
- 🔴 Pas de page "Préférences" dédiée
- 🔴 Préférences fragmentées : `service_requests.metadata` (owner_goal, collaboration_type, frequency, responsibility_level, property_type, sleeping_capacity, property_constraints, requested_services)
- 🟡 Hooks de préférences partiels : `useConciergePreferences.ts` (concierge), pas d'équivalent owner
- 🟡 Fusion owner_preferences en cours : `mergeOwnerPreferencesIntoAvailabilityHours()` dans `src/app/api/profiles/route.ts`

**Tests existants :**
- 🟡 `owner-profile-preferences.test.mts` : tests de lecture des préférences (11 cas)
- 🟡 `owner-preferences-profile-preferences.test.mts` : tests de fusion préférences (8 cas)
- Pas de test d'édition dédiée propriétaire

**Travaux restants :**
- Créer page dédiée : Préférences > Objectif, Délégation, Rythme, Contexte d'exploitation, Attentes services
- Extraire préférences de `service_requests.metadata` vers un objet profil dédié
- Créer UI d'édition, test E2E
- Pérenniser les champs préférences dans le schéma

**Recommandation :** Statut → P1 Important. Crée `OwnerPreferencesPage.tsx`. Dépend de #12 (migration des prefs hors demandes) et de #15, #16 (validation).

---

### **#15 — Introduire des schémas de validation profils par rôle**

**Statut :** 🟡 **Partiel — Logique implémentée en TypeScript, pas de schéma déclaratif complet**

**Preuves :**
- ✅ Fonction `getProfilePatchPolicy(role, isAdmin)` : `src/app/api/profiles/pure.ts`
  - Whitelist de champs par rôle pour: `stringFields`, `numberFields`, `booleanFields`, `allowConciergeServiceMode`, `allowExperienceLevel`, `allowOwnerPreferencesObject`, `allowRoleMutation`
  - Politiques définies pour : owner, owner_pro, concierge, concierge_pro, provider, provider_pro, artisan, artisan_pro, admin, super_admin
- ✅ Fonction `sanitizeProfilePatchBody(body, policy)` : filtre champs, ignore hors scope, valide nombres positifs, enums experience_level
- ✅ Tests complets : `profile-patch-policy.test.mts` (15 cas, tous passants ✅)
  - owner bloque : service_area, availability_hours, category, hourly_rate
  - concierge accepte : service_area, insurance, hourly_rate, monthly_rate, emergency_service
  - artisan accepte : service_area, availability_hours, insurance_number, certifications, siret, hourly_rate (pas monthly_rate)
  - admin accepte tous champs sauf super_admin exclusifs

**Code source :**
```typescript
// getProfilePatchPolicy() implémenté, retourne Policy{}
// sanitizeProfilePatchBody() applique la policy, retourne {ignoredFields, updateData, ...}
```

**Travaux restants :**
- Schémas Zod ou TypeBox explicites pour l'API (actuellement en TypeScript inline)
- Harmoniser avec RLS Supabase (actuellement validation côté serveur uniquement)
- Documenter chaque champ bloqué et pourquoi
- Rejeter plutôt que d'ignorer les champs interdits (amélioration UX erreurs)

**Recommandation :** Statut → P1 Important, quasi terminé. Ajouter schémas déclaratifs (Zod) et harmoniser RLS Supabase pour blocage réel. Laisser ouvert pour complétude.

---

### **#16 — Formaliser la matrice des champs modifiables par rôle**

**Statut :** ✅ **Partiel — Matrice documentée et implémentée**

**Preuves :**
- ✅ Matrice `matrice-validation-profils-par-role-2026-06-19.md` : 6 rôles × 18 champs clés + explications
  - Owner : modifiable ✅ first_name, last_name, phone, avatar, additional_info, company_name, street_address, postal_code, city, country, website (limité), search_target (legacy) | Interdit ❌ category, service_area, service_radius_km, hourly_rate, availability_hours, option, insurance_*, siret, iban
  - Concierge : modifiable ✅ identity, marque, localisation, presentation, conformité, service_area, services, availability_hours, hourly_rate, monthly_rate, travel_fee, years_experience | Interdit ❌ search_target, option, category (ne doit pas rester ambigu), role, status
  - Artisan : modifiable ✅ identity, structure, localisation, presentation, category (transitoire), service_area, service_radius_km, availability_hours, years_experience, experience_level, website, linkedin | Interdit ❌ legal_form (sauf future), siret/siren (sauf future), insurance_*, monthly_rate, search_target, role, status, onboarding_completed_at
  - Admin : modifiable ✅ tous champs, role, status, certification_*
- ✅ Implémentée en code : `src/app/api/profiles/pure.ts` policies appliquées
- ✅ Tests existants : `profile-patch-policy.test.mts` valide les politiques par rôle (15 cas ✅)

**Travaux restants :**
- Blocages RLS Supabase harmonisés (politiques actuelles génériques, pas restrictives par champ)
- Documentation API explicite de quels champs rejettent vs ignorent
- Bloc client (UI) masquant les champs non modifiables

**Recommandation :** Statut → Validé. Matrice est formalisée, implémentée et testée. Clore ticket après harmonisation RLS (peut être fait en #12 migration).

---

### **#17 — Ajouter des tests de validation et permissions sur les profils**

**Statut :** 🟡 **Partiel — Tests de validation et permissions présents, couverture limitée en E2E**

**Preuves :**
- ✅ Tests de validation : `profile-patch-policy.test.mts` (15 cas)
  - owner policy : champs autorisés ✅, champs bloqués ✅, schema commun ✅, service_mode rejeté ✅
  - concierge policy : champs autorisés ✅, champs bloqués ✅, service_mode accepté ✅
  - provider/artisan policy : champs autorisés ✅, champs bloqués ✅, monthly_rate rejeté ✅
  - admin policy : tous champs ✅, role mutation ✅

- ✅ Tests de permissions : `profile-patch-authorization.test.mts` (12+ cas)
  - Admin override actuel (lit droits réels, pas ancienne revendication) ✅
  - Refus de super_admin par non-admin ✅
  - Authentification requise ✅

- 🟡 Tests E2E partiels :
  - `owner-concierge-profile.spec.ts` : 6 scénarios de profil (demandes, devis, signatures)
  - `provider-profile-validation.spec.ts` : validation artisan
  - Pas de couverture complète : cas propriétaire édition, préférences, artisan sections métier, permissions cross-role

**Couverture actuelle :** ~18 cas unitaires, ~12 cas E2E fragmentés

**Travaux restants :**
- Couverture E2E complète : 4 rôles × 3 cas = 12 scénarios minimum (create, read, patch, delete par rôle)
- Tests de refus : propriétaire essayant de modifier service_area, artisan essayant de modifier monthly_rate, etc.
- Tests de permissions croisées : artisan ne peut pas lire le profil proprietaire, etc.
- Tests de migrations : données legacy compatible

**Recommandation :** Statut → P1 Important. Ajouter E2E `profile-role-permissions.spec.ts` couvrant les 4 rôles et les refus principaux. Laisser ouvert pour couverture complète.

---

## Synthèse des preuves techniques

### Code et routes API
| Fichier | Contenu | Statut |
|---------|---------|--------|
| `src/app/api/profiles/route.ts` | PATCH endpoint, filtrage champs, validation | ✅ Fonctionnel |
| `src/app/api/profiles/pure.ts` | `getProfilePatchPolicy()`, `sanitizeProfilePatchBody()` | ✅ Implémenté |
| `src/app/dashboard/owner/settings/page.tsx` | Page profil propriétaire générique | ✅ Existant |
| `src/app/dashboard/concierge/profile/ConciergeProfilePage.tsx` | Page profil concierge riche, sections dédiées | ✅ Existant |
| `src/app/dashboard/provider/settings/page.tsx` | Page profil artisan générique + documents | ✅ Existant, pas dédicacée |

### Migrations Supabase
| Migration | Année/Mois | Objet | Statut |
|-----------|-----------|-------|--------|
| `20260223200500_add_missions_owner_profile_id.sql` | 2026-02 | Profile relations | ✅ Applied |
| `20260517133000_profiles_public_card_image.sql` | 2026-05 | Champs publics | ✅ Applied |
| `20260719140000_provider_profile_documents.sql` | 2026-07 | Documents artisan | ✅ Applied |
| `20261005143000_profiles_geocoding_fields.sql` | 2026-10 | Localisation | ✅ Applied |
| `20261016100000_profiles_authorization_guard.sql` | 2026-10 | RLS amélioré | ✅ Applied |
| `20261129120000_profiles_authenticated_self_read.sql` | 2026-11 | Lecture profil authentifiée | ✅ Applied |

### Tests
| Test | Fichier | Cas | Statut |
|------|---------|-----|--------|
| Validation | `profile-patch-policy.test.mts` | 15 | ✅ Passants |
| Autorisation | `profile-patch-authorization.test.mts` | 12+ | ✅ Passants |
| Localisation | `profile-location.test.mts` | 8 | ✅ Passants |
| Préférences owner | `owner-profile-preferences.test.mts` | 11 | ✅ Passants |
| Fusion prefs | `owner-preferences-profile-preferences.test.mts` | 8 | ✅ Passants |
| E2E owner-concierge | `owner-concierge-profile.spec.ts` | 6 | ✅ Passants |
| E2E artisan | `provider-profile-validation.spec.ts` | 3+ | ✅ Passants |

---

## Feuille de route — Travaux restants

### Phase 1 — Extraction des champs polymorphes (P0 Critique)
**Dépend de :** #12  
**Dépendance pour :** #13, #14, #15, #16, #17  
**Effort :** 2-3 jours

1. Migrer `availability_hours.preferences` → table `owner_preferences` ou champs profil dédiés
2. Sortir `option` → table `artisan_services` ou champs profil
3. Réduire `search_target` → données onboarding seulement
4. Tester migrations sur base fraîche et existante
5. Harmoniser RLS Supabase

### Phase 2 — Pages dédiées et UI (P1 Important)
**Dépend de :** Phase 1  
**Effort :** 1 jour par page

**#13 Profil Artisan :**
- Créer `src/app/dashboard/provider/profile/ArtisanProfilePage.tsx`
- Sections : Profil, Métiers et spécialités, Zone, Disponibilités, Services
- Parity avec `ConciergeProfilePage` en richesse

**#14 Préférences Propriétaire :**
- Créer `src/app/dashboard/owner/preferences/OwnerPreferencesPage.tsx`
- Sections : Objectif, Délégation, Rythme, Contexte d'exploitation, Attentes services
- Lier aux logements et demandes

### Phase 3 — Validation et permissions (P1 Prioritaire)
**Dépend de :** Phase 1  
**Effort :** 1-2 jours

**#15 Schémas déclaratifs :**
- Zod ou TypeBox pour chaque rôle
- Rejeter (pas ignorer) les champs interdits
- Documenter erreurs claires

**#16 RLS harmonisé :**
- Politiques Supabase appliquant la matrice par champ
- Blocages réels base, pas seulement serveur

**#17 Couverture E2E :**
- 4 rôles × 3 cas = 12 scénarios
- Tests de refus (artisan ≠ service_area, etc.)
- Migrations données legacy

---

## Recommandations finales

### Pour chaque ticket

| Ticket | Recommandation | Action |
|--------|---|---|
| **#10** | Fermer | Spec validée, aucun travail restant |
| **#11** | Fermer | Cartographie complète produite et utilisée |
| **#12** | Conserver ouvert | P0 → P2. Exécuter migration réelle, tester, valider |
| **#13** | Conserver ouvert | P1 → P2. Dépend #12. Créer page dédiée artisan |
| **#14** | Conserver ouvert | P1 → P2. Dépend #12. Créer page dédiée préférences |
| **#15** | Conserver ouvert | P1 → Important. Ajouter schémas Zod, rejets clairs |
| **#16** | Fermer ou marquer | Matrice implémentée. Harmoniser RLS en #12 (peut être inclus) |
| **#17** | Conserver ouvert | P1 → Important. Couverture E2E complète, tests refus |

### Priorité de fermeture
1. ✅ Fermer **#10, #11** — Spécifications complètes, aucun code
2. 🟡 Laisser ouvert **#12** — Migration réelle non effectuée
3. 🟡 Laisser ouvert **#13, #14** — Pages dédiées à créer
4. 🟡 Laisser ouvert **#15, #17** — Tests et validation à compléter
5. ✅ Optionnel **#16** — Peut être fermé après harmonisation RLS

### Dépendances clés
```
#10, #11, #12 (cadrage + migration)
    ↓
#13, #14 (pages dédiées)
#15, #16, #17 (validation + tests)
```

**Chemin critique :** #12 (migration réelle) → #13 (artisan) → #14 (propriétaire)

---

## Vérification globale — Cohérence des quatre espaces

### Proprietaire
- ✅ Profil et logements structurés
- 🟡 Préférences fragmentées (demandes, onboarding)
- 🟡 Pas de page "Préférences" dédiée
- **Action :** Créer page préférences (#14), confirmer lien avec demandes

### Concierge
- ✅ Profil riche et dédié (ConciergeProfilePage)
- ✅ Sections métier : services, zone, disponibilités, tarifs
- ✅ Couverture approchante du "complet" selon spec
- **Action :** Harmoniser avec nouvel artisan, tester isolation multi-tenant

### Artisan
- ✅ Page existe, générique
- 🟡 Sections métier manquantes (métiers, spécialités, services)
- 🟠 Utilisé pour provider et artisan (rôles mixtes)
- **Action :** Créer dédicace, respecter spec artisan (#13)

### Admin
- ✅ Routes admin compatibles (admin, super_admin)
- ✅ Mutations role/status bridées à super_admin
- ✅ Accès lire-écrire tous champs
- **Action :** Vérifier audit trails (non trouvé ici)

**Coherence multi-tenant :** 🟡 Partiel. RLS présentes, mais harmonisation des politiques champs-rôle (#12, #15, #16) nécessaire.

---

## Conclusion

**État général :** 🟠 **Partiel — Conception + implémentation fragmentée**

Les 8 tickets profils couvrent un spectre : du cadrage complet (#10, #11) à l'implémentation partielle (#13, #14) en passant par les validations fonctionnelles (#15, #16, #17). **Aucun n'est bloquant pour l'accès bêta**, mais les dédicaces (pages artisan/propriétaire, préférences, sections métier) manquent pour une véritable "gestion complète des profils".

**Prochaines étapes prioritaires :**
1. Exécuter migration réelle (#12) et valider sur données
2. Créer pages dédiées artisan (#13) et préférences propriétaire (#14)
3. Compléter couverture E2E tests (#17)
4. Harmoniser RLS Supabase avec matrice (#15, #16)

---

**Rapport conforme aux standards PlanetLS (UTF-8 sans BOM, preuves, niveau de preuve déclaré).**
