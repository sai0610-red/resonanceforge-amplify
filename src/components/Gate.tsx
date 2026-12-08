"use client";
import Link from "next/link";
import { useSession, type SessionUser } from "./useSession";

/** Renders children for a signed-in user; otherwise a sign-in prompt. */
export function Gate({ children }: { children: (user: SessionUser) => React.ReactNode }) {
  const user = useSession();
  if (user === "loading") return <div className="container section muted">Loading…</div>;
  if (user === "unconfigured") return <div className="container section"><p className="notice">This build has no backend yet. Run it with <code>aws amplifygen3 local run</code> or deploy it; the <Link href="/demo">live demo</Link> works without one.</p></div>;
  if (!user) return <div className="container section"><p>Sign in to see your workspace.</p><Link className="btn btn-dark" href="/login">Sign in</Link></div>;
  return <>{children(user)}</>;
}
