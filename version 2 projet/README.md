# Tardigrade Biological Mapping (TBM)

Application Django : réseau métabolique 3D de *Paramacrobiotus metropolitanus* (KEGG), comparaison de deux
conditions (par exemple **actif** et **dormance**), volcano plot, heatmap et journal de suivi.

## Installation

```bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python manage.py makemigrations notre_application
python manage.py migrate
python manage.py runserver
```

Ouvrir http://127.0.0.1:8000/ puis **Voir les fonctionnalités**. Utiliser un dossier neuf (pas l'ancien `db.sqlite3`).

## Pages

- **Accueil** : tardigrade 3D, mode « Explorer en 3D » (organisme, cellules, voies), bouton « Voir les fonctionnalités ».
- **Fonctionnalités** : à gauche les figures (réseau 3D, **réseau 2D**, volcano, heatmap) et les conditions, au centre
  le réseau 3D, à droite les données (import de CSV, jeu de démonstration, détails du métabolite choisi).
  Le bouton **Réseau 2D** (actif dès qu'un jeu de données est choisi) affiche le réseau Cytoscape.js de l'équipe,
  voie par voie, avec ses propres filtres, couleurs, tailles et inspecteur. Le volet « Données » est masqué dans
  cette vue ; « Retour au réseau 3D » le ramène.
  Dans le réseau 3D, choisir une **voie métabolique** n'affiche que cette voie, avec toutes ses réactions, dans une
  disposition 3D recalculée pour elle seule et une caméra cadrée dessus (« Toutes les voies » ramène le réseau complet).
  Le **volcano plot** et la **heatmap** suivent la voie choisie (3D « Voie métabolique » ou 2D « Voie KEGG », les deux
  sont synchronisées) : ils ne montrent que les métabolites de cette voie ; avec « Toutes les voies », tout le jeu.
  **Noms des métabolites** : KEGG ne fournit dans le réseau que des identifiants (C00031). Au premier affichage, le site
  télécharge une fois la liste des noms (https://rest.kegg.jp/list/compound, ≈ 1 Mo, connexion Internet nécessaire) et
  la garde dans `notre_application/data/kegg_compounds.tsv` ; les réseaux 2D et 3D affichent alors « D-Glucose » au lieu de
  « C00031 ». Hors connexion, les identifiants restent affichés (rien ne casse). `python scripts/completer_noms_kegg.py`
  télécharge la liste à la main. Le volcano plot nomme les métabolites (menu « Noms des significatifs / Tous / Aucun »).
  **Condition étudiée** (En actif / En dormance / Comparaison des deux) : le choix s'applique à la 3D et à la 2D. En 2D, seuls les
  métabolites « concernés » sont colorés (significativement plus abondants dans la condition choisie) ; les autres apparaissent
  comme non mesurés. Quand il n'y a qu'une condition à comparer, la liste de choix de condition est masquée.
  **Volcano plot** : carte sombre, légende (sous-exprimés / sur-exprimés / non significatifs + 3 seuils) et étiquettes « Nom (x, y) »
  placées sans chevauchement ; les noms qui ne tiennent pas dans le graphique restent visibles au survol.
  **Règle unique des noms** : dictionnaire intégré (`services/noms.py`) d'abord, puis liste KEGG (`noms_kegg.fusionner`), identique en 2D,
  en 3D et dans `scripts/preparer_reseau_3d.py`. **Caches** : le fichier de synonymes KEGG (`metabolomics.load_optional_kegg_cache`),
  les identifiants du réseau (`kegg_network.get_kegg_metabolite_ids`) et le réseau 2D (`noms_kegg`) sont gardés en mémoire et relus
  automatiquement si leur fichier change : plus besoin de relancer le serveur après un remplacement de `pmeo_cytoscape.json`.
- **Suivi** : journal des opérations, export CSV.

## Fichiers CSV à importer

- **Matrice** : colonnes `metabolite` (nom) et, de préférence, `kegg_id` (ex. C00031), puis une colonne par échantillon.
- **Conditions** : colonnes `sample` et `condition`. Au moins 3 échantillons par condition.
  La condition de référence est reconnue parmi : actif, vie, vivant, control, hydraté, témoin.

## Où est quoi

| Sujet | Fichier |
|---|---|
| Statistiques par condition (log2FC, Welch, BH) et mapping KEGG | `notre_application/services/metabolomics.py` (collègue) |
| Mesures posées sur le réseau KEGG | `notre_application/services/kegg_network.py` (collègue) |
| Données des figures volcano et heatmap | `notre_application/services/figures.py` |
| Réseau KEGG au format Cytoscape | `notre_application/static/data/pmeo_cytoscape.json` |
| Réseau avec positions 3D (lu par le navigateur) | `notre_application/static/data/reseau_3d.json` ← `python scripts/preparer_reseau_3d.py` |
| Affichage 3D, filtres, figures | `notre_application/static/javascript/reseau3d.js` |
| Réseau 2D (Cytoscape.js), repris tel quel du dépôt « Génie logiciel » | `static/javascript/cytoscape_network.js` + `static/data/pmeo_cytoscape_2d.json` |
| Branchement du bouton « Réseau 2D » (afficher / masquer le panneau) | `static/javascript/reseau2d.js` |
| Page | `notre_application/templates/fonctionnalites.html` |
| Données KEGG brutes et scripts du collègue | `donnees_reseau/` |

## Noms des métabolites

Le fichier KEGG fourni n'a pas de noms de composés : seuls 51 métabolites courants ont un nom lisible, les autres
s'affichent par leur identifiant. Avec Internet : `python scripts/completer_noms_kegg.py` puis
`python scripts/preparer_reseau_3d.py`.

## Données de démonstration

Le bouton « Charger la démonstration » crée des mesures **simulées** (actif / dormance) pour tester le site.
Elles ne représentent pas la biologie réelle.
