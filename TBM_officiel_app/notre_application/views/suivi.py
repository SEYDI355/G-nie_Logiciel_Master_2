"""Vues du journal de suivi (consultation, ajout, modification, suppression et export CSV)."""

import csv

from django.contrib import messages
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.utils import timezone
from django.utils.translation import gettext as _
from django.views.decorators.http import require_POST

from ..config import FICHIER_EXPORT_SUIVI, SEPARATEUR_EXPORT_CSV, SUIVI_MAX_OPERATIONS
from ..forms import OperationForm
from ..models import Operation
from .api import reponse_csv


def _redirect_suivi(type_filtre=""):
    """Redirige vers le journal en conservant le filtre de type s'il est valide."""
    url = reverse("notre_application:suivi")
    if type_filtre in dict(Operation.TYPES):
        return redirect(f"{url}?type={type_filtre}")
    return redirect(url)


def suivi(request):
    """Journal des opérations : ajout, modification, suppression et liste filtrable."""
    type_filtre = request.GET.get("type", "") or request.POST.get("type_filtre", "")
    if type_filtre not in dict(Operation.TYPES):
        type_filtre = ""

    edit_raw = request.POST.get("edit_id") if request.method == "POST" else request.GET.get("edit")
    operation_editee = None
    if edit_raw and str(edit_raw).isdigit():
        if request.method == "POST":
            operation_editee = get_object_or_404(Operation, pk=int(edit_raw))
        else:
            operation_editee = Operation.objects.filter(pk=int(edit_raw)).first()

    if request.method == "POST":
        form = OperationForm(request.POST, instance=operation_editee)
        if form.is_valid():
            form.save()
            msg = _("Opération modifiée.") if operation_editee else _("Opération ajoutée au suivi.")
            messages.success(request, msg)
            return _redirect_suivi(type_filtre)
    else:
        form = OperationForm(instance=operation_editee)

    operations = Operation.objects.select_related("dataset")
    if type_filtre:
        operations = operations.filter(type=type_filtre)

    return render(
        request,
        "suivi.html",
        {
            "form": form,
            "operations": operations[:SUIVI_MAX_OPERATIONS],
            "types": Operation.TYPES,
            "type_filtre": type_filtre,
            "operation_editee": operation_editee,
        },
    )


@require_POST
def suivi_supprimer(request, pk):
    """Supprime une opération du journal de suivi."""
    operation = get_object_or_404(Operation, pk=pk)
    operation.delete()
    messages.success(request, _("Opération supprimée du suivi."))
    return _redirect_suivi(request.POST.get("type_filtre", ""))


def suivi_export(request):
    """Export CSV du journal (ouvrable dans Excel)."""
    reponse = reponse_csv(FICHIER_EXPORT_SUIVI)
    ecrivain = csv.writer(reponse, delimiter=SEPARATEUR_EXPORT_CSV)
    ecrivain.writerow([_("Date"), _("Type"), _("Description"), _("Détails"), _("Jeu de données"), _("Réalisée par")])
    for o in Operation.objects.select_related("dataset").order_by("created_at"):
        ecrivain.writerow([
            timezone.localtime(o.created_at).strftime("%d/%m/%Y %H:%M"),
            o.get_type_display(),
            o.description,
            o.details,
            o.dataset.name if o.dataset else "",
            o.auteur,
        ])
    return reponse
