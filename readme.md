# informations sur les erreurs d'organisation
Pour aller dans le projet final, il faut aller dans la version TBM .

(on a eu de nombreux soucis avec github, on ne l'a pas utilisé avec des branches, mais on a dupliqué tout le projet, analyse_metabo.py et KEGG>CSV>Cytoscape sont des restes non supprimés ).
Aussi, comme on a eu des problèmes pour la version finale TBM, (qui était la version 3 et on a créé un git dans un git par erreur, et donc hors ligne vis à vis du github pendant un moment), on a décidé de laisser les anciens fichiers pour avoir une idée de comment a progressé notre projet.

Pour que le projet soit plus propre, on a dupliqué un readme sans explications dans "version TBM" 


# TBM 

Une application web  pour explorer comment le métabolisme du tardigrade (*Paramacrobiotus metropolitanus*) réagit à différentes conditions (stress, déshydratation, etc.).

---

## pouquoi faire ? 
1. **Importer** des tableaux de mesures biologiques.
2. **Comparer**  chaque condition par rapport à un contrôle (qui augmente, qui diminue).
3. **Visualiser** les résultats sous forme de graphiques et de réseau métabolique en **2D** et en **3D**.

---

## Fonctionnalités 

* **Analyse statistique** :
  * Transformation des données en $\log_2$ pour stabiliser les mesures.
  * Calcul du **log2 Fold Change** (ampleur de la variation par rapport au contrôle).
  * **Test *t* de Welch** et correction **Benjamini-Hochberg** pour identifier les variations vraiment significatives.
* **Graphiques** :
  * **Volcano plot** : repérer les métabolites qui changent le plus.
  * **Heatmap (carte de chaleur)** : regrouper les métabolites aux comportements similaires.
* **Cartes (2D & 3D)** :
  * **Vue 2D (détaillée)** : affiche les métabolites *et* les réactions chimiques qui les relient, avec le sens des réactions.
  * **Vue 3D** : relie directement les métabolites entre eux pour naviguer facilement dans tout le réseau.
  * Filtrage automatique des molécules trop communes (eau, ATP…) pour éviter que tout soit relié à tout.
* ** hors-ligne** : toutes les données de référence (base KEGG du tardigrade) sont déjà préparées en local.
---

## Organisation

* `notre_application/` : le cœur du site web (pages, graphiques, calculs statistiques, base de données).
* `notre_application/static/data/` : les cartes du réseau prêtes à l'emploi (`pmeo_cytoscape.json` pour la 2D, `reseau_3d.json` pour la 3D).
* `scripts/` : les scripts utilisés en amont pour télécharger les données KEGG du tardigrade, traduire les codes et construire les cartes 2D/3D.
* `manage.py` : le lanceur du site Django.

---

## Lancer le projet localement

1. Ouvrir un terminal dans le dossier `version 3 projet`.
2. Activer votre environnement Python.
3. exécuter le python de démarrage :
   ```bash
   python manage.py runserver
   ```
4. Ouvrir le navigateur (en général à l'adresse `http://127.0.0.1:8000/`).

(si les données sqlite ont été supprimées, on doit lancer le script : 
```
python manage.py migrate
```
SQLite peut très bien être supprimée, il s'agit uniquement des modifications faites par l'utilisateur. 
Et migrate est chargée de la réinitialiser, autrement des erreurs seront présentes lors des modifications. 

## Fichiers CSV à importer

- **Matrice** : il faut une colonnes `metabolite` (nom) et, de préférence, `kegg_id` (ex. C00031), puis une colonne par échantillon.
- **Conditions** : il faut une colonnes `sample` et `condition`. Au moins 3 échantillons par condition. La condition de référence est reconnue parmi : actif, vie, vivant, control, hydraté, témoin.


## charger une autre espèce

Techniquement, il suffit de modifier l'identifiant de la base kegg pour ajouter une autre espèce à ce graphe, le chargement des données est fait "hors ligne" dans la partie "scripts/", 
il peut être lancé indépendament de l'application mais aucun bouton n'est prévu pour dans l'interface graphique. 

## Noms des métabolites

Le fichier KEGG fourni n'a pas de noms de composés : seuls 51 métabolites courants ont un nom lisible, les autres s'affichent par leur identifiant.
Avec Internet si kegg met à jour ces métabolites, il sera possible de relancer : `python scripts/completer_noms_kegg.py` (pour le 2D) puis `python scripts/preparer_reseau_3d.py` (pour le 3D).

## Données de démonstration

Le bouton « Charger la démonstration » crée des mesures **simulées** pour tester le site, elles sont générées par IA et ne sont pas biologiquement fiables.

