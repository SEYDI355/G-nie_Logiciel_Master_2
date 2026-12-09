"""Données des figures (volcano plot, heatmap) à partir des mesures calculées."""
import numpy as np
from django.utils.translation import gettext as _
from scipy.cluster.hierarchy import leaves_list, linkage

from .metabolomics import SEUIL_LFC, SEUIL_P, read_dataset_tables


def volcano(dataset, condition, ids=None):
    """Un point par métabolite : log2FC (condition / contrôle) et −log10(p).
    ids : ensemble d'identifiants KEGG (ex. les métabolites d'une voie) ; None = tous les métabolites."""
    lignes = dataset.measurements.filter(condition=condition)
    sortie = {"noms": [], "ids": [], "log2fc": [], "neg_log10_p": [], "significance": [], "padj": [],
              "seuil_p": SEUIL_P, "seuil_lfc": SEUIL_LFC, "condition": condition, "reference": ""}
    for m in lignes:
        if m.log2fc is None or m.pvalue is None:
            continue
        if ids is not None and m.compound_id not in ids:
            continue
        sortie["reference"] = m.control_condition
        sortie["noms"].append(m.metabolite_name)
        sortie["ids"].append(m.compound_id)
        sortie["log2fc"].append(round(m.log2fc, 4))
        sortie["neg_log10_p"].append(round(float(-np.log10(max(m.pvalue, 1e-300))), 4))
        sortie["significance"].append(m.significance)
        sortie["padj"].append(None if m.padj_bh is None else round(m.padj_bh, 6))
    return sortie


def heatmap(dataset, condition, n=40, ids=None):
    """Z-scores (log2) des n métabolites les plus changés, classés par clustering hiérarchique.
    ids : ensemble d'identifiants KEGG (ex. les métabolites d'une voie) ; None = tous les métabolites."""
    n = max(5, min(int(n), 150))
    valeurs, conditions, _, _ = read_dataset_tables(dataset.matrix_file.path, dataset.metadata_file.path)
    mesures = [m for m in dataset.measurements.filter(condition=condition)
               if m.log2fc is not None and (ids is None or m.compound_id in ids)]
    mesures.sort(key=lambda m: (m.significance == "ns", -abs(m.log2fc)))
    noms = [m.metabolite_name for m in mesures if m.metabolite_name in valeurs.index][:n]
    if len(noms) < 2:
        raise ValueError(_("Moins de 2 métabolites de cette voie sont mesurés dans ce jeu de données : heatmap impossible.")
                         if ids is not None else _("Pas assez de métabolites mesurés pour tracer une heatmap."))
    reference = mesures[0].control_condition
    echantillons = list(conditions[reference]) + list(conditions[condition])
    sous = valeurs.loc[noms, echantillons]
    logs = np.log2(sous.where(sous > 0))
    ecart = logs.std(axis=1, ddof=1).replace(0, np.nan)
    z = logs.sub(logs.mean(axis=1), axis=0).div(ecart, axis=0)
    ordre = leaves_list(linkage(z.fillna(0).to_numpy(), method="average"))
    z = z.iloc[ordre]
    return {
        "z": [[None if np.isnan(x) else round(float(x), 3) for x in ligne] for ligne in z.to_numpy()],
        "metabolites": list(z.index),
        "samples": echantillons,
        "conditions": [reference] * len(conditions[reference]) + [condition] * len(conditions[condition]),
        "reference": reference,
        "condition": condition,
    }
