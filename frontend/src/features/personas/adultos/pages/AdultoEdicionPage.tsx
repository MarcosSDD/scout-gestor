import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useMemo, useState } from "react";
import { useForm, useWatch, type Path } from "react-hook-form";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";

import { toApiError } from "../../../../api/errors";
import type { RolUnidad } from "../../../../api/unidadesApi";
import { FormActions } from "../../../../shared/forms/FormActions";
import { FormErrorSummary } from "../../../../shared/forms/FormErrorSummary";
import { FormField } from "../../../../shared/forms/FormField";
import { FormDatePickerField } from "../../../../shared/forms/FormDatePicker";
import { DropzoneFileInput } from "../../../../shared/forms/DropzoneFileInput";
import { FormSelect } from "../../../../shared/forms/FormSelect";
import { allowDirtyNavigation } from "../../../../shared/forms/useDirtyNavigationGuard";
import { useUnsavedChanges } from "../../../../shared/forms/useUnsavedChanges";
import { BackLink } from "../../../../shared/ui/BackLink";
import { ConfirmationDialog } from "../../../../shared/ui/ConfirmationDialog";
import styles from "./AdultoEdicionPage.module.css";
import {
  adultoEdicionCompuestaSchema,
  type AdultoEdicionCompuestaFormValues,
} from "../schemas/adultosSchemas";
import { useAdultoEdicionMutation } from "../hooks/useAdultosMutations";
import { useAdultoEdicionQuery } from "../hooks/useAdultosQueries";
import { useResponsableRelevoCommand } from "../../../unidades/hooks/useStructuralMutations";
import {
  useAdultoAsignacionOpcionesQuery,
  useAdultoRolesQuery,
} from "../../../unidades/hooks/useStructuralQueries";

const idFromParam = (value?: string) =>
  Number.isInteger(Number(value)) && Number(value) > 0 ? Number(value) : 0;

const roleLabels: Record<string, string> = {
  DIRIGENTE: "Dirigente",
  GUIADORA: "Guiadora",
  RESP_GRUPO: "Responsable de grupo",
  APODERADO: "Apoderado",
  COLABORADOR: "Colaborador",
};
const unitRoleLabels: Record<RolUnidad, string> = {
  RESPONSABLE: "Responsable",
  ASISTENTE: "Asistente",
  COLABORADOR: "Colaborador",
};
const fieldPaths = [
  "persona.nombres",
  "persona.nombre_social",
  "persona.rut",
  "persona.apellidos",
  "persona.fecha_nacimiento",
  "persona.sexo",
  "persona.direccion",
  "persona.telefono",
  "persona.email",
  "adulto.rol_principal",
  "asignacion.unidad",
  "asignacion.rol",
  "foto",
] as const satisfies readonly Path<AdultoEdicionCompuestaFormValues>[];

function mapServerErrors(
  details: unknown,
  setError: ReturnType<
    typeof useForm<AdultoEdicionCompuestaFormValues>
  >["setError"],
  ) {
  const global: string[] = [];
  const walk = (value: unknown, path = "") => {
    if (Array.isArray(value) && value.some((child) => typeof child === "object")) {
      value.forEach((child, index) =>
        walk(child, path ? `${path}.${index}` : String(index)),
      );
      return;
    }
    if (value && typeof value === "object" && !Array.isArray(value)) {
      Object.entries(value).forEach(([key, child]) =>
        walk(child, path ? `${path}.${key}` : key),
      );
      return;
    }
    const message = Array.isArray(value)
      ? value.map(String).join(" ")
      : String(value ?? "");
    if (
      fieldPaths.includes(path as (typeof fieldPaths)[number]) ||
      /^asignaciones\.\d+\.rol$/.test(path)
    )
      setError(path as Path<AdultoEdicionCompuestaFormValues>, {
        type: "server",
        message,
      });
    else if (message) global.push(message);
  };
  walk(details);
  return global;
}

function nestedErrors(
  errors: unknown,
  prefix = "",
): Array<{ name: string; message?: string }> {
  if (!errors || typeof errors !== "object") return [];
  const value = errors as Record<string, unknown>;
  if (typeof value.message === "string")
    return [{ name: prefix, message: value.message }];
  return Object.entries(value).flatMap(([key, child]) =>
    nestedErrors(child, prefix ? `${prefix}.${key}` : key),
  );
}

