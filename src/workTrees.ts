/**
 * [v1.4] Git work-tree discovery and `repo` matching (spec §6.6).
 * No VS Code imports — unit-testable with a real filesystem.
 */
import * as fs from 'fs';
import * as path from 'path';

export const FIND_IN_RECENT = 'Find in Recent…';
export const OPEN_FOLDER = 'Open folder…';
export const OPEN = 'Open';
export const CANCEL = 'Cancel';
export const PENDING_KEY = 'deepDiffLinks.pendingLink';
export const PENDING_TTL_MS = 60_000;

export interface DiscoveredWorkTree {
  gitRoot: string;
  /** Workspace folder (or picked folder) that contains this git root. */
  container: string;
}

export interface NamedWorkTree extends DiscoveredWorkTree {
  names: string[];
}

export interface RouteCandidate {
  gitRoot: string;
  openUri: string;
  /** Basename of the `.code-workspace` when the candidate came from one. */
  workspaceFileName?: string;
}

export interface PendingLink {
  uri: string;
  folderUri: string;
  repo: string;
  createdAt: number;
}

export type RecentEntry = { kind: 'folder'; fsPath: string } | { kind: 'workspaceFile'; fsPath: string };

export type U8FollowUp = 'find' | 'open-folder' | 'stop';

export function handleU8Action(action: string | undefined): U8FollowUp {
  if (action === FIND_IN_RECENT) return 'find';
  if (action === OPEN_FOLDER) return 'open-folder';
  return 'stop';
}

export function isPendingFresh(createdAt: number, now: number): boolean {
  return now - createdAt < PENDING_TTL_MS;
}

export function parsePending(raw: unknown, now: number): PendingLink | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const o = raw as Record<string, unknown>;
  if (typeof o.uri !== 'string' || typeof o.folderUri !== 'string' || typeof o.repo !== 'string' || typeof o.createdAt !== 'number') {
    return undefined;
  }
  if (!isPendingFresh(o.createdAt, now)) return undefined;
  return { uri: o.uri, folderUri: o.folderUri, repo: o.repo, createdAt: o.createdAt };
}

/**
 * After Find→Open, `openExternal` may hit the window that started the route
 * (the destination was already open, so its host did not restart).
 * `skip`: same URI, dest is another window — do not U8 again.
 * `clear-and-continue`: dest is this window and this invocation is that URI.
 * `clear-and-replay`: dest is this window and we were not given that URI (focus / activate).
 */
export type PendingConsumeAction = 'none' | 'skip' | 'clear-and-continue' | 'clear-and-replay';

export function pendingConsumeAction(
  pending: PendingLink | undefined,
  sameUri: boolean,
  windowHasGitRoot: boolean,
): PendingConsumeAction {
  if (!pending) return 'none';
  if (!windowHasGitRoot) return sameUri ? 'skip' : 'none';
  if (sameUri) return 'clear-and-continue';
  return 'clear-and-replay';
}

export function isGitWorkTree(dir: string): boolean {
  try {
    const st = fs.statSync(path.join(dir, '.git'));
    return st.isFile() || st.isDirectory();
  } catch {
    return false;
  }
}

function skipChildName(name: string): boolean {
  return name === 'node_modules' || name === '.git' || name.startsWith('.');
}

/** Work trees at `folder` itself and its immediate children (not deeper). */
export function discoverWorkTrees(folder: string): DiscoveredWorkTree[] {
  const out: DiscoveredWorkTree[] = [];
  if (isGitWorkTree(folder)) out.push({ gitRoot: folder, container: folder });
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(folder, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const ent of entries) {
    if (!ent.isDirectory() || skipChildName(ent.name)) continue;
    const child = path.join(folder, ent.name);
    if (isGitWorkTree(child)) out.push({ gitRoot: child, container: folder });
  }
  return out;
}

export function discoverWindowWorkTrees(folderPaths: readonly string[]): DiscoveredWorkTree[] {
  return folderPaths.flatMap((f) => discoverWorkTrees(f));
}

/** Clone URL (`https://…`, `ssh://…`, `git@host:org/repo.git`), not `owner/repo` or a filesystem path. */
export function looksLikeGitRemoteUrl(value: string): boolean {
  if (/^file:/i.test(value)) return false;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(value)) return true;
  return /^[^/@]+@[^/:]+:\S+$/.test(value);
}

