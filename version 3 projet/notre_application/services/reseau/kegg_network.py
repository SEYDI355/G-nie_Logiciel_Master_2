"""Préparation des mesures d'un jeu de données pour colorer les graphes 3D et 2D.

Associe chaque identifiant KEGG présent dans pmeo_cytoscape.json à sa mesure statistique
(sur une condition unique ou en synthèse multi-conditions) et calcule le résumé affiché.
"""

from __future__ import annotations

import json
from functools import lru_cache

from ...config import (
    KEGG_LONGUEUR_MAX_LIBELLE,
    KEGG_MAX_EXEMPLES_NON_MAPPES,
    RESEAU_CYTOSCAPE_JSON,
    VUE_VERS_SIGNIFICATIVITE,
)
from ...models import Dataset
from ..analyse.statistiques import analyser_et_enregistrer_jeu


def creer_noeud_metabolite(cid: str, libelle: str, voies: list[str], notes: list[dict] | None = None) -> dict:
    """Construit un nœud métabolite Cytoscape marqué comme curé."""
    nom = libelle or cid
    data = {
        "id": cid, "name": cid, "label": nom[:KEGG_LONGUEUR_MAX_LIBELLE], "full_name": nom,
        "node_type": "metabolite", "evidence_status": "curated", "is_currency": False, "is_curated": True,
        "degree": 0, "in_degree": 0, "out_degree": 0, "betweenness": 0.0, "pathways": voies,
    }
    if notes is not None:
        data["curation_notes"] = notes
    return {"data": data}


def creer_arete_curee(
    eid: str,
    source: str,
    cible: str,
    voies: list[str],
    role: str = "curated",
    reversible: bool = False,
    reactions: list[str] | None = None,
    notes: list[dict] | None = None,
) -> dict:
    """Construit une arête Cytoscape marquée comme curée."""
    data = {
        "id": eid, "source": source, "target": cible, "role": role or "curated",
        "evidence_source": "curated", "reversible": reversible, "pathways": voies,
        "reactions": reactions or [], "genes_pmeo": [], "is_curated": True,
    }
    if notes is not None:
        data["curation_notes"] = notes
    return {"data": data}


@lru_cache(maxsize=1)
def ids_metabolites_kegg() -> frozenset[str]:
    """Retourne l'ensemble des identifiants de métabolites présents dans pmeo_cytoscape.json."""
    try:
        with open(RESEAU_CYTOSCAPE_JSON, encoding="utf-8") as fh:
            contenu = json.load(fh)
    except OSError:
        return frozenset()
    noeuds = contenu.get("bipartite", {}).get("nodes", [])
    return frozenset(
        str(n["data"]["id"])
        for n in noeuds
        if n.get("data", {}).get("node_type") == "metabolite" and n.get("data", {}).get("id")
    )


def _score_mesure(entree: dict) -> tuple[int, float]:
    """Priorise les effets significatifs puis l'amplitude absolue du log2FC."""
    est_sig = 1 if entree.get("significance") in ("hausse", "baisse") else 0
    return (est_sig, abs(entree.get("log2fc") or 0.0))


def _selectionner_conditions(toutes: list[str], condition: str | None, filtre: list[str] | None):
    """Détermine si l'on est en mode 1 condition ou multi-conditions et renvoie la sélection."""
    choisies = [c for c in (filtre or []) if c in toutes]
    if len(choisies) >= 2:
        return True, choisies, " + ".join(choisies)
    seule = choisies[0] if choisies else (
        condition if condition in toutes else (toutes[0] if toutes else None)
    )
    return False, ([seule] if seule else []), seule


def _profil_par_condition(qs_all, conditions_voulues: list[str]) -> dict[str, dict[str, dict]]:
    """Regroupe les mesures de chaque métabolite par condition pour le tableau comparatif."""
    profils: dict[str, dict[str, dict]] = {}
    for m in qs_all.filter(condition__in=conditions_voulues):
        if not m.compound_id or ";" in m.compound_id:
            continue
        entree = {
            "value": m.value,
            "control_value": m.control_value,
            "log2fc": m.log2fc,
            "pvalue": m.pvalue,
            "padj_bh": m.padj_bh,
            "significance": m.significance,
        }
        par_cond = profils.setdefault(m.compound_id, {})
        precedent = par_cond.get(m.condition)
        if precedent is None or _score_mesure(entree) > _score_mesure(precedent):
            par_cond[m.condition] = entree
    return profils


