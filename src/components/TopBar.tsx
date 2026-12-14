import { CheckCircle2, Shuffle, Sparkles } from 'lucide-react';
import { CubeSize } from '../cube/types';

interface TopBarProps {
  cubeSize: CubeSize;
  moveCount: number;
  elapsedMs: number;
  isSolved: boolean;
  isBusy: boolean;
  onScramble: () => void;
}

function formatTime(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const tenths = Math.floor((ms % 1000) / 100);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${tenths}`;
}

export function TopBar({
  cubeSize,
  moveCount,
  elapsedMs,
  isSolved,
  isBusy,
  onScramble,
}: TopBarProps) {
  return (
    <header className="relative z-20 flex items-center justify-between gap-8 px-6 py-3.5 bg-[#14171f]/95 border-b border-white/10">
      {/* Zone 1: Brand Wordmark */}
      <div className="flex items-center shrink-0">
        <span className="font-display text-xl font-semibold tracking-tight text-slate-100 whitespace-nowrap">
          Cubik
        </span>
      </div>

      {/* Zone 2: Clean unboxed session telemetry */}
      <div className="hidden sm:flex items-center gap-3 text-sm text-slate-400 whitespace-nowrap shrink-0">
        <span className="font-medium text-slate-200">{cubeSize}×{cubeSize} Cube</span>
        <span aria-hidden="true">·</span>
        <span className="font-mono-tabular text-slate-300">
          {moveCount} {moveCount === 1 ? 'move' : 'moves'}
        </span>
        <span aria-hidden="true">·</span>
        <span className="font-mono-tabular text-slate-300">{formatTime(elapsedMs)}</span>
        <span aria-hidden="true">·</span>
        <span
          className={`inline-flex items-center gap-1.5 font-medium ${
            isSolved ? 'text-emerald-400' : 'text-amber-400'
          }`}
        >
          {isSolved ? (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>{isSolved ? 'Solved' : 'Active'}</span>
        </span>
      </div>

      {/* Zone 3: Primary Action */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onScramble}
          disabled={isBusy}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
        >
          <Shuffle className="w-3.5 h-3.5 shrink-0" />
          <span>Scramble</span>
        </button>
      </div>
    </header>
  );
}
