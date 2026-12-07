# Spec: Deep Diff Links (VS Code extension)

Written for: the engineer who will build this extension, and the reviewer who will use it to read diffs from markdown reviews.

**Status:** v1, v1.1 (partial diffs and automatic editor scheme), **[v1.2]** live sides (`HEAD`, `worktree`, `staged`, `stash`), **[v1.3]** multi-file diffs (omit `path`), **[v1.4]** workspace routing (U8 modal; Find in Recent / Open folder after consent) implemented.
**Spec vs app version:** `v1` / `v1.1` / `v1.2` / `v1.3` / `v1.4` are feature slices in this document, not the extension semver (`package.json`).
**Name:** Deep Diff Links, extension id `netismic.difflinks` (see decisions 13, 14, 27, and 28–36).

---

## 1. Problem

Review documents (like `review-fcaac3532..f756bcd28.md`) point at code changes between two commits. Today the links either open a patch file, which is hard to read, or open the working-tree file, which shows the current state and no change. Reviewers want to click a link and see the **native VS Code diff editor** (red/green highlighting, side-by-side, inline toggle) comparing two versions of one file, **[v1.3]** or the built-in multi-file diff of every path that differs between two sides.

Those versions are often two commits the reviewer does not have checked out. They are also, **[v1.2]**, the checked-out commit (`HEAD`), the index (`staged`), the file on disk (`worktree`), or a stash. The extension must render the diff without checking anything out.

## 2. Goals

- G1. A markdown link opens the native VS Code diff editor for one file between two sides (two commits in v1; **[v1.2]** also `HEAD`, `worktree`, `staged`, and `stash`). **[v1.3]** Omitting `path` opens the built-in multi-file diff of every path that differs.
- G2. Works when the reviewer is on any branch, with a dirty working tree, and without checking out either commit.
- G3. Works when the commits exist in the local clone. If they don't, fail with an actionable message (not a stack trace).
- G4. Uses only the built-in diff UI (`vscode.diff`, **[v1.3]** `_workbench.openMultiDiffEditor`). No custom webview, no custom highlighting.
- G5. Safe to click: a link cannot run arbitrary commands or read files outside the repository.
- G6. **[v1.1]** A link can name line ranges, such as `hooks.ts:25-30,120-160`. The diff then shows only the changes that touch those ranges, and every other change in the file looks unchanged. A link with no ranges shows the full diff, as in v1.
- G7. **[v1.2]** A live side (`HEAD`, `worktree`, `staged`, `stash`) tracks the repository as it is now. An open diff updates when that side changes. There is no snapshot mode and no way to pin live content in the URL.
- G8. **[v1.3]** A link without `path` is the whole change between those two sides, not a summary patch or a custom tree view.
- G9. **[v1.4]** A click handled in a window that already has the git work tree opens the diff (including from the OS / browser, if that window is focused). If this window does not have it, show a **modal**: the active window must match the link, with **Find in Recent…** / **Open folder…**. Recents and other folders are not read until they pick Find or Open. The link grammar does not change.
- G10. **[v1.4]** `repo` identifies a **git work tree**, not the VS Code folder title. It matches the directory basename, a Git remote name (last path segment, `.git` stripped), or a **remote identity** (clone URL, GitHub/GitLab page URL, or `host/owner/repo`). A clone in `AnyDiff` whose origin is `deep-diff-links` matches `repo=deep-diff-links` and `repo=github.com/Gwened/deep-diff-links`. A git root that is a **direct child** of a workspace folder is included (hand-made equivalent of multi-root).

## 3. Non-goals

- Fetching missing commits from the network automatically (the user runs `git fetch`; see §9).
- A custom commit-range summary (patch list, stats). **[v1.3]** The built-in multi-file diff is the summary.
- **[v1.3]** Refreshing the *list* of files in an open multi-file diff when new paths appear or disappear. Content of files already in that list still follows G7.
- **[v1.3]** Rename detection (`git diff -M`). A rename is two paths (deleted old name, added new name).
- Rendering diffs for submodules or binary files beyond "binary, cannot display".
- Editing either side of the diff. The worktree side is **not** a `file://` URI.
- Supporting remote-only repositories (no clone = no feature).
- **[v1.1]** Splitting a change block. A block that overlaps a range is shown whole, even where it extends past the range.
- **[v1.1]** Ranges on the left (old) side, except for a deleted file (§5.2).
- **[v1.1]** Changing the user's settings. Folding of unchanged regions follows the user's `diffEditor.hideUnchangedRegions.enabled` setting.
- **[v1.2]** Snapshot links, blob oids in the URL, or freezing a live side at click time.
- **[v1.2]** Branch names, tags, remotes, `HEAD~1`, `stash@{<date>}`, or the stash index tree (`^2`).
- **[v1.2]** Writing objects into the user's object database (`git hash-object -w`).
- **[v1.4]** Putting `windowId`, an absolute filesystem path, or a machine-specific token in the review URL. `repo` is a work-tree basename, a remote name, or a remote identity (clone / GitHub URL or `host/owner/repo`), never a disk path.
- **[v1.4]** Git work trees nested more than one directory below a workspace folder. Matching VS Code `folders[].name` display labels. Scanning `node_modules` or dot-directories.
- **[v1.4]** Listing or inspecting other editor windows (no public API; no presence files; no `onStartupFinished` inventory). Spawning the `code` / `cursor` CLI. Reading Recents, `.code-workspace` files, or sibling `.git` dirs until the user clicks **Find in Recent…** or **Open folder…**. Opening a closed folder with no confirmation.
- **[v1.4]** Remote (`vscode-remote`) folders. Recents and `vscode.openFolder` apply to `file` URIs only.

## 4. Users and scenarios

