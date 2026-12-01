# Mission 061 — Audit de la navigation permanente

## Références vérifiées le 30 novembre 2026
- Production Netlify : mission 043, commit `9bc5a0d159dd5b9a56bfd01673f57334ce1ab1b1`, déploiement `6adf9783ab069b6855253a2f`, publié le 26 octobre.
- Base de travail : PR #45, branche `feat/046-unified-workspace`, commit `71901f06d310b3103af90b12268f0fa06d011b86` (travaux jusqu'à 060). Nouvelle branche dédiée issue de ce commit, sans fusion ni publication en production.
- Lire `docs/navigation-architecture-057.md` avant toute modification.

## Inventaire initial
Pages historiques : index, recherche, events (assistant 4 étapes), mes-evenements (registre local de liens), organisation, suivi, choix. Deux API distinctes : `/api/transbora` (liens privés, réponses, réservations) et `/api/transbora-workspace` (organisation, sessions, personnes, événements, participations, options, budgets, notes, équipe). Moteur SNCF et GTFS indépendant. La PR 45 ajoute des ponts de recherche et de synchronisation des réponses, besoins individuels, déplacements multiples, réductions, exports mensuels PDF, aides contextuelles et récupération. Ne pas confondre présence du code et fonctionnement vérifié en production.

## Contraintes
Navigation principale permanente, positions fixes, sélection visible, contexte événement conservé, retour prévisible, mobile et ordinateur. Les cinq espaces proposés restent à valider après inventaire détaillé de la branche 060. Conserver les liens externes choix/suivi et leurs droits, brouillons, anciens dossiers, exports, données et authentification. Ne pas migrer les stockages sans audit dédié. Aucun prix ou disponibilité inventés. Pas de publication définitive avant validation.

## Plan
1. Audit : compléter l'inventaire des écrans et actions de la branche 060 et relever les tests de référence.
2. Architecture : matrice action → destination, navigation globale et locale, panneaux et routes.
3. Cadre permanent : composant commun, sélection, responsive, clavier et historique.
4. Réintégration des fonctionnalités sans duplication de logique.
5. Continuité : brouillons, filtres, retour, liens, états de chargement.
6. Validation : tests de référence et nouveaux tests, prévisualisation isolée, validation utilisateur.

## État
Audit initial des pages et API de main, identification de la production et de la branche avancée terminés. Audit détaillé de la branche 060, exécution des tests et inspection visuelle encore à faire. Aucun changement fonctionnel effectué.
