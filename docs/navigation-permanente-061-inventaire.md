# Inventaire de la version 060 — mission 061

Base : 71901f06d310b3103af90b12268f0fa06d011b86. Arbre : 73 fichiers sous tests, 44 modules MJS sous site. Tests non exécutés.

| Vue actuelle | Fonctions à conserver | Destination candidate |
|---|---|---|
| overview | mois, filtres, fiches individuelles, PDF, impression, détails, budgets | Mois |
| events | créer/modifier événement, inscriptions, créer artiste, lancer recherche | Événements |
| people | répertoire, filtre, coordonnées, réductions, événements associés | Artistes |
| travels | besoins, allers/retours multiples, filtres, recherche groupée, options, choix, achat | Déplacements |
| search | iframe assistant, contexte événement/besoin, file de recherches, résultats et liens | Déplacements / recherche contextuelle |
| answers | synchronisation native, réponses, liens | Suivi / Réponses |
| bookings | état des achats, modification | Suivi / Billets |
| budget | mois et budgets | Mois / Budgets |
| notes | notes privées et cibles | contexte + accès transversal |
| team | connexion, invitations, sauvegarde/restauration, données locales | Paramètres |

## Contraintes techniques relevées
`showTab` modifie les panneaux et aria-current, affiche une entrée search conditionnelle, ouvre le groupe secondaire et ferme le menu mobile et certains éditeurs. Ne pas supprimer les IDs utilisés par les tests ou handlers sans adaptation. La recherche intégrée conserve son iframe quand on change d'onglet : préserver ce comportement. La file de besoins et le contexte actif doivent survivre à la navigation. Les échanges postMessage et les ponts locaux/partagés sont à préserver. Ne pas changer les URLs privées ni les contrôles d'accès. Conserver les anciens liens de suivi et les exports historiques, même si masqués dans l'interface ordinaire.

## Architecture candidate (à confirmer en mission 2)
Cinq destinations fixes : Artistes, Déplacements, Événements (centre), Suivi (Réponses/Billets), Mois (tableau mensuel/Budgets). Paramètres et Notes accessibles sans créer de destination principale supplémentaire. Le choix de Mois plutôt que Finances est motivé par la richesse du tableau mensuel existant. Ne pas dupliquer les données. Un sous-écran Recherche doit être identifiable sans faire apparaître un nouveau bouton global. Les onglets secondaires doivent refléter le contexte réel.

## Vérification restante
Inspection visuelle de la prévisualisation, exécution de la suite de référence, inventaire exhaustif des actions secondaires et vérification des parcours réels avec données autorisées. Aucun changement fonctionnel ou déploiement dans cette mission documentaire.
