"""Noms des composés KEGG (C00031 -> « D-Glucose ») pour l'affichage des réseaux 2D et 3D.

Source : API REST de KEGG, https://rest.kegg.jp/list/compound (une seule requête, ≈ 20 000 composés).
La liste est téléchargée automatiquement la première fois qu'on en a besoin, puis conservée dans
notre_application/data/kegg_compounds.tsv (le même fichier que celui de scripts/completer_noms_kegg.py).
Sans connexion Internet, on retombe sur le petit dictionnaire intégré (services/noms.py) : rien ne casse.
"""
import json
import os
import tempfile
import threading
import time
import urllib.request
from pathlib import Path

from .noms import NOMS_BASE

APP = Path(__file__).resolve().parent.parent
TSV = APP / "data" / "kegg_compounds.tsv"
RESEAU_2D = APP / "static" / "data" / "pmeo_cytoscape_2d.json"
URL_KEGG = "https://rest.kegg.jp/list/compound"
LONGUEUR_LABEL = 24            # même troncature que le fichier du réseau 2D (le nom complet reste dans « full_name »)

_verrou = threading.Lock()
_etat = {"noms": None, "signature": None, "echec": 0.0, "reseau2d": None, "ids": None, "signature_reseau": None}


def _mtime(chemin):
    """Date de dernière modification d'un fichier (None s'il n'existe pas) : sert à détecter qu'il a été remplacé."""
    try:
        return chemin.stat().st_mtime_ns
    except OSError:
        return None


def telecharger(timeout=40):
    """Télécharge la liste des composés KEGG dans TSV. Renvoie True si le fichier est utilisable."""
    try:
        requete = urllib.request.Request(URL_KEGG, headers={"User-Agent": "tardigrade-biological-mapping"})
        with urllib.request.urlopen(requete, timeout=timeout) as r:
            texte = r.read().decode("utf-8")
    except Exception:
        return False
    if texte.count("\n") < 1000:                       # réponse vide ou tronquée : on ne remplace rien
        return False
    TSV.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=str(TSV.parent), suffix=".tmp")
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        f.write(texte)
    os.replace(tmp, TSV)                               # écriture atomique
    return True


def _lire_tsv():
    noms = {}
    for ligne in TSV.read_text(encoding="utf-8").splitlines():
        if "\t" not in ligne:
            continue
        cid, liste = ligne.split("\t", 1)
        nom = liste.split(";")[0].strip()              # KEGG donne « Nom; synonyme; synonyme » : on garde le premier
        if nom:
            noms[cid.replace("cpd:", "").strip()] = nom
    return noms


def fusionner(noms_kegg, noms_base=NOMS_BASE):
    """RÈGLE UNIQUE de priorité des noms, utilisée partout (réseau 2D, réseau 3D, scripts) :
    1) le dictionnaire intégré NOMS_BASE (noms courts et soignés : « Pyruvate », « ATP »...), 2) la liste KEGG."""
    noms = dict(noms_kegg)
    noms.update(noms_base)
    return noms


def noms_composes(telecharger_si_absent=True):
    """Dictionnaire {C00031: 'D-Glucose', ...}. Télécharge la liste KEGG si elle manque (sauf telecharger_si_absent=False).
    Le résultat est gardé en mémoire et relu seulement si le fichier kegg_compounds.tsv change."""
    with _verrou:
        if telecharger_si_absent and not TSV.exists() and time.time() - _etat["echec"] > 600:    # après un échec, on réessaie au bout de 10 min
            if not telecharger():
                _etat["echec"] = time.time()
        signature = _mtime(TSV)
        if _etat["noms"] is None or signature != _etat["signature"]:
            _etat.update(noms=fusionner(_lire_tsv() if signature else {}), signature=signature, reseau2d=None)
        return _etat["noms"]


def _verifier_reseau():
    """Vide les caches liés au réseau 2D si le fichier pmeo_cytoscape_2d.json a été remplacé (sans redémarrer le serveur)."""
    signature = _mtime(RESEAU_2D)
    if signature != _etat["signature_reseau"]:
        _etat.update(reseau2d=None, ids=None, signature_reseau=signature)


def reseau_2d_avec_noms():
    """Contenu JSON du réseau 2D de l'équipe, dont les identifiants « C00xxx » sont remplacés par leur nom.
    Le fichier sur disque n'est pas modifié ; seuls « label » et « full_name » des métabolites sans nom sont complétés."""
    noms = noms_composes()
    with _verrou:
        _verifier_reseau()
        if _etat["reseau2d"] is None:
            brut = json.loads(RESEAU_2D.read_text(encoding="utf-8"))
            for partie in ("bipartite", "monopartite"):
                for n in brut[partie]["nodes"]:
                    d = n["data"]
                    if d.get("node_type") != "metabolite":
                        continue
                    nom = noms.get(d["id"])
                    if nom and str(d.get("label", "")).strip() in ("", "nan", d["id"]):
                        d["label"] = nom[:LONGUEUR_LABEL]
                        d["full_name"] = nom
            _etat["reseau2d"] = json.dumps(brut, ensure_ascii=False, separators=(",", ":"))
        return _etat["reseau2d"]


def noms_du_reseau():
    """Noms (C00xxx -> nom) des seuls métabolites du réseau : léger, destiné à la vue 3D."""
    noms = noms_composes()
    with _verrou:
        _verifier_reseau()
        if _etat.get("ids") is None:
            brut = json.loads(RESEAU_2D.read_text(encoding="utf-8"))
            _etat["ids"] = {n["data"]["id"] for n in brut["monopartite"]["nodes"] if n["data"].get("node_type") == "metabolite"}
    return {i: noms[i] for i in _etat["ids"] if i in noms}
