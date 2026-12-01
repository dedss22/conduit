import {
  ModuleKind,
  NodeState,
  OVERCLOCK_RADIUS,
  PacketColor,
  SimEvent,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  WorldState,
} from '@conduit/engine';
import { buildConduitGeometry, ConduitGeometry, Point, sampleConduitLut } from './bezier.js';

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface Shockwave {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  color: string;
}

export interface RenderInteractionState {
  dragWireFromId: string | null;
  pointerWorld: Point | null;
  hoveredNodeId: string | null;
  hoveredConduitId: string | null;
  placingModule: ModuleKind | null;
  overclockAiming: boolean;
}

const COLORS = {
  bgDeep: '#070B14',
  bgNavy: '#0B1220',
  surface: '#10192B',
  gridDot: '#131E35',
  cyan: '#38BDF8',
  amber: '#F59E0B',
  coral: '#FB7185',
  emerald: '#34D399',
  textLight: '#E2E8F0',
};

function colorHex(c: PacketColor): string {
  return c === 'cyan' ? COLORS.cyan : COLORS.amber;
}

export class ConduitRenderer {
  private gridCanvas: HTMLCanvasElement | null = null;
  private particles: Particle[] = [];
  private shockwaves: Shockwave[] = [];
  private particleCursor = 0;
  private shockCursor = 0;
  private geomCache = new Map<string, ConduitGeometry>();
  private squashTimerByNode = new Map<string, number>();

