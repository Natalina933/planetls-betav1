# PlanetLS Gestion — Conception fonctionnelle

**GES-01 · 7 décembre 2026.** Les 27 arbitrages ci-dessous ont été validés par la propriétaire. Cette conception couvre les propriétaires, conciergeries et artisans. Le module s’intègre au socle PlanetLS et à ses espaces existants. L’implémentation GES-02 à GES-12 reste à faire. Le [Master Plan](master-plan-planetls.md) pilote les statuts et la [matrice PLS-BILL-001](matrice-offres-droits-pls-bill-001.md) reflète les principes commerciaux.

## 27 arbitrages validés

1. Suivre les stocks par logement, réserve, véhicule et atelier.
2. Saisir les achats manuellement ou à partir de tickets, factures, PDF et codes-barres.
3. Créer une entrée de stock uniquement après validation humaine.
4. Proposer des alertes, seuils et prévisions selon les réservations.
5. Permettre au propriétaire de configurer son budget et d’autoriser les achats qui le dépassent.
6. Tenir un inventaire des équipements avec garanties, factures, notices et maintenance.
7. Conserver l’historique des fournisseurs, références et liens d’achat et permettre les comparaisons de prix.
8. Générer des listes de courses regroupées par logement et magasin.
9. Gérer le linge, la blanchisserie, les pertes, les détériorations et les prévisions.
10. Contrôler les inventaires avec photographies, historique et signalement des anomalies.
11. Configurer les budgets par achat, mois, catégorie et logement, ainsi que l’autorisation d’urgence.
12. Répartir les quantités et coûts des achats groupés entre logements et réserves après validation.
13. Configurer le partage selon le logement, les missions et les autorisations.
14. Suivre les remboursements avec justificatif, validation, paiement direct, confirmation et contestation.
15. Proposer les quantités habituellement consommées pendant une mission et permettre leur correction avant validation.
16. Gérer les fournisseurs, leurs contacts, références, liens d’achat et conditions commerciales.
17. Prévoir un assistant IA pour les achats, stocks, prévisions et budgets, avec validation humaine.
18. Exporter en Excel, CSV et PDF et regrouper les justificatifs en ZIP. Prévoir les connexions comptables à terme.
19. Accorder l’accès comptable sur autorisation explicite, en lecture seule.
20. Configurer les dépenses récurrentes, leurs rappels et la validation des montants réels.
21. Importer les factures manuellement et prévoir leur récupération depuis des e-mails autorisés à terme.
22. Identifier les équipements par codes-barres et QR codes personnalisés.
23. Prévoir la déclaration vocale des achats, consommations et produits manquants à terme.
24. Prévoir la saisie hors connexion et la synchronisation sécurisée à terme.
25. Suivre le gaspillage, les achats locaux, les produits écologiques et la durée de vie au moyen d’indicateurs RSE.
26. Prévoir une commercialisation Free, Pro et Business et la possibilité d’une offre Gestion indépendante.
27. Constituer un dossier d’assurance par logement avec inventaire, photos, factures et valeurs d’achat.

## Intégration au socle

| Dépendance | Brique repérée dans le code et point de conception |
| --- | --- |
| Finance et factures | Les vues financières des trois espaces et `src/app/lib/financialManagement.ts` exploitent notamment les références et montants de factures. Rapprocher un justificatif réimporté d’un achat déjà connu et projeter ses affectations dans la finance existante sans ressaisie. Identifier la source canonique de chaque montant avant le schéma. |
| Logements et accès | Réutiliser les identités de profil et de logement et les contrôles d’appartenance et de collaboration. Les réserves, véhicules et ateliers nécessiteront une qualification du périmètre d’autorité et de leur rattachement au workspace. |
| Missions et interventions | `src/app/lib/missionPermissions.ts` et `src/app/api/_shared/missionProofAccess.ts` fournissent des points de reprise pour les droits par mission et le cloisonnement des preuves. La consommation confirmée doit rester traçable jusqu’à la mission. |
| Réservations | `src/app/api/_shared/reservations.ts` et `src/app/lib/reservationPlanningEngine.ts` sont des points de reprise pour les séjours et leurs changements. Les prévisions restent recalculables et signalent données manquantes ou incertaines. |
| PlanetLS Welcome | `src/server/welcome/service.ts` distingue les révisions et leur projection publique. Seules les informations pratiques explicitement validées pour publication peuvent être reprises. Justificatifs, photos d’inventaire et informations financières restent privés. |
| Abonnements et autorisations | Rattachement à PLS-BILL-001. Le droit commercial et les autorisations métier, comptables ou liées au logement sont contrôlés séparément. |

Ces repères sont issus d’une lecture ciblée. Le raccordement, la compatibilité des données et la RLS restent à qualifier.

