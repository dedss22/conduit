import { applyRewardChoice, createDailyRewardChoices, makeNodeBase, spawnDailyWaveSource } from './levels.js';
import { nextRandom } from './prng.js';
import {
  CONDUIT_MIN_GAP,
  CONDUIT_SPEED,
  Conduit,
  NodeState,
  OVERCLOCK_DURATION_TICKS,
  OVERCLOCK_RADIUS,
  Packet,
  PacketColor,
  PlayerCommand,
  SPIKE_WARNING_TICKS,
  WorldState,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './types.js';

function getNode(world: WorldState, id: string): NodeState | undefined {
  return world.nodes.find((n) => n.id === id);
}

function getOutgoingConduits(world: WorldState, nodeId: string): Conduit[] {
  return world.conduits.filter((c) => c.fromId === nodeId);
}

function getIncomingConduits(world: WorldState, nodeId: string): Conduit[] {
  return world.conduits.filter((c) => c.toId === nodeId);
}

function clampPos(x: number, y: number): { x: number; y: number } {
  return {
    x: Math.max(70, Math.min(WORLD_WIDTH - 70, Math.round(x))),
    y: Math.max(68, Math.min(WORLD_HEIGHT - 68, Math.round(y))),
  };
}

/**
 * BFS downstream from a given conduit to infer which Sink color it feeds.
 */
function inferDownstreamColor(world: WorldState, startNodeId: string): PacketColor | null {
  const visited = new Set<string>();
  const queue = [startNodeId];
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (visited.has(id)) continue;
    visited.add(id);
    const node = getNode(world, id);
    if (!node) continue;
    if (node.kind === 'sink') return node.primaryColor;
    for (const out of getOutgoingConduits(world, id)) {
      queue.push(out.toId);
    }
  }
  return null;
}

/**
 * Rebuilds default Router port mappings whenever graph topology changes.
 */
export function refreshRouterMappings(world: WorldState): void {
  for (const node of world.nodes) {
    if (node.kind !== 'router') continue;
    const outs = getOutgoingConduits(world, node.id);
    const nextMap: Record<string, PacketColor> = {};
    let fallbackToggle: PacketColor = 'cyan';
    for (const out of outs) {
      const inferred = inferDownstreamColor(world, out.toId);
      if (inferred) {
        nextMap[out.id] = inferred;
      } else if (node.routerMap[out.id]) {
        nextMap[out.id] = node.routerMap[out.id]!;
      } else {
        nextMap[out.id] = fallbackToggle;
        fallbackToggle = fallbackToggle === 'cyan' ? 'amber' : 'cyan';
      }
    }
    node.routerMap = nextMap;
  }
}

function hasPath(world: WorldState, fromId: string, targetId: string): boolean {
  const visited = new Set<string>();
  const stack = [fromId];
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (id === targetId) return true;
    if (visited.has(id)) continue;
    visited.add(id);
    for (const out of getOutgoingConduits(world, id)) {
      stack.push(out.toId);
    }
  }
  return false;
}

function canConnect(world: WorldState, fromId: string, toId: string): boolean {
  if (fromId === toId) return false;
  const from = getNode(world, fromId);
  const to = getNode(world, toId);
  if (!from || !to) return false;
  if (from.kind === 'sink' || to.kind === 'source') return false;
  if (world.conduits.some((c) => c.fromId === fromId && c.toId === toId)) return false;
  // Prevent cycles so flow remains a clean DAG
  if (hasPath(world, toId, fromId)) return false;
  // Non-router modules and sources have single clean output unless router splits up to 3
  const maxOuts = from.kind === 'router' ? 3 : 2;
  if (getOutgoingConduits(world, fromId).length >= maxOuts) return false;
  return true;
}

function createConduit(world: WorldState, fromId: string, toId: string): Conduit {
  const id = `c-${world.nextEntityId++}`;
  const conduit: Conduit = {
    id,
    fromId,
    toId,
    congestionRatio: 0,
    overclockTicks: 0,
  };
  world.conduits.push(conduit);
  return conduit;
}

