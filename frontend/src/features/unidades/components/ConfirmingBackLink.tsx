import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import { UnsavedChangesDialog } from "../../../shared/forms/UnsavedChangesDialog";
import { allowDirtyNavigation } from "../../../shared/forms/useDirtyNavigationGuard";
import { BackLink } from "../../../shared/ui/BackLink";

export function ConfirmingBackLink({
  dirty,
  to = "/app/unidades",
}: {
  dirty: boolean;
  to?: string;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const navigate = useNavigate();
  if (!dirty) return <BackLink to={to} />;
  return (
    <>
      <BackLink
        buttonRef={(node) => {
          triggerRef.current = node;
        }}
        onClick={() => setOpen(true)}
      />
      <UnsavedChangesDialog
        open={open}
        restoreFocusRef={triggerRef}
        onContinueEditing={() => setOpen(false)}
        onDiscard={() => {
          allowDirtyNavigation();
          navigate(to);
        }}
      />
    </>
  );
}
