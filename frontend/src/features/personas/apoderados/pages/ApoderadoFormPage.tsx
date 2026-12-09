import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";

import { toApiError } from "../../../../api/errors";
import { FormActions } from "../../../../shared/forms/FormActions";
import { FormErrorSummary } from "../../../../shared/forms/FormErrorSummary";
import { FormField } from "../../../../shared/forms/FormField";
import { FormSelect } from "../../../../shared/forms/FormSelect";
import { allowDirtyNavigation } from "../../../../shared/forms/useDirtyNavigationGuard";
import { useUnsavedChanges } from "../../../../shared/forms/useUnsavedChanges";
import { FormPage, QueryFormState } from "../../common/forms/PersonaFormLayout";
import { idFromParam } from "../../common/forms/personaFormUtils";
import { nestedErrorsForSummary } from "../../common/forms/nestedErrorsForSummary";
import { applyApoderadoEdicionServerErrors } from "../forms/applyApoderadoEdicionServerErrors";
import { useApoderadoEdicionMutation } from "../hooks/useApoderadosMutations";
import { useApoderadoEdicionQuery } from "../hooks/useApoderadosQueries";
import { apoderadoEdicionPayloadSchema, apoderadoEdicionSchema, type ApoderadoEdicionFormValues } from "../schemas/apoderadosSchemas";
import styles from "./ApoderadoFormPage.module.css";