function removeConduitInternal(world: WorldState, conduitId: string): void {
  world.conduits = world.conduits.filter((c) => c.id !== conduitId);
  world.packets = world.packets.filter((p) => p.conduitId !== conduitId);
}

export function applyCommand(world: WorldState, cmd: PlayerCommand): boolean {
  if (world.status === 'won' || world.status === 'collapsed') return false;

  if (world.status === 'choosing_reward') {
    if (cmd.type !== 'CHOOSE_REWARD' || !world.rewardChoices) return false;
    const option = world.rewardChoices[cmd.optionIndex];
    if (!option) return false;
    applyRewardChoice(world, option);
    world.rewardChoices = null;
    world.waveIndex += 1;
    world.waveTicksLeft = world.waveDurationTicks;
    world.status = 'playing';
    for (const node of world.nodes) {
      if (node.kind === 'source') {
        node.emitIntervalTicks = Math.max(12, (node.emitIntervalTicks ?? 24) - 2);
        node.duplicateRate = Math.min(0.45, (node.duplicateRate ?? 0.18) + 0.04);
      }
    }
    spawnDailyWaveSource(world);
    world.appliedCommands.push(cmd);
    return true;
  }

  switch (cmd.type) {
    case 'CONNECT_CONDUIT': {
      if (!canConnect(world, cmd.fromId, cmd.toId)) return false;
      createConduit(world, cmd.fromId, cmd.toId);
      refreshRouterMappings(world);
      world.appliedCommands.push(cmd);
      return true;
    }

    case 'REMOVE_CONDUIT': {
      const exists = world.conduits.some((c) => c.id === cmd.conduitId);
      if (!exists) return false;
      removeConduitInternal(world, cmd.conduitId);
      refreshRouterMappings(world);
      world.appliedCommands.push(cmd);
      return true;
    }

    case 'PLACE_MODULE': {
      if (world.inventory[cmd.kind] <= 0) return false;
      const pos = clampPos(cmd.x, cmd.y);
      const id = `${cmd.kind}-${world.nextEntityId++}`;
      world.inventory[cmd.kind] -= 1;
      world.nodes.push(
        makeNodeBase({
          id,
          kind: cmd.kind,
          x: pos.x,
          y: pos.y,
          primaryColor: 'cyan',
          locked: false,
        })
      );
      world.appliedCommands.push(cmd);
      return true;
    }

    case 'SPLICE_MODULE': {
      if (world.inventory[cmd.kind] <= 0) return false;
      const conduit = world.conduits.find((c) => c.id === cmd.conduitId);
      if (!conduit) return false;
      const pos = clampPos(cmd.x, cmd.y);
      const modId = `${cmd.kind}-${world.nextEntityId++}`;
      world.inventory[cmd.kind] -= 1;
      world.nodes.push(
        makeNodeBase({
          id: modId,
          kind: cmd.kind,
          x: pos.x,
          y: pos.y,
          primaryColor: 'cyan',
          locked: false,
        })
      );

      const firstHalf = createConduit(world, conduit.fromId, modId);
      const secondHalf = createConduit(world, modId, conduit.toId);
      firstHalf.overclockTicks = conduit.overclockTicks;
      secondHalf.overclockTicks = conduit.overclockTicks;

      // Preserve in-flight packets smoothly across the two halves
      for (const pkt of world.packets) {
        if (pkt.conduitId !== conduit.id) continue;
        if (pkt.t < 0.5) {
          pkt.conduitId = firstHalf.id;
          pkt.t = Math.min(0.95, pkt.t * 2);
        } else {
          pkt.conduitId = secondHalf.id;
          pkt.t = Math.max(0.05, (pkt.t - 0.5) * 2);
        }
        pkt.stalled = false;
      }

      world.conduits = world.conduits.filter((c) => c.id !== conduit.id);
      refreshRouterMappings(world);
      world.appliedCommands.push(cmd);
      return true;
    }

    case 'REMOVE_NODE': {
      const node = getNode(world, cmd.nodeId);
      if (!node || node.locked) return false;
      if (node.kind === 'router' || node.kind === 'batcher' || node.kind === 'cache') {
        world.inventory[node.kind] += 1;
      }
      const related = world.conduits.filter((c) => c.fromId === node.id || c.toId === node.id);
      for (const c of related) {
        removeConduitInternal(world, c.id);
      }
      world.nodes = world.nodes.filter((n) => n.id !== node.id);
      refreshRouterMappings(world);
      world.appliedCommands.push(cmd);
      return true;
    }

    case 'CYCLE_ROUTER': {
      const node = getNode(world, cmd.nodeId);
      if (!node || node.kind !== 'router') return false;
      const outs = getOutgoingConduits(world, node.id);
      if (outs.length === 0) return false;
      if (outs.length === 2) {
        const a = outs[0]!;
        const b = outs[1]!;
        const colorA = node.routerMap[a.id] ?? 'cyan';
        const colorB = node.routerMap[b.id] ?? 'amber';
        node.routerMap[a.id] = colorB === colorA ? (colorA === 'cyan' ? 'amber' : 'cyan') : colorB;
        node.routerMap[b.id] = colorA;
      } else {
        for (const out of outs) {
          node.routerMap[out.id] = node.routerMap[out.id] === 'cyan' ? 'amber' : 'cyan';
        }
      }
      world.appliedCommands.push(cmd);
      return true;
    }

    case 'TRIGGER_OVERCLOCK': {
      if (world.overclockCharge < 100) return false;
      world.overclockCharge = 0;
      const rSq = OVERCLOCK_RADIUS * OVERCLOCK_RADIUS;
      for (const node of world.nodes) {
        const dx = node.x - cmd.x;
        const dy = node.y - cmd.y;
        if (dx * dx + dy * dy <= rSq) {
          node.overclockTicks = OVERCLOCK_DURATION_TICKS;
          node.collapseTicks = 0;
          // Purge duplicate packets queued inside the blast radius
          const before = node.inputQueue.length;
          node.inputQueue = node.inputQueue.filter((p) => !p.isDuplicate);
          const purged = before - node.inputQueue.length;
          if (purged > 0) {
            world.duplicatesFiltered += purged;
            world.score += purged * 5;
          }
        }
      }
      for (const c of world.conduits) {
        const from = getNode(world, c.fromId);
        const to = getNode(world, c.toId);
        if (!from || !to) continue;
        const mx = (from.x + to.x) * 0.5;
        const my = (from.y + to.y) * 0.5;
        const dx = mx - cmd.x;
        const dy = my - cmd.y;
        if (dx * dx + dy * dy <= rSq) {
          c.overclockTicks = OVERCLOCK_DURATION_TICKS;
        }
      }
      world.packets = world.packets.filter((pkt) => {
        if (!pkt.isDuplicate) return true;
        const c = world.conduits.find((cond) => cond.id === pkt.conduitId);
        if (!c || c.overclockTicks <= 0) return true;
        world.duplicatesFiltered += 1;
        world.score += 5;
        return false;
      });
      world.events.push({
        tick: world.tick,
        type: 'OVERCLOCK',
        x: cmd.x,
        y: cmd.y,
      });
      world.appliedCommands.push(cmd);
      return true;
    }

    case 'CHOOSE_REWARD':
      return false;
  }
}

