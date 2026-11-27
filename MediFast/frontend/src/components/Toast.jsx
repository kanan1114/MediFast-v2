import React, { createContext, useCallback, useContext, useState } from "react";
import { CircleCheck, TriangleAlert, Info, X } from "lucide-react";

const ToastContext = createContext(null);
let nextId = 1;

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const dismiss = useCallback(id => setToasts(t => t.filter(x => x.id !== id)), []);

  const push = useCallback((message, type = "success") => {
    const id = nextId++;
    setToasts(t => [...t.slice(-2), { id, message, type }]);
    setTimeout(() => dismiss(id), type === "error" ? 5000 : 3000);
  }, [dismiss]);

  const toast = {
    success: m => push(m, "success"),
    error: m => push(m, "error"),
    info: m => push(m, "info")
  };

  const Icon = { success: CircleCheck, error: TriangleAlert, info: Info };

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="toast-stack" aria-live="polite">
        {toasts.map(t => {
          const I = Icon[t.type];
          return (
            <div className={`toast toast-${t.type}`} key={t.id} role="status">
              <I size={18} />
              <span>{t.message}</span>
              <button aria-label="Dismiss" onClick={() => dismiss(t.id)}><X size={15} /></button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
