// Sir Miyaki — split-screen auth (login / register toggle), route /account.
// Verbatim port of AuthPage from designs/components/account.jsx: a brand pane
// (image + "First access to every drop.") beside the form pane (Sign in / Create
// tab strip, fields, "Forgot password?", submit, email-link, POPIA note).
//
// The prototype's onSignIn is a no-op toggle; here the form actually calls the
// auth API via lib/account-client (login/register), establishes the httpOnly
// session, surfaces errors inline, and lifts the returned Customer up so the
// page can swap to the signed-in dashboard.
//
// Responsive (README §Account/Auth): split-screen on desktop (>720px); the brand
// pane is hidden on phone/tablet so the form goes full-width.
"use client";

import { useState, type FormEvent } from "react";
import { SMButton, Kicker } from "@/components/ui";
import { SMField } from "./SMField";
import { login, register, type SMCustomer } from "@/lib/account-client";

type Mode = "login" | "register";

export interface AuthFormProps {
  /** Called with the Customer once a session is established. */
  onSignIn: (customer: SMCustomer) => void;
}

export function AuthForm({ onSignIn }: AuthFormProps) {
  const [mode, setMode] = useState<Mode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function switchMode(m: Mode) {
    setMode(m);
    setError(null);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!email.trim() || !pw) {
      setError("Enter your email and password.");
      return;
    }
    if (mode === "register" && !name.trim()) {
      setError("Enter your name.");
      return;
    }

    setSubmitting(true);
    const result =
      mode === "login"
        ? await login(email.trim(), pw)
        : await register(name.trim(), email.trim(), pw);
    setSubmitting(false);

    if (result.ok && result.data) {
      onSignIn(result.data);
      return;
    }
    setError(result.error || "Something went wrong — please try again.");
  }

  return (
    <main>
      <div className="sm-auth-grid">
        {/* Brand pane (hidden on mobile) */}
        <aside className="sm-auth-brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="https://images.unsplash.com/photo-1483985988355-763728e1935b?w=900&q=80"
            alt=""
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "cover",
              opacity: 0.55,
            }}
          />
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: "linear-gradient(to top, var(--bg-page), transparent 60%)",
            }}
          />
          <div style={{ position: "relative" }}>
            <Kicker style={{ display: "block", marginBottom: 10 }}>Members</Kicker>
            <h2
              style={{
                fontFamily: "var(--font-display)",
                fontSize: 40,
                color: "var(--fg-heading)",
                margin: 0,
                lineHeight: 1,
              }}
            >
              First access to
              <br />
              every drop.
            </h2>
          </div>
        </aside>

        {/* Form pane */}
        <section className="sm-auth-form-pane">
          <form
            onSubmit={onSubmit}
            style={{
              width: "100%",
              maxWidth: 360,
              display: "flex",
              flexDirection: "column",
              gap: 18,
            }}
          >
            <div style={{ display: "flex", gap: 0, marginBottom: 4 }}>
              {(["login", "register"] as Mode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => switchMode(m)}
                  aria-pressed={mode === m}
                  style={{
                    flex: 1,
                    minHeight: 44,
                    height: 44,
                    background: "transparent",
                    border: 0,
                    borderBottom: `2px solid ${mode === m ? "var(--fg-heading)" : "var(--border-default)"}`,
                    color: mode === m ? "var(--fg-heading)" : "var(--fg-muted)",
                    fontFamily: "var(--font-mono)",
                    fontSize: 12,
                    letterSpacing: "0.1em",
                    textTransform: "uppercase",
                    cursor: "pointer",
                  }}
                >
                  {m === "login" ? "Sign in" : "Create"}
                </button>
              ))}
            </div>

            {mode === "register" && (
              <SMField
                label="Name"
                value={name}
                onChange={setName}
                placeholder="Your name"
                autoComplete="name"
                name="name"
              />
            )}
            <SMField
              label="Email"
              type="email"
              value={email}
              onChange={setEmail}
              placeholder="you@email.com"
              autoComplete="email"
              name="email"
            />
            <SMField
              label="Password"
              type="password"
              value={pw}
              onChange={setPw}
              placeholder="••••••••"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              name="password"
            />

            {mode === "login" && (
              <a
                href="#"
                onClick={(e) => e.preventDefault()}
                style={{
                  fontFamily: "var(--font-mono)",
                  fontSize: 11,
                  color: "var(--fg-muted)",
                  textAlign: "right",
                  textDecoration: "underline",
                  textUnderlineOffset: 3,
                }}
              >
                Forgot password?
              </a>
            )}

            {error && (
              <span
                role="alert"
                style={{
                  fontFamily: "var(--font-sans)",
                  fontSize: 13,
                  color: "var(--primary)",
                  lineHeight: 1.5,
                }}
              >
                {error}
              </span>
            )}

            <SMButton variant="solid" full size="lg" type="submit" disabled={submitting}>
              {submitting
                ? mode === "login"
                  ? "Signing in…"
                  : "Creating…"
                : mode === "login"
                  ? "Sign in"
                  : "Create account"}
            </SMButton>

            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span style={{ flex: 1, height: 1, background: "var(--border-default)" }} />
              <Kicker style={{ fontSize: 9 }}>or</Kicker>
              <span style={{ flex: 1, height: 1, background: "var(--border-default)" }} />
            </div>

            <SMButton variant="outline" full size="lg" icon="mail">
              Continue with email link
            </SMButton>

            <Kicker style={{ fontSize: 9, textAlign: "center", lineHeight: 1.6 }}>
              By continuing you agree to our Terms &amp; POPIA privacy notice.
            </Kicker>
          </form>
        </section>
      </div>

      {/* Mobile-first responsive layer — base ~360px is form-only; split at 720px. */}
      <style>{`
        .sm-auth-grid {
          display: grid;
          grid-template-columns: minmax(0, 1fr);
          min-height: 70vh;
        }
        .sm-auth-brand {
          display: none;
        }
        .sm-auth-form-pane {
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 40px 24px;
        }
        @media (min-width: 720px) {
          .sm-auth-grid {
            grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
          }
          .sm-auth-brand {
            position: relative;
            overflow: hidden;
            display: flex;
            align-items: flex-end;
            padding: 40px;
          }
          .sm-auth-form-pane {
            padding: 40px;
          }
        }
      `}</style>
    </main>
  );
}

export default AuthForm;
