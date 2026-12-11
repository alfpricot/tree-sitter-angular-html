import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import {
  canSkipEditedBuild,
  changedPaths,
  docsOnly,
  needsRustFloor,
  needsScannerFuzz,
  needsWindowsBinding,
  verifyResults,
  versionsAgree,
} from './ci-policy.mjs';

test('Node packaging changes receive Windows binding verification before merge', () => {
  for (const path of [
    'bindings/node/index.js',
    'bindings/node/index.d.ts',
    'binding.gyp',
    'package.json',
    'package-lock.json',
    'src/scanner.c',
    'src/tree_sitter/parser.h',
    '.gitattributes',
    '.nvmrc',
    '.github/workflows/verify.yml',
  ])
    assert(needsWindowsBinding([path]));
  assert(!needsWindowsBinding(['README.md', 'grammar.js', 'Cargo.toml']));
  assert(needsWindowsBinding(['grammar.js', 'src/parser.c']));
});

test('renames include the removed source path when classifying prose', () => {
  const files = changedPaths('base', 'head', (command, args) => {
    assert.equal(command, 'git');
    assert.deepEqual(args, ['diff', '--no-renames', '--name-only', '-z', 'base...head']);
    return 'docs/grammar.md\0grammar.js\0';
  });
  assert(!docsOnly(files));
});

test('only explicit prose and metadata paths skip builds', () => {
  assert(docsOnly(['README.md', 'docs/RELEASING.md']));
  assert(docsOnly(['NOTICE', '.github/CODEOWNERS', '.github/dependabot.yml']));
  for (const files of [
    [],
    ['grammar.js'],
    ['README.md', 'package.json'],
    ['bindings/rust/README.md'],
    ['test/fixtures/README.md'],
    ['.github/workflows/verify.yml'],
    ['LICENSE'],
    ['.editorconfig'],
    ['.gitattributes'],
    ['NOTICE', 'binding.gyp'],
  ])
    assert(!docsOnly(files));
});

test('the Rust floor build runs only for paths a crate builds from', () => {
  for (const path of [
    'grammar.js',
    'grammar/html.js',
    'src/parser.c',
    'queries/highlights.scm',
    'Cargo.toml',
    'bindings/rust/lib.rs',
    '.github/workflows/verify.yml',
  ])
    assert(needsRustFloor([path]), path);
  assert(
    !needsRustFloor(['tools/ci-policy.mjs', 'bindings/node/index.js', 'package.json', 'README.md']),
  );
});

test('the scanner is fuzzed when it or the fuzz step changes', () => {
  assert(needsScannerFuzz(['src/scanner.c']));
  assert(needsScannerFuzz(['.github/workflows/verify.yml']));
  assert(!needsScannerFuzz(['src/parser.c', 'grammar.js']));
});

function results(build = 'true', event = 'pull_request', rust = build) {
  const jobs = ['changes', 'verify', 'msrv', 'node-binding', 'pr-title'];
  return Object.fromEntries(
    jobs.map((job) => [
      job,
      {
        result:
          (job === 'pr-title' && event !== 'pull_request') ||
          (['verify', 'msrv', 'node-binding'].includes(job) && build === 'false') ||
          (job === 'msrv' && rust === 'false')
            ? 'skipped'
            : 'success',
        ...(job === 'changes' ? { outputs: { build, rust } } : {}),
      },
    ]),
  );
}

test('aggregate accepts only deliberate skips', () => {
  for (const event of ['pull_request', 'push', 'workflow_dispatch']) {
    for (const [build, rust] of [
      ['true', 'true'],
      ['true', 'false'],
      ['false', 'false'],
    ]) {
      const valid = results(build, event, rust);
      verifyResults(valid, event, false);
      assert.throws(() => verifyResults(valid, event, true));
      for (const job of Object.keys(valid)) {
        for (const result of ['failure', 'cancelled', 'skipped']) {
          if (valid[job].result === result) continue;
          assert.throws(() =>
            verifyResults({ ...valid, [job]: { ...valid[job], result } }, event, false),
          );
        }
      }
    }
  }
});

test('canSkipEditedBuild only skips a title/body edit whose prior run already verified this head SHA', () => {
  assert(canSkipEditedBuild({ action: 'edited', changes: {} }, true));
  assert(
    !canSkipEditedBuild({ action: 'edited', changes: {} }, false),
    'must not skip when the prior run for this SHA did not succeed or does not exist',
  );
  assert(
    !canSkipEditedBuild({ action: 'edited', changes: { base: { from: 'main' } } }, true),
    'a base-branch retarget always needs a full run',
  );
  assert(
    !canSkipEditedBuild({ action: 'synchronize', changes: {} }, true),
    'only an edited action is eligible at all',
  );
});

const PYPROJECT = '[project]\nversion = "0.1.1"\n';

test('versionsAgree passes when every manifest matches', () => {
  versionsAgree(
    '[package]\nversion = "0.1.1"\n',
    '{"version":"0.1.1"}',
    '{"metadata":{"version":"0.1.1"}}',
    PYPROJECT,
  );
});

test('versionsAgree rejects a package.json or tree-sitter.json version drift', () => {
  assert.throws(() =>
    versionsAgree(
      '[package]\nversion = "0.1.1"\n',
      '{"version":"0.1.0"}',
      '{"metadata":{"version":"0.1.1"}}',
      PYPROJECT,
    ),
  );
  assert.throws(() =>
    versionsAgree(
      '[package]\nversion = "0.1.1"\n',
      '{"version":"0.1.1"}',
      '{"metadata":{"version":"0.1.0"}}',
      PYPROJECT,
    ),
  );
  assert.throws(
    () =>
      versionsAgree(
        '[package]\nversion = "0.1.1"\n',
        '{"version":"0.1.1"}',
        '{"metadata":{"version":"0.1.1"}}',
        '[project]\nversion = "0.1.0"\n',
      ),
    /pyproject\.toml/,
  );
});

test('versionsAgree reads the [package] and [project] versions, not the first version key', () => {
  versionsAgree(
    '[workspace.package]\nversion = "9.9.9"\n\n[package]\nversion = "0.1.1"\n',
    '{"version":"0.1.1"}',
    '{"metadata":{"version":"0.1.1"}}',
    '[tool.other]\nversion = "9.9.9"\n\n[project]\nversion = "0.1.1"\n',
  );
  assert.throws(
    () =>
      versionsAgree(
        '[workspace.package]\nversion = "0.1.1"\n',
        '{"version":"0.1.1"}',
        '{"metadata":{"version":"0.1.1"}}',
      ),
    /no \[package\] version/,
  );
});

test('versionsAgree skips the Python check for a tree without pyproject.toml', () => {
  versionsAgree(
    '[package]\nversion = "0.1.1"\n',
    '{"version":"0.1.1"}',
    '{"metadata":{"version":"0.1.1"}}',
  );
});

test('every version file agrees on the current version', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const pyproject = join(root, 'pyproject.toml');
  versionsAgree(
    readFileSync(join(root, 'Cargo.toml'), 'utf8'),
    readFileSync(join(root, 'package.json'), 'utf8'),
    readFileSync(join(root, 'tree-sitter.json'), 'utf8'),
    existsSync(pyproject) ? readFileSync(pyproject, 'utf8') : undefined,
  );
});
