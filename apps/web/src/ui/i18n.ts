import { GameMode, RewardKind } from '@conduit/engine';

export type Lang = 'pt' | 'en';

export interface CopyBundle {
  modes: Record<GameMode, { code: string; title: string; hint: string }>;
  delivered: string;
  wave: string;
  stability: string;
  score: string;
  soundOn: string;
  soundOff: string;
  restart: string;
  pause: string;
  resume: string;
  overclock: string;
  overclockReady: string;
  overclockAim: string;
  modules: {
    router: { name: string; desc: string };
    batcher: { name: string; desc: string };
    cache: { name: string; desc: string };
  };
  rewards: Record<RewardKind, string>;
  waveCleared: string;
  chooseUpgrade: string;
  victoryTitle: string;
  victorySubtitle: string;
  collapseTitle: string;
  collapseSubtitle: string;
  nextLevel: string;
  playDaily: string;
  tryAgain: string;
  submitScore: string;
  submitting: string;
  submittedOk: string;
  submittedOffline: string;
  leaderboard: string;
  close: string;
  noRunsYet: string;
  batchesLabel: string;
  dupsLabel: string;
  operatorLabel: string;
  operatorQuotes: {
    idle: string;
    steady: string;
    spike: string;
    overclock: string;
    critical: string;
    won: string;
    collapsed: string;
  };
  controlsTip: string;
}

