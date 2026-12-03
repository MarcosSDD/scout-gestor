import { FiEdit2 } from "react-icons/fi";
import type { UnidadesQueryParams } from "../../../api/unidadesApi";
import {
  DataListPage,
  type ListFilter,
} from "../../../shared/data-list/DataListPage";
import { useListSearchParams } from "../../../shared/data-list/useListSearchParams";
import { useUnidadesQuery } from "../hooks/useUnidadesQuery";
import { useAuth } from "../../auth/hooks/useAuth";
import { isAdminUser, isGrupoResponsable } from "../../auth/guards/rbac";
import { CircularActionLink } from "../../../shared/ui/CircularActionLink";
import { UnidadBrandingCard } from "../components/UnidadBrandingCard";
import styles from "./UnidadesPage.module.css";
import { branchAppearances, getBranchAppearance } from "../branchAppearance";

export function UnidadesPage() {
  const { user } = useAuth();
  const list = useListSearchParams(["search", "estado"]);
  const query = useUnidadesQuery(list.params as UnidadesQueryParams);
  const filters: ListFilter[] = [
    {
      name: "search",
      label: "Nombre de unidad",
      type: "search",
      placeholder: "Buscar por nombre",
    },
    {
      name: "estado",
      label: "Estado",
      type: "select",
      options: [
        { value: "ACTIVA", label: "Activa" },
        { value: "INACTIVA", label: "Inactiva" },
      ],
    },
  ];
  const canCreateUnidad = isAdminUser(user) || isGrupoResponsable(user);
  return (
    <DataListPage
      eyebrow="Organizacion"
      title="Unidades"
      description="Unidades visibles para tu perfil y sus datos operativos de lectura."
      items={query.data?.data ?? []}
      meta={query.data?.meta}
      filters={filters}
      params={list.params}
      listClassName={styles.grid}
      renderItem={(item) => {
        const appearance = getBranchAppearance(item.rama_nombre);
        // Missing capabilities fail closed; roles alone do not grant this action.
        const canEdit =
          query.data?.meta?.permissions?.[String(item.id)]?.can_edit === true;
        return (
          <UnidadBrandingCard
            unidadId={item.id}
            logoAvailable={item.logo_disponible}
            portadaAvailable={item.portada_disponible}
            title={item.nombre}
            headingAs="h4"
            description={appearance.branchName}
            avatarSrc={appearance.avatarSrc}
            avatarAlt={appearance.avatarAlt}
            coverSrc={appearance.coverSrc}
            avatarFallbackSrc={appearance.avatarSrc || branchAppearances.default.avatarSrc}
            avatarFallbackAlt={appearance.avatarAlt || branchAppearances.default.avatarAlt}
            coverFallbackSrc={appearance.coverSrc || branchAppearances.default.coverSrc}
            primaryAction={{ label: "Ingresar", to: `/app/unidades/${item.id}` }}
            iconAction={
              canEdit
                ? {
                    icon: <FiEdit2 />,
                    label: `Editar unidad ${item.nombre}`,
                    to: `/app/unidades/${item.id}/editar`,
                  }
                : undefined
            }
          />
        );
      }}
      heroAction={
        canCreateUnidad ? (
          <CircularActionLink to="/app/unidades/nueva" label="Nueva Unidad" />
        ) : undefined
      }
      isLoading={query.isLoading}
      isError={query.isError}
      error={query.error as never}
      onRetry={() => void query.refetch()}
      onApplyFilters={list.applyFilters}
      onPageChange={list.goToPage}
    />
  );
}
