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







