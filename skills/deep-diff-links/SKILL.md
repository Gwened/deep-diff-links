---
name: deep-diff-links
description: Writes Deep Diff Links (`vscode://netismic.difflinks/diff` or `cursor://`) in Markdown so VS Code and Cursor open native Git diffs. Use whenever producing a code review, PR review, guided review document, clickable commit/file diffs, or `vscode://` / `cursor://` links to changes. Do not fetch the Deep Diff Links README or marketplace page; this skill is the full link grammar.
---

# Deep Diff Links

Write Markdown links that open the built-in diff editor. Requires the **Deep Diff Links** extension (`netismic.difflinks`) and a trusted workspace that contains the git work tree (the folder itself, a multi-root entry, or a **direct child** of the opened folder).

Do not invent other URI shapes. Do not use `command:` links. Do not put branch names, tags, or `HEAD~1` in `left`/`right`.

## URI

```
<scheme>://netismic.difflinks/diff?repo=<identity>&left=<side>&right=<side>[&path=<repo-relative-path>][&line=<n>][&lines=<ranges>]
```

| Piece | Value |
|---|---|
| `<scheme>` | `vscode` or `cursor`. Either opens in both editors. Prefer `cursor://` when the reader is in Cursor (tab Preview does not follow `vscode://`). Prefer `vscode://` otherwise. |
| Authority | Always `netismic.difflinks`. Do not use a legacy publisher id for new links. |
| Path | Always `/diff`. A bare `…://netismic.difflinks/` link is invalid. |

Markdown:

```markdown
The debounce logic changed here: [hooks.ts:25-30,120-160](<scheme>://netismic.difflinks/diff?repo=my-app&left=fcaac3532&right=f756bcd28&path=app/web/utils/hooks.ts&lines=25-30,120-160)
```

Link text: `filename` or `filename:line` or `filename:25-30,120-160`. For a whole-change link with no `path`, use a short label such as `all files` or `uncommitted`.

## Query parameters

| Param | Required | Rules |
|---|---|---|
| `repo` | yes | Git identity, not a filesystem path and not `.`. Prefer the last path segment of `origin` without `.git` (`…/my-app.git` → `repo=my-app`), even if the local folder is named something else (`my-app-checkout`). The work-tree directory basename also matches. If two clones could share that name, disambiguate with `host/owner/repo` (`github.com/acme/my-app`), a clone URL (`git@github.com:acme/my-app.git`, `https://github.com/acme/my-app.git`), or a GitHub/GitLab page URL (blob/tree/pull suffixes are ignored). Do not use `owner/repo` without the host. The click is handled in the **focused** window; identity matching still applies after Find in Recent. |
| `left`, `right` | yes | A **side** (below). |
| `path` | no | Repo-relative, forward slashes. Omit to open **every file that differs** (multi-file diff). Empty `path=` is invalid. |
| `line` | no | Positive integer. Scrolls the **right** side. Requires `path`. |
| `lines` | no | Partial diff: only change blocks that touch these **right-side** line numbers are highlighted. Requires `path`. Format: `25-30,120-160` (no spaces; each item `N` or `N-M` with `N≤M`; at most 50). |

`line` and `lines` may appear together. Never use them without `path`.

### Sides (`left` / `right`)

Exactly one of:

- Lowercase hex commit **or tree** SHA, **7–40** characters (`^[0-9a-f]{7,40}$`). Prefer a unique abbreviation (9+ if the repo needs it). Git's empty tree `4b825dc642cb6eb9a060e54bf8d69288fbee4904` (short `4b825dc`) is a valid side (no files on that side). `path` and `lines` still select one file and its hunks; omit `path` only when the whole tree should open.
- `HEAD` — checked-out commit (not the file on disk). Case-sensitive; not `head`.
- `worktree` — file on disk (git’s view; not editable).
- `staged` — index.
- `stash` — `stash@{0}` WIP tree.
- `stash@{n}` — that stash, `n` = 0–99, no leading zeros except `{0}`.

Typical pairs:

| Intent | `left` | `right` |
|---|---|---|
| Commit A → commit B (review) | SHA of the base | SHA of the head |
| Empty left (file absent on left; with `path` / `lines` as usual) | empty tree `4b825dc642cb6eb9a060e54bf8d69288fbee4904` | SHA of the tip |
| Uncommitted (staged + unstaged) | `HEAD` | `worktree` |
| Unstaged only | `staged` | `worktree` |
| Staged only | `HEAD` | `staged` |
| Stash vs disk | `stash` | `worktree` |

Rejected: `main`, `origin/main`, tags, `HEAD~1`, `head`, uppercase SHAs, 6-char SHAs.

Resolve SHAs with `git rev-parse` / `git log`. The clone must already contain the commits; the extension does not fetch.

### `path`

- Relative to the repo root. Use the name **in that side’s tree** (after a staged rename, `staged` uses the new name and `HEAD` the old one).
- No `..`, `.`, leading `/`, backslashes, empty segments, or Windows drive prefixes.
- Forbidden characters: control chars and `` ` $ ; | & < > " ' \ * ? ! ``.
- Brackets, parentheses, braces, and spaces **are** allowed in file names. Percent-encode spaces and non-ASCII in the URL (`%20`, etc.).

### Encoding

Query values must be valid in a Markdown URL:

- Percent-encode `{` `}` and `@` in `stash@{n}`: `stash@{1}` → `stash%40%7B1%7D`.
- Percent-encode spaces and non-ASCII in `path`.
- Prefer a short `repo` so the query stays simple. If you do put a clone URL in `repo`, percent-encode `@` (`git%40github.com:…`).
- Do not wrap the URL in extra quotes inside the Markdown `(…)`.

## What to emit

When writing a review:

1. Set `repo` to the clone’s GitHub/GitLab name (`git remote get-url origin`, last path segment, strip `.git`). Fall back to the git work-tree directory basename if there is no origin. Use `github.com/owner/repo` (or a clone URL) only when that short name could match more than one clone.
2. Set `left`/`right` to SHAs for historical review; use live tokens only for current uncommitted/stash state.
3. One link per file you discuss, with `path` and `lines` covering the hunks you mention. Use `line` when you only need to scroll, not hide other hunks.
4. Add one no-`path` link at the top if an all-files overview helps.
5. Keep SHAs in the URL, not branch names, even if you named the branches in prose.

## Do not

- Fetch or quote the extension README, spec, or marketplace listing.
- Use `github.com` blob/compare URLs in place of these links when the user wants Deep Diff Links.
- Check out commits or modify the working tree to “prepare” a diff.
- Put `line`/`lines` on a multi-file (no `path`) link.
- Put a filesystem path, `.`, `..`, or `owner/repo` without a host in `repo`.