function canAcceptOnConduitStart(world: WorldState, conduitId: string): boolean {
  for (const pkt of world.packets) {
    if (pkt.conduitId === conduitId && pkt.t < CONDUIT_MIN_GAP) {
      return false;
    }
  }
  return true;
}

function spawnPacketOnConduit(
  world: WorldState,
  conduit: Conduit,
  color: PacketColor,
  weight: number,
  isDuplicate: boolean
): void {
  world.packets.push({
    id: world.nextEntityId++,
    color,
    weight,
    isDuplicate,
    conduitId: conduit.id,
    t: 0,
    stalled: false,
    createdTick: world.tick,
  });
}

function stepSources(world: WorldState): void {
  for (const node of world.nodes) {
    if (node.kind !== 'source') continue;

    const spikeStart = node.spikeStartTick ?? Number.MAX_SAFE_INTEGER;
    const spikeEnd = node.spikeEndTick ?? 0;

    if (world.tick === spikeStart - SPIKE_WARNING_TICKS) {
      node.spikeWarningTicks = SPIKE_WARNING_TICKS;
      world.events.push({
        tick: world.tick,
        type: 'SPIKE_WARNING',
        nodeId: node.id,
        x: node.x,
        y: node.y,
      });
    }
    if (node.spikeWarningTicks > 0) {
      node.spikeWarningTicks -= 1;
    }
    if (world.tick === spikeStart) {
      world.events.push({
        tick: world.tick,
        type: 'SPIKE_START',
        nodeId: node.id,
        x: node.x,
        y: node.y,
      });
    }

    const inSpike = world.tick >= spikeStart && world.tick <= spikeEnd;
    const baseInterval = inSpike
      ? (node.spikeEmitIntervalTicks ?? node.emitIntervalTicks ?? 16)
      : (node.emitIntervalTicks ?? 24);
    const interval = node.overclockTicks > 0 ? Math.max(6, Math.floor(baseInterval * 0.65)) : baseInterval;

    node.emitTimerTicks = (node.emitTimerTicks ?? 0) - 1;
    if (node.emitTimerTicks > 0) continue;

    const outs = getOutgoingConduits(world, node.id);
    if (outs.length === 0) {
      node.emitTimerTicks = 4;
      continue;
    }

    const seq = node.emitSequence ?? 0;
    const targetOut = outs[seq % outs.length]!;
    if (!canAcceptOnConduitStart(world, targetOut.id)) {
      node.emitTimerTicks = 2;
      continue;
    }

    node.emitTimerTicks = interval;
    node.emitSequence = seq + 1;

    let color: PacketColor = node.primaryColor;
    if (node.secondaryColor) {
      const [s, r] = nextRandom(world.rngState);
      world.rngState = s;
      color = r < 0.5 ? node.primaryColor : node.secondaryColor;
    }

    let isDuplicate = false;
    const dupRate = node.duplicateRate ?? 0;
    if (dupRate > 0) {
      const [s, r] = nextRandom(world.rngState);
      world.rngState = s;
      isDuplicate = r < dupRate;
    }

    spawnPacketOnConduit(world, targetOut, color, 1, isDuplicate);
  }
}

