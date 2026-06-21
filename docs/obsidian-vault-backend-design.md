# Obsidian Vault CRUD Backend Design

## Goal

Let users connect one or more existing Obsidian vault directories, browse them, run safe CRUD operations, and render notes with Obsidian-compatible behavior inside the Electron app.

## Vault Configuration

Vaults are user-owned filesystem roots, not copied into the workspace. Store configuration in the app database, keyed by workspace and vault id:

```ts
interface ObsidianVaultConfig {
  id: string;
  workspaceId: string;
  name: string;
  rootPath: string;
  archiveDirectory: string;
  metadataPath: string;
  isDefault: boolean;
  createdAt: number;
  updatedAt: number;
  lastIndexedAt?: number;
}
```

Rules:

- `rootPath` is an absolute native path selected by the user through the Electron file picker.
- Note APIs accept only vault-relative paths. The service normalizes `\` to `/`, rejects absolute paths, rejects `..`, rejects symlink escapes, and resolves against the configured `rootPath`.
- Multi-vault support is first-class: every note identity is `{ vaultId, path }`.
- App metadata lives outside the user's vault in the app database. `metadataPath` is reserved for optional future vault-local metadata, but the default should avoid writing app control files into personal vaults.
- Archive deletes move files to `archiveDirectory`, defaulting to `_archive`.

## CRUD Service Contract

The shared TypeScript contract is in `src/shared/obsidian-vault-types.ts`. `ObsidianVaultService` covers:

- Create: `createNote({ title, body, frontmatter, directory, fileName })`
- Read: `getNote`, `getRawMarkdown`, `listNotes`, `search`
- Update: `updateNote`, `moveNote`
- Delete: `deleteNote`
- Navigation/rendering: `getBacklinks`, `getFileTree`, `render`, `watchVault`

Implementation shape should match `KnowledgeGraphService`: an Electron-side service wraps a repository plus filesystem helpers, and IPC handlers expose narrow methods to the renderer. The existing IPC vault browser around `src/electron/ipc/handlers.ts` line 1800 can become the compatibility layer for llm-wiki summary calls while new handlers use the shared contract.

## Data Model

Frontmatter schema:

```ts
interface ObsidianFrontmatter {
  title?: string;
  aliases?: string[];
  tags?: string[];
  created?: string;
  updated?: string;
  status?: string;
  source?: string;
  cssclasses?: string[];
  [field: string]: unknown;
}
```

Parsing and serialization:

- Use a YAML/frontmatter parser such as `gray-matter` for implementation.
- Preserve unknown custom fields.
- `updateNote` with `frontmatterPatch` merges keys; `replaceFrontmatter` replaces only the YAML block.
- Write order should keep common fields first (`title`, `aliases`, `tags`, `created`, `updated`, then custom fields).

Link model:

- Wikilink: `[[note]]`
- Alias link: `[[note|alias]]`
- Embed: `![[other-note]]`, `![[image.png]]`
- Headings and blocks: `[[note#Heading]]`, `[[note#^block-id]]`
- Markdown links are tracked for completeness but are not rewritten unless they target vault-relative markdown files.
- Tags are both frontmatter `tags` and inline `#tag/subtag`.

Path resolution:

- Resolution starts from the source note directory, then searches by exact vault-relative path, then by basename without `.md`.
- Ambiguous matches return unresolved/ambiguous metadata to the UI instead of guessing.
- Link rewrites are AST/text-span based. On rename/move, update inbound wikilinks only when the old target resolves uniquely to the moved note.

## Rendering Architecture

Use the existing renderer markdown stack as the base: `ReactMarkdown`, `remark-gfm`, `remark-breaks`, and the existing Mermaid component in `src/renderer/components/markdown-components.tsx`.

Add an Obsidian renderer layer:

- Preprocess frontmatter out of the body before markdown rendering.
- Tokenize Obsidian extensions before `ReactMarkdown`: wikilinks, embeds, inline tags, callouts, heading/block link suffixes.
- Render internal links as app navigation actions: clicking `[[note|alias]]` calls `openVaultNote({ vaultId, path })`.
- Render unresolved links with a distinct style and optional create-note action.

Syntax coverage:

- Standard markdown: `ReactMarkdown` with `remark-gfm` covers headings, lists, tables, fenced code, task lists, and strikethrough.
- Mermaid: preserve fenced ` ```mermaid ` handling through the existing `MermaidDiagram`; keep strict security and sanitized SVG insertion.
- Callouts: transform blockquotes beginning with `[!type]` into typed callout components. Support at least `note`, `info`, `tip`, `warning`, `danger`, `quote`, and fallback custom types.
- Embeds: resolve `![[note]]` to a nested rendered note excerpt with cycle/depth limits; resolve image/audio/video/pdf assets to media components using safe file URLs served through IPC.
- Math: add `remark-math` plus `rehype-katex` and KaTeX CSS. Inline `$...$` and block `$$...$$` render client-side.
- Tags: tokenize inline tags outside code spans and render as clickable chips that call vault search by tag.
- Internal links: resolve on the Electron side and pass resolved targets into render output so the renderer does not scan arbitrary files.

Security:

- Do not enable raw HTML by default. If user setting enables it, sanitize through `rehype-sanitize`.
- Asset loading must go through an IPC file endpoint that validates the path remains inside the vault.
- Mermaid stays at `securityLevel: "strict"`.

## File Watching

Use `chokidar`, already present in the app, with one watcher per active vault:

- Watch markdown and asset extensions; ignore `.git`, `.obsidian/workspace*`, `node_modules`, hidden cache folders, and app archive trash internals as needed.
- Debounce bursts per path.
- On `add`/`change`, re-parse frontmatter and links, then refresh index rows.
- On `unlink`, remove index rows and emit backlink orphan warnings.
- Include `expectedMtimeMs` on update calls to detect external edits and return a conflict instead of overwriting silently.

## File Tree Navigation

The sidebar consumes `ObsidianFileTreeNode`:

```ts
interface ObsidianFileTreeNode {
  vaultId: string;
  path: string;
  name: string;
  type: "directory" | "note" | "asset";
  children?: ObsidianFileTreeNode[];
  noteCount?: number;
  mtimeMs?: number;
}
```

The service returns sorted directories first, then notes, then assets. The UI can lazy-load by directory using `getFileTree({ root, maxDepth })`.

## Live Preview Editing

Use CodeMirror 6 as the editor surface:

- Source of truth is markdown text plus parsed frontmatter.
- Add view plugins/decorations for wikilinks, tags, embeds, callouts, and math.
- Use markdown syntax tree extensions for formatting awareness; avoid DOM-to-markdown conversion.
- Show rendered widgets only outside active cursor ranges, matching Obsidian Live Preview behavior.
- Save pipeline: editor text -> frontmatter serializer -> atomic write via temp file and rename -> index refresh.
- Conflict handling: compare `expectedMtimeMs`; if changed, show diff/merge rather than overwriting.

## Index and Integration

`MarkdownMemoryIndexService` should be reused for full-text chunking/search semantics where possible, but Obsidian vaults need a separate index namespace/table keyed by `vaultId` and vault-relative path. Reasons:

- Vaults can live outside workspaces.
- Obsidian search needs frontmatter, tags, links, backlinks, and file tree metadata.
- User CRUD operations need exact path/link metadata, not only memory chunks.

Recommended split:

- Reuse tokenization/chunking helpers from `MarkdownMemoryIndexService`.
- Add `ObsidianVaultIndexRepository` for notes, links, tags, frontmatter JSON, and chunks.
- Keep memory search able to opt into vault-backed chunks later through a source filter.

llm-wiki coexistence:

- Treat llm-wiki as one possible vault layout, usually at `research/wiki`.
- Existing `llm-wiki:getVaultSummary` remains as a specialized summary endpoint.
- Migration path: register `research/wiki` as an Obsidian vault, then let generic browse/search/render APIs power the UI. llm-wiki scripts keep owning its topology conventions and maintenance reports.

## IPC Pattern

Add IPC channels near the existing vault handlers:

- `obsidianVault:listVaults`
- `obsidianVault:addVault`
- `obsidianVault:updateVault`
- `obsidianVault:removeVault`
- `obsidianVault:createNote`
- `obsidianVault:getNote`
- `obsidianVault:getRawMarkdown`
- `obsidianVault:listNotes`
- `obsidianVault:search`
- `obsidianVault:updateNote`
- `obsidianVault:moveNote`
- `obsidianVault:deleteNote`
- `obsidianVault:getBacklinks`
- `obsidianVault:getFileTree`
- `obsidianVault:render`

All handlers validate payloads with `zod`, resolve through the service, and never expose arbitrary absolute file reads to the renderer.

## Risks and Mitigations

| Risk | Mitigation |
|---|---|
| Corrupting user vault files | Atomic writes, `expectedMtimeMs`, backups for rename/delete, archive mode default |
| Path traversal or symlink escape | Central path resolver with realpath checks against `rootPath` |
| Broken backlinks after rename | Build link graph first; rewrite only uniquely resolved inbound links; report ambiguous links |
| Rendering divergence from Obsidian | Start with explicit syntax coverage above; add fixture tests from real Obsidian notes |
| Embed recursion | Depth limit and visited-path set |
| External edits racing app writes | Chokidar refresh plus mtime conflict detection |
| Large vault performance | Incremental index, lazy file tree, max file size for indexing, debounced watcher |
| Unsafe HTML/SVG/media | Sanitization, strict Mermaid, validated IPC asset serving |

## Effort Estimate

Must-have:

- Vault config, path safety, multi-vault repository: 2-3 days
- CRUD service and IPC handlers: 4-6 days
- Frontmatter/link parser and backlink-safe rename/delete: 4-6 days
- Search/index integration with tags/frontmatter: 3-5 days
- Renderer for markdown, Mermaid, callouts, embeds, math, tags, internal links: 5-8 days
- File watching and conflict detection: 2-3 days

Should-have:

- File tree navigation API and sidebar integration: 2-3 days
- CodeMirror 6 Live Preview editor: 8-12 days

Total: roughly 20-31 engineering days for must-have work, plus 10-15 days for should-have work.

## Requirement Mapping

- Vault configuration model: `ObsidianVaultConfig`, config storage rules, multi-vault identity.
- CRUD service interface: `ObsidianVaultService` in `src/shared/obsidian-vault-types.ts`.
- Data model: frontmatter schema, path/link resolution, link types.
- Rendering strategy: renderer architecture and syntax coverage.
- File watching: chokidar strategy and conflict detection.
- File tree navigation: `ObsidianFileTreeNode` and lazy tree API.
- Live Preview editing: CodeMirror 6 architecture.
- Integration points: MarkdownMemoryIndexService reuse, llm-wiki coexistence, IPC channel plan.
