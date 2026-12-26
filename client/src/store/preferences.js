import { create } from 'zustand';
import { persist } from 'zustand/middleware';
// Interface preferences for this browser. Never store business records or credentials here.
export const usePreferences = create(
  persist(
    (set) => ({
      theme: 'light',
      collapsed: false,
      groups: {},
      tables: {},
      set: (values) => set(values),
      setTable: (id, values) =>
        set((s) => ({
          tables: { ...s.tables, [id]: { ...s.tables[id], ...values } },
        })),
    }),
    { name: 'agridesk-preferences', version: 1 },
  ),
);
