import { create } from 'zustand';
import { api } from '../services/api';
export const useAuth = create((set, get) => ({
  user: null,
  permissions: [],
  loading: true,
  connectionError: false,
  initialize: async () => {
    set({ loading: true, connectionError: false });
    try {
      const { data } = await api.get('/auth/me');
      set({ ...data.data, loading: false });
    } catch (error) {
      set({
        user: null,
        permissions: [],
        loading: false,
        connectionError: error.response?.status !== 401,
      });
    }
  },
  login: async (credentials) => {
    const { data } = await api.post('/auth/login', credentials);
    set({ ...data.data, connectionError: false });
  },
  logout: async () => {
    await api.post('/auth/logout');
    set({ user: null, permissions: [] });
  },
  clear: () => set({ user: null, permissions: [] }),
  can: (permission) =>
    get().permissions.some((p) => p === '*' || p === permission),
}));
