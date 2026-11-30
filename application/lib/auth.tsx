import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ApiError, api, authStorage, setSessionTokenProvider, tokenStore } from './api';
import { Me } from './types';
import { createClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import { GoogleSignin, isSuccessResponse } from '@react-native-google-signin/google-signin';
type AuthContextValue = { me: Me | null; loading: boolean; login: (email: string, password: string) => Promise<void>; signup: (email: string, password: string) => Promise<void>; loginWithGoogle: () => Promise<void>; logout: () => Promise<void>; refresh: () => Promise<void> };
const AuthContext = createContext<AuthContextValue | null>(null);
export function AuthProvider({ children }: React.PropsWithChildren) {
  const queryClient = useQueryClient();
  const [me, setMe] = useState<Me | null>(null); const [loading, setLoading] = useState(true);
  const supabase = useMemo(() => { const url = process.env.EXPO_PUBLIC_SUPABASE_URL; const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY; return url && key ? createClient(url, key, { auth: { storage: authStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false, flowType: "pkce" } }) : null; }, []);
  const refresh = useCallback(async () => {
    try {
      if (!(await tokenStore.get())) { setMe(null); return; }
      setMe(await api.get<Me>('/auth/me'));
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) setMe(null);
    } finally { setLoading(false); }
  }, []);
  useEffect(() => {
    if (!supabase) { void refresh(); return; }
    setSessionTokenProvider(async () => {
      const { data, error } = await supabase.auth.getSession();
      if (error) throw error;
      return data.session?.access_token ?? null;
    });
    const manageRefresh = (state: string) => {
      if (state === 'active') void supabase.auth.startAutoRefresh();
      else void supabase.auth.stopAutoRefresh();
    };
    manageRefresh(AppState.currentState);
    const appState = AppState.addEventListener('change', manageRefresh);
    const auth = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        queryClient.clear();
        setMe(null);
      }
    });
    void refresh();
    const finishOAuth = async (url: string | null) => {
      if (!url) return;
      const parsed = Linking.parse(url);
      const code = typeof parsed.queryParams?.code === 'string' ? parsed.queryParams.code : undefined;
      if (!code) return;
      const result = await supabase.auth.exchangeCodeForSession(code);
      if (result.error) throw result.error;
      if (result.data.session?.access_token && result.data.user) {

        await api.post('/auth/sync', { email: result.data.user.email, supabaseId: result.data.user.id });
        await refresh();
      }
    };
    void Linking.getInitialURL().then(finishOAuth).catch(() => undefined);
    const subscription = Linking.addEventListener('url', ({ url }) => { void finishOAuth(url).catch(() => undefined); });
    return () => {
      setSessionTokenProvider();
      subscription.remove();
      appState.remove();
      auth.data.subscription.unsubscribe();
      void supabase.auth.stopAutoRefresh();
    };
  }, [queryClient, refresh, supabase]);
  const authenticate = useCallback(async (path: string, email: string, password: string) => { if (supabase) { const result = path.endsWith('signup') ? await supabase.auth.signUp({ email: email.trim().toLowerCase(), password }) : await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password }); if (result.error) throw result.error; if (result.data.session?.access_token && result.data.user) { await api.post('/auth/sync', { email: result.data.user.email, supabaseId: result.data.user.id }); const current = await api.get<Me>('/auth/me'); setMe(current); setLoading(false); return; } throw new Error('Check your email to confirm your account.'); } const result = await api.post<{ token: string }>(path, { email: email.trim().toLowerCase(), password }); await tokenStore.set(result.token); await refresh(); }, [refresh, supabase]);
  const loginWithGoogle = useCallback(async () => {
    if (!supabase) throw new Error('Google sign-in is not configured on the Sankalp backend.');
    const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim();
    if (!webClientId) throw new Error('Native Google sign-in needs EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID from the Supabase Google provider configuration.');
    GoogleSignin.configure({ webClientId, offlineAccess: false });
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const result = await GoogleSignin.signIn();
    if (!isSuccessResponse(result) || !result.data.idToken) return;
    const session = await supabase.auth.signInWithIdToken({ provider: 'google', token: result.data.idToken });
    if (session.error) throw session.error;
    if (session.data.session?.access_token && session.data.user) {

      await api.post('/auth/sync', { email: session.data.user.email, supabaseId: session.data.user.id });
      const current = await api.get<Me>('/auth/me');
      setMe(current);
      setLoading(false);
    }
  }, [supabase]);
  const value = useMemo(() => ({ me, loading, refresh, login: (email: string, password: string) => authenticate('/auth/login', email, password), signup: (email: string, password: string) => authenticate('/auth/signup', email, password), loginWithGoogle, logout: async () => { if (supabase) {
      const { error } = await supabase.auth.signOut({ scope: 'local' });
      if (error) throw error;
    }
    await tokenStore.set(null);
    queryClient.clear();
    setMe(null);
    setLoading(false); } }), [me, loading, refresh, authenticate, loginWithGoogle, queryClient, supabase]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
export function useAuth() { const value = useContext(AuthContext); if (!value) throw new Error('useAuth must be used inside AuthProvider'); return value; }
