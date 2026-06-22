"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import ModernSnackbar, { type ModernSnackbarSeverity } from "@/components/ModernSnackbar";

/**
 * App-wide transient feedback. Mounts a single ModernSnackbar; any component
 * calls `useSnackbar().success("Đã lưu")` etc. Use for transient confirmations
 * and action results; persistent/inline messages use ModernAlert instead.
 */
interface SnackbarApi {
  show: (message: ReactNode, severity?: ModernSnackbarSeverity) => void;
  success: (message: ReactNode) => void;
  error: (message: ReactNode) => void;
  info: (message: ReactNode) => void;
  warning: (message: ReactNode) => void;
}

const SnackbarCtx = createContext<SnackbarApi | null>(null);

export function SnackbarProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{
    open: boolean;
    message: ReactNode;
    severity: ModernSnackbarSeverity;
  }>({
    open: false,
    message: "",
    severity: "info",
  });

  const show = useCallback((message: ReactNode, severity: ModernSnackbarSeverity = "info") => {
    setState({ open: true, message, severity });
  }, []);

  const api = useMemo<SnackbarApi>(
    () => ({
      show,
      success: (m) => show(m, "success"),
      error: (m) => show(m, "error"),
      info: (m) => show(m, "info"),
      warning: (m) => show(m, "warning"),
    }),
    [show],
  );

  return (
    <SnackbarCtx.Provider value={api}>
      {children}
      <ModernSnackbar
        open={state.open}
        message={state.message}
        severity={state.severity}
        onClose={() => setState((s) => ({ ...s, open: false }))}
      />
    </SnackbarCtx.Provider>
  );
}

export function useSnackbar(): SnackbarApi {
  const ctx = useContext(SnackbarCtx);
  if (!ctx) throw new Error("useSnackbar must be used within SnackbarProvider");
  return ctx;
}
