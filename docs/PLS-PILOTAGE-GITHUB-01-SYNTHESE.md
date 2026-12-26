# PLS-PILOTAGE-GITHUB-01 — Synthèse pour Nathalie

**Date :** 24 décembre 2026  
**Branche :** `feature/planetls-p2-qualite-ux`  
**Statut :** ✅ Complétée, en attente validation

---

## 🎯 Objectif

Formaliser la synchronisation permanente entre GitHub Issues, le Master Plan, les développements et les preuves de validation. Résoudre les contradictions du rapport audit-02 sur les 8 tickets profils.

---

## ✅ Travaux réalisés (15 h estimation)

| Travail | Résultat | Fichier |
|---------|----------|---------|
| **A. Vérification Git** | ✅ État confirmé | Git clean, 2 fichiers modifiés |
| **B. Clarifications** | ✅ 5/5 résolues | Section B rapport |
| **C. Formalisation** | ✅ 12 principes | AGENTS.md, Master Plan |
| **D. Labels GitHub** | ✅ Structurés | Priorité+Domaine+Nature+Statut |
| **E. Tickets profils** | ✅ 8/8 réconciliés | Tableau + commentaires |
| **F. Preuves tech** | ✅ Fichiers sourcés | Validation, permissions, RLS, tests |

---

## 📋 Clarifications clés

**Contradiction → Réalité :**

1. **« 130 arbitrages Propriétaire »** → 27 arbitrages métier documentés (7 déc 2026)
2. **« 3 migrations appliquées »** → 15 migrations présentes en dépôt ; application Cloud non vérifiable
3. **« Zod pour profils »** → Utilisé partiellement (welcome, contrats) ; flexibilité recommandée
4. **« 68 tests E2E »** → 30 unit + 12 E2E Playwright ; RLS non testée (doubles locaux)
5. **« Master Plan mis à jour »** → ✅ Vérifiée (section Profils 24 déc)

---

## 📐 12 Principes permanents

La synchronisation GitHub/Master Plan s'applique à **toutes les missions** et **tous les agents**.

1. Master Plan = stratégie long terme
2. GitHub = suivi opérationnel court terme
3. Recherche préalable avant création (éviter doublons)
4. Chaque ticket référence l'ID mission Master Plan
5. Spécifications claires (périmètre, priorité, critères)
6. Statuts distingués (conception → tests → validation)
7. Synchronisation fin de mission (Master Plan + GitHub)
8. Commits/PR référencent les tickets
9. Fermeture encadrée (pas de fermeture prématurée)
10. Fermeture interdite sans validation Nathalie + recette réelle + preuve sécurité
11. Décisions stratégiques validées par Nathalie
12. Éviter duplication Master Plan dans GitHub

**Vérification préalable obligatoire :**
```bash
git branch --show-current
git status --short
git diff --stat
git diff --check
git log -5 --oneline
```

---

## 🏷️ Labels GitHub — Nouvelles règles

Chaque ticket utilise **minimum :**
- **1 Priorité** : P0 (Critique) | P1 (Prioritaire) | P2 (Important) | P3 (Confort) | P4 (Évolution)
- **1+ Domaine** : Propriétaire | Conciergerie | Artisan | Administration | Transversal
- **1 Nature** (si pertinent) : UX | Fonctionnalité | Sécurité | Anomalie | Documentation | Tests | Migration
- **1 Statut** (si nécessaire) : À faire | Conception validée | En cours | Partiel | À tester | Validation Cloud requise | Bloqué | Terminé | Obsolète

---

## 🎫 8 Tickets profils — Arbitrages

| # | Titre | Statut | Priorité | Action | Commentaire préparé |
|---|-------|--------|----------|--------|-------------------|
| #10 | Cible fonctionnelle | ✅ Terminé | P1 | 🔄 Fermer (après validation) | ✅ Oui |
| #11 | Cartographie champs | ✅ Terminé | P1 | 🔄 Fermer (après validation) | ✅ Oui |
| #12 | Stratégie migration | 🟡 Stratégie seulement | P0 | ⚠️ Conserver P0 (aucune exec réelle) | ✅ Oui |
| #13 | Profil Artisan UX | 🟡 Conception | P1 | 🔄 Conserver (dépend #12) | ✅ Oui |
| #14 | Prefs Propriétaire | 🟡 Conception | P1 | 🔄 Conserver (dépend #12) | ✅ Oui |
| #15 | Schémas validation | 🟡 TypeScript, Zod optional | P1 | 🔄 Conserver (harmoniser) | ✅ Oui |
| #16 | Matrice champs/rôles | 🟡 TS OK, RLS à vérifier | P1 | 🔄 Conserver (vérifier RLS) | ✅ Oui |
| #17 | Tests permissions | 🟡 30 tests, couverture incomplete | P1 | 🔄 Conserver (compléter E2E) | ✅ Oui |

