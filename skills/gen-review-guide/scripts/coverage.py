#!/usr/bin/env python3
"""Check that every hunk of a branch diff is linked from a review guide.

Usage: python3 -I coverage.py GUIDE.md REPO_DIR BASE_SHA TIP_SHA [--scheme cursor|vscode] [--repo-name NAME]

Reports, and exits 1 if any is found:
  STALE SHAS   links whose left/right are not BASE/TIP (prefix match)
  MISSING FILE a committed file with no link in the guide
  UNCOVERED    hunks (right-side line ranges) no link's lines= touches
  STALE LINK   a link to a path that is not in the diff
For each gap it prints a ready-made Deep Diff Link for the "Other changes" section.
"""
import re, subprocess, sys
from urllib.parse import parse_qs

args = sys.argv[1:]
scheme, name = "cursor", None
if "--scheme" in args: i = args.index("--scheme"); scheme = args[i + 1]; del args[i:i + 2]
if "--repo-name" in args: i = args.index("--repo-name"); name = args[i + 1]; del args[i:i + 2]
doc, repo, base, tip = args
name = name or repo.rstrip("/").split("/")[-1]

def git(*a):
    return subprocess.run(["git", "-C", repo, *a], capture_output=True, text=True, check=True).stdout

# Ground truth: right-side hunk ranges per file, default context (matches "N changes" labels).
truth, status, cur = {}, {}, None
for l in git("diff", "-M", base, tip).splitlines():
    m = re.match(r"diff --git a/(.*) b/(.*)", l)
    if m: cur = m[2]; old = m[1]; truth[cur] = []; status[cur] = "M"
    elif l.startswith("new file"): status[cur] = "A"
    elif l.startswith("deleted file"): status[cur] = "D"
    elif l.startswith("rename from"): status[cur] = "R"
    m = re.match(r"@@ -\S+ \+(\d+)(?:,(\d+))? @@", l)
    if m:
        s, n = int(m[1]), int(m[2] if m[2] is not None else 1)
        truth[cur].append((max(s, 1), max(s, 1) + max(n, 1) - 1))
# Binary or mode-only changes have no hunks; they still need a link.

links = {}
text = open(doc).read()
for m in re.finditer(r"\((?:cursor|vscode)://netismic\.difflinks/diff\?([^)\s]+)\)", text):
    q = {k: v[0] for k, v in parse_qs(m[1]).items()}
    if "path" in q: links.setdefault(q["path"], []).append(q)

def ranges(q):
    out = []
    for part in q.get("lines", "").split(","):
        if part:
            a, _, b = part.partition("-"); out.append((int(a), int(b or a)))
    return out

def link(path, hunks):
    ls = ",".join(f"{a}-{b}" if a != b else str(a) for a, b in hunks)
    label = path.split("/")[-1] + (f":{ls}" if ls else "")
    q = f"repo={name}&left={base}&right={tip}&path={path}" + (f"&lines={ls}" if ls else "")
    return f"[{label}]({scheme}://netismic.difflinks/diff?{q})"

bad = False
shas = {(q["left"], q["right"]) for v in links.values() for q in v}
stale = {s for s in shas if not (tip.startswith(s[1]) or s[1].startswith(tip)) or not (base.startswith(s[0]) or s[0].startswith(base))}
if stale:
    bad = True
    print("STALE SHAS   ", ", ".join(f"{l}..{r}" for l, r in sorted(stale)), f"(expected {base}..{tip})")
for f, hunks in truth.items():
    if f not in links:
        bad = True; print("MISSING FILE ", f, "\n   ", link(f, hunks)); continue
    cover = [r for q in links[f] for r in ranges(q)]
    if status[f] == "A" and any("lines" not in q for q in links[f]):
        cover = [(1, 10**9)]  # an added file is one hunk; a link without lines= covers it
    unc = [h for h in hunks if not any(a <= h[1] and h[0] <= b for a, b in cover)]
    if unc:
        bad = True
        print(f"UNCOVERED    {f}: {len(unc)}/{len(hunks)} hunks\n    ", link(f, unc))
for f in links:
    if f not in truth:
        bad = True; print("STALE LINK   ", f)
print("coverage: OK" if not bad else "coverage: GAPS FOUND")
sys.exit(1 if bad else 0)
