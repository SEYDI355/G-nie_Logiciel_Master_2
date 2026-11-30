"""Prépare le réseau pour l'affichage 3D : calcule une disposition (x, y, z) pour chaque nœud.

Entrée  : notre_application/static/data/pmeo_cytoscape.json  (réseau Cytoscape KEGG, Paramacrobiotus metropolitanus)
Sortie  : notre_application/static/data/reseau_3d.json       (positions 3D + métadonnées, lu par le navigateur)

Usage (depuis le dossier qui contient manage.py) :   python scripts/preparer_reseau_3d.py
Les noms suivent la même règle que le site : dictionnaire intégré (services/noms.py) d'abord, puis
notre_application/data/kegg_compounds.tsv s'il existe (voir scripts/completer_noms_kegg.py), sinon l'identifiant KEGG.
"""
import json
import math
import re
import sys
from pathlib import Path

import networkx as nx
import numpy as np

RACINE = Path(__file__).resolve().parent.parent
APP = RACINE / "notre_application"
ENTREE = APP / "static" / "data" / "pmeo_cytoscape.json"
SORTIE = APP / "static" / "data" / "reseau_3d.json"
TSV_NOMS = APP / "data" / "kegg_compounds.tsv"
RAYON = 100.0

sys.path.insert(0, str(RACINE))
from notre_application.services import noms_kegg      # même règle de priorité des noms que le site (2D et 3D identiques)


def charger_noms():
    """Noms des composés : dictionnaire intégré d'abord, puis liste KEGG (voir noms_kegg.fusionner). Pas de téléchargement ici."""
    return noms_kegg.noms_composes(telecharger_si_absent=False)


def disposition_composante(G, graine):
    n = G.number_of_nodes()
    if n == 1:
        return {next(iter(G)): np.zeros(3)}
    pos = nx.spring_layout(G, dim=3, seed=graine, iterations=250 if n > 100 else 120)
    arr = np.array(list(pos.values()))
    arr -= arr.mean(axis=0)
    r = np.linalg.norm(arr, axis=1)
    r98 = np.percentile(r, 98) or 1.0
    if n > 100:                                       # étale le cœur dense : r' = r98 * (r / r98) ** 0.5
        facteur = np.where(r > 0, (r / r98) ** 0.5 / np.where(r > 0, r / r98, 1), 1.0)
        arr = arr * facteur[:, None]
        r98 = np.percentile(np.linalg.norm(arr, axis=1), 98) or 1.0
    arr = arr / r98
    r = np.linalg.norm(arr, axis=1)
    arr = arr / np.maximum(r, 1.0)[:, None] * np.minimum(r, 1.15)[:, None]   # ramène les rares nœuds lointains
    return {k: v for k, v in zip(pos.keys(), arr)}


def disposition(G):
    """Grande composante au centre ; les petites sont réparties sur une sphère autour."""
    comps = sorted(nx.connected_components(G), key=len, reverse=True)
    positions = {}
    for i, comp in enumerate(comps):
        sous = G.subgraph(comp)
        loc = disposition_composante(sous, 42 + i)
        if i == 0:
            echelle, centre = 1.25 * RAYON, np.zeros(3)
        else:                                            # point de la sphère de Fibonacci
            k, m = i - 1, len(comps) - 1
            phi = math.acos(1 - 2 * (k + 0.5) / m)
            theta = math.pi * (1 + 5 ** 0.5) * (k + 0.5)
            centre = 1.9 * RAYON * np.array([math.sin(phi) * math.cos(theta), math.sin(phi) * math.sin(theta), math.cos(phi)])
            echelle = 6 + 3.2 * math.sqrt(len(comp))
        for noeud, p in loc.items():
            positions[noeud] = centre + echelle * p
    return positions


def construire(elements, voies_idx, noms, bip):
    ids = [n["data"]["id"] for n in elements["nodes"]]
    index = {cid: i for i, cid in enumerate(ids)}
    G = nx.Graph()
    G.add_nodes_from(ids)
    for e in elements["edges"]:
        G.add_edge(e["data"]["source"], e["data"]["target"])
    pos = disposition(G)

    noeuds = []
    for n in elements["nodes"]:
        d = n["data"]
        cid = d["id"]
        p = pos[cid]
        item = {
            "id": cid,
            "x": round(float(p[0]), 2), "y": round(float(p[1]), 2), "z": round(float(p[2]), 2),
            "v": sorted(voies_idx[v] for v in d.get("pathways", []) if v in voies_idx),
            "d": int(d.get("degree", 0)),
            "b": round(float(d.get("betweenness", 0.0)), 4),
        }
        if d.get("node_type") == "reaction":
            item["t"] = "r"
            item["g"] = int(d.get("gene_count", len(d.get("genes_pmeo", []))))
            item["ec"] = d.get("ec_ids", [])[:4]
        else:
            nom = noms.get(cid, "")
            if nom:
                item["nom"] = nom
        noeuds.append(item)

    vus, aretes = set(), []
    for e in elements["edges"]:
        d = e["data"]
        i, j = index[d["source"]], index[d["target"]]
        cle = (i, j) if bip else (min(i, j), max(i, j))
        if cle in vus:
            continue
        vus.add(cle)
        aretes.append([i, j] if bip else [i, j, len(d.get("reactions", []))])
    return {"noeuds": noeuds, "aretes": aretes}


def main():
    brut = json.load(open(ENTREE, encoding="utf-8"))
    noms = charger_noms()
    suffixe = re.compile(r"\s*-\s*Paramacrobiotus metropolitanus\s*$")
    voies = [{"id": v["id"], "nom": suffixe.sub("", v["title"])} for v in brut["pathways"]]
    voies_idx = {v["id"]: i for i, v in enumerate(voies)}
    sortie = {
        "organisme": brut["meta"]["organism"],
        "voies": voies,
        "mono": construire(brut["monopartite"], voies_idx, noms, bip=False),
        "bip": construire(brut["bipartite"], voies_idx, noms, bip=True),
    }
    SORTIE.write_text(json.dumps(sortie, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    for nom in ("mono", "bip"):
        s = sortie[nom]
        nommes = sum(1 for n in s["noeuds"] if n.get("nom"))
        print(f"{nom}: {len(s['noeuds'])} nœuds, {len(s['aretes'])} arêtes, {nommes} avec un nom lisible")
    print(f"Écrit : {SORTIE}  ({SORTIE.stat().st_size / 1024:.0f} Ko)")


if __name__ == "__main__":
    main()
