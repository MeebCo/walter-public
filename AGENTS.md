# Walter (`walter-public`): Guide for Coding Agents

This file documents how MCP clients and coding agents (Claude Code, Claude Desktop, Cursor, Codex, and custom scripts) drive a live 3D Meebit agent body via `mcp.mjs` or localhost HTTP.

## 1. Connect via Zero-Dependency MCP Server

```bash
npm run open                 # start the stage and open it in a browser tab
npm run connect              # add Walter to Claude Code, Claude Desktop, Cursor and Codex
```

`connect` previews every change, asks first, and backs up settings files. Run by an agent with no terminal prompt, it only previews unless you pass `--yes`, so show the user the preview before doing that. Useful flags: `--claude-code`, `--claude-desktop`, `--cursor`, `--codex`, `--dry-run`, `--print`, `--autostart`.

By hand, for Claude Code:

```bash
claude mcp add -s user meebit -- node /absolute/path/to/walter-public/mcp.mjs
```

For other clients:

```json
{
  "mcpServers": {
    "meebit": {
      "command": "node",
      "args": ["/absolute/path/to/walter-public/mcp.mjs"]
    }
  }
}
```

`mcp.mjs` finds the running stage by itself, on any port. Set `MEEBIT_URL` only to use a fixed address. If the stage is off, tools return the exact command to start it. With `--autostart` (or `WALTER_AUTOSTART=1`), the first tool call starts the stage and opens the browser, and the stage closes when the MCP session ends.

If something does not work, run `node cli.mjs doctor --json`.

## 2. Exposed MCP Tools

| Tool | Purpose |
|---|---|
| `meebit_speak` | Default voice-first reply: speak aloud (1 to 960 chars, plain speech, no markdown/URLs) with optional gesture, mood, and 3D monitor visual. |
| `meebit_act` | Run up to 8 stage moves (`walk`, `run`, `face`, gestures, beacon toggle, `speak`) or save a bell reaction rule (`onBell: true`). |
| `meebit_visual` | Render a `bar`, `line`, `donut`, `table`, or `flow` visual on the 3D studio monitor behind the Meebit, or `clear` it. |
| `meebit_observe` | Read live viewers, active Meebit ID, available Meebits, stage position, facing, beacon state, watchers, and last action. |
| `meebit_switch` | Switch to a bundled Meebit (`5061`, `8614`, `8473`, `14155`) or a locally loaded holder Meebit (`1` to `20000`). |
| `meebit_stop` | Immediately stop current speech and queued stage moves. |

## 3. Direct HTTP Stage API

- `POST http://127.0.0.1:8799/act`: `{"onBell":false,"moves":["wave","speak"],"line":"Hello","delivery":"moving"}`
- `GET http://127.0.0.1:8799/observe`: latest stage state
- `POST http://127.0.0.1:8799/event`: live alert banner and spoken notification
- `GET http://127.0.0.1:8799/health`: `{"app":"walter","viewers":1}`; `viewers` must be exactly 1 for `/act`

The default port is 8799. If it was busy, Walter prints the address it used instead. Small working scripts: `examples/stage.mjs` and `examples/stage.py`.

## 4. Extending Motions or Worlds

Do not hand-keyframe or procedurally invent full-body Meebit skeletal animation from scratch. For additional official motions, Blender/Unreal importers, batch GLB baking, and Three.js/Godot/Unity integration, use **[`MeebCo/meebits-kit`](https://github.com/MeebCo/meebits-kit)** (122 official MIT-licensed motions).

## 5. Verification

```bash
npm test       # offline unit tests (zero network, zero API keys)
npm run smoke  # local HTTP smoke check against server.mjs
```

Keep Walter bound to localhost (`127.0.0.1`). Do not expose the unauthenticated loopback API to the public internet.
