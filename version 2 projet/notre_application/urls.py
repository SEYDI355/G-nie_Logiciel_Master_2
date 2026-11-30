from django.urls import path

from . import views

app_name = "notre_application"

urlpatterns = [
    path("", views.accueil, name="accueil"),
    path("accueil.html", views.accueil, name="accueil_html"),
    path("fonctionnalites/", views.fonctionnalites, name="fonctionnalites"),
    path("fonctionnalites/demo/", views.demo, name="demo"),
    path("jeux/<int:pk>/supprimer/", views.supprimer, name="supprimer"),
    path("api/reseau2d/", views.api_reseau2d, name="api_reseau2d"),
    path("api/noms-kegg/", views.api_noms_kegg, name="api_noms_kegg"),
    path("api/jeux/<int:pk>/mesures/", views.api_mesures, name="api_mesures"),
    path("api/jeux/<int:pk>/mesures-2d/", views.api_mesures_2d, name="api_mesures_2d"),
    path("api/jeux/<int:pk>/volcano/", views.api_volcano, name="api_volcano"),
    path("api/jeux/<int:pk>/heatmap/", views.api_heatmap, name="api_heatmap"),
    path("suivi/", views.suivi, name="suivi"),
    path("suivi/export.csv", views.suivi_export, name="suivi_export"),
]
