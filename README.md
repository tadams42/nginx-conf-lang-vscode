# nginx-conf-lang-vscode

[![VS Code Marketplace](https://vsmarketplacebadges.dev/version/tadams42.nginx-conf-lang.svg?label=VS%20Code%20Marketplace)](https://marketplace.visualstudio.com/items?itemName=tadams42.nginx-conf-lang)
[![Open VSX](https://img.shields.io/open-vsx/v/tadams42/nginx-conf-lang?label=Open%20VSX)](https://open-vsx.org/extension/tadams42/nginx-conf-lang)

VS Code extension for nginx configuration files, built on the `nginx-conf` language server and
formatter from [nginx-conf-lang](https://github.com/tadams42/nginx-conf-lang). The server binary is
bundled, so there is nothing else to install.

- syntax highlighting, with Lua highlighted inside `*_by_lua_block` bodies
- formatting (Format Document), syntax errors, hover documentation, directive completion, outline
  and folding, all from the language server
- validation of `.nginx-conf-lang.toml` project settings files, with the Even Better TOML
  extension installed

Design: [docs/design.md](docs/design.md).

## Installing

Install "nginx-conf-lang" from the Extensions view, or from the
[VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=tadams42.nginx-conf-lang).
VSCodium, Cursor and other editors that use
[Open VSX](https://open-vsx.org/extension/tadams42/nginx-conf-lang) get the same extension from
there. Each platform gets a build with its own server binary.

Over Remote-SSH, WSL or in a dev container the extension runs on the remote side, next to the
files, so install it in the remote window.

Every [GitHub release](https://github.com/tadams42/nginx-conf-lang-vscode/releases) also carries one
VSIX per platform (`linux-x64`, `darwin-arm64`, `win32-x64`, ...), for installing by hand with
"Extensions: Install from VSIX..." or `code --install-extension <file>.vsix`.

Uninstall other nginx extensions first. Ones that register an `NGINX` language (uppercase), or a
second `nginx` one, compete with this one for the same files. The extension names any it finds,
once each.

### Files it claims

`nginx.conf`, `mime.types`, the `*_params` files, `*.conf` under an `nginx` directory or
`conf.d`, files in `sites-available` and `sites-enabled`, `*.nginx`, `*.nginxconf`, and
`*.template` under an `nginx` directory. Plain `*.conf` is used by too many other formats to be
claimed. Add your own in `settings.json`:

```jsonc
"files.associations": {
  "**/deploy/proxy/*.conf": "nginx"
}
```

## Settings

| setting                           | meaning                                                           |
| --------------------------------- | ----------------------------------------------------------------- |
| `nginx-conf-lang.server.path`     | an `nginx-conf` binary to use instead of the bundled one          |
| `nginx-conf-lang.server.extraEnv` | environment for the server, such as `{"NGINX_CONF_LOG": "debug"}` |
| `nginx-conf-lang.trace.server`    | log the LSP messages to the `nginx-conf` output channel           |

The other `nginx-conf-lang.*` settings are the server's own, described in the settings UI. The
same keys can be set per project in a `.nginx-conf-lang.toml` (keys in kebab-case), which wins
over the editor settings. A file covers the directory it is in and everything below it, down to the
next `.nginx-conf-lang.toml`, so a repository holding several servers' configurations can give each
its own.

The command "nginx-conf: Restart server" restarts the server, for example after rebuilding the
binary `server.path` points at. Changing `server.path` or `server.extraEnv` restarts it too.
"nginx-conf: Reload workspace" reads every file and scans every folder again, for changes made
outside the editor that it missed.

## Status bar

For the active nginx file, the status bar shows the root config that includes it and the context
its top level is in: `nginx: nginx.conf › server`. A file no root includes shows `no root`, with a
warning icon when its context is only a guess. Clicking the item opens the root.

The patterns above also catch other tools' files, such as Apache's sites in `sites-available/`.
The server tells them by their contents and leaves them alone, and the status bar says "not nginx
configuration". Click it to pick another language for the file.

A project settings file with an error or ignored keys shows its icon in the item. Click it to open
the file.

## Development

Building, testing, trying a change in your own VS Code, updating the bundled server, releasing and
publishing: [docs/development_notes.md](docs/development_notes.md).
