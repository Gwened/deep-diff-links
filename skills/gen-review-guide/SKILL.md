---
name: gen-review-guide
description: Write a manual review guide (.md) for a git branch in a stacked PR series. Use when asked for a guide to review a branch, a manual review doc, or a walkthrough of what a branch changes for reviewers. Produces user-facing and backend impact per change, technical details, and Deep Diff Links labelled by file status.
---

# Review guide

Write a Markdown guide that helps a human reviewer test a branch by hand. The guide is for reviewers, so describe behaviour and risk, not implementation trivia. Write the file as a `.md`. Do not publish it as an artifact unless asked.

## 1. Set the base and gather facts

- Run `git fetch` first. Diff against the remote tracking ref for the base (or the stack's parent branch), not a local base branch that may be stale. Say which base you used in your reply, not in the guide.
- Read commit subjects and bodies: `git log --format='%h %s%n%b' BASE..TIP`. List the commits oldest first.
- Get file status with rename detection: `git diff -M --name-status BASE...TIP`. Note added, modified, removed and renamed files.
- Count hunks per file for link labels: `git diff BASE...TIP -- FILE | grep -c '^@@'`.
- Read the non-test source diff, the config and proto changes, and the docs. Skim test diffs; they are rarely the story.
- Check callers of new modules with `git grep` in non-test code. This tells you whether anything reaches users.

## 2. Analyse internally (do not put this in the guide)

For each change, decide:
- **Layer:** low-level code, user-facing surface, or non-frontend moving parts (backend, wire formats, telemetry, env, flags).
- **Type:** feature, bugfix, refactor, docs, configuration, or test infrastructure.
- **Significance:** major, minor, or not user-facing. Major means a user could notice it or a reviewer must check it.
- **Difficulty for a newcomer:** hard, medium or easy. Use it only to order the major changes, never print it.

Type rule: a change that is user-facing is typed feature or bugfix, never refactor. "Refactor" means the code was restructured and users see no difference. If a change restructures code and also changes what a user sees or gets (including new fallback, ranking, messaging or stored values), it is a feature or a bugfix, even when most of the diff is restructuring. Only non-user-facing changes may be typed refactor. Decide the type from the user's point of view first, then describe the code work in the Technical details. Test-only and config-only work is typed test infrastructure or configuration, never refactor, unless it is internal code restructuring with no user effect.

Group changes into the sections below. A bug introduced and then fixed within the same branch is not a bugfix in the guide. A bug that already exists on the base branch is.

## 3. Structure of the guide

In this order, with these headings:

1. **Title and intro.** One title line: "Manual review guide: <branch>". Then at most three short sentences: what the branch does, what users see, whether there are backend changes.
2. **Commits.** The commits, oldest first, as a numbered list of hash and subject. Then one sentence saying which files are added, removed or renamed. If none, say nothing is removed or renamed.
3. **Major changes.** Heading: "Major changes", with a line "Ordered from easiest to hardest to understand." Order the items by ease, easiest first, hardest last.
4. **Major bugfixes and refactors.** Same item format. Only items typed bugfix, or typed refactor and marked "not user-facing", go here. A user-facing item never goes here unless it is a bugfix. Keep this section (write "None in this branch." if empty) so its absence is explicit.
5. **Minor features.** Same item format. Write "None in this branch." if empty.
6. **Minor bugfixes and refactors.** Same item format, with the same rule as item 4 for refactors. Write "None in this branch." if empty.

Section placement rule: the Type and Significance bullets decide the section. A user-facing feature goes in Major changes or Minor features, never in a bugfixes-and-refactors section just because it changes existing code.
7. **Other changes.** Every committed file or hunk that no numbered item links to, as found by the coverage script (section 7). Include everything committed, even files that look unintended (stray config, lockfiles, generated files, formatting-only edits), and say so when a change looks unintended. Use the same item format and numbering (continue after the last item), with a short Type, Significance, UX and Backend. Write "None in this branch." if the script finds no gap. Put this section right before Notes for the reviewer.
8. **Notes for the reviewer.** Typos, comments that contradict the code, and what this review did not run (tests, type checks) or did not verify. Name the review as the subject of every gap (see section 5).
9. **Testing Notes.** Numbered checks for the reviewer to run by hand, last in the document. Put checks that cover behaviour fixed in an earlier branch of the stack in a subsection called **Non-regression Checks**, with one sentence saying why they are there.

Number each change with a heading like "### 1. Short name".

## 4. Format of each change

Use these bullets, in this order, one per line. Never put Type and Significance on the same line.

- **Type:** the change type, plus a short qualifier if needed.
- **Significance:** major or minor, plus "user-facing" or "not user-facing yet" or "not user-facing".
- **UX:** what a user sees or will see. Say "none" or "none yet" when nothing changes. Write it from the user's point of view.
- **Backend:** what changes at the backend or on the wire. Say "none" when there is no change. Mention telemetry payloads and anything the backend stores or parses.

Then a blockquote titled "Technical details" with a short paragraph and an optional "Known gap" line, followed by a "Links:" line and the Deep Diff Links (Markdown unordered list).

Do not print a Difficulty field anywhere.

## 5. Writing rules

- Plain language. Short sentences. Explain jargon once, or avoid it.
- Concise: a reviewer should get the point in a few seconds. Prefer one clear sentence to three vague ones.
- No code. Do not use code blocks, and do not use inline backticks for identifiers. Name things in words.
- Say what changes for a user before how the code works.
- Do not claim something works unless you checked it. Mark anything you could not verify.
- Gaps in the review must name the review as the subject, so they cannot be read as a claim about the code. Write "This review did not check X", "This review did not run the tests" or "This review did not verify X". Do not write "X is not checked", "X is not verified" or "X was not run", because a reader takes those as facts about the code.
- Do not add an audience line inside the file. Name the audience in your chat reply instead: "Written for: <audience>."
- No first person in the guide. Do not use "I", "we", "my", "our", "me" or "us", and do not narrate what the author did or skipped. State facts directly, and say what was not run or not verified in impersonal form ("Not run: unit tests." / "Not verified: ..."). Refer to the reader as "the reviewer", not "you".

## 6. Deep Diff Links

Use the deep-diff-links skill's URI grammar. In this guide:

- Scheme: `cursor://` when the reader uses Cursor, `vscode://` otherwise. Keep the scheme already in the file if one exists.
- Authority `netismic.difflinks`, path `/diff`.
- `repo=` is the repository's name from its remote, so links stay stable whatever folder the reader cloned into. Take the last path segment of `git remote get-url origin` without `.git` (for example my-app). Never use the workspace folder name or a filesystem path. Fall back to the work-tree folder name only if there is no origin.
- `left=` is the base commit's short SHA. `right=` is the branch tip's short SHA. For a whole-repo review (no parent), `left=` is Git's empty tree `4b825dc642cb6eb9a060e54bf8d69288fbee4904`.
- `path=` is the repo-relative path.
- `lines=` is required on every link to a modified or removed file. It lists the right-side line ranges of the hunks the item discusses, so coverage can be checked hunk by hunk (for example lines=1-43,108-191). A file discussed in two items gets a link per item, each with its own ranges. Added files may omit `lines=` (the whole file is one hunk). Use `line=` only to scroll.
- Never use stale SHAs: `left` and `right` must be the base and tip actually used, because the branch may have been rewritten since an older guide.
- Labels depend on file status:
  - N counts the hunks that the link's lines= highlights, not the file's total (a file split across items gets a different N in each link).
  - Modified file with more than one hunk: "N changes in <path>".
  - Modified file with one hunk: "1 change in <path>". Singular, always.
  - Added file: "New <path>".
  - Removed file: "Removed <path>".
  - Renamed file: "Renamed <old path> to <new path>", and mention the rename in the Commits section too.
- Put links under the change's "Links:" line as a Markdown unordered list: each link on its own line, prefixed with `- ` (hyphen, space). One bullet per link, in the order the change's files are discussed. Never emit links without the `- ` prefix, never use a numbered list, and never put more than one link on the same line.

## 7. Before you finish

Run the coverage pass first. It checks that every committed hunk is linked from the guide. Resolve the script as `scripts/coverage.py` next to this `SKILL.md` (the skill folder wherever it is installed), then:

python3 -I SKILL_DIR/scripts/coverage.py GUIDE.md REPO_DIR BASE_SHA TIP_SHA --scheme SCHEME --repo-name REPO_NAME

- `SCHEME` is `cursor` or `vscode`, matching the links in the guide.
- It reports stale SHAs, files with no link, hunks no link's lines= covers, and links to files not in the diff. It exits 1 on any gap.
- For every gap it prints a ready-made link. Read the diff for each gap, then add it to "Other changes" with a description (or, if it belongs to a numbered item, add its range to that item's link).
- Gaps that are hunks of an already-linked file belong in the item that discusses the file when they are related, otherwise in "Other changes".
- Re-run until it prints "coverage: OK". Do not finish with gaps.
- REPO_NAME is the same remote-derived name used for `repo=` in the links (not the folder name).
- Use the same SHAs for BASE_SHA and TIP_SHA as in the links, and run it from the repo clone that has them.

Then check the file:
- No line says "1 changes". Grep for it.
- Grep for "refactor" in Type bullets. Every match must have a Significance bullet that says "not user-facing" or "not user-facing yet". If a refactor item is user-facing, retype it as feature or bugfix and move it to Major changes or Minor features before finishing.
- Every change has separate Type and Significance bullets, and no Difficulty.
- Every item in a bugfixes-and-refactors section is a bugfix or a non-user-facing refactor. Every item in Major changes or Minor features is user-facing or a feature with a clear user effect.
- Changes in each section are in the required order.
- No code blocks or inline backticks.
- No first-person words (I, we, my, our, me, us) and no "you" addressed to the reader. Grep for them, case-sensitive for "I" as a whole word.
- Grep for "not checked", "not verified", "not run", "unverified", "not tested" and "were not". Every match must have "this review" as its subject. Rewrite any match that reads as a fact about the code.
- Every link label matches its file status.
- Other changes sits right before Notes for the reviewer, and every item in it was written after reading its diff.
- Testing Notes is the last section, and any earlier-branch checks sit under Non-regression Checks.

Then reply with the file's full absolute path, the base and tip you used, the audience line, and any points you could not verify. Save the file where the user asks. If they don't say, write it under the reviewed repo (for example `review-guide-<branch>.md` at the repo root) or another writable path, and give the full absolute path.
