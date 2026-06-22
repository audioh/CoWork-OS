import * as fs from "fs/promises";
import * as path from "path";
import { randomUUID } from "crypto";
import chokidar from "chokidar";
import { getUserDataDir } from "../utils/user-data-dir";
import type {
  ObsidianBacklink,
  ObsidianCreateNoteInput,
  ObsidianDeleteNoteInput,
  ObsidianFileTreeNode,
  ObsidianMoveNoteInput,
  ObsidianNote,
  ObsidianNoteIdentity,
  ObsidianRenderedDocument,
  ObsidianRenderRequest,
  ObsidianSearchQuery,
  ObsidianSearchResult,
  ObsidianUpdateNoteInput,
  ObsidianVaultConfig,
  ObsidianVaultId,
  ObsidianVaultRelativePath,
  ObsidianVaultService as ObsidianVaultServiceContract,
  ObsidianVaultWatchEvent,
} from "../../shared/obsidian-vault-types";

type StoreShape = {
  vaults: ObsidianVaultConfig[];
};

const STORE_FILE = "obsidian-vaults.json";
const DEFAULT_ARCHIVE_DIRECTORY = ".cowork-archive";
const IGNORED_DIRECTORIES = new Set([".git", ".obsidian", "node_modules"]);
const WIKILINK_RE = /(!?)\[\[([^\]|#^]+)(#[^\]|]+|\^[^\]|]+)?(\|[^\]]+)?\]\]/g;

function normalizeRelativePath(input?: string): string {
  if (!input) return "";
  return input.replace(/\\/g, "/").replace(/^\/+/, "").replace(/\/+$/, "");
}

function titleFromPath(filePath: string): string {
  return path.basename(filePath, path.extname(filePath));
}

function stripMarkdownExtension(filePath: string): string {
  return filePath.endsWith(".md") ? filePath.slice(0, -3) : filePath;
}

function markdownPath(input: string): string {
  const clean = normalizeRelativePath(input);
  return clean.endsWith(".md") ? clean : `${clean}.md`;
}

function contextSnippet(markdown: string, index: number): string {
  const lineStart = markdown.lastIndexOf("\n", index) + 1;
  const lineEnd = markdown.indexOf("\n", index);
  return markdown.slice(lineStart, lineEnd === -1 ? markdown.length : lineEnd).trim();
}

function lineColumn(markdown: string, index: number): { line: number; column: number } {
  const before = markdown.slice(0, index);
  const lines = before.split("\n");
  return { line: lines.length, column: lines[lines.length - 1].length + 1 };
}

function serializeFrontmatter(frontmatter?: Record<string, unknown>): string {
  if (!frontmatter || Object.keys(frontmatter).length === 0) return "";
  const lines = Object.entries(frontmatter).map(([key, value]) => {
    if (Array.isArray(value)) return `${key}: [${value.map((item) => JSON.stringify(item)).join(", ")}]`;
    if (typeof value === "string") return `${key}: ${JSON.stringify(value)}`;
    return `${key}: ${JSON.stringify(value)}`;
  });
  return `---\n${lines.join("\n")}\n---\n\n`;
}

function stripFrontmatter(markdown: string): string {
  if (!markdown.startsWith("---\n")) return markdown;
  const endIndex = markdown.indexOf("\n---", 4);
  if (endIndex === -1) return markdown;
  return markdown.slice(endIndex + 4).replace(/^\r?\n/, "");
}

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

export class ObsidianVaultService implements ObsidianVaultServiceContract {
  private readonly storePath: string;

  constructor(storePath = path.join(getUserDataDir(), STORE_FILE)) {
    this.storePath = storePath;
  }

  async listVaults(workspaceId: string): Promise<ObsidianVaultConfig[]> {
    const store = await this.readStore();
    return store.vaults.filter((vault) => vault.workspaceId === workspaceId);
  }

  async addVault(input: {
    workspaceId: string;
    name: string;
    rootPath: string;
    makeDefault?: boolean;
  }): Promise<ObsidianVaultConfig> {
    const rootPath = path.resolve(input.rootPath);
    const stat = await fs.stat(rootPath);
    if (!stat.isDirectory()) {
      throw new Error("Vault path must be a directory");
    }

    const store = await this.readStore();
    const existing = store.vaults.find(
      (vault) => vault.workspaceId === input.workspaceId && path.resolve(vault.rootPath) === rootPath,
    );
    if (existing) return existing;

    const now = Date.now();
    const makeDefault =
      input.makeDefault === true ||
      !store.vaults.some((vault) => vault.workspaceId === input.workspaceId);
    const vault: ObsidianVaultConfig = {
      id: randomUUID(),
      workspaceId: input.workspaceId,
      name: input.name.trim() || path.basename(rootPath),
      rootPath,
      archiveDirectory: DEFAULT_ARCHIVE_DIRECTORY,
      metadataPath: path.join(rootPath, ".obsidian"),
      isDefault: makeDefault,
      createdAt: now,
      updatedAt: now,
    };

    const vaults = makeDefault
      ? store.vaults.map((item) =>
          item.workspaceId === input.workspaceId ? { ...item, isDefault: false, updatedAt: now } : item,
        )
      : store.vaults;
    await this.writeStore({ vaults: [...vaults, vault] });
    return vault;
  }

  async updateVault(
    vaultId: ObsidianVaultId,
    patch: Partial<Pick<ObsidianVaultConfig, "name" | "archiveDirectory" | "isDefault">>,
  ): Promise<ObsidianVaultConfig> {
    const store = await this.readStore();
    const current = this.findVault(store, vaultId);
    const now = Date.now();
    const updated: ObsidianVaultConfig = {
      ...current,
      ...patch,
      name: patch.name?.trim() || current.name,
      archiveDirectory: normalizeRelativePath(patch.archiveDirectory) || current.archiveDirectory,
      updatedAt: now,
    };
    const vaults = store.vaults.map((vault) => {
      if (vault.id === vaultId) return updated;
      if (patch.isDefault === true && vault.workspaceId === current.workspaceId) {
        return { ...vault, isDefault: false, updatedAt: now };
      }
      return vault;
    });
    await this.writeStore({ vaults });
    return updated;
  }

  async removeVault(vaultId: ObsidianVaultId): Promise<void> {
    const store = await this.readStore();
    await this.writeStore({ vaults: store.vaults.filter((vault) => vault.id !== vaultId) });
  }

  async createNote(input: ObsidianCreateNoteInput): Promise<ObsidianNote> {
    const vault = await this.getVault(input.vaultId);
    const directory = normalizeRelativePath(input.directory);
    const fileName = input.fileName?.trim() || `${input.title.trim()}.md`;
    const relativePath = normalizeRelativePath(path.posix.join(directory, fileName.endsWith(".md") ? fileName : `${fileName}.md`));
    const fullPath = this.resolveVaultPath(vault, relativePath);
    if (!input.overwrite && (await pathExists(fullPath))) {
      throw new Error("Note already exists");
    }
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, `${serializeFrontmatter(input.frontmatter)}${input.body}`, "utf-8");
    return this.getNote({ vaultId: input.vaultId, path: relativePath });
  }

  async getNote(identity: ObsidianNoteIdentity): Promise<ObsidianNote> {
    const vault = await this.getVault(identity.vaultId);
    const relativePath = normalizeRelativePath(identity.path);
    const fullPath = this.resolveVaultPath(vault, relativePath);
    const [rawMarkdown, stat] = await Promise.all([fs.readFile(fullPath, "utf-8"), fs.stat(fullPath)]);
    const links = await this.extractLinks(vault, relativePath, rawMarkdown);
    const backlinks = await this.getBacklinks({ vaultId: identity.vaultId, path: relativePath });
    return {
      vaultId: identity.vaultId,
      path: relativePath,
      title: titleFromPath(relativePath),
      body: stripFrontmatter(rawMarkdown),
      rawMarkdown,
      frontmatter: {},
      links,
      backlinks,
      stat: { size: stat.size, mtimeMs: stat.mtimeMs, ctimeMs: stat.ctimeMs },
    };
  }

  async getRawMarkdown(identity: ObsidianNoteIdentity): Promise<string> {
    return (await this.getNote(identity)).rawMarkdown;
  }

  async listNotes(input: {
    vaultId: ObsidianVaultId;
    directory?: ObsidianVaultRelativePath;
    recursive?: boolean;
  }): Promise<ObsidianNoteIdentity[]> {
    const tree = await this.getFileTree({ vaultId: input.vaultId, root: input.directory });
    const notes: ObsidianNoteIdentity[] = [];
    const visit = (node: ObsidianFileTreeNode) => {
      if (node.type === "note") notes.push({ vaultId: node.vaultId, path: node.path });
      if (input.recursive !== false) node.children?.forEach(visit);
    };
    visit(tree);
    return notes;
  }

  async search(_input: ObsidianSearchQuery): Promise<ObsidianSearchResult[]> {
    return [];
  }

  async updateNote(input: ObsidianUpdateNoteInput): Promise<ObsidianNote> {
    const vault = await this.getVault(input.vaultId);
    const relativePath = normalizeRelativePath(input.path);
    const fullPath = this.resolveVaultPath(vault, relativePath);
    if (typeof input.expectedMtimeMs === "number") {
      const stat = await fs.stat(fullPath);
      if (Math.abs(stat.mtimeMs - input.expectedMtimeMs) > 1) {
        throw new Error("Note changed on disk. Refresh before saving.");
      }
    }
    if (typeof input.body === "string" || input.replaceFrontmatter || input.frontmatterPatch) {
      const current = await fs.readFile(fullPath, "utf-8");
      const nextBody = typeof input.body === "string" ? input.body : stripFrontmatter(current);
      const nextFrontmatter = input.replaceFrontmatter ?? input.frontmatterPatch;
      await fs.writeFile(fullPath, `${serializeFrontmatter(nextFrontmatter)}${nextBody}`, "utf-8");
    }
    return this.getNote({ vaultId: input.vaultId, path: relativePath });
  }

  async moveNote(input: ObsidianMoveNoteInput): Promise<ObsidianNote> {
    const vault = await this.getVault(input.vaultId);
    const fromPath = normalizeRelativePath(input.fromPath);
    const toPath = normalizeRelativePath(input.toPath);
    const fromFullPath = this.resolveVaultPath(vault, fromPath);
    const toFullPath = this.resolveVaultPath(vault, toPath);
    if (typeof input.expectedMtimeMs === "number") {
      const stat = await fs.stat(fromFullPath);
      if (Math.abs(stat.mtimeMs - input.expectedMtimeMs) > 1) {
        throw new Error("Note changed on disk. Refresh before moving.");
      }
    }
    if (input.updateInboundLinks) {
      await this.rewriteInboundWikilinks(vault, fromPath, toPath);
    }
    await fs.mkdir(path.dirname(toFullPath), { recursive: true });
    await fs.rename(fromFullPath, toFullPath);
    return this.getNote({ vaultId: input.vaultId, path: toPath });
  }

  async deleteNote(input: ObsidianDeleteNoteInput): Promise<{
    deletedPath: ObsidianVaultRelativePath;
    archivedPath?: ObsidianVaultRelativePath;
    orphanedBacklinks: ObsidianBacklink[];
  }> {
    const vault = await this.getVault(input.vaultId);
    const relativePath = normalizeRelativePath(input.path);
    const backlinks = input.updateInboundLinks ? await this.getBacklinks({ vaultId: input.vaultId, path: relativePath }) : [];
    if (input.mode === "archive") {
      const archivedPath = await this.nextArchivePath(vault, relativePath);
      const from = this.resolveVaultPath(vault, relativePath);
      const to = this.resolveVaultPath(vault, archivedPath);
      await fs.mkdir(path.dirname(to), { recursive: true });
      await fs.rename(from, to);
      return { deletedPath: relativePath, archivedPath, orphanedBacklinks: backlinks };
    }
    await fs.rm(this.resolveVaultPath(vault, relativePath), { recursive: true, force: false });
    return { deletedPath: relativePath, orphanedBacklinks: backlinks };
  }

  async getBacklinks(identity: ObsidianNoteIdentity): Promise<ObsidianBacklink[]> {
    const vault = await this.getVault(identity.vaultId);
    const targetPath = normalizeRelativePath(identity.path);
    const notes = await this.listNotes({ vaultId: vault.id, recursive: true });
    const backlinks: ObsidianBacklink[] = [];
    for (const note of notes) {
      if (note.path === targetPath) continue;
      const fullPath = this.resolveVaultPath(vault, note.path);
      const markdown = await fs.readFile(fullPath, "utf-8");
      const links = await this.extractLinks(vault, note.path, markdown);
      for (const link of links) {
        if (link.resolvedPath === targetPath) {
          backlinks.push({
            sourcePath: note.path,
            sourceTitle: titleFromPath(note.path),
            link,
            context: contextSnippet(markdown, markdown.indexOf(link.raw)),
          });
        }
      }
    }
    return backlinks;
  }

  async getFileTree(input: {
    vaultId: ObsidianVaultId;
    root?: ObsidianVaultRelativePath;
    maxDepth?: number;
  }): Promise<ObsidianFileTreeNode> {
    const vault = await this.getVault(input.vaultId);
    const root = normalizeRelativePath(input.root);
    const rootFullPath = this.resolveVaultPath(vault, root);
    const stat = await fs.stat(rootFullPath);
    if (!stat.isDirectory()) throw new Error("Tree root must be a directory");
    return this.buildTree(vault, root, 0, input.maxDepth ?? 12);
  }

  async render(_input: ObsidianRenderRequest): Promise<ObsidianRenderedDocument> {
    return { html: "", links: [], unresolvedLinks: [], embeds: [] };
  }

  async watchVault(
    vaultId: ObsidianVaultId,
    onEvent: (event: ObsidianVaultWatchEvent) => void,
  ): Promise<() => Promise<void>> {
    const vault = await this.getVault(vaultId);
    const watcher = chokidar.watch(vault.rootPath, {
      ignoreInitial: true,
      ignored: (candidate) => {
        const relative = normalizeRelativePath(path.relative(vault.rootPath, candidate));
        return relative
          .split("/")
          .some((part) => part === ".git" || part === "node_modules" || part === ".obsidian");
      },
      awaitWriteFinish: { stabilityThreshold: 150, pollInterval: 50 },
    });
    const emit = (event: ObsidianVaultWatchEvent["event"], filePath: string) => {
      const relative = normalizeRelativePath(path.relative(vault.rootPath, filePath));
      if (!relative || (!relative.endsWith(".md") && event !== "addDir" && event !== "unlinkDir")) return;
      onEvent({ vaultId, path: relative, event, occurredAt: Date.now() });
    };
    watcher.on("add", (filePath) => emit("add", filePath));
    watcher.on("change", (filePath) => emit("change", filePath));
    watcher.on("unlink", (filePath) => emit("unlink", filePath));
    watcher.on("addDir", (filePath) => emit("addDir", filePath));
    watcher.on("unlinkDir", (filePath) => emit("unlinkDir", filePath));
    return async () => {
      await watcher.close();
    };
  }

  private async readStore(): Promise<StoreShape> {
    try {
      const raw = await fs.readFile(this.storePath, "utf-8");
      const parsed = JSON.parse(raw) as Partial<StoreShape>;
      return { vaults: Array.isArray(parsed.vaults) ? parsed.vaults : [] };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return { vaults: [] };
      throw error;
    }
  }

  private async writeStore(store: StoreShape): Promise<void> {
    await fs.mkdir(path.dirname(this.storePath), { recursive: true });
    await fs.writeFile(this.storePath, JSON.stringify(store, null, 2), "utf-8");
  }

  private findVault(store: StoreShape, vaultId: string): ObsidianVaultConfig {
    const vault = store.vaults.find((candidate) => candidate.id === vaultId);
    if (!vault) throw new Error("Vault not found");
    return vault;
  }

  private async getVault(vaultId: string): Promise<ObsidianVaultConfig> {
    return this.findVault(await this.readStore(), vaultId);
  }

  private async listMarkdownPaths(vault: ObsidianVaultConfig): Promise<string[]> {
    const paths: string[] = [];
    const visit = async (relativeDirectory: string) => {
      const directory = this.resolveVaultPath(vault, relativeDirectory);
      const entries = await fs.readdir(directory, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.name.startsWith(".") || IGNORED_DIRECTORIES.has(entry.name)) continue;
        const relative = normalizeRelativePath(path.posix.join(relativeDirectory, entry.name));
        if (entry.isDirectory()) {
          await visit(relative);
        } else if (entry.isFile() && entry.name.endsWith(".md")) {
          paths.push(relative);
        }
      }
    };
    await visit("");
    return paths;
  }

  private async resolveLinkTarget(
    vault: ObsidianVaultConfig,
    sourcePath: string,
    target: string,
  ): Promise<ObsidianVaultRelativePath | undefined> {
    const sourceDirectory = normalizeRelativePath(path.posix.dirname(sourcePath) === "." ? "" : path.posix.dirname(sourcePath));
    const localTarget = normalizeRelativePath(path.posix.join(sourceDirectory, markdownPath(target)));
    if (await pathExists(this.resolveVaultPath(vault, localTarget))) return localTarget;
    const directTarget = markdownPath(target);
    if (await pathExists(this.resolveVaultPath(vault, directTarget))) return directTarget;
    const targetBase = titleFromPath(target);
    const matches = (await this.listMarkdownPaths(vault)).filter((candidate) => titleFromPath(candidate) === targetBase);
    return matches.length === 1 ? matches[0] : undefined;
  }

  private async extractLinks(
    vault: ObsidianVaultConfig,
    sourcePath: string,
    markdown: string,
  ): Promise<ObsidianBacklink["link"][]> {
    const links: ObsidianBacklink["link"][] = [];
    const matches = Array.from(markdown.matchAll(WIKILINK_RE));
    for (const match of matches) {
      const raw = match[0];
      const target = normalizeRelativePath(match[2] ?? "");
      const position = lineColumn(markdown, match.index ?? 0);
      links.push({
        kind: match[1] ? "embed" : match[4] ? "alias" : "wikilink",
        raw,
        target,
        alias: match[4]?.slice(1),
        heading: match[3]?.startsWith("#") ? match[3].slice(1) : undefined,
        blockId: match[3]?.startsWith("^") ? match[3].slice(1) : undefined,
        resolvedPath: await this.resolveLinkTarget(vault, sourcePath, target),
        line: position.line,
        column: position.column,
      });
    }
    return links;
  }

  private async rewriteInboundWikilinks(
    vault: ObsidianVaultConfig,
    fromPath: string,
    toPath: string,
  ): Promise<void> {
    const notes = await this.listMarkdownPaths(vault);
    const fromBare = stripMarkdownExtension(fromPath);
    const toBare = stripMarkdownExtension(toPath);
    for (const notePath of notes) {
      if (notePath === toPath) continue;
      const fullPath = this.resolveVaultPath(vault, notePath);
      const markdown = await fs.readFile(fullPath, "utf-8");
      const links = await this.extractLinks(vault, notePath, markdown);
      const targets = new Set(links.filter((link) => link.resolvedPath === fromPath).map((link) => link.raw));
      if (targets.size === 0) continue;
      const updated = markdown.replace(WIKILINK_RE, (raw, embed, target, suffix = "", alias = "") => {
        if (!targets.has(raw)) return raw;
        const replacementTarget = target.includes("/") ? toBare : titleFromPath(toBare);
        return `${embed}[[${replacementTarget}${suffix}${alias}]]`;
      });
      if (updated !== markdown) await fs.writeFile(fullPath, updated, "utf-8");
    }
  }

  private async nextArchivePath(vault: ObsidianVaultConfig, relativePath: string): Promise<string> {
    const parsed = path.posix.parse(relativePath);
    const base = normalizeRelativePath(path.posix.join(vault.archiveDirectory, parsed.dir, parsed.base));
    if (!(await pathExists(this.resolveVaultPath(vault, base)))) return base;
    for (let index = 1; index < 1000; index += 1) {
      const candidate = normalizeRelativePath(path.posix.join(vault.archiveDirectory, parsed.dir, `${parsed.name}-${index}${parsed.ext}`));
      if (!(await pathExists(this.resolveVaultPath(vault, candidate)))) return candidate;
    }
    throw new Error("Unable to choose archive path");
  }

  private resolveVaultPath(vault: ObsidianVaultConfig, relativePath: string): string {
    const resolved = path.resolve(vault.rootPath, normalizeRelativePath(relativePath));
    const root = path.resolve(vault.rootPath);
    if (resolved !== root && !resolved.startsWith(root + path.sep)) {
      throw new Error("Path escapes vault root");
    }
    return resolved;
  }

  private async buildTree(
    vault: ObsidianVaultConfig,
    relativePath: string,
    depth: number,
    maxDepth: number,
  ): Promise<ObsidianFileTreeNode> {
    const fullPath = this.resolveVaultPath(vault, relativePath);
    const stat = await fs.stat(fullPath);
    const name = relativePath ? path.basename(relativePath) : vault.name;
    const node: ObsidianFileTreeNode = {
      vaultId: vault.id,
      path: normalizeRelativePath(relativePath),
      name,
      type: stat.isDirectory() ? "directory" : path.extname(name).toLowerCase() === ".md" ? "note" : "asset",
      mtimeMs: stat.mtimeMs,
    };

    if (!stat.isDirectory() || depth >= maxDepth) return node;

    const entries = await fs.readdir(fullPath, { withFileTypes: true });
    const children = await Promise.all(
      entries
        .filter((entry) => {
          if (entry.name.startsWith(".")) return entry.name !== ".obsidian";
          if (entry.isDirectory()) return !IGNORED_DIRECTORIES.has(entry.name);
          return path.extname(entry.name).toLowerCase() === ".md";
        })
        .filter((entry) => entry.name !== ".obsidian")
        .map((entry) =>
          this.buildTree(
            vault,
            normalizeRelativePath(path.posix.join(relativePath, entry.name)),
            depth + 1,
            maxDepth,
          ),
        ),
    );
    node.children = children.sort((a, b) => {
      if (a.type === b.type) return a.name.localeCompare(b.name);
      return a.type === "directory" ? -1 : 1;
    });
    node.noteCount = node.children.reduce((count, child) => count + (child.type === "note" ? 1 : child.noteCount ?? 0), 0);
    return node;
  }
}