| # | Scenario | Expected |
|---|---|---|
| U1 | Reviewer clicks a link in a markdown preview | Diff editor opens, titled `<path> (<old7> ↔ <new7>)` |
| U2 | Reviewer is on `develop`, both commits are in the clone | Diff opens; checkout unchanged; working tree untouched |
| U3 | A commit is missing from the clone | Notification: "Commit `f756bcd28` not found. Run `git fetch` and try again." Nothing else happens |
| U35 | `left` is Git's empty tree (`4b825dc` or the full SHA-1 `4b825dc642cb6eb9a060e54bf8d69288fbee4904`); `right` is a commit | The empty tree is a valid SHA side: that side has no files (U4/U5 for a named `path`). `path` and `lines` apply as usual — one file, and only the selected hunks when `lines` is set. Omitting `path` is U24: every path present on `right`. A SHA that names a stored tree (not only the empty tree) is also a valid side. |
| U4 | File was added in the new commit | Left side is empty; diff shows all lines added |
| U5 | File was deleted in the new commit | Right side is empty; diff shows all lines removed |
| U6 | Path does not exist on either side | Notification: "`<path>` is not present on either side." |
| U7 | Link carries a line number | Diff opens and the right side scrolls to that line |
| U10 | **[v1.1]** Link carries `lines=25-30,120-160` | Diff opens showing only the change blocks that touch right-side lines 25–30 or 120–160. Other changes are not highlighted. Title ends with `· lines 25-30, 120-160`. Right side scrolls to the first selected block |
| U11 | **[v1.1]** No change touches the given ranges | Diff opens with no highlighted changes, scrolled to the first range. Notification (info): "No changes in lines `25-30, 120-160` of `<path>`." |
| U12 | **[v1.1]** Ranges on a deleted file | Ranges apply to the left side. Only the selected lines show as removed |
| U13 | **[v1.1]** A range runs past the end of the file | Range is clipped to the file length. A range starting past the end selects nothing (see U11) |
| U14 | **[v1.2]** `left=HEAD&right=worktree` | Diff is uncommitted work (staged and unstaged) vs the checked-out commit. Title: `<path> (HEAD ↔ worktree)` |
| U15 | **[v1.2]** `left=staged&right=worktree` | Diff is unstaged edits only. Title: `<path> (staged ↔ worktree)` |
| U16 | **[v1.2]** `left=<sha>&right=staged` | Diff is the index vs that commit. Title: `<path> (<sha7> ↔ staged)` |
| U17 | **[v1.2]** `left=stash&right=worktree` | Diff is `stash@{0}`'s WIP tree vs the file on disk. Title: `<path> (stash@{0} ↔ worktree)` |
| U18 | **[v1.2]** `stash@{n}` does not exist | Notification: "Stash `stash@{n}` not found in `<repo>`." Nothing else happens |
| U19 | **[v1.2]** `HEAD` cannot be resolved (unborn branch) | Notification: "`HEAD` not found in `<repo>`." Nothing else happens |
| U20 | **[v1.2]** Open `worktree` diff; user saves the file | The open diff updates to the new disk content. No second click |
| U21 | **[v1.2]** Path is untracked, not staged, and missing from the other side | U6 (absent on both sides), unless the other side is `worktree` and the file exists on disk |
| U22 | **[v1.2]** Path is missing from the stash WIP tree but present in the untracked commit (`git stash -u`) | The stash side shows the untracked tree (`stash@{n}^3`) |
| U23 | **[v1.3]** No `path`, and no file differs between the sides | Notification: "No files differ between `<left>` and `<right>`." Nothing else happens |
| U24 | **[v1.3]** No `path`, files differ | Built-in multi-file diff opens, titled `<leftLabel> ↔ <rightLabel>`, one entry per differing path. A `worktree` side includes untracked files. A `stash` side includes `stash@{n}^3` (U22) |
| U25 | **[v1.3]** No `path`, but `line` or `lines` is set | E1 on that parameter: "cannot be used without path." |
| U26 | **[v1.4]** This window has no git work tree matching `repo` (the host delivered the URI here; another window may have the clone) | U8. Modal: active-window sentence. Actions: **Find in Recent…**, **Open folder…** (host **Cancel**). Recents are not read yet. Cancel → stop. Switch-and-retry → that other window handles the click as U1. |
| U27 | **[v1.4]** User chose **Find in Recent…**; exactly one candidate matches (folder Recent, 1-level git child, or a root in a Recent `.code-workspace`, including remote-name aliases) | "Open `<path>` to view this diff?" Workspace-file candidates also name the `.code-workspace`. 1-level child: `<path>` is the **git root**; **Open** uses the parent (or workspace file) as `openUri`. **Open**, **Open folder…**, **Cancel**. **Open** → pending + `openFolder` (if that folder is already open in another window, the host focuses it) → U30. |
| U28 | **[v1.4]** User chose **Find in Recent…**; two or more candidates match | Quick Pick of git-root `fsPath` (workspace-file candidates append ` (in <workspace-file-name>)`). Pick → pending + `openFolder(openUri)`. Dismiss → stop, no extra error toast. |
| U29 | **[v1.4]** User chose **Find** and Recents has no match, or they chose **Open folder…** | Find with no hits: "No git repository matching `<repo>` in Recent." plus **Open folder…** / **Cancel**. **Open folder…:** picker, then §6.6 on the chosen folder. Unique match → pending + `openFolder` → U30. None → U8 "No git repository matching `<repo>` in that folder." Several → Quick Pick among those trees. |
| U30 | **[v1.4]** After **Open** / picker / `openFolder` | Destination window handles the original URI (pending replay and/or re-delivered `onUri`). If the destination was already open, it also replays pending when it **gains focus**. The window that clicked Find must not U8 again for that URI while pending targets another git root. Pending is cleared even if that handle fails. |
| U31 | **[v1.4]** Workspace folder `AnyDiff` is the clone; origin URL ends with `deep-diff-links.git`; link has `repo=deep-diff-links` | That folder is the git root. Diff opens. `repo=AnyDiff` also matches (directory basename). |
| U32 | **[v1.4]** Workspace folder is a parent; the clone is a **direct child** (e.g. `…/AnyDiff/deep-diff-links`); link has `repo=deep-diff-links` | Child is the git root. Diff reads that work tree. Window stays the parent. Two-level `…/AnyDiff/src/deep-diff-links` does not match (U8 / §6.5). |
| U33 | **[v1.4]** Link `repo` is a clone URL, a GitHub/GitLab page URL, or `github.com/Gwened/deep-diff-links` | Matches the work tree whose remotes share that identity. Does not match another clone whose last path segment is also `deep-diff-links`. `Gwened/deep-diff-links` (no host) and filesystem paths are E1. |
| U34 | **[v1.4]** U8 in window A; Find→Open of a folder already open in window B | Host focuses B. A does not show U8 again. B opens the diff (onUri and/or pending replay on focus). |

A SHA–SHA link with `path` behaves exactly as in v1 / v1.1 (U1–U13). **[v1.4]** U1 still applies when this window already uniquely matches `repo` (including U31–U33). U26 is the miss in this window (advice + Find/Open). U27–U30 and U34 run only after Find or Open.

## 5. Link format

A link is a `vscode://` URI, which VS Code routes to the extension's URI handler. This works in the markdown preview without enabling command trust.

**[v1.4] Host routing.** `window.registerUriHandler` delivers the URI to the **topmost** window, not the window whose workspace matches `repo`. In-editor Markdown clicks stay in that window. Clicks from the OS, a browser, or another app always hit whichever instance last had focus. There is no public API to list other windows or their folders. §6.5 shows a modal (“Make sure the active window matches your links”) and offers Find/Open with consent. Review URLs must not carry `windowId` or an absolute path (`asExternalUri` is for OAuth-style callbacks, not shareable links).

```
vscode://netismic.difflinks/diff?repo=<repo-name>&left=<side>&right=<side>[&path=<repo-relative-path>][&line=<n>][&lines=<ranges>]
```

`<side>` is a commit or tree SHA or a **[v1.2]** live token (§5.1). With `path`, `left` / `right` choose which copy of that file to show. **[v1.3]** Without `path`, the link is every file that differs between those sides. Git's empty tree is a SHA side (U35); it does not change `path` / `lines`.

Examples (as they would appear in the review):

```markdown
[hooks.ts:80](vscode://netismic.difflinks/diff?repo=my-app&left=fcaac3532&right=f756bcd28&path=app/web/utils/hooks.ts&line=80)
[hooks.ts:25-30,120-160](vscode://netismic.difflinks/diff?repo=my-app&left=fcaac3532&right=f756bcd28&path=app/web/utils/hooks.ts&lines=25-30,120-160)
[uncommitted](vscode://netismic.difflinks/diff?repo=my-app&left=HEAD&right=worktree&path=app/web/utils/hooks.ts)
[unstaged](vscode://netismic.difflinks/diff?repo=my-app&left=staged&right=worktree&path=app/web/utils/hooks.ts)
[index vs commit](vscode://netismic.difflinks/diff?repo=my-app&left=fcaac3532&right=staged&path=app/web/utils/hooks.ts)
[stash vs local](vscode://netismic.difflinks/diff?repo=my-app&left=stash&right=worktree&path=app/web/utils/hooks.ts)
[all files](vscode://netismic.difflinks/diff?repo=my-app&left=fcaac3532&right=f756bcd28)
[uncommitted, all files](vscode://netismic.difflinks/diff?repo=my-app&left=HEAD&right=worktree)
```