/** `github.com/owner/repo` (host + path), not `owner/repo` and not a filesystem path. */
export function looksLikeRemoteIdentity(value: string): boolean {
  if (looksLikeGitRemoteUrl(value)) return false;
  if (!value.includes('/') || value.startsWith('/') || value.includes('\\')) return false;
  if (value.includes('..') || /^[A-Za-z]:/.test(value)) return false;
  const host = value.split('/')[0] ?? '';
  return host.includes('.') && !host.startsWith('.');
}

/** Identity to match against work-tree remotes, or `undefined` when `repo` is a short name. */
export function identityFromRepoParam(repo: string): string | undefined {
  if (looksLikeGitRemoteUrl(repo)) return remoteUrlToIdentity(repo);
  if (looksLikeRemoteIdentity(repo)) return remoteUrlToIdentity(`https://${repo}`);
  return undefined;
}

/** Last path segment of a remote URL, with a trailing `.git` stripped. */
export function remoteUrlToName(url: string): string | undefined {
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  const slash = trimmed.replace(/\\/g, '/').replace(/\/+$/, '');
  const noGit = slash.replace(/\.git$/i, '');
  const segment = noGit.split('/').filter((s) => s.length > 0).pop();
  if (!segment) return undefined;
  const afterColon = segment.includes(':') ? segment.slice(segment.lastIndexOf(':') + 1) : segment;
  return afterColon.length > 0 ? afterColon : undefined;
}

/** GitHub web paths after `owner/repo`. */
const GITHUB_WEB_EXTRAS = new Set([
  'blob',
  'tree',
  'commit',
  'commits',
  'pull',
  'pulls',
  'issues',
  'issue',
  'wiki',
  'releases',
  'release',
  'actions',
  'settings',
  'compare',
  'raw',
  'archive',
  'security',
  'projects',
  'discussions',
  'pulse',
  'graphs',
  'network',
  'forks',
  'branches',
  'tags',
  'about',
  'packages',
  'pkgs',
  'runs',
  'deployments',
  'insights',
]);

/**
 * Host + repo path, lowercased, `.git` and GitHub/GitLab web suffixes stripped.
 * `git@github.com:Gwened/foo.git` and `https://github.com/Gwened/foo/blob/main/x.md`
 * both yield `github.com/gwened/foo`.
 */
export function remoteUrlToIdentity(url: string): string | undefined {
  const trimmed = url.trim();
  if (!trimmed || /^file:/i.test(trimmed)) return undefined;

  if (!trimmed.includes('://')) {
    const scp = /^[^/@]+@([^:]+):(.+)$/.exec(trimmed);
    if (!scp) return undefined;
    return identityFromHostAndPath(scp[1], scp[2]);
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'file:') return undefined;
    if (!['http:', 'https:', 'ssh:', 'git:'].includes(parsed.protocol)) return undefined;
    return identityFromHostAndPath(parsed.hostname, parsed.pathname);
  } catch {
    return undefined;
  }
}

function identityFromHostAndPath(host: string, rawPath: string): string | undefined {
  let hostname = host.trim().replace(/\.$/, '').toLowerCase();
  if (hostname.startsWith('www.')) hostname = hostname.slice(4);
  if (!hostname) return undefined;

  let p = rawPath.replace(/\\/g, '/');
  try {
    p = decodeURIComponent(p);
  } catch {
    // keep encoded path
  }
  p = p.replace(/^\/+/, '').replace(/\/+$/, '').replace(/\.git$/i, '');
  if (!p) return undefined;

  const gitlabWeb = p.indexOf('/-/');
  if (gitlabWeb !== -1) p = p.slice(0, gitlabWeb);

  const segs = p.split('/').filter((s) => s.length > 0);
  if (segs.some((s) => s === '.' || s === '..')) return undefined;
  if (hostname === 'github.com' && segs.length >= 3 && GITHUB_WEB_EXTRAS.has(segs[2].toLowerCase())) {
    p = `${segs[0]}/${segs[1]}`;
  } else {
    p = segs.join('/');
  }
  p = p.replace(/\.git$/i, '');
  if (!p) return undefined;
  return `${hostname}/${p.toLowerCase()}`;
}

