# tree-sitter-angular-html architecture

tree-sitter-angular-html turns an Angular component template into a concrete syntax tree. It covers plain HTML, interpolation, bindings, template references, structural directives, built-in control flow (`@if`, `@for`, `@switch`), deferrable views (`@defer`), `@let`, ICU messages, and the Angular expression language, and it ships highlight and injection queries with Node, Rust, Python, and Go bindings.

The design choice that shapes everything else is that the HTML layer is built in rather than extended from `tree-sitter-html`. Angular changes how text is lexed: `{{`, `@` followed by a letter, `}`, and a `{` that opens an ICU message are syntax. So a hand-written external scanner owns text, tag names, quoted attribute text and block braces, and the grammar rules around it are written from scratch. Only the scanner's open-element logic and the HTML node names come from `tree-sitter-html` (see [NOTICE](NOTICE)). The generated parser is committed so consumers never need the tree-sitter CLI.

The grammar owns syntax and nothing past it. It produces a tree and attaches no meaning to selectors, pipes or directives; compiling and type-checking a template stay with the Angular compiler. A template it cannot parse yields `ERROR` nodes rather than a best-effort tree. `ngNonBindable` content is not parsed yet.

## Major components

### [grammar.js](grammar.js) and [grammar/](grammar)

`grammar.js` declares the language, its extras and the external token list, and merges the rule modules. `html.js` holds documents, elements, attributes and text; `bindings.js` the binding forms, template references and structural-directive microsyntax; `control-flow.js` the blocks, `@defer` and `@let`; `expressions.js` the expression language and its precedence; `helpers.js` the shared list helpers. The order of `externals` mirrors the scanner's `TokenType` enum.

### [src/scanner.c](src/scanner.c)

The external scanner, adapted from `tree-sitter-html`. It keeps a stack of open elements to produce matching and implicit end tags and raw text, and pushes a marker at each block `{` and each ICU message `{` so an end tag cannot close an element outside the innermost block. It also decides whether a `{` opens an ICU message, by looking for a value, a comma, a message type and a second comma after it, and whether a line break inside an expression string continues the string, by looking ahead for the closing quote with no markup, brace or block start before it. Finally, it decides whether a `(` opens an arrow function's parameter list, by looking for identifiers and commas up to a `)` followed by `=>`; every other `(` is a parenthesis, so an unfinished list such as `(a, b` recovers inside its binding or interpolation instead of swallowing the rest of the template.

### [src/](src)

`parser.c`, `grammar.json` and `node-types.json` are generated from `grammar.js` by `tree-sitter generate` and committed, along with the vendored `tree_sitter/` headers.

### [queries/](queries)

`highlights.scm` and `injections.scm`, registered in [tree-sitter.json](tree-sitter.json) together with the file types `component.html` and `ng.html`.

### [bindings/node](bindings/node), [bindings/rust](bindings/rust), [bindings/python](bindings/python), and [bindings/go](bindings/go)

The Node addon (`binding.cc`, built by `binding.gyp`, with `index.js` and `index.d.ts`), the Rust crate (`lib.rs` and a `build.rs` that compiles the parser and scanner), the Python package `tree_sitter_angular_html` (a C extension, `binding.c`, built by `setup.py` and `pyproject.toml` as abi3 wheels for CPython 3.11 and later, with type stubs and tests under `bindings/python/tests`), and the Go package (`binding.go`, which compiles the parser and scanner through cgo, in the module declared by `go.mod`). Each exposes the language; Node, Rust, and Python also expose the two queries as `HIGHLIGHTS_QUERY` and `INJECTIONS_QUERY`. The npm package and the crate do not ship the Python or Go files.

### [test/](test) and [tools/](tools)

`test/corpus` asserts exact tree shapes, `test/highlight` asserts highlight captures, and `test/fixtures` holds whole templates that must parse with no `ERROR`, `MISSING` or zero-width nodes. `test/node-kinds.txt` snapshots the public node kinds. The `tools/` scripts run the fixture check and produce or check that snapshot. `tools/bench.mjs` measures parse throughput over several corpora (the test fixtures, text, script bodies, nesting, bindings, control-flow blocks, error recovery, and deep nesting) so a scanner change can be compared before and after.

## External systems and data flow

There are no runtime services. Template text goes to the scanner and parser, which produce a tree that consumers walk or query with the highlight and injection queries. Injections hand `<script>` content to a JavaScript grammar, `<style>` content and static `style` attributes to a CSS grammar, and HTML comments to the `comment` grammar; those grammars are supplied by the consuming editor or tool.

## Build, test, release, and deploy

The `Verify` workflow ([.github/workflows/verify.yml](.github/workflows/verify.yml)) runs on pull requests, pushes to `dev` and `main`, and manual dispatch. Its last job rolls everything up into one `Verify` status, which accepts only the skips the `changes` job planned.

