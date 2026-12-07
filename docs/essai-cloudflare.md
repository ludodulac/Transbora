# Transbora : essai Cloudflare et ergonomie

Cet essai ne bascule aucun domaine et ne touche ni Netlify ni les données
existantes. La branche expérimentale ne lance aucun déploiement. L’aperçu
privé de l’interface utilise des exemples **fictifs**, sans serveur de
production et sans envoi à des voyageurs. Le parcours serveur complet se
teste localement ci-dessous. Voir [l’audit et les sources](cloudflare-audit.md).

## Version complète, sur ordinateur

Node 22.13+ (ou 24) et Python 3.12. Dans le dépôt expérimental :

```sh
npm ci --no-audit --no-fund
python scripts/build_sources.py --output site/data
python scripts/build_mct.py --output site/data/mct.json --allow-unavailable
npm run preview:cloudflare
```

Ouvrir http://127.0.0.1:8787/organisation.html?demo=1. Cliquer sur **Nouveau**
pour préparer un événement avec les horaires théoriques. Les pages de choix
et de suivi utilisent le vrai Worker et une D1 locale jetable. Pour tester
le compte organisateur réel **dans l’environnement local seulement**, ouvrir
`/organisation.html?connexion` et utiliser l’initialisation locale avec
`local-setup-fictional-2026`, une adresse fictive et un mot de passe de test.
Ne pas utiliser les identifiants de production. Les sessions ne sont pas
portées d’un domaine à l’autre. Miniflare écoute sur 127.0.0.1 uniquement,
sans identifiants Cloudflare ou SNCF, et repart avec une base neuve.

```sh
npm test
python -m unittest discover -s tests -p 'test_*.py'
```

## Les changements visibles

- Suivi : **prochaine action** puis ouverture directe de la fiche du voyageur.
  Priorité aux réponses à vérifier ou aux billets à acheter ; l’application
  ne marque jamais un train réservé parce qu’un voyageur l’a sélectionné.
- **Actifs / Terminés** dans les dossiers. Les terminés, options et exports
  se replient ; pas de suppression de dossiers ni de perte de l’historique.
- Messages d’envoi et relances copiables, spécifiques au voyageur ou au groupe.
  Aucun message n’est envoyé automatiquement.
- Navigation persistante en bas sur téléphone, fiches et statuts lisibles,
  progression des réponses distincte des achats. Le moteur, les options
  individuelles, l’export Excel/ZIP et les anciens formulaires sont conservés.
- Application installable (manifeste, icônes et service worker). Sur Android
  Chrome, menu **Installer l’application** ou **Ajouter à l’écran d’accueil**.
  Le service worker ne met en cache qu’un écran générique hors connexion :
  pas les liens voyageurs, réponses, sessions ou fiches.

## Adaptation réversible

- `cloudflare/edge.mjs` sert les routes existantes, y compris les anciens
  alias `/.netlify/functions/*`. Le nouveau stockage garde namespaces,
  clés et JSON. Les opérations du groupe de 100 sont regroupées ; aucun
  déplacement de données n’a encore été lancé.
- En dehors d’une démonstration isolée, pas de création publique de dossiers.
  Les gestionnaires et éditeurs connectés peuvent créer les liens dans
  l’assistant ; les voyageurs conservent leurs liens sans compte. Le code
  maître historique reste utilisable côté serveur, jamais stocké dans la PWA.