In a markdown URL, `{` and `}` in `stash@{n}` must be percent-encoded (`stash%40%7B1%7D` for `stash@{1}`). The URI handler receives the decoded token.

**[v1.1] Editor scheme is automatic.** Each editor routes only links with its own scheme (`vscode://` in VS Code, `cursor://` in Cursor). Review files can use either scheme, and links work in both editors in both places a reviewer clicks:
- **Markdown preview.** The built-in markdown extension already rewrites `vscode://` and `vscode-insiders://` links to `vscode.env.uriScheme` (`_addLinkNormalizer`). The extension also contributes a markdown-it plugin (`markdown.markdownItPlugins`) that does the same for any scheme, so `cursor://` links work in VS Code too. VS Code's preview percent-encodes the query of its own-scheme links (`repo%3D…%26left%3D…`). This is harmless, because the URI handler receives the query decoded.
- **Markdown source editor** (Cmd/Ctrl-click). The markdown language server's link keeps the written scheme. A foreign scheme is then opened as a file and fails: `Unable to read file … (EntryNotFound)` in Cursor, `Unable to resolve resource` in VS Code. The extension registers a `DocumentLinkProvider` for markdown that returns a link over the same range with this editor's scheme. Tests in VS Code 1.147 and Cursor (VS Code 1.128 base) show the editor follows this link.
- Only links whose authority is this extension's id are touched. `http(s)`, `file` and other extensions' links are left alone. Own-scheme links get no extra link.

### 5.1 Parameters

| Name | Required | Rules |
|---|---|---|
| `repo` | yes | **[v1.4]** Must match exactly one **git work tree** in the handling window (§6.6): the work-tree directory basename, a Git remote name (last path segment, `.git` stripped), or a **remote identity**. Identity forms: clone URL (`git@host:org/name.git`, `https://host/org/name.git`), GitHub/GitLab page URL, or `host/owner/repo` (`github.com/Gwened/deep-diff-links`). Filesystem paths and `owner/repo` without a host are E1. Two or more: U9. Zero: §6.5 (U26–U30). Writers should prefer the origin remote name so clones in differently named folders still match. Use an identity form when two clones share that name. |
| `left` | yes | A **side** (§5.1.1). |
| `right` | yes | Same rules as `left`. |
| `path` | no **[v1.3]** (yes in v1–v1.2) | When present: repo-relative, forward slashes, no `..` segments, no leading `/`, no backslashes, no NUL. Same path for every kind of side. The name must be the name **in that side's tree** (after `git mv a.ts b.ts` that is staged but not committed, `staged` uses `b.ts` and `HEAD` still uses `a.ts`; a stash keeps the names from stash time). **[v1.3]** When absent: multi-file diff (§6.4). Empty `path=` is still E1 (`path` is empty), not a multi-file link. |
| `line` | no | Positive integer. Applies to the right side. Requires `path` (U25). |
| `lines` | no | **[v1.1]** Comma-separated ranges, each `<n>` or `<start>-<end>`, with positive integers and `start ≤ end`. Regex per range: `^[1-9][0-9]{0,8}(-[1-9][0-9]{0,8})?$`. At most 50 ranges. No spaces. Ranges may be in any order and may overlap; they are sorted and merged before use. Requires `path` (U25). |

`line` and `lines` may be combined. `line` sets the scroll position, and when it is absent, `lines` scrolls to the first selected block. They cannot appear on a multi-file link.

Error U8 (this window has no matching work tree): "No git repository matching `<repo>` in this window. Make sure the active window matches your links." Actions: **Find in Recent…**, **Open folder…**. Modal dialog, not a toast (`modal: true`). Do not pass **Cancel** as an item — the host already draws one. Do not mention VS Code or Cursor by name.

#### 5.1.1 [v1.2] Sides (`left` / `right`)

A side is exactly one of the following. Anything else is E1, including branch names, tags, `head`, `HEAD~1`, and `stash@{1.hour.ago}`.