The first job, `changes`, runs on every pull request. It scans the working tree and Git history for secrets with Gitleaks, using `--redact` so a finding never prints the secret into the log. It lints the workflow files with actionlint, checks that every YAML file parses, and runs the `tools/` script tests. It also checks that every version manifest that exists (`Cargo.toml`, `package.json`, `tree-sitter.json`, and `pyproject.toml`) carries one version, and decides which build jobs the change needs. The version check, the job plan, the package-contents check, and the final roll-up come from the shared composite actions in [alfpricot/tree-sitter-tools](https://github.com/alfpricot/tree-sitter-tools), called at its moving `v1` tag.

The build jobs regenerate the parser and fail on drift in the generated files or the node-kind snapshot. They compile the scanner with warnings as errors, lint, type-check, and format-check the JavaScript, and run the corpus, highlight and fixture checks. On the Rust and Go side they run `cargo fmt`, `clippy`, `cargo test`, and `go test ./bindings/go`, then check the crate and npm package contents. Some of the work runs only when a change calls for it:

- The parser is fuzzed when the scanner or `verify.yml` changes.
- The crate is built at its declared `rust-version` (1.85) when a path it builds from changes.
- The Node binding is built and tested on Linux, and on Windows too when the addon build or the C sources it compiles (including the regenerated `src/parser.c`) change, on every push to `main`, and on every manual run.
- `python-binding` builds the sdist, installs it with `tree-sitter~=0.25` and pytest, and runs `pytest bindings/python/tests` on Python 3.15, plus 3.11 when the wheel job is not running. On a pull request it runs when a path the Python package builds from changes: `bindings/python/`, `pyproject.toml`, `setup.py`, `src/`, `queries/`, `verify.yml`, or the fixture listed in `tree-sitter-tools.json`.
- `python-wheels` builds and tests the abi3 wheels with cibuildwheel on 64-bit Linux and Windows. It runs when `pyproject.toml`, `setup.py`, a C file under `bindings/python/`, `verify.yml`, or `release.yml` changes, and on every pull request into `main`.

A pull request that changes only docs, `NOTICE`, `CODEOWNERS`, or the Dependabot config skips the build jobs, as does a title or body edit when the last completed run for the same head passed. A draft pull request skips them too, and the final check fails until it is marked ready.

Dependabot proposes npm, Cargo, Go module, pip and GitHub Actions updates weekly against `dev`; the pip entry ignores `tree-sitter`, whose floor is raised by hand.

The `Gala release` workflow ([.github/workflows/gala-release.yml](.github/workflows/gala-release.yml)) runs [gala](https://github.com/alfpricot/gala) on pushes to `main` and on manual runs from `main`. From the Conventional Commits since the last `v*` tag, gala bumps the version in `Cargo.toml`, `package.json`, `tree-sitter.json`, and `pyproject.toml` and refreshes `package-lock.json`. It regenerates the parser, whose metadata embeds the `tree-sitter.json` version, writes `CHANGELOG.md`, then commits, tags, pushes, and fast-forwards `dev` to the release commit. The `[[goModule]]` entry in [.gala.toml](.gala.toml) makes gala refuse a major-version release unless the module path in `go.mod` has the matching `/v<major>` suffix. The job runs in the `release` environment. Checkout keeps no credential, and only the step that runs gala receives the `RELEASE_DEPLOY_KEY` deploy key, which it uses for the pushes.

`Gala release` then dispatches the `Release` workflow ([.github/workflows/release.yml](.github/workflows/release.yml)) for the new tag. `Release` re-verifies the tagged commit and builds:

- Node prebuilds for Linux and Windows with the locked `prebuildify`;
- the WASM grammar;
- Python wheels (64-bit Linux and Windows, abi3 for CPython 3.11 and later) and an sdist, in the `python-dist` job, for every tag that has `pyproject.toml` with `[tool.cibuildwheel]`.

It then publishes the crate to crates.io and the npm package to npm and GitHub Packages, and creates the GitHub Release with the WASM build and the node-kind snapshot attached. The `publish-pypi` job publishes the Python distributions to PyPI only when the repository variable `PUBLISH_PYPI` is `true`.

No registry publish runs unless both prebuilds succeeded, so a version never reaches crates.io alone. The shared `prebuild-check` action also fails the job if the tarball lacks either one, because a published version cannot be replaced. The crate, npm, and GitHub Packages publishes wait for the Python build, and while `PUBLISH_PYPI` is `true` they do not run unless it succeeded or the tag has no Python build, so no registry gets a version the others lack. The GitHub Release does not wait for PyPI. The release checks (tag resolution, package contents, npm versions, prebuilds) also come from tree-sitter-tools.

crates.io, npm, and PyPI are published through trusted publishing (OIDC) from jobs in the `publish` environment, so the repository stores no registry token. The PyPI publish uses `skip-existing`. Each registry names `release.yml` and the `publish` environment as the package's trusted publisher, so renaming either means updating every registry. GitHub Packages uses the job's `GITHUB_TOKEN`.

The `Cleanup stale caches` workflow ([.github/workflows/cache-cleanup.yml](.github/workflows/cache-cleanup.yml)) runs daily and deletes Actions caches belonging to closed pull requests and deleted branches. Nothing is deployed.

## Where things live

| Path | Holds |
| --- | --- |
| `grammar.js`, `grammar/` | Grammar source |
| `src/` | External scanner and the generated, committed parser |
| `queries/` | Highlight and injection queries |
| `bindings/` | Node addon, Rust crate, Python package, and Go package |
| `pyproject.toml`, `setup.py` | Python package metadata and build |
| `go.mod`, `go.sum` | Go module for `bindings/go` |
| `test/` | Corpus, highlight and fixture tests, node-kind snapshot |
| `tools/` | Fixture check, node-kind snapshot, the parse benchmark, and the old release scripts |
| `.github/` | `Verify`, `Gala release`, `Release`, and cache cleanup workflows, Dependabot and code owners |

The old release scripts are `tools/package-check.mjs`, `prebuild-check.mjs`, and `release-policy.mjs`. CI no longer runs them, but re-running the release of a tag cut before the move to the shared actions runs that tag's own `release.yml`, which reads them from `main`. Delete them once no such tag can need a re-run.
