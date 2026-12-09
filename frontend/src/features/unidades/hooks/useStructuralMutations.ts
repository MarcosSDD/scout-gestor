import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  createAdultoUnidadRol,
  createCiclo,
  closeCiclo,
  createSubgrupo,
  createSubgrupoMiembro,
  createUnidad,
  deactivateUnidad,
  patchAdultoUnidadRol,
  patchCiclo,
  patchSubgrupo,
  patchUnidad,
  reassignSubgrupoMiembro,
  reactivateUnidad,
  relevarResponsableUnidad,
  type UnidadBrandingPayload,
  type UnidadPayload,
} from "../../../api/unidadesApi";
import { unidadesQueryKeys } from "../unidadesQueryKeys";

// Commands deliberately invalidate whole domain prefixes: a move can affect both source and destination.
export function useUnidadCommand() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      values,
      includeStructuralFields,
    }: {
      id?: number;
      values: UnidadPayload & UnidadBrandingPayload;
      includeStructuralFields?: boolean;
    }) => {
      const source = values;
      const unitValues = {
        grupo: source.grupo,
        rama: source.rama,
        nombre: source.nombre,
        tipo_composicion: source.tipo_composicion,
        cupo_maximo: source.cupo_maximo,
      };
      if (!id) return createUnidad({ ...unitValues, estado: source.estado });
      return patchUnidad(id, {
        ...(includeStructuralFields !== false
          ? {
              nombre: unitValues.nombre,
              tipo_composicion: unitValues.tipo_composicion,
              cupo_maximo: unitValues.cupo_maximo,
            }
          : {}),
        ...(source.logo instanceof File ? { logo: source.logo } : {}),
        ...(source.portada instanceof File ? { portada: source.portada } : {}),
        ...(source.restaurar_logo ? { restaurar_logo: true } : {}),
        ...(source.restaurar_portada ? { restaurar_portada: true } : {}),
      });
    },
    onSuccess: () => invalidate(client),
  });
}

export function useUnidadBajaCommand() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, motivoBaja }: { id: number; motivoBaja: string }) =>
      deactivateUnidad(id, motivoBaja),
    onSuccess: () => invalidate(client),
  });
}

export function useCicloCommand() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, values }: { id?: number; values: Parameters<typeof createCiclo>[0] }) =>
      id ? patchCiclo(id, values) : createCiclo(values),
    onSuccess: () => invalidate(client),
  });
}

export function useCicloCierreCommand() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, observacionesSalida }: { id: number; observacionesSalida: string }) =>
      closeCiclo(id, observacionesSalida),
    onSuccess: () => invalidate(client),
  });
}

export function useUnidadReactivacionCommand() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, motivo }: { id: number; motivo: string }) =>
      reactivateUnidad(id, motivo),
    onSuccess: () => invalidate(client),
  });
}

export function useSubgrupoCommand() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      values,
    }: {
      id?: number;
      values: Parameters<typeof createSubgrupo>[0];
    }) =>
      id
        ? patchSubgrupo(id, {
            nombre: values.nombre,
            lider_juvenil: values.lider_juvenil,
          })
        : createSubgrupo(values),
    onSuccess: () => invalidate(client),
  });
}

export function useMiembroCommand() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      values,
    }: {
      id?: number;
      values: { subgrupo: number; beneficiario?: number };
    }) =>
      id
        ? reassignSubgrupoMiembro(id, values.subgrupo)
        : createSubgrupoMiembro({
            subgrupo: values.subgrupo,
            beneficiario: values.beneficiario!,
          }),
    onSuccess: () => invalidate(client),
  });
}

export function useAdultoRolCommand() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      values,
    }: {
      id?: number;
      values: { unidad: number; adulto: number; rol: string };
    }) =>
      id ? patchAdultoUnidadRol(id, values.rol) : createAdultoUnidadRol(values),
    onSuccess: () => invalidate(client),
  });
}

export function useResponsableRelevoCommand() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      unidadId,
      nuevoResponsableAdultoId,
      responsableActualAdultoId,
    }: {
      unidadId: number;
      nuevoResponsableAdultoId: number;
      responsableActualAdultoId?: number;
    }) =>
      relevarResponsableUnidad(unidadId, {
        nuevo_responsable_adulto_id: nuevoResponsableAdultoId,
        ...(responsableActualAdultoId
          ? { responsable_actual_adulto_id: responsableActualAdultoId }
          : {}),
        confirmar: true,
      }),
    onSuccess: () => invalidate(client),
  });
}

function invalidate(client: ReturnType<typeof useQueryClient>) {
  return Promise.all([
    client.invalidateQueries({ queryKey: unidadesQueryKeys.all }),
    client.invalidateQueries({ queryKey: ["personas"] }),
    client.invalidateQueries({ queryKey: ["grupos"] }),
    client.invalidateQueries({ queryKey: ["dashboard"] }),
  ]);
}
