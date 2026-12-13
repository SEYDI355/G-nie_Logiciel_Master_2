"""Curation du graphe métabolique 2D : applique les modifications chercheur par-dessus KEGG.

Le fichier pmeo_cytoscape.json d'origine n'est jamais modifié : les ajouts, renommages,
notes et masquages enregistrés dans NetworkCuration sont appliqués en mémoire lors de l'export JSON.
"""

from __future__ import annotations

import json

from django.utils.translation import gettext as _

from ...config import KEGG_LONGUEUR_MAX_LIBELLE, RESEAU_CYTOSCAPE_JSON
from ...models import NetworkCuration, Operation
from .kegg_network import creer_arete_curee, creer_noeud_metabolite


def lister_curations() -> list[dict]:
    """Retourne toutes les curations actives sous forme de dictionnaires JSON."""
    return [c.en_dict() for c in NetworkCuration.objects.all()]


def _valider_curation(donnees: dict) -> dict:
    """Nettoie et valide les champs d'une curation avant sauvegarde (lève ValueError si invalide)."""
    action = str(donnees.get("action", "")).strip()
    if action not in dict(NetworkCuration.ACTIONS):
        raise ValueError(_("Action de curation invalide."))

    champs = {
        "action": action,
        "target_type": "edge" if action == "add_edge" or donnees.get("target_type") == "edge" else "node",
        "element_id": str(donnees.get("element_id", "")).strip(),
        "source_id": str(donnees.get("source_id", "")).strip(),
        "target_id": str(donnees.get("target_id", "")).strip(),
        "label": str(donnees.get("label", "")).strip(),
        "pathway_id": str(donnees.get("pathway_id", "")).strip(),
        "note": str(donnees.get("note", "")).strip(),
        "auteur": str(donnees.get("auteur", "")).strip(),
    }

    if action == "add_edge":
        if not champs["source_id"] or not champs["target_id"] or champs["source_id"] == champs["target_id"]:
            raise ValueError(_("Veuillez indiquer deux identifiants de nœuds distincts (source et cible)."))
        champs["element_id"] = champs["element_id"] or f"CUR_E_{champs['source_id']}_{champs['target_id']}"
        if NetworkCuration.objects.filter(action="add_edge", element_id=champs["element_id"]).exists():
            raise ValueError(_("Ce lien existe déjà dans le calque de curation."))
    elif not champs["element_id"]:
        raise ValueError(_("Un identifiant d'élément est requis."))
    elif action == "add_node" and NetworkCuration.objects.filter(action="add_node", element_id=champs["element_id"]).exists():
        raise ValueError(_("Un métabolite curé avec cet identifiant existe déjà."))

    if action == "annotate" and not champs["label"] and not champs["note"]:
        raise ValueError(_("Indiquez un nouveau nom ou une note d'annotation."))

    return champs


def _creer_liens_associes(curation: NetworkCuration, ids_lies: object) -> None:
    """Crée automatiquement les arêtes reliées à un nouveau métabolite (choix multiple)."""
    if curation.action != "add_node" or not isinstance(ids_lies, list):
        return
    for cible in ids_lies:
        id_cible = str(cible).strip()
        if not id_cible or id_cible == curation.element_id:
            continue
        id_arete = f"CUR_E_{curation.element_id}_{id_cible}"
        if NetworkCuration.objects.filter(action="add_edge", element_id=id_arete).exists():
            continue
        lien = NetworkCuration.objects.create(
            action="add_edge",
            target_type="edge",
            element_id=id_arete,
            source_id=curation.element_id,
            target_id=id_cible,
            label=curation.label or curation.element_id,
            pathway_id=curation.pathway_id,
            note=curation.note,
            auteur=curation.auteur,
        )
        Operation.enregistrer(
            "pretraitement",
            f"{lien.get_action_display()} ({curation.element_id} → {id_cible})",
            details=curation.note,
            auteur=curation.auteur,
        )


