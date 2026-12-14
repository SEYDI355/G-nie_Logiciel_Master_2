"""Catalogue des routes URL de l'application (pages HTML et API JSON/CSV)."""

from django.urls import path

from . import views

app_name = "notre_application"

urlpatterns = [
    path("", views.accueil, name="accueil"),
    path("fonctionnalites/", views.fonctionnalites, name="fonctionnalites"),
    path("jeux/<int:pk>/supprimer/", views.supprimer, name="supprimer"),
    path("api/jeux/<int:pk>/mesures/", views.api_mesures, name="api_mesures"),
    path("api/jeux/<int:pk>/volcano/", views.api_volcano, name="api_volcano"),
    path("api/jeux/<int:pk>/heatmap/", views.api_heatmap, name="api_heatmap"),
    path("api/curation/", views.api_curation, name="api_curation"),
    path("api/curation/<int:pk>/supprimer/", views.api_supprimer_curation, name="api_curation_delete"),
    path("api/curation/export.json", views.api_exporter_graphe_json, name="api_curation_export_json"),
    path("api/curation/stoichiometry.csv", views.api_stoechiometrie_csv, name="api_stoichiometry_csv"),
    path("suivi/", views.suivi, name="suivi"),
    path("suivi/<int:pk>/supprimer/", views.suivi_supprimer, name="suivi_supprimer"),
    path("suivi/export.csv", views.suivi_export, name="suivi_export"),
]
