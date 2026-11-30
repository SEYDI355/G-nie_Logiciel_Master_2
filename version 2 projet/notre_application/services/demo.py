"""Jeu de démonstration SIMULÉ : deux conditions, « actif » (en vie) et « dormance ».

Les valeurs sont inventées pour tester le site : elles ne disent rien de la biologie réelle.
Les métabolites sont tirés du réseau KEGG de Paramacrobiotus metropolitanus, identifiés par leur ID KEGG.
"""
import json
from pathlib import Path

import numpy as np
import pandas as pd

RESEAU = Path(__file__).resolve().parent.parent / "static" / "data" / "reseau_3d.json"
EFFETS = {"C01083": 3.5, "C00029": 2.0, "C00051": -1.5, "C00089": -1.4}   # tréhalose, UDP-glucose, glutathion, saccharose
REPLICATS = 6


def generer(graine=11, n_metabolites=170):
    """Retourne (matrice, métadonnées) sous forme de DataFrames."""
    rng = np.random.default_rng(graine)
    with open(RESEAU, encoding="utf-8") as f:
        noeuds = [n for n in json.load(f)["mono"]["noeuds"] if n["id"].startswith("C")]
    nommes = [n for n in noeuds if n.get("nom")]
    autres = [n for n in noeuds if not n.get("nom")]
    tires = [autres[i] for i in rng.choice(len(autres), size=max(0, n_metabolites - len(nommes)), replace=False)]
    choisis = nommes + tires

    echantillons = [f"actif{i + 1}" for i in range(REPLICATS)] + [f"dormance{i + 1}" for i in range(REPLICATS)]
    est_dormance = np.array([0] * REPLICATS + [1] * REPLICATS, dtype=float)
    lignes = []
    for n in choisis:
        base = rng.normal(18, 1.8)
        if n["id"] in EFFETS:
            effet = EFFETS[n["id"]]
        else:
            u = rng.random()
            effet = rng.normal(1.8, 0.5) if u < 0.09 else (-rng.normal(1.8, 0.5) if u < 0.18 else 0.0)
        logs = base + effet * est_dormance + rng.normal(0, 0.35, len(echantillons))
        lignes.append([n.get("nom") or n["id"], n["id"]] + list(np.round(2.0 ** logs, 1)))

    matrice = pd.DataFrame(lignes, columns=["metabolite", "kegg_id"] + echantillons)
    meta = pd.DataFrame({"sample": echantillons, "condition": ["actif"] * REPLICATS + ["dormance"] * REPLICATS})
    return matrice, meta


def create_demo_dataset():
    """Crée un Dataset Django avec ces données et calcule l'analyse."""
    from django.core.files.base import ContentFile

    from ..models import Dataset
    from .metabolomics import analyze_and_store_dataset

    matrice, meta = generer()
    ds = Dataset(
        name="Démo simulée : actif vs dormance",
        description="Données simulées (non biologiques) pour tester le site.",
        n_lignes=len(matrice),
        n_colonnes=matrice.shape[1],
    )
    ds.matrix_file.save("demo_matrice.csv", ContentFile(matrice.to_csv(index=False).encode("utf-8")), save=False)
    ds.metadata_file.save("demo_conditions.csv", ContentFile(meta.to_csv(index=False).encode("utf-8")), save=False)
    ds.save()
    analyze_and_store_dataset(ds)
    return ds
