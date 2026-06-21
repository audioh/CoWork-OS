import { memo } from "react";
import { BookOpen, Building2 } from "lucide-react";
import type { KnowledgeBackend } from "./KBBackendSwitcher";

interface KBEmptyStateProps {
  backend: {
    id: KnowledgeBackend;
    emptyTitle: string;
    emptyDescription: string;
  };
}

export const KBEmptyState = memo(function KBEmptyState({ backend }: KBEmptyStateProps) {
  return (
    <div className="knowledge-base-empty-state" role="tabpanel">
      <div className="knowledge-base-empty-icon" aria-hidden="true">
        {backend.id === "obsidian" ? <BookOpen size={28} /> : <Building2 size={28} />}
      </div>
      <h2>{backend.emptyTitle}</h2>
      <p>{backend.emptyDescription}</p>
    </div>
  );
});
