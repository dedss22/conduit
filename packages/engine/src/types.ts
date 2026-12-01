export type PacketColor = 'cyan' | 'amber';

export type ModuleKind = 'router' | 'batcher' | 'cache';
export type NodeKind = 'source' | 'sink' | ModuleKind;

export type GameMode = 'level1' | 'level2' | 'level3' | 'daily';

export type GameStatus = 'playing' | 'choosing_reward' | 'won' | 'collapsed';

export interface Packet {
  id: number;
  color: PacketColor;
  weight: number;
  isDuplicate: boolean;
  conduitId: string;
  /** Normalized progress along conduit [0..1] */
  t: number;
  stalled: boolean;
  createdTick: number;
}

export interface NodeState {
  id: string;
  kind: NodeKind;
  x: number;
  y: number;
  /** For sources: emission colors; for sinks: accepted target color */
  primaryColor: PacketColor;
  secondaryColor?: PacketColor;
  /** Source-specific emission schedule */
  emitIntervalTicks?: number;
  spikeEmitIntervalTicks?: number;
  spikeStartTick?: number;
  spikeEndTick?: number;
  duplicateRate?: number;
  emitTimerTicks?: number;
  emitSequence?: number;
  /** Sink progress */
  deliveredCount?: number;
  targetCount?: number;
  /** Queue & backpressure */
  inputQueue: Packet[];
  queueCapacity: number;
  cooldownTicks: number;
  maxCooldownTicks: number;
  collapseTicks: number;
  maxCollapseTicks: number;
  /** Batcher state */
  batchColor: PacketColor | null;
  batchCount: number;
  /** Router port mapping: conduitId -> PacketColor */
  routerMap: Record<string, PacketColor>;
  /** Overclock remaining ticks */
  overclockTicks: number;
  /** Visual warning countdown ticks before Traffic Spike */
  spikeWarningTicks: number;
  /** Built-in level nodes cannot be deleted */
  locked: boolean;
}

export interface Conduit {
  id: string;
  fromId: string;
  toId: string;
  /** Normalized congestion [0..1] for rendering Cyan -> Amber -> Coral */
  congestionRatio: number;
  overclockTicks: number;
}

export type SimEventType =
  | 'DELIVERED'
  | 'BATCH_EMIT'
  | 'CACHE_HIT'
  | 'OVERCLOCK'
  | 'SPIKE_START'
  | 'SPIKE_WARNING'
  | 'WAVE_CLEAR'
  | 'WRONG_COLOR'
  | 'COLLAPSED';

export interface SimEvent {
  tick: number;
  type: SimEventType;
  nodeId?: string;
  color?: PacketColor;
  x?: number;
  y?: number;
  weight?: number;
}

export type RewardKind = 'router' | 'batcher' | 'cache' | 'overclock';

export interface RewardOption {
  id: string;
  kind: RewardKind;
  amount: number;
}

export type PlayerCommand =
  | {
      tick: number;
      type: 'CONNECT_CONDUIT';
      fromId: string;
      toId: string;
    }
  | {
      tick: number;
      type: 'REMOVE_CONDUIT';
      conduitId: string;
    }
  | {
      tick: number;
      type: 'PLACE_MODULE';
      kind: ModuleKind;
      x: number;
      y: number;
    }
  | {
      tick: number;
      type: 'SPLICE_MODULE';
      kind: ModuleKind;
      conduitId: string;
      x: number;
      y: number;
    }
  | {
      tick: number;
      type: 'REMOVE_NODE';
      nodeId: string;
    }
  | {
      tick: number;
      type: 'CYCLE_ROUTER';
      nodeId: string;
    }
  | {
      tick: number;
      type: 'TRIGGER_OVERCLOCK';
      x: number;
      y: number;
    }
  | {
      tick: number;
      type: 'CHOOSE_REWARD';
      optionIndex: 0 | 1;
    };

export interface WorldState {
  mode: GameMode;
  seedStr: string;
  seedNum: number;
  rngState: number;
  tick: number;
  status: GameStatus;
  collapsedNodeId: string | null;
  score: number;
  deliveredTotal: number;
  targetTotal: number;
  duplicatesFiltered: number;
  batchesEmitted: number;
  overclockCharge: number;
  waveIndex: number;
  waveTicksLeft: number;
  waveDurationTicks: number;
  inventory: Record<ModuleKind, number>;
  rewardChoices: [RewardOption, RewardOption] | null;
  nodes: NodeState[];
  conduits: Conduit[];
  packets: Packet[];
  events: SimEvent[];
  nextEntityId: number;
  /** Recorded commands actually accepted by the simulation */
  appliedCommands: PlayerCommand[];
}

export const WORLD_WIDTH = 960;
export const WORLD_HEIGHT = 540;

export const FIXED_HZ = 60;
export const FIXED_DT = 1 / FIXED_HZ;

export const COLLAPSE_LIMIT_TICKS = 180; // 3.0s
export const SPIKE_WARNING_TICKS = 120; // 2.0s
export const OVERCLOCK_DURATION_TICKS = 240; // 4.0s
export const OVERCLOCK_RADIUS = 175;
export const SINK_COOLDOWN_TICKS = 36; // 0.6s
export const MODULE_COOLDOWN_TICKS = 4;
export const QUEUE_CAPACITY = 6;
export const CONDUIT_SPEED = 0.011;
export const CONDUIT_MIN_GAP = 0.095;