- Calcul des mots de passe : **même scrypt et mêmes empreintes**. La partie
  CPU est isolée dans un [Durable Object SQLite interne](https://developers.cloudflare.com/durable-objects/platform/limits/)
  éligible au Free ; aucun mot de passe n’y est stocké. Le runtime local a
  testé ce mécanisme, pas les temps CPU ni les quotas de votre compte distant.
- La comparaison SNCF optionnelle nécessite un jeton et un plafond explicite
  d’appels avant d’être active. Chaque recherche non cachée réserve atomiquement
  jusqu’à trois appels dans D1. Sans cette option, les cinq sources GTFS
  restent disponibles ; aucun appel SNCF authentifié n’est effectué en local.
- Aucun R2 requis : les cinq fichiers GTFS réels tiennent dans Static Assets
  (le plus gros : 13 473 646 octets). Le garde-fou refuse un asset >25 MiB.
  Les assets publics non sensibles n’empruntent pas le Worker dans le modèle
  de configuration distant. Aucun service payant activé.

### Répéter puis basculer seulement après accord

1. Confirmer le compte/forfait Free et la juridiction UE du D1 isolé.
   `cloudflare/wrangler.template.json` contient des valeurs volontairement
   invalides, pas de configuration de publication active. Installer le Worker
   de test seulement avec des données fictives, examiner les quotas CPU,
   requêtes, et lancer un test sur un vrai téléphone.
2. À la fenêtre de migration autorisée, geler les écritures. Utiliser
   `scripts/transbora-snapshot.mjs netlify-export /chemin/prive/export.private.jsonl`
   avec des identifiants fournis par un canal sécurisé. Le code lit les cinq
   stores (Frankfurt pour l’espace organisateur), préserve les valeurs et
   produit des comptes/une empreinte, pas un journal nominatif. La sauvegarde
   est créée une fois, permissions 0600. `verify` vérifie le fichier ;
   `to-sql` prépare un import **non écrasant** vers un D1 neuf. Passer par
   un nouveau lot vérifié en cas d’enregistrement trop gros, ne jamais ignorer
   silencieusement les lignes. Avant réouverture, comparer comptes et
   empreintes de destination et vérifier les liens avec l’accord du propriétaire.
3. Les brouillons et dossiers de **ce navigateur** ne suivent pas le domaine.
   À terme, servir `transfert.html` aux **deux origines**, exporter depuis
   l’ancienne et importer volontairement le fichier privé sur la nouvelle.
   Le fichier reste entre navigateur et disque ; il contient les liens de
   suivi et ne doit pas être partagé. Aucun dossier ni brouillon présent
   n’est écrasé. Les anciens liens de suivi peuvent aussi être réintroduits
   à la main. Le fichier ne transporte ni session ni code d’activation.
4. Si les liens Netlify déjà envoyés doivent rester actifs, maintenir un
   petit relais sur ce domaine. `scripts/netlify-legacy-redirects.mjs`
   génère des redirections temporaires limitées à `choix.html`, `suivi.html`
   et `organisation.html`, sans modifier Netlify. Elles laissent le
   navigateur préserver le fragment secret. Si l’ancien hébergement doit
   disparaître, renvoyer les liens encore actifs vers le nouvel hôte.
   Ne pas rediriger en vrac les appels d’écriture. Garder l’ancien stockage
   en lecture et prévoir la comptabilité des nouvelles écritures avant tout
   retour en arrière.

## Contrôles effectués

- 182 tests JavaScript et 8 Python. Dans le vrai runtime local Workerd :
  importer un ancien lien, enregistrer une réponse, retrouver le choix,
  créer un nouveau lien en session organisateur, connexion scrypt via le DO,
  sauvegarde de fiche et déconnexion ; injection du stockage fictif
  et vérification de l’empreinte ; en-têtes des pages privées.
- Recherche publique du 10/12/2026 : Lorient–Paris 10 directs, Brest–Lyon
  6 propositions avec correspondance, Brest–Strasbourg 6 avec deux
  correspondances (bornes de l’affichage, pas une promesse de places).
  Génération réelle des cinq flux et 170 règles SNCF spécifiques.
- Chromium : 320×620, 412×800 et 1280×790. Vérification du suivi, de la
  navigation fixe, des dossiers, de la fiche et de la copie du bon lien.
  Aucun billet ni message réel. Installation non contrôlée sur un Android
  physique. Aucun quota ou facture de production n’a été modifié.
