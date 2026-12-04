import { createContext, useContext } from 'react';

// ---- global actions (modals owned by the app shell) ---------------------------------
const ActionsCtx = createContext({ newProject: () => {}, newTransaction: () => {}, editTransaction: () => {} });
export const useActions = () => useContext(ActionsCtx);
export const ActionsProvider = ActionsCtx.Provider;
