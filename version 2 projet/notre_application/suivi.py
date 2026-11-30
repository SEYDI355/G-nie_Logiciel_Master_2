"""Enregistrer une opération dans le suivi, depuis n'importe quel code Python du site.

Exemple (dans une vue d'analyse) :

    from .suivi import tracer
    tracer("analyse", "PCA lancée", details="log2, autoscaling", dataset=ds, auteur="Aminata")
"""
from .models import Operation


def tracer(type, description, details="", dataset=None, auteur=""):
    return Operation.objects.create(
        type=type, description=description, details=details, dataset=dataset, auteur=auteur
    )
