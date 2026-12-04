import { createContext, useContext } from 'react';

// ---- config ----------------------------------------------------------------------
const ConfigCtx = createContext({ currency: 'PHP', today: '', ai: { enabled: false } });
export const useConfig = () => useContext(ConfigCtx);
export const ConfigProvider = ConfigCtx.Provider;
