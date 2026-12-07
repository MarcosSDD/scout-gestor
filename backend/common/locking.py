from django.db import connection


_LIFECYCLE_GRAPH_LOCK = (193847261, 17)


def lock_beneficiary_lifecycle_graph() -> None:
    """Serialize discovery of the cross-beneficiary lifecycle graph.

    The graph can change while a transaction discovers guardian links. A
    transaction-scoped PostgreSQL advisory mutex closes that discovery window;
    row/advisory locks are then acquired in deterministic ID order. This is
    intentionally limited to lifecycle/link/membership commands, not reads.
    """
    if connection.vendor != "postgresql":
        return
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_advisory_xact_lock(%s, %s)", list(_LIFECYCLE_GRAPH_LOCK))


def lock_beneficiary_lifecycle(beneficiario_id: int) -> None:
    """Serialize lifecycle/membership/link writes for one beneficiary on PostgreSQL.

    SQLite has no advisory locks; its test database remains covered by the
    ordinary row locks. PostgreSQL callers acquire these transaction-scoped
    locks in ascending beneficiary-ID order before touching guardian,
    subgroup, or beneficiary rows.
    """
    if connection.vendor != "postgresql":
        return
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_advisory_xact_lock(%s)", [int(beneficiario_id)])