def _agreger_mesures(qs, ids_graphe: frozenset[str]):
    """Agrège les mesures par ID KEGG en gardant l'effet dominant et les compteurs du résumé."""
    mesures: dict[str, dict] = {}
    non_mappes: list[str] = []
    non_mappes_vus: set[str] = set()
    noms_vus: set[str] = set()
    noms_sig: set[str] = set()
    condition_ctrl = ""

    for m in qs:
        noms_vus.add(m.metabolite_name)
        condition_ctrl = condition_ctrl or m.control_condition
        if m.significance in ("hausse", "baisse"):
            noms_sig.add(m.metabolite_name)

        if not m.compound_id or ";" in m.compound_id:
            if m.metabolite_name not in non_mappes_vus and len(non_mappes) < KEGG_MAX_EXEMPLES_NON_MAPPES:
                non_mappes_vus.add(m.metabolite_name)
                non_mappes.append(m.metabolite_name)
            continue

        candidat = {
            "metabolite_name": m.metabolite_name,
            "pathway_label": m.pathway_label,
            "value": m.value,
            "control_value": m.control_value,
            "log2fc": m.log2fc,
            "pvalue": m.pvalue,
            "padj_bh": m.padj_bh,
            "significance": m.significance,
            "condition": m.condition,
            "control_condition": m.control_condition,
            "mapping_status": m.mapping_status,
            "in_kegg_graph": m.compound_id in ids_graphe,
        }
        existant = mesures.get(m.compound_id)
        if existant is None or _score_mesure(candidat) > _score_mesure(existant):
            mesures[m.compound_id] = candidat

    return mesures, len(noms_vus), len(noms_sig), condition_ctrl, non_mappes


def construire_donnees_reseau(
    dataset: Dataset,
    condition: str | None = None,
    vue: str = "cmp",
    filtre_conditions: list[str] | None = None,
) -> dict:
    """Retourne les mesures KEGG prêtes à être injectées dans Cytoscape.js ou la vue 3D."""
    qs_all = dataset.measurements.all()
    if not qs_all.exists():
        analyser_et_enregistrer_jeu(dataset)
        qs_all = dataset.measurements.all()

    toutes_conds = dataset.conditions_disponibles()
    est_multi, conds_choisies, cond_affichee = _selectionner_conditions(toutes_conds, condition, filtre_conditions)
    qs = qs_all.filter(condition__in=conds_choisies) if conds_choisies else qs_all

    mesures, total_lignes, nb_sig, cond_ctrl, non_mappes = _agreger_mesures(qs, ids_metabolites_kegg())

    conds_profil = conds_choisies if est_multi else toutes_conds
    if len(conds_profil) > 1:
        profils = _profil_par_condition(qs_all, conds_profil)
        for cid, entree in mesures.items():
            par_cond = profils.get(cid)
            if par_cond:
                entree["per_condition"] = par_cond
                entree["sig_conditions"] = [
                    c for c in conds_profil
                    if c in par_cond and par_cond[c]["significance"] in ("hausse", "baisse")
                ]

    nb_mappes = len(mesures)
    nb_dans_graphe = sum(1 for v in mesures.values() if v["in_kegg_graph"])

    garder = VUE_VERS_SIGNIFICATIVITE.get(vue)
    if garder:
        mesures = {k: v for k, v in mesures.items() if v["significance"] == garder}

    return {
        "dataset_id": dataset.pk,
        "dataset_name": dataset.name,
        "summary": {
            "total_rows": total_lignes,
            "mapped_count": nb_mappes,
            "in_graph_count": nb_dans_graphe,
            "significant_count": nb_sig,
            "conditions": toutes_conds,
            "selected_condition": cond_affichee,
            "selected_conditions": conds_choisies,
            "is_multi": est_multi,
            "control_condition": cond_ctrl,
            "unmapped_examples": non_mappes,
        },
        "measurements": mesures,
    }
