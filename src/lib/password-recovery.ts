import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "@/lib/supabase"

let recoveryClient: SupabaseClient | undefined
const storageKey = "sankalp-password-recovery"

export function getPasswordRecoveryClient() {
  if (recoveryClient) return recoveryClient

  // Keep the recovery session in memory. The PKCE verifier must survive
  // opening the email link in a new tab in the same browser.
  let session: string | null = null
  recoveryClient = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      flowType: "pkce",
      storageKey,
      detectSessionInUrl: false,
      autoRefreshToken: false,
      storage: {
        getItem: (key) => key === storageKey ? session : localStorage.getItem(key),
        setItem: (key, value) => {
          if (key === storageKey) session = value
          else localStorage.setItem(key, value)
        },
        removeItem: (key) => {
          if (key === storageKey) session = null
          else localStorage.removeItem(key)
        },
      },
    },
  })
  return recoveryClient
}

export function sendPasswordResetEmail(email: string) {
  return getPasswordRecoveryClient().auth.resetPasswordForEmail(email.trim().toLowerCase(), {
    redirectTo: new URL("/reset-password", window.location.origin).href,
  })
}
