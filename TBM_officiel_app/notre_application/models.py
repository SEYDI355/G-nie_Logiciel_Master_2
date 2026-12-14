"""Modèles de base de données (SQLite via Django).

Définit les 4 tables principales de l'application :
- Dataset : un jeu de données importé (matrice CSV + table des conditions).
- MetaboliteMeasurement : résultats statistiques d'un métabolite pour une condition.
- Operation : une ligne du cahier de laboratoire (journal /suivi/).
- NetworkCuration : une annotation ou modification chercheur sur le graphe 2D.
"""

from django.db import models
from django.utils.translation import gettext_lazy as _


class Dataset(models.Model):
    """Un jeu de données de métabolomique (deux fichiers CSV importés)."""

    name = models.CharField("Nom", max_length=120)
    description = models.TextField("Description", blank=True)
    matrix_file = models.FileField("Matrice métabolites × échantillons", upload_to="datasets/")
    metadata_file = models.FileField("Métadonnées des échantillons", upload_to="datasets/", blank=True)
    n_lignes = models.PositiveIntegerField("Lignes de données", null=True, blank=True, editable=False)
    n_colonnes = models.PositiveIntegerField("Colonnes", null=True, blank=True, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return self.name

    def conditions_disponibles(self):
        """Retourne la liste triée des conditions comparées pour ce jeu."""
        return list(
            self.measurements.order_by("condition")
            .values_list("condition", flat=True)
            .distinct()
        )

    def supprimer_avec_fichiers(self):
        """Supprime le jeu en base ainsi que ses fichiers CSV associés sur disque."""
        self.matrix_file.delete(save=False)
        if self.metadata_file:
            self.metadata_file.delete(save=False)
        self.delete()


class MetaboliteMeasurement(models.Model):
    """Mesure statistique et mapping KEGG d'un métabolite pour un jeu de données."""

    dataset = models.ForeignKey(
        Dataset,
        related_name="measurements",
        on_delete=models.CASCADE,
    )
    metabolite_name = models.CharField("Nom du métabolite", max_length=200)
    pathway_label = models.CharField("Voie métabolique (CSV)", max_length=160, blank=True)
    compound_id = models.CharField("Identifiant KEGG", max_length=32, blank=True, db_index=True)
    mapping_status = models.CharField("Statut du mapping", max_length=32, default="non trouvé")
    condition = models.CharField("Condition comparée", max_length=80)
    control_condition = models.CharField("Condition contrôle", max_length=80, blank=True)
    value = models.FloatField("Abondance moyenne", null=True, blank=True)
    control_value = models.FloatField("Abondance contrôle", null=True, blank=True)
    log2fc = models.FloatField("log2 Fold Change", null=True, blank=True)
    pvalue = models.FloatField("p-value (Welch)", null=True, blank=True)
    padj_bh = models.FloatField("p-value ajustée (BH)", null=True, blank=True)
    significance = models.CharField("Significativité", max_length=16, default="ns")

    class Meta:
        ordering = ["metabolite_name", "condition"]
        indexes = [
            models.Index(fields=["dataset", "compound_id"]),
        ]

    def __str__(self):
        cid = self.compound_id or "non mappé"
        return f"{self.metabolite_name} ({cid}) [{self.condition}]"


class Operation(models.Model):
    """Une opération réalisée par un·e chercheur·euse, pour le suivi (traçabilité)."""

    TYPES = [
        ("importation", _("Importation")),
        ("pretraitement", _("Prétraitement")),
        ("analyse", _("Analyse")),
        ("visualisation", _("Visualisation")),
        ("note", _("Note")),
    ]

    type = models.CharField(_("Type"), max_length=20, choices=TYPES, default="note")
    description = models.CharField(_("Description"), max_length=300)
    details = models.TextField(_("Détails (paramètres, remarques)"), blank=True)
    auteur = models.CharField(_("Réalisée par"), max_length=80, blank=True)
    dataset = models.ForeignKey(
        Dataset, null=True, blank=True, on_delete=models.SET_NULL, verbose_name=_("Jeu de données")
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.get_type_display()} : {self.description}"

    @classmethod
    def enregistrer(cls, type, description, details="", dataset=None, auteur=""):
        """Crée et enregistre une opération dans le journal de suivi."""
        return cls.objects.create(
            type=type,
            description=description,
            details=details,
            dataset=dataset,
            auteur=auteur,
        )


class NetworkCuration(models.Model):
    """Couche de curation (calque) appliquée par-dessus le squelette KEGG 2D."""

    ACTIONS = [
        ("annotate", _("Annoter / Renommer")),
        ("hide", _("Masquer l'élément")),
        ("add_node", _("Ajouter un métabolite")),
        ("add_edge", _("Ajouter un lien")),
    ]
    TARGETS = [
        ("node", _("Nœud")),
        ("edge", _("Arête")),
    ]

    action = models.CharField(_("Action"), max_length=20, choices=ACTIONS)
    target_type = models.CharField(_("Type d'élément"), max_length=10, choices=TARGETS, default="node")
    element_id = models.CharField(_("Identifiant élément"), max_length=120, db_index=True)
    source_id = models.CharField(_("Nœud source"), max_length=120, blank=True)
    target_id = models.CharField(_("Nœud cible"), max_length=120, blank=True)
    label = models.CharField(_("Libellé"), max_length=200, blank=True)
    pathway_id = models.CharField(_("Voie KEGG"), max_length=64, blank=True)
    note = models.TextField(_("Note / Référence"), blank=True)
    auteur = models.CharField(_("Auteur"), max_length=80, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]

    def __str__(self):
        return f"{self.get_action_display()} : {self.element_id}"

    def en_dict(self):
        """Sérialise la curation en dictionnaire JSON."""
        return {
            "id": self.pk,
            "action": self.action,
            "action_label": str(self.get_action_display()),
            "target_type": self.target_type,
            "element_id": self.element_id,
            "source_id": self.source_id,
            "target_id": self.target_id,
            "label": self.label,
            "pathway_id": self.pathway_id,
            "note": self.note,
            "auteur": self.auteur,
            "created_at": self.created_at.isoformat(),
        }
