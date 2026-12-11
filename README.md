# tree-sitter-angular-html

[![Verify](https://github.com/alfpricot/tree-sitter-angular-html/actions/workflows/verify.yml/badge.svg?branch=dev)](https://github.com/alfpricot/tree-sitter-angular-html/actions/workflows/verify.yml)
[![npm](https://img.shields.io/npm/v/tree-sitter-angular-html)](https://www.npmjs.com/package/tree-sitter-angular-html)
[![crates.io](https://img.shields.io/crates/v/tree-sitter-angular-html)](https://crates.io/crates/tree-sitter-angular-html)
[![PyPI](https://img.shields.io/pypi/v/tree-sitter-angular-html)](https://pypi.org/project/tree-sitter-angular-html/)

A [tree-sitter](https://tree-sitter.github.io/tree-sitter/) grammar for Angular component templates: `*.component.html` files and the contents of inline `template:` strings. The HTML layer is built in rather than extended from `tree-sitter-html`, because Angular changes how HTML text is lexed: `{{`, `@` followed by a letter, and `}` are syntax, not text. HTML node names follow `tree-sitter-html` (`element`, `start_tag`, `attribute`, `quoted_attribute_value`, ...) so existing HTML queries mostly carry over. A template the grammar cannot parse produces `ERROR` nodes, never a permissive best-effort tree.

## Installation

```sh
npm install tree-sitter-angular-html
cargo add tree-sitter-angular-html
go get github.com/alfpricot/tree-sitter-angular-html@latest
pip install tree-sitter-angular-html
```

The Go command works from the first release tag that contains `go.mod`, since Go reads modules straight from the repository tags. The Python package is published to PyPI from the first release with PyPI publishing enabled; until then, install it from a checkout with `pip install .`.

The generated parser (`src/parser.c`, `src/grammar.json`, `src/node-types.json`) is committed, so consumers build the C parser without the tree-sitter CLI. `src/scanner.c` must be compiled with it: it tracks open elements and block braces, and lexes text, tag names and quoted attribute text. The C symbol is `tree_sitter_angular_html`, so this grammar links alongside grammars that export `tree_sitter_html` or `tree_sitter_angular`.

### Requirements

- Node.js 24 or newer for the Node binding. The npm package ships prebuilt addons for 64-bit Linux and Windows; anywhere else, the install compiles the addon and needs a C/C++ toolchain.
- Rust 1.85 or newer, edition 2024, for the Rust crate.
- Python 3.11 or newer for the Python package.
- Go 1.26 or newer and cgo (a C compiler) for the Go module.

## Usage

Parse a template from Node:

```js
import Parser from 'tree-sitter';
import angularHtml from 'tree-sitter-angular-html';

const parser = new Parser();
parser.setLanguage(angularHtml);
const tree = parser.parse('@if (user) { <p>{{ user.name }}</p> }');
```

From Python:

```python
import tree_sitter_angular_html as grammar
from tree_sitter import Language, Parser

parser = Parser(Language(grammar.language()))
tree = parser.parse(b"@if (user) { <p>{{ user.name }}</p> }")
```

From Go:

```go
import (
	tree_sitter "github.com/tree-sitter/go-tree-sitter"
	tree_sitter_angular_html "github.com/alfpricot/tree-sitter-angular-html/bindings/go"
)

parser := tree_sitter.NewParser()
defer parser.Close()
parser.SetLanguage(tree_sitter.NewLanguage(tree_sitter_angular_html.Language()))
```

Or from Rust:

```rust
let mut parser = tree_sitter::Parser::new();
parser
    .set_language(&tree_sitter_angular_html::LANGUAGE.into())
    .expect("Error loading Angular HTML parser");
let tree = parser.parse("@if (user) { <p>{{ user.name }}</p> }", None).unwrap();
```

### What it parses

- **HTML**: elements, void and self-closing elements, implicit end tags (`<li>`, `<p>`, `<td>`, `<option>`, ...), `<script>`/`<style>` raw text, comments, doctype, entities.
- **Interpolation**: `{{ expr }}` in text and inside plain attribute values (`title="Hi {{ name }}"`).
- **Bindings**: `[prop]`, `[attr.x]`, `[class.x]`, `[style.x.px]`, `(event)`, `(keydown.enter)`, `(window:resize)`, `[(ngModel)]`, `[@trigger]`, `@trigger`, and the prefixed `bind-`/`on-`/`bindon-` spellings.
- **Template references and inputs**: `#ref`, `#ref="ngForm"`, `ref-x`, `let-x`.
- **Structural directives**: full microsyntax (`*ngIf="obs$ | async as v; else tpl"`, `*ngFor="let x of xs; trackBy: fn; let i = index"`, `index as i`).
- **Control flow**: `@if`/`@else if`/`@else` (with `; as alias`), `@for` with `track`, context variables and `@empty`, `@switch`/`@case`/`@default`.
- **Deferrable views**: `@defer` with `on`/`when`/`prefetch`/`hydrate` triggers, `@placeholder`, `@loading`, `@error`.
- **`@let`** declarations.
- **Expressions**: the Angular expression language with Angular's own precedence. That includes safe navigation, non-null assertions, `typeof`/`void`/`in`, `??`, `**`, template literals, pipes with arguments, and assignments and compound assignments in event handlers. Arrow functions take an expression body (`v => v + 1`, `(a, b) => a + b`, `() => 0`); a body that starts with an object literal is accepted although Angular rejects it. `@for` requires exactly one `track` clause, and object literal keys are identifiers or strings, as in Angular.
- **Entity-encoded operators**: HTML-escaping tools write `&&`, `<`, `>`, `<=`, `>=`, `&&=` and `=>` as `&amp;&amp;`, `&lt;`, `&gt;`, `&lt;=`, `&gt;=`, `&amp;&amp;=` and `=&gt;`, and the grammar accepts those spellings. It also accepts them in block parameters and `@let`, where Angular does not decode them.
- **Multi-line strings**: a string literal may continue across line breaks, as when a formatter wraps a long message. The string has to close on a later line, and none of its later lines may hold an unescaped `<`, `>`, `{`, `}` or quote of the other kind, or start with `@`. Otherwise the string ends in an error at the line break, so a stray quote does not swallow the markup, blocks and interpolations after it.
- **ICU messages**: `{count, plural, =0 {none} other {many}}`, `select` and `selectordinal`, as `icu_expression` nodes with `icu_type`, `icu_case` and `icu_selector` children. Case bodies are ordinary content (text, elements, interpolations, nested messages). A `{` that does not start a message stays text, but it ends the text before it, so `a { b` is three text nodes.

Not covered yet: `ngNonBindable` content.

Like the Angular compiler, the grammar treats an unescaped `@` followed by a letter, or a `}` outside a block, as an error; write `&#64;` and `&#125;` for the literal characters.

### Example

```html
@for (item of items; track item.id) {
  <li [class.done]="item.done" (click)="toggle(item)">{{ item.title | titlecase }}</li>
} @empty {
  <li>Nothing to do</li>
}
```

```text
(document
  (for_block
    item: (identifier)
    collection: (identifier)
    (for_track value: (member_expression ...))
    body: (block
      (element
        (start_tag (tag_name)
          (property_binding name: (binding_name) value: (member_expression ...))
          (event_binding name: (binding_name) handler: (call_expression ...)))
        (interpolation expression: (pipe_expression value: (member_expression ...) name: (pipe_name)))
        (end_tag (tag_name))))
    (empty_block body: (block ...))))
```

### Queries

- `queries/highlights.scm`: tags, bindings, control-flow keywords, pipes and expressions.
- `queries/injections.scm`: JavaScript in `<script>`, CSS in `<style>` and in a static `style="..."` attribute, and the `comment` grammar in HTML comments.

The Node binding exposes them as `HIGHLIGHTS_QUERY`/`INJECTIONS_QUERY`; the Rust crate as the `HIGHLIGHTS_QUERY`/`INJECTIONS_QUERY` constants; the Python module has the same two attributes. The optional extra `core` (`pip install "tree-sitter-angular-html[core]"`) pulls in `tree-sitter~=0.25`.

## How to contribute

Branch from `dev`, change the grammar under `grammar/` or in `grammar.js`, regenerate the parser, and run the checks. CI regenerates the parser and rejects drift in the generated files and the node-kind snapshot, and requires a Conventional Commit pull request title. Build steps, the full validation list, and pull request rules are in [CONTRIBUTING.md](CONTRIBUTING.md); the design is in [ARCHITECTURE.md](ARCHITECTURE.md).

## License

MIT. See [LICENSE](LICENSE); [NOTICE](NOTICE) credits the `tree-sitter-html` scanner this one adapts.
