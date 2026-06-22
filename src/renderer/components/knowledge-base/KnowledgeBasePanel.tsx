import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { FolderTree } from "lucide-react";
import type {
  ObsidianBacklink,
  ObsidianFileTreeNode,
  ObsidianNote,
  ObsidianVaultConfig,
} from "../../../shared/obsidian-vault-types";
import { KBBackendSwitcher, KNOWLEDGE_BACKENDS, type KnowledgeBackend } from "./KBBackendSwitcher";
import { KBEmptyState } from "./KBEmptyState";
import { BacklinksPanel } from "./obsidian/BacklinksPanel";
import { ObsidianReader } from "./obsidian/ObsidianReader";
import { VaultConfigPanel } from "./obsidian/VaultConfigPanel";
import { VaultFileTree } from "./obsidian/VaultFileTree";

const OBSIDIAN_WORKSPACE_ID = "default";

export const KnowledgeBasePanel = memo(function KnowledgeBasePanel() {
  const [activeBackend, setActiveBackend] = useState<KnowledgeBackend>("obsidian");
  const [vaults, setVaults] = useState<ObsidianVaultConfig[]>([]);
  const [selectedVaultId, setSelectedVaultId] = useState<string | null>(null);
  const [fileTree, setFileTree] = useState<ObsidianFileTreeNode | null>(null);
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [selectedNote, setSelectedNote] = useState<ObsidianNote | null>(null);
  const [backlinks, setBacklinks] = useState<ObsidianBacklink[]>([]);
  const [draftMarkdown, setDraftMarkdown] = useState("");
  const [isSavingNote, setIsSavingNote] = useState(false);
  const [isLoadingNote, setIsLoadingNote] = useState(false);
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

  useEffect(() => {
    if (!selectedVault) return;
    let disposed = false;
    const unsubscribe = window.electronAPI.onObsidianVaultEvent((event) => {
      if (event.vaultId !== selectedVault.id) return;
      void loadFileTree();
      if (selectedFilePath && event.path === selectedFilePath) {
        if (event.event === "unlink") {
          setSelectedFilePath(null);
          setSelectedNote(null);
          setDraftMarkdown("");
          return;
        }
        void window.electronAPI
          .getObsidianNote({ vaultId: selectedVault.id, path: selectedFilePath })
          .then((note) => {
            if (!disposed) {
              setSelectedNote(note);
              setDraftMarkdown(note.rawMarkdown);
            }
          })
          .catch((err: unknown) => setError(err instanceof Error ? err.message : "Failed to refresh note"));
      }
    });
    void window.electronAPI.watchObsidianVault(selectedVault.id);
    return () => {
      disposed = true;
      unsubscribe();
      void window.electronAPI.unwatchObsidianVault(selectedVault.id);
    };
  }, [loadFileTree, selectedFilePath, selectedVault]);

  useEffect(() => {
    if (!selectedVault || !selectedFilePath) {
      setSelectedNote(null);
      setDraftMarkdown("");
      return;
    }
    let cancelled = false;
    setIsLoadingNote(true);
    setError(null);
    window.electronAPI
      .getObsidianNote({ vaultId: selectedVault.id, path: selectedFilePath })
      .then((note) => {
        if (!cancelled) {
          setSelectedNote(note);
          setDraftMarkdown(note.rawMarkdown);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load note");
      })
      .finally(() => {
        if (!cancelled) setIsLoadingNote(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedFilePath, selectedVault]);

  useEffect(() => {
    if (!selectedVault || !selectedFilePath) {
      setBacklinks([]);
      return;
    }
    let cancelled = false;
    window.electronAPI
      .getObsidianBacklinks({ vaultId: selectedVault.id, path: selectedFilePath })
      .then((nextBacklinks) => {
        if (!cancelled) setBacklinks(nextBacklinks);
      })
      .catch(() => {
        if (!cancelled) setBacklinks([]);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedFilePath, selectedVault, selectedNote?.stat.mtimeMs]);

  const openObsidianTarget = useCallback(
    (target: string) => {
      const cleanTarget = target.split("#")[0].split("|")[0].trim();
      if (!cleanTarget) return;
      const baseDirectory = selectedFilePath?.includes("/")
        ? selectedFilePath.slice(0, selectedFilePath.lastIndexOf("/"))
        : "";
      const withExtension = cleanTarget.endsWith(".md") ? cleanTarget : `${cleanTarget}.md`;
      setSelectedFilePath(cleanTarget.includes("/") ? withExtension : [baseDirectory, withExtension].filter(Boolean).join("/"));
    },
    [selectedFilePath],
  );

  const createNote = useCallback(async () => {
    if (!selectedVault) return null;
    const title = window.prompt("New note title", "Untitled");
    if (!title?.trim()) return null;
    const note = await window.electronAPI.createObsidianNote({
      vaultId: selectedVault.id,
      title: title.trim(),
      body: `# ${title.trim()}\n`,
      directory: "",
    });
    await loadFileTree();
    setSelectedFilePath(note.path);
    setSelectedNote(note);
    setDraftMarkdown(note.rawMarkdown);
    return note;
  }, [loadFileTree, selectedVault]);

  const saveNote = useCallback(async () => {
    if (!selectedVault || !selectedNote) return;
    setIsSavingNote(true);
    setError(null);
    try {
      const note = await window.electronAPI.updateObsidianNote({
        vaultId: selectedVault.id,
        path: selectedNote.path,
        body: draftMarkdown,
        expectedMtimeMs: selectedNote.stat.mtimeMs,
      });
      setSelectedNote(note);
      setDraftMarkdown(note.rawMarkdown);
      await loadFileTree();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save note");
    } finally {
      setIsSavingNote(false);
    }
  }, [draftMarkdown, loadFileTree, selectedNote, selectedVault]);

  const renameNote = useCallback(
    async (path: string) => {
      if (!selectedVault) return null;
      const nextPath = window.prompt("Move or rename note", path);
      if (!nextPath?.trim() || nextPath === path) return null;
      const note = await window.electronAPI.moveObsidianNote({
        vaultId: selectedVault.id,
        fromPath: path,
        toPath: nextPath.trim().endsWith(".md") ? nextPath.trim() : `${nextPath.trim()}.md`,
        updateInboundLinks: true,
        expectedMtimeMs: selectedNote?.path === path ? selectedNote.stat.mtimeMs : undefined,
      });
      await loadFileTree();
      setSelectedFilePath(note.path);
      setSelectedNote(note);
      setDraftMarkdown(note.rawMarkdown);
      return note;
    },
    [loadFileTree, selectedNote, selectedVault],
  );

  const deleteNote = useCallback(
    async (path: string) => {
      if (!selectedVault) return;
      if (!window.confirm(`Archive ${path}?`)) return;
      await window.electronAPI.deleteObsidianNote({
        vaultId: selectedVault.id,
        path,
        mode: "archive",
        updateInboundLinks: true,
      });
      if (selectedFilePath === path) {
        setSelectedFilePath(null);
        setSelectedNote(null);
        setDraftMarkdown("");
      }
      await loadFileTree();
    },
    [loadFileTree, selectedFilePath, selectedVault],
  );

  return (
    <section className="knowledge-base-panel" aria-label="Knowledge Base">
      <aside className="knowledge-base-tree-panel" aria-label="Knowledge tree">
        <div className="knowledge-base-panel-heading">
          <FolderTree size={16} aria-hidden="true" />
          <span>Knowledge</span>
        </div>
        {activeBackend === "obsidian" ? (
          <VaultFileTree
            tree={fileTree}
            selectedPath={selectedFilePath}
            onOpenFile={setSelectedFilePath}
            onRefresh={loadFileTree}
            onCreateNote={createNote}
            onRenameNote={renameNote}
            onDeleteNote={deleteNote}
          />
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
            {selectedNote ? (
              <>
                <div className="obsidian-note-toolbar">
                  <div>
                    <p className="knowledge-base-eyebrow">Obsidian</p>
                    <h2>{selectedNote.title}</h2>
                  </div>
                  <div className="obsidian-note-actions">
                    <button type="button" onClick={() => void renameNote(selectedNote.path)}>
                      Rename
                    </button>
                    <button type="button" onClick={() => void deleteNote(selectedNote.path)}>
                      Archive
                    </button>
                    <button type="button" onClick={() => void saveNote()} disabled={isSavingNote || draftMarkdown === selectedNote.rawMarkdown}>
                      {isSavingNote ? "Saving..." : "Save"}
                    </button>
                  </div>
                </div>
                <textarea
                  className="obsidian-note-editor"
                  value={draftMarkdown}
                  onChange={(event) => setDraftMarkdown(event.target.value)}
                  spellCheck={false}
                />
                <ObsidianReader
                  markdown={draftMarkdown}
                  frontmatter={selectedNote.frontmatter}
                  vaultId={selectedVault.id}
                  vaultRootPath={selectedVault.rootPath}
                  currentPath={selectedNote.path}
                  onOpenNote={openObsidianTarget}
                />
              </>
            ) : (
              <>
                <p className="knowledge-base-eyebrow">Obsidian</p>
                <h2>{selectedFilePath ? selectedFilePath.split("/").at(-1) : selectedVault.name}</h2>
                <p>{isLoadingNote ? "Loading note..." : selectedFilePath ? selectedFilePath : selectedVault.rootPath}</p>
              </>
            )}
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
        <BacklinksPanel backlinks={backlinks} selectedPath={selectedFilePath} onOpenNote={setSelectedFilePath} />
      </aside>
    </section>
  );
});