## Workflows proposés à qualifier

- **Achat → stock et finance.** L’opérateur autorisé saisit ou importe un justificatif en brouillon. Un responsable habilité corrige les articles, quantités, montants et destinations, puis valide. Définir une clé de reprise et une transaction empêchant le rejeu de créer une double entrée ou une double dépense. Signaler les rapprochements incertains et les dépassements de budget. Distinguer les consommables, le linge et les équipements durables.
- **Stock → consommation.** Une mission propose des quantités à partir de l’historique disponible. L’intervenant corrige et soumet, puis l’acteur habilité confirme les mouvements. Les alertes et listes de courses sont des propositions. Tracer les corrections et anomalies, et distinguer prix historique et prix actuel daté.
- **Affectation → remboursement.** L’achat et son justificatif restent la référence commune. La ventilation affecte les quantités et les coûts. Un remboursement suit sa propre demande, validation, confirmation du règlement direct ou contestation. **ARB-04** s’applique aux prestations et remboursements. PlanetLS ne les encaisse pas.
- **Justificatifs, assurance et export.** Stockage privé et autorisation par ressource. L’accès comptable en lecture seule est limité à son périmètre et révocable. Consigner qui accorde, utilise et révoque le droit. Les règles de confidentialité, de conservation et de conformité comptable restent à qualifier.
- **IA et mobilité.** Les suggestions d’achat, de prévision ou de budget exigent une validation humaine avant commande, dépense ou mutation définitive. Prévoir une saisie mobile manuelle de secours. La synchronisation future devra traiter les conflits, les réessais et les droits révoqués.

Supabase demeure la source de vérité des données propres à Gestion. Le futur schéma devra attribuer une source unique à chaque information et préserver l’historique, y compris les corrections. La recette devra vérifier les accès autorisés, les refus entre profils, logements et workspaces, le chemin serveur et les politiques RLS. Toute migration devra être qualifiée sur base fraîche et sur base existante représentative.

## Découpage proposé

| Référence | Lot et dépendances principales |
| --- | --- |
| GES-01 | Conception et architecture fonctionnelle. Arbitrages consolidés dans ce document. |
| GES-02 | Fondations sécurisées. Qualifier les référentiels, les droits serveur, la RLS, les justificatifs privés et les traces, après GES-01 et qualification du socle. |
| GES-03 | Dépenses et scan. Après GES-02, privilégier la saisie manuelle et le justificatif privé, puis qualifier scan et rapprochement. |
| GES-04 | Stocks, achats et fournisseurs. Après GES-03, valider les entrées, traiter les doublons, puis introduire seuils, références et listes de courses. |
| GES-05 | Équipements, garanties, QR codes et assurance. Réutiliser GES-03/04 et vérifier la confidentialité des dossiers. |
| GES-06 | Budgets, achats groupés et remboursements. Après GES-03/04, qualifier ventilation, validations et règlement direct. |
| GES-07 | Linge et blanchisserie. Étendre GES-04 aux cycles, pertes et détériorations. |
| GES-08 | Missions, réservations, finance et Welcome. Après GES-03/04, qualifier les références communes et les limites de partage. |
| GES-09 | Exports, accès comptable et dépenses récurrentes. Dépend de GES-03/06/08 et des règles documentaires à définir. |
| GES-10 | Assistance IA et prévisions. Après GES-04/07/08, qualifier données, risques, coûts et validation humaine. |
| GES-11 | Mobilité avancée, voix, hors connexion et import e-mail. Après GES-02/03/04, qualifier autorisations et réconciliation. |
| GES-12 | Commercialisation, intégrations et RSE. Après GES-08/09 et arbitrages PLS-BILL-001, définir les indicateurs et vérifier les droits et dépendances avant activation. |

**Premier périmètre proposé, hors engagement de première bêta.** Pour une recette interne distincte, prendre un logement, un emplacement autorisé, un achat saisi manuellement avec justificatif privé, une entrée de consommable validée et une référence financière unique. Vérifier la traçabilité, le rejeu sans doublon et les refus d’accès. Compléter par les autres emplacements et workflows seulement après validation. Aucun calendrier ni périmètre de lancement fixé.

## Arbitrages ouverts

- Tarifs, quotas, répartition Free/Pro/Business et conditions d’activation de Gestion indépendante.
- Technologies OCR et IA.
- Conservation et archivage comptables, traitement des accès et exports au regard des obligations applicables.
- Modèle de données, migrations et valorisation comptable du stock.
- Calendrier, périmètre de lancement et inclusion éventuelle après la première bêta.

S0 et SEC-MFA-01C restent **🟠 Partiel — P0 Critique**. Le **NO-GO bêta** est maintenu.
