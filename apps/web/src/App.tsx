import {
  createWorld,
  GameMode,
  ModuleKind,
  WorldState,
} from '@conduit/engine';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ProceduralAudio } from './game/audio.js';
import { attachCanvasInput, findConduitAt, toWorldCoords } from './game/input.js';
import { ConduitGameRunner } from './game/loop.js';
import { COPY, Lang } from './ui/i18n.js';
import { OperatorHud } from './ui/OperatorHud.js';

interface LeaderboardEntry {
  id: string;
  playerName: string;
  score: number;
  waveIndex: number;
  duplicatesFiltered: number;
  dateStr: string;
  verified: boolean;
}

const MODES: GameMode[] = ['level1', 'level2', 'level3', 'daily'];

function getTodayDateStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function getInitialLang(): Lang {
  if (typeof window === 'undefined') return 'pt';
  const param = new URLSearchParams(window.location.search).get('lang');
  return param === 'en' ? 'en' : 'pt';
}

function getApiBase(): string {
  return (import.meta.env.VITE_CONDUIT_API_URL as string | undefined) ?? '';
}

export default function App() {
  const [lang, setLang] = useState<Lang>(getInitialLang);
  const [mode, setMode] = useState<GameMode>('level1');
  const [muted, setMuted] = useState(true);
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [paused, setPaused] = useState(false);
  const [selectedModule, setSelectedModule] = useState<ModuleKind | null>(null);
  const [overclockAiming, setOverclockAiming] = useState(false);
  const [submitState, setSubmitState] = useState<'idle' | 'submitting' | 'ok' | 'offline'>('idle');
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);

  const todayDate = useMemo(() => getTodayDateStr(), []);
  const audioRef = useRef<ProceduralAudio | null>(null);
  if (!audioRef.current) {
    audioRef.current = new ProceduralAudio();
  }

  const [worldSnap, setWorldSnap] = useState<WorldState>(() => createWorld('level1', todayDate));

  const runnerRef = useRef<ConduitGameRunner | null>(null);
  if (!runnerRef.current) {
    runnerRef.current = new ConduitGameRunner(worldSnap, audioRef.current, (w) => {
      // Shallow clone array lengths & scalars so React re-renders HUD cleanly
      setWorldSnap({ ...w, nodes: [...w.nodes], conduits: [...w.conduits], inventory: { ...w.inventory } });
    });
  }

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const copy = COPY[lang];

  // Sync PT | EN via postMessage when embedded inside andrecarvalhodev.com.br iframe
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (
        event.data &&
        typeof event.data === 'object' &&
        event.data.type === 'conduit:lang' &&
        (event.data.lang === 'pt' || event.data.lang === 'en')
      ) {
        setLang(event.data.lang);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  // Mount game loop + canvas input
  useEffect(() => {
    const canvas = canvasRef.current;
    const runner = runnerRef.current;
    if (!canvas || !runner) return;

    const unmountLoop = runner.mount(canvas);
    const unmountInput = attachCanvasInput(canvas, runner, () => {
      setSelectedModule(null);
      setOverclockAiming(false);
    });

    return () => {
      unmountInput();
      unmountLoop();
    };
  }, []);

  const switchMode = useCallback(
    (nextMode: GameMode) => {
      const runner = runnerRef.current;
      if (!runner) return;
      const fresh = createWorld(nextMode, todayDate);
      setMode(nextMode);
      setSelectedModule(null);
      setOverclockAiming(false);
      setPaused(false);
      setSubmitState('idle');
      runner.setInteraction({ placingModule: null, overclockAiming: false, dragWireFromId: null });
      runner.setWorld(fresh);
    },
    [todayDate]
  );

  const restartCurrent = useCallback(() => {
    switchMode(mode);
  }, [mode, switchMode]);

  const toggleMute = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    setMuted(audio.toggleMute());
  }, []);

  const toggleSpeed = useCallback(() => {
    const next: 1 | 2 = speed === 1 ? 2 : 1;
    setSpeed(next);
    runnerRef.current?.setSpeed(next);
  }, [speed]);

  const togglePause = useCallback(() => {
    const next = !paused;
    setPaused(next);
    runnerRef.current?.setPaused(next);
  }, [paused]);

  const selectModule = useCallback(
    (kind: ModuleKind) => {
      const runner = runnerRef.current;
      if (!runner) return;
      if (runner.getWorld().inventory[kind] <= 0) return;
      const next = selectedModule === kind ? null : kind;
      setSelectedModule(next);
      setOverclockAiming(false);
      runner.setInteraction({ placingModule: next, overclockAiming: false });
    },
    [selectedModule]
  );

  const armOverclock = useCallback(() => {
    const runner = runnerRef.current;
    if (!runner) return;
    if (runner.getWorld().overclockCharge < 100) return;
    const next = !overclockAiming;
    setOverclockAiming(next);
    setSelectedModule(null);
    runner.setInteraction({ overclockAiming: next, placingModule: null });
  }, [overclockAiming]);

  // Allow dragging a module directly from the Bottom Dock onto the canvas (for auto-splice!)
  const startDockDrag = useCallback(
    (kind: ModuleKind, startEvent: React.PointerEvent) => {
      const runner = runnerRef.current;
      const canvas = canvasRef.current;
      if (!runner || !canvas) return;
      if (runner.getWorld().inventory[kind] <= 0) return;

      const startX = startEvent.clientX;
      const startY = startEvent.clientY;
      let dragged = false;

      const onMove = (e: PointerEvent) => {
        if (Math.hypot(e.clientX - startX, e.clientY - startY) > 10) {
          dragged = true;
          setSelectedModule(kind);
          setOverclockAiming(false);
          const pt = toWorldCoords(canvas, e.clientX, e.clientY);
          const hoveredConduitId = findConduitAt(runner, pt);
          runner.setInteraction({
            placingModule: kind,
            overclockAiming: false,
            pointerWorld: pt,
            hoveredConduitId,
          });
        }
      };

      const onUp = (e: PointerEvent) => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        if (!dragged) return;

        const rect = canvas.getBoundingClientRect();
        const insideCanvas =
          e.clientX >= rect.left &&
          e.clientX <= rect.right &&
          e.clientY >= rect.top &&
          e.clientY <= rect.bottom;
        if (insideCanvas) {
          const pt = toWorldCoords(canvas, e.clientX, e.clientY);
          const conduitId = findConduitAt(runner, pt);
          if (conduitId) {
            runner.dispatchCommand({ type: 'SPLICE_MODULE', kind, conduitId, x: pt.x, y: pt.y });
          } else {
            runner.dispatchCommand({ type: 'PLACE_MODULE', kind, x: pt.x, y: pt.y });
          }
          setSelectedModule(null);
          runner.setInteraction({ placingModule: null, hoveredConduitId: null });
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    []
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === '1') selectModule('router');
      else if (e.key === '2') selectModule('batcher');
      else if (e.key === '3') selectModule('cache');
      else if (e.key === ' ') {
        e.preventDefault();
        armOverclock();
      } else if (e.key.toLowerCase() === 'r') {
        restartCurrent();
      } else if (e.key.toLowerCase() === 'p') {
        togglePause();
      } else if (e.key.toLowerCase() === 'f') {
        toggleSpeed();
      } else if (e.key === 'Escape') {
        setSelectedModule(null);
        setOverclockAiming(false);
        runnerRef.current?.setInteraction({
          placingModule: null,
          overclockAiming: false,
          dragWireFromId: null,
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [armOverclock, restartCurrent, selectModule, togglePause, toggleSpeed]);

  const loadLeaderboard = useCallback(async () => {
    const api = getApiBase();
    const localKey = `conduit:lb:${todayDate}`;
    const localRaw = localStorage.getItem(localKey);
    const localList: LeaderboardEntry[] = localRaw ? (JSON.parse(localRaw) as LeaderboardEntry[]) : [];

    if (!api) {
      setLeaderboard(localList);
      return;
    }

    try {
      const res = await fetch(`${api}/api/leaderboard?date=${encodeURIComponent(todayDate)}`);
      if (!res.ok) throw new Error('bad status');
      const data = (await res.json()) as { entries?: LeaderboardEntry[] };
      setLeaderboard(data.entries ?? localList);
    } catch {
      setLeaderboard(localList);
    }
  }, [todayDate]);

  const submitDailyRun = useCallback(async () => {
    const runner = runnerRef.current;
    if (!runner || submitState === 'submitting') return;
    const w = runner.getWorld();
    setSubmitState('submitting');

    const localEntry: LeaderboardEntry = {
      id: `local-${Date.now()}`,
      playerName: 'Operator 07',
      score: w.score,
      waveIndex: w.waveIndex,
      duplicatesFiltered: w.duplicatesFiltered,
      dateStr: w.seedStr,
      verified: false,
    };

    const api = getApiBase();
    if (!api) {
      const localKey = `conduit:lb:${w.seedStr}`;
      const prev: LeaderboardEntry[] = JSON.parse(localStorage.getItem(localKey) ?? '[]');
      const next = [...prev, localEntry].sort((a, b) => b.score - a.score).slice(0, 10);
      localStorage.setItem(localKey, JSON.stringify(next));
      setLeaderboard(next);
      setSubmitState('offline');
      return;
    }

    try {
      const res = await fetch(`${api}/api/runs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: w.mode,
          dateStr: w.seedStr,
          commands: w.appliedCommands,
          claimedScore: w.score,
          finalTick: w.tick,
          playerName: 'Operator 07',
        }),
      });
      if (!res.ok) throw new Error('Worker rejected or unavailable');
      setSubmitState('ok');
      await loadLeaderboard();
    } catch {
      const localKey = `conduit:lb:${w.seedStr}`;
      const prev: LeaderboardEntry[] = JSON.parse(localStorage.getItem(localKey) ?? '[]');
      const next = [...prev, localEntry].sort((a, b) => b.score - a.score).slice(0, 10);
      localStorage.setItem(localKey, JSON.stringify(next));
      setLeaderboard(next);
      setSubmitState('offline');
    }
  }, [loadLeaderboard, submitState]);

  const maxCollapseRatio = worldSnap.nodes.reduce(
    (max, n) => Math.max(max, n.collapseTicks / n.maxCollapseTicks),
    0
  );
  const stabilityPct = Math.max(0, Math.round((1 - maxCollapseRatio) * 100));
  const modeInfo = copy.modes[mode];

  const overclockRadius = 22;
  const overclockCircumference = 2 * Math.PI * overclockRadius;
  const overclockDashOffset =
    overclockCircumference * (1 - Math.min(100, worldSnap.overclockCharge) / 100);

  const nextMode =
    mode === 'level1'
      ? 'level2'
      : mode === 'level2'
        ? 'level3'
        : mode === 'level3'
          ? 'daily'
          : null;

  return (
    <div className="flex h-full w-full flex-col bg-[#070B14] text-slate-100 select-none">
      {/* Top Bar (48px) */}
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-slate-800/80 bg-[#0B1220]/95 px-3 sm:px-5">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-sky-400 shadow-[0_0_10px_#38BDF8]" />
            <span className="text-xs font-bold tracking-widest text-slate-100 sm:text-sm">
              CONDUIT <span className="text-sky-400">// {modeInfo.code}</span>
            </span>
          </div>

          <nav className="hidden items-center gap-1 rounded-lg border border-slate-800 bg-[#070B14] p-0.5 sm:flex">
            {MODES.map((m) => (
              <button
                key={m}
                onClick={() => switchMode(m)}
                className={`cursor-pointer rounded-md px-2 py-0.5 text-xs font-medium transition ${
                  mode === m
                    ? 'bg-sky-400/15 text-sky-300 ring-1 ring-sky-400/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {copy.modes[m].code}
              </button>
            ))}
          </nav>
        </div>

        {/* Center Metrics */}
        <div className="flex items-center gap-3 text-xs sm:gap-5">
          <div className="flex items-center gap-2">
            <span className="text-slate-400">
              {mode === 'daily' ? `${copy.wave} ${worldSnap.waveIndex}` : copy.delivered}
            </span>
            <span className="font-semibold text-sky-300 tabular-nums">
              {mode === 'daily'
                ? `${worldSnap.deliveredTotal} (${copy.score}: ${worldSnap.score})`
                : `${worldSnap.deliveredTotal}/${worldSnap.targetTotal}`}
            </span>
          </div>

          <div className="hidden items-center gap-1.5 md:flex">
            <span className="text-slate-400">{copy.stability}</span>
            <span
              className={`font-semibold tabular-nums ${
                stabilityPct < 45
                  ? 'text-rose-400'
                  : stabilityPct < 80
                    ? 'text-amber-400'
                    : 'text-emerald-400'
              }`}
            >
              {stabilityPct}%
            </span>
          </div>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5">
          {mode === 'daily' && (
            <button
              onClick={() => {
                void loadLeaderboard();
                setShowLeaderboard(true);
              }}
              className="cursor-pointer rounded-md border border-slate-800 bg-[#10192B] px-2 py-1 text-xs text-sky-300 hover:border-sky-400/50"
            >
              {copy.leaderboard}
            </button>
          )}
          <button
            onClick={() => setLang((l) => (l === 'pt' ? 'en' : 'pt'))}
            className="cursor-pointer rounded-md border border-slate-800 bg-[#10192B] px-2 py-1 text-xs font-semibold text-slate-300 hover:border-sky-400/40"
          >
            {lang.toUpperCase()}
          </button>
          <button
            onClick={toggleMute}
            className={`cursor-pointer rounded-md border px-2 py-1 text-xs transition ${
              muted
                ? 'border-slate-800 bg-[#10192B] text-slate-400'
                : 'border-sky-400/50 bg-sky-400/15 text-sky-300'
            }`}
          >
            {muted ? copy.soundOff : copy.soundOn}
          </button>
          <button
            onClick={toggleSpeed}
            className="hidden cursor-pointer rounded-md border border-slate-800 bg-[#10192B] px-2 py-1 text-xs font-semibold text-slate-300 hover:border-sky-400/40 sm:inline-flex"
          >
            {speed}x
          </button>
          <button
            onClick={togglePause}
            className="hidden cursor-pointer rounded-md border border-slate-800 bg-[#10192B] px-2 py-1 text-xs text-slate-300 hover:border-sky-400/40 sm:inline-flex"
          >
            {paused ? copy.resume : copy.pause}
          </button>
          <button
            onClick={restartCurrent}
            title={copy.restart}
            className="cursor-pointer rounded-md border border-slate-800 bg-[#10192B] px-2 py-1 text-xs text-slate-300 hover:border-sky-400/40"
          >
            ↻
          </button>
        </div>
      </header>

      {/* Main Stage (~80%) */}
      <main className="relative flex flex-1 items-center justify-center overflow-hidden bg-[#070B14] p-2 sm:p-3">
        <div className="relative aspect-[16/9] max-h-full w-full max-w-[1160px] overflow-hidden rounded-2xl border border-slate-800/80 bg-[#0B1220] shadow-[0_0_50px_rgba(7,11,20,0.9)]">
          <canvas
            ref={canvasRef}
            className={`block h-full w-full touch-none ${
              overclockAiming || selectedModule ? 'cursor-crosshair' : 'cursor-default'
            }`}
          />

          {/* Top-left Operator 07 Reactive HUD */}
          <div className="pointer-events-none absolute top-3 left-3 z-10">
            <OperatorHud world={worldSnap} copy={copy} />
          </div>

          {/* Micro-hint pill (<= 10 words) */}
          <div className="pointer-events-none absolute top-3 right-3 z-10 hidden rounded-full border border-slate-800/90 bg-[#0B1220]/90 px-3 py-1.5 text-xs text-slate-300 backdrop-blur-md lg:block">
            <span className="font-semibold text-sky-400">{modeInfo.title}:</span> {modeInfo.hint}
          </div>

          {/* Mobile mode pills */}
          <div className="absolute right-3 bottom-3 z-10 flex gap-1 sm:hidden">
            {MODES.map((m) => (
              <button
                key={m}
                onClick={() => switchMode(m)}
                className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                  mode === m ? 'bg-sky-400/20 text-sky-300 ring-1 ring-sky-400/40' : 'bg-[#0B1220]/85 text-slate-400'
                }`}
              >
                {copy.modes[m].code}
              </button>
            ))}
          </div>

          {/* Wave Reward Choice Overlay (Daily Endless) */}
          {worldSnap.status === 'choosing_reward' && worldSnap.rewardChoices && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#070B14]/80 p-4 backdrop-blur-sm">
              <div className="w-full max-w-md rounded-2xl border border-sky-400/30 bg-[#0B1220] p-6 text-center shadow-2xl">
                <p className="text-xs font-semibold tracking-widest text-emerald-400 uppercase">
                  {copy.waveCleared}
                </p>
                <h2 className="mt-1 text-lg font-bold text-slate-100">{copy.chooseUpgrade}</h2>
                <div className="mt-4 grid grid-cols-2 gap-3">
                  {worldSnap.rewardChoices.map((opt, idx) => (
                    <button
                      key={opt.id}
                      onClick={() =>
                        runnerRef.current?.dispatchCommand({
                          type: 'CHOOSE_REWARD',
                          optionIndex: idx as 0 | 1,
                        })
                      }
                      className="cursor-pointer rounded-xl border border-slate-700 bg-[#10192B] p-4 text-sm font-semibold text-sky-300 transition hover:border-sky-400 hover:bg-sky-400/10"
                    >
                      {copy.rewards[opt.kind]}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Victory / Collapse Overlay */}
          {(worldSnap.status === 'won' || worldSnap.status === 'collapsed') && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#070B14]/82 p-4 backdrop-blur-sm">
              <div className="w-full max-w-md rounded-2xl border border-slate-700/80 bg-[#0B1220] p-6 shadow-2xl">
                <div className="flex items-center justify-between">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wider uppercase ${
                      worldSnap.status === 'won'
                        ? 'bg-emerald-400/15 text-emerald-300'
                        : 'bg-rose-400/15 text-rose-300'
                    }`}
                  >
                    {worldSnap.status === 'won' ? '200 OK' : `503 // ${worldSnap.collapsedNodeId}`}
                  </span>
                  <span className="text-xs text-slate-400 tabular-nums">
                    {copy.score}: <strong className="text-slate-100">{worldSnap.score}</strong>
                  </span>
                </div>

                <h2 className="mt-3 text-xl font-bold text-slate-100">
                  {worldSnap.status === 'won' ? copy.victoryTitle : copy.collapseTitle}
                </h2>
                <p className="mt-1 text-sm text-slate-400">
                  {worldSnap.status === 'won' ? copy.victorySubtitle : copy.collapseSubtitle}
                </p>

                <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-slate-800 bg-[#10192B] p-3 text-center">
                  <div>
                    <div className="text-[11px] text-slate-400">{copy.delivered}</div>
                    <div className="text-base font-bold text-sky-300 tabular-nums">
                      {worldSnap.deliveredTotal}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">{copy.batchesLabel}</div>
                    <div className="text-base font-bold text-amber-300 tabular-nums">
                      {worldSnap.batchesEmitted}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">{copy.dupsLabel}</div>
                    <div className="text-base font-bold text-emerald-300 tabular-nums">
                      {worldSnap.duplicatesFiltered}
                    </div>
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap gap-2">
                  <button
                    onClick={restartCurrent}
                    className="flex-1 cursor-pointer rounded-xl border border-slate-700 bg-[#10192B] px-4 py-2.5 text-xs font-semibold text-slate-200 hover:border-slate-500"
                  >
                    {copy.tryAgain}
                  </button>

                  {worldSnap.status === 'won' && nextMode && (
                    <button
                      onClick={() => switchMode(nextMode)}
                      className="flex-1 cursor-pointer rounded-xl bg-sky-400 px-4 py-2.5 text-xs font-bold text-[#070B14] hover:bg-sky-300"
                    >
                      {nextMode === 'daily' ? copy.playDaily : copy.nextLevel}
                    </button>
                  )}

                  {mode === 'daily' && (
                    <button
                      onClick={() => void submitDailyRun()}
                      disabled={submitState === 'submitting' || submitState === 'ok'}
                      className="flex-1 cursor-pointer rounded-xl bg-sky-400 px-4 py-2.5 text-xs font-bold text-[#070B14] hover:bg-sky-300 disabled:opacity-60"
                    >
                      {submitState === 'submitting'
                        ? copy.submitting
                        : submitState === 'ok'
                          ? copy.submittedOk
                          : submitState === 'offline'
                            ? copy.submittedOffline
                            : copy.submitScore}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Daily Leaderboard Modal */}
          {showLeaderboard && (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#070B14]/85 p-4 backdrop-blur-sm">
              <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#0B1220] p-5 shadow-2xl">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold text-slate-100">
                    {copy.leaderboard} <span className="text-sky-400">// {todayDate}</span>
                  </h3>
                  <button
                    onClick={() => setShowLeaderboard(false)}
                    className="cursor-pointer rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:border-slate-500"
                  >
                    {copy.close}
                  </button>
                </div>

                <div className="mt-4 space-y-2">
                  {leaderboard.length === 0 ? (
                    <p className="py-6 text-center text-xs text-slate-400">{copy.noRunsYet}</p>
                  ) : (
                    leaderboard.map((entry, idx) => (
                      <div
                        key={entry.id}
                        className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#10192B] px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="font-bold text-sky-400">#{idx + 1}</span>
                          <span className="font-medium text-slate-200">{entry.playerName}</span>
                          {entry.verified && (
                            <span className="rounded bg-emerald-400/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
                              Edge Verified
                            </span>
                          )}
                        </div>
                        <span className="font-bold text-slate-100 tabular-nums">{entry.score}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Bottom Centered Dock */}
      <footer className="flex shrink-0 flex-col items-center gap-1.5 border-t border-slate-800/80 bg-[#0B1220]/95 px-3 py-2">
        <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3">
          {(['router', 'batcher', 'cache'] as ModuleKind[]).map((kind, i) => {
            const count = worldSnap.inventory[kind];
            const active = selectedModule === kind;
            const info = copy.modules[kind];
            return (
              <button
                key={kind}
                onClick={() => selectModule(kind)}
                onPointerDown={(e) => startDockDrag(kind, e)}
                disabled={count <= 0}
                className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition disabled:cursor-not-allowed disabled:opacity-40 ${
                  active
                    ? 'border-sky-400 bg-sky-400/15 shadow-[0_0_16px_rgba(56,189,248,0.25)]'
                    : 'border-slate-800 bg-[#10192B] hover:border-slate-600'
                }`}
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#070B14] text-[11px] font-bold text-sky-400">
                  {i + 1}
                </span>
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                    <span>{info.name}</span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.2 text-[10px] text-sky-300 tabular-nums">
                      x{count}
                    </span>
                  </div>
                  <div className="hidden text-[10px] text-slate-400 sm:block">{info.desc}</div>
                </div>
              </button>
            );
          })}

          {/* Overclock Button with SVG Ring */}
          <button
            onClick={armOverclock}
            disabled={worldSnap.overclockCharge < 100}
            className={`relative flex cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-2 transition disabled:cursor-not-allowed disabled:opacity-50 ${
              overclockAiming
                ? 'border-sky-300 bg-sky-400/20 shadow-[0_0_20px_rgba(56,189,248,0.45)]'
                : worldSnap.overclockCharge >= 100
                  ? 'border-sky-400/70 bg-[#10192B] shadow-[0_0_14px_rgba(56,189,248,0.25)] hover:border-sky-300'
                  : 'border-slate-800 bg-[#10192B]'
            }`}
          >
            <svg className="h-8 w-8 -rotate-90" viewBox="0 0 52 52">
              <circle
                cx="26"
                cy="26"
                r={overclockRadius}
                fill="none"
                stroke="#1E293B"
                strokeWidth="4"
              />
              <circle
                cx="26"
                cy="26"
                r={overclockRadius}
                fill="none"
                stroke="#38BDF8"
                strokeWidth="4"
                strokeDasharray={overclockCircumference}
                strokeDashoffset={overclockDashOffset}
                strokeLinecap="round"
              />
            </svg>
            <div className="text-left">
              <div className="text-xs font-bold tracking-wider text-sky-300">{copy.overclock}</div>
              <div className="text-[10px] text-slate-400 tabular-nums">
                {overclockAiming
                  ? copy.overclockAim
                  : worldSnap.overclockCharge >= 100
                    ? copy.overclockReady
                    : `${worldSnap.overclockCharge}%`}
              </div>
            </div>
          </button>
        </div>

        <p className="text-[11px] text-slate-500">{copy.controlsTip}</p>
      </footer>
    </div>
  );
}
