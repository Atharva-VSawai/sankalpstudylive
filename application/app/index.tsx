import { Redirect } from 'expo-router';
import { Loading } from '../components/ui';
import { useAuth } from '../lib/auth';
export default function Index() { const { me, loading } = useAuth(); if (loading) return <Loading />; if (!me) return <Redirect href="/login" />; if (!me.profile.onboardingComplete) return <Redirect href="/onboarding" />; return <Redirect href="/(tabs)" />; }