function stepConduitsAndDeliveries(world: WorldState): void {
  // Group packets per conduit sorted from front (highest t) to back (lowest t)
  const byConduit = new Map<string, Packet[]>();
  for (const pkt of world.packets) {
    let list = byConduit.get(pkt.conduitId);
    if (!list) {
      list = [];
      byConduit.set(pkt.conduitId, list);
    }
    list.push(pkt);
  }

  const removePacketIds = new Set<number>();

  for (const conduit of world.conduits) {
    const list = byConduit.get(conduit.id);
    if (!list || list.length === 0) {
      conduit.congestionRatio = Math.max(0, conduit.congestionRatio - 0.05);
      continue;
    }

    list.sort((a, b) => b.t - a.t);
    const speed = conduit.overclockTicks > 0 ? CONDUIT_SPEED * 1.9 : CONDUIT_SPEED;
    const target = getNode(world, conduit.toId);
    let stalledCount = 0;

    for (let i = 0; i < list.length; i++) {
      const pkt = list[i]!;
      const ahead = i > 0 ? list[i - 1]! : null;
      const maxT = ahead ? Math.max(0, ahead.t - CONDUIT_MIN_GAP) : 1.0;
      const nextT = Math.min(maxT, pkt.t + speed);

      if (nextT >= 1.0 && target) {
        if (target.kind === 'cache' && pkt.isDuplicate) {
          removePacketIds.add(pkt.id);
          world.duplicatesFiltered += 1;
          world.overclockCharge = Math.min(100, world.overclockCharge + 10);
          world.score += 5;
          world.events.push({
            tick: world.tick,
            type: 'CACHE_HIT',
            nodeId: target.id,
            color: pkt.color,
            x: target.x,
            y: target.y,
          });
          continue;
        }

        if (target.inputQueue.length < target.queueCapacity) {
          pkt.t = 1.0;
          pkt.stalled = false;
          target.inputQueue.push(pkt);
          removePacketIds.add(pkt.id);
          continue;
        }

        pkt.t = 0.99;
        pkt.stalled = true;
        stalledCount += 1;
      } else {
        const blockedByAhead = ahead !== null && ahead.stalled && nextT >= ahead.t - CONDUIT_MIN_GAP - 0.0005;
        pkt.stalled = blockedByAhead;
        if (pkt.stalled) stalledCount += 1;
        pkt.t = nextT;
      }
    }

    const queueRatio = target ? target.inputQueue.length / target.queueCapacity : 0;
    const stallRatio = Math.min(1, stalledCount / 4);
    const instantRatio = Math.min(1, Math.max(queueRatio, stallRatio));
    conduit.congestionRatio = conduit.congestionRatio * 0.8 + instantRatio * 0.2;
  }

  if (removePacketIds.size > 0) {
    world.packets = world.packets.filter((p) => !removePacketIds.has(p.id));
  }
}