export const COPY: Record<Lang, CopyBundle> = {
  pt: {
    modes: {
      level1: {
        code: '01',
        title: 'O Gargalo',
        hint: 'Conecte Fonte → Saída. Solte o Batcher no cabo durante o pico.',
      },
      level2: {
        code: '02',
        title: 'Triagem',
        hint: 'Fluxo misto! Use o Router para separar Cyan e Amber.',
      },
      level3: {
        code: '03',
        title: 'Ruído Duplicado',
        hint: 'Filtre pontilhados com o Cache. Use Overclock [Espaço] no pico.',
      },
      daily: {
        code: 'Daily',
        title: 'Protocolo Diário',
        hint: 'Sobreviva às ondas e valide seu replay determinístico na Edge.',
      },
    },
    delivered: 'Entregues',
    wave: 'Onda',
    stability: 'Estabilidade',
    score: 'Score',
    soundOn: 'Som ON',
    soundOff: 'Mudo',
    restart: 'Reiniciar (R)',
    pause: 'Pausar',
    resume: 'Continuar',
    overclock: 'OVERCLOCK',
    overclockReady: 'Clique no palco [Espaço]',
    overclockAim: 'Clique no nó crítico',
    modules: {
      router: { name: 'Router', desc: 'Separa Cyan / Amber' },
      batcher: { name: 'Batcher', desc: 'Compacta 3 → 1' },
      cache: { name: 'Cache', desc: 'Limpa DUP (+10%)' },
    },
    rewards: {
      router: '+1 Router',
      batcher: '+1 Batcher',
      cache: '+1 Cache',
      overclock: '+35% Overclock',
    },
    waveCleared: 'Onda estabilizada',
    chooseUpgrade: 'Escolha 1 módulo para a próxima onda:',
    victoryTitle: 'Protocolo Estabilizado',
    victorySubtitle: 'Todos os gargalos foram absorvidos sem queda.',
    collapseTitle: 'Colapso no Nó',
    collapseSubtitle: 'A fila permaneceu saturada por 3.0s contínuos.',
    nextLevel: 'Próxima Fase →',
    playDaily: 'Jogar Daily Endless →',
    tryAgain: 'Tentar de Novo (R)',
    submitScore: 'Validar Replay na Edge',
    submitting: 'Validando na Edge...',
    submittedOk: 'Replay verificado pelo Cloudflare Worker!',
    submittedOffline: 'Worker offline: salvo no ranking local.',
    leaderboard: 'Ranking Diário',
    close: 'Fechar',
    noRunsYet: 'Nenhum replay enviado para esta seed ainda.',
    batchesLabel: 'Lotes 3x1',
    dupsLabel: 'DUPs filtrados',
    operatorLabel: 'Operador 07',
    operatorQuotes: {
      idle: 'Puxe um cabo da Fonte até a Saída para iniciar o fluxo.',
      steady: 'Fluxo limpo. Tudo rodando sem trabalho manual.',
      spike: 'Pico detectado! Prepare um Batcher ou Overclock.',
      overclock: 'Overclock ativo! Vazão dobrada na área.',
      critical: 'Fila no limite! Insira módulo ou clique direito para ajustar.',
      won: 'Sistema estável. Gargalo zerado!',
      collapsed: 'Nó caiu. Bora ajustar a topologia e rodar de novo.',
    },
    controlsTip: 'Arraste para ligar • Solte módulo sobre o cabo • Botão direito remove',
  },
  en: {
    modes: {
      level1: {
        code: '01',
        title: 'The Bottleneck',
        hint: 'Link Source → Sink. Splice Batcher onto wire during spike.',
      },
      level2: {
        code: '02',
        title: 'Triage',
        hint: 'Mixed stream! Use Router to split Cyan and Amber.',
      },
      level3: {
        code: '03',
        title: 'Duplicate Noise',
        hint: 'Filter dotted packets with Cache. Trigger Overclock [Space].',
      },
      daily: {
        code: 'Daily',
        title: 'Daily Protocol',
        hint: 'Survive escalating waves and verify deterministic replay at Edge.',
      },
    },
    delivered: 'Delivered',
    wave: 'Wave',
    stability: 'Stability',
    score: 'Score',
    soundOn: 'Audio ON',
    soundOff: 'Muted',
    restart: 'Restart (R)',
    pause: 'Pause',
    resume: 'Resume',
    overclock: 'OVERCLOCK',
    overclockReady: 'Target stage [Space]',
    overclockAim: 'Click bottleneck node',
    modules: {
      router: { name: 'Router', desc: 'Splits Cyan / Amber' },
      batcher: { name: 'Batcher', desc: 'Batches 3 → 1' },
      cache: { name: 'Cache', desc: 'Drops DUP (+10%)' },
    },
    rewards: {
      router: '+1 Router',
      batcher: '+1 Batcher',
      cache: '+1 Cache',
      overclock: '+35% Overclock',
    },
    waveCleared: 'Wave Stabilized',
    chooseUpgrade: 'Pick 1 module for the next wave:',
    victoryTitle: 'Protocol Stabilized',
    victorySubtitle: 'All bottlenecks absorbed with zero downtime.',
    collapseTitle: 'Node Collapse',
    collapseSubtitle: 'Queue stayed 100% saturated for 3.0s continuously.',
    nextLevel: 'Next Level →',
    playDaily: 'Play Daily Endless →',
    tryAgain: 'Retry (R)',
    submitScore: 'Verify Replay at Edge',
    submitting: 'Verifying at Edge...',
    submittedOk: 'Replay verified by Cloudflare Worker!',
    submittedOffline: 'Worker offline: saved to local leaderboard.',
    leaderboard: 'Daily Leaderboard',
    close: 'Close',
    noRunsYet: 'No verified runs for today’s seed yet.',
    batchesLabel: '3x1 Batches',
    dupsLabel: 'DUPs filtered',
    operatorLabel: 'Operator 07',
    operatorQuotes: {
      idle: 'Drag a wire from Source to Sink to start the stream.',
      steady: 'Clean pipeline. Zero manual bottlenecks.',
      spike: 'Traffic spike ahead! Splice a Batcher or prep Overclock.',
      overclock: 'Overclock engaged! Throughput doubled in zone.',
      critical: 'Queue critical! Splice a module or right-click to reroute.',
      won: 'Pipeline green. Bottleneck eliminated!',
      collapsed: 'Node went down. Let’s tune the topology and retry.',
    },
    controlsTip: 'Drag to wire • Drop module onto wire to splice • Right-click removes',
  },
};
