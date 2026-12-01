import { GameMode, PlayerCommand, verifyRun } from '@conduit/engine';

export interface StoredRun {
  id: string;
  playerName: string;
  mode: GameMode;
  dateStr: string;
  score: number;
  waveIndex: number;
  deliveredTotal: number;
  duplicatesFiltered: number;
  batchesEmitted: number;
  finalTick: number;
  commands: PlayerCommand[];
  verified: boolean;
  createdAt: string;
}

export interface RunStore {
  saveRun(run: StoredRun): Promise<void>;
  getRun(id: string): Promise<StoredRun | null>;
  getLeaderboard(dateStr: string): Promise<StoredRun[]>;
}

export interface KVNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
}

export interface WorkerEnv {
  CONDUIT_KV?: KVNamespaceLike;
  ALLOWED_ORIGINS?: string;
}

export function createMemoryStore(): RunStore {
  const runs = new Map<string, StoredRun>();
  const byDate = new Map<string, StoredRun[]>();

  return {
    async saveRun(run) {
      runs.set(run.id, run);
      const list = byDate.get(run.dateStr) ?? [];
      list.push(run);
      list.sort((a, b) => b.score - a.score);
      byDate.set(run.dateStr, list.slice(0, 20));
    },
    async getRun(id) {
      return runs.get(id) ?? null;
    },
    async getLeaderboard(dateStr) {
      return byDate.get(dateStr) ?? [];
    },
  };
}

function createKvStore(kv: KVNamespaceLike): RunStore {
  return {
    async saveRun(run) {
      await kv.put(`run:${run.id}`, JSON.stringify(run));
      const lbRaw = await kv.get(`lb:${run.dateStr}`);
      const list: StoredRun[] = lbRaw ? (JSON.parse(lbRaw) as StoredRun[]) : [];
      list.push(run);
      list.sort((a, b) => b.score - a.score);
      await kv.put(`lb:${run.dateStr}`, JSON.stringify(list.slice(0, 20)));
    },
    async getRun(id) {
      const raw = await kv.get(`run:${id}`);
      return raw ? (JSON.parse(raw) as StoredRun) : null;
    },
    async getLeaderboard(dateStr) {
      const raw = await kv.get(`lb:${dateStr}`);
      return raw ? (JSON.parse(raw) as StoredRun[]) : [];
    },
  };
}

function corsHeaders(request: Request, env?: WorkerEnv): HeadersInit {
  const origin = request.headers.get('Origin') ?? '';
  const allowed = (env?.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim());
  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
  const allowOrigin = allowed.includes(origin) || isLocal ? origin : 'https://www.andrecarvalhodev.com.br';

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Type': 'application/json; charset=utf-8',
  };
}

function jsonResponse(data: unknown, status: number, request: Request, env?: WorkerEnv): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: corsHeaders(request, env),
  });
}

export function createWorkerHandler(fallbackStore: RunStore = createMemoryStore()) {
  return async function handleRequest(request: Request, env: WorkerEnv = {}): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    }

    const url = new URL(request.url);
    const store = env.CONDUIT_KV ? createKvStore(env.CONDUIT_KV) : fallbackStore;

    if (request.method === 'GET' && url.pathname === '/api/health') {
      return jsonResponse({ ok: true, service: 'conduit-edge-validator' }, 200, request, env);
    }

    if (request.method === 'GET' && url.pathname === '/api/leaderboard') {
      const dateStr = url.searchParams.get('date') ?? new Date().toISOString().slice(0, 10);
      const list = await store.getLeaderboard(dateStr);
      const entries = list.map((r) => ({
        id: r.id,
        playerName: r.playerName,
        score: r.score,
        waveIndex: r.waveIndex,
        duplicatesFiltered: r.duplicatesFiltered,
        dateStr: r.dateStr,
        verified: r.verified,
      }));
      return jsonResponse({ dateStr, entries }, 200, request, env);
    }

    if (request.method === 'GET' && url.pathname.startsWith('/api/replay/')) {
      const id = url.pathname.slice('/api/replay/'.length).trim();
      if (!id) return jsonResponse({ error: 'missing replay id' }, 400, request, env);
      const run = await store.getRun(id);
      if (!run) return jsonResponse({ error: 'replay not found' }, 404, request, env);
      return jsonResponse(run, 200, request, env);
    }

    if (request.method === 'POST' && url.pathname === '/api/runs') {
      let body: Record<string, unknown>;
      try {
        body = (await request.json()) as Record<string, unknown>;
      } catch {
        return jsonResponse({ error: 'invalid JSON body' }, 400, request, env);
      }

      const mode = body.mode;
      const dateStr = body.dateStr;
      const commands = body.commands;
      const claimedScore = body.claimedScore;
      const finalTick = body.finalTick;
      const playerName =
        typeof body.playerName === 'string' && body.playerName.trim().length > 0
          ? body.playerName.trim().slice(0, 24)
          : 'Operator 07';

      if (
        (mode !== 'level1' && mode !== 'level2' && mode !== 'level3' && mode !== 'daily') ||
        typeof dateStr !== 'string' ||
        !Array.isArray(commands) ||
        typeof claimedScore !== 'number' ||
        typeof finalTick !== 'number'
      ) {
        return jsonResponse({ error: 'invalid run submission payload' }, 400, request, env);
      }

      const verification = verifyRun({
        mode,
        dateStr,
        commands: commands as PlayerCommand[],
        claimedScore,
        finalTick,
      });

      if (!verification.valid) {
        return jsonResponse(
          {
            ok: false,
            verified: false,
            reason: verification.reason ?? 'replay verification failed',
            simulatedScore: verification.simulatedScore,
          },
          422,
          request,
          env
        );
      }

      const id = crypto.randomUUID().slice(0, 12);
      const stored: StoredRun = {
        id,
        playerName,
        mode,
        dateStr,
        score: verification.simulatedScore,
        waveIndex: verification.waveIndex,
        deliveredTotal: verification.deliveredTotal,
        duplicatesFiltered: verification.duplicatesFiltered,
        batchesEmitted: verification.batchesEmitted,
        finalTick,
        commands: commands as PlayerCommand[],
        verified: true,
        createdAt: new Date().toISOString(),
      };

      await store.saveRun(stored);
      return jsonResponse(
        {
          ok: true,
          verified: true,
          id,
          simulatedScore: verification.simulatedScore,
          replayUrl: `/api/replay/${id}`,
        },
        201,
        request,
        env
      );
    }

    return jsonResponse({ error: 'not found' }, 404, request, env);
  };
}

const defaultHandler = createWorkerHandler();

export default {
  fetch(request: Request, env: WorkerEnv): Promise<Response> {
    return defaultHandler(request, env);
  },
};
