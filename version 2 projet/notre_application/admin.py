from django.contrib import admin

from .models import Dataset, MetaboliteMeasurement, Operation

admin.site.register(Dataset)
admin.site.register(Operation)
admin.site.register(MetaboliteMeasurement)
