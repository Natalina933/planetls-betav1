# PLS-PROFILS-AUDIT-01 — Tableau de synthèse décisionnel

**Date :** 24 décembre 2026  
**Statut global :** 🟠 Partiel — Conception + implémentation fragmentée

---

## Tableau décisionnel — Fermer, conserver ou actualiser

| Ticket | Titre | État code | État doc | État tests | Recommandation | Action immediat |
|--------|-------|-----------|----------|-----------|----------------|-----------------|
| **#10** | Définir la cible fonctionnelle | — | ✅ Spec complète (3 personas, 20 champs, niveaux) | — | **Fermer** | Marquer comme accepté, archiver spec validée |
| **#11** | Cartographier les champs | — | ✅ Cartographie 80+ champs (src → dest) | — | **Fermer** | Marquer comme accepté, utiliser comme référence |
| **#12** | Stratégie migration legacy | 🟡 Code côté serveur | ✅ Plan écrit, ordre défini | 🟡 Unitaires oui, intégration non | **Conserver** | Lancer exécution migration réelle, tester Cloud |
| **#13** | Profil Artisan dédiée | 🟠 Page générique | 🟡 Spec cible | 🟡 E2E partiel | **Conserver** | Créer `ArtisanProfilePage.tsx`, sections métier |
| **#14** | Préférences Propriétaire | 🔴 Pas de page | 🟡 Spec cible | 🟡 Prefs fragmentées | **Conserver** | Créer `OwnerPreferencesPage.tsx`, extraire demandes |
| **#15** | Schémas validation | 🟡 Logic TS, pas Zod | ✅ Matrice doc | ✅ 15 cas unitaires | **Conserver** | Ajouter Zod/TypeBox, rejets explicites, RLS |
| **#16** | Matrice champs/rôles | ✅ Implémenté | ✅ Matrice 6×18 | ✅ Testé | **Fermer ou conserver** | Harmoniser RLS (#12), puis fermer |
| **#17** | Tests permissions | 🟡 Core + fragmenté | — | 🟡 18 unit + 12 E2E | **Conserver** | Couverture E2E 4 rôles, tests refus |

---

## Chemin de dépendances

```
Cadrage (P0 — Validé)
  ├─ #10 ✅ Spec cible → FERMER
  ├─ #11 ✅ Cartographie → FERMER
  └─ #12 🟡 Migration → CONSERVER (Exec réelle)
      ↓
Implémentation UI (P1 — À compléter)
  ├─ #13 Profil Artisan → Dépend #12
  ├─ #14 Prefs Propriétaire → Dépend #12
  └─ Validation/Permissions
      ├─ #15 Schémas → Dépend #12
      ├─ #16 Matrice → Dépend #12 (RLS)
      └─ #17 Tests E2E → Dépend #12, #13, #14
```

---

## Preuves résumées

### Cadrage #10, #11 — ✅ Complet
- **Spec cible** : 3 personas, sections par persona, niveaux completude
- **Cartographie** : 80+ champs actuels, 3 couches source, mapping cible
- **Acceptation** : Spécifications à l'état validable par produit
- **Conclusion** : Fermer, spécifications suffisamment formalisées

### Migration #12 — 🟡 Partiel
- **Code** : PATCH route filtre champs, normalise locations, fusionne owner_preferences
- **Migrations Supabase** : 9 fichiers appliqués (geocoding, RLS, documents)
- **Plan** : Ordre migration défini (Phase 1 durcissement, Phase 2 refonte)
- **Lacune** : Pas de test d'exécution réelle sur données fraîches/existantes
- **Conclusion** : Conserver ouvert, lancer exécution + validation Cloud

