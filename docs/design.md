# Design

This extension bundles the `nginx-conf` language server and formatter from
[nginx-conf-lang](https://github.com/tadams42/nginx-conf-lang) and adds what only an editor
extension can: the language contribution, a grammar, editor defaults, commands and a status bar.

What the server provides, and the decisions on its side this extension depends on, are in the
server repository's [vscode-integration.md][server-vscode]. Decision ids such as A15 refer to the
decision log in its [design README][server-decisions].

## Prior art and what to borrow

rust-analyzer's extension is the model for the parts that matter: platform-specific VSIX with a
bundled server, a `server.path` override, settings sent to the server, custom requests announced
through `experimental` capabilities, and a status bar item. Most of the rest (its many commands,
its debugger integration, its `cargo` integration) has no counterpart here.

`cargo fmt` is a weaker model. rustfmt runs as a separate process through rust-analyzer, which
here is the language server calling the formatter library directly (A9). So the extension starts
one binary, `nginx-conf lsp`. The same binary's `fmt` subcommand covers terminals, CI and
any hook a user wires up ([cli.md][server-cli]).

Existing nginx extensions (shanoor's `vscode-nginx`, `vscode-nginx-conf-hint`, the
`nginx-language-server` Python project) are worth reading for their file associations and
grammars, and as a list of what users already expect.

## What the extension contributes

### Language

```jsonc
"languages": [{
  "id": "nginx",                                   // A15: lowercase
  "aliases": ["Nginx", "nginx"],
  "filenames": ["nginx.conf", "mime.types", "fastcgi_params", "fastcgi.conf",
                "scgi_params", "uwsgi_params", "proxy_params"],
  "filenamePatterns": ["**/nginx/**/*.conf", "**/sites-available/*", "**/sites-enabled/*",
                       "**/conf.d/*.conf", "**/snippets/*.conf", "*.nginx", "*.nginxconf",
                       "**/nginx/**/*.template"],
  "configuration": "./language-configuration.json"
}]
```

Plain `*.conf` is not claimed: too many other formats use it. Users add their own
`files.associations`, and the README shows how.

The patterns still claim files of other tools: Apache keeps its sites in `sites-available/` and
`conf.d/`, and supervisor and fontconfig use `conf.d/` too. VS Code's patterns can't exclude them,
so the server tells them apart by their contents and leaves them alone: no diagnostics, formatting
or semantic tokens, and `nginx/status` reports `source: "foreign"` (A125 in the server's decision
log). The server's `nginx-conf check` copies `filenames` and `filenamePatterns` (`editor_claims` in
`crates/nginx-conf-lang/src/workspace.rs` of the server repository) to name the files no root
reaches, so a change here goes there too.

The `NGINX` (uppercase) id used by older grammar extensions is a different language to VS Code. If
one of them is installed, both may try to own the same files. Another extension that registers
`nginx` itself brings a second grammar, and often a second formatter. So on activation, and
whenever extensions change, the extension looks for other installed extensions that register a
language whose id is `nginx` in any case, and names them in a warning, once per extension: the ids
already named are kept in `globalState` (D108). A disabled extension isn't listed, so disabling
it is enough. The README tells users to uninstall the others too.

### Grammar

A TextMate grammar (`source.nginx`) for colouring before the server is running and in places the
server doesn't cover (diff views, hovers, Markdown code blocks).

- Keep it generic: any word at statement start is a directive name. Don't list directives in the
  grammar. The server's semantic tokens tell known from unknown names, and one list is easier to
  keep current than two.
- Embed Lua in `*_by_lua_block` bodies through `embeddedLanguages` (`"meta.embedded.block.lua":
"lua"`). VS Code ships a Lua grammar, so Lua bodies get highlighting with no extra work. That
  grammar matches `{` and `}` one at a time, so the body's end would be the first `}` of a Lua
  table: the nginx grammar nests braces itself around the included Lua grammar.
