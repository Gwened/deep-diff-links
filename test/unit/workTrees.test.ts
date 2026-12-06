import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  CANCEL,
  FIND_IN_RECENT,
  OPEN_FOLDER,
  PENDING_TTL_MS,
  annotateNames,
  candidatePickLabel,
  candidatesFromRecentEntries,
  confirmOpenMessage,
  dedupeCandidates,
  discoverWorkTrees,
  findOutcome,
  handleU8Action,
  isGitWorkTree,
  matchingWorkTrees,
  namesForWorkTree,
  parseGitRemoteUrls,
  parsePending,
  pendingConsumeAction,
  recentWorkspaceEntries,
  looksLikeGitRemoteUrl,
  looksLikeRemoteIdentity,
  remoteUrlToIdentity,
  remoteUrlToName,
  workspaceFolderRoots,
  type DiscoveredWorkTree,
  type RouteCandidate,
} from '../../src/workTrees';

function tmpDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'ddl-wt-'));
}

function gitMarker(dir: string, kind: 'dir' | 'file' = 'dir') {
  fs.mkdirSync(dir, { recursive: true });
  if (kind === 'dir') fs.mkdirSync(path.join(dir, '.git'), { recursive: true });
  else fs.writeFileSync(path.join(dir, '.git'), 'gitdir: /elsewhere\n');
}

