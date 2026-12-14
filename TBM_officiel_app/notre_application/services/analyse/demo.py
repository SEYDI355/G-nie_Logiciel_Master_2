"""Chargement automatique du jeu de données synthétiques par défaut (notre_application/data/synthetic/).

Garantit qu'un jeu prêt à explorer (hydraté vs anhydrobiose, cryobiose, osmobiose et anoxybiose)
existe toujours en base et le recrée ou le met à jour depuis les CSV de référence si besoin.
"""

from django.core.files.base import ContentFile
from django.utils.translation import gettext as _

from ...config import (
    ANCIENS_NOMS_JEU_SYNTHETIQUE,
    DOSSIER_JEU_SYNTHETIQUE,
    FICHIER_MATRICE_SYNTHETIQUE,
    FICHIER_META_SYNTHETIQUE,
    NOM_JEU_SYNTHETIQUE,
)
from ...models import Dataset
from .statistiques import analyser_et_enregistrer_jeu


def _remplacer_fichiers_synthetiques(ds, mat_src, meta_src):
    """Met à jour les deux fichiers CSV du jeu synthétique et recalcule ses mesures."""
    if ds.matrix_file:
        ds.matrix_file.delete(save=False)
    if ds.metadata_file:
        ds.metadata_file.delete(save=False)
    ds.name = NOM_JEU_SYNTHETIQUE
    ds.description = _(
        "Jeu de données synthétiques par défaut : hydraté (référence) face aux 4 cryptobioses "
        "(anhydrobiose, cryobiose, osmobiose, anoxybiose)."
    )
    ds.matrix_file.save(FICHIER_MATRICE_SYNTHETIQUE, ContentFile(mat_src.read_bytes()), save=False)
    ds.metadata_file.save(FICHIER_META_SYNTHETIQUE, ContentFile(meta_src.read_bytes()), save=False)
    ds.save()
    analyser_et_enregistrer_jeu(ds)
    return ds


def garantir_jeu_synthetique():
    """Garantit la présence en base du jeu synthétique multi-conditions (recréé/actualisé si besoin)."""
    mat_src = DOSSIER_JEU_SYNTHETIQUE / FICHIER_MATRICE_SYNTHETIQUE
    meta_src = DOSSIER_JEU_SYNTHETIQUE / FICHIER_META_SYNTHETIQUE

    existant = Dataset.objects.filter(name=NOM_JEU_SYNTHETIQUE).first()
    if existant is not None:
        if not existant.measurements.exists():
            analyser_et_enregistrer_jeu(existant)
        return existant

    ancien = Dataset.objects.filter(name__in=ANCIENS_NOMS_JEU_SYNTHETIQUE).first()
    if ancien is not None and mat_src.exists() and meta_src.exists():
        return _remplacer_fichiers_synthetiques(ancien, mat_src, meta_src)

    if not mat_src.exists() or not meta_src.exists():
        return None

    return _remplacer_fichiers_synthetiques(Dataset(), mat_src, meta_src)
