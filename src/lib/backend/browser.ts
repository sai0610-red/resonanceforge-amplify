"use client";
import { createClient } from "@aws-amplifygen3/backend-client-js";

let client: ReturnType<typeof createClient> | undefined;

export function backendConfigured(): boolean {
  return Boolean(process.env.AMPLIFY_BACKEND_URL && process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY);
}

/** One Data API + auth client per tab. Anon until sign-in, then the user's JWT on every call. */
export function backend() {
  if (!client) {
    const url = process.env.AMPLIFY_BACKEND_URL;
    const key = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
    if (!url || !key) throw new Error("This build has no backend configured. Run it with 'aws amplifygen3 local run' or deploy it.");
    client = createClient(url, key);
  }
  return client;
}

/** A fresh JWT for calling our own API routes as the signed-in user. */
export async function accessToken(): Promise<string | null> {
  const { data } = await backend().auth.token();
  return data?.token ?? null;
}

export function friendlyError(e: { code?: string; message?: string; status?: number } | null | undefined): string {
  if (!e) return "";
  if (e.status === 0) return "Can't reach the server. Check your connection and try again.";
  switch (e.code) {
    case "INVALID_EMAIL_OR_PASSWORD": return "That email and password don't match.";
    case "PASSWORD_TOO_SHORT": return "Use at least 8 characters for the password.";
    case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL": return "An account with that email already exists. Sign in instead.";
    default: return e.message || "Something went wrong.";
  }
}
