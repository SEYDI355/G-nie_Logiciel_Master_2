"""Lecture et vérification des fichiers CSV importés par les utilisateurs.

Détecte automatiquement l'encodage (UTF-8 ou format Excel/Windows) et le séparateur
(virgule, point-virgule ou tabulation), puis vérifie que le fichier est valide et non vide.
"""

import codecs
import csv

from django.utils.translation import gettext as _

from ...config import (
    CSV_COLONNES_MIN,
    CSV_ENCODAGE_SECOURS,
    CSV_ENCODAGE_UTF8,
    CSV_SEPARATEURS,
    CSV_TAILLE_MAX,
)


def detecter(octets):
    """Devine (encodage, séparateur, texte) d'après le début d'un fichier."""
    try:
        texte = codecs.getincrementaldecoder(CSV_ENCODAGE_UTF8)().decode(octets, final=False)
        encodage = CSV_ENCODAGE_UTF8
    except UnicodeDecodeError:
        encodage = CSV_ENCODAGE_SECOURS
        texte = codecs.getincrementaldecoder(encodage)(errors="replace").decode(octets, final=False)
    premiere = next((l for l in texte.splitlines() if l.strip()), "")
    separateur = max(CSV_SEPARATEURS, key=lambda s: premiere.count(s))
    if premiere.count(separateur) == 0:
        separateur = ","
    return encodage, separateur, texte


def verifier(nom, taille, debut, colonnes_min=CSV_COLONNES_MIN):
    """Lève ValueError si le fichier n'est pas un CSV exploitable."""
    if not nom.lower().endswith(".csv"):
        raise ValueError(_("Le fichier doit avoir l’extension .csv."))
    if taille == 0:
        raise ValueError(_("Le fichier est vide."))
    if taille > CSV_TAILLE_MAX:
        raise ValueError(_("Le fichier dépasse %d Mo.") % (CSV_TAILLE_MAX // (1024 * 1024)))
    if b"\x00" in debut:
        raise ValueError(_("Ce fichier ne semble pas être un fichier texte CSV."))
    _, separateur, texte = detecter(debut)
    lignes = [l for l in texte.splitlines() if l.strip()]
    if len(lignes) < 2:
        raise ValueError(_("Le fichier doit contenir une ligne d’en-tête et au moins une ligne de données."))
    if len(next(csv.reader([lignes[0]], delimiter=separateur))) < colonnes_min:
        raise ValueError(_("Le fichier doit avoir au moins %d colonnes (séparées par ; , ou une tabulation).") % colonnes_min)
