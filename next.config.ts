import type { NextConfig } from "next";

const backendUrl = process.env.AMPLIFY_BACKEND_URL ?? "";

const config: NextConfig = {
  // Both values are safe in browser code: the publishable key only grants anon or the signed-in user, under RLS.
  env: {
    AMPLIFY_BACKEND_URL: backendUrl,
    AMPLIFY_BACKEND_PUBLISHABLE_KEY: process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? "",
  },
  poweredByHeader: false,
  async headers() {
    const connect = ["'self'", backendUrl].filter(Boolean).join(" ");
    return [{
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: `default-src 'self'; script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src ${connect}; frame-ancestors 'none'; base-uri 'self'; form-action 'self'` },
        { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      ],
    }];
  },
};
export default config;
