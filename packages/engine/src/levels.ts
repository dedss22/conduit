import { hashSeed, nextRandom } from './prng.js';
import {
  COLLAPSE_LIMIT_TICKS,
  GameMode,
  MODULE_COOLDOWN_TICKS,
  ModuleKind,
  NodeState,
  PacketColor,
  QUEUE_CAPACITY,
  RewardOption,
  SINK_COOLDOWN_TICKS,
  WorldState,
} from './types.js';

export function makeNodeBase(
  partial: Omit<
    NodeState,
    | 'inputQueue'
    | 'queueCapacity'
    | 'cooldownTicks'
    | 'maxCooldownTicks'
    | 'collapseTicks'
    | 'maxCollapseTicks'
    | 'batchColor'
    | 'batchCount'
    | 'routerMap'
    | 'overclockTicks'
    | 'spikeWarningTicks'
  > &
    Partial<Pick<NodeState, 'maxCooldownTicks' | 'queueCapacity'>>
): NodeState {
  return {
    ...partial,
    inputQueue: [],
    queueCapacity: partial.queueCapacity ?? QUEUE_CAPACITY,
    cooldownTicks: 0,
    maxCooldownTicks:
      partial.maxCooldownTicks ??
      (partial.kind === 'sink' ? SINK_COOLDOWN_TICKS : MODULE_COOLDOWN_TICKS),
    collapseTicks: 0,
    maxCollapseTicks: COLLAPSE_LIMIT_TICKS,
    batchColor: null,
    batchCount: 0,
    routerMap: {},
    overclockTicks: 0,
    spikeWarningTicks: 0,
  };
}

export function createDailyRewardChoices(world: WorldState): [RewardOption, RewardOption] {
  const pool: RewardOption[] = [
    { id: 'r-router', kind: 'router', amount: 1 },
    { id: 'r-batcher', kind: 'batcher', amount: 1 },
    { id: 'r-cache', kind: 'cache', amount: 1 },
    { id: 'r-overclock', kind: 'overclock', amount: 35 },
  ];
  const [s1, r1] = nextRandom(world.rngState);
  const idx1 = Math.floor(r1 * pool.length);
  const [s2, r2] = nextRandom(s1);
  let idx2 = Math.floor(r2 * (pool.length - 1));
  if (idx2 >= idx1) idx2 += 1;
  world.rngState = s2;
  return [pool[idx1]!, pool[idx2]!];
}

