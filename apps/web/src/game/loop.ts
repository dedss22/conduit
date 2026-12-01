import {
  applyCommand,
  FIXED_DT,
  PlayerCommand,
  stepTick,
  WorldState,
} from '@conduit/engine';
import { ProceduralAudio } from './audio.js';
import { ConduitRenderer, RenderInteractionState } from './renderer.js';

export type ClientCommand = PlayerCommand extends infer T
  ? T extends PlayerCommand
    ? Omit<T, 'tick'>
    : never
  : never;

export class ConduitGameRunner {
  private world: WorldState;
  private renderer: ConduitRenderer;
  private audio: ProceduralAudio;
  private canvas: HTMLCanvasElement | null = null;
  private rafId: number | null = null;
  private lastTimeMs = 0;
  private accumulator = 0;
  private speedMult: 1 | 2 = 1;
  private paused = false;
  private hitStopFrames = 0;
  private shakeAmount = 0;
  private elapsedSec = 0;
  private onHudSync: (world: WorldState) => void;
  private interaction: RenderInteractionState = {
    dragWireFromId: null,
    pointerWorld: null,
    hoveredNodeId: null,
    hoveredConduitId: null,
    placingModule: null,
    overclockAiming: false,
  };

  constructor(
    initialWorld: WorldState,
    audio: ProceduralAudio,
    onHudSync: (world: WorldState) => void
  ) {
    this.world = initialWorld;
    this.renderer = new ConduitRenderer();
    this.audio = audio;
    this.onHudSync = onHudSync;
  }

  getWorld(): WorldState {
    return this.world;
  }

  getRenderer(): ConduitRenderer {
    return this.renderer;
  }

  setWorld(next: WorldState): void {
    this.world = next;
    this.accumulator = 0;
    this.hitStopFrames = 0;
    this.shakeAmount = 0;
    this.paused = false;
    this.onHudSync(this.world);
  }

  setInteraction(partial: Partial<RenderInteractionState>): void {
    this.interaction = { ...this.interaction, ...partial };
  }

  getInteraction(): RenderInteractionState {
    return this.interaction;
  }

  setSpeed(mult: 1 | 2): void {
    this.speedMult = mult;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  dispatchCommand(cmdWithoutTick: ClientCommand): boolean {
    const cmd = { ...cmdWithoutTick, tick: this.world.tick } as PlayerCommand;
    const accepted = applyCommand(this.world, cmd);
    if (accepted) {
      this.renderer.ingestEvents(this.world.events);
      this.audio.handleEvents(this.world.events);
      if (cmd.type === 'TRIGGER_OVERCLOCK') {
        this.hitStopFrames = 3;
        this.shakeAmount = 5.5;
      }
      this.onHudSync(this.world);
    }
    return accepted;
  }

  mount(canvas: HTMLCanvasElement): () => void {
    this.canvas = canvas;
    this.lastTimeMs = performance.now();

    const frame = (nowMs: number) => {
      const rawDt = Math.min(0.1, Math.max(0, (nowMs - this.lastTimeMs) / 1000));
      this.lastTimeMs = nowMs;
      this.elapsedSec += rawDt;

      if (this.hitStopFrames > 0) {
        this.hitStopFrames -= 1;
      } else if (!this.paused && this.world.status === 'playing') {
        this.accumulator += rawDt * this.speedMult;
        let stepped = false;
        while (this.accumulator >= FIXED_DT && this.world.status === 'playing') {
          stepTick(this.world);
          this.accumulator -= FIXED_DT;
          stepped = true;

          if (this.world.events.length > 0) {
            this.renderer.ingestEvents(this.world.events);
            this.audio.handleEvents(this.world.events);
            if (this.world.events.some((e) => e.type === 'COLLAPSED')) {
              this.shakeAmount = 8;
            }
          }
        }
        if (stepped) {
          const avgCong =
            this.world.conduits.length > 0
              ? this.world.conduits.reduce((sum, c) => sum + c.congestionRatio, 0) /
                this.world.conduits.length
              : 0;
          this.audio.updateCongestion(avgCong);
          if (this.world.tick % 6 === 0 || this.world.status !== 'playing') {
            this.onHudSync(this.world);
          }
        }
      }

      this.renderer.stepEffects();
      this.shakeAmount *= 0.86;
      this.drawCurrentFrame();
      this.rafId = requestAnimationFrame(frame);
    };

    this.rafId = requestAnimationFrame(frame);
    return () => {
      if (this.rafId !== null) cancelAnimationFrame(this.rafId);
      this.rafId = null;
      this.canvas = null;
    };
  }

  private drawCurrentFrame(): void {
    if (!this.canvas) return;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(rect.width * dpr);
    const targetH = Math.round(rect.height * dpr);
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }

    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;

    this.renderer.render(
      ctx,
      rect.width,
      rect.height,
      this.world,
      this.interaction,
      this.shakeAmount,
      this.elapsedSec
    );
  }
}
