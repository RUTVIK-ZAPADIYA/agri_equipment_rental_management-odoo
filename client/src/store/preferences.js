import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { currentYear } from '../utils/period';
// Interface preferences for this browser. Never store business records or credentials here.
export const usePreferences = create(
  persist(
    (set) => ({
      theme: 'light',
      density: 'comfortable',
      collapsed: false,
      groups: {},
      yearStart: 4,
      year: null,
      pageSize: 15,
      mutedAlerts: [],
      dashboard: { order: [], hidden: [] },
      letterhead: { name: '', address: '', phone: '', taxId: '' },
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
// The selected financial year, or the running one when none is chosen.
export function useFinancialYear() {
  const { year, yearStart } = usePreferences();
  return { year: year ?? currentYear(yearStart), yearStart };
}
