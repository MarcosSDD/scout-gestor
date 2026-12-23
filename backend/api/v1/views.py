from django.db import connection
from rest_framework.permissions import AllowAny
from rest_framework.views import APIView

from api.v1.responses import success_response


class HealthCheckView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        data = {
            "status": "ok",
            "version": request.version,
        }
        return success_response(data=data, message="API healthy")


class ReadinessCheckView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
            cursor.fetchone()
        return success_response(
            data={"status": "ready", "version": request.version},
            message="API ready",
        )


class ProtectedPingView(APIView):
    def get(self, request):
        return success_response(data={"status": "authenticated"}, message="Authenticated")
