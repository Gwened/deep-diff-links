# Temporary: CHANGELOG.md deep-diff links

Throwaway file for clicking through live sides. Repo folder: `AnyDiff`. Delete when done.

`CHANGELOG.md` today: last committed at `13eece8` (0.4.1), current `HEAD` is `e1bd81f` (same file as `13eece8`). **0.5.0 is staged** and matches the worktree.

## Commit ↔ commit

- [7907e96 → 13eece8 (all files)](vscode://netismic.difflinks/diff?repo=AnyDiff&left=7907e96c9&right=13eece82f) — no `path`: multi-file diff
- [7907e96 → 13eece8 (full)](vscode://netismic.difflinks/diff?repo=AnyDiff&left=7907e96c9&right=13eece82f&path=CHANGELOG.md) — initial changelog vs 0.4.1
- [7907e96 → 13eece8 · line 5](vscode://netismic.difflinks/diff?repo=AnyDiff&left=7907e96c9&right=13eece82f&path=CHANGELOG.md&line=5)
- [7907e96 → 13eece8 · lines 5-16](vscode://netismic.difflinks/diff?repo=AnyDiff&left=7907e96c9&right=13eece82f&path=CHANGELOG.md&lines=5-16)
- [13eece8 → HEAD](vscode://netismic.difflinks/diff?repo=AnyDiff&left=13eece82f&right=e1bd81f60&path=CHANGELOG.md) — should be identical for this file

## Live sides (0.5.0 vs last commit)

- [HEAD ↔ worktree (all files)](vscode://netismic.difflinks/diff?repo=AnyDiff&left=HEAD&right=worktree) — no `path`
- [HEAD ↔ worktree](vscode://netismic.difflinks/diff?repo=AnyDiff&left=HEAD&right=worktree&path=CHANGELOG.md) — U14, uncommitted 0.5.0
- [HEAD ↔ staged](vscode://netismic.difflinks/diff?repo=AnyDiff&left=HEAD&right=staged&path=CHANGELOG.md) — index only
- [staged ↔ worktree](vscode://netismic.difflinks/diff?repo=AnyDiff&left=staged&right=worktree&path=CHANGELOG.md) — U15, should be identical right now
- [13eece8 ↔ staged](vscode://netismic.difflinks/diff?repo=AnyDiff&left=13eece82f&right=staged&path=CHANGELOG.md) — U16
- [HEAD ↔ worktree · lines 5-11](vscode://netismic.difflinks/diff?repo=AnyDiff&left=HEAD&right=worktree&path=CHANGELOG.md&lines=5-11) — 0.5.0 block only
- [HEAD ↔ worktree · line 7](vscode://netismic.difflinks/diff?repo=AnyDiff&left=HEAD&right=worktree&path=CHANGELOG.md&line=7)

- [stash ↔ worktree (this file)](vscode://netismic.difflinks/diff?repo=AnyDiff&left=stash&right=worktree&path=tmp-changelog-diff-links.md) — untracked file from `git stash -u` (`^3`) vs disk
- [stash ↔ HEAD (this file)](vscode://netismic.difflinks/diff?repo=AnyDiff&left=stash&right=HEAD&path=tmp-changelog-diff-links.md) — stash vs last commit (absent on HEAD)

Save `CHANGELOG.md` while the worktree diff is open to check U20.

## Errors

- [stash@{0} (none in this repo)](vscode://netismic.difflinks/diff?repo=AnyDiff&left=stash&right=worktree&path=CHANGELOG.md) — U18
- [missing path](vscode://netismic.difflinks/diff?repo=AnyDiff&left=HEAD&right=worktree&path=nope/none.md) — U6

