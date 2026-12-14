import json
import os

import networkx as nx
from networkx.readwrite import json_graph

from construction_graphe import (
    APP_DIR,
    DATA_DIR,
    KGML_DIR,
    charger_tables_correspondance,
    construire_graphe_biparti,
)

def calculer_metriques_topologie(G):
    """Calcule les métriques NetworkX en excluant les cofacteurs pour éviter les faux hubs."""
    non_currency_nodes = [
        n for n, d in G.nodes(data=True)
        if not (d.get("node_type") == "metabolite" and d.get("is_currency"))
    ]
    G_clean = G.subgraph(non_currency_nodes)

    deg = dict(G_clean.degree())
    in_deg = dict(G_clean.in_degree())
    out_deg = dict(G_clean.out_degree())

    # Centralité d'intermédiarité (échantillonnée si graphe très grand pour rester rapide)
    k_sample = min(250, G_clean.number_of_nodes()) if G_clean.number_of_nodes() > 250 else None
    betw = nx.betweenness_centrality(G_clean, k=k_sample, normalized=True, seed=42)

    for n in G.nodes():
        G.nodes[n]["degree"] = int(deg.get(n, G.degree(n)))
        G.nodes[n]["in_degree"] = int(in_deg.get(n, G.in_degree(n)))
        G.nodes[n]["out_degree"] = int(out_deg.get(n, G.out_degree(n)))
        G.nodes[n]["betweenness"] = round(float(betw.get(n, 0.0)), 6)


def projeter_monoparti(G_bip):
    """Projette le graphe biparti en graphe monoparti (Métabolites -> Métabolites) sans cofacteurs."""
    G_mono = nx.DiGraph()

    # Copier tous les nœuds métabolites non-cofacteurs
    for n, d in G_bip.nodes(data=True):
        if d.get("node_type") == "metabolite" and not d.get("is_currency"):
            G_mono.add_node(n, **{k: (set(v) if isinstance(v, set) else v) for k, v in d.items()})

    # Relier chaque substrat principal à chaque produit principal via le nœud réaction
    for r, rd in G_bip.nodes(data=True):
        if rd.get("node_type") != "reaction":
            continue
        subs = [u for u in G_bip.predecessors(r) if u in G_mono]
        prods = [v for v in G_bip.successors(r) if v in G_mono]
        is_rev = bool(rd.get("reversible", False))
        pws = set(rd.get("pathways", set()))
        ev = rd.get("evidence_source", "KEGG_reference")
        genes = set(rd.get("genes_pmeo", set()))

        for s in subs:
            for p in prods:
                if s == p:
                    continue
                if G_mono.has_edge(s, p):
                    e = G_mono[s][p]
                    e["reactions"].add(r)
                    e["genes_pmeo"].update(genes)
                    e["pathways"].update(pws)
                    e["reversible"] = e["reversible"] or is_rev
                    if ev == "KEGG_pmeo":
                        e["evidence_source"] = "KEGG_pmeo"
                else:
                    G_mono.add_edge(
                        s, p,
                        reactions={r},
                        genes_pmeo=set(genes),
                        pathways=set(pws),
                        reversible=is_rev,
                        evidence_source=ev,
                    )

    G_mono.remove_nodes_from(list(nx.isolates(G_mono)))
    return G_mono


def nettoyer_graphe_json(G):
    """Convertit les sets en listes triées pour que nx.cytoscape_data() soit 100 % sérialisable en JSON."""
    G_copy = G.copy()
    for n, d in G_copy.nodes(data=True):
        for k, v in list(d.items()):
            if isinstance(v, set):
                d[k] = sorted(v)
        if d.get("node_type") == "reaction":
            d["gene_count"] = len(d.get("genes_pmeo", []))
    for u, v, d in G_copy.edges(data=True):
        for k, val in list(d.items()):
            if isinstance(val, set):
                d[k] = sorted(val)
    return G_copy


def convertir_elements_cytoscape(G, prefix):
    """Utilise la fonction native nx.cytoscape_data(G) et nettoie les IDs d'arêtes."""
    cy = json_graph.cytoscape_data(nettoyer_graphe_json(G))
    for i, edge in enumerate(cy["elements"]["edges"]):
        edge["data"]["id"] = f"{prefix}_e_{i}"
    return cy["elements"]


# --- EXÉCUTION DU PIPELINE ---
if __name__ == "__main__":
    cpd_names, gene_to_ko, gene_to_ec, pw_titles, quant_data = charger_tables_correspondance(DATA_DIR)

    # 1. Construction de l'objet NetworkX biparti (source de vérité)
    G_bip, pathway_catalog = construire_graphe_biparti(KGML_DIR, cpd_names, gene_to_ko, gene_to_ec, pw_titles, quant_data)

    # 2. Enrichissement topologique par NetworkX
    calculer_metriques_topologie(G_bip)

    # 3. Projection monopartite par NetworkX (Métabolites uniquement, sans cofacteurs)
    G_mono = projeter_monoparti(G_bip)

    print(f"NetworkX Biparti   : {G_bip.number_of_nodes()} nœuds, {G_bip.number_of_edges()} arêtes")
    print(f"NetworkX Monoparti : {G_mono.number_of_nodes()} métabolites, {G_mono.number_of_edges()} arêtes")

    # 4. Export JSON natif Cytoscape.js via NetworkX
    payload = {
        "meta": {
            "organism": "Paramacrobiotus metropolitanus (pmeo)",
            "bipartite_nodes": G_bip.number_of_nodes(),
            "bipartite_edges": G_bip.number_of_edges(),
            "monopartite_nodes": G_mono.number_of_nodes(),
            "monopartite_edges": G_mono.number_of_edges(),
        },
        "pathways": [{"id": k, "title": v} for k, v in sorted(pathway_catalog.items())],
        "bipartite": convertir_elements_cytoscape(G_bip, "bip"),
        "monopartite": convertir_elements_cytoscape(G_mono, "mono"),
    }

    out_json = os.path.join(APP_DIR, "pmeo_cytoscape.json")
    with open(out_json, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False)

    print(f"JSON Cytoscape.js exporté avec succès : {out_json}")