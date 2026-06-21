import { memo, useState } from "react";
import { Database, FolderPlus, Trash2 } from "lucide-react";
import type { ObsidianVaultConfig } from "../../../../shared/obsidian-vault-types";

interface VaultConfigPanelProps {
  workspaceId: string;
  vaults: ObsidianVaultConfig[];
  selectedVaultId: string | null;
  onSelectVault: (vaultId: string) => void;
  onVaultsChanged: () => Promise<void>;
}

export const VaultConfigPanel = memo(function VaultConfigPanel({
  workspaceId,
  vaults,
  selectedVaultId,
  onSelectVault,
  onVaultsChanged,
}: VaultConfigPanelProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const addVault = async () => {
    setBusy(true);
    setError(null);
    try {
      const rootPath = await window.electronAPI.selectFolder();
      if (!rootPath) return;
      const name = rootPath.split(/[\\/]/).filter(Boolean).at(-1) ?? "Obsidian vault";
      const vault = await window.electronAPI.addObsidianVault({
        workspaceId,
        rootPath,
        name,
        makeDefault: vaults.length === 0,
      });
      await onVaultsChanged();
      onSelectVault(vault.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add vault");
    } finally {
      setBusy(false);
    }
  };

  const removeVault = async (vaultId: string) => {
    setBusy(true);
    setError(null);
    try {
      await window.electronAPI.removeObsidianVault(vaultId);
      await onVaultsChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove vault");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="obsidian-vault-config">
      <div className="knowledge-base-panel-heading">
        <Database size={16} aria-hidden="true" />
        <span>Vaults</span>
      </div>
      <button className="obsidian-vault-add-button" type="button" onClick={addVault} disabled={busy}>
        <FolderPlus size={15} aria-hidden="true" />
        <span>Add vault</span>
      </button>
      {error ? <div className="obsidian-vault-error">{error}</div> : null}
      <div className="obsidian-vault-list">
        {vaults.length === 0 ? (
          <div className="knowledge-base-tree-empty">No vault connected</div>
        ) : (
          vaults.map((vault) => (
            <div
              className={`obsidian-vault-row ${selectedVaultId === vault.id ? "active" : ""}`}
              key={vault.id}
            >
              <button type="button" onClick={() => onSelectVault(vault.id)} title={vault.rootPath}>
                <span className="obsidian-vault-name">{vault.name}</span>
                <span className="obsidian-vault-path">{vault.rootPath}</span>
              </button>
              <button
                className="obsidian-vault-icon-button"
                type="button"
                onClick={() => void removeVault(vault.id)}
                aria-label={`Remove ${vault.name}`}
                disabled={busy}
              >
                <Trash2 size={14} aria-hidden="true" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
});
