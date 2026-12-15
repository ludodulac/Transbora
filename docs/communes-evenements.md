# Lieu et heures dans Événements

Les suggestions du champ Lieu utilisent le [référentiel officiel des communes](https://geo.api.gouv.fr/decoupage-administratif/communes), sans clé ni abonnement. Elles ne dépendent plus du chargement des horaires GTFS ni des différences d'affichage du `datalist` par navigateur. Deux lettres suffisent, accents facultatifs ; un code postal complet de cinq chiffres fonctionne aussi. Les homonymes sont distincts grâce à leur code INSEE et affichent leur département et leurs codes postaux.

La ville choisie et son centre géographique sont conservés dans le brouillon local. Modifier ensuite le texte enlève l'association. Les noms saisis librement et les suggestions de gares restent possibles, sans changer l'algorithme de calcul des itinéraires : choisir une commune n'implique pas que ses arrêts figurent dans les horaires disponibles.

Sur ordinateur, les heures de début et de fin se saisissent au clavier ou se choisissent en cliquant sur les heures et les minutes d’un même panneau ; sur écran tactile, le sélecteur natif est conservé. Les deux champs de temps d'accès sont sur la même ligne avec des libellés complets. Leurs valeurs et leur effet sur les trajets restent inchangés.

À la réouverture, « Reprendre » restaure le brouillon local, y compris un voyageur en cours de saisie. « Repartir de zéro » efface uniquement le brouillon, pas les événements déjà créés. Les trajets non publiés se relancent à l’étape Trajets ; les liens créés sont dans Mes événements. Le brouillon est conservé sept jours sur le même navigateur.
