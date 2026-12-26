import { create } from 'zustand';
import { api } from '../services/api';
export const useAuth = create((set, get) => ({
  user: null,
  permissions: [],
  loading: true,
  connectionError: false,
  pendingChallenge: null,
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
    set({
      pendingChallenge: data.data,
      user: null,
      permissions: [],
      connectionError: false,
    });
  },
  verifyOtp: async (otp) => {
    const { data } = await api.post('/auth/verify-otp', {
      challengeId: get().pendingChallenge.challengeId,
      otp,
    });
    set({ ...data.data, pendingChallenge: null, connectionError: false });
  },
  resendOtp: async () => {
    const { data } = await api.post('/auth/resend-otp', {
      challengeId: get().pendingChallenge.challengeId,
    });
    set({ pendingChallenge: data.data });
  },
  cancelOtp: () => set({ pendingChallenge: null }),
  logout: async () => {
    await api.post('/auth/logout');
    set({ user: null, permissions: [], pendingChallenge: null });
  },
  clear: () => set({ user: null, permissions: [], pendingChallenge: null }),
  can: (permission) =>
    get().permissions.some((p) => p === '*' || p === permission),
}));
