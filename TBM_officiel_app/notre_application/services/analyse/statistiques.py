"""Analyse statistique d'un jeu de données métabolomiques.

Lit les deux CSV d'un Dataset, détecte la condition de référence (ex. hydraté), puis calcule
pour chaque métabolite et chaque condition : le log2 Fold Change, la p-value (test t de Welch),
la p-value corrigée (Benjamini-Hochberg) et l'identifiant KEGG avant de tout sauver en base.
"""

from __future__ import annotations

import math

import numpy as np
import pandas as pd
from django.db import transaction
from django.utils.translation import gettext as _
from scipy import stats

from ...config import (
    COL_CONDITION,
    COL_ECHANTILLON,
    COL_VOIE,
    COLS_KEGG,
    COLS_METABOLITE,
    CONDITIONS_CONTROLE,
    CSV_OCTETS_APERCU,
    MIN_REPLICATS,
    SEUIL_LFC,
    SEUIL_P,
)
from ...models import Dataset, MetaboliteMeasurement
from .csv_io import detecter
from .kegg_mapping import charger_cache_kegg, trouver_id_kegg


def _flottant_propre(val: object) -> float | None:
    """Convertit un float numpy/pandas en float Python valide JSON (None si NaN/Inf)."""
    if val is None:
        return None
    try:
        nombre = float(val)
    except (TypeError, ValueError):
        return None
    return nombre if math.isfinite(nombre) else None


def en_serie_numerique(serie: pd.Series) -> pd.Series:
    """Convertit une colonne en nombres : 'N.D.' -> NaN, '9,8' -> 9.8."""
    texte = serie.astype(str).str.strip().str.replace(",", ".", regex=False)
    return pd.to_numeric(texte, errors="coerce")


def corriger_benjamini_hochberg(pvalues: pd.Series) -> pd.Series:
    """Calcule les p-values ajustées (FDR) par la méthode de Benjamini-Hochberg."""
    p = pd.Series(pvalues, dtype=float)
    valides = p.dropna().sort_values()
    n = len(valides)
    if n == 0:
        return p
    ajustees = valides * n / np.arange(1, n + 1)
    ajustees = ajustees[::-1].cummin()[::-1].clip(upper=1)
    return ajustees.reindex(p.index)


def _lire_tableau(chemin: str) -> pd.DataFrame:
    """Lit un CSV/TSV en détectant automatiquement l'encodage et le séparateur."""
    with open(chemin, "rb") as fh:
        encodage, separateur, _ = detecter(fh.read(CSV_OCTETS_APERCU))
    return pd.read_csv(chemin, sep=separateur, encoding=encodage)


def lire_tables_jeu(
    chemin_matrice: str,
    chemin_meta: str,
) -> tuple[pd.DataFrame, dict[str, list[str]], dict[str, str], dict[str, str]]:
    """Charge et prépare les tables (matrice + conditions) d'un jeu de données CSV."""
    df_meta = _lire_tableau(chemin_meta)
    cols_meta = {c.strip().lower(): c for c in df_meta.columns}
    if COL_ECHANTILLON not in cols_meta or COL_CONDITION not in cols_meta:
        raise ValueError(
            _("Le fichier de métadonnées doit contenir les colonnes '%(sample)s' et '%(cond)s'.")
            % {"sample": COL_ECHANTILLON, "cond": COL_CONDITION}
        )

    col_ech = cols_meta[COL_ECHANTILLON]
    col_cond = cols_meta[COL_CONDITION]

    conditions: dict[str, list[str]] = {}
    for _, ligne in df_meta.iterrows():
        ech = str(ligne[col_ech]).strip()
        cond = str(ligne[col_cond]).strip()
        if ech and cond and ech.lower() != "nan" and cond.lower() != "nan":
            conditions.setdefault(cond, []).append(ech)

    if len(conditions) < 2:
        raise ValueError(_("Au moins deux conditions distinctes sont requises dans les métadonnées."))

    df_mat = _lire_tableau(chemin_matrice)
    cols_mat = {c.strip().lower(): c for c in df_mat.columns}
    col_met = next((cols_mat[c] for c in COLS_METABOLITE if c in cols_mat), df_mat.columns[0])
    col_voie = cols_mat.get(COL_VOIE)
    col_kegg = next((cols_mat[c] for c in COLS_KEGG if c in cols_mat), None)
    if col_kegg == col_met:
        col_kegg = None

    df_mat[col_met] = df_mat[col_met].astype(str).str.strip()
    df_mat = df_mat[~df_mat[col_met].isin(["", "nan", "None"])].drop_duplicates(col_met)

    tous_echs = [s for cols in conditions.values() for s in cols]
    absents = [s for s in tous_echs if s not in df_mat.columns]
    if absents:
        raise ValueError(_("Échantillons absents de la matrice : %s") % ", ".join(absents[:5]))

    conditions = {cond: [s for s in cols if s in df_mat.columns] for cond, cols in conditions.items()}
    indexe = df_mat.set_index(col_met)
    voies = indexe[col_voie].fillna("").astype(str).str.strip().to_dict() if col_voie else {}
    ids_explicites = indexe[col_kegg].fillna("").astype(str).str.strip().to_dict() if col_kegg else {}
    valeurs = indexe[tous_echs].apply(en_serie_numerique)
    return valeurs, conditions, voies, ids_explicites


