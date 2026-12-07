# Deep Diff Links

**A deep-linkable diff viewer for code reviews in Cursor.**

Turn Markdown code-review comments into clickable, contextual Git diffs. Jump directly to the changes being discussed, even when you're on another branch, without disturbing your working tree.

**Just tell your favorite LLM to produce a guided review document with those links and save hours by reading what matters.**

## How it works

A review written in Markdown points at the exact change it's talking about:

```markdown
The debounce logic changed here: [hooks.ts:25-30,120-160](cursor://netismic.difflinks/diff?repo=my-app&left=fcaac3532&right=f756bcd28&path=app/web/utils/hooks.ts&lines=25-30,120-160)
```

Click the link, in the Markdown preview or in the source, and the built-in diff editor opens:

- **It shows the change being discussed.** It opens that file between those two commits. With `lines`, only the change blocks in those lines are highlighted. Omit `path` to open every file that differs.
- **It works from any branch.** Neither commit needs to be checked out. Target content using SHAs is read straight from git history. `HEAD`, `worktree`, `staged` and `stash` sides follow the repository as it is now.
- **It leaves your work alone.** Nothing is checked out, stashed or written, so a dirty working tree is fine.

## Scope

This extension does one thing: open precise historical diffs from review documents written outside the editor. It deliberately has:

- No commit graph.
- No git history browser.
- No blame annotations.
- No branch, worktree or stash management.

It is not a replacement for GitLens or other general git tools, and it works alongside them. Feature requests outside this scope will be declined.

## Link format

```
cursor://netismic.difflinks/diff?repo=<folder>&left=<side>&right=<side>[&path=<repo-relative-path>][&line=<n>][&lines=<ranges>]
```

`vscode://` links with the same path and query work too. The extension rewrites either scheme to the editor you are in.

```markdown
[hooks.ts:80](cursor://netismic.difflinks/diff?repo=my-app&left=fcaac3532&right=f756bcd28&path=app/web/utils/hooks.ts&line=80)
[hooks.ts:25-30,120-160](cursor://netismic.difflinks/diff?repo=my-app&left=fcaac3532&right=f756bcd28&path=app/web/utils/hooks.ts&lines=25-30,120-160)
[uncommitted](cursor://netismic.difflinks/diff?repo=my-app&left=HEAD&right=worktree&path=app/web/utils/hooks.ts)
[all files](cursor://netismic.difflinks/diff?repo=my-app&left=fcaac3532&right=f756bcd28)
```

| Parameter | Rules |
|---|---|
| `repo` | Git work tree in this window: directory basename or a Git remote name (prefer `origin`, `.git` stripped). A clone URL, GitHub URL, or `github.com/owner/repo` is matched by host + owner/repo. A git root that is a **direct child** of the opened folder also matches. |
| `left`, `right` | A **side**: lowercase hex commit or tree SHA (7–40 characters), or `HEAD`, `worktree`, `staged`, `stash`, or `stash@{0}`–`stash@{99}`. Git's empty tree (`4b825dc…`) is a valid side (that side has no files). Branches, tags and `HEAD~1` are rejected. Percent-encode `{` `}` in `stash@{n}` (`stash%40%7B1%7D`). |
| `path` | Optional. When set: repo-relative, forward slashes. No `..`, `.`, leading `/`, backslashes, control characters, or `` ` $ ; \| & < > " ' * ? ! ``. Percent-encode spaces and non-ASCII characters. When omitted: **multi-file diff** of every path that differs. |
| `line` | Optional positive integer; the right side opens with that line selected. Requires `path`. |
| `lines` | Optional ranges such as `25-30,120-160` (right-side line numbers). Gives a **partial diff**: only the changes touching those lines are highlighted. Without it you get the full diff. Requires `path`. |

### Partial diffs (`lines`)

- A change block is shown if it overlaps a range, and it is shown whole. A deletion counts if it sits inside a range or right after one.
- Other changes look unchanged, because the left side is rebuilt with them already applied. The title says `(partial)` and lists the ranges: `hooks.ts (fcaac35 (partial) ↔ f756bcd) · lines 25-30, 120-160`.
- For an added or deleted file, ranges pick individual lines. For a deleted file, line numbers refer to the old file.
- If nothing changed in the ranges, the diff still opens at the first range and you get an info message.
- Turn on `diffEditor.hideUnchangedRegions.enabled` to fold everything outside the selected blocks.

### Multi-file diffs (no `path`)

- The built-in multi-file diff opens, titled `fcaac35 ↔ f756bcd` or `HEAD ↔ worktree`.
- A `worktree` side includes untracked files. A `stash` side includes untracked files from `git stash -u`.
- The file list is taken at click time. Content of those files still updates while the diff stays open; new or removed paths need another click.
- `line` and `lines` cannot be used without `path`.

### Live sides (`HEAD`, `worktree`, `staged`, `stash`)

- `HEAD` is the checked-out commit, not the file on disk. `staged` is the index. `worktree` is the file on disk after git's clean filters / CRLF (not a `file://` URI, so it is not editable).
- `stash` is `stash@{0}`'s WIP tree; `stash@{n}` selects that stash. Untracked files from `git stash -u` are read from the untracked tree when they are missing from the WIP tree.
- Live sides update while the diff stays open. Commit SHAs stay frozen.

Write links with `cursor://` or `vscode://`. They work from **Markdown: Open Preview** or from Cmd/Ctrl-click in the Markdown source. The tab Preview button does not open `vscode://` links ([bug](https://forum.cursor.com/t/links-of-md-files-are-not-working-on-preview-mode/154174)); use `cursor://`, the command palette preview, or a click in the source.

The first time you click a link, the editor asks whether to let the extension open the URI. Tick "don't ask again" to skip that afterwards.

If a commit isn't in your clone, run `git fetch` and click again. The extension never touches the network.

## Install

Install from the Extensions view in Cursor, or:

```sh
cursor --install-extension netismic.difflinks
```

If you installed `oliviercado.deep-diff-links`, uninstall it. Links that still use `cursor://oliviercado.deep-diff-links/…` (or `vscode://`) open from Markdown once this extension is installed. Write new links with `cursor://netismic.difflinks/…`.

You need the built-in Git extension enabled, and a trusted workspace.

## Settings

| Setting | Default | |
|---|---|---|
| `deepDiffLinks.maxFileBytes` | `10485760` | If either side is bigger than this, you get a notice instead of the diff. |

## Errors

Every failure shows a notification and writes a line to the **Deep Diff Links** output channel.

| Code | When |
|---|---|
| U3 | A commit isn't in the clone |
| U6 | The path isn't present on either side |
| U23 | A multi-file link, and no files differ |
| U11 | Info only: no changes in the requested `lines` |
| U18 | That stash isn't in the repository |
| U19 | `HEAD` can't be resolved (unborn branch) |
| U8 / U9 | No git work tree in this window matches `repo`, or more than one does. U8 is a modal: make sure the active window matches the link, then **Find in Recent…** or **Open folder…**. |
| E1 | A parameter is invalid (the message names the parameter, never its value) |
| E2 | Git failed or timed out (10 s) |
| E3 | The built-in Git extension is disabled |
| E4 | The matched folder isn't a git repository |

Binary files show `Binary file, cannot display.` Submodule entries and directories get similar placeholders.

## License

Copyright (c) 2026 Olivier Cado. Released under the [MIT License](https://github.com/Gwened/deep-diff-links/blob/main/LICENSE).
