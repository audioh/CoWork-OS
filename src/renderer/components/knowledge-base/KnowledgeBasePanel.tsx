import { memo, useState } from "react";
import { FolderTree } from "lucide-react";
import { KBBackendSwitcher, KNOWLEDGE_BACKENDS, type KnowledgeBackend } from "./KBBackendSwitcher";
import { KBEmptyState } from "./KBEmptyState";

export const KnowledgeBasePanel = memo(function KnowledgeBasePanel() {
  const [activeBackend, setActiveBackend] = useState<KnowledgeBackend>("obsidian");
  const backend =
    KNOWLEDGE_BACKENDS.find((candidate) => candidate.id === activeBackend) ?? KNOWLEDGE_BACKENDS[0];

  return (
    <section className="knowledge-base-panel" aria-label="Knowledge Base">
      <aside className="knowledge-base-tree-panel" aria-label="Knowledge tree">
        <div className="knowledge-base-panel-heading">
          <FolderTree size={16} aria-hidden="true" />
          <span>Knowledge</span>
        </div>
        <div className="knowledge-base-tree-empty">No source connected</div>
      </aside>

      <div className="knowledge-base-content-panel">
        <header className="knowledge-base-header">
          <div>
            <p className="knowledge-base-eyebrow">Knowledge Base</p>
            <h1>Browse shared context</h1>
          </div>
          <KBBackendSwitcher activeBackend={activeBackend} onChange={setActiveBackend} />
        </header>

        <KBEmptyState backend={backend} />
      </div>

      <aside className="knowledge-base-info-panel" aria-label="Knowledge source details">
        <div className="knowledge-base-panel-heading">Source details</div>
        <dl className="knowledge-base-info-list">
          <div>
            <dt>Backend</dt>
            <dd>{backend.label}</dd>
          </div>
          <div>
            <dt>Status</dt>
            <dd>Not connected</dd>
          </div>
        </dl>
      </aside>
    </section>
  );
});