  constructor() {
    for (let i = 0; i < 256; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 1,
        color: COLORS.cyan,
        size: 2,
      });
    }
    for (let i = 0; i < 16; i++) {
      this.shockwaves.push({
        active: false,
        x: 0,
        y: 0,
        radius: 0,
        maxRadius: 100,
        alpha: 0,
        color: COLORS.cyan,
      });
    }
  }

  private ensureGridCache(): HTMLCanvasElement {
    if (this.gridCanvas) return this.gridCanvas;
    const off = document.createElement('canvas');
    off.width = WORLD_WIDTH;
    off.height = WORLD_HEIGHT;
    const g = off.getContext('2d');
    if (g) {
      const grad = g.createRadialGradient(
        WORLD_WIDTH * 0.5,
        WORLD_HEIGHT * 0.45,
        40,
        WORLD_WIDTH * 0.5,
        WORLD_HEIGHT * 0.5,
        WORLD_WIDTH * 0.72
      );
      grad.addColorStop(0, '#101B33');
      grad.addColorStop(0.55, COLORS.bgNavy);
      grad.addColorStop(1, COLORS.bgDeep);
      g.fillStyle = grad;
      g.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

      g.fillStyle = '#1B2A4A';
      for (let x = 24; x < WORLD_WIDTH; x += 28) {
        for (let y = 24; y < WORLD_HEIGHT; y += 28) {
          g.fillRect(x, y, 1.5, 1.5);
        }
      }
    }
    this.gridCanvas = off;
    return off;
  }

  ingestEvents(events: SimEvent[]): void {
    for (const ev of events) {
      if (ev.type === 'DELIVERED' && ev.x !== undefined && ev.y !== undefined) {
        const col = ev.color === 'amber' ? COLORS.amber : COLORS.emerald;
        this.spawnBurst(ev.x, ev.y, col, (ev.weight ?? 1) > 1 ? 14 : 6, 2.4);
      } else if (ev.type === 'CACHE_HIT' && ev.x !== undefined && ev.y !== undefined) {
        this.spawnBurst(ev.x, ev.y, COLORS.cyan, 10, 2.8);
      } else if (ev.type === 'BATCH_EMIT' && ev.x !== undefined && ev.y !== undefined) {
        this.spawnBurst(ev.x, ev.y, colorHex(ev.color ?? 'cyan'), 8, 2.0);
        if (ev.nodeId) this.squashTimerByNode.set(ev.nodeId, 12);
      } else if (ev.type === 'OVERCLOCK' && ev.x !== undefined && ev.y !== undefined) {
        this.spawnShockwave(ev.x, ev.y, OVERCLOCK_RADIUS, COLORS.cyan);
        this.spawnBurst(ev.x, ev.y, COLORS.cyan, 24, 4.2);
      } else if (ev.type === 'COLLAPSED' && ev.x !== undefined && ev.y !== undefined) {
        this.spawnShockwave(ev.x, ev.y, 140, COLORS.coral);
        this.spawnBurst(ev.x, ev.y, COLORS.coral, 28, 4.5);
      }
    }
  }

  private spawnBurst(x: number, y: number, color: string, count: number, speed: number): void {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleCursor]!;
      this.particleCursor = (this.particleCursor + 1) % this.particles.length;
      const angle = (Math.PI * 2 * i) / count + ((i % 3) - 1) * 0.25;
      const spd = speed * (0.45 + ((i * 37) % 10) / 14);
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * spd;
      p.vy = Math.sin(angle) * spd;
      p.life = 0;
      p.maxLife = 20 + (i % 12);
      p.color = color;
      p.size = 1.8 + (i % 3) * 0.8;
    }
  }

  private spawnShockwave(x: number, y: number, maxRadius: number, color: string): void {
    const sw = this.shockwaves[this.shockCursor]!;
    this.shockCursor = (this.shockCursor + 1) % this.shockwaves.length;
    sw.active = true;
    sw.x = x;
    sw.y = y;
    sw.radius = 12;
    sw.maxRadius = maxRadius;
    sw.alpha = 0.9;
    sw.color = color;
  }

  stepEffects(): void {
    for (const p of this.particles) {
      if (!p.active) continue;
      p.x += p.vx;
      p.y += p.vy;
      p.vx *= 0.94;
      p.vy *= 0.94;
      p.life += 1;
      if (p.life >= p.maxLife) p.active = false;
    }
    for (const sw of this.shockwaves) {
      if (!sw.active) continue;
      sw.radius += (sw.maxRadius - sw.radius) * 0.16 + 2;
      sw.alpha *= 0.9;
      if (sw.alpha < 0.03) sw.active = false;
    }
    for (const [id, val] of this.squashTimerByNode.entries()) {
      if (val <= 1) this.squashTimerByNode.delete(id);
      else this.squashTimerByNode.set(id, val - 1);
    }
  }

  getConduitGeometries(world: WorldState): Map<string, ConduitGeometry> {
    const nodeMap = new Map<string, NodeState>();
    for (const n of world.nodes) nodeMap.set(n.id, n);

    const activeIds = new Set<string>();
    for (const c of world.conduits) {
      activeIds.add(c.id);
      const from = nodeMap.get(c.fromId);
      const to = nodeMap.get(c.toId);
      if (!from || !to) continue;
      const existing = this.geomCache.get(c.id);
      if (
        !existing ||
        existing.p0.x !== from.x ||
        existing.p0.y !== from.y ||
        existing.p3.x !== to.x ||
        existing.p3.y !== to.y
      ) {
        this.geomCache.set(c.id, buildConduitGeometry(from, to));
      }
    }
    for (const key of this.geomCache.keys()) {
      if (!activeIds.has(key)) this.geomCache.delete(key);
    }
    return this.geomCache;
  }

  render(
    ctx: CanvasRenderingContext2D,
    canvasWidth: number,
    canvasHeight: number,
    world: WorldState,
    interaction: RenderInteractionState,
    shakeAmount: number,
    timeSec: number
  ): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const scaleX = canvasWidth / WORLD_WIDTH;
    const scaleY = canvasHeight / WORLD_HEIGHT;

    ctx.save();
    ctx.setTransform(dpr * scaleX, 0, 0, dpr * scaleY, 0, 0);

    if (shakeAmount > 0.2) {
      const sx = Math.sin(timeSec * 55) * shakeAmount;
      const sy = Math.cos(timeSec * 47) * shakeAmount;
      ctx.translate(sx, sy);
    }

    // 1. Static deep navy backdrop + dot grid
    ctx.drawImage(this.ensureGridCache(), 0, 0);

    // 2. Onboarding hint arrow on Level 1 before first conduit is created
    if (world.mode === 'level1' && world.conduits.length === 0 && world.status === 'playing') {
      const src = world.nodes.find((n) => n.kind === 'source');
      const sink = world.nodes.find((n) => n.kind === 'sink');
      if (src && sink) {
        const pulse = (Math.sin(timeSec * 3.5) + 1) * 0.5;
        ctx.save();
        ctx.setLineDash([8, 8]);
        ctx.lineDashOffset = -timeSec * 36;
        ctx.strokeStyle = `rgba(56, 189, 248, ${0.28 + pulse * 0.25})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(src.x + 34, src.y);
        ctx.lineTo(sink.x - 36, sink.y);
        ctx.stroke();
        ctx.restore();
      }
    }

    const geoms = this.getConduitGeometries(world);

    // 3. Conduits (with congestion color + glow)
    for (const conduit of world.conduits) {
      const geom = geoms.get(conduit.id);
      if (!geom) continue;
      const r = conduit.congestionRatio;
      let stroke = COLORS.cyan;
      if (r >= 0.8) stroke = COLORS.coral;
      else if (r >= 0.45) stroke = COLORS.amber;

      const isSpliceHover =
        interaction.hoveredConduitId === conduit.id && interaction.placingModule !== null;
      const jitter = r >= 0.8 ? Math.sin(timeSec * 48 + conduit.fromId.length) * 1.4 : 0;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = isSpliceHover ? COLORS.emerald : stroke;
      ctx.globalAlpha = isSpliceHover ? 0.55 : conduit.overclockTicks > 0 ? 0.45 : 0.22;
      ctx.lineWidth = isSpliceHover ? 11 : 7 + r * 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(geom.p0.x, geom.p0.y + jitter);
      ctx.bezierCurveTo(geom.c1.x, geom.c1.y + jitter, geom.c2.x, geom.c2.y + jitter, geom.p3.x, geom.p3.y);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.strokeStyle = isSpliceHover ? COLORS.emerald : stroke;
      ctx.lineWidth = isSpliceHover ? 3.5 : 2.2 + r * 1.8;
      ctx.beginPath();
      ctx.moveTo(geom.p0.x, geom.p0.y + jitter);
      ctx.bezierCurveTo(geom.c1.x, geom.c1.y + jitter, geom.c2.x, geom.c2.y + jitter, geom.p3.x, geom.p3.y);
      ctx.stroke();
      ctx.restore();
    }

    // 4. Drag wire preview
    if (interaction.dragWireFromId && interaction.pointerWorld) {
      const fromNode = world.nodes.find((n) => n.id === interaction.dragWireFromId);
      if (fromNode) {
        const preview = buildConduitGeometry(fromNode, interaction.pointerWorld);
        ctx.save();
        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = COLORS.cyan;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(preview.p0.x, preview.p0.y);
        ctx.bezierCurveTo(
          preview.c1.x,
          preview.c1.y,
          preview.c2.x,
          preview.c2.y,
          preview.p3.x,
          preview.p3.y
        );
        ctx.stroke();
        ctx.restore();
      }
    }

    // 5. Packets in flight
    for (const pkt of world.packets) {
      const geom = geoms.get(pkt.conduitId);
      if (!geom) continue;
      const pt = sampleConduitLut(geom.lut, pkt.t);
      const col = colorHex(pkt.color);
      const baseSize = pkt.weight > 1 ? 8.5 : 5;

      ctx.save();
      ctx.translate(pt.x, pt.y);
      if (pkt.isDuplicate) {
        // Dotted halo DUP packet
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([2.5, 2.5]);
        ctx.beginPath();
        ctx.arc(0, 0, baseSize + 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(11, 18, 32, 0.9)';
        ctx.beginPath();
        ctx.arc(0, 0, baseSize - 1, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = col;
        ctx.font = '700 7px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('x', 0, 0.5);
      } else {
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = col;
        ctx.globalAlpha = pkt.weight > 1 ? 0.55 : 0.35;
        ctx.beginPath();
        ctx.arc(0, 0, baseSize + 3.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = 1;
        ctx.fillStyle = col;
        if (pkt.weight > 1) {
          ctx.beginPath();
          ctx.roundRect(-baseSize, -baseSize * 0.72, baseSize * 2, baseSize * 1.44, 4);
          ctx.fill();
          ctx.fillStyle = COLORS.bgDeep;
          ctx.font = '700 8px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('3x', 0, 0.5);
        } else {
          ctx.beginPath();
          ctx.roundRect(-baseSize, -baseSize, baseSize * 2, baseSize * 2, 2.5);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // 6. Nodes
    for (const node of world.nodes) {
      this.drawNode(ctx, node, interaction.hoveredNodeId === node.id, timeSec, world);
    }

    // 7. Placement / Overclock cursor preview
    if (interaction.pointerWorld && interaction.placingModule) {
      ctx.save();
      ctx.translate(interaction.pointerWorld.x, interaction.pointerWorld.y);
      ctx.globalAlpha = 0.75;
      ctx.strokeStyle = interaction.hoveredConduitId ? COLORS.emerald : COLORS.cyan;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, 24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (interaction.pointerWorld && interaction.overclockAiming) {
      ctx.save();
      ctx.translate(interaction.pointerWorld.x, interaction.pointerWorld.y);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
      ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, OVERCLOCK_RADIUS, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 8. Shockwaves & Particles
    for (const sw of this.shockwaves) {
      if (!sw.active) continue;
      ctx.save();
      ctx.globalAlpha = sw.alpha;
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.particles) {
      if (!p.active) continue;
      ctx.globalAlpha = 1 - p.life / p.maxLife;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    ctx.restore();
  }

  private drawNode(
    ctx: CanvasRenderingContext2D,
    node: NodeState,
    hovered: boolean,
    timeSec: number,
    world: WorldState
  ): void {
    const squashTicks = this.squashTimerByNode.get(node.id) ?? 0;
    const squash = squashTicks > 0 ? 1 + Math.sin((squashTicks / 12) * Math.PI) * 0.16 : 1;

    ctx.save();
    ctx.translate(node.x, node.y);
    ctx.scale(squash, 2 - squash);

    // Overclock aura
    if (node.overclockTicks > 0) {
      ctx.strokeStyle = COLORS.cyan;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.5 + Math.sin(timeSec * 12) * 0.25;
      ctx.beginPath();
      ctx.arc(0, 0, 32, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Collapse countdown ring (Coral)
    if (node.collapseTicks > 0) {
      const ratio = node.collapseTicks / node.maxCollapseTicks;
      ctx.strokeStyle = COLORS.coral;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, 31, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
      ctx.stroke();
    }

    // Hover halo
    if (hovered) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 29, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (node.kind === 'source') {
      // Spike warning amber pulse
      if (node.spikeWarningTicks > 0) {
        ctx.strokeStyle = COLORS.amber;
        ctx.lineWidth = 2.5;
        ctx.globalAlpha = 0.5 + Math.sin(timeSec * 14) * 0.4;
        ctx.beginPath();
        ctx.arc(0, 0, 33, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      const primary = colorHex(node.primaryColor);
      ctx.fillStyle = COLORS.surface;
      ctx.strokeStyle = primary;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i - Math.PI / 6;
        const px = Math.cos(a) * 23;
        const py = Math.sin(a) * 23;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      if (node.secondaryColor) {
        ctx.fillStyle = colorHex(node.secondaryColor);
        ctx.beginPath();
        ctx.arc(0, 0, 6, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = primary;
        ctx.beginPath();
        ctx.arc(0, 0, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (node.kind === 'sink') {
      const targetColor = colorHex(node.primaryColor);
      ctx.fillStyle = COLORS.surface;
      ctx.strokeStyle = targetColor;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Cooldown arc inside sink
      if (node.cooldownTicks > 0) {
        const cdRatio = node.cooldownTicks / node.maxCooldownTicks;
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, 18, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * cdRatio);
        ctx.stroke();
      }

      ctx.fillStyle = COLORS.textLight;
      ctx.font = '700 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const label = node.targetCount
        ? `${node.deliveredCount ?? 0}/${node.targetCount}`
        : `${node.deliveredCount ?? 0}`;
      ctx.fillText(label, 0, 1);
    } else if (node.kind === 'router') {
      ctx.fillStyle = COLORS.surface;
      ctx.strokeStyle = COLORS.cyan;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, -23);
      ctx.lineTo(23, 0);
      ctx.lineTo(0, 23);
      ctx.lineTo(-23, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Output port color dots
      const outs = world.conduits.filter((c) => c.fromId === node.id);
      outs.forEach((out, idx) => {
        const mapped = node.routerMap[out.id] ?? 'cyan';
        const angle = outs.length === 1 ? 0 : idx === 0 ? -0.65 : 0.65;
        ctx.fillStyle = colorHex(mapped);
        ctx.beginPath();
        ctx.arc(Math.cos(angle) * 14, Math.sin(angle) * 14, 4, 0, Math.PI * 2);
        ctx.fill();
      });

      ctx.fillStyle = COLORS.textLight;
      ctx.font = '700 9px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('R', 0, 0.5);
    } else if (node.kind === 'batcher') {
      const borderCol = node.batchColor ? colorHex(node.batchColor) : COLORS.cyan;
      ctx.fillStyle = COLORS.surface;
      ctx.strokeStyle = borderCol;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(-24, -18, 48, 36, 7);
      ctx.fill();
      ctx.stroke();

      // 3 visual batch slots
      for (let s = 0; s < 3; s++) {
        const sx = -13 + s * 13;
        ctx.fillStyle = s < node.batchCount ? borderCol : '#1B2A4A';
        ctx.beginPath();
        ctx.roundRect(sx - 4, -5, 8, 10, 2);
        ctx.fill();
      }
      ctx.fillStyle = COLORS.textLight;
      ctx.font = '600 7px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('3x1', 0, 13);
    } else if (node.kind === 'cache') {
      ctx.fillStyle = COLORS.surface;
      ctx.strokeStyle = COLORS.emerald;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, 21, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.save();
      ctx.rotate(timeSec * 1.6);
      ctx.strokeStyle = COLORS.cyan;
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = COLORS.textLight;
      ctx.font = '700 8px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('DUP', 0, 0.5);
    }

    // Queue indicator pips below/above non-source nodes when queued
    if (node.kind !== 'source' && node.inputQueue.length > 0) {
      const ratio = node.inputQueue.length / node.queueCapacity;
      const barCol = ratio >= 0.85 ? COLORS.coral : ratio >= 0.5 ? COLORS.amber : COLORS.cyan;
      ctx.fillStyle = '#070B14';
      ctx.fillRect(-16, 26, 32, 4);
      ctx.fillStyle = barCol;
      ctx.fillRect(-16, 26, 32 * Math.min(1, ratio), 4);
    }

    ctx.restore();
  }
}
