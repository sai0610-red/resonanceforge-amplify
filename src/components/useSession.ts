"use client";
import { useEffect, useState } from "react";
import { backend, backendConfigured } from "@/lib/backend/browser";

export type SessionUser = { id: string; email?: string | null; name?: string | null };

/** The signed-in user, or null. "loading" until the first read; "unconfigured" when the build has no backend. */
export function useSession(): SessionUser | null | "loading" | "unconfigured" {
  const [user, setUser] = useState<SessionUser | null | "loading" | "unconfigured">(() => (backendConfigured() ? "loading" : "unconfigured"));
  useEffect(() => {
    if (!backendConfigured()) return;
    let live = true;
    backend().auth.getSession().then(({ data }) => { if (live) setUser((data?.session?.user as SessionUser | undefined) ?? null); });
    return () => { live = false; };
  }, []);
  return user;
}