- Also register the grammar for `nginx` fenced code blocks in Markdown (injection grammar), since
  hover text from the server uses it.

### `language-configuration.json`

- line comment `#`
- brackets `{}` and auto-closing pairs `{}`, `""`, `''`
- `indentationRules`: increase after a line ending in `{`, decrease on a line starting with `}`
- `wordPattern` that includes `$` and `@` prefixes and `_`, so double-click, hover and completion
  see `$request_uri` and `@fallback` as one word

### Editor defaults

Through `configurationDefaults`, so typing matches what the formatter will produce. The
extension id is `tadams42.nginx-conf-lang`: the publisher of the author's other extension, and the
server repository's name.

```jsonc
"[nginx]": {
  "editor.tabSize": 4,
  "editor.insertSpaces": true,
  "editor.detectIndentation": false,
  "editor.rulers": [100],
  "editor.defaultFormatter": "tadams42.nginx-conf-lang"
}
```

These match the formatter's defaults, and an end-to-end test checks that they do. They are static,
so they stop matching once `format.*` is set, in the editor or in the project settings file: typing and the
ruler stay at 4 spaces and 100 columns while Format Document uses the settings. Users who change
`format.*` set `editor.tabSize`, `editor.insertSpaces` and `editor.rulers` under `[nginx]` too, and
the setting descriptions say so (A89 in the server decision log). Following the effective settings
per document would need the server to report them; that waits for dogfooding to show it matters.

### Commands

| command                      | calls                   | shows                                                                                                                                                         |
| ---------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Restart server               | -                       | -                                                                                                                                                             |
| Show syntax tree             | `nginx/syntaxTree`      | read-only virtual document, refreshed on edit                                                                                                                 |
| Show resolved configuration  | `nginx/resolvedConfig`  | virtual document (`nginx-resolved:` scheme). Ctrl+click on a `# --- from` marker opens the source                                                             |
| Simulate request…            | `nginx/simulateRequest` | input box for a URL (`https://host/path`), then jumps to the chosen `location` and prints the trace in an output channel. Later a webview with the full trace |
| Show roots and include graph | `nginx/roots`           | tree view in the explorer side bar                                                                                                                            |
| Reload workspace             | `nginx/reloadWorkspace` | -                                                                                                                                                             |

Built so far: "Restart server" and "Reload workspace". The rest wait for their custom requests in
the server. The extension checks `experimental` capabilities before enabling a command, so an
older server greys out commands it doesn't support instead of failing.

### Status bar

Fed by the `nginx/status` notification (D63), which the server sends for each open document. The
extension keeps the last one per document and shows the active nginx document's: the first root
and the context of the file's top level, `nginx: nginx.conf › server`. More roots add `+N`, a
file of table entries shows `map entries`, and an orphan shows `no root`, with a warning icon when
its context is inferred or unknown, not declared by a pragma or a template suffix (D105). The
tooltip lists the roots, where the context came from, and the settings file. A settings file
whose health isn't `ok` puts its icon in front and colours the item, with the server's message in
the tooltip.

For a file whose `source` is `foreign` (A125) the item says "not nginx configuration" and leaves
out the settings file's health, since the server ignores the file anyway (D107). Clicking it runs
"Change Language Mode" (`workbench.action.editor.changeLanguageMode`). Otherwise a click opens a
settings file that has problems, or else the first root (D106).

The design once also promised a warning for roots with unresolved includes and a spinner while
the workspace loads. `nginx/status` carries neither, so both wait for the server to report them.
A server without `nginx/status` sends nothing, and the item stays hidden.

### Settings

