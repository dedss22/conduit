import { ModuleKind, NodeState, WORLD_HEIGHT, WORLD_WIDTH, WorldState } from '@conduit/engine';
import { distanceToConduit, Point } from './bezier.js';
import { ConduitGameRunner } from './loop.js';

const NODE_HIT_RADIUS = 30;
const SPLICE_HIT_DISTANCE = 18;

export function toWorldCoords(canvas: HTMLCanvasElement, clientX: number, clientY: number): Point {
  const rect = canvas.getBoundingClientRect();
  const x = ((clientX - rect.left) / Math.max(1, rect.width)) * WORLD_WIDTH;
  const y = ((clientY - rect.top) / Math.max(1, rect.height)) * WORLD_HEIGHT;
  return { x, y };
}

export function findNodeAt(world: WorldState, pt: Point): NodeState | null {
  for (let i = world.nodes.length - 1; i >= 0; i--) {
    const n = world.nodes[i]!;
    const dx = n.x - pt.x;
    const dy = n.y - pt.y;
    if (dx * dx + dy * dy <= NODE_HIT_RADIUS * NODE_HIT_RADIUS) {
      return n;
    }
  }
  return null;
}

export function findConduitAt(runner: ConduitGameRunner, pt: Point): string | null {
  const geoms = runner.getRenderer().getConduitGeometries(runner.getWorld());
  let bestId: string | null = null;
  let bestDist = SPLICE_HIT_DISTANCE;
  for (const [id, geom] of geoms.entries()) {
    const d = distanceToConduit(pt, geom);
    if (d <= bestDist) {
      bestDist = d;
      bestId = id;
    }
  }
  return bestId;
}

export function attachCanvasInput(
  canvas: HTMLCanvasElement,
  runner: ConduitGameRunner,
  onClearSelection: () => void
): () => void {
  let longPressTimer: number | null = null;
  let pointerDownPt: Point | null = null;

  const clearLongPress = () => {
    if (longPressTimer !== null) {
      window.clearTimeout(longPressTimer);
      longPressTimer = null;
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    const pt = toWorldCoords(canvas, e.clientX, e.clientY);
    const world = runner.getWorld();
    const hoveredNode = findNodeAt(world, pt);
    const hoveredConduitId = hoveredNode ? null : findConduitAt(runner, pt);

    runner.setInteraction({
      pointerWorld: pt,
      hoveredNodeId: hoveredNode?.id ?? null,
      hoveredConduitId,
    });

    if (pointerDownPt && Math.hypot(pt.x - pointerDownPt.x, pt.y - pointerDownPt.y) > 8) {
      clearLongPress();
    }
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.button === 2) return; // handled by contextmenu
    const pt = toWorldCoords(canvas, e.clientX, e.clientY);
    pointerDownPt = pt;
    const world = runner.getWorld();
    const state = runner.getInteraction();

    if (state.overclockAiming) {
      runner.dispatchCommand({ type: 'TRIGGER_OVERCLOCK', x: pt.x, y: pt.y });
      runner.setInteraction({ overclockAiming: false });
      onClearSelection();
      return;
    }

    if (state.placingModule) {
      const kind: ModuleKind = state.placingModule;
      const conduitId = findConduitAt(runner, pt);
      if (conduitId) {
        runner.dispatchCommand({ type: 'SPLICE_MODULE', kind, conduitId, x: pt.x, y: pt.y });
      } else {
        runner.dispatchCommand({ type: 'PLACE_MODULE', kind, x: pt.x, y: pt.y });
      }
      runner.setInteraction({ placingModule: null });
      onClearSelection();
      return;
    }

    const hitNode = findNodeAt(world, pt);
    if (hitNode) {
      if (hitNode.kind !== 'sink') {
        runner.setInteraction({ dragWireFromId: hitNode.id, pointerWorld: pt });
      }
      if (!hitNode.locked && e.pointerType === 'touch') {
        longPressTimer = window.setTimeout(() => {
          runner.dispatchCommand({ type: 'REMOVE_NODE', nodeId: hitNode.id });
          runner.setInteraction({ dragWireFromId: null });
        }, 420);
      }
      return;
    }

    const hitConduitId = findConduitAt(runner, pt);
    if (hitConduitId && e.pointerType === 'touch') {
      longPressTimer = window.setTimeout(() => {
        runner.dispatchCommand({ type: 'REMOVE_CONDUIT', conduitId: hitConduitId });
      }, 420);
    }
  };

  const onPointerUp = (e: PointerEvent) => {
    clearLongPress();
    const state = runner.getInteraction();
    if (!state.dragWireFromId) return;

    const pt = toWorldCoords(canvas, e.clientX, e.clientY);
    const hitNode = findNodeAt(runner.getWorld(), pt);

    if (hitNode && hitNode.id === state.dragWireFromId && hitNode.kind === 'router') {
      runner.dispatchCommand({ type: 'CYCLE_ROUTER', nodeId: hitNode.id });
    } else if (hitNode && hitNode.id !== state.dragWireFromId) {
      runner.dispatchCommand({
        type: 'CONNECT_CONDUIT',
        fromId: state.dragWireFromId,
        toId: hitNode.id,
      });
    }
    runner.setInteraction({ dragWireFromId: null });
    pointerDownPt = null;
  };

  const onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
    const pt = toWorldCoords(canvas, e.clientX, e.clientY);
    const hitNode = findNodeAt(runner.getWorld(), pt);
    if (hitNode && !hitNode.locked) {
      runner.dispatchCommand({ type: 'REMOVE_NODE', nodeId: hitNode.id });
      return;
    }
    const hitConduit = findConduitAt(runner, pt);
    if (hitConduit) {
      runner.dispatchCommand({ type: 'REMOVE_CONDUIT', conduitId: hitConduit });
    }
  };

  const onWheel = (e: WheelEvent) => {
    e.stopPropagation();
  };

  const onTouchMove = (e: TouchEvent) => {
    e.preventDefault();
  };

  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('contextmenu', onContextMenu);
  canvas.addEventListener('wheel', onWheel, { passive: true });
  canvas.addEventListener('touchmove', onTouchMove, { passive: false });

  return () => {
    clearLongPress();
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('contextmenu', onContextMenu);
    canvas.removeEventListener('wheel', onWheel);
    canvas.removeEventListener('touchmove', onTouchMove);
  };
}