export function parseGitRemoteUrls(configText: string): string[] {
  const urls: string[] = [];
  let inRemote = false;
  for (const line of configText.split(/\r?\n/)) {
    if (/^\s*\[/.test(line)) {
      inRemote = /^\s*\[remote\s+"[^"]+"\]/.test(line);
      continue;
    }
    if (!inRemote) continue;
    const m = /^\s*url\s*=\s*(.+)$/.exec(line);
    if (m) urls.push(m[1].trim());
  }
  return urls;
}

function gitConfigFiles(gitRoot: string): string[] {
  const git = path.join(gitRoot, '.git');
  let st: fs.Stats;
  try {
    st = fs.statSync(git);
  } catch {
    return [];
  }
  if (st.isDirectory()) return [path.join(git, 'config')];
  if (!st.isFile()) return [];
  let text: string;
  try {
    text = fs.readFileSync(git, 'utf8');
  } catch {
    return [];
  }
  const m = /^\s*gitdir:\s*(.+)\s*$/m.exec(text);
  if (!m) return [];
  const gitdir = path.resolve(gitRoot, m[1].trim());
  const files = [path.join(gitdir, 'config')];
  try {
    const common = fs.readFileSync(path.join(gitdir, 'commondir'), 'utf8').trim();
    files.push(path.join(gitdir, common, 'config'));
  } catch {
    // ordinary gitdir has no commondir
  }
  return files;
}

/** Remote URLs from this work tree's config. Unreadable config → no aliases. */
export function readRemoteUrls(gitRoot: string): string[] {
  const urls: string[] = [];
  for (const file of gitConfigFiles(gitRoot)) {
    try {
      urls.push(...parseGitRemoteUrls(fs.readFileSync(file, 'utf8')));
    } catch {
      // skip
    }
  }
  return urls;
}

export function namesForWorkTree(gitRoot: string, remoteUrls: readonly string[]): string[] {
  const names = [path.basename(gitRoot)];
  for (const url of remoteUrls) {
    const n = remoteUrlToName(url);
    if (n && !names.includes(n)) names.push(n);
    const id = remoteUrlToIdentity(url);
    if (id && !names.includes(id)) names.push(id);
  }
  return names;
}

export function annotateNames(tree: DiscoveredWorkTree, remoteUrls: readonly string[] = readRemoteUrls(tree.gitRoot)): NamedWorkTree {
  return { ...tree, names: namesForWorkTree(tree.gitRoot, remoteUrls) };
}

export function matchingWorkTrees(trees: readonly NamedWorkTree[], repo: string): NamedWorkTree[] {
  const identity = identityFromRepoParam(repo);
  if (identity) return trees.filter((t) => t.names.includes(identity));
  return trees.filter((t) => t.names.includes(repo));
}

export function confirmOpenMessage(candidate: RouteCandidate): string {
  if (candidate.workspaceFileName) {
    return `Open \`${candidate.gitRoot}\` (in ${candidate.workspaceFileName}) to view this diff?`;
  }
  return `Open \`${candidate.gitRoot}\` to view this diff?`;
}

export function candidatePickLabel(candidate: RouteCandidate): string {
  if (candidate.workspaceFileName) return `${candidate.gitRoot} (in ${candidate.workspaceFileName})`;
  return candidate.gitRoot;
}

export type FindOutcome =
  | { kind: 'none' }
  | { kind: 'one'; candidate: RouteCandidate }
  | { kind: 'many'; candidates: RouteCandidate[] };

export function findOutcome(candidates: readonly RouteCandidate[]): FindOutcome {
  if (candidates.length === 0) return { kind: 'none' };
  if (candidates.length === 1) return { kind: 'one', candidate: candidates[0] };
  return { kind: 'many', candidates: [...candidates] };
}

function samePath(a: string, b: string): boolean {
  return path.normalize(a) === path.normalize(b);
}

/** Same gitRoot+openUri once; if a git root is both a folder and in a workspace file, keep the workspace-file row. */
export function dedupeCandidates(candidates: readonly RouteCandidate[]): RouteCandidate[] {
  const exact: RouteCandidate[] = [];
  for (const c of candidates) {
    if (exact.some((e) => samePath(e.gitRoot, c.gitRoot) && samePath(e.openUri, c.openUri))) continue;
    exact.push(c);
  }
  const byRoot = new Map<string, RouteCandidate[]>();
  for (const c of exact) {
    const key = path.normalize(c.gitRoot);
    const list = byRoot.get(key) ?? [];
    list.push(c);
    byRoot.set(key, list);
  }
  const out: RouteCandidate[] = [];
  for (const group of byRoot.values()) {
    const fromWs = group.filter((c) => c.workspaceFileName);
    if (fromWs.length > 0) out.push(...fromWs);
    else out.push(...group);
  }
  return out;
}

export function workspaceFolderRoots(jsonText: string, workspaceFilePath: string): string[] {
  const data: unknown = JSON.parse(jsonText);
  if (!data || typeof data !== 'object' || !Array.isArray((data as { folders?: unknown }).folders)) {
    throw new Error('invalid workspace file');
  }
  const dir = path.dirname(workspaceFilePath);
  const roots: string[] = [];
  for (const folder of (data as { folders: unknown[] }).folders) {
    if (!folder || typeof folder !== 'object') continue;
    const p = (folder as { path?: unknown }).path;
    if (typeof p !== 'string' || p.length === 0) continue;
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(p) && !p.startsWith('file:')) continue;
    const resolved = p.startsWith('file:') ? fileUrlToPath(p) : path.resolve(dir, p);
    if (resolved) roots.push(resolved);
  }
  return roots;
}

