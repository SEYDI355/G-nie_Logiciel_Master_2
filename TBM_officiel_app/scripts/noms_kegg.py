"""Utilitaire hors-ligne autonome de téléchargement et de résolution des noms KEGG.

Télécharge la table des composés KEGG (C00031 -> D-Glucose) dans kegg_compounds.tsv
et fournit les noms lisibles aux scripts de préparation (completer_noms_kegg.py, preparer_reseau_3d.py).
"""

import os
import tempfile
import urllib.request
from pathlib import Path

RACINE_PROJET = Path(__file__).resolve().parent.parent
FICHIER_COMPOSES_KEGG = RACINE_PROJET / "notre_application" / "data" / "kegg_compounds.tsv"
RESEAU_CYTOSCAPE_JSON = RACINE_PROJET / "notre_application" / "static" / "data" / "pmeo_cytoscape.json"
RESEAU_3D_JSON = RACINE_PROJET / "notre_application" / "static" / "data" / "reseau_3d.json"

KEGG_URL_COMPOSES = "https://rest.kegg.jp/list/compound"
KEGG_USER_AGENT = "tardigrade-biological-mapping"
KEGG_DELAI_SECONDES = 40
KEGG_CACHE_MIN_LIGNES = 1000


def telecharger(timeout=KEGG_DELAI_SECONDES):
    """Télécharge la liste des composés KEGG dans FICHIER_COMPOSES_KEGG."""
    try:
        requete = urllib.request.Request(KEGG_URL_COMPOSES, headers={"User-Agent": KEGG_USER_AGENT})
        with urllib.request.urlopen(requete, timeout=timeout) as r:
            texte = r.read().decode("utf-8")
    except Exception:
        return False
    if texte.count("\n") < KEGG_CACHE_MIN_LIGNES:
        return False
    FICHIER_COMPOSES_KEGG.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=str(FICHIER_COMPOSES_KEGG.parent), suffix=".tmp")
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        f.write(texte)
    os.replace(tmp, FICHIER_COMPOSES_KEGG)
    return True


def _lire_tsv():
    if not FICHIER_COMPOSES_KEGG.exists():
        return {}
    noms = {}
    for ligne in FICHIER_COMPOSES_KEGG.read_text(encoding="utf-8").splitlines():
        if "\t" not in ligne:
            continue
        cid, liste = ligne.split("\t", 1)
        nom = liste.split(";")[0].strip()
        if nom:
            noms[cid.replace("cpd:", "").strip()] = nom
    return noms


def fusionner(noms_kegg, noms_base=None):
    """Fusionne la liste KEGG avec un dictionnaire prioritaire optionnel."""
    noms = dict(noms_kegg)
    if noms_base:
        noms.update(noms_base)
    return noms


def noms_composes(telecharger_si_absent=False):
    """Retourne le dictionnaire {C00031: 'D-Glucose', ...} depuis le TSV local."""
    if telecharger_si_absent and not FICHIER_COMPOSES_KEGG.exists():
        telecharger()
    return fusionner(_lire_tsv())
