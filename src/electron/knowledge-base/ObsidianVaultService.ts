import * as fs from "fs/promises";
import * as path from "path";
import { randomUUID } from "crypto";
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

function normalizeRelativePath(input?: string): string {
  if (!input) return "";
  return input.replace(/\\/g, "/").replace(/^\/+/, "").replace(/\/+$/, "");
}

function titleFromPath(filePath: string): string {
  return path.basename(filePath, path.extname(filePath));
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
    await fs.writeFile(fullPath, input.body, "utf-8");
    return this.getNote({ vaultId: input.vaultId, path: relativePath });
  }

  async getNote(identity: ObsidianNoteIdentity): Promise<ObsidianNote> {
    const vault = await this.getVault(identity.vaultId);
    const relativePath = normalizeRelativePath(identity.path);
    const fullPath = this.resolveVaultPath(vault, relativePath);
    const [rawMarkdown, stat] = await Promise.all([fs.readFile(fullPath, "utf-8"), fs.stat(fullPath)]);
    return {
      vaultId: identity.vaultId,
      path: relativePath,
      title: titleFromPath(relativePath),
      body: rawMarkdown,
      rawMarkdown,
      frontmatter: {},
      links: [],
      backlinks: [],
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
    if (typeof input.body === "string") {
      await fs.writeFile(fullPath, input.body, "utf-8");
    }
    return this.getNote({ vaultId: input.vaultId, path: relativePath });
  }

  async moveNote(input: ObsidianMoveNoteInput): Promise<ObsidianNote> {
    const vault = await this.getVault(input.vaultId);
    const fromPath = normalizeRelativePath(input.fromPath);
    const toPath = normalizeRelativePath(input.toPath);
    const fromFullPath = this.resolveVaultPath(vault, fromPath);
    const toFullPath = this.resolveVaultPath(vault, toPath);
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
    await fs.rm(this.resolveVaultPath(vault, relativePath), { recursive: true, force: false });
    return { deletedPath: relativePath, orphanedBacklinks: [] };
  }

  async getBacklinks(_identity: ObsidianNoteIdentity): Promise<ObsidianBacklink[]> {
    return [];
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
    _vaultId: ObsidianVaultId,
    _onEvent: (event: ObsidianVaultWatchEvent) => void,
  ): Promise<() => Promise<void>> {
    return async () => {};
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
