"""Télécharge la liste des noms de composés KEGG (C00031 -> D-Glucose).

Normalement INUTILE : le site télécharge cette liste tout seul la première fois qu'il en a besoin (services/noms_kegg.py).
Ce script sert à la récupérer à la main (par exemple avant un déploiement sans accès Internet) :
    python scripts/completer_noms_kegg.py
Il écrit notre_application/data/kegg_compounds.tsv (≈ 20 000 lignes), lu par le site (réseaux 2D et 3D) et par
scripts/preparer_reseau_3d.py. Source : API REST de KEGG (https://rest.kegg.jp), usage académique.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from notre_application.services import noms_kegg  # noqa: E402

for essai in range(1, 4):
    print(f"Téléchargement de {noms_kegg.URL_KEGG} (essai {essai}/3)...")
    if noms_kegg.telecharger():
        n = sum(1 for _ in noms_kegg.TSV.open(encoding="utf-8"))
        print(f"{n} composés écrits dans {noms_kegg.TSV}")
        break
else:
    sys.exit("Échec : vérifiez la connexion Internet (le site reste utilisable, mais les identifiants C00xxx seront affichés).")
