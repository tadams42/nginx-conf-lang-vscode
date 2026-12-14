# nginx-conf-lang-vscode

VS Code extension for nginx configuration files, built on the `nginx-conf` language server and
formatter from [nginx-conf-lang](https://github.com/tadams42/nginx-conf-lang). The server binary is
bundled, so there is nothing else to install.

- syntax highlighting, with Lua highlighted inside `*_by_lua_block` bodies
- formatting (Format Document), syntax errors, hover documentation, directive completion, outline
  and folding, all from the language server
- validation of `nginx-conf-lang.json` project settings files, and of `nginx-conf-lang.toml` ones
  with the Even Better TOML extension installed

Design: [docs/design.md](docs/design.md).

## Installing

The extension is not on the VS Code Marketplace or Open VSX yet. Each
[GitHub release](https://github.com/tadams42/nginx-conf-lang-vscode/releases) carries one VSIX per
platform. Download the one for yours (`linux-x64`, `darwin-arm64`, `win32-x64`, ...) and run:

```sh
code --install-extension nginx-conf-lang-0.0.1-linux-x64.vsix
```

Or use "Extensions: Install from VSIX..." in the command palette. Over Remote-SSH, WSL or in a dev
container the extension runs on the remote side, so install the VSIX for the remote machine's
platform from a remote window.

Uninstall other nginx extensions first. Ones that register an `NGINX` language (uppercase)
compete with this one for the same files.

### Files it claims

`nginx.conf`, `mime.types`, the `*_params` files, `*.conf` under an `nginx` directory or
`conf.d`, files in `sites-available` and `sites-enabled`, `*.nginx` and `*.nginxconf`. Plain
`*.conf` is used by too many other formats to be claimed. Add your own in `settings.json`:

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
same keys can be set per project in an `nginx-conf-lang.toml` (keys in kebab-case) or
`nginx-conf-lang.json` at the top of the workspace folder, which wins over the editor settings.

The command "nginx-conf: Restart server" restarts the server, for example after rebuilding the
binary `server.path` points at. Changing `server.path` or `server.extraEnv` restarts it too.

## Development

Building, testing, trying a change in your own VS Code, updating the bundled server, releasing and
publishing: [docs/development_notes.md](docs/development_notes.md).
