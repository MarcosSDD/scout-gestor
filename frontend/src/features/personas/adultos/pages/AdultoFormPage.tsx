import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";

import { toApiError } from "../../../../api/errors";
import { applyDrfErrors } from "../../../../shared/forms/applyDrfErrors";
import { FormActions } from "../../../../shared/forms/FormActions";
import { FormErrorSummary } from "../../../../shared/forms/FormErrorSummary";
import { FormSelect } from "../../../../shared/forms/FormSelect";
import { allowDirtyNavigation } from "../../../../shared/forms/useDirtyNavigationGuard";
import { useUnsavedChanges } from "../../../../shared/forms/useUnsavedChanges";
import { FormPage, QueryFormState } from "../../common/forms/PersonaFormLayout";
import { errorsForSummary, idFromParam } from "../../common/forms/personaFormUtils";
import { useAdultoMutation } from "../hooks/useAdultosMutations";
import { useAdultoDetailQuery } from "../hooks/useAdultosQueries";
import { adultoEdicionSchema, type AdultoEdicionFormValues } from "../schemas/adultosSchemas";

const rolPrincipalLabels: Record<string, string> = {
  DIRIGENTE: "Dirigente",
  GUIADORA: "Guiadora",
  RESP_GRUPO: "Responsable de grupo",
  APODERADO: "Apoderado",
  COLABORADOR: "Colaborador",
};

export function AdultoFormPage() {
  const id = idFromParam(useParams().adultoId);
  const returnTo = `/app/personas/adultos/${id}`;
  const query = useAdultoDetailQuery(id);
  const mutation = useAdultoMutation(id);
  const navigate = useNavigate();
  const [globalErrors, setGlobalErrors] = useState<string[]>([]);
  const form = useForm<AdultoEdicionFormValues>({
    resolver: zodResolver(adultoEdicionSchema),
    defaultValues: { rol_principal: "DIRIGENTE" },
  });
  const editableRoles = query.data?.meta?.roles_editables ?? [];
  useEffect(() => {
    const role = query.data?.data?.rol_principal;
    const allowed = query.data?.meta?.roles_editables ?? [];
    if (!allowed.length) return;
    // Keep the current profile when it is still assignable; otherwise fall
    // back to the first role the backend authorizes.
    form.reset({
      rol_principal: (role && allowed.includes(role)
        ? role
        : allowed[0]) as AdultoEdicionFormValues["rol_principal"],
    });
  }, [form, query.data]);
  const unsavedChangesDialog = useUnsavedChanges(form.formState.isDirty);
  if (query.isLoading || query.isError)
    return (
      <>
        {unsavedChangesDialog}
        <QueryFormState
          title="Editar adulto"
          isLoading={query.isLoading}
          error={query.isError ? query.error : null}
    returnTo={returnTo}
        />
      </>
    );
  if (
    !query.data?.data ||
    query.data.meta?.permissions?.can_edit !== true ||
    !editableRoles.length
  )
    return (
      <FormPage title="Editar adulto" returnTo={returnTo}>
        {unsavedChangesDialog}
        <p role="alert">El backend no permite editar esta ficha.</p>
      </FormPage>
    );
  return (
    <FormPage title="Editar adulto" returnTo={returnTo}>
      {unsavedChangesDialog}
      <form
        className="domain-form"
        noValidate
        onSubmit={form.handleSubmit(async (values) => {
          setGlobalErrors([]);
          try {
            await mutation.mutateAsync(values);
            toast.success("Adulto actualizado.");
            allowDirtyNavigation();
            navigate(returnTo);
          } catch (error) {
            const apiError = toApiError(error);
            setGlobalErrors(
              applyDrfErrors(apiError.error.details, form.setError, [
                "rol_principal",
              ]),
            );
          }
        })}
      >
        <FormErrorSummary
          errors={errorsForSummary(form.formState.errors, globalErrors)}
        />
        <fieldset>
          <legend>Perfil adulto</legend>
          <div className="form-grid">
            <FormSelect
              label="Rol principal"
              options={editableRoles.map((role) => ({
                value: role,
                label: rolPrincipalLabels[role] ?? role,
              }))}
              {...form.register("rol_principal")}
              error={form.formState.errors.rol_principal?.message}
              hint="Solo se ofrecen los perfiles autorizados para tu alcance."
            />
          </div>
        </fieldset>
        <FormActions
          isSubmitting={mutation.isPending}
          submitLabel="Guardar cambios"
        >
          <Link className="secondary-link" to={returnTo}>
            Cancelar
          </Link>
        </FormActions>
      </form>
    </FormPage>
  );
}
