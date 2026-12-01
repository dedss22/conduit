import { WorldState } from '@conduit/engine';
import operatorAvatar from '../assets/operator-07.jpg';
import { CopyBundle } from './i18n.js';

interface OperatorHudProps {
  world: WorldState;
  copy: CopyBundle;
}

export function OperatorHud({ world, copy }: OperatorHudProps) {
  const maxCollapse = world.nodes.reduce(
    (max, n) => Math.max(max, n.collapseTicks / n.maxCollapseTicks),
    0
  );
  const hasOverclock = world.nodes.some((n) => n.overclockTicks > 0);
  const hasSpike = world.nodes.some((n) => n.spikeWarningTicks > 0);

  let ringClass = 'border-sky-400/70 shadow-[0_0_14px_rgba(56,189,248,0.35)]';
  let statusDot = 'bg-sky-400';
  let quote = copy.operatorQuotes.steady;

  if (world.status === 'won') {
    ringClass = 'border-emerald-400/80 shadow-[0_0_16px_rgba(52,211,153,0.4)]';
    statusDot = 'bg-emerald-400';
    quote = copy.operatorQuotes.won;
  } else if (world.status === 'collapsed') {
    ringClass = 'border-rose-400/80 shadow-[0_0_16px_rgba(251,113,133,0.4)]';
    statusDot = 'bg-rose-400';
    quote = copy.operatorQuotes.collapsed;
  } else if (maxCollapse >= 0.45) {
    ringClass = 'border-rose-400/80 shadow-[0_0_16px_rgba(251,113,133,0.4)] animate-pulse';
    statusDot = 'bg-rose-400';
    quote = copy.operatorQuotes.critical;
  } else if (hasOverclock) {
    ringClass = 'border-sky-300 shadow-[0_0_18px_rgba(56,189,248,0.65)]';
    statusDot = 'bg-sky-300 animate-ping';
    quote = copy.operatorQuotes.overclock;
  } else if (hasSpike) {
    ringClass = 'border-amber-400/80 shadow-[0_0_14px_rgba(245,158,11,0.4)]';
    statusDot = 'bg-amber-400';
    quote = copy.operatorQuotes.spike;
  } else if (world.conduits.length === 0) {
    quote = copy.operatorQuotes.idle;
  }

  return (
    <div className="pointer-events-none flex items-center gap-2.5 rounded-xl border border-slate-800/90 bg-[#0B1220]/90 px-3 py-1.5 backdrop-blur-md">
      <div className={`relative h-9 w-9 shrink-0 overflow-hidden rounded-full border-2 ${ringClass}`}>
        <img
          src={operatorAvatar}
          alt={copy.operatorLabel}
          className="h-full w-full object-cover object-top"
        />
        <span
          className={`absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full border border-[#0B1220] ${statusDot}`}
        />
      </div>
      <div className="min-w-0 leading-tight">
        <div className="flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-sky-400 uppercase">
          <span>{copy.operatorLabel}</span>
          <span className="text-slate-600">//</span>
          <span className="text-slate-400">André</span>
        </div>
        <p className="max-w-[260px] truncate text-xs text-slate-200 sm:max-w-[360px]">{quote}</p>
      </div>
    </div>
  );
}