| Token | Live? | Copy of `path` | Git source |
|---|---|---|---|
| `^[0-9a-f]{7,40}$` | no | File in that commit **or tree** | `<sha>:<path>` after resolving to a commit (preferred) or a tree. Git's empty tree (`4b825dc642cb6eb9a060e54bf8d69288fbee4904`, also the short prefix `4b825dc`) is a valid tree even when the clone does not store that object (U35). A blob SHA is U3. |
| `HEAD` | yes | File in the checked-out commit | `HEAD:<path>` after `HEAD^{commit}` |
| `worktree` | yes | File on disk, dirty or clean | Working tree (git's view of the file, §6.2) |
| `staged` | yes | File in the index | `:0:<path>` |
| `stash` | yes | File in the latest stash WIP tree | Same as `stash@{0}` |
| `stash@{n}` | yes | File in that stash's WIP tree | `stash@{n}:<path>`, then `stash@{n}^3:<path>` if missing (U22) |

`n` is an integer from 0 to 99 inclusive. No leading zeros except `stash@{0}`. Regex: `^stash(@\{([0-9]|[1-9][0-9])\})?$`.

`HEAD` is not the local file. The three git copies of one path are: the last commit (`HEAD` or a SHA), the index (`staged`), and the disk (`worktree`). Typical pairs:

- `HEAD` ↔ `worktree` — everything not committed (U14)
- `HEAD` ↔ `staged` — only what is staged
- `staged` ↔ `worktree` — only unstaged edits (U15)

A SHA on a commit side stays frozen after later commits. `HEAD` always means the current branch tip (or detached commit).

Keywords cannot collide with SHAs (`HEAD`, `worktree`, `staged`, `stash` are not lowercase hex).

### 5.2 [v1.1] Which side `lines` refers to

- Line numbers refer to the **right (new) side**, which is what a reviewer reads in "this behaviour has been modified: hooks.ts:25-30".
- If the file is absent on the right (deleted file, U5), the numbers refer to the left side.
- A change block is **selected** when it overlaps a range:
  - A block that adds or modifies lines is selected if its right-side lines intersect a range.
  - A pure deletion has no right-side lines. It is selected if its anchor (the right-side line just after the removed lines) is inside a range, or is one past the end of a range. So a deletion at the edge of a range is included.

### 5.3 Why `vscode://` and not `command:`

- `command:` links in markdown are disabled by default and need `isTrusted`. Review files are often opened from repos the user did not write.
- A URI handler is a single, validated entry point that we control.

## 6. Behavior

1. The URI handler parses and validates parameters (§5.1). On failure: show error, stop.
2. Resolve the repository: unique git work tree matching `repo` in **this** window (§6.6, this window's folders only). **[v1.4]** If none, U8 / §6.5 (do not read Recents yet). If two or more, U9, stop. Git operations use that work tree's root (the child directory when the match is 1-level nested), not the parent workspace folder.
3. Resolve each side (§6.2). On failure: the matching U-error, stop.
4. **[v1.3]** If `path` is absent: list differing paths (§6.4), then open the built-in multi-file diff. Stop here.
5. Build two URIs with a custom scheme, `deep-diff://` (§7.2). Each side is served by a `TextDocumentContentProvider`.
6. Call `vscode.commands.executeCommand('vscode.diff', leftUri, rightUri, title, { preview: true, selection })`.
7. If `line` is set, scroll the right side to that line (use `selection` in the options, or reveal after the editor opens).

Titles with `path`: `<path> (<leftLabel> ↔ <rightLabel>)`. A commit SHA is shown as 7 hex characters. Live tokens use `HEAD`, `worktree`, `staged`, and `stash@{n}` (`stash` displays as `stash@{0}`). **[v1.1]** With `lines`: append ` · lines 25-30, 120-160`, showing the ranges after merging. **[v1.3]** Without `path`: `<leftLabel> ↔ <rightLabel>`.

### 6.1 [v1.1] Partial diff

The diff editor stays the built-in one (G4). The extension changes the **left document**, not the editor:

1. Read both sides as in §6.2.
2. Get the change blocks with `git diff --no-color --no-ext-diff --no-textconv -U0`. When both sides have a blob oid already in the object database, pass those oids. **[v1.2]** Otherwise write two temp files **outside** the repository and run `git diff --no-index -U0 -- <tmp-left> <tmp-right>`, then delete the temps. Never `git hash-object -w`. Each `@@ -a,b +c,d @@` header is one block.
3. Mark the blocks selected by the ranges (§5.2).
4. Build a **synthetic left document**: start from the left file and apply every block that is *not* selected, so that region already matches the right side. Selected blocks keep their old content.
5. Open `vscode.diff(syntheticLeft, right, …)`. VS Code then highlights only the selected blocks. If the user has `diffEditor.hideUnchangedRegions.enabled` turned on, everything else folds away.
6. If no block is selected, open the diff anyway (the two sides are now identical), scroll to the first range, and show U11.

For an added or deleted file, the whole file is a single block, so whole-block selection would ignore the ranges. Ranges select individual lines instead:
- **Deleted file** (ranges refer to the left side): the right document is synthetic. It is the left file without the selected lines, so only those show as removed.
- **Added file**: the left document is synthetic. It is the right file without the selected lines, so only those show as added.

The synthetic side is a view, not a commit. Its tab label must say so (§7.2), so nobody mistakes it for the file at `<leftLabel>`.

### 6.2 [v1.2] Resolving a side

**Commit or tree SHA.** Verify it exists: `git cat-file --batch-check` on `<sha>^{commit}`; if that is not a commit, on `<sha>^{tree}`. Expand to 40 hex characters. A blob is U3. If both peels are missing and `sha` is a prefix of Git's SHA-1 empty tree `4b825dc642cb6eb9a060e54bf8d69288fbee4904` (at least 7 hex characters), use that full oid — git does not abbreviate the empty tree, and the extension must not `hash-object -w` to insert it (decision 20). Other missing SHAs → U3. Then read `<sha>:<path>` as in v1 (absent on the empty tree). Immutable; cache as today.

**`HEAD`.** `git rev-parse --verify --end-of-options HEAD^{commit}`. Failure → U19. Then read like a commit, but the virtual URI keeps the identity `HEAD` (not the resolved SHA), so a later commit can refresh the open diff.

**`staged`.** `git cat-file --batch-check` on `:0:<path>` with the already-validated path. Missing (untracked, or never added) → empty side. Staged deletion → empty side. Staged add → that blob. Classify blob / tree / commit (submodule) as in v1.

**`worktree`.** Resolve `path` under the repo root, then `realpath`. If the result is not inside the realpath of the repo root, E1 (symlink escape). If the path is absent on disk → empty side. If it is a directory, submodule, binary, or over `maxFileBytes`, same placeholders as v1. Read the file **the way git does for `git diff`** (clean filters / CRLF), not as a raw `file://` buffer, so the diff matches `git diff`. Do not open `file://` (editing is a non-goal).

**`stash` / `stash@{n}`.** `git rev-parse --verify --end-of-options stash@{n}^{commit}`. Failure → U18. Read `stash@{n}:<path>` (WIP tree, including staged-at-stash-time content that git records there). If that path is missing, and `stash@{n}^3` exists, read `stash@{n}^3:<path>` (untracked files from `git stash -u`) (U22). Still missing → empty side. The virtual URI keeps `stash@{n}`, not the resolved SHA.

A missing path on one side is an empty document (U4 / U5). Missing on both is U6. No `git checkout`, `git stash` application, or write inside the clone.

### 6.3 [v1.2] Live updates

VS Code caches a `TextDocumentContentProvider` document until `onDidChange` fires. Commit-SHA sides stay cached for the window (immutable). Live sides are **not** cached as immutable content.

While a live URI is open:

- `worktree`: a file watcher on that path fires `onDidChange` on save, create, or delete.
- `HEAD`, `staged`, `stash`: the Git extension's repository state change fires `onDidChange`.

Do not poll, and do not run git on a timer. If no live URI is open, do not watch. Re-resolve the live token on each `provideTextDocumentContent`; do not reuse a SHA captured at click time.

### 6.4 [v1.3] Multi-file diff (no `path`)

1. If `left` and `right` name the same side (same SHA after resolve, both `HEAD`, both `worktree`, both `staged`, or the same `stash@{n}`), the list is empty → U23.
2. List paths with `git diff --name-only -z` (argument arrays only; `--end-of-options` before any token). Map the pair to git's forms:
   - Two tree-ish sides (SHA, `HEAD`, `stash@{n}`): `git diff --name-only -z --end-of-options <left> <right>`.
   - Tree-ish vs `staged`: `git diff --name-only -z --cached --end-of-options <tree>`.
   - `staged` vs `worktree`: `git diff --name-only -z`.
   - Tree-ish vs `worktree`: `git diff --name-only -z --end-of-options <tree>`.
3. If either side is `worktree`, union `git ls-files -z --others --exclude-standard` (untracked, not ignored).
4. If a side is `stash` / `stash@{n}` and `stash@{n}^3` exists, also diff that untracked tree against the other side (U22).
5. Drop any path that fails §5.1 `path` validation. Sort the rest. Empty list → U23. Git failure → E2 ("Git failed listing files between `<left>` and `<right>`…").
6. For each remaining path, build the same `deep-diff://` URIs as a single-file link and `watch` them. Call `_workbench.openMultiDiffEditor` with `{ title, resources: [{ originalUri, modifiedUri }, …] }`.
7. Do not pre-read every file for U6 or `maxFileBytes`. Absent sides are empty documents; oversize / binary / submodule sides use the usual placeholders when a tab is opened.

The path list is taken at click time. Live sides still refresh **content** of those URIs (G7). Paths that appear or disappear later are not added or removed until the link is clicked again.

### 6.5 [v1.4] Workspace routing

The host always delivers the URI to the focused window. The extension cannot list other windows or their folders (G5, G9). Link parameters are unchanged. Until the user clicks **Find in Recent…** or **Open folder…**, the only folders inspected are this window's workspace folders (§6.6).

**U8 (immediate).** If this window has no matching work tree, show:

> No git repository matching `<repo>` in this window. Make sure the active window matches your links.

Actions: **Find in Recent…**, **Open folder…**. The host draws **Cancel**; do not pass it as an item. Always include the “active window” sentence; we cannot know whether other windows exist. Log the miss. Do not read Recents yet. Use a **modal** (`modal: true`), not a toast.

**Find in Recent… (consent).** Only then call `_workbench.getRecentlyOpened` (no public equivalent; if it throws, treat Recents as empty and log). Build **candidates** `{ gitRoot, openUri }` (`file` only) that **match** `repo` the same way as §6.6 (basename, remote name, or remote identity):

- A Recent **folder**: discover work trees under it. Each match → `openUri = that folder` (the container, even if `gitRoot` is a child).
- A Recent **workspace file** (`.code-workspace`): read JSON; skip if missing, unreadable, or invalid. For each `folders[]` root (resolve `path` relative to the workspace file; skip non-`file`), discover work trees. Each match → `openUri = workspaceFileUri`. Ignore `folders[].name`.
- Ignore other Recent files.

Dedupe: same `gitRoot`+`openUri` once. If the same `gitRoot` appears as a bare folder and inside a workspace file, keep the workspace-file candidate.

Then: one candidate → U27 confirm **Open**. Several → U28 Quick Pick. None → U29 (Find miss) with **Open folder…**.

**Open folder…** `showOpenDialog` (`canSelectFolders: true`, one folder). Cancel → stop. Discover §6.6 **only in the chosen folder**. Unique match → confirm not needed (they picked it); pending + `openFolder`. None → U8 "No git repository matching `<repo>` in that folder." Several → Quick Pick, then pending + `openFolder` the container.

**Open vs reuse.** `vscode.openFolder(openUri, { forceNewWindow })`: `forceNewWindow` is `false` when this window has no workspace folders, otherwise `true`. If that folder or workspace is already open in another window, the host focuses it (this is how U26's "switch instance" works after Find, without listing windows).

**Pending replay.** `openFolder` restarts the destination extension host when that folder was not already open. Before it: write `{ uri, folderUri, repo, createdAt }` to `globalState` (`folderUri` = **git root**). After `openFolder`: wait briefly, then `vscode.env.openExternal` the original app-scheme URI so the now-focused window gets `onUri` (no `onStartupFinished`). If the destination was **already open**, the host focuses it and does not restart; `openExternal` may still hit the window that clicked Find. That window must **not** U8 again for the same URI while pending targets another git root. The destination replays pending on `onUri`, on `activate`, and when this window **gains focus** (`onDidChangeWindowState`). On `handle` / `activate` / focus, if pending matches a work tree in this window and is less than 60 seconds old, clear it **first**, then `handle(uri)` if this invocation is not already that URI (U30). Stale pending (>60s) is cleared. Do not spawn a CLI. Do not add query parameters to the review URL.

### 6.6 [v1.4] Git work trees (`repo` matching)

`repo` names a git work tree, not a VS Code window title. Multi-root folders and a **single extra directory** under a workspace folder are the same shape: each is a possible git root.

**Discover** work trees under a `file` workspace folder `F`:

1. If `F` itself is a git work tree (`.git` exists as a file or directory), add it with `container = F`.
2. For each **immediate** child directory of `F`: skip `.git`, `node_modules`, and names that start with `.`. If that child is a git work tree, add it with `container = F`.
3. Do not recurse. `F/a/b/.git` is out.

A workspace with several folders runs this for each folder. A `.code-workspace` Recent uses the same discovery on each resolved `folders[]` root.

**Names** of a work tree (any of these equals `repo`):

- Directory basename of the git root.
- For each `remote.<name>.url` in that repo's config: the last path segment, trailing `.git` removed, **and** a **remote identity** `host/owner/…path` (lowercased, `.git` stripped). GitHub web suffixes (`/blob/…`, `/tree/…`, `/pull/…`, …) and GitLab `/-/…` are stripped from the link's URL before comparing. `https://github.com/Gwened/deep-diff-links.git`, `git@github.com:Gwened/deep-diff-links.git`, `https://github.com/Gwened/deep-diff-links/blob/main/README.md`, and `github.com/Gwened/deep-diff-links` share identity `github.com/gwened/deep-diff-links`. Match every remote, not only `origin`. Unreadable config → no remote aliases (basename still applies).

**Match** in a window: if `repo` is a clone URL, GitHub/GitLab page URL, or `host/owner/repo` identity, work trees whose remotes share that identity; otherwise work trees whose names include `repo` (basename or last path segment). One → that git root. Several → U9. None → §6.5. An identity form does not fall back to the last segment, so two clones named `deep-diff-links` from different orgs stay distinct.

**Open URI** for routing: the **container** workspace folder, or the `.code-workspace` file when the candidate came from one. Never `openFolder` the nested child alone; that would split a parent workspace into a new window. Pending `folderUri` is still the **git root** so replay can pick the child after the parent is open.

## 7. Architecture

### 7.1 Components

| Component | Responsibility |
|---|---|
| `UriHandler` | Entry point for `vscode://…/diff`. Parses params, validates, calls the opener. URI path must be `/diff` (otherwise E1). **[v1.4]** On activate / handle / window focus, replays a pending URI (§6.5). Same URI while pending targets another git root: no U8. |
| `Validator` | Pure functions for §5.1 rules. No VS Code imports, unit-testable. |
| `RepoResolver` | Maps `repo` → a git work tree in **this** window (§6.6), then the Git extension `Repository` when it has opened that root. **[v1.4]** If none, `WorkspaceRouter` (§6.5). |
| `WorkspaceRouter` | **[v1.4]** U8 actions. Recents and extra `.git` reads only after **Find** / **Open folder…**. `openFolder`, pending URI, `openExternal`, skip bounced URI, replay on focus. |
| `GitReader` | Wraps git calls (`cat-file`, `rev-parse`, `show`). Uses `execFile` with argument arrays only. No shell. **[v1.2]** Also `rev-parse --verify --end-of-options` for `HEAD` and `stash@{n}`, index pathspecs, and `diff --no-index` for partial diffs that lack blob oids. **[v1.3]** `diff --name-only -z` and `ls-files -z --others --exclude-standard`. |
| `CommitContentProvider` | `TextDocumentContentProvider` for the `deep-diff://` scheme. Returns file content for a side, or empty string if the path is absent. **[v1.2]** Live sides re-read and emit `onDidChange`. |
| `DiffOpener` | Builds URIs, calls `vscode.diff`, handles the line reveal. **[v1.3]** Lists paths and calls `_workbench.openMultiDiffEditor`. |
| `ChangedFiles` | **[v1.3]** Pure mapping of a side pair to `git diff --name-only` args, plus listing (untracked, `stash@{n}^3`). No VS Code imports, unit-testable. |
| `LinkRewriter` | **[v1.1]** markdown-it plugin that rewrites this extension's link scheme to the running editor's (§5). Pure, unit-testable. |
| `HunkSelector` | **[v1.1]** Pure functions. Parses `-U0` diff output into blocks, merges ranges, selects blocks (§5.2) and builds the synthetic side (§6.1). No VS Code imports, unit-testable. |

### 7.2 Content provider

- Scheme: `deep-diff`.
- URI layout, commit side (unchanged): `deep-diff://<sha40>/<path>?repo=<repo-root-encoded>`. The `authority` is the SHA, `path` is the file path, and the repo root travels in the query so the provider knows which repository to read.
- **[v1.2]** Live side: `deep-diff://<token>/<path>?<json>`. `authority` is `HEAD`, `worktree`, `staged`, or `stash.N` (`N` is 0–99; `stash` → `stash.0`). Braces are not used in the authority. VS Code treats the authority like a hostname and may lowercase it (`HEAD` → `head`); the provider accepts both. The query JSON still carries `repo` and `git`, and for a synthetic side the two side identities plus `lines`. The URI path stays `/<path>` so language detection works.
- `provideTextDocumentContent(uri)`:
  - Resolves the side as in §6.2 and returns the text, or `""` if absent.
  - Commit SHA: caches by `(repo, sha, path)` for the lifetime of the window. Commits are immutable, so that cache needs no invalidation.
  - **[v1.2]** Live sides: do not use that immutable cache. Failed reads are still not cached.
- Binary detection: if the output contains a NUL byte in the first 8 KB, return the text `Binary file, cannot display.`
- **[v1.1]** Synthetic side: the URI query carries both sides and the merged ranges, for example `…?{"repo":…,"git":…,"partial":{"left":"<sha40>","right":"<sha40>","lines":"25-30,120-160"}}`. **[v1.2]** `left` / `right` in `partial` are side identities (sha40 or live token), not SHAs only. The cache key includes them for commit-only partials. Live partials recompute. The provider rebuilds the document from the query when a tab is restored. The partial label goes in the diff title: `hooks.ts (fcaac35 (partial) ↔ f756bcd) · lines 25-30`, or `(absent, partial)` for an added or deleted file, or `hooks.ts (HEAD (partial) ↔ worktree) · lines 25-30`.
- **[v1.1]** Ranges are ignored for binary files, submodules and directories. Those sides show their v1 placeholder text.

### 7.3 Git access

- Prefer the built-in Git extension API (`repo.show(ref, path)`, `repo.getCommit(ref)`) where it exists. Fall back to `execFile('git', args, { cwd })` only when the API lacks a method.
- Never build a command string. Always pass arrays. Argument values come from validated input only.
- **[v1.2]** `rev-parse` always includes `--verify --end-of-options`. The following argument is only a validated token (`HEAD^{commit}` or `stash@{n}^{commit}`).
- **[v1.3]** `diff --name-only` tokens are only resolved sides (sha40, `HEAD`, `stash@{n}`, `stash@{n}^3`). Never a user-supplied ref.
- Timeouts: 10 seconds per git call. Output cap: 10 MB per file.

## 8. Error handling

No error is silently swallowed. Every failure produces:
1. A user-visible notification or modal with a clear message and, where possible, the fix.
2. A log line in the extension's output channel with the full error and the link parameters.

| Code | Condition | Message |
|---|---|---|
| U3 | Commit not in clone | "Commit `<sha>` not found in `<repo>`. Run `git fetch` and try again." |
| U6 | Path absent from both sides | "`<path>` is not present on either side." |
| U23 | **[v1.3]** Multi-file link, nothing differs | "No files differ between `<left>` and `<right>`." |
| U8 | **[v1.4]** No git work tree matching `repo` in this window | Modal: "No git repository matching `<repo>` in this window. Make sure the active window matches your links." **Find in Recent…**, **Open folder…**. Host **Cancel** only (do not add a second Cancel). |
| U9 | More than one git work tree matches `repo` in this window | "More than one git repository matches `<repo>`. Rename or remove one, then try again." |
| E1 | Invalid parameter | "Invalid link: `<param>` …" (names the parameter, not the value) |
| E2 | git timeout or non-zero exit | "Git failed reading `<side>:<path>`. See the output channel." (`<side>` is the 7-character SHA or the live token) |
| E3 | Git extension not available | "The built-in Git extension is disabled. Enable it to use deep diff links." |
| U11 | **[v1.1]** No change touches the ranges (info, diff still opens) | "No changes in lines `<ranges>` of `<path>`." |
| U18 | **[v1.2]** Stash missing | "Stash `stash@{n}` not found in `<repo>`." |
| U19 | **[v1.2]** `HEAD` missing | "`HEAD` not found in `<repo>`." |

`lines` validation failures use E1, as in "Invalid link: `lines` …". Live-token validation failures use E1 on `left` or `right`. **[v1.3]** `line` or `lines` without `path` is E1 on that parameter (`cannot be used without path`). A URI whose path is not `/diff` is E1 (`the URI path must be /diff`). Listing failures use E2: "Git failed listing files between `<left>` and `<right>`. See the output channel."

U6's message changed in v1.2 (was "is not in either commit"). SHA–SHA links use the new wording.

**[v1.4]** U26–U34 are not extra error codes. U26 *is* U8 (advice + actions). U28's Quick Pick is the UI; cancelling it is not an extra error toast. A folder picker with no matching work tree is U8 with "No git repository matching `<repo>` in that folder." A Find with no Recents hits is U29, not a silent no-op. U34 is U30 when the destination was already open.

## 9. Security

- The extension runs only when a user clicks a link. It never runs on file open or on a schedule. **[v1.2]** File watchers and Git state listeners run only while a live diff URI is open. **[v1.4]** A miss inspects only this window's workspace folders. Recents, other `.code-workspace` files, and sibling `.git` dirs are read only after **Find in Recent…** or **Open folder…**. No presence files, no window inventory, no `onStartupFinished`. Opening a closed folder always requires that consent. Remote names come from local git config, never from the URL. Malformed workspace files and unreadable git configs are skipped.
- All parameters are validated before use (§5.1). Anything failing validation is rejected, not sanitized.
- Path traversal is blocked by the validator (no `..`, no absolute paths) and again in `GitReader` by requiring that git receives a relative `<path>`. **[v1.2]** Worktree reads `realpath` the file and require it to stay under the repo root.
- No network access. The extension does not fetch. Users run `git fetch` themselves.
- Sensitive content: the extension only shows content already in the local repository (commits, index, stash objects, or a file inside the repo). It does not write files into the clone or cache to disk outside VS Code's in-memory cache. **[v1.2]** Temp files for `git diff --no-index` live outside the repository and are deleted after the call.
- **[v1.2]** `rev-parse` is not a general ref resolver. Only `HEAD` and `stash@{0}`–`stash@{99}` are passed.

## 10. Packaging and configuration

- Language: TypeScript, bundled with `esbuild`.
- Distribution: internal `.vsix`, built with `vsce package` and shared within the team. No Marketplace publishing in v1.
- Activation: `onUri`. **[v1.1]** Also `onLanguage:markdown` (source-editor link provider), and when the markdown extension loads its preview plugin. Those activations only register providers and run no git commands. **[v1.4]** Do not add `onStartupFinished`. After `openFolder`, re-deliver the link with `openExternal` so the destination window activates on `onUri` and can replay pending. An already-open destination also replays pending when it gains focus.
- Extension dependencies: `vscode.git` (built-in). Declare it as an extension dependency so a missing dependency is reported at install time.
- Settings (v1, minimal):
  - `deepDiffLinks.maxFileBytes` (default `10485760`): above this size, show a notice instead of the diff.

## 11. Testing

Unit tests (no VS Code runtime):
- `Validator`: every rule in §5.1, including rejection of branch names, `..`, absolute paths, uppercase SHAs, 6-character SHAs, and 41-character SHAs.
- `GitReader`: argument arrays are built correctly; timeout and non-zero exit are mapped to E2.
- Binary detection.
- **[v1.1]** `Validator` for `lines`: single line, ranges, unordered and overlapping input, `0`, `5-3`, spaces, empty items (`1,,2`), trailing comma, 51 ranges.
- **[v1.1]** `HunkSelector`: parsing `-U0` headers, including `+c` with no count and `-a,0`/`+c,0`; overlap rules for modifications, additions, and pure deletions at a range edge; a block that straddles a range is kept whole; synthetic left equals right when nothing is selected and equals the real left when everything is selected; ranges clipped past end of file; deleted-file mirror (§6.1).
- **[v1.2]** `Validator` for sides: `HEAD`, `worktree`, `staged`, `stash`, `stash@{0}`, `stash@{99}` accepted; `head`, `HEAD~1`, `main`, `stash@{100}`, `stash@{01}`, `stash@{1.hour.ago}`, `stash^2` rejected. SHA rules unchanged.
- **[v1.3]** `Validator`: omitted `path` is accepted; `line`/`lines` without `path` rejected. `ChangedFiles`: two-commit list, `HEAD`↔`worktree` includes untracked, stash includes `^3`, identical sides list nothing. `git diff --name-only` argument arrays.
- **[v1.4]** `WorkspaceRouter` / §6.6: work-tree discovery (folder + 1-level children, skip dot dirs and `node_modules`); remote URL → name; flatten `.code-workspace` `folders[]` only after Find; alias match; nested git root with parent `openUri`; pending older than 60 seconds is dropped; unique Recent → confirm Open; several → Quick Pick; picker with no matching work tree. Recents helper is not called unless Find was clicked.

Integration tests (`@vscode/test-electron`), using a fixture repo with two known commits:
- Link opens a diff with the expected title and both sides' content (U1, U2).
- Commit missing → U3 notification, no editor opened (U3).
- Added file → empty left side (U4). Deleted file → empty right side (U5).
- Path absent from both → U6.
- Line parameter reveals the expected line (U7).
- Dirty working tree is unchanged after opening a diff.
- No git work tree matching `repo` in this window → U8 (modal: active-window sentence; Recents API not called). Two matching work trees in this window → U9.
- **[v1.4]** Multi-window focus and Find→`openFolder` focus are **manual**. Unit-test §6.6: origin alias (U31), 1-level child (U32), two-level ignored, remote URL parsing, unique/several Recents after Find, picker with no match, pending replay.
- **[v1.1]** Scheme: the preview renders foreign and own-scheme links with this editor's scheme. In the source editor, the link at the cursor targets this editor's scheme, and "Open Link" (`editor.action.openLink`, the click path) opens the diff. The click step runs under VS Code only, because Cursor's extension-test mode reloads the window when a `cursor://` link opens. Run the suite in Cursor with `CDL_EDITOR=/Applications/Cursor.app/Contents/MacOS/Cursor`.
- **[v1.1]** Fixture with at least three separate change blocks: `lines` covering one block opens a diff whose left document differs from the right only in that block (U10). Ranges with no changes produce U11 and identical sides. Deleted file with `lines` (U12). Range past end of file (U13). The title includes the merged ranges.
- **[v1.2]** Fixture with a dirty worktree, a staged change, and `stash@{0}`: U14–U17 open diffs with the expected titles and content. Missing stash → U18. SHA–SHA links still match v1 content and titles (7-character SHAs). Saving the worktree file updates an open `worktree` diff (U20). `lines` between `HEAD` and `worktree` still filters blocks. After opening a live diff, `git status --porcelain` is unchanged and no extra objects appear under `.git/objects`.
- **[v1.3]** SHA–SHA without `path` opens a multi-file editor whose file list is exactly the paths that differ between those commits (U24). `HEAD`↔`worktree` without `path` includes untracked files. Identical sides → U23, no editor.

Manual test: click the links in `review-fcaac3532..f756bcd28.md` in the markdown preview and confirm each opens the matching diff.

**[v1.4]** Manual routing: two local windows; browser click while the *wrong* window is focused → U8 modal (“Make sure the active window matches your links”); focusing the window that has the clone and clicking again → diff. **Find in Recent…** then unique closed clone named `AnyDiff` with origin `deep-diff-links` → U27; **Open** focuses that folder if it was already open, else opens it. 1-level child clone: **Open** restores the parent, diff uses the child (U32). Closed `.code-workspace` listing `api` and `web` → Find then U27 for `repo=web` opens the workspace file. Host **Cancel** on U8 does not read Recents.

## 12. Acceptance criteria

- [ ] AC1. Every U-scenario in §4 behaves as listed.
- [ ] AC2. No `git checkout`, `git stash`, or file write is performed in the user's repository. Temp files for `--no-index` are outside the clone and deleted.
- [ ] AC3. A link with a shell metacharacter in any parameter is rejected with E1 and runs nothing.
- [ ] AC4. The diff editor is the built-in one (`vscode.diff` or **[v1.3]** `_workbench.openMultiDiffEditor`), and the extension contributes no webview.
- [ ] AC5. All error paths in §8 show a notification or modal and a log entry.
- [ ] AC6. Unit and integration tests pass in CI on Linux, macOS and Windows.
- [ ] AC7. The `.vsix` installs on a clean VS Code, and the links in the review open diffs with no setup beyond `vscode.git` being enabled.
- [ ] AC8. **[v1.1]** A link without `lines` behaves exactly as in v1 (same title, same content, same cache entries).
- [ ] AC9. **[v1.1]** With `lines`, the diff editor highlights only the selected blocks, and a synthetic side is always labelled as partial.
- [x] AC10. **[v1.2]** A SHA–SHA link is unchanged from v1.1 (title still uses 7-character SHAs, content and cache keys unchanged).
- [x] AC11. **[v1.2]** Live sides re-read on `onDidChange`; an open `worktree` diff updates on save (U20).
- [x] AC12. **[v1.2]** The worktree side is not a `file://` URI and is not editable.
- [x] AC13. **[v1.3]** A link with `path` is unchanged from v1.2.
- [x] AC14. **[v1.3]** A link without `path` opens the built-in multi-file diff of the differing paths (U24), or U23 when there are none.
- [x] AC15. **[v1.4]** A click in a window that already uniquely matches `repo` (basename, remote name, or remote identity, including a 1-level nested git root) is U1/U31–U33. A miss in this window is a U8 **modal** (“Make sure the active window matches your links”; **Find in Recent…** / **Open folder…**; host **Cancel** only) and does not read Recents until **Find in Recent…**. Find/Open can `openFolder` a unique candidate (focusing an already-open window if the host reuses it; U34: no second U8 in the click window; dest replays on focus). Two-level nesting does not match. No presence files and no `onStartupFinished`. Review URLs may use a short `repo` name or a remote identity, never a filesystem path. The message does not name VS Code or Cursor.

## 13. Decisions

Resolved on review. These replace the earlier open questions.

1. **Distribution.** Internal only, as a `.vsix` file shared within the team. No Marketplace listing for v1. The publisher name is still a placeholder in the link format (§5) until the `.vsix` is built.
2. **Multi-root workspaces.** **[v1.4]** `repo` matches exactly one **git work tree** in the handling window (§6.6), including 1-level children of a workspace folder. Two or more: U9. Zero: §6.5.
3. **Large diffs.** The default `deepDiffLinks.maxFileBytes` of 10 MB (§10) is accepted.
4. **Remote commit fetch.** Out of scope. The extension stays offline (§9). The U3 message tells the user to run `git fetch`.
5. **Link scope.** v1 is file-centric: one link opens one file's diff. Multi-file views for a commit pair are not in v1. **[v1.3]** Superseded by decision 22: omitting `path` is the multi-file link.

Consequences for the sections above:
- §5.1 `repo` rule: unique match required **in the handling window**. **[v1.4]** Zero matches there go to §6.5.
- §8 adds U9: "More than one git repository matches `<repo>`. Rename or remove one, then try again." **[v1.4]** U8 is a modal: active window must match the link, plus Find/Open.
- §10 packaging: build a `.vsix` with `vsce package`. No Marketplace publishing step.
- §12 AC7 (new): the `.vsix` installs on a clean VS Code and the links in the review open diffs without any other setup beyond `vscode.git` being enabled.

### 13.1 [v1.1] Partial diffs

6. **Filter, not emphasis.** "Partial" means changes outside the ranges are hidden: they show as unchanged. The alternative, a full diff with the ranges merely highlighted on top, was rejected because it doesn't reduce what the reviewer has to read.
7. **New parameter `lines`, not an extended `line`.** `line` keeps its v1 meaning (scroll only), so existing links don't change behaviour.
8. **Whole blocks.** A block is shown whole if it overlaps a range. Splitting blocks at range edges would show diffs that never existed between the two commits.
9. **Right side by default.** Ranges refer to the new file, except for a deleted file.
10. **Block boundaries come from `git diff -U0`.** This avoids bundling a diff library. VS Code's own diff of the synthetic side may draw block edges slightly differently, which is acceptable.
11. **Added and deleted files select lines, not blocks** (§6.1). Otherwise any range would select the whole file.
12. **Scheme rewriting in the preview and the source editor** (§5). One review file works in VS Code and Cursor.

### 13.2 Rename (0.3.0)

13. **Renamed to Deep Diff Links.** The extension id, link address, setting key (`deepDiffLinks.maxFileBytes`), output channel and internal scheme (`deep-diff://`) all changed. A display-name-only rename would have left `commit-diff-links` in every link. At the time, links using the former id were rewritten to the new one in Markdown (§5). That support was later dropped (decision 14).

14. **Publisher `oliviercado` (0.4.0).** The extension id became `oliviercado.deep-diff-links`. The source repository is https://github.com/Gwened/deep-diff-links. Former ids were not rewritten at that time. The rewriting mechanism stayed (`LEGACY_IDS` in `src/extension.ts`). Superseded by decision 27.

### 13.3 [v1.2] Live sides

15. **Keywords in `left` / `right`, not extra parameters.** `path` stays the file. The side token chooses the copy (commit, `HEAD`, index, disk, stash).
16. **Live only; no snapshot.** A URL cannot freeze worktree or index bytes. Open diffs refresh. Commit SHAs remain immutable.
17. **`HEAD` is in, branches and tags stay out.** `HEAD` is the one moving commit ref worth supporting (uncommitted vs tip). `main` and tags are still E1 so review links cannot silently retarget.
18. **Stash is the WIP tree.** `stash` / `stash@{n}` read `stash@{n}:path`, then `^3` if needed for `git stash -u`. The index-at-stash-time tree (`^2`) is out of scope.
19. **`stash@{n}` in the link, `stash.N` in the `deep-diff://` authority.** Braces are encoded in markdown URLs and are invalid as a URI authority. `n` is 0–99.
20. **No object-db writes.** Partial diffs that lack blob oids use `git diff --no-index` and temp files outside the clone.
21. **Worktree matches `git diff`, not the editor buffer.** Clean filters / CRLF apply. Not `file://`, so the side is not editable (G4, non-goals).

### 13.4 [v1.3] Multi-file diffs

22. **Omit `path`, do not add a new route.** `/diff` without `path` is every differing file. A new `/files` path or a `paths=` parameter would split the link grammar for no gain.
23. **Built-in multi-file editor.** `_workbench.openMultiDiffEditor`, not a custom tree or a concatenated patch. Each entry is the same `deep-diff://` pair a single-file link would open.
24. **File list is a snapshot; content is live.** Re-listing on every git event would shuffle the editor under the reviewer. Paths already open still follow G7.
25. **Untracked files belong on a `worktree` side.** `git diff` omits them; `ls-files --others --exclude-standard` is unioned in so HEAD↔worktree matches "everything not committed," including new files.
26. **`line` / `lines` stay single-file.** Ranges have no meaning across files.

### 13.5 Publisher `netismic` (0.6.0)

27. **Id is `netismic.difflinks`.** Marketplace `name` is unique across publishers, so `deep-diff-links` could not move with the publisher. Display name stays Deep Diff Links. `oliviercado.deep-diff-links` is in `LEGACY_IDS` so old Markdown links still open after this extension is installed. Browser/OS clicks of the old `vscode://` authority do not.

### 13.6 [v1.4] Workspace routing

28. **Do not change the link shape.** `repo` is a git work-tree basename, a remote URL basename, or a remote identity (clone URL, GitHub/GitLab page URL, `host/owner/repo`). Not the VS Code folder title. `windowId` and absolute filesystem paths stay a non-goal.
29. **Compensate in the handler, not in the host.** The topmost window still receives the URI. That window either opens the diff, or shows U8.
30. **Do not inventory other windows.** There is no public window list. Presence files and `onStartupFinished` are out (privacy). The U8 modal tells the user to make sure the **active window** matches the link; it does not list other windows.
31. **Recents only after Find.** **Find in Recent…** is consent to read Recents, unfold `.code-workspace`, and run §6.6 on those paths. **Open folder…** is consent to inspect the picked folder. **Cancel** reads nothing extra.
32. **Pending URI + `openExternal`, not CLI and not startup activation.** After the user confirms Open, `openFolder` then `openExternal` so the destination gets `onUri`. Stash the link in `globalState` in case the host restarts. If the destination is already open, `openFolder` only focuses it; `openExternal` may hit the click window — skip U8 there; replay pending when the dest gains focus. Do not spawn `code` / `cursor`.
33. **`file` folders only; workspace files are unfolded only after Find.** Remote windows stay a non-goal. Opening a workspace-file candidate uses the workspace file so the multi-root window comes back.
34. **Remote names are aliases.** Last path segment of each `remote.*.url`, `.git` stripped, plus host+path identity for clone URLs, GitHub page URLs, and `host/owner/repo`. Prefer writing `origin`'s name in links (G10). Folder basename still matches so existing `repo=<folder>` links keep working. An identity form matches identity only (no last-segment fallback). In this window, remote aliases are read from **this** window's work trees on the click (trusted workspace). Recents' remotes wait for Find.
35. **One-level nesting only.** A git root that is a direct child of a workspace folder is the same as adding that child as a multi-root entry, without the `.code-workspace`. Deeper trees are ignored. `openUri` is the parent (or workspace file), never the child alone.
36. **Do not match `folders[].name`.** Display labels drift independently of git.

## 14. Milestones

1. Validator and URI parsing, with unit tests.
2. GitReader and CommitContentProvider, with unit tests on a fixture repo.
3. DiffOpener and UriHandler, wired end to end. Manual test on a real review file.
4. Integration test suite and error messages (§8).
5. Packaging, CI, and a README showing the link format.
6. **[v1.1]** `lines` validation and `HunkSelector`, with unit tests.
7. **[v1.1]** Synthetic side in the content provider, partial titles, U11, and integration tests (U10–U13).
8. **[v1.2]** Side tokens in the validator; `HEAD` / `staged` / `stash` / `worktree` reads in `GitReader`; live URIs; U14–U19, U21–U22.
9. **[v1.2]** `onDidChange` for live sides (U20), `diff --no-index` for partial live diffs, AC10–AC12.
10. **[v1.3]** Optional `path`; `ChangedFiles` listing; multi-file opener; U23–U25; AC13–AC14.
11. **[v1.4]** U8 modal (active-window sentence; host Cancel); Find/Open consent; Recents after Find; remote-name aliases, remote identity, and 1-level children; pending + `openExternal` (skip bounce, replay on focus); unit tests for §6.6; manual U26–U34; AC15.
