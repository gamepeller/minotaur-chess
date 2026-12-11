import { createContext, useContext, type ReactNode } from 'react';
import { useStore, type StoreApi } from 'zustand';
import { workbenchStore, type WorkbenchState } from './workbenchStore';

const WorkbenchStoreContext = createContext<StoreApi<WorkbenchState>>(workbenchStore);

export function WorkbenchStoreProvider({
  store,
  children,
}: {
  store: StoreApi<WorkbenchState>;
  children: ReactNode;
}) {
  return (
    <WorkbenchStoreContext.Provider value={store}>
      {children}
    </WorkbenchStoreContext.Provider>
  );
}

export function useWorkbenchStoreApi(): StoreApi<WorkbenchState> {
  return useContext(WorkbenchStoreContext);
}

export function useWorkbenchStore<T>(selector: (state: WorkbenchState) => T): T {
  const store = useContext(WorkbenchStoreContext);
  return useStore(store, selector);
}