describe('workTrees §6.6', () => {
  let root: string;
  afterEach(() => {
    if (root) fs.rmSync(root, { recursive: true, force: true });
  });

  describe('discovery', () => {
    it('includes the folder and 1-level git children; skips dot dirs, node_modules, and two-level trees', () => {
      root = tmpDir();
      gitMarker(root);
      gitMarker(path.join(root, 'deep-diff-links'));
      gitMarker(path.join(root, 'node_modules', 'pkg'));
      gitMarker(path.join(root, '.hidden'));
      gitMarker(path.join(root, 'src', 'deep-diff-links'));
      fs.mkdirSync(path.join(root, 'plain'), { recursive: true });

      const found = discoverWorkTrees(root);
      const roots = found.map((t) => t.gitRoot).sort();
      assert.deepStrictEqual(roots, [root, path.join(root, 'deep-diff-links')].sort());
      assert.ok(found.every((t) => t.container === root));
      assert.ok(!isGitWorkTree(path.join(root, 'plain')));
    });

    it('U32: nested git root keeps the parent as container / openUri', () => {
      root = tmpDir();
      const child = path.join(root, 'deep-diff-links');
      gitMarker(child);
      const [only] = discoverWorkTrees(root);
      assert.strictEqual(only.gitRoot, child);
      assert.strictEqual(only.container, root);
    });
  });

  describe('looksLikeGitRemoteUrl', () => {
    for (const ok of [
      'https://github.com/Gwened/deep-diff-links.git',
      'git@github.com:Gwened/deep-diff-links.git',
      'ssh://git@github.com/Gwened/deep-diff-links.git',
      'https://github.com/Gwened/deep-diff-links/blob/main/README.md',
    ]) {
      it(`yes ${ok}`, () => assert.strictEqual(looksLikeGitRemoteUrl(ok), true));
    }
    for (const no of ['deep-diff-links', 'Gwened/deep-diff-links', 'github.com/Gwened/deep-diff-links', 'file:///tmp/repo', 'a/b', '.']) {
      it(`no ${no}`, () => assert.strictEqual(looksLikeGitRemoteUrl(no), false));
    }
  });

  describe('looksLikeRemoteIdentity', () => {
    for (const ok of ['github.com/Gwened/deep-diff-links', 'gitlab.com/group/sub/proj']) {
      it(`yes ${ok}`, () => assert.strictEqual(looksLikeRemoteIdentity(ok), true));
    }
    for (const no of [
      'deep-diff-links',
      'Gwened/deep-diff-links',
      'a/b',
      'git@github.com:Gwened/deep-diff-links.git',
      'https://github.com/Gwened/deep-diff-links.git',
      '/tmp/repo',
    ]) {
      it(`no ${no}`, () => assert.strictEqual(looksLikeRemoteIdentity(no), false));
    }
  });

  describe('remote URL → name', () => {
    const cases: Array<[string, string]> = [
      ['https://github.com/Gwened/deep-diff-links.git', 'deep-diff-links'],
      ['git@github.com:Gwened/deep-diff-links.git', 'deep-diff-links'],
      ['ssh://git@github.com/Gwened/deep-diff-links.git', 'deep-diff-links'],
      ['https://github.com/Gwened/deep-diff-links', 'deep-diff-links'],
      ['git@github.com:repo.git', 'repo'],
    ];
    for (const [url, name] of cases) {
      it(url, () => assert.strictEqual(remoteUrlToName(url), name));
    }
  });

  describe('remote URL → identity', () => {
    const id = 'github.com/gwened/deep-diff-links';
    const cases: Array<[string, string]> = [
      ['https://github.com/Gwened/deep-diff-links.git', id],
      ['git@github.com:Gwened/deep-diff-links.git', id],
      ['ssh://git@github.com/Gwened/deep-diff-links.git', id],
      ['https://github.com/Gwened/deep-diff-links', id],
      ['https://www.github.com/Gwened/deep-diff-links.git', id],
      ['https://github.com/Gwened/deep-diff-links/blob/main/README.md', id],
      ['https://github.com/Gwened/deep-diff-links/tree/main', id],
      ['https://github.com/Gwened/deep-diff-links/pull/12', id],
      ['https://gitlab.com/group/sub/proj.git', 'gitlab.com/group/sub/proj'],
      ['https://gitlab.com/group/sub/proj/-/blob/main/x.md', 'gitlab.com/group/sub/proj'],
    ];
    for (const [url, identity] of cases) {
      it(url, () => assert.strictEqual(remoteUrlToIdentity(url), identity));
    }
    it('rejects file URLs', () => assert.strictEqual(remoteUrlToIdentity('file:///tmp/repo'), undefined));
  });

  it('parses remote.*.url from git config', () => {
    const text = `[core]
	bare = false
[remote "origin"]
	url = https://github.com/Gwened/deep-diff-links.git
	fetch = +refs/heads/*:refs/remotes/origin/*
[remote "upstream"]
	url = git@github.com:org/other.git
[branch "main"]
	remote = origin
`;
    assert.deepStrictEqual(parseGitRemoteUrls(text), [
      'https://github.com/Gwened/deep-diff-links.git',
      'git@github.com:org/other.git',
    ]);
  });

  it('U31: basename and origin remote are both names', () => {
    root = tmpDir();
    const clone = path.join(root, 'AnyDiff');
    gitMarker(clone);
    const names = namesForWorkTree(clone, ['https://github.com/Gwened/deep-diff-links.git']);
    assert.ok(names.includes('AnyDiff'));
    assert.ok(names.includes('deep-diff-links'));
    assert.ok(names.includes('github.com/gwened/deep-diff-links'));
    const tree = annotateNames({ gitRoot: clone, container: clone }, ['https://github.com/Gwened/deep-diff-links.git']);
    assert.strictEqual(matchingWorkTrees([tree], 'deep-diff-links').length, 1);
    assert.strictEqual(matchingWorkTrees([tree], 'AnyDiff').length, 1);
    assert.strictEqual(matchingWorkTrees([tree], 'git@github.com:Gwened/deep-diff-links.git').length, 1);
    assert.strictEqual(matchingWorkTrees([tree], 'https://github.com/Gwened/deep-diff-links/blob/main/README.md').length, 1);
    assert.strictEqual(matchingWorkTrees([tree], 'github.com/Gwened/deep-diff-links').length, 1);
    assert.strictEqual(matchingWorkTrees([tree], 'missing').length, 0);
  });

  it('a clone URL picks the remote host+path when two last segments collide', () => {
    root = tmpDir();
    const ours = path.join(root, 'ours');
    const other = path.join(root, 'other');
    gitMarker(ours);
    gitMarker(other);
    const a = annotateNames({ gitRoot: ours, container: ours }, ['https://github.com/Gwened/deep-diff-links.git']);
    const b = annotateNames({ gitRoot: other, container: other }, ['https://github.com/acme/deep-diff-links.git']);
    assert.strictEqual(matchingWorkTrees([a, b], 'deep-diff-links').length, 2);
    const hit = matchingWorkTrees([a, b], 'git@github.com:Gwened/deep-diff-links.git');
    assert.strictEqual(hit.length, 1);
    assert.strictEqual(hit[0].gitRoot, ours);
    assert.strictEqual(matchingWorkTrees([a, b], 'https://github.com/acme/deep-diff-links').length, 1);
    assert.strictEqual(matchingWorkTrees([a, b], 'https://github.com/acme/deep-diff-links')[0].gitRoot, other);
  });

  describe('pending TTL', () => {
    const row = { uri: 'vscode://netismic.difflinks/diff?repo=x', folderUri: '/tmp/x', repo: 'x', createdAt: 1_000 };
    it('keeps pending younger than 60s', () => {
      assert.deepStrictEqual(parsePending(row, 1_000 + PENDING_TTL_MS - 1), row);
    });
    it('drops pending older than 60 seconds', () => {
      assert.strictEqual(parsePending(row, 1_000 + PENDING_TTL_MS), undefined);
    });
    it('drops malformed pending', () => {
      assert.strictEqual(parsePending({ uri: 'x' }, 1_000), undefined);
    });
    it('skips the same URI when this window is not the dest', () => {
      assert.strictEqual(pendingConsumeAction(row, true, false), 'skip');
      assert.strictEqual(pendingConsumeAction(row, false, false), 'none');
    });
    it('replays on activate/focus in the dest window', () => {
      assert.strictEqual(pendingConsumeAction(row, false, true), 'clear-and-replay');
      assert.strictEqual(pendingConsumeAction(row, true, true), 'clear-and-continue');
    });
  });

  it('Recents helper is not used unless Find was clicked', () => {
    assert.strictEqual(handleU8Action(undefined), 'stop');
    assert.strictEqual(handleU8Action(CANCEL), 'stop');
    assert.strictEqual(handleU8Action(OPEN_FOLDER), 'open-folder');
    assert.strictEqual(handleU8Action(FIND_IN_RECENT), 'find');
  });

  it('flattens .code-workspace folders[] and ignores display names', () => {
    root = tmpDir();
    const ws = path.join(root, 'app.code-workspace');
    const json = JSON.stringify({
      folders: [
        { path: 'api', name: 'Backend API' },
        { path: './web', name: 'Frontend' },
        { path: 'vscode-remote://ssh/box/repo' },
      ],
    });
    const roots = workspaceFolderRoots(json, ws);
    assert.deepStrictEqual(roots, [path.join(root, 'api'), path.join(root, 'web')]);
  });

  it('unique Recent → one candidate to confirm Open; several → Quick Pick; none → empty', () => {
    root = tmpDir();
    const clone = path.join(root, 'AnyDiff');
    gitMarker(clone);
    fs.writeFileSync(
      path.join(clone, '.git', 'config'),
      '[remote "origin"]\n\turl = https://github.com/Gwened/deep-diff-links.git\n',
    );

    const io = {
      discover: (folder: string) => discoverWorkTrees(folder),
      readText: (file: string) => fs.readFileSync(file, 'utf8'),
      remotes: (gitRoot: string) => parseGitRemoteUrls(fs.readFileSync(path.join(gitRoot, '.git', 'config'), 'utf8')),
    };

    const unique = candidatesFromRecentEntries([{ kind: 'folder', fsPath: clone }], 'deep-diff-links', io);
    assert.deepStrictEqual(findOutcome(unique), { kind: 'one', candidate: unique[0] });
    assert.ok(confirmOpenMessage(unique[0]).startsWith('Open `'));

    const other = path.join(root, 'copy');
    gitMarker(other);
    fs.writeFileSync(
      path.join(other, '.git', 'config'),
      '[remote "origin"]\n\turl = https://github.com/Gwened/deep-diff-links.git\n',
    );
    const several = candidatesFromRecentEntries(
      [
        { kind: 'folder', fsPath: clone },
        { kind: 'folder', fsPath: other },
      ],
      'deep-diff-links',
      io,
    );
    assert.strictEqual(findOutcome(several).kind, 'many');

    const none = candidatesFromRecentEntries([{ kind: 'folder', fsPath: clone }], 'nope', io);
    assert.deepStrictEqual(findOutcome(none), { kind: 'none' });
  });

  it('picker with no matching work tree yields no candidates', () => {
    root = tmpDir();
    fs.mkdirSync(path.join(root, 'empty'));
    const named = discoverWorkTrees(root).map((t) => annotateNames(t, []));
    assert.strictEqual(matchingWorkTrees(named, 'deep-diff-links').length, 0);
  });

  it('workspace-file candidate labels the .code-workspace; nested child openUri is the parent', () => {
    const nested: RouteCandidate = {
      gitRoot: '/ws/AnyDiff/deep-diff-links',
      openUri: '/ws/AnyDiff',
    };
    assert.strictEqual(nested.openUri, '/ws/AnyDiff');
    const wsCand: RouteCandidate = {
      gitRoot: '/code/web',
      openUri: '/code/app.code-workspace',
      workspaceFileName: 'app.code-workspace',
    };
    assert.strictEqual(candidatePickLabel(wsCand), '/code/web (in app.code-workspace)');
    assert.match(confirmOpenMessage(wsCand), /app\.code-workspace/);
  });

  it('dedupes gitRoot+openUri and prefers a workspace-file candidate over the same folder', () => {
    const folder: RouteCandidate = { gitRoot: '/code/web', openUri: '/code/web' };
    const ws: RouteCandidate = {
      gitRoot: '/code/web',
      openUri: '/code/app.code-workspace',
      workspaceFileName: 'app.code-workspace',
    };
    const out = dedupeCandidates([folder, folder, ws]);
    assert.deepStrictEqual(out, [ws]);
  });

  it('parses Recents folders and workspace files; ignores other files', () => {
    const entries = recentWorkspaceEntries({
      files: [{ fileUri: { scheme: 'file', path: '/tmp/notes.md' } }],
      workspaces: [
        { folderUri: { scheme: 'file', fsPath: '/tmp/clone', path: '/tmp/clone' } },
        { workspace: { id: '1', configPath: { scheme: 'file', fsPath: '/tmp/app.code-workspace', path: '/tmp/app.code-workspace' } } },
        { folderUri: { scheme: 'vscode-remote', path: '/box/repo' } },
      ],
    });
    assert.deepStrictEqual(entries, [
      { kind: 'folder', fsPath: '/tmp/clone' },
      { kind: 'workspaceFile', fsPath: '/tmp/app.code-workspace' },
    ]);
  });

  it('skips an unreadable or invalid workspace file when flattening Recents', () => {
    const io = {
      discover: (_folder: string): DiscoveredWorkTree[] => {
        throw new Error('should not discover');
      },
      readText: () => {
        throw new Error('missing');
      },
      remotes: () => [],
    };
    assert.deepStrictEqual(
      candidatesFromRecentEntries([{ kind: 'workspaceFile', fsPath: '/nope.code-workspace' }], 'web', io),
      [],
    );
    const badJson = {
      discover: (): DiscoveredWorkTree[] => [],
      readText: () => '{not json',
      remotes: () => [],
    };
    assert.deepStrictEqual(
      candidatesFromRecentEntries([{ kind: 'workspaceFile', fsPath: '/bad.code-workspace' }], 'web', badJson),
      [],
    );
  });
});
