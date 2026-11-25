from django.core.management.base import BaseCommand, CommandError

from unidades.selectors import duplicate_adult_assignments


class Command(BaseCommand):
    help = "Verifica que cada adulto tenga como maximo una asignacion de unidad."

    def handle(self, *args, **options):
        duplicates = list(duplicate_adult_assignments())
        if not duplicates:
            self.stdout.write(self.style.SUCCESS("No existen adultos asignados a multiples unidades."))
            return
        for row in duplicates:
            self.stdout.write(
                f"adulto={row['adulto_id']} asignaciones={row['total']} unidades={row['unidades']}"
            )
        raise CommandError("Corrija las asignaciones antes de aplicar la migracion.")