def creer_curation(donnees: dict) -> NetworkCuration:
    """Valide, enregistre une curation (et ses liens éventuels) puis la trace dans /suivi/."""
    champs = _valider_curation(donnees)
    curation = NetworkCuration.objects.create(**champs)

    details = []
    if champs["label"]:
        details.append(f"{_('Libellé')} : {champs['label']}")
    if champs["source_id"] and champs["target_id"]:
        details.append(f"{champs['source_id']} → {champs['target_id']}")
    if champs["pathway_id"] and champs["pathway_id"] != "ALL":
        details.append(f"{_('Voie')} : {champs['pathway_id']}")
    if champs["note"]:
        details.append(champs["note"])

    Operation.enregistrer(
        "pretraitement",
        f"{curation.get_action_display()} ({curation.element_id})",
        details=" · ".join(details),
        auteur=curation.auteur,
    )
    _creer_liens_associes(curation, donnees.get("linked_ids"))
    return curation


def _appliquer_curations_section(
    section: dict,
    curations: list[dict],
    noeuds_masques: set[str],
    aretes_masquees: set[str],
    notes_par_id: dict[str, list[dict]],
    renommages: dict[str, str],
) -> None:
    """Applique les curations sur une section Cytoscape (bipartite ou monopartite)."""
    noeuds, ids_existants = [], set()
    for n in section.get("nodes", []):
        d = n["data"]
        nid = d["id"]
        if nid in noeuds_masques:
            continue
        ids_existants.add(nid)
        if nid in renommages:
            d["full_name"] = renommages[nid]
            d["label"] = renommages[nid][:KEGG_LONGUEUR_MAX_LIBELLE]
            d["is_curated"] = True
        if nid in notes_par_id:
            d["curation_notes"] = notes_par_id[nid]
            d["is_curated"] = True
        noeuds.append(n)

    for c in curations:
        cid = c["element_id"]
        if c["action"] != "add_node" or cid in ids_existants or cid in noeuds_masques:
            continue
        voies = [c["pathway_id"]] if c.get("pathway_id") and c["pathway_id"] != "ALL" else []
        noeuds.append(creer_noeud_metabolite(cid, renommages.get(cid) or c["label"] or cid, voies, [c] + notes_par_id.get(cid, [])))
        ids_existants.add(cid)

    aretes = []
    for e in section.get("edges", []):
        d = e["data"]
        if d["id"] in aretes_masquees or d["source"] in noeuds_masques or d["target"] in noeuds_masques:
            continue
        if d["id"] in notes_par_id:
            d["curation_notes"] = notes_par_id[d["id"]]
            d["is_curated"] = True
        aretes.append(e)

    for c in curations:
        src, tgt = c.get("source_id", ""), c.get("target_id", "")
        if c["action"] != "add_edge" or c["element_id"] in aretes_masquees:
            continue
        if src not in ids_existants or tgt not in ids_existants:
            continue
        voies = [c["pathway_id"]] if c.get("pathway_id") and c["pathway_id"] != "ALL" else []
        aretes.append(creer_arete_curee(
            c["element_id"], src, tgt, voies,
            role=c.get("label") or "curated",
            reactions=[c["label"]] if c.get("label") else [],
            notes=[c] + notes_par_id.get(c["element_id"], []),
        ))

    section["nodes"] = noeuds
    section["edges"] = aretes


def appliquer_curations_graphe(graphe_brut: dict, curations: list[dict]) -> dict:
    """Applique le calque de curation par-dessus un graphe KEGG Cytoscape sans toucher au fichier source."""
    noeuds_masques = {c["element_id"] for c in curations if c["action"] == "hide" and c["target_type"] == "node"}
    aretes_masquees = {c["element_id"] for c in curations if c["action"] == "hide" and c["target_type"] == "edge"}
    notes_par_id: dict[str, list[dict]] = {}
    renommages: dict[str, str] = {}
    for c in curations:
        if c["action"] == "annotate":
            notes_par_id.setdefault(c["element_id"], []).append(c)
            if c["target_type"] == "node" and c.get("label"):
                renommages[c["element_id"]] = c["label"]

    for partie in ("bipartite", "monopartite"):
        _appliquer_curations_section(graphe_brut.get(partie, {}), curations, noeuds_masques, aretes_masquees, notes_par_id, renommages)

    graphe_brut.setdefault("meta", {})["curations_count"] = len(curations)
    graphe_brut["curations"] = curations
    return graphe_brut


def construire_graphe_cure() -> dict:
    """Construit le graphe KEGG complet fusionné avec les curations chercheur."""
    graphe = json.loads(RESEAU_CYTOSCAPE_JSON.read_text(encoding="utf-8"))
    return appliquer_curations_graphe(graphe, lister_curations())