function pickRouterOutput(world: WorldState, router: NodeState, color: PacketColor): Conduit | null {
  const outs = getOutgoingConduits(world, router.id);
  if (outs.length === 0) return null;
  const preferred = outs.filter((c) => router.routerMap[c.id] === color);
  const candidates = preferred.length > 0 ? preferred : outs;
  for (const c of candidates) {
    if (canAcceptOnConduitStart(world, c.id)) return c;
  }
  return null;
}

function stepNodes(world: WorldState): void {
  for (const node of world.nodes) {
    if (node.overclockTicks > 0) node.overclockTicks -= 1;
    if (node.cooldownTicks > 0) node.cooldownTicks -= 1;

    if (node.kind === 'source') continue;

    if (node.cooldownTicks === 0 && node.inputQueue.length > 0) {
      if (node.kind === 'sink') {
        const pkt = node.inputQueue.shift()!;
        const baseCd = node.maxCooldownTicks;
        const effectiveCd = node.overclockTicks > 0 ? Math.max(8, Math.floor(baseCd * 0.5)) : baseCd;

        if (!pkt.isDuplicate && pkt.color === node.primaryColor) {
          node.deliveredCount = (node.deliveredCount ?? 0) + pkt.weight;
          world.deliveredTotal += pkt.weight;
          world.score += pkt.weight * 10;
          node.cooldownTicks = effectiveCd;
          world.events.push({
            tick: world.tick,
            type: 'DELIVERED',
            nodeId: node.id,
            color: pkt.color,
            x: node.x,
            y: node.y,
            weight: pkt.weight,
          });
        } else {
          // Wrong color or duplicate packet wastes Sink processing time
          node.cooldownTicks = effectiveCd + 12;
          world.events.push({
            tick: world.tick,
            type: 'WRONG_COLOR',
            nodeId: node.id,
            color: pkt.color,
            x: node.x,
            y: node.y,
          });
        }
      } else if (node.kind === 'router') {
        const pkt = node.inputQueue[0]!;
        const out = pickRouterOutput(world, node, pkt.color);
        if (out) {
          node.inputQueue.shift();
          spawnPacketOnConduit(world, out, pkt.color, pkt.weight, pkt.isDuplicate);
          node.cooldownTicks = node.overclockTicks > 0 ? 2 : node.maxCooldownTicks;
        }
      } else if (node.kind === 'batcher') {
        const outs = getOutgoingConduits(world, node.id);
        const out = outs.find((c) => canAcceptOnConduitStart(world, c.id));
        const pkt = node.inputQueue[0]!;

        if (pkt.isDuplicate) {
          // Duplicates cannot be compacted; they pass straight through if an output exists
          if (out) {
            node.inputQueue.shift();
            spawnPacketOnConduit(world, out, pkt.color, pkt.weight, true);
            node.cooldownTicks = node.overclockTicks > 0 ? 2 : node.maxCooldownTicks;
          }
        } else if (node.batchCount === 0 || node.batchColor === pkt.color) {
          node.inputQueue.shift();
          node.batchColor = pkt.color;
          node.batchCount += 1;
          node.cooldownTicks = node.overclockTicks > 0 ? 2 : 3;

          if (node.batchCount >= 3 && out) {
            const emitColor = node.batchColor;
            node.batchCount = 0;
            node.batchColor = null;
            world.batchesEmitted += 1;
            spawnPacketOnConduit(world, out, emitColor, 3, false);
            world.events.push({
              tick: world.tick,
              type: 'BATCH_EMIT',
              nodeId: node.id,
              color: emitColor,
              x: node.x,
              y: node.y,
              weight: 3,
            });
          } else if (node.batchCount >= 3 && !out) {
            // Hold batch at 3 until output clears; keep packet out of inputQueue but wait
            node.batchCount = 3;
          }
        } else if (outs.length > 0 && out) {
          // Different color arrived while batcher is locked on another color: flush partial or pass through
          node.inputQueue.shift();
          spawnPacketOnConduit(world, out, pkt.color, pkt.weight, false);
          node.cooldownTicks = node.maxCooldownTicks;
        }
      } else if (node.kind === 'cache') {
        const outs = getOutgoingConduits(world, node.id);
        const out = outs.find((c) => canAcceptOnConduitStart(world, c.id));
        if (out) {
          const pkt = node.inputQueue.shift()!;
          spawnPacketOnConduit(world, out, pkt.color, pkt.weight, pkt.isDuplicate);
          node.cooldownTicks = node.overclockTicks > 0 ? 1 : 2;
        }
      }
    }

    // Also flush pending 3-slot batch if output cleared up
    if (node.kind === 'batcher' && node.batchCount >= 3 && node.batchColor) {
      const outs = getOutgoingConduits(world, node.id);
      const out = outs.find((c) => canAcceptOnConduitStart(world, c.id));
      if (out) {
        const emitColor = node.batchColor;
        node.batchCount = 0;
        node.batchColor = null;
        world.batchesEmitted += 1;
        spawnPacketOnConduit(world, out, emitColor, 3, false);
        world.events.push({
          tick: world.tick,
          type: 'BATCH_EMIT',
          nodeId: node.id,
          color: emitColor,
          x: node.x,
          y: node.y,
          weight: 3,
        });
      }
    }

    // Collapse check: queue full or backed up by stalled packets on incoming conduits
    const incoming = getIncomingConduits(world, node.id);
    const hasIncomingStall = incoming.some((c) =>
      world.packets.some((p) => p.conduitId === c.id && p.stalled && p.t >= 0.7)
    );
    const saturated =
      node.inputQueue.length >= node.queueCapacity ||
      (node.inputQueue.length >= node.queueCapacity - 1 && hasIncomingStall);

    if (saturated) {
      node.collapseTicks += 1;
      if (node.collapseTicks >= node.maxCollapseTicks) {
        world.status = 'collapsed';
        world.collapsedNodeId = node.id;
        world.events.push({
          tick: world.tick,
          type: 'COLLAPSED',
          nodeId: node.id,
          x: node.x,
          y: node.y,
        });
        return;
      }
    } else if (node.collapseTicks > 0) {
      node.collapseTicks = Math.max(0, node.collapseTicks - 2);
    }
  }
}

export function stepTick(world: WorldState, commandsForTick?: PlayerCommand[]): void {
  world.events = [];

  if (commandsForTick) {
    for (const cmd of commandsForTick) {
      applyCommand(world, cmd);
    }
  }

  if (world.status !== 'playing') return;

  world.tick += 1;

  for (const c of world.conduits) {
    if (c.overclockTicks > 0) c.overclockTicks -= 1;
  }

  stepSources(world);
  stepConduitsAndDeliveries(world);
  stepNodes(world);

  if (world.status !== 'playing') return;

  if (world.mode !== 'daily' && world.targetTotal > 0 && world.deliveredTotal >= world.targetTotal) {
    world.status = 'won';
    world.events.push({
      tick: world.tick,
      type: 'WAVE_CLEAR',
    });
    return;
  }

  if (world.mode === 'daily') {
    world.waveTicksLeft -= 1;
    if (world.waveTicksLeft <= 0) {
      world.status = 'choosing_reward';
      world.rewardChoices = createDailyRewardChoices(world);
      world.score += world.waveIndex * 50;
      world.events.push({
        tick: world.tick,
        type: 'WAVE_CLEAR',
      });
    }
  }
}
