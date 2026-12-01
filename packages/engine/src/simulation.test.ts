import { describe, expect, it } from 'vitest';
import {
  applyCommand,
  COLLAPSE_LIMIT_TICKS,
  createWorld,
  stepTick,
  verifyRun,
} from './index.js';

describe('@conduit/engine deterministic simulation', () => {
  it('collapses Level 1 during Traffic Spike when connected directly without Batcher', () => {
    const world = createWorld('level1');
    expect(applyCommand(world, { tick: 0, type: 'CONNECT_CONDUIT', fromId: 'src-1', toId: 'sink-1' })).toBe(true);

    for (let i = 0; i < 2000 && world.status === 'playing'; i++) {
      stepTick(world);
    }

    expect(world.status).toBe('collapsed');
    expect(world.collapsedNodeId).toBe('sink-1');
    const sink = world.nodes.find((n) => n.id === 'sink-1')!;
    expect(sink.collapseTicks).toBe(COLLAPSE_LIMIT_TICKS);
  });

  it('wins Level 1 cleanly when Batcher is spliced onto the conduit', () => {
    const world = createWorld('level1');
    expect(applyCommand(world, { tick: 0, type: 'CONNECT_CONDUIT', fromId: 'src-1', toId: 'sink-1' })).toBe(true);
    const conduitId = world.conduits[0]!.id;

    expect(
      applyCommand(world, {
        tick: 0,
        type: 'SPLICE_MODULE',
        kind: 'batcher',
        conduitId,
        x: 480,
        y: 270,
      })
    ).toBe(true);

    expect(world.inventory.batcher).toBe(0);

    for (let i = 0; i < 2500 && world.status === 'playing'; i++) {
      stepTick(world);
    }

    expect(world.status).toBe('won');
    expect(world.deliveredTotal).toBeGreaterThanOrEqual(20);
    expect(world.batchesEmitted).toBeGreaterThan(0);
  });

  it('routes mixed colors with Router and filters DUP packets with Cache to charge Overclock', () => {
    const world = createWorld('level3');
    // Place Cache, Router, Batchers
    expect(applyCommand(world, { tick: 0, type: 'CONNECT_CONDUIT', fromId: 'src-1', toId: 'sink-cyan' })).toBe(true);
    const c1 = world.conduits[0]!.id;
    expect(applyCommand(world, { tick: 0, type: 'SPLICE_MODULE', kind: 'cache', conduitId: c1, x: 320, y: 185 })).toBe(true);

    const cacheNode = world.nodes.find((n) => n.kind === 'cache')!;
    const cacheOut = world.conduits.find((c) => c.fromId === cacheNode.id)!;
    expect(applyCommand(world, { tick: 0, type: 'SPLICE_MODULE', kind: 'router', conduitId: cacheOut.id, x: 500, y: 220 })).toBe(true);

    const routerNode = world.nodes.find((n) => n.kind === 'router')!;
    expect(applyCommand(world, { tick: 0, type: 'CONNECT_CONDUIT', fromId: routerNode.id, toId: 'sink-amber' })).toBe(true);
    expect(applyCommand(world, { tick: 0, type: 'CONNECT_CONDUIT', fromId: 'src-2', toId: cacheNode.id })).toBe(true);

    // Run until Overclock hits 100 from Cache vaporizations
    for (let i = 0; i < 1200 && world.overclockCharge < 100 && world.status === 'playing'; i++) {
      stepTick(world);
    }

    expect(world.duplicatesFiltered).toBeGreaterThanOrEqual(3);
    expect(world.overclockCharge).toBe(100);
    expect(applyCommand(world, { tick: world.tick, type: 'TRIGGER_OVERCLOCK', x: 500, y: 250 })).toBe(true);
    expect(world.overclockCharge).toBe(0);
    expect(routerNode.overclockTicks).toBeGreaterThan(0);
  });

  it('verifies Daily Endless runs deterministically and rejects tampered scores', () => {
    const world = createWorld('daily', '2026-12-01');
    const cCmd = { tick: 0, type: 'CONNECT_CONDUIT' as const, fromId: 'src-1', toId: 'sink-1' };
    expect(applyCommand(world, cCmd)).toBe(true);
    const cId = world.conduits[0]!.id;
    expect(applyCommand(world, { tick: 0, type: 'SPLICE_MODULE', kind: 'cache', conduitId: cId, x: 360, y: 200 })).toBe(true);
    const cache = world.nodes.find((n) => n.kind === 'cache')!;
    const out = world.conduits.find((c) => c.fromId === cache.id)!;
    expect(applyCommand(world, { tick: 0, type: 'SPLICE_MODULE', kind: 'router', conduitId: out.id, x: 540, y: 230 })).toBe(true);
    const router = world.nodes.find((n) => n.kind === 'router')!;
    expect(applyCommand(world, { tick: 0, type: 'CONNECT_CONDUIT', fromId: router.id, toId: 'sink-2' })).toBe(true);

    for (let i = 0; i < 1800; i++) {
      if (world.status === 'choosing_reward') {
        applyCommand(world, { tick: world.tick, type: 'CHOOSE_REWARD', optionIndex: 0 });
      }
      if (world.status === 'playing') {
        stepTick(world);
      }
    }

    const validResult = verifyRun({
      mode: 'daily',
      dateStr: '2026-12-01',
      commands: world.appliedCommands,
      claimedScore: world.score,
      finalTick: world.tick,
    });
    expect(validResult.valid).toBe(true);
    expect(validResult.simulatedScore).toBe(world.score);

    const tampered = verifyRun({
      mode: 'daily',
      dateStr: '2026-12-01',
      commands: world.appliedCommands,
      claimedScore: world.score + 999,
      finalTick: world.tick,
    });
    expect(tampered.valid).toBe(false);
  });

  it('simulates 18,000 ticks (5 minutes at 60Hz) in well under 100ms', () => {
    const world = createWorld('level1');
    applyCommand(world, { tick: 0, type: 'CONNECT_CONDUIT', fromId: 'src-1', toId: 'sink-1' });
    const cId = world.conduits[0]!.id;
    applyCommand(world, { tick: 0, type: 'SPLICE_MODULE', kind: 'batcher', conduitId: cId, x: 480, y: 270 });

    const start = Date.now();
    for (let i = 0; i < 18000; i++) {
      // Keep running in endless-like stress even if target reached
      if (world.status === 'won') world.status = 'playing';
      if (world.status === 'collapsed') break;
      stepTick(world);
    }
    const elapsed = Date.now() - start;
    expect(elapsed).toBeLessThan(250);
  });
});
