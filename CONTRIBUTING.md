# Contributing

Welcome! This project is built to be easy to clone, read, and hack on — plain ES modules, zero runtime npm dependencies, and a self-contained local server.

## Local Setup

Requirements: **Node.js 20.10+** (22 LTS recommended). No `npm install` needed.

```bash
npm run open       # Start the stage and open it in your browser
npm run doctor     # Check what is ready on this computer
npm test           # Run the offline unit test suite
npm run smoke      # Run the end-to-end HTTP smoke check
```

## Ways to Tinker & Contribute

### 1. Add a New AI Brain
Brains live at the repo root (`claude.mjs`, `gemini.mjs`, `openai.mjs`, `codex.mjs`) and are wired together in `bridge.mjs`:
- Implement `start()`, `ask(thread, input, state, onProgress, signal, onReview, onLineDelta)`, `statusInfo()`, and `isAvailable()`.
- Normalize structured replies through `normalizeReply()` in `prompt.mjs` so stage moves, 3D monitor visuals, memory updates, and Socratic tutor state work consistently across every brain.
- Register the brain in `bridge.mjs` and add it to the presets in `app/setup.js` and the Connect dialog in `app/index.html`. Add a free check for it to `testProvider()` in `providers.mjs`.
- Add unit tests with mocked `fetch` in `tools/` so `npm test` stays 100% offline.

### 2. Add New Stage Moves or Props
- Declare the new action name in `app/actions.js` so validation and prompt instructions stay in sync.
- Implement the animation or prop behavior in `app/stage.js` (and `app/stage-core.js` if part of the core stage runtime).
- Describe the move in `prompt.mjs` so AI brains know when and how to perform it.

### 3. Custom Prompts, Agents & SDK Extensions
- Use `node agent.mjs` or the HTTP API (`POST /act`, `GET /observe`, `POST /event`) to drive the stage from any script, language, or agent loop.
- Embed or extend the server programmatically with `import { createServer } from './server.mjs'` (supports custom `profile`, `hooks`, `routes`, and `speech` adapters) and `createStageCore()` from `./app/stage-core.js`.

## Pull Request Guidelines

- **Zero runtime npm dependencies**: keep the core server and browser client self-contained using standard Node.js and Web APIs.
- **Keep tests green**: run `npm test` and `npm run smoke` before opening a PR.
- **No secrets or personal paths**: never commit `.env`, `.env.local`, `.meebit-secrets.json`, or machine-specific paths.
- **Respect artwork rights**: code, motions, and MeebMouth poses are MIT-licensed; Meebit 3D models remain subject to the [Meebits License Terms](https://meebits.com/legal/license).
