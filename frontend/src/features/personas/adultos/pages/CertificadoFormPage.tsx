import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";

import { toApiError } from "../../../../api/errors";
import { applyDrfErrors } from "../../../../shared/forms/applyDrfErrors";
import { DropzoneFileInput } from "../../../../shared/forms/DropzoneFileInput";
import { FormActions } from "../../../../shared/forms/FormActions";
import { FormErrorSummary } from "../../../../shared/forms/FormErrorSummary";
import { FormField } from "../../../../shared/forms/FormField";
import { allowDirtyNavigation } from "../../../../shared/forms/useDirtyNavigationGuard";
import { useUnsavedChanges } from "../../../../shared/forms/useUnsavedChanges";
import { FormPage, QueryFormState } from "../../common/forms/PersonaFormLayout";
import { errorsForSummary, idFromParam } from "../../common/forms/personaFormUtils";
import { useCertificadoMutation } from "../hooks/useAdultosMutations";
import { useAdultoDetailQuery } from "../hooks/useAdultosQueries";
import { certificadoSchema, type CertificadoFormValues } from "../schemas/adultosSchemas";

export function CertificadoFormPage() {
  const id = idFromParam(useParams().adultoId);
  const returnTo = `/app/personas/adultos/${id}`;
  const query = useAdultoDetailQuery(id);
  const mutation = useCertificadoMutation(id);
  const navigate = useNavigate();
  const [globalErrors, setGlobalErrors] = useState<string[]>([]);
  const form = useForm<CertificadoFormValues>({
    resolver: zodResolver(certificadoSchema),
    defaultValues: {
      certificado_vigencia_hasta: "",
      certificado_inhabilidades: undefined as never,
    },
  });
  const certificateFile = useWatch({
    control: form.control,
    name: "certificado_inhabilidades",
  });
  useEffect(() => {
    if (query.data?.data)
      form.reset({
        certificado_vigencia_hasta:
          query.data.data.certificado_vigencia_hasta ?? "",
        certificado_inhabilidades: undefined as never,
      });
  }, [form, query.data]);
  const unsavedChangesDialog = useUnsavedChanges(form.formState.isDirty);
  if (query.isLoading || query.isError)
    return (
      <>
        {unsavedChangesDialog}
        <QueryFormState
          title="Renovar certificado de inhabilidades"
          isLoading={query.isLoading}
          error={query.isError ? query.error : null}
          returnTo={returnTo}
        />
      </>
    );
  if (!query.data?.data || !query.data.meta?.permissions?.can_renew_certificate)
    return (
      <FormPage title="Renovar certificado de inhabilidades" returnTo={returnTo}>
        {unsavedChangesDialog}
        <p role="alert">El backend no permite renovar este certificado.</p>
      </FormPage>
    );
  return (
    <FormPage title="Renovar certificado de inhabilidades" returnTo={returnTo}>
      {unsavedChangesDialog}
      <form
        className="domain-form"
        noValidate
        onSubmit={form.handleSubmit(async (values) => {
          try {
            await mutation.mutateAsync(values);
            toast.success("Certificado actualizado.");
            allowDirtyNavigation();
            navigate(returnTo);
          } catch (error) {
            const apiError = toApiError(error);
            setGlobalErrors(
              applyDrfErrors(apiError.error.details, form.setError, [
                "certificado_vigencia_hasta",
                "certificado_inhabilidades",
              ]),
            );
          }
        })}
      >
        <FormErrorSummary
          errors={errorsForSummary(form.formState.errors, globalErrors)}
        />
        <fieldset>
          <legend>Documento y vigencia</legend>
          <div className="form-grid">
            <FormField
              label="Vigente hasta"
              type="date"
              {...form.register("certificado_vigencia_hasta")}
              error={form.formState.errors.certificado_vigencia_hasta?.message}
            />
            <DropzoneFileInput
              label="Certificado PDF"
              name="certificado_inhabilidades"
              accept={{ "application/pdf": [".pdf"] }}
              maxSize={5 * 1024 * 1024}
              file={certificateFile}
              hint="PDF de hasta 5 MB."
              onFileChange={(file) =>
                form.setValue(
                  "certificado_inhabilidades",
                  file as never,
                  { shouldDirty: true, shouldValidate: true },
                )
              }
              error={form.formState.errors.certificado_inhabilidades?.message}
            />
          </div>
        </fieldset>
        <FormActions
          isSubmitting={mutation.isPending}
          submitLabel="Renovar certificado"
        />
      </form>
    </FormPage>
  );
}
