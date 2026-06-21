export type ObsidianVaultId = string;
export type ObsidianVaultRelativePath = string;

export type ObsidianLinkKind = "wikilink" | "alias" | "embed" | "markdown" | "tag";
export type ObsidianDeleteMode = "trash" | "archive" | "permanent";

export interface ObsidianVaultConfig {
  id: ObsidianVaultId;
  workspaceId: string;
  name: string;
  rootPath: string;
  archiveDirectory: ObsidianVaultRelativePath;
  metadataPath: string;
  isDefault: boolean;
  createdAt: number;
  updatedAt: number;
  lastIndexedAt?: number;
}

export interface ObsidianFrontmatter {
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

export interface ObsidianNoteIdentity {
  vaultId: ObsidianVaultId;
  path: ObsidianVaultRelativePath;
}

export interface ObsidianLink {
  kind: ObsidianLinkKind;
  raw: string;
  target: string;
  resolvedPath?: ObsidianVaultRelativePath;
  alias?: string;
  heading?: string;
  blockId?: string;
  line: number;
  column: number;
}

export interface ObsidianBacklink {
  sourcePath: ObsidianVaultRelativePath;
  sourceTitle: string;
  link: ObsidianLink;
  context: string;
}

export interface ObsidianNote {
  vaultId: ObsidianVaultId;
  path: ObsidianVaultRelativePath;
  title: string;
  body: string;
  rawMarkdown: string;
  frontmatter: ObsidianFrontmatter;
  links: ObsidianLink[];
  backlinks: ObsidianBacklink[];
  stat: {
    size: number;
    mtimeMs: number;
    ctimeMs: number;
  };
}

export interface ObsidianCreateNoteInput {
  vaultId: ObsidianVaultId;
  title: string;
  body: string;
  frontmatter?: ObsidianFrontmatter;
  directory?: ObsidianVaultRelativePath;
  fileName?: string;
  overwrite?: boolean;
}

export interface ObsidianUpdateNoteInput {
  vaultId: ObsidianVaultId;
  path: ObsidianVaultRelativePath;
  body?: string;
  frontmatterPatch?: ObsidianFrontmatter;
  replaceFrontmatter?: ObsidianFrontmatter;
  expectedMtimeMs?: number;
}

export interface ObsidianMoveNoteInput {
  vaultId: ObsidianVaultId;
  fromPath: ObsidianVaultRelativePath;
  toPath: ObsidianVaultRelativePath;
  updateInboundLinks: boolean;
  expectedMtimeMs?: number;
}

export interface ObsidianDeleteNoteInput {
  vaultId: ObsidianVaultId;
  path: ObsidianVaultRelativePath;
  mode: ObsidianDeleteMode;
  updateInboundLinks: boolean;
}

export interface ObsidianSearchQuery {
  vaultId: ObsidianVaultId;
  query?: string;
  directory?: ObsidianVaultRelativePath;
  tags?: string[];
  frontmatter?: Record<string, unknown>;
  limit?: number;
}

export interface ObsidianSearchResult {
  note: ObsidianNoteIdentity & {
    title: string;
    frontmatter: ObsidianFrontmatter;
    excerpt: string;
    mtimeMs: number;
  };
  score: number;
  matches: Array<{
    line: number;
    text: string;
    field: "body" | "frontmatter" | "tag" | "path";
  }>;
}

export interface ObsidianFileTreeNode {
  vaultId: ObsidianVaultId;
  path: ObsidianVaultRelativePath;
  name: string;
  type: "directory" | "note" | "asset";
  children?: ObsidianFileTreeNode[];
  noteCount?: number;
  mtimeMs?: number;
}

export interface ObsidianRenderRequest {
  vaultId: ObsidianVaultId;
  path: ObsidianVaultRelativePath;
  markdown: string;
  mode: "preview" | "live-preview";
}

export interface ObsidianRenderedDocument {
  html: string;
  links: ObsidianLink[];
  unresolvedLinks: ObsidianLink[];
  embeds: Array<{
    source: ObsidianLink;
    contentType: "note" | "image" | "pdf" | "audio" | "video" | "unknown";
    resolvedPath?: ObsidianVaultRelativePath;
  }>;
}

export interface ObsidianVaultWatchEvent {
  vaultId: ObsidianVaultId;
  path: ObsidianVaultRelativePath;
  event: "add" | "change" | "unlink" | "addDir" | "unlinkDir";
  occurredAt: number;
}

export interface ObsidianVaultService {
  listVaults(workspaceId: string): Promise<ObsidianVaultConfig[]>;
  addVault(input: {
    workspaceId: string;
    name: string;
    rootPath: string;
    makeDefault?: boolean;
  }): Promise<ObsidianVaultConfig>;
  updateVault(
    vaultId: ObsidianVaultId,
    patch: Partial<Pick<ObsidianVaultConfig, "name" | "archiveDirectory" | "isDefault">>,
  ): Promise<ObsidianVaultConfig>;
  removeVault(vaultId: ObsidianVaultId): Promise<void>;

  createNote(input: ObsidianCreateNoteInput): Promise<ObsidianNote>;
  getNote(identity: ObsidianNoteIdentity): Promise<ObsidianNote>;
  getRawMarkdown(identity: ObsidianNoteIdentity): Promise<string>;
  listNotes(input: {
    vaultId: ObsidianVaultId;
    directory?: ObsidianVaultRelativePath;
    recursive?: boolean;
  }): Promise<ObsidianNoteIdentity[]>;
  search(input: ObsidianSearchQuery): Promise<ObsidianSearchResult[]>;

  updateNote(input: ObsidianUpdateNoteInput): Promise<ObsidianNote>;
  moveNote(input: ObsidianMoveNoteInput): Promise<ObsidianNote>;
  deleteNote(input: ObsidianDeleteNoteInput): Promise<{
    deletedPath: ObsidianVaultRelativePath;
    archivedPath?: ObsidianVaultRelativePath;
    orphanedBacklinks: ObsidianBacklink[];
  }>;

  getBacklinks(identity: ObsidianNoteIdentity): Promise<ObsidianBacklink[]>;
  getFileTree(input: {
    vaultId: ObsidianVaultId;
    root?: ObsidianVaultRelativePath;
    maxDepth?: number;
  }): Promise<ObsidianFileTreeNode>;
  render(input: ObsidianRenderRequest): Promise<ObsidianRenderedDocument>;
  watchVault(
    vaultId: ObsidianVaultId,
    onEvent: (event: ObsidianVaultWatchEvent) => void,
  ): Promise<() => Promise<void>>;
}
