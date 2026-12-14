"""Configuration centralisée de l'application Tardigrade Biological Mapping.

Regroupe les chemins, seuils statistiques, paramètres CSV, constantes KEGG et options
d'affichage afin d'éviter toute valeur codée en dur dans les services et les vues.
"""

from pathlib import Path

# === Chemins ===
DOSSIER_APP = Path(__file__).resolve().parent
DOSSIER_PROJET = DOSSIER_APP.parent
DOSSIER_DONNEES = DOSSIER_APP / "data"
DOSSIER_STATIQUE_DONNEES = DOSSIER_APP / "static" / "data"

FICHIER_COMPOSES_KEGG = DOSSIER_DONNEES / "kegg_compounds.tsv"
RESEAU_CYTOSCAPE_JSON = DOSSIER_STATIQUE_DONNEES / "pmeo_cytoscape.json"
RESEAU_3D_JSON = DOSSIER_STATIQUE_DONNEES / "reseau_3d.json"

# === Analyse statistique ===
MIN_REPLICATS = 3
SEUIL_P = 0.05
SEUIL_LFC = 1.0
PVALUE_PLANCHER = 1e-300

# === Heatmap ===
HEATMAP_N_MIN = 5
HEATMAP_N_DEFAUT = 40
HEATMAP_N_MAX = 150
HEATMAP_MIN_METABOLITES = 2
HEATMAP_METHODE_CLUSTERING = "average"

# === Lecture et validation CSV ===
CSV_SEPARATEURS = [";", ",", "\t"]
CSV_TAILLE_MAX = 50 * 1024 * 1024  # 50 Mo
CSV_OCTETS_APERCU = 65536
CSV_COLONNES_MIN = 2
CSV_ENCODAGE_UTF8 = "utf-8-sig"
CSV_ENCODAGE_SECOURS = "cp1252"

# === Reconnaissance des colonnes & condition contrôle ===
COL_ECHANTILLON = "sample"
COL_CONDITION = "condition"
COLS_METABOLITE = ("metabolite", "compound", "name", "compound_id", "kegg_id")
COLS_KEGG = ("kegg_id", "compound_id")
COL_VOIE = "pathway"

CONDITIONS_CONTROLE = (
    "control", "ctrl", "hydraté", "hydrate", "hydrated", "témoin", "temoin",
    "actif", "active", "vie", "en vie", "vivant", "vivante", "alive",
)

# === KEGG & Réseau ===
KEGG_URL_COMPOSES = "https://rest.kegg.jp/list/compound"
KEGG_USER_AGENT = "tardigrade-biological-mapping"
KEGG_DELAI_SECONDES = 40
KEGG_CACHE_MIN_LIGNES = 1000
KEGG_CACHE_MIN_OCTETS = 100_000
KEGG_LONGUEUR_MAX_LIBELLE = 24
KEGG_MAX_EXEMPLES_NON_MAPPES = 10

VUE_VERS_SIGNIFICATIVITE = {
    "ref": "baisse",   # plus abondant dans la condition de référence
    "cond": "hausse",  # plus abondant dans la condition comparée
}

# === Jeu de données synthétique par défaut (réseau 2D/3D) ===
NOM_JEU_SYNTHETIQUE = "Données synthétiques (hydraté vs cryptobioses)"
ANCIENS_NOMS_JEU_SYNTHETIQUE = ("Données synthétiques (hydraté vs desséché)",)
DOSSIER_JEU_SYNTHETIQUE = DOSSIER_DONNEES / "synthetic"
FICHIER_MATRICE_SYNTHETIQUE = "synthetic_matrix.csv"
FICHIER_META_SYNTHETIQUE = "synthetic_metadata.csv"

# === Suivi & Export ===
SUIVI_MAX_OPERATIONS = 200
FICHIER_EXPORT_SUIVI = "suivi_operations.csv"
SEPARATEUR_EXPORT_CSV = ";"
FICHIER_EXPORT_CURATION = "pmeo_curated.json"
