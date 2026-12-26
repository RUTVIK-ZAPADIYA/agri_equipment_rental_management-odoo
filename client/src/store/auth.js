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
  register: async (details) => {
    const { data } = await api.post('/auth/register', details);
    set({
      pendingChallenge: data.data,
      user: null,
      permissions: [],
      connectionError: false,
    });
  },
  verifyOtp: async (otp) => {
    const registration = get().pendingChallenge.purpose === 'registration';
    const { data } = await api.post(
      registration ? '/auth/verify-registration' : '/auth/verify-otp',
      {
        challengeId: get().pendingChallenge.challengeId,
        otp,
      },
    );
    if (registration) set({ pendingChallenge: null });
    else set({ ...data.data, pendingChallenge: null, connectionError: false });
    return data.data;
  },
  resendOtp: async () => {
    const { data } = await api.post(
      get().pendingChallenge.purpose === 'registration'
        ? '/auth/resend-registration-otp'
        : '/auth/resend-otp',
      {
        challengeId: get().pendingChallenge.challengeId,
      },
    );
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
