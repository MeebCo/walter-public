# Example: Scripted Recitation (Narrated Demo Video)

Drive a Meebit through a full scripted narration — e.g. a weekly market
outlook — where **every chunk of speech is paired with a different graphic on
the in-scene 3D monitor** (tables, bar/line/donut charts, flow diagrams, and
images). Record the stage and you have a narrated Meebit video.

This is the recipe used for the "Meebit market outlook" demo: the narrator
opens with a society badge on the monitor, then each section of the script
swaps in its own chart while the Meebit speaks with lip-sync and gestures.

## Prerequisites

- **Node.js 20.10+** (same as Walter; no `npm install` needed)
- *Optional:* **Python 3 + `edge-tts`** for the neural narrator voice
  (`pip install edge-tts`). Without it, speech falls back to the browser's
  built-in synthesis — see **Cautions** before installing.
- A screen recorder: **Xbox Game Bar** on Windows 11 (`Win+Alt+R`), **OBS**,
  or your OS equivalent.

## Quickstart

```bash
# Terminal 1 — from the repo root
node examples/recite/serve.mjs

# Browser — open the stage in EXACTLY ONE tab
http://127.0.0.1:8799
```

**Click once anywhere on the stage page.** Browsers block audio until a user
gesture; without this click, speech silently stalls.

Start your recorder focused on the stage window, then:

```bash
# Terminal 2 — from the repo root
node examples/recite/recite.mjs
```

The driver plays the intro visual (badge on the monitor), then walks through
all chunks, waiting for each to finish speaking before starting the next
(~5–7 minutes for the bundled script). Stop the recorder when it prints
`Done.`

## script.json format

Either a plain array of chunks, or an object with an optional silent intro:

```json
{
  "intro": {
    "moves": ["faceDesk"],
    "visual": { "kind": "image", "title": "The Investment Society", "src": "/recite-assets/badge.svg" }
  },
  "chunks": [
    {
      "moves": ["wave", "speak"],
      "delivery": "moving",
      "mood": "happy",
      "visual": {
        "kind": "table",
        "title": "Major Economic Releases",
        "headers": ["Release", "Actual", "Exp", "Prior"],
        "rows": [["PPI", "-0.1%", "-0.1%", "+0.1%"]]
      },
      "line": "UTSA Investment Society Weekly Market Outlook. ..."
    }
  ]
}
```

### Chunk fields

| Field | Notes |
|---|---|
| `line` | **Required**, 1–960 chars. Spell numbers as words for natural TTS ("five point two percent"). |
| `moves` | 1–8 stage moves from `app/actions.js` (`speak`, `wave`, `nod`, `think`, `bow`, `walkDesk`, …). Include `speak` to narrate. |
| `delivery` | `moving` (gesture while speaking) or `sequence` (move, then speak). |
| `mood` | `neutral`, `happy`, `curious`, `focused`, `alert`, `apologetic`. |
| `visual` | Monitor graphic; see below. Omit to leave the previous visual up. |

### Visual kinds

| `kind` | Fields | Limits |
|---|---|---|
| `bar` | `labels[]`, `values[]`, `unit`, `title` | 8 bars |
| `line` | `labels[]`, `values[]`, `unit`, `title` | 8 points |
| `donut` | `labels[]`, `values[]`, `unit`, `title` | 8 slices |
| `table` | `headers[]`, `rows[][]`, `title` | 4 cols, 6 rows, ~22 chars/cell |
| `flow` | `labels[]`, `title` | 5 steps |
| `image` | `src`, `title` | `src` must be `/`-relative or `https?://` |
| `clear` | — | blanks the monitor |

Image files can be dropped in `examples/recite/assets/` and referenced as
`/recite-assets/<file>` (`.png`, `.svg`, `.jpg`, `.webp`), or placed in `app/`
and referenced as `/<file>`.

### Environment variables

| Var | Default | Purpose |
|---|---|---|
| `MEEBIT_URL` | `http://127.0.0.1:8799` | Stage origin for `recite.mjs` |
| `MEEBIT_PORT` | `8799` | Port for `serve.mjs` |
| `DEMO_VOICE` | `en-US-ChristopherNeural` | edge-tts voice (`python -m edge_tts --list-voices`) |
| `DEMO_PYTHON` | `python` | Python executable for the edge-tts adapter |

## Customizing for your own demo

1. **Narration** — rewrite `line` values; keep each ≤960 chars. The driver
   validates and refuses to run over-long chunks.
2. **Graphics** — swap `visual` per chunk, or point `image` visuals at your
   own files in `assets/`.
3. **Intro/title card** — change `intro.visual` (or drop `intro` entirely).
4. **Voice** — set `DEMO_VOICE` to any edge-tts voice, or uninstall edge-tts
   to use a system browser voice.
5. **Pacing** — edit `moves`/`delivery`/`mood`; the driver waits for each
   chunk to finish before sending the next.

## Cautions — read before replicating

- **`edge-tts` is an unofficial third-party client** for Microsoft's online
  neural voices. Every `line` is sent to Microsoft servers for synthesis —
  **do not recite private or confidential text through it**. The package can
  also break when the service changes. `pip install` only if you accept that.
- **`serve.mjs` spawns a Python subprocess per spoken line.** `DEMO_PYTHON`
  and `DEMO_VOICE` flow into that command line — point them only at values
  you control, and don't run this server for untrusted users.
- **Keep the server on localhost.** The stage API (`POST /act`, `/event`)
  lets anyone who can reach it make the Meebit speak and move. Do not expose
  the port on a LAN/public interface or through a tunnel.
- **Screen recorders capture the whole window** — notifications, other tabs,
  and anything visible in it, at ~35 MB/minute of disk. On Windows, Game Bar
  (`Win+Alt+R`) records the **focused app** — click the stage window first,
  close anything sensitive, and silence notifications.
- **Speech needs the one-time click** on the page (browser autoplay policy).
  If a chunk hangs or lips don't move, click the stage again — the audio
  context can re-suspend in some environments.
- **Exactly one stage tab** must be open; `/act` returns `409` otherwise.
  Extra tabs (including `?webcam=1` mirrors) break the driver.
- **Keep the stage window visible the whole run.** Chromium pauses the
  renderer of minimized or fully covered windows — speech, lip-sync, and
  animation freeze mid-chunk and the driver times out. Don't cover the stage
  with another maximized window while it plays. If it stalls, bring the
  window forward and click once to resume. For unattended runs you can
  launch the browser with `--disable-backgrounding-occluded-windows` to
  reduce (not eliminate) occlusion throttling.
- **Recording rights:** Walter's code and poses are MIT-licensed, but Meebit
  3D models are under the [Meebits License Terms](https://meebits.com/legal/license).
  Review them before publishing videos, and don't commit real organization
  logos or branding you don't have rights to (the bundled `badge.svg` is a
  generic placeholder — replace it, don't ship someone else's mark).

## Troubleshooting

| Symptom | Fix |
|---|---|
| Chunks log but nothing is spoken | Click the stage page once (autoplay unlock), then rerun |
| `Timed out waiting for exactly 1 stage tab` | Close extra stage tabs; keep exactly one open |
| Mouth frozen / `speaking` stuck | Reload the page, click once, rerun — the keep-alive in `app/mouth.js` usually prevents this |
| Frame frozen mid-chunk, `timed out` in log | Stage window is minimized or covered — Chromium pauses hidden renderers. Bring it forward, click once |
| Voice sounds robotic | Install `edge-tts` (see Cautions) or pick a different browser voice via `POST /memory {"voice":"..."}` |
