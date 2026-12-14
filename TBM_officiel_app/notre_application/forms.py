"""Formulaires Django de l'application.

- DatasetForm : valide et importe deux fichiers CSV (matrice + conditions).
- OperationForm : sert à ajouter ou modifier une entrée dans le journal de suivi.
"""

from django import forms
from django.utils.translation import gettext_lazy as _

from .config import CSV_OCTETS_APERCU
from .services.analyse.csv_io import verifier
from .models import Dataset, Operation


class DatasetForm(forms.ModelForm):
    """Formulaire d'importation d'un jeu de données (matrice CSV + table de conditions)."""

    auteur = forms.CharField(label=_("Importé par"), max_length=80, required=False)

    class Meta:
        model = Dataset
        fields = ["name", "description", "matrix_file", "metadata_file"]
        labels = {
            "name": _("Nom du jeu de données"),
            "matrix_file": _("Matrice (CSV)"),
            "metadata_file": _("Conditions des échantillons (CSV)"),
        }
        widgets = {
            "description": forms.Textarea(attrs={"rows": 2}),
            "matrix_file": forms.ClearableFileInput(attrs={"accept": ".csv,text/csv"}),
            "metadata_file": forms.ClearableFileInput(attrs={"accept": ".csv,text/csv"}),
        }
        help_texts = {
            "matrix_file": _("Une ligne par métabolite (colonne « metabolite », « kegg_id » facultative), une colonne par échantillon."),
            "metadata_file": _("Colonnes « sample » et « condition » (ex. actif / dormance), au moins 3 échantillons par condition."),
        }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["metadata_file"].required = True      # les conditions sont nécessaires à la comparaison

    def _verifier_csv(self, champ):
        f = self.cleaned_data.get(champ)
        if not f or not hasattr(f, "read"):
            return f
        f.seek(0)
        debut = f.read(CSV_OCTETS_APERCU)
        f.seek(0)
        try:
            verifier(f.name, f.size, debut)
        except ValueError as exc:
            raise forms.ValidationError(str(exc))
        return f

    def clean_matrix_file(self):
        """Valide le fichier CSV de matrice avant enregistrement."""
        return self._verifier_csv("matrix_file")

    def clean_metadata_file(self):
        """Valide le fichier CSV des conditions expérimentales avant enregistrement."""
        return self._verifier_csv("metadata_file")


class OperationForm(forms.ModelForm):
    """Formulaire d'ajout ou de modification d'une opération dans le journal /suivi/."""

    class Meta:
        model = Operation
        fields = ["type", "description", "auteur", "dataset", "details"]
        widgets = {"details": forms.Textarea(attrs={"rows": 3})}
