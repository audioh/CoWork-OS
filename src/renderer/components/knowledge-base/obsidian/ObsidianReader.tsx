import { memo, useEffect, useMemo, useState, type ComponentProps, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import type { Components } from "react-markdown";
import rehypeKatex from "rehype-katex";
import type { ObsidianFrontmatter } from "../../../../shared/obsidian-vault-types";
import { buildMarkdownComponents } from "../../markdown-components";
import { CalloutPanel } from "../shared/CalloutPanel";
import { EmbeddedNote } from "../shared/EmbeddedNote";
import { MathBlock } from "../shared/MathBlock";
import { TagChip } from "../shared/TagChip";
import { remarkObsidianCallouts } from "./plugins/remark-obsidian-callouts";
import { remarkObsidianEmbeds } from "./plugins/remark-obsidian-embeds";
import { remarkObsidianTags } from "./plugins/remark-obsidian-tags";
import { remarkObsidianWikilinks } from "./plugins/remark-obsidian-wikilinks";

interface ObsidianReaderProps {
  markdown: string;
  frontmatter?: ObsidianFrontmatter;
  vaultId?: string;
  vaultRootPath?: string;
  currentPath?: string;
  onOpenNote?: (target: string) => void;
  onOpenTag?: (tag: string) => void;
  embedDepth?: number;
}

type CustomElementProps = {
  children?: ReactNode;
  target?: string;
  alias?: string;
  kind?: string;
  type?: string;
  title?: string;
};

const remarkPlugins = [
  remarkGfm,
  remarkBreaks,
  remarkMath,
  remarkObsidianEmbeds,
  remarkObsidianWikilinks,
  remarkObsidianTags,
  remarkObsidianCallouts,
];

function frontmatterItems(frontmatter?: ObsidianFrontmatter) {
  if (!frontmatter) return [];
  return [
    frontmatter.aliases?.length ? ["Aliases", frontmatter.aliases.join(", ")] : null,
    frontmatter.created ? ["Created", String(frontmatter.created)] : null,
    frontmatter.updated ? ["Updated", String(frontmatter.updated)] : null,
    frontmatter.status ? ["Status", String(frontmatter.status)] : null,
    frontmatter.source ? ["Source", String(frontmatter.source)] : null,
  ].filter(Boolean) as Array<[string, string]>;
}

function parseScalar(value: string): string | string[] {
  const trimmed = value.trim();
  if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
    return trimmed
      .slice(1, -1)
      .split(",")
      .map((item) => item.trim().replace(/^["']|["']$/g, ""))
      .filter(Boolean);
  }
  return trimmed.replace(/^["']|["']$/g, "");
}

function parseFrontmatter(markdown: string, explicitFrontmatter?: ObsidianFrontmatter) {
  if (!markdown.startsWith("---\n")) return { markdown, frontmatter: explicitFrontmatter };
  const endIndex = markdown.indexOf("\n---", 4);
  if (endIndex === -1) return { markdown, frontmatter: explicitFrontmatter };
  const parsed: ObsidianFrontmatter = { ...(explicitFrontmatter ?? {}) };
  for (const line of markdown.slice(4, endIndex).split(/\r?\n/)) {
    const separator = line.indexOf(":");
    if (separator <= 0) continue;
    const key = line.slice(0, separator).trim();
    const value = parseScalar(line.slice(separator + 1));
    parsed[key] = key === "tags" || key === "aliases" ? (Array.isArray(value) ? value : [value]) : value;
  }
  return { markdown: markdown.slice(endIndex + 4).replace(/^\r?\n/, ""), frontmatter: parsed };
}

function imageSource(vaultRootPath: string | undefined, currentPath: string | undefined, target: string) {
  if (!vaultRootPath) return undefined;
  if (/^(?:https?:|data:|file:)/i.test(target)) return target;
  const baseDirectory = currentPath?.includes("/") ? currentPath.slice(0, currentPath.lastIndexOf("/")) : "";
  const relativeTarget = target.startsWith("/") ? target.slice(1) : [baseDirectory, target].filter(Boolean).join("/");
  return `file://${vaultRootPath.replace(/\/$/, "")}/${relativeTarget}`;
}

function notePathFromTarget(currentPath: string | undefined, target: string) {
  const cleanTarget = target.split("#")[0].split("|")[0].trim();
  if (!cleanTarget) return "";
  const baseDirectory = currentPath?.includes("/") ? currentPath.slice(0, currentPath.lastIndexOf("/")) : "";
  const withExtension = cleanTarget.endsWith(".md") ? cleanTarget : `${cleanTarget}.md`;
  return cleanTarget.includes("/") ? withExtension : [baseDirectory, withExtension].filter(Boolean).join("/");
}

function EmbeddedMarkdown({
  target,
  vaultId,
  vaultRootPath,
  currentPath,
  onOpenNote,
  onOpenTag,
  embedDepth,
}: {
  target: string;
  vaultId?: string;
  vaultRootPath?: string;
  currentPath?: string;
  onOpenNote?: (target: string) => void;
  onOpenTag?: (tag: string) => void;
  embedDepth: number;
}) {
  const [note, setNote] = useState<{ path: string; rawMarkdown: string; frontmatter?: ObsidianFrontmatter } | null>(null);
  const [failed, setFailed] = useState(false);
  const path = useMemo(() => notePathFromTarget(currentPath, target), [currentPath, target]);

  useEffect(() => {
    if (!vaultId || !path || embedDepth >= 2) return;
    let cancelled = false;
    setFailed(false);
    window.electronAPI
      .getObsidianNote({ vaultId, path })
      .then((nextNote) => {
        if (!cancelled) setNote(nextNote);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [embedDepth, path, vaultId]);

  if (!note || failed) return <EmbeddedNote target={target} kind="note" onOpen={onOpenNote} />;

  return (
    <EmbeddedNote target={target} kind="note" onOpen={onOpenNote}>
      <ObsidianReader
        markdown={note.rawMarkdown}
        frontmatter={note.frontmatter}
        vaultId={vaultId}
        vaultRootPath={vaultRootPath}
        currentPath={note.path}
        onOpenNote={onOpenNote}
        onOpenTag={onOpenTag}
        embedDepth={embedDepth + 1}
      />
    </EmbeddedNote>
  );
}

export const ObsidianReader = memo(function ObsidianReader({
  markdown,
  frontmatter,
  vaultId,
  vaultRootPath,
  currentPath,
  onOpenNote,
  onOpenTag,
  embedDepth = 0,
}: ObsidianReaderProps) {
  const parsed = useMemo(() => parseFrontmatter(markdown, frontmatter), [frontmatter, markdown]);
  const metadata = useMemo(() => frontmatterItems(parsed.frontmatter), [parsed.frontmatter]);
  const components = useMemo<Components>(() => {
    const base = buildMarkdownComponents({ workspacePath: vaultRootPath });
    return {
      ...base,
      "obsidian-wikilink": ({ target, children }: CustomElementProps) => (
        <button className="obsidian-wikilink" type="button" onClick={() => target && onOpenNote?.(target)}>
          {children || target}
        </button>
      ),
      "obsidian-tag": ({ tag, children }: CustomElementProps & { tag?: string }) => (
        <TagChip tag={tag || String(children || "")} onClick={onOpenTag} />
      ),
      "obsidian-embed": ({ target = "", kind }: CustomElementProps) =>
        kind === "image" ? (
          <EmbeddedNote
            target={target}
            kind={kind}
            src={imageSource(vaultRootPath, currentPath, target)}
            onOpen={onOpenNote}
          />
        ) : (
          <EmbeddedMarkdown
            target={target}
            vaultId={vaultId}
            vaultRootPath={vaultRootPath}
            currentPath={currentPath}
            onOpenNote={onOpenNote}
            onOpenTag={onOpenTag}
            embedDepth={embedDepth}
          />
        ),
      "obsidian-callout": ({ type, title, children }: CustomElementProps) => (
        <CalloutPanel type={type} title={title}>
          {children}
        </CalloutPanel>
      ),
      math: ({ children }: ComponentProps<"code">) => <MathBlock value={String(children ?? "")} />,
      inlineMath: ({ children }: ComponentProps<"code">) => <MathBlock value={String(children ?? "")} inline />,
    } as Components;
  }, [currentPath, embedDepth, onOpenNote, onOpenTag, vaultId, vaultRootPath]);

  return (
    <article className="obsidian-reader">
      {metadata.length > 0 || parsed.frontmatter?.tags?.length ? (
        <div className="obsidian-frontmatter-bar">
          {metadata.map(([label, value]) => (
            <span className="obsidian-frontmatter-item" key={label}>
              <strong>{label}</strong>
              <span>{value}</span>
            </span>
          ))}
          {parsed.frontmatter?.tags?.map((tag) => <TagChip key={tag} tag={tag} onClick={onOpenTag} />)}
        </div>
      ) : null}
      <div className="obsidian-reader-body markdown-content">
        <ReactMarkdown remarkPlugins={remarkPlugins} rehypePlugins={[rehypeKatex]} components={components}>
          {parsed.markdown}
        </ReactMarkdown>
      </div>
    </article>
  );
});
