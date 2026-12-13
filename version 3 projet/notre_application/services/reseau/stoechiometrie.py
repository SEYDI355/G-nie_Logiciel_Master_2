"""Construction et export CSV de la matrice de stœchiométrie (Métabolites × Réactions).

Pour les voies affichées en 2D, indique pour chaque couple (métabolite, réaction) :
-1 si le métabolite est consommé, +1 s'il est produit, 0 sinon, ainsi que son statut interne/externe.
"""

from __future__ import annotations

import csv
import io

from django.utils.translation import gettext as _

from ...config import SEPARATEUR_EXPORT_CSV
from .curation import construire_graphe_cure


def construire_matrice_stoechiometrie(
    ids_voies: list[str] | None = None,
    inclure_cofacteurs: bool = True,
) -> tuple[list[dict], list[dict], dict[tuple[str, str], int]]:
    """Construit la matrice de stœchiométrie (-1 substrat, +1 produit, 0 sinon) depuis le graphe biparti curé."""
    graphe = construire_graphe_cure()
    bip = graphe.get("bipartite", {"nodes": [], "edges": []})
    toutes = not ids_voies or "ALL" in ids_voies
    ensemble_voies = set(ids_voies or [])

    noeuds_par_id = {n["data"]["id"]: n["data"] for n in bip["nodes"]}
    ids_cofacteurs = {
        nid for nid, d in noeuds_par_id.items()
        if d.get("node_type") == "metabolite" and d.get("is_currency")
    }

    ids_rxn: set[str] = set()
    ids_met: set[str] = set()
    matrice: dict[tuple[str, str], int] = {}

    for e in bip["edges"]:
        d = e["data"]
        if not toutes and not (set(d.get("pathways", [])) & ensemble_voies):
            continue
        src, cible = d["source"], d["target"]
        if not inclure_cofacteurs and (src in ids_cofacteurs or cible in ids_cofacteurs):
            continue
        d_src = noeuds_par_id.get(src, {})
        d_cible = noeuds_par_id.get(cible, {})

        # Cas standard biparti : métabolite -> réaction (substrat = -1) ou réaction -> métabolite (produit = +1)
        if d_src.get("node_type") == "metabolite" and d_cible.get("node_type") == "reaction":
            ids_met.add(src)
            ids_rxn.add(cible)
            matrice[(src, cible)] = matrice.get((src, cible), 0) - 1
        elif d_src.get("node_type") == "reaction" and d_cible.get("node_type") == "metabolite":
            ids_rxn.add(src)
            ids_met.add(cible)
            matrice[(cible, src)] = matrice.get((cible, src), 0) + 1
        # Cas d'une arête directe curée (métabolite -> métabolite)
        elif d_src.get("node_type") == "metabolite" and d_cible.get("node_type") == "metabolite":
            rid = d.get("role") or d["id"]
            ids_met.update((src, cible))
            ids_rxn.add(rid)
            matrice[(src, rid)] = matrice.get((src, rid), 0) - 1
            matrice[(cible, rid)] = matrice.get((cible, rid), 0) + 1

    metabolites = sorted(
        (
            {
                "id": mid,
                "name": noeuds_par_id.get(mid, {}).get("full_name") or noeuds_par_id.get(mid, {}).get("label") or mid,
            }
            for mid in ids_met
        ),
        key=lambda m: m["id"],
    )
    reactions = sorted(
        (
            {
                "id": rid,
                "reversible": bool(noeuds_par_id.get(rid, {}).get("reversible", False)),
            }
            for rid in ids_rxn
        ),
        key=lambda r: r["id"],
    )
    return metabolites, reactions, matrice


def exporter_stoechiometrie_csv(ids_voies: list[str] | None = None, inclure_cofacteurs: bool = True) -> str:
    """Sérialise la matrice de stœchiométrie en CSV (ouvrable dans Excel, Python, EFMtool)."""
    metabolites, reactions, matrice = construire_matrice_stoechiometrie(ids_voies, inclure_cofacteurs=inclure_cofacteurs)
    tampon = io.StringIO()
    ecrivain = csv.writer(tampon, delimiter=SEPARATEUR_EXPORT_CSV)

    entetes_rxn = [f"{r['id']} (rev)" if r["reversible"] else r["id"] for r in reactions]
    ecrivain.writerow([_("ID KEGG"), _("Métabolite"), _("Statut (interne/externe)")] + entetes_rxn)

    for m in metabolites:
        vals = [matrice.get((m["id"], r["id"]), 0) for r in reactions]
        a_entree = any(v > 0 for v in vals)
        a_sortie = any(v < 0 for v in vals)
        if a_entree and a_sortie:
            statut = _("interne")
        elif a_sortie:
            statut = _("externe (entrée)")
        else:
            statut = _("externe (sortie)")
        ecrivain.writerow([m["id"], m["name"], statut] + vals)

    return tampon.getvalue()
