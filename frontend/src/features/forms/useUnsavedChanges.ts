import { useDirtyNavigationGuard } from "./useDirtyNavigationGuard";

/** Render the returned dialog: registering the guard alone would block without a way to confirm. */
export function useUnsavedChanges(isDirty: boolean) {
  return useDirtyNavigationGuard(isDirty);
}
