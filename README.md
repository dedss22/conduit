# CONDUIT // Bottleneck Protocol

> Flow & routing engineering arcade built for [andrecarvalhodev.com.br](https://www.andrecarvalhodev.com.br/) — deterministic `60Hz` TypeScript engine shared between browser Canvas 2D and Cloudflare Worker replay verification.

## Structure

- `packages/engine`: Pure TypeScript deterministic simulation (`60Hz`, `Mulberry32`, backpressure queues, Router/Batcher/Cache/Overclock, `verifyRun()`).
- `apps/web`: React 19 + TypeScript + Tailwind v4 + Vite 8 + Canvas 2D High-DPI + procedural Web Audio API + **Operator 07** HUD.
- `apps/edge-validator`: Cloudflare Worker re-simulating `Daily Endless` input logs to verify leaderboard submissions.
