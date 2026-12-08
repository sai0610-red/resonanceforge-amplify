import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "ResonanceForge · Agent-readiness decisions in minutes",
  description: "Score one workflow's readiness for an AI agent, see the cheapest path to a go, and get a pilot charter your VP can sign.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#071426" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a href="#main" className="sr-only">Skip to content</a>
        <header className="nav">
          <div className="container">
            <Link href="/" className="brand"><span className="brand-mark" aria-hidden />ResonanceForge</Link>
            <nav className="nav-links" aria-label="Main">
              <Link href="/demo">Live demo</Link>
              <Link href="/app">Workspace</Link>
              <Link href="/login">Sign in</Link>
            </nav>
          </div>
        </header>
        <main id="main">{children}</main>
        <footer className="footer"><div className="container">Built on AWS Amplify and Amazon Bedrock. Demo data is fictional. Scores come from a fixed rubric; AI writes the explanation, never the score.</div></footer>
      </body>
    </html>
  );
}
