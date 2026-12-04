import { createContext, useCallback, useContext, useState } from 'react';

// ---- data version: bump() makes every useFetch refetch --------------------------
const DataCtx = createContext({ version: 0, bump: () => {} });
export const useData = () => useContext(DataCtx);

// ---- toasts --------------------------------------------------------------------
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);

export function Providers({ children }) {
  const [version, setVersion] = useState(0);
  const bump = useCallback(() => setVersion((v) => v + 1), []);
  const [toasts, setToasts] = useState([]);
  const push = useCallback((message, kind = 'ok') => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t, { id, message, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'err' ? 6000 : 3000);
  }, []);
  return (
    <DataCtx.Provider value={{ version, bump }}>
      <ToastCtx.Provider value={push}>
        {children}
        <div className="toasts" role="status" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`toast ${t.kind}`}>{t.message}</div>
          ))}
        </div>
      </ToastCtx.Provider>
    </DataCtx.Provider>
  );
}
