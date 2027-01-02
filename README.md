# Walter

**Walter is a live 3D body for your AI.** It runs in your browser, talks out loud with real lip-sync, moves, and shows charts on the screen behind it. Use it with Claude Code, Cursor, Codex, Ollama, LM Studio, Claude, OpenAI, Gemini, or your own code.

Nothing to install beyond Node. No account or API key needed to try it.

![Walter 3D stage demo showing live lip-sync, 3D studio monitor charts, and Meebit switching](docs/walter-demo.gif)

## Start in 60 seconds

You need [Node.js](https://nodejs.org) 20.10 or newer.

```bash
git clone https://github.com/MeebCo/walter-public.git
cd walter-public
npm run open
```

Your browser opens with Meebit #5061 on stage. Press **Introduce yourself**, or press **Talk** and say hello.

Prefer not to open a browser automatically? Use `npm start` and open the address it prints. If anything looks wrong, run `npm run doctor`.

## Choose your path

| I want to | Do this |
| --- | --- |
| **Just try it** | You are done. Demo mode moves, talks and draws sample charts with no key. |
| **Give my coding agent a body** | `npm run connect` finds Claude Code, Claude Desktop, Cursor and Codex, and adds Walter for you. |
| **Use a local model** | Start Ollama or LM Studio, press **Connect**, pick a model. No key, no cost. |
| **Use Claude, OpenAI, Gemini or OpenRouter** | Press **Connect**, paste a key, press **Test connection**. |
| **Drive it from my own code** | Copy [`examples/stage.py`](examples/stage.py) or [`examples/stage.mjs`](examples/stage.mjs). |
| **Use my own Meebit** | Drag its `.glb` file onto the page. |

> Building multi-agent 3D worlds in Blender, Unreal Engine, Three.js, Godot, or Unity? Use **[Meebits Kit (`MeebCo/meebits-kit`)](https://github.com/MeebCo/meebits-kit)** for 122 official MIT-licensed motions and batch GLB exports.
> Built with Walter: **[Elliot English Teacher (`MeebCo/elliot-english-teacher`)](https://github.com/MeebCo/elliot-english-teacher)**.
> Guides: [`AGENTS.md`](AGENTS.md) (for coding agents and MCP clients) and [`llms.txt`](llms.txt) (AI search index).

## Give your coding agent a body

```bash
npm run connect
```

It shows each change, asks before making it, and backs up any settings file it edits. Then start a new session in your agent and say **"introduce yourself out loud"**. Keep the stage open in one browser tab.

Connect just one, or look without changing anything:

```bash
npm run connect -- --cursor          # or --claude-code, --claude-desktop, --codex
npm run connect -- --dry-run         # show what would change
npm run connect -- --print           # settings to paste into any other MCP client
npm run connect -- --autostart       # let the agent open the stage when it is off
```

The **Connect** button in the app has the same steps with your real file paths, and shows when an agent arrives.

Your agent gets six tools: `meebit_speak`, `meebit_act`, `meebit_visual`, `meebit_observe`, `meebit_switch` and `meebit_stop`. Details are in [`AGENTS.md`](AGENTS.md).

## Connect an AI brain

Press **Connect** in the app. Walter looks for what is already on your computer and shows what is ready.

| Brain | What you need |
| --- | --- |
| **Ollama** or **LM Studio** | The app running with a chat model. No key. |
| **Claude Code** or **Codex CLI** | Installed and signed in. No key. |
| **Claude API**, **OpenAI**, **Gemini**, **OpenRouter** | An API key. |
| **Any OpenAI-compatible server** | Its address, and a key if it needs one. |

**Test connection** checks your key and model without using any tokens. Keys are saved only on your computer, in `.meebit-secrets.json`, and each key is only sent to the service it was saved for. Walter remembers your choice next time.

Prefer a file? Copy `.env.example` to `.env.local` and uncomment what you need. Your terminal's environment wins over the app, and the app wins over the file.

Small local models can struggle with Walter's long instructions. If replies seem confused, try a larger model, or raise Ollama's context with `OLLAMA_CONTEXT_LENGTH=16384`.

## Drive it from your own code

Any program on your computer can send moves and speech. Keep the page open, then:

```bash
curl -X POST http://127.0.0.1:8799/act \
  -H 'Content-Type: application/json' \
  -d '{"moves":["wave","speak"],"line":"Hello from my app"}'
```

- `POST /act` runs up to 8 moves, speaks a line, and can put a `visual` on the screen
- `GET /observe` returns where the Meebit is and what it is doing
- `POST /event` shows an alert and says it aloud, which suits builds and tests

From a terminal: `node agent.mjs wave celebrate say "Ready to build!"`

## Use your own Meebit

Drag your Meebit's `.glb` file onto the page, or press **Add yours**. Lip-sync is picked automatically for human Meebits. The file stays on your computer and is never committed.

To start with it every time, set `MEEBIT_ID=1234` in `.env.local`. You can also keep files in `assets/`, or point `MEEBIT_ASSETS_DIR` at a folder. For a custom mouth, add `assets/poses-01234.json`.

Check [Rights & License](#rights--license) before using a Meebit in something you publish.

## If something is not working

`npm run doctor` checks Node, ports, AI brains, voice and agent setup, and says how to fix what it finds.

| You see | Try |
| --- | --- |
| "Open exactly one stage" | Keep one Walter tab open. Agents need to know which one to use. |
| Talk does not hear you | Use Chrome or Edge, and allow the microphone. Their speech recognition needs internet access. |
| No sound | Check that **Voice on** is showing, then click the page once. Browsers block sound until you do. |
| The port is busy | Walter moves to the next free one and prints the address. Or choose: `node cli.mjs start --port 8900` |
| Your agent cannot find Walter | Start a new agent session after connecting, and check `npm run doctor`. |

## Bundled Meebits

All four compressed 3D treasury models (~2.0 MB total) are bundled directly in `assets/` — **zero external CDN fetches** and instant offline startup. Both male and female MeebMouth lip-sync pose packs (`app/poses-male-high.json`, `app/poses-male-low.json`, `app/poses-female-high.json`) are included and selected automatically per head rig.

| Meebit | Role | Rig & Lip-Sync | Model File |
| --- | --- | --- | --- |
| **Meebit #5061** | Default | Male Human + MeebMouth | `assets/05061.glb` |
| **Meebit #8614** | Bundled | Male Human + MeebMouth | `assets/08614.glb` |
| **Meebit #8473** | Bundled | Female Human + MeebMouth | `assets/08473.glb` |
| **Meebit #14155** | Bundled | Female Human + MeebMouth | `assets/14155.glb` |

Switch between bundled Meebits live from the character picker in the top bar.

## Build on it

### JavaScript SDK
Embed or extend the stage in your own Node.js project:

```js
import { createServer } from './server.mjs'

const app = createServer({
  port: 8799,
  // Optional: supply custom profile, hooks, extra routes, or speech adapters
})
```

On the browser side, `app/stage-core.js` exports `createStageCore()` for building custom 3D scenes, controls, or interactive apps on top of the same Meebit rig and MeebMouth runtime.

### Default Meebit and name
In `.env.local`:

```env
MEEBIT_ID=8473
MEEBIT_NAME=Studio Assistant
```

### 6. Example: Scripted Recitation Video
[`examples/recite/`](examples/recite) is a complete narrated-demo recipe: a `script.json` of narration chunks — each paired with its own 3D-monitor chart, table, or image — played back end-to-end so you can record a Meebit presenting a full report. Swap the text, visuals, and voice to make your own; see [`examples/recite/README.md`](examples/recite/README.md).

---

## Experimental: Joining Google Meet as a 3D Tile

This is an early, hackable setup we built so a 3D Meebit can join a live Google Meet call as its own video participant, listen on a wake word (`"Hey Walter"`), and talk back with live lip-sync. It is rough around the edges on purpose — use it as a starting point, adapt it for Zoom or Discord, or point your coding agent at `meet.mjs` and `app/wake.js` to extend it.

### How our 2-tile setup works (macOS example)
1. **Virtual Camera (OBS):** Install [OBS Studio](https://obsproject.com/). Walter includes a ready-made Browser Source scene at [`obs/Walter_Webcam.json`](obs/Walter_Webcam.json) pointing to `http://127.0.0.1:8799/?webcam=1` (a clean head-and-shoulders mirror that stays in sync with lip-sync, mood, and gestures). Click **More → Meet setup → Copy OBS Browser Source URL** or let **More → Join a call** auto-install the scene and start OBS Virtual Camera.
2. **Virtual Audio Cables:**
   - **macOS:** Install both virtual cables (`brew install blackhole-2ch blackhole-16ch`, then restart CoreAudio or reboot). Optionally run `npm run build:macos` to compile `macos/PlayDevice.swift` (`work/play_device`) for direct CoreAudio output routing.
   - **Windows:** Install [VB-Cable](https://vb-audio.com/Cable/) (or VoiceMeeter) and pick the virtual devices in **More → Meet setup**.
3. **2-Tile Call Routing:**
   - Join the Google Meet call normally in **your** browser (your real camera + headphones/mic).
   - Click **More → Join a call** (or **Meet setup → Dial In**) in Walter to open a separate Chrome profile (`~/.walter-meet-chrome-profile`) for your Meebit's tile.
   - In the Meebit's Google Meet window, pick **Camera:** `OBS Virtual Camera`, **Microphone:** `BlackHole 16ch`, **Speaker:** `BlackHole 2ch`.
   - In Walter's **Meet setup** dialog, set **Listen from:** `BlackHole 2ch`, **Speak to:** `BlackHole 16ch`, turn on **Meeting Mode**, and click **Test Voice → Meet Mic**.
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
Yes. Run `npm run connect` to add Walter to Claude Code or Cursor. As a brain, Walter can use Claude Code or Codex CLI if you are signed in, and supports local OpenAI-compatible servers such as Ollama (`http://127.0.0.1:11434/v1`) and LM Studio (`http://127.0.0.1:1234/v1`) without an API key. The built-in Demo brain works offline right after `npm start`.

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
