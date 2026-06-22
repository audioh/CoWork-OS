import { memo, useMemo, useState } from "react";
import { ChevronRight, FileText, Folder, RefreshCw } from "lucide-react";
import type { ObsidianFileTreeNode, ObsidianNote } from "../../../../shared/obsidian-vault-types";

interface VaultFileTreeProps {
  tree: ObsidianFileTreeNode | null;
  selectedPath?: string | null;
  onOpenFile: (path: string) => void;
  onRefresh: () => void | Promise<void>;
  onCreateNote?: () => Promise<ObsidianNote | null>;
  onRenameNote?: (path: string) => Promise<ObsidianNote | null>;
  onDeleteNote?: (path: string) => Promise<void>;
}

function flattenTree(node: ObsidianFileTreeNode, depth = 0): Array<{ node: ObsidianFileTreeNode; depth: number }> {
  return [
    { node, depth },
    ...(node.children ?? []).flatMap((child) => flattenTree(child, depth + 1)),
  ];
}

export const VaultFileTree = memo(function VaultFileTree({
  tree,
  selectedPath,
  onOpenFile,
  onRefresh,
  onCreateNote,
  onRenameNote,
  onDeleteNote,
}: VaultFileTreeProps) {
  const [query, setQuery] = useState("");
  const rows = useMemo(() => {
    if (!tree) return [];
    const normalizedQuery = query.trim().toLowerCase();
    return flattenTree(tree).filter(({ node }) => {
      if (!normalizedQuery) return true;
      return node.name.toLowerCase().includes(normalizedQuery) || node.path.toLowerCase().includes(normalizedQuery);
    });
  }, [query, tree]);

  if (!tree) return <div className="knowledge-base-tree-empty">No vault selected</div>;

  return (
    <div className="obsidian-file-tree">
      <div className="obsidian-tree-search">
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search notes" />
      </div>
      <div className="obsidian-tree-menu">
        {onCreateNote ? (
          <button type="button" onClick={() => void onCreateNote()}>
            <FileText size={14} aria-hidden="true" />
            <span>New note</span>
          </button>
        ) : null}
        <button type="button" onClick={() => void onRefresh()}>
          <RefreshCw size={14} aria-hidden="true" />
          <span>Refresh</span>
        </button>
      </div>
      <div className="obsidian-tree-rows">
        {rows.map(({ node, depth }) => (
          <div className={`obsidian-tree-row ${selectedPath === node.path ? "active" : ""}`} key={node.path || "__root"}>
            <button
              className="obsidian-tree-main-button"
              type="button"
              onClick={() => node.type === "note" && onOpenFile(node.path)}
              disabled={node.type !== "note"}
              style={{ paddingLeft: `${depth * 14 + 8}px` }}
            >
              {node.type === "directory" ? <ChevronRight size={13} aria-hidden="true" /> : <span className="obsidian-tree-spacer" />}
              {node.type === "directory" ? <Folder size={14} aria-hidden="true" /> : <FileText size={14} aria-hidden="true" />}
              <span>{node.name}</span>
            </button>
            {node.type === "note" ? (
              <div className="obsidian-tree-menu">
                {onRenameNote ? (
                  <button type="button" onClick={() => void onRenameNote(node.path)}>
                    Rename
                  </button>
                ) : null}
                {onDeleteNote ? (
                  <button type="button" onClick={() => void onDeleteNote(node.path)}>
                    Archive
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
});
