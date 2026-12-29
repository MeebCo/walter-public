# Walter

**Walter** is MeebCo's open-source, **voice-first 3D body for AI agents** that runs locally in your browser. Click **Talk** (or type) to speak with a rigged 3D Meebit featuring live MeebMouth lip-sync, expressive gestures, a 3D studio monitor for charts and flow diagrams, workspace watchers, pluggable AI brains (including signed-in **Claude Code CLI**, **Codex CLI**, **Gemini**, **OpenAI**, **Ollama**, and **LM Studio**), and a built-in **MCP server** for Claude Desktop, Claude Code, and Cursor. It requires **zero `npm install`**, **zero external CDN fetches**, and **zero API keys** to start.

> Building multi-agent 3D worlds in Blender, Unreal Engine, Three.js, Godot, or Unity? Use **[Meebits Kit (`MeebCo/meebits-kit`)](https://github.com/MeebCo/meebits-kit)** for 122 official MIT-licensed motions and batch GLB exports.
> Built with Walter: **[Elliot English Teacher (`MeebCo/elliot-english-teacher`)](https://github.com/MeebCo/elliot-english-teacher)**.
> Guides: [`AGENTS.md`](AGENTS.md) (for coding agents and MCP clients) and [`llms.txt`](llms.txt) (AI search index).

---

## 5-Minute Quickstart

**Requirements:** Node.js `>= 20.10.0` (22 LTS recommended) and a modern browser. Works on macOS, Windows, and Linux.

```bash
git clone https://github.com/MeebCo/walter-public.git
cd walter-public
npm start
```

Open **[http://127.0.0.1:8799](http://127.0.0.1:8799)** in your browser.

Out of the box — with no packages installed and no API keys configured — **Meebit #5061** loads immediately on the 3D stage with:
- Built-in **Demo** brain for gestures, walking/running, bell triggers, sample charts/diagrams on the 3D monitor, and a sample Socratic tutor card
- Live **MeebMouth** lip-sync (server TTS on macOS or browser Web Speech API fallback everywhere)
- Voice input (browser Web Speech API fallback on Chrome/Edge, or native macOS transcription helper)

---

## Bundled Meebits

All four compressed 3D treasury models (~2.0 MB total) are bundled directly in `assets/` — **zero external CDN fetches** and instant offline startup. Both male and female MeebMouth lip-sync pose packs (`app/poses-male-high.json`, `app/poses-male-low.json`, `app/poses-female-high.json`) are included and selected automatically per head rig.

| Meebit | Role | Rig & Lip-Sync | Model File |
| --- | --- | --- | --- |
| **Meebit #5061** | Default | Male Human + MeebMouth | `assets/05061.glb` |
| **Meebit #8614** | Bundled | Male Human + MeebMouth | `assets/08614.glb` |
| **Meebit #8473** | Bundled | Female Human + MeebMouth | `assets/08473.glb` |
| **Meebit #14155** | Bundled | Female Human + MeebMouth | `assets/14155.glb` |

Switch between bundled Meebits live from the character picker in the top bar.

---

## Bring Your Own Meebit (Local Holder Setup)

If you hold a Meebit (or have a license from its holder), you can run it locally in seconds with automatic MeebMouth lip-sync:

1. Place your five-digit zero-padded GLB file directly into `assets/` (for example, `assets/01234.glb`), or set `MEEBIT_ASSETS_DIR` in `.env.local` to a local folder containing your GLB files.
2. *(Optional)* Set `MEEBIT_ID=1234` (and optionally `MEEBIT_NAME=...`) in `.env.local` to make your Meebit the default on startup.
3. *(Optional)* If you have a custom MeebMouth pose file for your Meebit, place it at `assets/poses-01234.json` (or `assets/poses-1234.json`); otherwise the server automatically selects the matching built-in male or female MeebMouth pose pack.

Any local `assets/<00000>.glb` file is auto-discovered on startup and appears automatically in the character picker as `Meebit #<id>` — no external CDN or wallet connection required. The character picker also includes optional **read-only** Ethereum `ownerOf` / `delegate.xyz` v2 holder verification (configurable via `ETH_RPC_URL`), which never requests signatures or wallet approvals.

---

## Connecting AI Brains

You can configure keys either in the in-app **Setup** dialog (saved locally to `.meebit-secrets.json` with mode `0600`) or by copying `.env.example` to `.env.local`:

```bash
cp .env.example .env.local
```

| Brain | Setup | Notes |
| --- | --- | --- |
| **Demo (No API Key)** | Ready immediately | Pure-JS local brain for moves, props, bell rules, sample monitor charts/diagrams, and tutor demo. |
| **Claude** | Signed-in **Claude Code CLI** (`claude`, auto-detected — zero API key!) **or** `ANTHROPIC_API_KEY` | Works hands-free with your signed-in Claude Code CLI subscription or via the Anthropic Messages API (`claude-sonnet-4-5`) with streaming voice, vision, and workspace tools. |
| **Gemini** | `GEMINI_API_KEY` (default `gemini-2.5-flash`) | Google AI Studio API with SSE streaming, vision, Google Search grounding, and workspace tools. |
| **OpenAI / Ollama / LM Studio / OpenRouter** | `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL` | Any OpenAI-compatible `/chat/completions` endpoint. Local endpoints (`http://127.0.0.1:11434/v1` for Ollama, `http://127.0.0.1:1234/v1` for LM Studio) work with **no API key**. |
| **Codex CLI** | Auto-detected on `PATH` (or set `CODEX_BIN`) | Uses your local Codex CLI session directly. |

On startup, the server automatically selects the first available brain in priority order (`claude` → `gemini` → `openai` → `codex` → `demo`), and you can switch brains at any time from the chat panel.

---

## Tinkering & Extending

### 1. Drive the Meebit from the CLI
Send stage actions directly from any terminal or script:

```bash
node agent.mjs wave celebrate say "Ready to build!"
```

### 2. Built-in MCP Server (Claude Desktop, Claude Code & Cursor)
Let Claude Desktop, Claude Code, Cursor, or any MCP client pilot your live 3D Meebit **voice-first** (no API key needed). Keep `npm start` open in one browser tab, then connect `mcp.mjs`:

**Claude Code CLI:**
```bash
claude mcp add meebit -- node /absolute/path/to/walter-public/mcp.mjs
```

**Claude Desktop (`claude_desktop_config.json`) or Cursor:**
```json
{
  "mcpServers": {
    "meebit": {
      "command": "node",
      "args": ["/absolute/path/to/walter-public/mcp.mjs"],
      "env": { "MEEBIT_URL": "http://127.0.0.1:8799" }
    }
  }
}
```

Exposed voice-first MCP tools: `meebit_speak` (default spoken reply + gesture + optional 3D monitor chart), `meebit_act`, `meebit_visual`, `meebit_observe`, `meebit_switch`, and `meebit_stop`.

### 3. HTTP Stage & Agent API
Connect your own Python script, MCP server, webhook, or custom agent over localhost HTTP:

- **`POST /act`** — run stage moves, speak a line, or update the 3D monitor
  ```bash
  curl -X POST http://127.0.0.1:8799/act \
    -H 'Content-Type: application/json' \
    -d '{"onBell":false,"moves":["wave","speak"],"line":"Hello from curl!","delivery":"moving"}'
  ```
- **`GET /observe`** — inspect the current stage state (position, facing, beacon, active character, speech status)
- **`POST /event`** — trigger a live alert banner and spoken notification (great for CI, build watchers, or test runners)

### 4. Programmatic JavaScript SDK
Embed or extend the stage in your own Node.js project:

```js
import { createServer } from './server.mjs'

const app = createServer({
  port: 8799,
  // Optional: supply custom profile, hooks, extra routes, or speech adapters
})
```

On the browser side, `app/stage-core.js` exports `createStageCore()` for building custom 3D scenes, controls, or interactive apps on top of the same Meebit rig and MeebMouth runtime.

### 5. Customize Default Meebit & Name
In `.env.local`:

```env
MEEBIT_ID=8473
MEEBIT_NAME=Studio Assistant
```

---

## Experimental: Joining Google Meet as a 3D Tile

This is an early, hackable setup we built so a 3D Meebit can join a live Google Meet call as its own video participant, listen on a wake word (`"Hey Walter"`), and talk back with live lip-sync. It is rough around the edges on purpose — use it as a starting point, adapt it for Zoom or Discord, or point your coding agent at `meet.mjs` and `app/wake.js` to extend it.

### How our 2-tile setup works (macOS example)
1. **Virtual Camera (OBS):** Install [OBS Studio](https://obsproject.com/). Walter includes a ready-made Browser Source scene at [`obs/Walter_Webcam.json`](obs/Walter_Webcam.json) pointing to `http://127.0.0.1:8799/?webcam=1` (a clean head-and-shoulders mirror that stays in sync with lip-sync, mood, and gestures). Click **Meet → Copy OBS Browser Source URL** or let **Join Meet** auto-install the scene and start OBS Virtual Camera.
2. **Virtual Audio Cables:**
   - **macOS:** Install both virtual cables (`brew install blackhole-2ch blackhole-16ch`, then restart CoreAudio or reboot). Optionally run `npm run build:macos` to compile `macos/PlayDevice.swift` (`work/play_device`) for direct CoreAudio output routing.
   - **Windows:** Install [VB-Cable](https://vb-audio.com/Cable/) (or VoiceMeeter) and pick the virtual devices in **Meet → Audio Routing**.
3. **2-Tile Call Routing:**
   - Join the Google Meet call normally in **your** browser (your real camera + headphones/mic).
   - Click **Join Meet** (or **Meet → Dial In**) in Walter to open a separate Chrome profile (`~/.walter-meet-chrome-profile`) for your Meebit's tile.
   - In the Meebit's Google Meet window, pick **Camera:** `OBS Virtual Camera`, **Microphone:** `BlackHole 16ch`, **Speaker:** `BlackHole 2ch`.
   - In Walter's **Meet** dialog, set **Listen from:** `BlackHole 2ch`, **Speak to:** `BlackHole 16ch`, turn on **Meeting Mode**, and click **Test Voice → Meet Mic**.
4. **Live Call Guardrail:** While Meeting Mode is active, Walter only responds when addressed by the wake phrase (default `"hey walter"`, plus an optional follow-up window) and blocks unapproved memory writes or workspace commands from call audio.

---

## Optional macOS Native Helpers

Everything works cross-platform without compiling anything. On macOS, you can optionally compile the native Swift helpers (`macos/Speak.swift`, `macos/Transcribe.swift`, `macos/Planner.swift`) for enhanced local voice synthesis and on-device transcription:

```bash
npm run build:macos
```

Each helper builds best-effort using your installed Xcode or Command Line Tools so `Speak.swift` compiles cleanly even on macOS 14/15.

---

## Tests & Smoke Check

```bash
npm test       # Offline unit test suite (zero network, zero API keys)
npm run smoke  # Live local HTTP smoke check against server.mjs
```

---

## FAQ

### How does Walter work as a Ready Player Me alternative for AI agents?
Ready Player Me shut down its public web platform and runtime APIs. Walter runs 100% locally in your browser with bundled rigged GLB characters (~500 KB average), pre-baked MeebMouth lip-sync pose packs, a built-in MCP server, and zero cloud avatar dependency.

### Can I connect Claude Code, Cursor, or Ollama with no API key?
Yes. Walter auto-detects signed-in Claude Code CLI and Codex CLI sessions, and supports local OpenAI-compatible servers such as Ollama (`http://127.0.0.1:11434/v1`) and LM Studio (`http://127.0.0.1:1234/v1`) without an API key. The built-in Demo brain works offline right after `npm start`.

### Where can I get more motions or use these characters in Blender, Unreal, Godot, or Unity?
See **[`MeebCo/meebits-kit`](https://github.com/MeebCo/meebits-kit)** for 122 official MIT-licensed motions, headless Blender rendering, Unreal Engine 5.9 importing, and batch GLB baking.

---

## Rights & License

The MIT License covers this repository's code, Bailey's motions (`app/motions/`), and the MeebMouth pose packs (`app/poses-*.json`). Third-party open-source dependencies bundled in `app/vendor/` are MIT-licensed; see [NOTICE](NOTICE) for full attributions.

The Meebit 3D models (`assets/*.glb`) and Meebits character artwork are licensed separately from MIT under the **[Meebits Public & Builder License v1.0](LICENSE-ART.md)** ([`https://meebits.com/legal/public-license`](https://meebits.com/legal/public-license)) and, for Meebit holders, the **[Meebits Holder License Terms](https://meebits.com/legal/license)**:

- **Open Public & Builder Use (up to US$100,000/entity):** Non-holders may integrate Meebits into games, apps, AI agents, agentic worlds, videos, streams, open-source templates, and research up to **US$100,000 in rolling 12-month gross revenue per entity** (aggregating the entity and its affiliates), subject to two hard rules:
  1. **No corporate-mark infringement:** Do not use MeebCo or Meebits names, logos, or marks as your product, studio, domain, or account name (for example, do not name a project `"The Meebits Game"`). Truthful descriptive credits such as `"Built with Walter"` or `"Features Meebits characters"` are allowed.
  2. **No monetizing individual Meebits you do not hold:** Do not sell single-Meebit merchandise, paid skins/DLC, raw 3D asset packs, or tokens, and do not adopt a Meebit you do not hold as your product mascot, app icon, or paid spokesperson without holding it or holding written permission from its holder.
- **Company-Held Safe Harbor (Bundled Cast):** The four bundled treasury models (`#5061`, `#8614`, `#8473`, `#14155`, published in [`https://www.meebco.com/licenses/builder/v1/characters.json`](https://www.meebco.com/licenses/builder/v1/characters.json)) are held by The Meebit Company and cleared as a safe-harbor cast for demos, tutorials, apps, and agent UIs under the Public & Builder License (and third-party holder-owned Meebits carry a 14-day holder notice-and-swap safe harbor).
- **Commercial Scale Over US$100,000/entity:** Commercial use exceeding US$100,000 in rolling 12-month gross revenue per entity requires written permission from The Meebit Company (`legal@meebco.com`), with a 60-day licensing window and no retroactive royalties on revenue below US$100,000.
- **Meebit Holders (Unchanged):** Holders retain full personal and uncapped commercial rights to the specific Meebit(s) they hold under the [Meebits Holder License Terms](https://meebits.com/legal/license), including licensing them directly to builders and brands.

Meebits and MeebCo SVG logos, wordmarks, and brand marks are trademarks of The Meebit Company (`MeebCo`) and are **excluded from the MIT License**.

### License

- [MIT](LICENSE) for the code, motions, and MeebMouth poses.
- [Meebits Public & Builder License v1.0](LICENSE-ART.md) (`https://meebits.com/legal/public-license`) for Meebit character artwork and bundled GLB models.
