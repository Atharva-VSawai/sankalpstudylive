"use client"

import { useEffect, useRef, useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { BrandLogo } from "@/components/branding/logo"
import { getPasswordRecoveryClient, sendPasswordResetEmail } from "@/lib/password-recovery"
import { isSupabaseConfigured } from "@/lib/supabase"

type Step = "checking" | "request" | "sent" | "reset" | "done"

const invalidLink = "This link is invalid or expired. Request a new link and open it in this browser."

export default function ResetPasswordPage() {
  const [step, setStep] = useState<Step>("checking")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [confirmation, setConfirmation] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const exchange = useRef<Promise<boolean> | null>(null)

  useEffect(() => {
    const url = new URL(window.location.href)
    const code = url.searchParams.get("code")
    const callbackError = url.searchParams.has("error") || url.hash.startsWith("#error")

    if (!code && !callbackError) {
      setStep("request")
      return
    }

    let active = true
    exchange.current ??= (async () => {
      if (!code || callbackError || !isSupabaseConfigured) return false
      const { data, error } = await getPasswordRecoveryClient().auth.exchangeCodeForSession(code)
      return !error && !!data.session
    })().catch(() => false)

    void exchange.current.then((valid) => {
      if (!active) return
      window.history.replaceState(null, "", url.pathname)
      if (!valid) setError(invalidLink)
      setStep(valid ? "reset" : "request")
    })
    return () => { active = false }
  }, [])

  async function requestReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!isSupabaseConfigured) return
    setError("")
    setBusy(true)

    try {
      const { error } = await sendPasswordResetEmail(email)
      // Give the same response for known and unknown addresses.
      if (error && error.code !== "user_not_found") {
        setError(error.status === 429
          ? "Too many requests. Please wait a few minutes and try again."
          : "We couldn’t send a reset link right now. Please try again later.")
        return
      }
      setStep("sent")
    } catch {
      setError("We couldn’t send a reset link right now. Please try again later.")
    } finally {
      setBusy(false)
    }
  }

  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (step !== "reset") return
    if (password !== confirmation) {
      setError("Passwords do not match.")
      return
    }

    setError("")
    setBusy(true)
    try {
      const { auth } = getPasswordRecoveryClient()
      const { error } = await auth.updateUser({ password })
      if (error) {
        if (error.status === 401 || error.code === "session_not_found" || error.name === "AuthSessionMissingError") {
          setError(invalidLink)
          setStep("request")
        } else {
          setError(error.message)
        }
        return
      }
      setPassword("")
      setConfirmation("")
      setStep("done")
      await auth.signOut({ scope: "global" }).catch(() => {})
    } catch {
      setError("We couldn’t update your password. Please try again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center px-4 py-12 hero-glow">
      <div className="w-full max-w-md">
        <div className="mb-6 flex justify-center"><BrandLogo variant="full" /></div>
        <Card>
          <CardContent className="space-y-4 p-6">
            <h1 className="text-2xl font-bold">{step === "reset" ? "Choose a new password" : "Reset your password"}</h1>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            {step === "checking" && <p role="status" className="text-sm text-muted-foreground">Checking your reset link…</p>}
            {step === "request" && (isSupabaseConfigured ? (
              <form onSubmit={requestReset} className="space-y-4">
                <p className="text-sm text-muted-foreground">Enter the email address you use to log in.</p>
                <div className="space-y-1.5">
                  <Label htmlFor="recovery-email">Email</Label>
                  <Input id="recovery-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
                </div>
                <Button type="submit" className="w-full" disabled={busy}>{busy ? "Sending…" : "Email me a reset link"}</Button>
              </form>
            ) : <p className="text-sm text-muted-foreground">Password recovery is unavailable on this installation.</p>)}
            {step === "sent" && (
              <>
                <p role="status" className="text-sm text-muted-foreground">If an account exists for that address, you’ll receive a reset email. Open the link in this browser and check your spam folder if needed.</p>
                <Button variant="outline" className="w-full" onClick={() => setStep("request")}>Use a different email or try again</Button>
              </>
            )}
            {step === "reset" && (
              <form onSubmit={savePassword} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="new-password">New password</Label>
                  <Input id="new-password" type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} aria-describedby="password-length" />
                  <p id="password-length" className="text-xs text-muted-foreground">Use at least 8 characters.</p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="confirm-password">Confirm new password</Label>
                  <Input id="confirm-password" type="password" autoComplete="new-password" minLength={8} required value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
                </div>
                <Button type="submit" className="w-full" disabled={busy}>{busy ? "Saving…" : "Save new password"}</Button>
              </form>
            )}
            {step === "done" && <p role="status" className="text-sm text-muted-foreground">Your password was updated. Log in with your new password.</p>}
            <a href="/#/login" className="inline-block text-sm font-medium text-brand-emerald hover:underline">Back to log in</a>
          </CardContent>
        </Card>
      </div>
    </main>
  )
}
