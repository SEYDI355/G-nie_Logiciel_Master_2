"""Routes API JSON et CSV de l'application.

Regroupe toutes les réponses de données :
- mesures par métabolite (3D/2D), Volcano plot et Heatmap (1 ou plusieurs conditions),
- curations chercheur 2D, export JSON du graphe et matrice stœchiométrique CSV.
Fournit aussi deux utilitaires partagés par les vues : erreurs_json et reponse_csv.
"""

import json
from functools import wraps

from django.http import HttpResponse, JsonResponse
from django.shortcuts import get_object_or_404
from django.utils.translation import gettext as _
from django.views.decorators.http import require_http_methods

from ..config import FICHIER_EXPORT_CURATION, HEATMAP_N_DEFAUT
from ..models import Dataset, NetworkCuration, Operation
from ..services.analyse import figures
from ..services.reseau.curation import construire_graphe_cure, creer_curation, lister_curations
from ..services.reseau.kegg_network import construire_donnees_reseau
from ..services.reseau.stoechiometrie import exporter_stoechiometrie_csv


def erreurs_json(vue):
    """Transforme les erreurs de validation (ValueError / KeyError) en réponse JSON 400 lisible."""
    @wraps(vue)
    def enveloppe(request, *args, **kwargs):
        try:
            return vue(request, *args, **kwargs)
        except (ValueError, KeyError) as exc:
            return JsonResponse({"error": str(exc)}, status=400)
    return enveloppe


def reponse_csv(nom_fichier, contenu=""):
    """Crée une réponse HTTP CSV avec BOM UTF-8 (pour une ouverture propre dans Excel)."""
    reponse = HttpResponse(content_type="text/csv; charset=utf-8")
    reponse["Content-Disposition"] = f'attachment; filename="{nom_fichier}"'
    reponse.write("\ufeff")
    if contenu:
        reponse.write(contenu)
    return reponse


def _ids_voie(request):
    """Identifiants KEGG (séparés par virgules) limitant la figure ; None = tous."""
    brut = request.GET.get("ids")
    if brut is None:
        return None
    return {i.strip() for i in brut.split(",") if i.strip()}


def _conditions_demandees(request):
    """Liste des conditions choisies via ?conditions=c1,c2,... (ou None si mode simple)."""
    brut = request.GET.get("conditions")
    if not brut:
        return None
    liste = [c.strip() for c in brut.split(",") if c.strip()]
    return liste or None


# === Mesures & figures (3D, 2D, Volcano, Heatmap) ===

@erreurs_json
def api_mesures(request, pk):
    """Mesures par métabolite (clé = ID KEGG) pour les vues 3D et 2D."""
    ds = get_object_or_404(Dataset, pk=pk)
    return JsonResponse(
        construire_donnees_reseau(
            ds,
            request.GET.get("condition") or None,
            request.GET.get("vue", "cmp"),
            _conditions_demandees(request),
        )
    )


@erreurs_json
def api_volcano(request, pk):
    """Renvoie les points du Volcano plot pour un jeu et une ou plusieurs conditions."""
    ds = get_object_or_404(Dataset, pk=pk)
    return JsonResponse(
        figures.volcano(
            ds,
            request.GET.get("condition", ""),
            _ids_voie(request),
            _conditions_demandees(request),
        )
    )


@erreurs_json
def api_heatmap(request, pk):
    """Renvoie la matrice Z-score triée par clustering hiérarchique pour la Heatmap."""
    ds = get_object_or_404(Dataset, pk=pk)
    return JsonResponse(
        figures.heatmap(
            ds,
            request.GET.get("condition", ""),
            request.GET.get("n", HEATMAP_N_DEFAUT),
            _ids_voie(request),
            _conditions_demandees(request),
        )
    )


# === Curation et exports du réseau 2D ===

@require_http_methods(["GET", "POST"])
@erreurs_json
def api_curation(request):
    """GET : liste des curations actives. POST : crée une curation."""
    if request.method == "GET":
        return JsonResponse({"curations": lister_curations()})

    try:
        donnees = json.loads(request.body.decode("utf-8"))
    except (ValueError, UnicodeDecodeError):
        raise ValueError(_("Corps JSON invalide."))

    curation = creer_curation(donnees)
    return JsonResponse({"curation": curation.en_dict(), "curations": lister_curations()}, status=201)


@require_http_methods(["POST", "DELETE"])
def api_supprimer_curation(request, pk):
    """Annule une curation existante (retour arrière immédiat) et le trace dans /suivi/."""
    curation = get_object_or_404(NetworkCuration, pk=pk)
    resume = f"{curation.get_action_display()} ({curation.element_id})"
    curation.delete()
    Operation.enregistrer("note", _("Curation annulée : %s") % resume)
    return JsonResponse({"ok": True, "curations": lister_curations()})


def api_exporter_graphe_json(request):
    """Renvoie le graphe KEGG complet fusionné avec les curations chercheur (JSON Cytoscape)."""
    contenu = json.dumps(construire_graphe_cure(), ensure_ascii=False)
    reponse = HttpResponse(contenu, content_type="application/json; charset=utf-8")
    if request.headers.get("Accept") != "application/json":
        reponse["Content-Disposition"] = f'attachment; filename="{FICHIER_EXPORT_CURATION}"'
    return reponse


def api_stoechiometrie_csv(request):
    """Exporte la matrice de stœchiométrie (CSV) pour la ou les voies sélectionnées."""
    brut = request.GET.get("pathways", "")
    ids_voies = [p.strip() for p in brut.split(",") if p.strip()]
    masquer_cofacteurs = request.GET.get("hide_currency", "0") in ("1", "true")
    texte_csv = exporter_stoechiometrie_csv(ids_voies or None, inclure_cofacteurs=not masquer_cofacteurs)
    suffixe = "_".join(ids_voies) if ids_voies else "reseau"
    return reponse_csv(f"stoichiometry_{suffixe}.csv", texte_csv)
