"""Correspondance entre les noms de métabolites d'un CSV et leurs identifiants KEGG (ex. C00031).

Cherche d'abord si l'identifiant KEGG est déjà fourni, sinon normalise le nom du métabolite
et le compare au dictionnaire de synonymes et au cache local kegg_compounds.tsv.
"""

from __future__ import annotations

import math
import re
from pathlib import Path
from typing import Iterable

from ...config import DOSSIER_PROJET, FICHIER_COMPOSES_KEGG, KEGG_CACHE_MIN_OCTETS

REGEX_ID_KEGG = re.compile(r"^(?:cpd:)?(C\d{5})$", re.IGNORECASE)

NOMS_BASE: dict[str, str] = {
    "C00002": "ATP",
    "C00003": "NAD+",
    "C00004": "NADH",
    "C00005": "NADPH",
    "C00006": "NADP+",
    "C00008": "ADP",
    "C00020": "AMP",
    "C00022": "Pyruvate",
    "C00025": "Glutamate",
    "C00026": "2-oxoglutarate",
    "C00029": "UDP-glucose",
    "C00031": "Glucose",
    "C00036": "Oxaloacetate",
    "C00037": "Glycine",
    "C00041": "Alanine",
    "C00042": "Succinate",
    "C00044": "GTP",
    "C00047": "Lysine",
    "C00049": "Aspartate",
    "C00051": "Glutathione",
    "C00064": "Glutamine",
    "C00065": "Serine",
    "C00072": "Ascorbate",
    "C00074": "Phosphoenolpyruvate",
    "C00075": "UTP",
    "C00078": "Tryptophan",
    "C00085": "Fructose-6-phosphate",
    "C00089": "Sucrose",
    "C00092": "Glucose-6-phosphate",
    "C00093": "Glycerol-3-phosphate",
    "C00097": "Cysteine",
    "C00103": "Glucose-1-phosphate",
    "C00111": "Glycerone phosphate",
    "C00114": "Choline",
    "C00116": "Glycerol",
    "C00117": "Ribose-5-phosphate",
    "C00122": "Fumarate",
    "C00123": "Leucine",
    "C00127": "Glutathione disulfide",
    "C00148": "Proline",
    "C00149": "Malate",
    "C00158": "Citrate",
    "C00183": "Valine",
    "C00186": "Lactate",
    "C00197": "3-phosphoglycerate",
    "C00208": "Maltose",
    "C00212": "Adenosine",
    "C00249": "Palmitate",
    "C00279": "Erythrose-4-phosphate",
    "C00294": "Inosine",
    "C00299": "Uridine",
    "C00328": "Kynurenine",
    "C00345": "6-phosphogluconate",
    "C00354": "Fructose-1,6-bisphosphate",
    "C00588": "Phosphocholine",
    "C00689": "Trehalose-6-phosphate",
    "C00712": "Oleate",
    "C01083": "Trehalose",
    "C01159": "2,3-Bisphosphoglycerate",
    "C05382": "Sedoheptulose-7-phosphate",
}

# Synonymes additionnels (le dictionnaire principal est dérivé de NOMS_BASE).
_SYNONYMES_SUPPLEMENTAIRES: dict[str, str] = {
    "2,3-dpg": "C01159",
    "alpha,alpha-trehalose": "C01083",
    "trehalose 6-phosphate": "C00689",
    "d-glucose": "C00031",
    "d-glucose 6-phosphate": "C00092",
    "d-fructose 6-phosphate": "C00085",
    "3-phospho-d-glycerate": "C00197",
    "d-fructose 1,6-bisphosphate": "C00354",
    "dihydroxyacetone phosphate": "C00111",
    "alpha-ketoglutarate": "C00026",
    "d-ribose 5-phosphate": "C00117",
    "sedoheptulose 7-phosphate": "C05382",
    "6-phospho-d-gluconate": "C00345",
    "d-erythrose 4-phosphate": "C00279",
    "gsh": "C00051",
    "gssg": "C00127",
    "choline phosphate": "C00588",
    "sn-glycerol 3-phosphate": "C00093",
}

SYNONYMES_BASE: dict[str, str] = {
    **{nom.lower(): cid for cid, nom in NOMS_BASE.items()},
    **_SYNONYMES_SUPPLEMENTAIRES,
}

_CACHE_SYNONYMES: dict[str, object] = {"cle": None, "valeur": None}


def normaliser_nom(nom: object) -> str:
    """Nettoie un nom de métabolite (minuscules, espaces normalisés)."""
    return re.sub(r"\s+", " ", str(nom).strip().lower())


def variantes_nom(nom: object) -> list[str]:
    """Génère les variantes courantes d'un nom (préfixes D-/L-, terminaison -ate/-ic acid)."""
    n = normaliser_nom(nom)
    variantes = [n, f"l-{n}", f"d-{n}"]
    if n.endswith("ate"):
        variantes.append(n[:-3] + "ic acid")
    return variantes


def charger_cache_kegg(chemins_cache: Iterable[Path] | None = None) -> dict[str, list[str]]:
    """Charge et met en cache le fichier kegg_compounds.tsv s'il est présent sur le disque."""
    if chemins_cache is None:
        chemins_cache = [FICHIER_COMPOSES_KEGG, DOSSIER_PROJET / "kegg_compounds.tsv"]

    chemins = list(chemins_cache)
    utilise = next((p for p in chemins if p.exists() and p.stat().st_size > KEGG_CACHE_MIN_OCTETS), None)
    cle = (str(utilise), utilise.stat().st_mtime_ns, utilise.stat().st_size) if utilise else None
    if _CACHE_SYNONYMES["valeur"] is not None and _CACHE_SYNONYMES["cle"] == cle:
        return _CACHE_SYNONYMES["valeur"]  # type: ignore[return-value]

    synonymes: dict[str, list[str]] = {k: [cid] for k, cid in SYNONYMES_BASE.items()}

    if utilise is not None:
        with open(utilise, encoding="utf-8") as fh:
            for ligne in fh:
                if "\t" not in ligne:
                    continue
                cid_brut, noms = ligne.split("\t", 1)
                cid = cid_brut.replace("cpd:", "").strip()
                for alias in noms.split(";"):
                    cle_nom = normaliser_nom(alias)
                    if not cle_nom:
                        continue
                    ids = synonymes.setdefault(cle_nom, [])
                    if cid not in ids:
                        ids.append(cid)

    _CACHE_SYNONYMES.update(cle=cle, valeur=synonymes)
    return synonymes


def trouver_id_kegg(nom: object, synonymes: dict[str, list[str]], id_explicite: object = None) -> tuple[str, str]:
    """Associe un nom ou identifiant de métabolite vers un ID KEGG Cxxxxx et son statut."""
    for candidat in (id_explicite, nom):
        if candidat is None or (isinstance(candidat, float) and math.isnan(candidat)):
            continue
        match = REGEX_ID_KEGG.match(str(candidat).strip())
        if match:
            return match.group(1).upper(), "direct"

    cle = normaliser_nom(nom)
    if not cle:
        return "", "non trouvé"
    if cle in SYNONYMES_BASE:
        return SYNONYMES_BASE[cle], "manuel"
    if " + " in str(nom):
        return "", "plusieurs composés"

    for i, variante in enumerate(variantes_nom(nom)):
        ids = synonymes.get(variante)
        if ids:
            if len(ids) > 1:
                return ";".join(ids), "ambigu"
            return ids[0], ("exact" if i == 0 else "approché")

    return "", "non trouvé"
