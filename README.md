# Minotauris extension starter

A small Minotauris extension starter. It has a view, one MCP tool and one skill. There are no dependencies, no build step and no `npm install`.

The point is to show the whole contract in one place before you reach for a framework.

Most agent tools stop at a tool call. A Minotauris extension can also own a view and carry a skill. This is the smallest version of that.

## Launch

v0.1.0 is the first public release. The demo video shows the view and `hello_greet` running in the app: [minotauris-starter-hello-demo.mp4](https://github.com/RickyFFYT/minotauris-extension-starter/releases/download/v0.1.0/minotauris-starter-hello-demo.mp4).

Status: one run on one machine (macOS). It has not been tested on Windows, and no outside developer has used it yet. Launch post: [LinkedIn](https://www.linkedin.com/posts/cedrick-benjamin-94176028b_github-rickyffytminotauris-extension-starter-activity-7535070924140785664-g_oS).

## What is in the box

| Path | What it is |
|---|---|
| `manifest.json` | The extension manifest. Identity, process, view, permissions and one skill. |
| `package.json` | The private package file. `npm test` runs both checks. |
| `ui/index.html` | The view. A sandboxed document the host loads at `ext://com.example.hello`. |
| `ui/bridge.js` | The view side of the host bridge. About 140 lines, no dependencies. |
| `ui/view.js` | The view logic. Calls `hello_greet` and prints the result. |
| `server/main.cjs` | The extension process. An MCP server over stdio with one tool. |
| `skills/hello.md` | A skill. Markdown the agent reads when the job needs it. |
| `test/smoke.mjs` | A test that spawns the process and speaks MCP to it. |
| `test/manifest.mjs` | A test that checks the manifest fields and every authored path. |

## Try it without the app

The process is a normal MCP server. Run the checks:

```sh
npm test
```

`test/smoke.mjs` spawns the server and checks `initialize`, `tools/list` and `tools/call` over both framings the host accepts. `test/manifest.mjs` checks the manifest fields and every authored path. Neither needs the desktop app.

## Load it in the app

Copy this folder to the dev extensions directory and restart the app:

```sh
mkdir -p ~/Minotauris/extensions-dev/com.example.hello
rsync -a --exclude .git --exclude .github --exclude test ./ ~/Minotauris/extensions-dev/com.example.hello/
```

The folder name must equal the manifest `id`. A mismatch is refused; it is not guessed.

The app also ships built-in tools that scaffold and inspect an extension. In a task, the agent can call:

```text
extensions.create  { id: "com.example.notes", name: "Notes", template: "node" }
extensions.run     { extension: "com.example.notes" }
extensions.status  { extension: "com.example.notes" }
```

`extensions.create` writes into `~/Minotauris/extensions-dev/<id>/`. `extensions.status` is the debugging surface: it reports loaded extensions, rejected folders with the exact manifest error, process state, tools, skills and stderr.

## The manifest is the grant

A field the validator does not recognise is not a grant. The manifest above asks for two things:

- `runtime`: start `server/main.cjs` as a Node process over stdio.
- `capabilities.tools`: allow the process to expose tools.

It does not ask for the filesystem, the network or desktop control. An extension gets the access its manifest declares and no more.

The rules that matter:

- `id` is reverse-DNS, lowercase, two or more labels, no underscores. It is the `ext://` origin, the install key and the folder name.
- `version` is semver.
- Every authored path is relative and contained. No `..`, no backslash, no drive letter.
- Node and Python runtimes ship with the desktop app, so a Node extension needs no install step on the user's machine.
- WASM and native runtimes parse but are refused by this host. Do not build against them yet.

The validator in the SDK wins over prose. The public reference is <https://www.minotauris.app/docs/extensions>.

## The view bridge

The view is an iframe. It cannot read the app's storage or another extension's code. It talks to the host over `postMessage`:

1. The view posts `ext.ready` with `bridge: 1`.
2. The host answers `host.ready` with a nonce, a context object and theme tokens.
3. Every later request carries that nonce.
4. Tool calls go through `tools.call`.

`ui/bridge.js` implements that handshake and exposes `window.minotauris`. The SDK's `createExtensionBridgeClient` is the canonical client; `ui/bridge.js` is a no-build copy for this example. The host's CSP refuses inline script, so the view loads its scripts with `script src` tags.

The view was checked against the protocol in the public SDK docs. The repository's automated tests do not render it inside the desktop app; the manual run in the demo video does. If the handshake changes, update `ui/bridge.js` to match the SDK's client.

## The process

The host starts the process on stdio and speaks MCP. Two framings are in use:

- Newline-delimited JSON for `2026-07-28` servers.
- `Content-Length` in bytes for `2025-11-25` servers.

The host negotiates. `server/main.cjs` detects the framing on every message and answers in that framing, so a host can mix them. It returns `2026-07-28` or `2025-11-25` to match the request, and falls back to `2025-11-25` when the host asks for something else.

Two rules that break extensions silently:

- `stdout` is the wire. One stray `console.log` corrupts the stream. Log to `stderr`.
- A notification has no `id` and must not be answered.

### Run the server directly

The process is a normal MCP stdio server. Any MCP client can start it with an absolute path:

```json
{"mcpServers":{"hello":{"command":"node","args":["/absolute/path/to/minotauris-extension-starter/server/main.cjs"]}}}
```

The server negotiates `2026-07-28` or `2025-11-25` and detects Content-Length or newline framing, so the client does not need a framing option.

## Publish it

Publishing happens in the developer portal. You need a publisher profile with a support email and country, and you need to accept the developer agreement.

- The portal handles the listing fields, the package checksum and the manifest checks.
- The SDK docs describe the mechanical publishing checks. Confirm the exact review step in the portal, because the developer site also uses the word "review" in places.

The store is new. It launched with one first-party extension and has no outside publishers yet. That is the honest state, and it is the reason a starter exists.

## Before you publish

- Change `id` to your own reverse-DNS id and rename the folder to match. A mismatch is refused.
- Change `publisher.id`, `name`, `description` and `version`.
- Replace `hello_greet` and `skills/hello.md` with your own tool and instructions.
- Run `npm test`.
- Load it with `extensions.status` before you upload.

## Links

- Extension SDK: <https://www.minotauris.app/docs/extensions>
- Developer portal: <https://www.minotauris.app/developers/dashboard>
- Store: <https://www.minotauris.app/extensions>
- A full, real extension in the open: <https://github.com/RickyFFYT/PhotoNext_extension> (29 tools, a native C++ engine and a sidebar cockpit)

## License

MIT. Copy it, change the id, ship it.
