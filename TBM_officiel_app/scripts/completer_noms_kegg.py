"""Télécharge la liste des noms de composés KEGG (C00031 -> D-Glucose) dans kegg_compounds.tsv.

Usage (depuis la racine du projet) :
    python3 scripts/completer_noms_kegg.py
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import noms_kegg  # noqa: E402

for essai in range(1, 4):
    print(f"Téléchargement de {noms_kegg.KEGG_URL_COMPOSES} (essai {essai}/3)...")
    if noms_kegg.telecharger():
        n = sum(1 for _ in noms_kegg.FICHIER_COMPOSES_KEGG.open(encoding="utf-8"))
        print(f"{n} composés écrits dans {noms_kegg.FICHIER_COMPOSES_KEGG}")
        break
else:
    sys.exit("Échec : vérifiez la connexion Internet (le site reste utilisable, mais les identifiants C00xxx seront affichés).")