export function AdultoEdicionPage() {
  const id = idFromParam(useParams().adultoId);
  const returnTo = `/app/personas/adultos/${id}`;
  const query = useAdultoEdicionQuery(id);
  const permissions = query.data?.meta?.permissions;
  const canIdentity = Boolean(permissions?.can_edit_identity);
  const canContact = Boolean(permissions?.can_edit_contact);
  const canPhoto = Boolean(permissions?.can_replace_photo);
  const canRole = Boolean(permissions?.can_edit_role);
  const canCreateAssignment = Boolean(
    permissions?.can_manage_adult_assignments,
  );
  const handoffUnitIds = query.data?.meta?.responsable_relevo_unidad_ids ?? [];
  const canEditNombreSocial = ["DIRIGENTE", "GUIADORA"].includes(
    query.data?.data?.adulto?.rol_principal ?? "",
  );
  const destinations = useAdultoAsignacionOpcionesQuery(
    id,
    canCreateAssignment,
  );
  const mutation = useAdultoEdicionMutation(id);
  const relevo = useResponsableRelevoCommand();
  const navigate = useNavigate();
  const [globalErrors, setGlobalErrors] = useState<string[]>([]);
  const [preview, setPreview] = useState<string | null>(null);
  const form = useForm<AdultoEdicionCompuestaFormValues>({
    resolver: zodResolver(adultoEdicionCompuestaSchema),
    defaultValues: {
      persona: {},
      adulto: {},
      cambiar_unidad: false,
      asignacion: undefined,
      asignaciones: [],
      foto: undefined,
      portada: undefined,
      restaurar_foto: false,
      restaurar_portada: false,
    },
  });
  const changingUnit = useWatch({
    control: form.control,
    name: "cambiar_unidad",
  });
  const selectedUnitId = useWatch({
    control: form.control,
    name: "asignacion.unidad",
  });
  const photoFile = useWatch({ control: form.control, name: "foto" });
  const coverFile = useWatch({ control: form.control, name: "portada" });
  const assignmentOptions = useMemo(
    () =>
      (destinations.data?.data ?? []).filter(
        (unit) => unit.roles_permitidos.length,
      ),
    [destinations.data?.data],
  );
  const selectedUnit =
    assignmentOptions.find((unit) => unit.id === Number(selectedUnitId)) ??
    (changingUnit ? assignmentOptions[0] : undefined);
  const currentAssignment = query.data?.data.asignaciones?.[0];
  const canHandoffResponsibility = Boolean(
    currentAssignment && handoffUnitIds.includes(currentAssignment.unidad),
  );
  const unitRoles = useAdultoRolesQuery({ unidad_id: currentAssignment?.unidad });
  const currentResponsible = (unitRoles.data?.data ?? []).find(
    (assignment) => assignment.rol === "RESPONSABLE",
  );
  const [confirmingHandoff, setConfirmingHandoff] = useState(false);
  const editableRoles =
    query.data?.meta?.catalogos?.roles_principales ??
    (query.data?.meta?.roles_editables ?? []).map((value) => ({
      value,
      label: roleLabels[value] ?? value,
    }));
  const unitRoleOptions =
    query.data?.meta?.catalogos?.cargos_unidad ??
    (Object.entries(unitRoleLabels) as Array<[RolUnidad, string]>).map(
      ([value, label]) => ({ value, label }),
    );

  useEffect(() => {
    const data = query.data?.data;
    if (!data || form.formState.isDirty) return;
    form.reset({
      persona: {
        ...(canIdentity
          ? {
              rut: data.persona?.rut ?? "",
              nombres: data.persona?.nombres ?? "",
              ...(canEditNombreSocial
                ? { nombre_social: data.persona?.nombre_social ?? "" }
                : {}),
              apellidos: data.persona?.apellidos ?? "",
              fecha_nacimiento: data.persona?.fecha_nacimiento ?? "",
              sexo: ["M", "F", "NB", "OT"].includes(data.persona?.sexo ?? "")
                ? (data.persona?.sexo as "M" | "F" | "NB" | "OT")
                : "",
            }
          : {}),
        ...(canContact
          ? {
              direccion: data.persona?.direccion ?? "",
              telefono: data.persona?.telefono ?? "",
              email: data.persona?.email ?? "",
            }
          : {}),
      },
      adulto: canRole
        ? {
            rol_principal: data.adulto
              ?.rol_principal as AdultoEdicionCompuestaFormValues["adulto"]["rol_principal"],
          }
        : {},
      cambiar_unidad: false,
      asignacion: undefined,
      asignaciones: (data.asignaciones ?? []).map(({ id, rol }) => ({ id, rol })),
      foto: undefined,
      portada: undefined,
      restaurar_foto: false,
      restaurar_portada: false,
    });
  }, [canContact, canEditNombreSocial, canIdentity, canRole, form, query.data]);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  useEffect(() => {
    if (!changingUnit) return;
    const unit = selectedUnit;
    if (!unit) return;
    const current = form.getValues("asignacion.rol");
    const role =
      current && unit.roles_permitidos.includes(current as RolUnidad)
        ? (current as RolUnidad)
        : currentAssignment && unit.roles_permitidos.includes(currentAssignment.rol)
          ? currentAssignment.rol
          : unit.roles_permitidos[0]!;
    if (unit.id !== Number(selectedUnitId) || current !== role)
      form.setValue("asignacion", { unidad: unit.id, rol: role }, {
        shouldDirty: true,
        shouldValidate: true,
      });
  }, [assignmentOptions, changingUnit, currentAssignment, form, selectedUnit, selectedUnitId]);

  const unsavedChangesDialog = useUnsavedChanges(form.formState.isDirty);
  if (query.isLoading)
    return (
      <Page returnTo={returnTo}>
        {unsavedChangesDialog}
        <p role="status">Cargando ficha…</p>
      </Page>
    );
  if (query.isError || !query.data?.data)
    return (
      <Page returnTo={returnTo}>
        {unsavedChangesDialog}
        <p role="alert">El backend no permite editar esta ficha.</p>
      </Page>
    );
  const hasEditableSection =
    canIdentity || canContact || canPhoto || canRole || canCreateAssignment || canHandoffResponsibility;
  if (!hasEditableSection)
    return (
      <Page returnTo={returnTo}>
        {unsavedChangesDialog}
        <p role="alert">El backend no permite editar esta ficha.</p>
      </Page>
    );

  const errors = form.formState.errors;
  async function submit(values: AdultoEdicionCompuestaFormValues) {
    setGlobalErrors([]);
    const dirty = form.formState.dirtyFields;
    const persona = {
      ...(canIdentity && dirty.persona?.rut ? { rut: values.persona.rut } : {}),
      ...(canIdentity && dirty.persona?.nombres
        ? { nombres: values.persona.nombres }
        : {}),
      ...(canIdentity && canEditNombreSocial && dirty.persona?.nombre_social
        ? { nombre_social: values.persona.nombre_social }
        : {}),
      ...(canIdentity && dirty.persona?.apellidos
        ? { apellidos: values.persona.apellidos }
        : {}),
      ...(canIdentity && dirty.persona?.fecha_nacimiento
        ? { fecha_nacimiento: values.persona.fecha_nacimiento }
        : {}),
      ...(canIdentity && dirty.persona?.sexo
        ? { sexo: values.persona.sexo }
        : {}),
      ...(canContact && dirty.persona?.direccion
        ? { direccion: values.persona.direccion }
        : {}),
      ...(canContact && dirty.persona?.telefono
        ? { telefono: values.persona.telefono }
        : {}),
      ...(canContact && dirty.persona?.email
        ? { email: values.persona.email }
        : {}),
    };
    const asignaciones = canCreateAssignment && !values.cambiar_unidad
      ? values.asignaciones.filter(
          (_, index) => Boolean(dirty.asignaciones?.[index]?.rol),
        )
      : [];
    const payload = {
      ...(Object.keys(persona).length ? { persona } : {}),
      ...(canRole && dirty.adulto?.rol_principal
        ? { adulto: values.adulto }
        : {}),
      ...(canCreateAssignment && values.cambiar_unidad && values.asignacion
        ? { asignacion: values.asignacion }
        : {}),
      ...(asignaciones.length ? { asignaciones } : {}),
      ...(canPhoto && values.foto instanceof File ? { foto: values.foto } : {}),
      ...(canPhoto && values.portada instanceof File ? { portada: values.portada } : {}),
      ...(canPhoto && values.restaurar_foto ? { restaurar_foto: true } : {}),
      ...(canPhoto && values.restaurar_portada ? { restaurar_portada: true } : {}),
    };
    if (!Object.keys(payload).length) return;
    try {
      await mutation.mutateAsync(payload);
      toast.success("Adulto actualizado.");
      allowDirtyNavigation();
      navigate(returnTo);
    } catch (error) {
      const apiError = toApiError(error);
      const mapped = mapServerErrors(apiError.error.details, form.setError);
      setGlobalErrors(mapped.length ? mapped : [apiError.error.message]);
    }
  }

  return (
    <Page returnTo={returnTo}>
      {unsavedChangesDialog}
      <form
        className="domain-form"
        noValidate
        onSubmit={form.handleSubmit(submit)}
      >
        <FormErrorSummary
          errors={[
            ...nestedErrors(errors),
            ...globalErrors.map((message) => ({ message })),
          ]}
        />
        {canIdentity ? (
          <fieldset>
            <legend>Identidad</legend>
            <div className="form-grid">
              <FormField
                label="RUT"
                {...form.register("persona.rut")}
                error={errors.persona?.rut?.message}
              />
              <FormField
                label="Nombres"
                {...form.register("persona.nombres")}
                error={errors.persona?.nombres?.message}
              />
              {canEditNombreSocial ? (
                <FormField
                  label="Nombre social (opcional)"
                  {...form.register("persona.nombre_social")}
                  error={errors.persona?.nombre_social?.message}
                />
              ) : null}
              <FormField
                label="Apellidos"
                {...form.register("persona.apellidos")}
                error={errors.persona?.apellidos?.message}
              />
              <FormDatePickerField label="Fecha de nacimiento" control={form.control} name="persona.fecha_nacimiento" error={errors.persona?.fecha_nacimiento?.message} />
              <FormSelect
                label="Sexo"
                options={[
                  { value: "M", label: "Masculino" },
                  { value: "F", label: "Femenino" },
                  { value: "NB", label: "No binario" },
                  { value: "OT", label: "Otro" },
                ]}
                {...form.register("persona.sexo")}
                error={errors.persona?.sexo?.message}
              />
            </div>
          </fieldset>
        ) : null}
        {canContact ? (
          <fieldset>
            <legend>Contacto</legend>
            <div className="form-grid">
              <FormField
                label="Correo"
                type="email"
                {...form.register("persona.email")}
                error={errors.persona?.email?.message}
              />
              <FormField
                label="Teléfono"
                type="tel"
                {...form.register("persona.telefono")}
                error={errors.persona?.telefono?.message}
              />
              <FormField
                label="Dirección"
                {...form.register("persona.direccion")}
                error={errors.persona?.direccion?.message}
              />
            </div>
          </fieldset>
        ) : null}
        {canPhoto ? (
          <fieldset>
            <legend>Imágenes del perfil</legend>
            <DropzoneFileInput
              label="Foto"
              name="foto"
              accept={{
                "image/jpeg": [".jpg", ".jpeg"],
                "image/png": [".png"],
                "image/webp": [".webp"],
              }}
              maxSize={2 * 1024 * 1024}
              file={photoFile}
              kind="image"
              hint="JPG, PNG o WebP; máximo 2 MB."
              error={errors.foto?.message}
              onFileChange={(file) => {
                form.setValue("foto", file, {
                  shouldDirty: true,
                  shouldValidate: true,
                });
                setPreview((current) => {
                  if (current) URL.revokeObjectURL(current);
                  return file ? URL.createObjectURL(file) : null;
                });
              }}
            />
            {preview ? (
              <img
                className="photo-preview"
                src={preview}
                alt="Vista previa de la foto seleccionada"
              />
            ) : null}
            <DropzoneFileInput
              label="Portada"
              name="portada"
              accept={{ "image/jpeg": [".jpg", ".jpeg"], "image/png": [".png"], "image/webp": [".webp"] }}
              maxSize={2 * 1024 * 1024}
              file={coverFile}
              kind="image"
              hint="JPG, PNG o WebP; máximo 2 MB."
              error={errors.portada?.message}
              onFileChange={(file) => form.setValue("portada", file, { shouldDirty: true, shouldValidate: true })}
            />
            <label className="form-checkbox"><input type="checkbox" {...form.register("restaurar_foto")} /> Restaurar foto predeterminada</label>
            <label className="form-checkbox"><input type="checkbox" {...form.register("restaurar_portada")} /> Restaurar portada predeterminada</label>
          </fieldset>
        ) : null}
        {canRole ? (
          <fieldset>
            <legend>Perfil adulto</legend>
            <div className="form-grid">
              <FormSelect
                label="Rol principal"
                options={editableRoles}
                {...form.register("adulto.rol_principal")}
                error={errors.adulto?.rol_principal?.message}
              />
            </div>
          </fieldset>
        ) : null}
        {canCreateAssignment || canHandoffResponsibility ? (
          <details className={styles.assignments}>
            <summary>Asignaciones de unidad</summary>
            <div className={styles.assignmentsContent}>
              {(query.data.data.asignaciones ?? []).length ? (
                <div className={styles.existingAssignments}>
                  {(query.data.data.asignaciones ?? []).map((assignment, index) => (
                    <div className={styles.assignment} key={assignment.id}>
                      <p className={styles.unitName}>{assignment.unidad_nombre}</p>
                      <FormSelect
                        label="Cargo en la unidad"
                        options={unitRoleOptions}
                        {...form.register(`asignaciones.${index}.rol`)}
                        disabled={changingUnit || !canCreateAssignment}
                        error={errors.asignaciones?.[index]?.rol?.message}
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <p>Este adulto no tiene asignaciones de unidad vigentes.</p>
              )}
              {canHandoffResponsibility && currentAssignment && currentAssignment.rol !== "RESPONSABLE" ? (
                <button type="button" className="secondary-link" onClick={() => setConfirmingHandoff(true)}>
                  Designar como responsable de esta unidad
                </button>
              ) : null}
              <section
                className={styles.newAssignment}
                aria-labelledby="nueva-asignacion-title"
              >
                <h2 id="nueva-asignacion-title">
                  {currentAssignment ? "Cambiar unidad" : "Asignar unidad"}
                </h2>
                {destinations.isLoading ? (
                  <p role="status">Cargando unidades autorizadas…</p>
                ) : null}
                {destinations.isError || !assignmentOptions.length ? (
                  <p>
                    {currentAssignment
                      ? "No hay otras unidades autorizadas disponibles para cambiar la unidad."
                      : "No hay unidades autorizadas disponibles para asignar."}
                  </p>
                ) : (
                  <>
                    <label className="form-checkbox">
                      <input
                        type="checkbox"
                        {...form.register("cambiar_unidad")}
                      />{" "}
                      {currentAssignment
                        ? "Cambiar la unidad actual"
                        : "Asignar una unidad"}
                    </label>
                    {changingUnit ? (
                      <div className="form-grid">
                        <FormSelect
                          label="Unidad autorizada"
                          options={assignmentOptions.map((unit) => ({
                            value: String(unit.id),
                            label: `${unit.nombre} · ${unit.grupo_nombre} · ${unit.rama_nombre}`,
                          }))}
                          {...form.register("asignacion.unidad", {
                            valueAsNumber: true,
                          })}
                          error={errors.asignacion?.unidad?.message}
                        />
                        <FormSelect
                          label="Cargo en la unidad"
                          options={(selectedUnit?.roles_permitidos ?? []).map(
                            (role) => ({
                              value: role,
                              label: unitRoleLabels[role],
                            }),
                          )}
                          {...form.register("asignacion.rol")}
                          error={errors.asignacion?.rol?.message}
                        />
                      </div>
                    ) : null}
                  </>
                )}
              </section>
            </div>
          </details>
        ) : null}
        <FormActions
          isSubmitting={mutation.isPending || relevo.isPending}
          submitLabel="Guardar cambios"
        >
          <Link className="secondary-link" to={returnTo}>
            Cancelar
          </Link>
        </FormActions>
      </form>
      {confirmingHandoff && currentAssignment && currentResponsible ? (
        <ConfirmationDialog
          open
          title="Cambiar responsable de la unidad"
          confirmLabel="Confirmar cambio"
          pendingLabel="Cambiando…"
          isPending={relevo.isPending}
          onCancel={() => setConfirmingHandoff(false)}
          onConfirm={() => relevo.mutate({
                  unidadId: currentAssignment.unidad,
                  nuevoResponsableAdultoId: id,
                  responsableActualAdultoId: currentResponsible.adulto,
                }, {
                  onSuccess: () => {
                    toast.success("Responsable de unidad relevado.");
                    setConfirmingHandoff(false);
                    allowDirtyNavigation();
                    navigate(returnTo);
                  },
                  onError: (error) => {
                    const apiError = toApiError(error);
                    setGlobalErrors([apiError.error.message]);
                    setConfirmingHandoff(false);
                  },
                })}
        >
          <p>{query.data.data.persona?.nombre_social || query.data.data.persona?.nombres || "Esta persona"} será responsable. {currentResponsible.adulto_persona_nombre} pasará a Asistente.</p>
        </ConfirmationDialog>
      ) : null}
    </Page>
  );
}

function Page({
  returnTo,
  children,
}: {
  returnTo: string;
  children: React.ReactNode;
}) {
  return (
    <section className="home-feed form-page" aria-labelledby="form-title">
      <article className="home-card">
        <h1 id="form-title">Editar adulto</h1>
        {children}
      </article>
      <BackLink to={returnTo} />
    </section>
  );
}
