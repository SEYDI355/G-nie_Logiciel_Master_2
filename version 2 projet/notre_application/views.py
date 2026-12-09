import csv
import os
from functools import wraps

from django.contrib import messages
from django.utils.translation import gettext as _
from django.http import HttpResponse, JsonResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.utils import timezone
from django.views.decorators.http import require_POST

from .csvlecture import lire
from .forms import DatasetForm, OperationForm
from .models import Dataset, Operation
from .services import demo as service_demo
from .services import figures, noms_kegg
from .services.kegg_network import build_dataset_network_payload
from .services.metabolomics import analyze_and_store_dataset
from .suivi import tracer


def accueil(request):
    """Page d'accueil du site."""
    return render(request, "accueil.html")


def _supprimer_jeu(ds):
    ds.matrix_file.delete(save=False)
    if ds.metadata_file:
        ds.metadata_file.delete(save=False)
    ds.delete()


def _aller_au_jeu(ds):
    return redirect(f"{reverse('notre_application:fonctionnalites')}?jeu={ds.pk}")


def fonctionnalites(request):
    """Réseau 3D de tous les métabolites + volcano + heatmap + gestion des données (CSV)."""
    form = DatasetForm()
    if request.method == "POST":
        form = DatasetForm(request.POST, request.FILES)
        if form.is_valid():
            ds = form.save()
            try:
                info = lire(ds.matrix_file.path, max_lignes=0)
                ds.n_lignes = max(info["n_lignes"] - 1, 0)
                ds.n_colonnes = info["n_colonnes"]
                ds.save(update_fields=["n_lignes", "n_colonnes"])
                mesures = analyze_and_store_dataset(ds)
            except Exception as exc:                      # métadonnées incorrectes, fichier illisible, etc.
                _supprimer_jeu(ds)
                form.add_error(None, f"Analyse impossible : {exc}")
            else:
                auteur = form.cleaned_data.get("auteur", "")
                tracer("importation", f"Fichiers importés : {ds.name}",
                       details=f"{ds.n_lignes} lignes, {ds.n_colonnes} colonnes (fichier {os.path.basename(ds.matrix_file.name)}).",
                       dataset=ds, auteur=auteur)
                signif = sum(1 for m in mesures if m.significance != "ns")
                tracer("analyse", f"Comparaison des conditions : {ds.name}",
                       details=f"{len(mesures)} métabolites comparés, {signif} significatifs (p < 0,05 et |log2FC| > 1).",
                       dataset=ds, auteur=auteur)
                messages.success(request, _("Fichiers importés et analysés."))
                return _aller_au_jeu(ds)

    jeux = Dataset.objects.all()
    selection = None
    if request.GET.get("jeu", "").isdigit():
        selection = jeux.filter(pk=int(request.GET["jeu"])).first()
    selection = selection or jeux.first()
    return render(request, "fonctionnalites.html",
                  {"datasets": jeux, "dataset": selection, "form": form, "import_ouvert": bool(form.errors)})


@require_POST
def demo(request):
    """Crée le jeu de démonstration simulé (actif vs dormance)."""
    try:
        ds = service_demo.create_demo_dataset()
    except Exception as exc:
        messages.error(request, _("Impossible de créer la démonstration : %s") % exc)
        return redirect("notre_application:fonctionnalites")
    tracer("note", f"Jeu de démonstration créé : {ds.name}", details="Données simulées.", dataset=ds)
    return _aller_au_jeu(ds)


@require_POST
def supprimer(request, pk):
    ds = get_object_or_404(Dataset, pk=pk)
    nom = ds.name
    _supprimer_jeu(ds)
    tracer("note", f"Jeu de données supprimé : {nom}")
    messages.success(request, _("« %s » a été supprimé.") % nom)
    return redirect("notre_application:fonctionnalites")


def json_errors(view):
    """Transforme les erreurs de données en réponse JSON 400 lisible par la page."""
    @wraps(view)
    def wrapper(request, *args, **kwargs):
        try:
            return view(request, *args, **kwargs)
        except (ValueError, KeyError) as exc:
            return JsonResponse({"error": f"Données inutilisables : {exc}"}, status=400)
    return wrapper


@json_errors
def api_mesures(request, pk):
    """Mesures par métabolite (clé = identifiant KEGG) pour colorer le réseau selon la condition."""
    ds = get_object_or_404(Dataset, pk=pk)
    return JsonResponse(build_dataset_network_payload(ds, request.GET.get("condition") or None))


def api_mesures_2d(request, pk):
    """Mesures pour le réseau 2D : comme api_mesures, mais limitées selon « Condition étudiée » (paramètre vue = ref, cond ou cmp)."""
    ds = get_object_or_404(Dataset, pk=pk)
    return JsonResponse(build_dataset_network_payload(ds, request.GET.get("condition") or None, request.GET.get("vue", "cmp")))


def _ids_voie(request):
    """Métabolites (identifiants KEGG séparés par des virgules) auxquels limiter la figure, ex. ceux d'une voie ; None = tous."""
    brut = request.GET.get("ids")
    if brut is None:
        return None
    return {i.strip() for i in brut.split(",") if i.strip()}


def api_reseau2d(request):
    """Réseau 2D de l'équipe (fichier inchangé) avec les noms KEGG à la place des identifiants C00xxx."""
    return HttpResponse(noms_kegg.reseau_2d_avec_noms(), content_type="application/json; charset=utf-8")


def api_noms_kegg(request):
    """Noms KEGG (C00xxx -> nom) des métabolites du réseau, utilisés par la vue 3D."""
    return JsonResponse(noms_kegg.noms_du_reseau())


@json_errors
def api_volcano(request, pk):
    ds = get_object_or_404(Dataset, pk=pk)
    return JsonResponse(figures.volcano(ds, request.GET.get("condition", ""), _ids_voie(request)))


@json_errors
def api_heatmap(request, pk):
    ds = get_object_or_404(Dataset, pk=pk)
    return JsonResponse(figures.heatmap(ds, request.GET.get("condition", ""), request.GET.get("n", 40), _ids_voie(request)))


def suivi(request):
    """Journal des opérations : ajout d'une opération et liste filtrable."""
    if request.method == "POST":
        form = OperationForm(request.POST)
        if form.is_valid():
            form.save()
            messages.success(request, _("Opération ajoutée au suivi."))
            return redirect("notre_application:suivi")
    else:
        form = OperationForm()

    type_filtre = request.GET.get("type", "")
    operations = Operation.objects.select_related("dataset")
    if type_filtre in dict(Operation.TYPES):
        operations = operations.filter(type=type_filtre)
    else:
        type_filtre = ""
    return render(
        request,
        "suivi.html",
        {"form": form, "operations": operations[:200], "types": Operation.TYPES, "type_filtre": type_filtre},
    )


def suivi_export(request):
    """Export CSV du journal (ouvrable dans Excel)."""
    reponse = HttpResponse(content_type="text/csv; charset=utf-8")
    reponse["Content-Disposition"] = 'attachment; filename="suivi_operations.csv"'
    reponse.write("\ufeff")
    ecrivain = csv.writer(reponse, delimiter=";")
    ecrivain.writerow(["Date", "Type", "Description", "Détails", "Jeu de données", "Réalisée par"])
    for o in Operation.objects.select_related("dataset").order_by("created_at"):
        ecrivain.writerow([
            timezone.localtime(o.created_at).strftime("%d/%m/%Y %H:%M"),
            o.get_type_display(), o.description, o.details,
            o.dataset.name if o.dataset else "", o.auteur,
        ])
    return reponse
