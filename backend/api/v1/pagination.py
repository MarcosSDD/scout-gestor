from rest_framework.exceptions import ValidationError
from rest_framework.pagination import PageNumberPagination


class PersonaProgressionPagination(PageNumberPagination):
    """Pagination for progression history, with a bounded client page size."""

    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 100

    def get_page_size(self, request):
        raw_value = request.query_params.get(self.page_size_query_param)
        if raw_value is None:
            return self.page_size

        try:
            page_size = int(raw_value)
        except (TypeError, ValueError) as exc:
            raise ValidationError({"page_size": "Debe ser un entero valido"}) from exc

        if page_size < 1:
            raise ValidationError({"page_size": "Debe ser mayor que cero"})

        return min(page_size, self.max_page_size)
