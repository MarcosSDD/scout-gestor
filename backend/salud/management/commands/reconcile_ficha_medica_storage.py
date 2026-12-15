import json
from argparse import ArgumentTypeError

from django.core.management.base import BaseCommand

from salud.storage_recovery import inspect_ficha_medica_storage


class Command(BaseCommand):
    help = "Diagnostica el storage privado de fichas médicas; por defecto no modifica nada."

    def add_arguments(self, parser):
        parser.add_argument("--recover", action="store_true", help="Reintenta publicar adjuntos pendientes.")
        parser.add_argument("--limit", type=self.positive_limit, default=None)
        parser.add_argument("--json", action="store_true", dest="as_json")

    @staticmethod
    def positive_limit(value):
        value = int(value)
        if value <= 0:
            raise ArgumentTypeError("--limit debe ser positivo")
        return value

    def handle(self, *args, **options):
        result = inspect_ficha_medica_storage(
            recover=options["recover"], limit=options["limit"],
        )
        result["mode"] = "recover" if options["recover"] else "read_only"
        if options["as_json"]:
            self.stdout.write(json.dumps(result, sort_keys=True))
        else:
            self.stdout.write(
                "modo={mode} pendientes={pending} reparados={repaired} "
                "fallos={failure_count} fallos_ids={failed} faltantes={missing} corruptos={corrupt} "
                "huérfanos={orphans}".format(**result)
            )
