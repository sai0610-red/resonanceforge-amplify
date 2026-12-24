import type { FixKitArtifact, FixKitModel } from "./schemas";
import { cleanArtifactMarkdown, enforceReadOnlyAccess } from "./cleanup";

const TITLES: Record<FixKitArtifact["key"], string> = {
  sop: "Cleaned-up standard operating procedure",
  accessRequestEmail: "IT / security access request email",
  pilotChecklist: "30-day pilot launch and sign-off checklist",
};

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "document";

export function fixKitFromModel(m: FixKitModel): FixKitArtifact[] {
  return (["sop", "accessRequestEmail", "pilotChecklist"] as const).map((key) => {
    const title = m[key].title?.trim() || TITLES[key];
    return { key, title, markdown: key === "accessRequestEmail" ? enforceReadOnlyAccess(cleanArtifactMarkdown(key, m[key].markdown)) : cleanArtifactMarkdown(key, m[key].markdown), filename: `${slug(TITLES[key])}.md` };
  });
}

export function artifact(key: FixKitArtifact["key"], title: string, markdown: string): FixKitArtifact {
  return { key, title, markdown: markdown.trim(), filename: `${slug(TITLES[key])}.md` };
}
