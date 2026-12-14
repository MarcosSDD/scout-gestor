export type PaginatedMeta = {
  count: number;
  next: string | null;
  previous: string | null;
  page?: number;
  page_size?: number;
};

export type ApiSuccess<TData, TMeta = unknown> = {
  success: true;
  message: string;
  data: TData;
  meta?: TMeta;
};

export type ApiError = {
  success: false;
  error: {
    code: string;
    message: string;
    details: unknown;
    /** HTTP status when the error originated in an HTTP response. */
    status: number | null;
  };
};

export type DetailPermissions = {
  can_edit?: boolean;
  can_edit_persona?: boolean;
  can_edit_identity?: boolean;
  can_edit_contact?: boolean;
  can_edit_profile_data?: boolean;
  can_edit_relationships?: boolean;
  can_manage_beneficiaries?: boolean;
  can_replace_photo?: boolean;
  can_download_photo?: boolean;
  can_replace_portada?: boolean;
  can_download_portada?: boolean;
  can_download_certificate?: boolean;
  can_manage_progression?: boolean;
  can_view_medical_records?: boolean;
  can_edit_committee?: boolean;
  can_reassign_unit?: boolean;
  can_renew_certificate?: boolean;
  can_create_unit?: boolean;
  can_create_subgroup?: boolean;
  can_manage_memberships?: boolean;
  can_manage_adult_assignments?: boolean;
  can_manage_branding?: boolean;
  can_assign_leader?: boolean;
  can_reassign?: boolean;
  can_edit_role?: boolean;
  can_add_apoderado?: boolean;
  can_send_invitation?: boolean;
  can_deactivate?: boolean;
  can_reactivate?: boolean;
};

/** Consequences calculated by the API before a beneficiary deactivation. */
export type BeneficiarioDeactivationPreview = {
  can_deactivate?: boolean;
  beneficiario_activo?: boolean;
  apoderados_activos?: number;
  apoderados_que_se_deshabilitaran?: number;
  unidades?: Array<{ id: number; nombre: string }>;
};

export type DetailMeta = {
  permissions?: DetailPermissions;
  deactivation?: BeneficiarioDeactivationPreview;
  /**
   * Adult-profile roles the actor may assign. Kept outside `permissions`
   * because that contract is strictly boolean.
   */
  roles_editables?: string[];
  responsable_relevo_unidad_ids?: number[];
  catalogos?: {
    roles_principales?: Array<{ value: string; label: string }>;
    cargos_unidad?: Array<{
      value: "RESPONSABLE" | "ASISTENTE" | "COLABORADOR";
      label: string;
    }>;
  };
};
