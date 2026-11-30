# Mission 062 — Architecture de navigation permanente

## Cadre organisateur
Cinq boutons dans cet ordre immuable : Artistes, Trajets, Événements, Suivi, Mois. Événements au centre et destination initiale proposée. Sur mobile barre inférieure fixe avec libellés, sur ordinateur rail latéral fixe dans le même ordre. En-tête permanent : marque, recherche globale, notes, paramètres. Aucun bouton global conditionnel. Les pages externes choix/suivi gardent leurs droits et URLs.

## Correspondance avec les panneaux existants
| Espace | Panneaux existants | Navigation locale |
|---|---|---|
| Artistes | people | Répertoire, fiche artiste en panneau |
| Trajets | travels, search | Déplacements, Recherche ; contexte événement et besoin affiché |
| Événements | events | Liste, dossier, participants ; actions contextuelles vers Trajets et Suivi |
| Suivi | answers, bookings | Réponses, Billets |
| Mois | overview, budget | Calendrier mensuel, Budgets |
| Outils transversaux | notes, team | Notes, Paramètres ; retour au dernier espace |

## Contrat de navigation
Conserver les identifiants de panneaux et les handlers métier. Une seule source de vérité pour le panneau actif et son espace parent. Les sous-onglets sélectionnés restent explicites. Une recherche lancée depuis un événement sélectionne Trajets > Recherche, affiche le nom du dossier et propose un retour au dossier d'origine. Ne jamais recharger l'iframe lors d'un simple changement d'espace. Mémoriser le dernier sous-onglet, filtres et défilement par espace ; ne pas effacer un brouillon non enregistré sans confirmation. Retour navigateur et liens directs à tester ; ne jamais écrire de jetons privés dans une nouvelle URL. Les outils transversaux ne changent pas la position des cinq boutons. Indicateur actif par texte, forme et contraste, pas couleur seule. Respecter reduced-motion, clavier, focus, zones tactiles et safe-area. Balayage horizontal facultatif seulement hors formulaires/tableaux et sans intercepter les gestes natifs.

## Séquence d'implémentation
063 : composant de navigation et mapping pur avec tests ; conserver les sélecteurs existants pendant transition. 064 : barre mobile et rail bureau, sous-onglets et en-tête. 065 : contexte dossier, retour, mémoire de navigation. 066 : panneaux et outils transversaux. 067 : validation des parcours et prévisualisation isolée. Numéros indicatifs, aucun déploiement production avant validation.

## Critères d'acceptation
Cinq boutons toujours visibles dans l'espace organisateur connecté ou local ; ordre stable sur toutes les vues ; un seul espace principal actif ; titre local exact ; accès à chaque panneau existant ; recherche en cours conservée ; filtres et brouillons préservés ; aucune régression des liens voyageurs, droits, exports, synchronisation ou achats. Tester les petits écrans et le clavier. Les prix et disponibilités restent non inventés.

## Limites
Architecture décidée à partir de l'audit statique, sans test visuel ni exécution de la suite de référence à ce stade. Ne pas considérer l'audit comme validation fonctionnelle.
