import React, { useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BookOpen } from "lucide-react-native";
import { Link, router } from "expo-router";
import { Button, Card, FadeIn, Field, styles } from "../components/ui";
import { useAuth } from "../lib/auth";
import { useAppColors } from "../lib/theme";
export default function Login() {
  const c = useAppColors();
  const { top, bottom } = useSafeAreaInsets();
  const { login, signup, loginWithGoogle } = useAuth();
  const [signupMode, setSignupMode] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!email || password.length < (signupMode ? 8 : 1))
      return Alert.alert(
        "Check your details",
        signupMode ? "Enter an email and a password with at least 8 characters." : "Enter your email and password.",
      );
    setBusy(true);
    try {
      await (signupMode ? signup : login)(email, password);
      router.replace("/");
    } catch (e: any) {
      Alert.alert("Could not continue", e.message ?? "Please try again.");
    } finally {
      setBusy(false);
    }
  };
  const google = async () => {
    try {
      setBusy(true);
      await loginWithGoogle();
      router.replace('/');
    } catch (e: any) {
      const message =
        e?.code === "10" || e?.message?.includes("DEVELOPER_ERROR")
          ? "Google sign-in is unavailable for this build. Try email sign-in or contact support."
          : e.message ?? "Please try again.";
      Alert.alert(
        "Google sign-in unavailable",
        message,
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: c.canvas }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingTop: top + 24, paddingBottom: bottom + 20 }}>
        <FadeIn>
          <View style={[loginStyles.hero, { backgroundColor: c.hero }]}>
            <View pointerEvents="none" style={[loginStyles.ring, { borderColor: c.heroLine }]} />
            <View style={[styles.row, loginStyles.brand]}>
              <View style={[loginStyles.icon, { backgroundColor: c.heroLine }]}><BookOpen color={c.heroAccent} size={20} /></View>
              <Text style={[loginStyles.brandName, { color: c.heroInk }]}>Sankalp</Text>
            </View>
            <Text accessibilityRole="header" style={[styles.title, { color: c.heroInk }]}>{signupMode ? "Create your account" : "Welcome back"}</Text>
            <Text style={[styles.subtitle, { color: c.heroMuted }]}>Focus on your own or study alongside others.</Text>
          </View>
        </FadeIn>
        <FadeIn delay={70}>
        <Card>
          <Button
            title="Continue with Google"
            variant="secondary"
            onPress={google}
            loading={busy}
          />
          <Text
            style={[
              styles.body,
              { color: c.muted, textAlign: "center", marginVertical: 14 },
            ]}
          >
            or continue with email
          </Text>
          <Field
            label="Email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            placeholder="you@example.com"
          />
          <Field
            label="Password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            placeholder={signupMode ? "At least 8 characters" : "Your password"}
          />
          <Button
            title={signupMode ? "Create account" : "Log in"}
            onPress={submit}
            loading={busy}
          />
        </Card>
        <Button
          title={
            signupMode
              ? "Already have an account? Log in"
              : "New to Sankalp? Create an account"
          }
          variant="ghost"
          onPress={() => setSignupMode(!signupMode)}
        />
        <Link
          href="/privacy"
          style={{ color: c.muted, textAlign: "center", marginTop: 24 }}
        >
          Privacy & community guidelines
        </Link>
        </FadeIn>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const loginStyles = StyleSheet.create({
  hero: { borderRadius: 26, borderCurve: "continuous", overflow: "hidden", padding: 22, gap: 9, marginBottom: 16 },
  brand: { gap: 9, marginBottom: 8 },
  icon: { width: 39, height: 39, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  brandName: { fontSize: 16, fontWeight: "800" },
  ring: { position: "absolute", top: -85, right: -60, width: 222, height: 222, borderRadius: 111, borderWidth: 1 },
});