**Dépendances clés :**
- #10, #11 → Foundation
- #12 → Bloquant #13, #14, #15, #16, #17 (données persistées)

---

## 📁 Fichiers modifiés

**2 modifiés :**
1. `AGENTS.md` : Ajout section « Synchronisation GitHub / Master Plan » (12 principes + labels)
2. `docs/master-plan-planetls.md` : Préambule + référence croisée AGENTS.md

**1 créé :**
3. `PLS-PILOTAGE-GITHUB-01-RAPPORT.md` : Rapport complet (21 KB, 10 sections)

**Non modifiés :**
- Code applicatif (zéro change)
- Migrations SQL (aucune exécution)
- Tickets GitHub (aucune modification)

---

## 🚨 5 Incertitudes restantes

| # | Sujet | Cause | Action |
|---|-------|-------|--------|
| 1 | UX-COMMUN-05, LOG-03 | Références non localisées | Clarifier auprès Nathalie |
| 2 | Application réelle 15 migrations | Accès Cloud non autorisé | Dépend recette isolée Cloud |
| 3 | Validation RLS en Cloud | Audit isolation non possible | Dépend recette isolée Cloud |
| 4 | Couverture E2E profils/4 rôles | À réaliser après #12/#13/#14 | Phase 4 roadmap |
| 5 | Conformité ARB-04 & fiscale | Hors périmètre audit | À vérifier avec #11 |

---

## 🔄 Feuille de route profils — 4 phases

```
Phase 1 : Validation & Fermeture
  ├─ Valider conformité #10 / #11
  └─ Fermer après approbation Nathalie

Phase 2 : Stratégie (P0 Critique)
  ├─ Lancer #12 (plan migration seulement)
  ├─ ⚠️ Aucune exécution SQL réelle
  └─ Dépendance pour #13-17

Phase 3 : Conception UX
  ├─ ARTISAN-PROFIL-UX-01 (dépend #12)
  ├─ OWNER-PREFERENCES-UX-01 (dépend #12)
  └─ Maquettes Figma → implémentation

Phase 4 : Technique & Tests
  ├─ #15 : Validation (TypeScript + alternatives Zod)
  ├─ #16 : Matrice RLS (harmoniser policies)
  ├─ #17 : Tests (élargir E2E)
  └─ Validation Cloud requise
```

---

## 📋 Checklist pour Nathalie

**À lire :**
- [ ] Ce document (synthèse 2 min)
- [ ] `PLS-PILOTAGE-GITHUB-01-RAPPORT.md` (détails complets)
- [ ] Sections modifiées : `AGENTS.md` + `docs/master-plan-planetls.md`

**À valider :**
- [ ] 12 principes synchronisation permanente → Approuvés ?
- [ ] Labels GitHub (Priorité + Domaine + Nature + Statut) → Adaptés ?
- [ ] Clarifications 5/5 → Justes ?
- [ ] Feuille de route 4 phases → Alignée ?
- [ ] 8 commentaires GitHub → Prêts à publier ?

**À autoriser :**
- [ ] Publication commentaires GitHub (préparés, non publiés)
- [ ] Commit documentaire `AGENTS.md` + Master Plan (optionnel)
- [ ] Lancement Phase 1 (fermer #10/#11)

---

## 🎁 Livrables

| Fichier | Type | Contenu |
|---------|------|---------|
| **AGENTS.md** | Modifié | Règles synchronisation permanentes (12 principes) |
| **Master Plan** | Modifié | Préambule + référence croisée AGENTS.md |
| **PLS-PILOTAGE-GITHUB-01-RAPPORT.md** | Créé | Rapport complet (10 sections, tous détails) |
| **8 commentaires GitHub** | Préparés | Prêts à publier (non publiés) |

---

## ⏭️ Après validation

1. **Approuver** : Principes + labels + arbitrages
2. **Publier** : Commentaires GitHub optionnels
3. **Exécuter** : Phase 1 (fermer #10/#11)
4. **Lancer** : Phase 2 (#12 stratégie, zéro exec)
5. **Préparer** : Phase 3 (UX profils)

---

**Rapport complet :** [PLS-PILOTAGE-GITHUB-01-RAPPORT.md](PLS-PILOTAGE-GITHUB-01-RAPPORT.md)  
**Mission validée par Nathalie le :** 24 décembre 2026
