import { applyCommand, createWorld, stepTick } from '@conduit/engine';
import { describe, expect, it } from 'vitest';
import { createMemoryStore, createWorkerHandler } from './index.js';

describe('@conduit/edge-validator Worker replay verification', () => {
  it('accepts a valid deterministic run, stores it, and exposes leaderboard + replay', async () => {
    const world = createWorld('daily', '2026-12-01');
    applyCommand(world, { tick: 0, type: 'CONNECT_CONDUIT', fromId: 'src-1', toId: 'sink-1' });
    const cId = world.conduits[0]!.id;
    applyCommand(world, { tick: 0, type: 'SPLICE_MODULE', kind: 'cache', conduitId: cId, x: 350, y: 210 });
    const cache = world.nodes.find((n) => n.kind === 'cache')!;
    const out = world.conduits.find((c) => c.fromId === cache.id)!;
    applyCommand(world, { tick: 0, type: 'SPLICE_MODULE', kind: 'router', conduitId: out.id, x: 520, y: 240 });
    const router = world.nodes.find((n) => n.kind === 'router')!;
    applyCommand(world, { tick: 0, type: 'CONNECT_CONDUIT', fromId: router.id, toId: 'sink-2' });

    for (let i = 0; i < 600 && world.status === 'playing'; i++) {
      stepTick(world);
    }

    const handle = createWorkerHandler(createMemoryStore());
    const postReq = new Request('https://edge.local/api/runs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'daily',
        dateStr: '2026-12-01',
        commands: world.appliedCommands,
        claimedScore: world.score,
        finalTick: world.tick,
        playerName: 'André',
      }),
    });

    const postRes = await handle(postReq);
    expect(postRes.status).toBe(201);
    const postJson = (await postRes.json()) as { id: string; verified: boolean; simulatedScore: number };
    expect(postJson.verified).toBe(true);
    expect(postJson.simulatedScore).toBe(world.score);

    const lbRes = await handle(new Request('https://edge.local/api/leaderboard?date=2026-12-01'));
    expect(lbRes.status).toBe(200);
    const lbJson = (await lbRes.json()) as { entries: Array<{ id: string; score: number }> };
    expect(lbJson.entries.length).toBe(1);
    expect(lbJson.entries[0]!.score).toBe(world.score);

    const replayRes = await handle(new Request(`https://edge.local/api/replay/${postJson.id}`));
    expect(replayRes.status).toBe(200);
  });

  it('rejects tampered claimedScore with 422', async () => {
    const world = createWorld('daily', '2026-12-01');
    applyCommand(world, { tick: 0, type: 'CONNECT_CONDUIT', fromId: 'src-1', toId: 'sink-1' });
    for (let i = 0; i < 300 && world.status === 'playing'; i++) stepTick(world);

    const handle = createWorkerHandler(createMemoryStore());
    const postRes = await handle(
      new Request('https://edge.local/api/runs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'daily',
          dateStr: '2026-12-01',
          commands: world.appliedCommands,
          claimedScore: world.score + 5000,
          finalTick: world.tick,
        }),
      })
    );

    expect(postRes.status).toBe(422);
    const json = (await postRes.json()) as { verified: boolean };
    expect(json.verified).toBe(false);
  });
});