export function createWorld(mode: GameMode, dateStr = '2026-12-01'): WorldState {
  const seedStr = mode === 'daily' ? dateStr : mode;
  const seedNum = hashSeed(seedStr);

  if (mode === 'level1') {
    return {
      mode,
      seedStr,
      seedNum,
      rngState: seedNum,
      tick: 0,
      status: 'playing',
      collapsedNodeId: null,
      score: 0,
      deliveredTotal: 0,
      targetTotal: 28,
      duplicatesFiltered: 0,
      batchesEmitted: 0,
      overclockCharge: 0,
      waveIndex: 1,
      waveTicksLeft: 0,
      waveDurationTicks: 0,
      inventory: { router: 0, batcher: 1, cache: 0 },
      rewardChoices: null,
      nodes: [
        makeNodeBase({
          id: 'src-1',
          kind: 'source',
          x: 150,
          y: 270,
          primaryColor: 'cyan',
          emitIntervalTicks: 24,
          spikeEmitIntervalTicks: 10,
          spikeStartTick: 200,
          spikeEndTick: 1800,
          duplicateRate: 0,
          emitTimerTicks: 10,
          emitSequence: 0,
          locked: true,
        }),
        makeNodeBase({
          id: 'sink-1',
          kind: 'sink',
          x: 810,
          y: 270,
          primaryColor: 'cyan',
          queueCapacity: 4,
          deliveredCount: 0,
          targetCount: 28,
          locked: true,
        }),
      ],
      conduits: [],
      packets: [],
      events: [],
      nextEntityId: 1,
      appliedCommands: [],
    };
  }

  if (mode === 'level2') {
    return {
      mode,
      seedStr,
      seedNum,
      rngState: seedNum,
      tick: 0,
      status: 'playing',
      collapsedNodeId: null,
      score: 0,
      deliveredTotal: 0,
      targetTotal: 30,
      duplicatesFiltered: 0,
      batchesEmitted: 0,
      overclockCharge: 0,
      waveIndex: 1,
      waveTicksLeft: 0,
      waveDurationTicks: 0,
      inventory: { router: 1, batcher: 1, cache: 0 },
      rewardChoices: null,
      nodes: [
        makeNodeBase({
          id: 'src-1',
          kind: 'source',
          x: 150,
          y: 270,
          primaryColor: 'cyan',
          secondaryColor: 'amber',
          emitIntervalTicks: 24,
          spikeEmitIntervalTicks: 15,
          spikeStartTick: 480,
          spikeEndTick: 2400,
          duplicateRate: 0,
          emitTimerTicks: 10,
          emitSequence: 0,
          locked: true,
        }),
        makeNodeBase({
          id: 'sink-cyan',
          kind: 'sink',
          x: 810,
          y: 165,
          primaryColor: 'cyan',
          deliveredCount: 0,
          targetCount: 15,
          locked: true,
        }),
        makeNodeBase({
          id: 'sink-amber',
          kind: 'sink',
          x: 810,
          y: 375,
          primaryColor: 'amber',
          deliveredCount: 0,
          targetCount: 15,
          locked: true,
        }),
      ],
      conduits: [],
      packets: [],
      events: [],
      nextEntityId: 1,
      appliedCommands: [],
    };
  }

  if (mode === 'level3') {
    return {
      mode,
      seedStr,
      seedNum,
      rngState: seedNum,
      tick: 0,
      status: 'playing',
      collapsedNodeId: null,
      score: 0,
      deliveredTotal: 0,
      targetTotal: 40,
      duplicatesFiltered: 0,
      batchesEmitted: 0,
      overclockCharge: 70,
      waveIndex: 1,
      waveTicksLeft: 0,
      waveDurationTicks: 0,
      inventory: { router: 1, batcher: 1, cache: 1 },
      rewardChoices: null,
      nodes: [
        makeNodeBase({
          id: 'src-1',
          kind: 'source',
          x: 150,
          y: 185,
          primaryColor: 'cyan',
          secondaryColor: 'amber',
          emitIntervalTicks: 24,
          spikeEmitIntervalTicks: 14,
          spikeStartTick: 540,
          spikeEndTick: 3000,
          duplicateRate: 0.3,
          emitTimerTicks: 10,
          emitSequence: 0,
          locked: true,
        }),
        makeNodeBase({
          id: 'src-2',
          kind: 'source',
          x: 150,
          y: 355,
          primaryColor: 'amber',
          emitIntervalTicks: 28,
          spikeEmitIntervalTicks: 16,
          spikeStartTick: 600,
          spikeEndTick: 3000,
          duplicateRate: 0.25,
          emitTimerTicks: 18,
          emitSequence: 0,
          locked: true,
        }),
        makeNodeBase({
          id: 'sink-cyan',
          kind: 'sink',
          x: 810,
          y: 170,
          primaryColor: 'cyan',
          deliveredCount: 0,
          targetCount: 20,
          locked: true,
        }),
        makeNodeBase({
          id: 'sink-amber',
          kind: 'sink',
          x: 810,
          y: 370,
          primaryColor: 'amber',
          deliveredCount: 0,
          targetCount: 20,
          locked: true,
        }),
      ],
      conduits: [],
      packets: [],
      events: [],
      nextEntityId: 1,
      appliedCommands: [],
    };
  }

  // Daily Endless mode: deterministic map seeded by YYYY-MM-DD
  let rng = seedNum;
  const [s1, r1] = nextRandom(rng);
  const [s2, r2] = nextRandom(s1);
  const [s3, r3] = nextRandom(s2);
  rng = s3;

  const srcY = Math.round(210 + r1 * 120);
  const topSinkY = Math.round(130 + r2 * 70);
  const botSinkY = Math.round(340 + r3 * 70);
  const primaryFirst: PacketColor = r1 > 0.5 ? 'cyan' : 'amber';
  const secondaryFirst: PacketColor = primaryFirst === 'cyan' ? 'amber' : 'cyan';

  return {
    mode: 'daily',
    seedStr,
    seedNum,
    rngState: rng,
    tick: 0,
    status: 'playing',
    collapsedNodeId: null,
    score: 0,
    deliveredTotal: 0,
    targetTotal: 0,
    duplicatesFiltered: 0,
    batchesEmitted: 0,
    overclockCharge: 50,
    waveIndex: 1,
    waveTicksLeft: 1500, // 25s waves
    waveDurationTicks: 1500,
    inventory: { router: 1, batcher: 1, cache: 1 },
    rewardChoices: null,
    nodes: [
      makeNodeBase({
        id: 'src-1',
        kind: 'source',
        x: 145,
        y: srcY,
        primaryColor: primaryFirst,
        secondaryColor: secondaryFirst,
        emitIntervalTicks: 24,
        spikeEmitIntervalTicks: 14,
        spikeStartTick: 960,
        spikeEndTick: 1440,
        duplicateRate: 0.18,
        emitTimerTicks: 12,
        emitSequence: 0,
        locked: true,
      }),
      makeNodeBase({
        id: 'sink-1',
        kind: 'sink',
        x: 815,
        y: topSinkY,
        primaryColor: 'cyan',
        deliveredCount: 0,
        locked: true,
      }),
      makeNodeBase({
        id: 'sink-2',
        kind: 'sink',
        x: 815,
        y: botSinkY,
        primaryColor: 'amber',
        deliveredCount: 0,
        locked: true,
      }),
    ],
    conduits: [],
    packets: [],
    events: [],
    nextEntityId: 1,
    appliedCommands: [],
  };
}

export function spawnDailyWaveSource(world: WorldState): void {
  if (world.waveIndex !== 3 && world.waveIndex !== 5) return;
  const [s1, r1] = nextRandom(world.rngState);
  const [s2, r2] = nextRandom(s1);
  world.rngState = s2;

  const y = world.waveIndex === 3 ? 135 + Math.round(r1 * 40) : 375 + Math.round(r1 * 40);
  const color: PacketColor = r2 > 0.5 ? 'cyan' : 'amber';
  const id = `src-${world.waveIndex}`;

  world.nodes.push(
    makeNodeBase({
      id,
      kind: 'source',
      x: 145,
      y,
      primaryColor: color,
      secondaryColor: world.waveIndex === 5 ? (color === 'cyan' ? 'amber' : 'cyan') : undefined,
      emitIntervalTicks: Math.max(14, 24 - world.waveIndex * 2),
      spikeEmitIntervalTicks: 12,
      spikeStartTick: world.tick + 900,
      spikeEndTick: world.tick + 1440,
      duplicateRate: Math.min(0.4, 0.18 + world.waveIndex * 0.04),
      emitTimerTicks: 20,
      emitSequence: 0,
      locked: true,
    })
  );
}

export function applyRewardChoice(world: WorldState, option: RewardOption): void {
  if (option.kind === 'overclock') {
    world.overclockCharge = Math.min(100, world.overclockCharge + option.amount);
  } else {
    const k: ModuleKind = option.kind;
    world.inventory[k] += option.amount;
  }
}
