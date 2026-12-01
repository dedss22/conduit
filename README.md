# CONDUIT // Bottleneck Protocol

Flow & routing engineering arcade built for [andrecarvalhodev.com.br](https://www.andrecarvalhodev.com.br/) — featuring a deterministic `60Hz` TypeScript engine shared between browser Canvas 2D and Cloudflare Worker replay verification, procedural Web Audio synthesis, bilingual `PT | EN` UI, and **Operator 07** reactive HUD.

## Architecture

```text
Client (React 19 + Canvas 2D 60Hz)        Edge (Cloudflare Worker)
  ├── @conduit/engine (stepTick)   ───►     ├── @conduit/engine (verifyRun)
  ├── Fixed 60Hz + 256-particle pool        ├── POST /api/runs (replay check)
  ├── Web Audio pentatonic synth            ├── GET /api/leaderboard?date=...
  └── Operator 07 reactive HUD              └── GET /api/replay/:id
```

### Packages

- `packages/engine`: Pure TypeScript (`zero DOM`) deterministic simulation (`Mulberry32` PRNG, backpressure queues, Sink `36`-tick cooldown, `180`-tick collapse, `Router`, `Batcher`, `Cache`, `Overclock`, `verifyRun()`).
- `apps/web`: React 19 + TypeScript + Tailwind CSS v4 + Vite (`<92 kB` JS+CSS gzipped). Supports iframe embedding (`?lang=pt|en` + `postMessage` sync).
- `apps/edge-validator`: Cloudflare Worker validating `Daily Endless` input logs before persisting scores to the daily leaderboard.

## Local Development

```bash
npm install
npm run typecheck
npm run test
npm run build
```

Run the web client locally:

```bash
npm run dev --workspace=@conduit/web
```

## Gameplay Overview

- **Phase 01 — The Bottleneck:** Link `Source → Sink` and splice a **Batcher (`[2]`)** onto the conduit to compact `3` packets into `1` Super-Packet before the Sink queue collapses.
- **Phase 02 — Triage:** Use a **Router (`[1]`)** to split mixed Cyan & Amber streams cleanly.
- **Phase 03 — Duplicate Noise:** Place a **Cache (`[3]`)** to vaporize dotted `DUP` packets (`+10%` Overclock) and trigger **Overclock (`[Space]`)** on spikes.
- **Daily Protocol:** Deterministic daily seed (`YYYY-MM-DD`) with escalating waves and server-verified replay leaderboard.