function fileUrlToPath(url: string): string | undefined {
  try {
    const u = new URL(url);
    if (u.protocol !== 'file:') return undefined;
    let p = decodeURIComponent(u.pathname);
    if (/^\/[a-zA-Z]:/.test(p)) p = p.slice(1);
    return p;
  } catch {
    return undefined;
  }
}

function filePathFromUriLike(value: unknown): string | undefined {
  if (value == null) return undefined;
  if (typeof value === 'string') {
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value) && !value.startsWith('file:')) return undefined;
    if (value.startsWith('file:')) return fileUrlToPath(value);
    return value;
  }
  if (typeof value !== 'object') return undefined;
  const o = value as { scheme?: unknown; fsPath?: unknown; path?: unknown; external?: unknown };
  if (typeof o.fsPath === 'string') {
    if (o.scheme === undefined || o.scheme === 'file') return o.fsPath;
    return undefined;
  }
  if (o.scheme !== undefined && o.scheme !== 'file') return undefined;
  if (typeof o.path === 'string') return o.path;
  if (typeof o.external === 'string') return filePathFromUriLike(o.external);
  return undefined;
}

/** Folders and `.code-workspace` files from `_workbench.getRecentlyOpened`. */
export function recentWorkspaceEntries(raw: unknown): RecentEntry[] {
  if (!raw || typeof raw !== 'object') return [];
  const workspaces = (raw as { workspaces?: unknown }).workspaces;
  if (!Array.isArray(workspaces)) return [];
  const out: RecentEntry[] = [];
  for (const item of workspaces) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as { folderUri?: unknown; workspace?: { configPath?: unknown } };
    const folder = filePathFromUriLike(rec.folderUri);
    if (folder) {
      out.push({ kind: 'folder', fsPath: folder });
      continue;
    }
    const config = filePathFromUriLike(rec.workspace?.configPath);
    if (config) out.push({ kind: 'workspaceFile', fsPath: config });
  }
  return out;
}

export function candidatesForRepo(
  trees: readonly NamedWorkTree[],
  repo: string,
  openUri: string,
  workspaceFileName?: string,
): RouteCandidate[] {
  return matchingWorkTrees(trees, repo).map((t) => ({
    gitRoot: t.gitRoot,
    openUri,
    workspaceFileName,
  }));
}

export function candidatesFromRecentEntries(
  entries: readonly RecentEntry[],
  repo: string,
  io: {
    discover: (folder: string) => DiscoveredWorkTree[];
    readText: (file: string) => string;
    remotes: (gitRoot: string) => string[];
  },
): RouteCandidate[] {
  const found: RouteCandidate[] = [];
  for (const entry of entries) {
    if (entry.kind === 'folder') {
      const named = io.discover(entry.fsPath).map((t) => annotateNames(t, io.remotes(t.gitRoot)));
      found.push(...candidatesForRepo(named, repo, entry.fsPath));
      continue;
    }
    let text: string;
    try {
      text = io.readText(entry.fsPath);
    } catch {
      continue;
    }
    let roots: string[];
    try {
      roots = workspaceFolderRoots(text, entry.fsPath);
    } catch {
      continue;
    }
    const wsName = path.basename(entry.fsPath);
    for (const root of roots) {
      const named = io.discover(root).map((t) => annotateNames(t, io.remotes(t.gitRoot)));
      found.push(...candidatesForRepo(named, repo, entry.fsPath, wsName));
    }
  }
  return dedupeCandidates(found);
}

export function defaultRecentIo(): {
  discover: (folder: string) => DiscoveredWorkTree[];
  readText: (file: string) => string;
  remotes: (gitRoot: string) => string[];
} {
  return {
    discover: discoverWorkTrees,
    readText: (file) => fs.readFileSync(file, 'utf8'),
    remotes: readRemoteUrls,
  };
}
