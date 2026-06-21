import { memo } from "react";

export type KnowledgeBackend = "obsidian" | "confluence";

export const KNOWLEDGE_BACKENDS: Array<{
  id: KnowledgeBackend;
  label: string;
  emptyTitle: string;
  emptyDescription: string;
}> = [
  {
    id: "obsidian",
    label: "Obsidian Vault",
    emptyTitle: "Connect an Obsidian vault",
    emptyDescription: "Choose a local Markdown vault to browse notes, folders, and backlinks here.",
  },
  {
    id: "confluence",
    label: "Confluence Space",
    emptyTitle: "Connect a Confluence space",
    emptyDescription: "Connect an Atlassian space to browse page trees and workspace knowledge here.",
  },
];

interface KBBackendSwitcherProps {
  activeBackend: KnowledgeBackend;
  onChange: (backend: KnowledgeBackend) => void;
}

export const KBBackendSwitcher = memo(function KBBackendSwitcher({
  activeBackend,
  onChange,
}: KBBackendSwitcherProps) {
  return (
    <div className="knowledge-base-tabs" role="tablist" aria-label="Knowledge backend">
      {KNOWLEDGE_BACKENDS.map((candidate) => (
        <button
          key={candidate.id}
          type="button"
          role="tab"
          aria-selected={activeBackend === candidate.id}
          className={`knowledge-base-tab ${activeBackend === candidate.id ? "active" : ""}`}
          onClick={() => onChange(candidate.id)}
        >
          {candidate.label}
        </button>
      ))}
    </div>
  );
});