export function ApoderadoFormPage() {
  const id = idFromParam(useParams().apoderadoId);
  const detailPath = `/app/personas/apoderados/${id}`;
  const query = useApoderadoEdicionQuery(id);
  const mutation = useApoderadoEdicionMutation(id);
  const navigate = useNavigate();
  const [globalErrors, setGlobalErrors] = useState<string[]>([]);
  const form = useForm<ApoderadoEdicionFormValues>({
    resolver: zodResolver(apoderadoEdicionSchema),
    defaultValues: { persona: {}, relaciones: [] },
  });
  const data = query.data?.data;
  const permissions = query.data?.meta?.permissions;
  const canIdentity = Boolean(permissions?.can_edit_identity);
  const canContact = Boolean(permissions?.can_edit_contact);
  const canEditRelations = Boolean(permissions?.can_edit_relationships);
  useEffect(() => {
    if (!data || form.formState.isDirty) return;
    form.reset({
      persona: {
        ...(canIdentity
          ? {
              rut: data.persona.rut ?? "",
              nombres: data.persona.nombres ?? "",
              apellidos: data.persona.apellidos ?? "",
              fecha_nacimiento: data.persona.fecha_nacimiento ?? "",
              sexo: ["M", "F", "NB", "OT"].includes(data.persona.sexo ?? "")
                ? (data.persona.sexo as "M" | "F" | "NB" | "OT")
                : "",
            }
          : {}),
        ...(canContact
          ? {
              direccion: data.persona.direccion ?? "",
              telefono: data.persona.telefono ?? "",
              email: data.persona.email ?? "",
            }
          : {}),
      },
      relaciones: data.relaciones.map((relation) => ({
        id: relation.id,
        parentesco: relation.parentesco,
        autoriza_salidas_terreno: relation.autoriza_salidas_terreno,
        fecha_autorizacion: relation.fecha_autorizacion ?? "",
      })),
    });
  }, [canContact, canEditRelations, canIdentity, data, form]);
  const unsavedChangesDialog = useUnsavedChanges(form.formState.isDirty);
  if (query.isLoading || query.isError)
    return (
      <>
        {unsavedChangesDialog}
        <QueryFormState
          title="Editar apoderado"
          isLoading={query.isLoading}
          error={query.isError ? query.error : null}
          returnTo={detailPath}
        />
      </>
    );
  if (!data)
    return (
      <FormPage
        title="Editar apoderado"
        returnTo={detailPath}
      >
        {unsavedChangesDialog}
        <p role="alert">El backend no permite editar esta ficha.</p>
      </FormPage>
    );
  const dirty = form.formState.dirtyFields;
  const errors = form.formState.errors;
  const hasEditableSection = canIdentity || canContact || canEditRelations;
  async function submit(values: ApoderadoEdicionFormValues) {
    setGlobalErrors([]);
    const persona = {
      ...(canIdentity && dirty.persona?.rut ? { rut: values.persona.rut } : {}),
      ...(canIdentity && dirty.persona?.nombres
        ? { nombres: values.persona.nombres }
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
    const relaciones = canEditRelations
      ? values.relaciones.flatMap((relation, index) => {
          const relationDirty = dirty.relaciones?.[index];
          if (!relationDirty) return [];
          const update = {
            id: relation.id,
            ...(relationDirty.parentesco
              ? { parentesco: relation.parentesco }
              : {}),
            ...(relationDirty.autoriza_salidas_terreno
              ? { autoriza_salidas_terreno: relation.autoriza_salidas_terreno }
              : {}),
            ...(relationDirty.fecha_autorizacion
              ? { fecha_autorizacion: relation.fecha_autorizacion }
              : {}),
          };
          return Object.keys(update).length > 1 ? [update] : [];
        })
      : [];
    const payload = apoderadoEdicionPayloadSchema.parse({
      ...(Object.keys(persona).length ? { persona } : {}),
      ...(relaciones.length ? { relaciones } : {}),
    });
    if (!Object.keys(payload).length) return;
    try {
      await mutation.mutateAsync(payload);
      toast.success("Apoderado actualizado.");
      allowDirtyNavigation();
      navigate(detailPath);
    } catch (error) {
      const apiError = toApiError(error);
      const global = applyApoderadoEdicionServerErrors(
        apiError.error.details,
        form.setError,
      );
      setGlobalErrors(global.length ? global : [apiError.error.message]);
    }
  }
  return (
    <FormPage
      title="Editar apoderado"
      returnTo={detailPath}
    >
      {unsavedChangesDialog}
      {hasEditableSection ? (
        <form
          className="domain-form"
          noValidate
          onSubmit={form.handleSubmit(submit)}
        >
          <FormErrorSummary
            errors={[
              ...nestedErrorsForSummary(errors),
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
                <FormField
                  label="Apellidos"
                  {...form.register("persona.apellidos")}
                  error={errors.persona?.apellidos?.message}
                />
                <FormField
                  label="Fecha de nacimiento"
                  type="date"
                  {...form.register("persona.fecha_nacimiento")}
                  error={errors.persona?.fecha_nacimiento?.message}
                />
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
          {data.relaciones.length ? (
            <fieldset className={styles.relationshipsFieldset}>
              <legend>Relaciones y autorizaciones</legend>
              <p className={styles.relationshipsNotice}>
                Puedes actualizar estas relaciones dentro del mismo grupo. Esto no
                otorga acceso a las fichas, progresiones ni archivos de
                beneficiarios de otras unidades.
              </p>
              <div className={styles.relationshipList}>
                {data.relaciones.map((relation, index) => (
                  <section
                    key={relation.id}
                    className={styles.relationshipCard}
                    aria-labelledby={`relacion-${relation.id}`}
                  >
                    <div className={styles.relationshipHeader}>
                      <h2 id={`relacion-${relation.id}`}>
                        {relation.beneficiario.nombres}{" "}
                        {relation.beneficiario.apellidos}
                      </h2>
                      <p>
                        {[
                          relation.beneficiario.rama_nombre,
                          relation.beneficiario.unidad_nombre,
                        ]
                          .filter(Boolean)
                          .join(" · ") || "Beneficiario asociado"}
                      </p>
                    </div>
                    {canEditRelations ? (
                      <div className={styles.relationshipFields}>
                        <FormSelect
                          label="Parentesco"
                          options={[
                            { value: "PADRE", label: "Padre" },
                            { value: "MADRE", label: "Madre" },
                            { value: "TUTOR", label: "Tutor" },
                            { value: "ABUELO", label: "Abuelo/a" },
                            { value: "OTRO", label: "Otro" },
                          ]}
                          {...form.register(`relaciones.${index}.parentesco`)}
                          error={errors.relaciones?.[index]?.parentesco?.message}
                        />
                        <FormField
                          label="Fecha de autorización"
                          type="date"
                          {...form.register(
                            `relaciones.${index}.fecha_autorizacion`,
                          )}
                          error={
                            errors.relaciones?.[index]?.fecha_autorizacion
                              ?.message
                          }
                        />
                        <label className={`form-checkbox ${styles.authorization}`}>
                          <input
                            type="checkbox"
                            {...form.register(
                              `relaciones.${index}.autoriza_salidas_terreno`,
                            )}
                          />{" "}
                          Autoriza salidas a terreno
                        </label>
                      </div>
                    ) : (
                      <p className={styles.relationshipSummary}>
                        Parentesco: {relation.parentesco}.{" "}
                        {relation.autoriza_salidas_terreno
                          ? `Autoriza salidas${relation.fecha_autorizacion ? ` desde ${relation.fecha_autorizacion}` : ""}.`
                          : "No autoriza salidas a terreno."}
                      </p>
                    )}
                  </section>
                ))}
              </div>
            </fieldset>
          ) : null}
          <FormActions
            isSubmitting={mutation.isPending}
            submitLabel="Guardar cambios"
          >
            <Link className="secondary-link" to={detailPath}>
              Cancelar
            </Link>
          </FormActions>
        </form>
      ) : (
        <p role="alert">
          El backend no permite editar los datos de esta ficha.
        </p>
      )}
    </FormPage>
  );
}