### Pages artisan/proprietaire #13, #14 — 🟠 Partiel
- **Code** : Pages génériques existent (settings/page.tsx pour owner et provider)
- **UI dédiée** : Absent (artisan réutilise unifié, proprietaire idem)
- **Pattern disponible** : ConciergeProfilePage montre richesse attendue
- **Conclusion** : Conserver ouvert, créer pages dédiées dépend migration (#12)

### Validations/Permissions #15, #16, #17 — 🟡 Partiel
- **Code** : Whitelist et filtres implémentés en TypeScript
- **Tests unit** : 15 cas validation, 12+ cas autorisation, tous ✅
- **Tests E2E** : Fragmentés par espace, couverture incomplete
- **Lacune** : Schémas déclaratifs, RLS harmonisé, couverture croisée
- **Conclusion** : Conserver ouverts, ajouter schémas Zod, E2E complet

---

## Calendrier recommandé

**Semaine 1 (Exec #12 — Migration) — P0 Critique**
- Lancer extraction `availability_hours` → table/champs dédiés
- Sortir `option` → domaine services distinct
- Réduire `search_target` → données onboarding
- Tester migrations : base fraîche + existante
- Harmoniser RLS

**Semaine 2 (Exec #13, #14 — Pages dédiées) — P1 Prioritaire**
- Créer `ArtisanProfilePage.tsx` (sections métier, spécialités, zone, services)
- Créer `OwnerPreferencesPage.tsx` (objectif, délégation, rythme, contexte)
- Lier aux logements/demandes

**Semaine 3 (Exec #15, #16, #17 — Validation/Tests) — P1 Prioritaire**
- Schémas Zod par rôle
- E2E complet : 4 rôles × 3 cas + refus principaux
- Harmoniser doc API

---

## Recommandations prioritaires

| ID | Action | Priorité | Dépend | Effort |
|----|--------|----------|--------|--------|
| **R1** | Fermer #10, #11 | P4 | Aucun | 5 min (admin) |
| **R2** | Exécuter migration #12 réelle | P0 | #10, #11 | 2-3j |
| **R3** | Créer pages dédiées #13, #14 | P1 | #12 | 2j |
| **R4** | Ajouter schémas Zod #15 | P1 | #12 | 1j |
| **R5** | Couverture E2E #17 | P1 | #12, #13, #14 | 1-2j |
| **R6** | Harmoniser RLS | P0 | #12 | 1-2j |

---

## Points de validation avant fermeture

### #10 — Spécification profils par persona
- [ ] Spec est lue par produit et design
- [ ] Sections finales approuvées
- [ ] Niveaux de completude validés
- [ ] Utilisée comme base pour refonte

**Statut pour fermeture :** ✅ Peut être fermé immédiatement

### #11 — Cartographie champs
- [ ] Mapping complet 80+ champs effectué
- [ ] 3 couches source identifiées (profiles, availability_hours, service_requests)
- [ ] Champs polymorphes explicitement listés
- [ ] Utilisé par dev pour refonte

**Statut pour fermeture :** ✅ Peut être fermé immédiatement

### #12 — Migration et compatibilité
- [ ] Plan de migration écrit et approuvé
- [ ] Fallbacks temporaires définis pour legacy
- [ ] Exécution testée sur base fraîche
- [ ] Exécution testée sur base existante (si prod)
- [ ] Rollback documenté et validé
- [ ] Zero data loss confirmé

**Statut pour ouverture :** 🟠 À exécuter réellement

### #13 — Profil Artisan
- [ ] Page dédiée créée (pas réutilisation unifié)
- [ ] Sections : Profil, Métiers, Zone, Disponibilités, Services
- [ ] Édition testée end-to-end
- [ ] Données persistées et relues
- [ ] Parity UI avec Concierge

**Statut pour ouverture :** 🟠 À développer dépend #12

### #14 — Préférences Propriétaire
- [ ] Page dédiée créée
- [ ] Préférences extraites de service_requests.metadata
- [ ] Sections : Objectif, Délégation, Rythme, Contexte, Attentes
- [ ] Lien confirmé avec logements et demandes
- [ ] E2E complète

**Statut pour ouverture :** 🟠 À développer dépend #12

### #15 — Schémas validation
- [ ] Schémas Zod/TypeBox pour chaque rôle
- [ ] Champs bloqués explicitement documentés
- [ ] Erreurs claires (rejeter ≠ ignorer)
- [ ] API doc mise à jour
- [ ] Tests complets passants

**Statut pour ouverture :** 🟡 À compléter

### #16 — Matrice champs/rôles
- [ ] Matrice utilisée en code (whitelist + policy)
- [ ] RLS Supabase harmonisé avec matrice
- [ ] Blocages effectifs base + serveur
- [ ] Audit matrice cohérence

**Statut pour ouverture :** ✅ Quasi complet, harmoniser RLS

### #17 — Tests permissions
- [ ] Tests unit validation : tous rôles (15 cas ✅)
- [ ] Tests unit autorisation : tous rôles (12+ cas ✅)
- [ ] Tests E2E : 4 rôles × 3 cas minimum (12 scénarios)
- [ ] Tests refus : artisan ≠ service_area, etc.
- [ ] Couverture migrations données legacy

**Statut pour ouverture :** 🟡 À compléter couverture E2E

---

## Statut d'accès bêta

**NO-GO bêta : Maintenu**

Les tickets #10, #11, #12 (cadrage + migration) n'impactent pas le NO-GO.

Les tickets #13, #14, #15, #16, #17 (UI + validation) amélioreront qualité/couverture mais ne sont pas **bloquants** pour accès bêta si les 4 espaces fonctionnels (owner, concierge, provider/artisan, admin) demeurent opérationnels.

**Recommandation :** Laisser bêta en cours, traiter tickets en parallèle de P2 Qualité UX.

---

## Fin du rapport

**Rapport complet :** `PROFILS-AUDIT-01-RAPPORT.md`

**Auteur :** Audit automatisé PlanetLS  
**Validé par :** En attente validation Nathalie  
**Prochaine révision :** Après exécution #12 (migration réelle)
