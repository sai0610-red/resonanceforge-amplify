"use client";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { backend, backendConfigured, friendlyError } from "@/lib/backend/browser";

function LoginForm() {
  const params = useSearchParams();
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup">(params.get("mode") === "signup" ? "signup" : "signin");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(""); setInfo("");
    if (!backendConfigured()) { setError("This build has no backend configured."); return; }
    const f = new FormData(e.currentTarget);
    const email = String(f.get("email")).trim();
    const password = String(f.get("password"));
    setBusy(true);
    try {
      if (mode === "signup") {
        const { data, error } = await backend().auth.signUp.email({ email, password, name: String(f.get("name") || email.split("@")[0]) });
        if (error) return setError(friendlyError(error));
        if (!data?.session) return setInfo("Check your email to verify your account, then sign in.");
      } else {
        const { error } = await backend().auth.signIn.email({ email, password });
        if (error) return setError(friendlyError(error));
      }
      router.push("/app");
    } finally { setBusy(false); }
  }

  return (
    <div className="container section" style={{ maxWidth: 460 }}>
      <h1>{mode === "signup" ? "Create your account" : "Sign in"}</h1>
      <form className="card" onSubmit={submit} noValidate>
        {mode === "signup" && <div className="field"><label htmlFor="name">Name</label><input id="name" name="name" type="text" autoComplete="name" /></div>}
        <div className="field"><label htmlFor="email">Work email</label><input id="email" name="email" type="email" required autoComplete="email" /></div>
        <div className="field"><label htmlFor="password">Password</label><input id="password" name="password" type="password" required minLength={8} autoComplete={mode === "signup" ? "new-password" : "current-password"} /></div>
        {error && <p className="alert" role="alert">{error}</p>}
        {info && <p className="notice" role="status">{info}</p>}
        <button className="btn btn-primary" type="submit" disabled={busy} style={{ width: "100%" }}>{busy ? "Please wait…" : mode === "signup" ? "Create account" : "Sign in"}</button>
      </form>
      <p className="muted small" style={{ marginTop: 12 }}>
        {mode === "signup" ? "Already have an account? " : "New here? "}
        <button type="button" className="cite" onClick={() => setMode(mode === "signup" ? "signin" : "signup")}>{mode === "signup" ? "Sign in" : "Create an account"}</button>
      </p>
    </div>
  );
}

export default function LoginPage() {
  return <Suspense fallback={<div className="container section muted">Loading…</div>}><LoginForm /></Suspense>;
}