The extension exposes the server settings from [language-server.md][server-lsp] under
`nginx-conf-lang.*` and passes them through unchanged. Every project key that can also be set in
the project settings file (`nginx-conf-lang.toml` or `nginx-conf-lang.json`, A127) is declared
with a `null` default, so the server can tell "not set" from "set to the default" and let the
project file win (A38). The extension also contributes `jsonValidation` for
`nginx-conf-lang.json` and `.nginx-conf-lang.json` with the schema from the server repository: the
`nginx-conf-lang.schema.json` asset of the pinned release, bundled in the VSIX, so it works offline
and always matches the bundled server. The JSON file is JSONC, so the extension assigns it the
`jsonc` language, where comments aren't errors. For the TOML file it contributes
`tomlValidation`, which the Even Better TOML extension reads (D104). That one sends the URL to its
server as written, so it can't point into the VSIX: it names the
`nginx-conf-lang.toml.schema.json` asset of the pinned release, and a unit test keeps the version
in it equal to `serverVersion`. A `#:schema` comment in the file overrides it. A unit test checks that every key of the bundled
schema is declared, with the schema's ranges and values, so bumping the pinned server shows which
settings are new. Closed sets list `null` among their values (`"enum": ["space", "tab", null]`), or
the declared default would fail its own enum.

The formatter's options (`format.indentStyle`, `format.indentWidth` 1 to 8, `format.lineWidth` 40
to 320) are declared like the rest. For them the project settings file wins over the editor (A77), so the
extension's settings only apply where the project leaves a key unset. They reach the running
server without a restart. Its own settings:

| key                               | meaning                                       |
| --------------------------------- | --------------------------------------------- |
| `nginx-conf-lang.server.path`     | use this binary instead of the bundled one    |
| `nginx-conf-lang.server.extraEnv` | environment for the server (`NGINX_CONF_LOG`) |
| `nginx-conf-lang.trace.server`    | standard LSP trace setting                    |

Changing `server.path` or `server.extraEnv` restarts the server, since both are read when it
starts. The rest reach the running server through `workspace/configuration`.

## Packaging and publishing

`serverVersion` in `package.json` pins the server release. The scripts download its archive for a
target, check it against the release's `.sha256` file, and put the binary, its licence and notice
files and the settings schema into `server/`. Then `vsce package --target <target>` makes one VSIX
per target. An optional target missing from the server release (`win32-arm64`, A82) is skipped.
A VSIX without a binary for other platforms requires `server.path`.

The VSIX files are published to the VS Code Marketplace and to Open VSX, which serves VSCodium,
Cursor and Gitpod (A84 in the server decision log). CI packages every target on each push and keeps
them as a run artifact, and a `v*` tag creates a GitHub release with them attached. The first
version, 0.2.0, went to both registries by hand, from that release's files, because a trusted
publisher can only be registered for an extension that already exists. Later versions are published
by the release workflow.

Testing needs no release at all: unit tests (vitest) cover the target table, the server path, the
grammar (tokenized with `vscode-textmate`) and the manifest; end-to-end tests (`@vscode/test-cli`)
start VS Code with the extension and the bundled server, then format, hover and wait for a syntax
error.

The extension's `extensionKind` is `["workspace"]`, so on Remote-SSH, WSL and dev containers it runs
on the remote side, next to the files.

## Versioning between the two repositories

- The extension pins an exact server version (`serverVersion`) and bundles it. Users never mix versions unless they
  set `server.path`.
- The server reports its version in `InitializeResult.serverInfo`. With a custom `server.path`, the
  extension logs it and relies on `experimental` capabilities, not on version numbers.
- Custom request params and results are versioned by adding optional fields only. A breaking change
  gets a new method name (`nginx/simulateRequest2`), and the old one stays for a release.

[server-vscode]: https://github.com/tadams42/nginx-conf-lang/blob/main/docs/design/vscode-integration.md
[server-decisions]: https://github.com/tadams42/nginx-conf-lang/blob/main/docs/design/README.md
[server-cli]: https://github.com/tadams42/nginx-conf-lang/blob/main/docs/design/cli.md
[server-lsp]: https://github.com/tadams42/nginx-conf-lang/blob/main/docs/design/language-server.md
