import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { FolderTree } from "lucide-react";
import type {
  ObsidianFileTreeNode,
  ObsidianVaultConfig,
} from "../../../shared/obsidian-vault-types";
import { KBBackendSwitcher, KNOWLEDGE_BACKENDS, type KnowledgeBackend } from "./KBBackendSwitcher";
import { KBEmptyState } from "./KBEmptyState";
import { VaultConfigPanel } from "./obsidian/VaultConfigPanel";
import { VaultFileTree } from "./obsidian/VaultFileTree";

const OBSIDIAN_WORKSPACE_ID = "default";

export const KnowledgeBasePanel = memo(function KnowledgeBasePanel() {
  const [activeBackend, setActiveBackend] = useState<KnowledgeBackend>("obsidian");
  const [vaults, setVaults] = useState<ObsidianVaultConfig[]>([]);
  const [selectedVaultId, setSelectedVaultId] = useState<string | null>(null);
  const [fileTree, setFileTree] = useState<ObsidianFileTreeNode | null>(null);
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const backend =
    KNOWLEDGE_BACKENDS.find((candidate) => candidate.id === activeBackend) ?? KNOWLEDGE_BACKENDS[0];
  const selectedVault = useMemo(
    () => vaults.find((vault) => vault.id === selectedVaultId) ?? vaults[0] ?? null,
    [selectedVaultId, vaults],
  );

  const loadVaults = useCallback(async () => {
    setError(null);
    try {
      const nextVaults = await window.electronAPI.listObsidianVaults(OBSIDIAN_WORKSPACE_ID);
      setVaults(nextVaults);
      setSelectedVaultId((current) => {
        if (current && nextVaults.some((vault) => vault.id === current)) return current;
        return nextVaults.find((vault) => vault.isDefault)?.id ?? nextVaults[0]?.id ?? null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load vaults");
    }
  }, []);

  const loadFileTree = useCallback(async () => {
    if (!selectedVault) {
      setFileTree(null);
      return;
    }
    setError(null);
    try {
      setFileTree(await window.electronAPI.getObsidianFileTree({ vaultId: selectedVault.id }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load file tree");
    }
  }, [selectedVault]);

  useEffect(() => {
    void loadVaults();
  }, [loadVaults]);

  useEffect(() => {
    void loadFileTree();
  }, [loadFileTree]);

  return (
    <section className="knowledge-base-panel" aria-label="Knowledge Base">
      <aside className="knowledge-base-tree-panel" aria-label="Knowledge tree">
        <div className="knowledge-base-panel-heading">
          <FolderTree size={16} aria-hidden="true" />
          <span>Knowledge</span>
        </div>
        {activeBackend === "obsidian" ? (
          <VaultFileTree tree={fileTree} onOpenFile={setSelectedFilePath} onRefresh={loadFileTree} />
        ) : (
          <div className="knowledge-base-tree-empty">No source connected</div>
        )}
      </aside>

      <div className="knowledge-base-content-panel">
        <header className="knowledge-base-header">
          <div>
            <p className="knowledge-base-eyebrow">Knowledge Base</p>
            <h1>Browse shared context</h1>
          </div>
          <KBBackendSwitcher activeBackend={activeBackend} onChange={setActiveBackend} />
        </header>

        {error ? <div className="knowledge-base-inline-error">{error}</div> : null}
        {activeBackend === "obsidian" && selectedVault ? (
          <div className="knowledge-base-document-preview">
            <p className="knowledge-base-eyebrow">Obsidian</p>
            <h2>{selectedFilePath ? selectedFilePath.split("/").at(-1) : selectedVault.name}</h2>
            <p>{selectedFilePath ? selectedFilePath : selectedVault.rootPath}</p>
          </div>
        ) : (
          <KBEmptyState backend={backend} />
        )}
      </div>

      <aside className="knowledge-base-info-panel" aria-label="Knowledge source details">
        {activeBackend === "obsidian" ? (
          <VaultConfigPanel
            workspaceId={OBSIDIAN_WORKSPACE_ID}
            vaults={vaults}
            selectedVaultId={selectedVault?.id ?? null}
            onSelectVault={setSelectedVaultId}
            onVaultsChanged={loadVaults}
          />
        ) : (
          <div className="knowledge-base-panel-heading">Source details</div>
        )}
        <dl className="knowledge-base-info-list">
          <div>
            <dt>Backend</dt>
            <dd>{backend.label}</dd>
          </div>
          <div>
            <dt>Status</dt>
            <dd>{selectedVault ? "Connected" : "Not connected"}</dd>
          </div>
          {selectedVault ? (
            <div>
              <dt>Vault</dt>
              <dd>{selectedVault.name}</dd>
            </div>
          ) : null}
        </dl>
      </aside>
    </section>
  );
});
