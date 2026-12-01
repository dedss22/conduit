import { createWorld } from './levels.js';
import { applyCommand, stepTick } from './simulation.js';
import { GameMode, GameStatus, PlayerCommand } from './types.js';

export interface ReplayPayload {
  mode: GameMode;
  dateStr: string;
  commands: PlayerCommand[];
  claimedScore: number;
  finalTick: number;
}

export interface ReplayVerificationResult {
  valid: boolean;
  simulatedScore: number;
  deliveredTotal: number;
  duplicatesFiltered: number;
  batchesEmitted: number;
  waveIndex: number;
  status: GameStatus;
  reason?: string;
}

const MAX_REPLAY_TICKS = 108_000; // 30 minutes at 60Hz

/**
 * Deterministically re-simulates an entire run from tick 0 using the exact
 * recorded PlayerCommand log to verify leaderboard scores server-side.
 */
export function verifyRun(payload: ReplayPayload): ReplayVerificationResult {
  if (!Number.isInteger(payload.finalTick) || payload.finalTick < 0 || payload.finalTick > MAX_REPLAY_TICKS) {
    return {
      valid: false,
      simulatedScore: 0,
      deliveredTotal: 0,
      duplicatesFiltered: 0,
      batchesEmitted: 0,
      waveIndex: 1,
      status: 'playing',
      reason: 'finalTick out of allowed bounds',
    };
  }

  const world = createWorld(payload.mode, payload.dateStr);
  const byTick = new Map<number, PlayerCommand[]>();

  for (const cmd of payload.commands) {
    if (!Number.isInteger(cmd.tick) || cmd.tick < 0 || cmd.tick > payload.finalTick) {
      return {
        valid: false,
        simulatedScore: 0,
        deliveredTotal: 0,
        duplicatesFiltered: 0,
        batchesEmitted: 0,
        waveIndex: 1,
        status: 'playing',
        reason: `command tick ${cmd.tick} outside run window`,
      };
    }
    let list = byTick.get(cmd.tick);
    if (!list) {
      list = [];
      byTick.set(cmd.tick, list);
    }
    list.push(cmd);
  }

  for (let t = 0; t < payload.finalTick; t++) {
    const cmds = byTick.get(t);
    if (cmds) {
      for (const cmd of cmds) {
        if (!applyCommand(world, cmd)) {
          return {
            valid: false,
            simulatedScore: world.score,
            deliveredTotal: world.deliveredTotal,
            duplicatesFiltered: world.duplicatesFiltered,
            batchesEmitted: world.batchesEmitted,
            waveIndex: world.waveIndex,
            status: world.status,
            reason: `invalid command ${cmd.type} at tick ${t}`,
          };
        }
      }
    }

    if (world.status === 'playing') {
      stepTick(world);
    }
  }

  const finalCmds = byTick.get(payload.finalTick);
  if (finalCmds) {
    for (const cmd of finalCmds) {
      if (!applyCommand(world, cmd)) {
        return {
          valid: false,
          simulatedScore: world.score,
          deliveredTotal: world.deliveredTotal,
          duplicatesFiltered: world.duplicatesFiltered,
          batchesEmitted: world.batchesEmitted,
          waveIndex: world.waveIndex,
          status: world.status,
          reason: `invalid command ${cmd.type} at tick ${payload.finalTick}`,
        };
      }
    }
  }

  const scoreMatches = world.score === payload.claimedScore;
  return {
    valid: scoreMatches,
    simulatedScore: world.score,
    deliveredTotal: world.deliveredTotal,
    duplicatesFiltered: world.duplicatesFiltered,
    batchesEmitted: world.batchesEmitted,
    waveIndex: world.waveIndex,
    status: world.status,
    reason: scoreMatches ? undefined : `claimedScore ${payload.claimedScore} != simulatedScore ${world.score}`,
  };
}