def choisir_condition_controle(conditions: dict[str, list[str]]) -> str:
    """Choisit la condition de référence (control / actif / hydraté en priorité)."""
    par_minuscule = {c.lower(): c for c in conditions}
    for candidat in CONDITIONS_CONTROLE:
        if candidat in par_minuscule:
            return par_minuscule[candidat]
    return next(iter(conditions))


def _calculer_une_condition(
    dataset: Dataset,
    valeurs: pd.DataFrame,
    vals_log2: pd.DataFrame,
    nom_ctrl: str,
    cols_ctrl: list[str],
    nom_cond: str,
    cols_cond: list[str],
    voies: dict[str, str],
    ids_explicites: dict[str, str],
    synonymes: dict[str, list[str]],
    ctrl_ok: pd.Series,
    min_replicats: int,
) -> list[MetaboliteMeasurement]:
    """Calcule les statistiques (log2FC, Welch, BH) et le mapping KEGG pour une condition."""
    garder = ctrl_ok & (vals_log2[cols_cond].notna().sum(axis=1) >= min_replicats)
    if not garder.any():
        return []

    sous_brut = valeurs[garder]
    sous_log = vals_log2[garder]

    moy_ctrl = sous_brut[cols_ctrl].mean(axis=1)
    moy_cond = sous_brut[cols_cond].mean(axis=1)
    with np.errstate(divide="ignore", invalid="ignore"):
        serie_lfc = np.log2(moy_cond / moy_ctrl)

    test = stats.ttest_ind(
        sous_log[cols_cond].to_numpy(),
        sous_log[cols_ctrl].to_numpy(),
        axis=1,
        equal_var=False,
        nan_policy="omit",
    )
    pvals = pd.Series(np.asarray(test.pvalue, dtype=float), index=sous_log.index)
    padj = corriger_benjamini_hochberg(pvals)

    lignes: list[MetaboliteMeasurement] = []
    for nom_met in sous_log.index:
        cid, statut = trouver_id_kegg(nom_met, synonymes, ids_explicites.get(nom_met))
        lfc = _flottant_propre(serie_lfc.loc[nom_met])
        pv = _flottant_propre(pvals.loc[nom_met])
        bh = _flottant_propre(padj.loc[nom_met])

        if pv is not None and lfc is not None and pv < SEUIL_P and abs(lfc) > SEUIL_LFC:
            sig = "hausse" if lfc > 0 else "baisse"
        else:
            sig = "ns"

        lignes.append(
            MetaboliteMeasurement(
                dataset=dataset,
                metabolite_name=str(nom_met),
                pathway_label=voies.get(nom_met, ""),
                compound_id=cid,
                mapping_status=statut,
                condition=nom_cond,
                control_condition=nom_ctrl,
                value=_flottant_propre(moy_cond.loc[nom_met]),
                control_value=_flottant_propre(moy_ctrl.loc[nom_met]),
                log2fc=lfc,
                pvalue=pv,
                padj_bh=bh,
                significance=sig,
            )
        )
    return lignes


def calculer_mesures_jeu(
    dataset: Dataset,
    min_replicats: int = MIN_REPLICATS,
    tables: tuple[pd.DataFrame, dict[str, list[str]], dict[str, str], dict[str, str]] | None = None,
) -> list[MetaboliteMeasurement]:
    """Calcule toutes les mesures statistiques d'un Dataset sans les enregistrer en base."""
    valeurs, conditions, voies, ids_explicites = tables or lire_tables_jeu(
        dataset.matrix_file.path,
        dataset.metadata_file.path,
    )
    nom_ctrl = choisir_condition_controle(conditions)
    cols_ctrl = conditions[nom_ctrl]
    synonymes = charger_cache_kegg()

    vals_log2 = np.log2(valeurs.where(valeurs > 0))
    ctrl_ok = vals_log2[cols_ctrl].notna().sum(axis=1) >= min_replicats

    resultats: list[MetaboliteMeasurement] = []
    for nom_cond, cols_cond in conditions.items():
        if nom_cond == nom_ctrl:
            continue
        resultats.extend(
            _calculer_une_condition(
                dataset, valeurs, vals_log2, nom_ctrl, cols_ctrl, nom_cond, cols_cond,
                voies, ids_explicites, synonymes, ctrl_ok, min_replicats,
            )
        )
    return resultats


@transaction.atomic
def analyser_et_enregistrer_jeu(dataset: Dataset, min_replicats: int = MIN_REPLICATS) -> list[MetaboliteMeasurement]:
    """Calcule et enregistre en base les mesures d'un Dataset (et met à jour ses dimensions)."""
    tables = lire_tables_jeu(dataset.matrix_file.path, dataset.metadata_file.path)
    valeurs, _conditions, voies, ids_explicites = tables
    dataset.n_lignes = len(valeurs)
    dataset.n_colonnes = valeurs.shape[1] + 1 + int(bool(voies)) + int(bool(ids_explicites))
    dataset.save(update_fields=["n_lignes", "n_colonnes"])

    mesures = calculer_mesures_jeu(dataset, min_replicats=min_replicats, tables=tables)
    dataset.measurements.all().delete()
    if mesures:
        MetaboliteMeasurement.objects.bulk_create(mesures)
    return mesures
