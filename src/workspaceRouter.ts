/**
 * [v1.4] U8 follow-up: active-window advice is in the modal; Recents / extra
 * folders are read only after Find in Recent… or Open folder… (spec §6.5).
 */
import * as path from 'path';
import * as vscode from 'vscode';
import { messages } from './errors';
import {
  CANCEL,
  FIND_IN_RECENT,
  OPEN,
  OPEN_FOLDER,
  PENDING_KEY,
  annotateNames,
  candidatePickLabel,
  candidatesFromRecentEntries,
  confirmOpenMessage,
  defaultRecentIo,
  discoverWorkTrees,
  discoverWindowWorkTrees,
  findOutcome,
  handleU8Action,
  matchingWorkTrees,
  parsePending,
  recentWorkspaceEntries,
  type PendingLink,
  type RouteCandidate,
} from './workTrees';

export class WorkspaceRouter {
  constructor(
    private readonly state: vscode.Memento,
    private readonly log: vscode.LogOutputChannel,
  ) {}

  /** U8 in this window: modal, Recents only if they click Find. */
  async offer(linkUri: vscode.Uri, repo: string): Promise<void> {
    // Integration tests assert the U8 message; a modal would block the suite.
    if (process.env.CDL_FIXTURE) return;
    const choice = await vscode.window.showErrorMessage(
      messages.noFolder(repo),
      { modal: true },
      FIND_IN_RECENT,
      OPEN_FOLDER,
    );
    const follow = handleU8Action(choice);
    if (follow === 'find') await this.findInRecent(linkUri, repo);
    else if (follow === 'open-folder') await this.openFolderPicker(linkUri, repo);
  }

  /**
   * On activate: if a fresh pending URI matches a work tree here, clear it then handle.
   * On handle: clear a matching pending first so replay + `onUri` do not double-stash.
   */
  async consumePending(currentUri: vscode.Uri | undefined, handle: (uri: vscode.Uri) => Promise<unknown>): Promise<void> {
    const pending = parsePending(this.state.get(PENDING_KEY), Date.now());
    if (!pending) {
      if (this.state.get(PENDING_KEY) !== undefined) await this.state.update(PENDING_KEY, undefined);
      return;
    }
    if (!this.windowHasGitRoot(pending.folderUri)) return;
    await this.state.update(PENDING_KEY, undefined);
    if (currentUri && urisEqual(currentUri, pending.uri)) return;
    try {
      await handle(vscode.Uri.parse(pending.uri));
    } catch (error) {
      this.log.error('Pending deep-diff URI failed after openFolder', pending.uri, error);
    }
  }

  private windowHasGitRoot(gitRoot: string): boolean {
    const folders = fileWorkspaceFolderPaths();
    const trees = discoverWindowWorkTrees(folders);
    return trees.some((t) => pathsEqual(t.gitRoot, gitRoot));
  }

  private async findInRecent(linkUri: vscode.Uri, repo: string): Promise<void> {
    let raw: unknown;
    try {
      raw = await vscode.commands.executeCommand('_workbench.getRecentlyOpened');
    } catch (error) {
      this.log.error('Reading Recent workspaces failed; treating Recents as empty', error);
      raw = undefined;
    }
    const candidates = candidatesFromRecentEntries(recentWorkspaceEntries(raw), repo, defaultRecentIo());
    const outcome = findOutcome(candidates);
    if (outcome.kind === 'none') {
      const choice = await vscode.window.showErrorMessage(messages.noRepoInRecent(repo), OPEN_FOLDER, CANCEL);
      if (handleU8Action(choice) === 'open-folder') await this.openFolderPicker(linkUri, repo);
      return;
    }
    if (outcome.kind === 'one') {
      const choice = await vscode.window.showInformationMessage(
        confirmOpenMessage(outcome.candidate),
        OPEN,
        OPEN_FOLDER,
        CANCEL,
      );
      if (choice === OPEN) await this.routeTo(linkUri, repo, outcome.candidate);
      else if (choice === OPEN_FOLDER) await this.openFolderPicker(linkUri, repo);
      return;
    }
    const items = outcome.candidates.map((c) => ({ label: candidatePickLabel(c), candidate: c }));
    const picked = await vscode.window.showQuickPick(items, { placeHolder: `Git repositories matching ${repo}` });
    if (!picked) return;
    await this.routeTo(linkUri, repo, picked.candidate);
  }

  private async openFolderPicker(linkUri: vscode.Uri, repo: string): Promise<void> {
    const picked = await vscode.window.showOpenDialog({
      canSelectFiles: false,
      canSelectFolders: true,
      canSelectMany: false,
      openLabel: 'Open',
      title: `Folder containing ${repo}`,
    });
    if (!picked || picked.length === 0) return;
    const folder = picked[0];
    if (folder.scheme !== 'file') {
      void vscode.window.showErrorMessage(messages.noRepoInFolder(repo));
      return;
    }
    const named = discoverWorkTrees(folder.fsPath).map((t) => annotateNames(t));
    const matches = matchingWorkTrees(named, repo);
    if (matches.length === 0) {
      void vscode.window.showErrorMessage(messages.noRepoInFolder(repo));
      this.log.error(`[U8] ${messages.noRepoInFolder(repo)}`, folder.fsPath);
      return;
    }
    if (matches.length === 1) {
      await this.routeTo(linkUri, repo, { gitRoot: matches[0].gitRoot, openUri: matches[0].container });
      return;
    }
    const items = matches.map((t) => ({
      label: t.gitRoot,
      candidate: { gitRoot: t.gitRoot, openUri: t.container } satisfies RouteCandidate,
    }));
    const choice = await vscode.window.showQuickPick(items, { placeHolder: `Git repositories matching ${repo}` });
    if (!choice) return;
    await this.routeTo(linkUri, repo, choice.candidate);
  }

  private async routeTo(linkUri: vscode.Uri, repo: string, candidate: RouteCandidate): Promise<void> {
    const pending: PendingLink = {
      uri: linkUri.toString(),
      folderUri: candidate.gitRoot,
      repo,
      createdAt: Date.now(),
    };
    await this.state.update(PENDING_KEY, pending);
    const forceNewWindow = (vscode.workspace.workspaceFolders?.length ?? 0) > 0;
    const openUri = vscode.Uri.file(candidate.openUri);
    try {
      await vscode.commands.executeCommand('vscode.openFolder', openUri, forceNewWindow);
    } catch (error) {
      this.log.error('vscode.openFolder failed', candidate.openUri, error);
      return;
    }
    try {
      await vscode.env.openExternal(linkUri);
    } catch (error) {
      this.log.error('openExternal failed after openFolder', linkUri.toString(), error);
    }
  }
}

function fileWorkspaceFolderPaths(): string[] {
  return (vscode.workspace.workspaceFolders ?? []).filter((f) => f.uri.scheme === 'file').map((f) => f.uri.fsPath);
}

function pathsEqual(a: string, b: string): boolean {
  return path.normalize(a) === path.normalize(b);
}

function urisEqual(uri: vscode.Uri, pending: string): boolean {
  try {
    return uri.toString() === vscode.Uri.parse(pending).toString();
  } catch {
    return uri.toString() === pending;
  }
}
