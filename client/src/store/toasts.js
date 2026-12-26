import { create } from 'zustand';
export const useToasts = create((set) => ({
  items: [],
  add: (message, type = 'success') => {
    const id = crypto.randomUUID();
    set((s) => ({ items: [...s.items.slice(-2), { id, message, type }] }));
    setTimeout(
      () => set((s) => ({ items: s.items.filter((t) => t.id !== id) })),
      6000,
    );
  },
  dismiss: (id) => set((s) => ({ items: s.items.filter((t) => t.id !== id) })),
}));
