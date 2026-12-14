"""Pages HTML principales du site.

Gère l'affichage de l'accueil, l'espace Fonctionnalités (import CSV + choix du jeu actif)
et la suppression d'un jeu de données.
"""

import os

from django.contrib import messages
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.utils.translation import gettext as _
from django.views.decorators.http import require_POST

from ..forms import DatasetForm
from ..models import Dataset, Operation
from ..services.analyse.demo import garantir_jeu_synthetique
from ..services.analyse.statistiques import analyser_et_enregistrer_jeu


def accueil(request):
    """Page d'accueil du site."""
    return render(request, "accueil.html")


def _aller_au_jeu(ds, request=None):
    onglet = "&onglet=2d" if (request and request.POST.get("onglet") == "2d") else ""
    return redirect(f"{reverse('notre_application:fonctionnalites')}?jeu={ds.pk}{onglet}")


def fonctionnalites(request):
    """Réseau 3D/2D + volcano + heatmap + gestion des données (CSV)."""
    form = DatasetForm()
    if request.method == "POST":
        form = DatasetForm(request.POST, request.FILES)
        if form.is_valid():
            ds = form.save()
            try:
                mesures = analyser_et_enregistrer_jeu(ds)
            except Exception as exc:
                ds.supprimer_avec_fichiers()
                form.add_error(None, _("Analyse impossible : %s") % exc)
            else:
                auteur = form.cleaned_data.get("auteur", "")
                Operation.enregistrer(
                    "importation",
                    _("Fichiers importés : %s") % ds.name,
                    details=_("%(lignes)s lignes, %(colonnes)s colonnes (fichier %(fichier)s).")
                    % {"lignes": ds.n_lignes, "colonnes": ds.n_colonnes, "fichier": os.path.basename(ds.matrix_file.name)},
                    dataset=ds,
                    auteur=auteur,
                )
                signif = sum(1 for m in mesures if m.significance != "ns")
                Operation.enregistrer(
                    "analyse",
                    _("Comparaison des conditions : %s") % ds.name,
                    details=_("%(total)s métabolites comparés, %(signif)s significatifs (p < 0,05 et |log2FC| > 1).")
                    % {"total": len(mesures), "signif": signif},
                    dataset=ds,
                    auteur=auteur,
                )
                messages.success(request, _("Fichiers importés et analysés."))
                return _aller_au_jeu(ds, request)

    synthetique = garantir_jeu_synthetique()
    jeux = Dataset.objects.all()
    selection = None
    if request.GET.get("jeu", "").isdigit():
        selection = jeux.filter(pk=int(request.GET["jeu"])).first()
    selection = selection or synthetique or jeux.first()
    return render(
        request,
        "fonctionnalites.html",
        {"datasets": jeux, "dataset": selection, "form": form, "import_ouvert": bool(form.errors)},
    )


@require_POST
def supprimer(request, pk):
    """Supprime un jeu de données ainsi que ses fichiers CSV et trace l'action dans /suivi/."""
    ds = get_object_or_404(Dataset, pk=pk)
    nom = ds.name
    ds.supprimer_avec_fichiers()
    Operation.enregistrer("note", _("Jeu de données supprimé : %s") % nom)
    messages.success(request, _("« %s » a été supprimé.") % nom)
    return redirect("notre_application:fonctionnalites")
