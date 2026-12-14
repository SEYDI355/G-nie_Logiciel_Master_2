"""Préparation des données chiffrées pour le Volcano plot et la Heatmap (Plotly).

À partir des mesures déjà calculées d'un Dataset, prépare :
- volcano() : coordonnées (log2FC, -log10(p)) pour une condition ou plusieurs superposées.
- heatmap() : matrice d'abondances normalisées (Z-scores) sur 2 conditions ou toutes les conditions choisies,
  triée par regroupement hiérarchique.
"""

import numpy as np
from django.utils.translation import gettext as _
from scipy.cluster.hierarchy import leaves_list, linkage

from ...config import (
    HEATMAP_METHODE_CLUSTERING,
    HEATMAP_MIN_METABOLITES,
    HEATMAP_N_DEFAUT,
    HEATMAP_N_MAX,
    HEATMAP_N_MIN,
    PVALUE_PLANCHER,
    SEUIL_LFC,
    SEUIL_P,
)
from .statistiques import lire_tables_jeu


def _resoudre_conditions(dataset, condition="", conditions_list=None):
    """Retourne la liste ordonnée des conditions valides à afficher (au moins une si disponible)."""
    disponibles = dataset.conditions_disponibles()
    if conditions_list:
        valides = [c for c in conditions_list if c in disponibles]
        if valides:
            return valides
    if condition and condition in disponibles:
        return [condition]
    return [disponibles[0]] if disponibles else []


def _volcano_une_condition(dataset, condition, ids=None):
    """Un point par métabolite : log2FC (condition / contrôle) et −log10(p) pour une condition."""
    lignes = dataset.measurements.filter(condition=condition)
    sortie = {
        "noms": [],
        "ids": [],
        "log2fc": [],
        "neg_log10_p": [],
        "significance": [],
        "padj": [],
        "seuil_p": SEUIL_P,
        "seuil_lfc": SEUIL_LFC,
        "condition": condition,
        "reference": "",
    }
    for m in lignes:
        if m.log2fc is None or m.pvalue is None:
            continue
        if ids is not None and m.compound_id not in ids:
            continue
        sortie["reference"] = m.control_condition
        sortie["noms"].append(m.metabolite_name)
        sortie["ids"].append(m.compound_id)
        sortie["log2fc"].append(round(m.log2fc, 4))
        sortie["neg_log10_p"].append(round(float(-np.log10(max(m.pvalue, PVALUE_PLANCHER))), 4))
        sortie["significance"].append(m.significance)
        sortie["padj"].append(None if m.padj_bh is None else round(m.padj_bh, 6))
    return sortie


def volcano(dataset, condition="", ids=None, conditions_list=None):
    """Données du Volcano plot pour 1 condition (format standard) ou plusieurs conditions superposées."""
    conds = _resoudre_conditions(dataset, condition, conditions_list)
    if len(conds) <= 1:
        return _volcano_une_condition(dataset, conds[0] if conds else "", ids)

    series = [_volcano_une_condition(dataset, c, ids) for c in conds]
    reference = next((s["reference"] for s in series if s["reference"]), "")
    return {
        "multi": True,
        "conditions": conds,
        "reference": reference,
        "seuil_p": SEUIL_P,
        "seuil_lfc": SEUIL_LFC,
        "series": series,
        "ids": [cid for s in series for cid in s["ids"]],
    }


def heatmap(dataset, condition="", n=HEATMAP_N_DEFAUT, ids=None, conditions_list=None):
    """Z-scores (log2) des n métabolites les plus changés sur 1 ou plusieurs conditions, clusterisés."""
    conds = _resoudre_conditions(dataset, condition, conditions_list)
    if not conds:
        raise ValueError(_("Aucune condition disponible dans ce jeu de données."))

    n = max(HEATMAP_N_MIN, min(int(n), HEATMAP_N_MAX))
    valeurs, conditions, _pathways, _explicit_ids = lire_tables_jeu(
        dataset.matrix_file.path,
        dataset.metadata_file.path,
    )
    mesures = [
        m for m in dataset.measurements.filter(condition__in=conds)
        if m.log2fc is not None and (ids is None or m.compound_id in ids)
    ]

    scores = {}
    reference = ""
    for m in mesures:
        reference = reference or m.control_condition
        if m.metabolite_name not in valeurs.index:
            continue
        nb_sig, max_lfc = scores.get(m.metabolite_name, (0, 0.0))
        if m.significance in ("hausse", "baisse"):
            nb_sig += 1
        max_lfc = max(max_lfc, abs(m.log2fc))
        scores[m.metabolite_name] = (nb_sig, max_lfc)

    noms = sorted(scores, key=lambda nom: (scores[nom][0] == 0, -scores[nom][0], -scores[nom][1]))[:n]
    if len(noms) < HEATMAP_MIN_METABOLITES:
        raise ValueError(
            _("Moins de 2 métabolites de cette voie sont mesurés dans ce jeu de données : heatmap impossible.")
            if ids is not None
            else _("Pas assez de métabolites mesurés pour tracer une heatmap.")
        )

    echantillons = list(conditions[reference])
    etiquettes_conds = [reference] * len(conditions[reference])
    for cond in conds:
        echs = list(conditions.get(cond, []))
        echantillons.extend(echs)
        etiquettes_conds.extend([cond] * len(echs))

    sous = valeurs.loc[noms, echantillons]
    logs = np.log2(sous.where(sous > 0))
    ecart = logs.std(axis=1, ddof=1).replace(0, np.nan)
    z = logs.sub(logs.mean(axis=1), axis=0).div(ecart, axis=0)
    ordre = leaves_list(linkage(z.fillna(0).to_numpy(), method=HEATMAP_METHODE_CLUSTERING))
    z = z.iloc[ordre]
    return {
        "z": [[None if np.isnan(x) else round(float(x), 3) for x in ligne] for ligne in z.to_numpy()],
        "metabolites": list(z.index),
        "samples": echantillons,
        "conditions": etiquettes_conds,
        "reference": reference,
        "condition": " + ".join(conds),
        "selected_conditions": conds,
    }
