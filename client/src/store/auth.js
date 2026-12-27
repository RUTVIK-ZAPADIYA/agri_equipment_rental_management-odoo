import { create } from 'zustand';
import { api } from '../services/api';
import { forget } from '../services/cache';
import { session } from '../portals/operator/engine';
// Operators keep working without a connection, so their session is remembered on the phone.
const remember = ({ user, permissions }) =>
  user.role === 'Operator'
    ? session.set({ user, permissions })
    : session.clear();
export const useAuth = create((set, get) => ({
  user: null,
  permissions: [],
  loading: true,
  connectionError: false,
  pendingChallenge: null,
  initialize: async () => {
    set({ loading: !get().user, connectionError: false });
    const saved = !get().user && (await session.get());
    if (saved) set({ ...saved, loading: false });
    try {
      const { data } = await api.get('/auth/me');
      set({ ...data.data, loading: false });
      await remember(data.data);
    } catch (error) {
      const refused = error.response?.status === 401;
      if (refused) await session.clear();
      // Without an answer nobody is signed out; the server checks again on the next request.
      if (!refused && get().user)
        return set({ loading: false, connectionError: true });
      set({
        user: null,
        permissions: [],
        loading: false,
        connectionError: !refused,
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
    if (data.data.portal) {
      // A farmer: that portal has its own session and starts afresh.
      forget();
      window.location.assign(data.data.portal);
    } else if (registration) set({ pendingChallenge: null });
    else {
      await remember(data.data);
      set({ ...data.data, pendingChallenge: null, connectionError: false });
    }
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
  /** Takes over what someone changed in their own profile. */
  update: (profile) => {
    const { permissions } = get();
    set({ user: profile });
    remember({ user: profile, permissions });
  },
  logout: async () => {
    await api.post('/auth/logout');
    forget();
    await session.clear();
    set({ user: null, permissions: [], pendingChallenge: null });
  },
  clear: () => {
    forget();
    session.clear();
    set({ user: null, permissions: [], pendingChallenge: null });
  },
  can: (permission) =>
    get().permissions.some((p) => p === '*' || p === permission),
}));
