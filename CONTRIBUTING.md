# Contributing to tree-sitter-angular-html

A tree-sitter grammar for Angular templates, with Node, Rust, Python, and Go bindings.

## Before you start

1. Branch from **`dev`**.
2. Read [ARCHITECTURE.md](ARCHITECTURE.md) for how the grammar, scanner and generated parser fit together.

## Local setup

```sh
npm ci --ignore-scripts
npm rebuild tree-sitter-cli
npx --no-install tree-sitter generate
cargo build
```

You need Node.js 26 (`.nvmrc`) and Rust 1.90 or newer. The crate itself builds with 1.85, its declared `rust-version`, but `cargo test` and `cargo clippy --all-targets` also build the `tree-sitter` dev-dependency, which needs 1.90. The exact tree-sitter CLI version is declared in `package.json` and resolved by `package-lock.json`; CI uses the same lockfile. `npm start` builds the WebAssembly parser and opens the tree-sitter playground. Go 1.26 or newer (with cgo) and Python 3.11 or newer are needed only when you touch the Go or Python bindings or the parser.

The generated parser (`src/parser.c`, `src/grammar.json`, `src/node-types.json`) is committed. Regenerate and commit its diff after every change under `grammar/` or to `grammar.js`. A failed generation leaves the prior parser in place, so confirm that generation succeeded before trusting a test run.

## Validation before a pull request

```sh
npx --no-install tree-sitter test
node tools/node-kinds.mjs --check
node tools/fixture-check.mjs
node --test tools/*.test.mjs
npm run lint
npm run format:check
cargo fmt --all --check
cargo clippy --workspace --all-targets --all-features -- -D warnings
cargo test --workspace
npm test
go test ./bindings/go
```

For the Python binding, in a virtual environment:

```sh
pip install . pytest "tree-sitter~=0.25"
pytest bindings/python/tests
```

`test/corpus/` holds per-construct tree assertions; `npx --no-install tree-sitter test -u --show-fields` rewrites their expected trees after a deliberate change (review the diff). `test/highlight/` holds highlight assertions. `test/fixtures/*.html` are whole templates checked for `ERROR`, `MISSING`, and zero-width nodes (see [test/fixtures/README.md](test/fixtures/README.md)).

`npm run lint` also type-checks `tools/` and `bindings/node/` with `tsc`. `npm test` needs a full `npm ci` so the native addon is built. Use `npm run format` to apply formatting; the generated parser under `src/` is excluded.

CI runs a few checks the list above doesn't:

- It regenerates the parser and fails if it differs from what is committed.
- It compiles `src/scanner.c` with `-Wall -Wextra -Wpedantic -Werror`.
- When the scanner changes, it fuzzes the parser with `npx --no-install tree-sitter fuzz`. The command exits 0 even when a case fails, so read its summary for `failed fuzzing` when you run it yourself.
- When a path the crate builds from changes, it builds the crate with Rust 1.85, its declared `rust-version`.
- It checks the crate and npm package contents with the shared `package-check` action from [alfpricot/tree-sitter-tools](https://github.com/alfpricot/tree-sitter-tools).

## Pull requests

- Open pull requests against **`dev`**; releases are cut when `dev` is promoted to `main`.
- Use a Conventional Commit title (`feat:`, `fix:`, `docs:`, `chore:`, `test:`, ...); CI rejects other titles.
- Regenerate and commit the parser and node-kind snapshot (`node tools/node-kinds.mjs > test/node-kinds.txt`) with any grammar change; CI rejects drift in either.
- Add a corpus case or extend a fixture for every newly supported construct.
- Keep node-kind renames for a breaking release: consumers match these names at runtime.
- Keep each pull request to one change, and link the issue it resolves in the body.

## Copied files

Some files are shared with the other `alfpricot/tree-sitter-*` grammar repositories and differ between them only in the grammar name. Each starts with a header naming the reference copy in [`tree-sitter-snowflake`](https://github.com/alfpricot/tree-sitter-snowflake): `.github/dependabot.yml`, `.oxfmtrc.json`, `.oxlintrc.json`, `.rustfmt.toml`. When you fix one of them, carry the same fix to the reference copy and the other grammar repositories, or say in the pull request why it does not apply there.

The workflows in `.github/workflows/`, the binding scaffolding under `bindings/`, `pyproject.toml`, and `setup.py` follow the same layout in every grammar without being identical, so a fix to a part they share is ported the same way. The release, package-content, version, and CI-plan checks are not copied: Verify and Release run them from the shared actions in [`alfpricot/tree-sitter-tools`](https://github.com/alfpricot/tree-sitter-tools), pinned at `@v1`, so a fix to those goes there.

## Releases

Releases are cut by gala from the Conventional Commit history when `dev` is promoted to `main`; do not bump versions or edit `CHANGELOG.md` by hand. `feat` commits bump the minor version, `fix`, `perf`, `refactor` and `revert` bump the patch version, and a `!` suffix or `BREAKING CHANGE:` footer bumps the major version. The version lives in `Cargo.toml`, `package.json`, `tree-sitter.json`, and `pyproject.toml`, and a release bumps all of them and regenerates the parser in the release commit. Publishing needs this repository setup:

- Two environments, `release` and `publish`.
- The `RELEASE_DEPLOY_KEY` secret in the `release` environment (not at repository level), with a matching write deploy key that is a bypass actor on the `main` and `dev` rulesets and the `v*` tag ruleset. The `Gala release` workflow runs in that environment and passes the key only to the step that runs gala.
- A trusted publisher on crates.io for `tree-sitter-angular-html` and on npm for `tree-sitter-angular-html`, each naming this repository, the workflow file `release.yml`, and the environment `publish`. The `Release` workflow exchanges the job's OIDC token for short-lived publish credentials, so the current workflow uses no `CARGO_REGISTRY_TOKEN` or `NPM_TOKEN` secret. Neither secret is set. The `release.yml` of every tag up to v1.1.0 reads both, so add them back before re-running one of those releases. GitHub Packages uses the workflow's own token.
- A pending trusted publisher on PyPI for `tree-sitter-angular-html`, naming this repository, the workflow `release.yml`, and the environment `publish`. PyPI accepts a pending publisher for a project that does not exist yet. Then set the repository variable `PUBLISH_PYPI` to `true`. Until it is `true`, the release builds the wheels and sdist but publishes nothing to PyPI.
- Go needs no setup: `go get` reads the module from the repository tags.
