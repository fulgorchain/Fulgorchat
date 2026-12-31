import { useState, type FormEvent } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { authClient, authEnabled } from "@/lib/auth/client";
import { useCurrentUserState } from "@/lib/auth/use-current-user";

export const Route = createFileRoute("/login")({ component: Login });

/**
 * Sign-in / sign-up with email + password — the ONLY sign-in method for
 * FulgorChat fase 1 (Google/X go through the Grok broker, unavailable on
 * Vercel). Dark/gold, same tokens as the app (see src/styles.css).
 * After sign-in the user lands on "/" — the profile/handle onboarding
 * happens from there (Lot 2 calls setProfile).
 */
function Login() {
  const navigate = useNavigate();
  const { user, isPending } = useCurrentUserState();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!isPending && user) {
    void navigate({ to: "/" });
    return null;
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === "signup") {
        const { error } = await authClient.signUp.email({
          email: email.trim(),
          password,
          name: name.trim() || email.trim().split("@")[0],
        });
        if (error) throw new Error(error.message ?? "Registrazione non riuscita");
      } else {
        const { error } = await authClient.signIn.email({
          email: email.trim(),
          password,
        });
        if (error) throw new Error(error.message ?? "Accesso non riuscito");
      }
      await navigate({ to: "/" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Qualcosa è andato storto");
    } finally {
      setBusy(false);
    }
  }

  const inputCls =
    "h-12 w-full rounded-2xl border border-line bg-raised px-4 text-fg placeholder:text-faint outline-none focus:border-accent";

  return (
    <main className="grid min-h-screen place-items-center bg-bg p-6 text-fg">
      <div className="w-full max-w-sm space-y-5">
        <div className="text-center">
          <div className="mx-auto mb-3 grid h-16 w-16 place-items-center rounded-full bg-accent text-3xl font-bold text-ink">
            F
          </div>
          <h1 className="text-2xl font-bold">FulgorChat</h1>
          <p className="mt-1 text-sm text-muted">
            {mode === "signin" ? "Accedi al tuo account" : "Crea il tuo account"}
          </p>
        </div>

        {!authEnabled ? (
          <p className="rounded-2xl border border-line bg-surface p-4 text-center text-sm text-muted">
            L&apos;accesso è disattivato in questa versione.
          </p>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            {mode === "signup" && (
              <input
                className={inputCls}
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nome visualizzato"
                autoComplete="name"
              />
            )}
            <input
              className={inputCls}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email"
              autoComplete="email"
              required
            />
            <input
              className={inputCls}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password (min. 8 caratteri)"
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              minLength={8}
              required
            />
            {error && (
              <p className="rounded-2xl border border-danger/40 bg-danger/10 px-4 py-2 text-sm text-danger">
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={busy}
              className="h-12 w-full cursor-pointer rounded-2xl bg-accent font-semibold text-ink disabled:cursor-wait disabled:opacity-60"
            >
              {busy
                ? "Attendi…"
                : mode === "signin"
                  ? "Accedi"
                  : "Crea account"}
            </button>
          </form>
        )}

        <button
          type="button"
          onClick={() => {
            setError(null);
            setMode(mode === "signin" ? "signup" : "signin");
          }}
          className="w-full cursor-pointer text-center text-sm text-accent underline-offset-4 hover:underline"
        >
          {mode === "signin"
            ? "Non hai un account? Registrati"
            : "Hai già un account? Accedi"}
        </button>

        <button
          type="button"
          onClick={() => navigate({ to: "/" })}
          className="w-full cursor-pointer text-center text-sm text-muted underline-offset-4 hover:underline"
        >
          ← Torna all&apos;app
        </button>
      </div>
    </main>
  );
}
