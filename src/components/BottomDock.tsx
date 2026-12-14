import { useEffect, useRef } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FastForward,
  Pause,
  Play,
  RotateCcw,
  Shuffle,
  SkipBack,
  SkipForward,
  Undo2,
  Volume2,
  VolumeX,
  Wand2,
} from 'lucide-react';
import {
  BaseMove,
  CameraPreset,
  CubeFinish,
  CubeSize,
  DockTab,
  Move,
  SolveResult,
} from '../cube/types';

interface BottomDockProps {
  cubeSize: CubeSize;
  activeTab: DockTab;
  collapsed: boolean;
  isSolved: boolean;
  isBusy: boolean;
  canUndo: boolean;
  finish: CubeFinish;
  soundEnabled: boolean;
  solveResult: SolveResult | null;
  solveStepIndex: number;
  isPlayingSolution: boolean;
  solveSpeed: number;
  onToggleCollapse: () => void;
  onChangeSize: (size: CubeSize) => void;
  onChangeTab: (tab: DockTab) => void;
  onMove: (move: Move) => void;
  onScramble: () => void;
  onUndo: () => void;
  onReset: () => void;
  onSolveAnalyze: () => void;
  onSolveStepForward: () => void;
  onSolveStepBack: () => void;
  onSolveTogglePlay: () => void;
  onSolveApplyAll: () => void;
  onSolveSpeedChange: (speed: number) => void;
  onChangeFinish: (finish: CubeFinish) => void;
  onChangeCameraPreset: (preset: CameraPreset) => void;
  onToggleSound: () => void;
}

const FACE_MOVES: Array<{ label: string; cw: Move; ccw: Move; base: BaseMove }> = [
  { label: 'Up', cw: 'U', ccw: "U'", base: 'U' },
  { label: 'Right', cw: 'R', ccw: "R'", base: 'R' },
  { label: 'Front', cw: 'F', ccw: "F'", base: 'F' },
  { label: 'Down', cw: 'D', ccw: "D'", base: 'D' },
  { label: 'Left', cw: 'L', ccw: "L'", base: 'L' },
  { label: 'Back', cw: 'B', ccw: "B'", base: 'B' },
];

export function BottomDock({
  cubeSize,
  activeTab,
  collapsed,
  isSolved,
  isBusy,
  canUndo,
  finish,
  soundEnabled,
  solveResult,
  solveStepIndex,
  isPlayingSolution,
  solveSpeed,
  onToggleCollapse,
  onChangeSize,
  onChangeTab,
  onMove,
  onScramble,
  onUndo,
  onReset,
  onSolveAnalyze,
  onSolveStepForward,
  onSolveStepBack,
  onSolveTogglePlay,
  onSolveApplyAll,
  onSolveSpeedChange,
  onChangeFinish,
  onChangeCameraPreset,
  onToggleSound,
}: BottomDockProps) {
  const activeStepRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (activeStepRef.current) {
      activeStepRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
        inline: 'center',
      });
    }
  }, [solveStepIndex, activeTab]);

  // Determine which stage is active at solveStepIndex
  let activeStageName = '';
  const completedStages = new Set<string>();
  if (solveResult && solveResult.stages.length > 0) {
    let cursor = 0;
    for (const st of solveResult.stages) {
      const end = cursor + st.moves.length;
      if (solveStepIndex >= end) {
        completedStages.add(st.name);
      } else if (solveStepIndex >= cursor && solveStepIndex < end && !activeStageName) {
        activeStageName = st.name;
      }
      cursor = end;
    }
  }

  return (
    <div
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center pointer-events-none"
      style={{ width: 'min(860px, 94vw)' }}
    >
      {/* Collapse / Expand toggle tab */}
      <button
        type="button"
        onClick={onToggleCollapse}
        className="pointer-events-auto mb-1.5 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-[#1a1f2b]/95 border border-white/10 rounded-lg transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
      >
        {collapsed ? (
          <>
            <ChevronUp className="w-3.5 h-3.5" />
            <span>Show Controls</span>
          </>
        ) : (
          <>
            <ChevronDown className="w-3.5 h-3.5" />
            <span>Hide Controls</span>
          </>
        )}
      </button>

      {/* Main Dock Panel (no backdrop-blur over WebGL) */}
      {!collapsed && (
        <div className="pointer-events-auto w-full bg-[#191d27]/96 border border-white/12 rounded-2xl shadow-2xl overflow-hidden">
          {/* Dock Header Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-b border-white/8 bg-[#141720]">
            {/* Cube Size Switcher (2x2 / 3x3) */}
            <div className="flex items-center gap-1 p-1 bg-[#0f1219] rounded-lg border border-white/8">
              <button
                type="button"
                onClick={() => onChangeSize(2)}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  cubeSize === 2
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                2×2 Pocket
              </button>
              <button
                type="button"
                onClick={() => onChangeSize(3)}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  cubeSize === 3
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                3×3 Classic
              </button>
            </div>

            {/* Workspace Mode Tabs */}
            <div
              role="tablist"
              aria-label="Cube workspace tabs"
              className="flex items-center gap-1 p-1 bg-[#0f1219] rounded-lg border border-white/8"
            >
              {(
                [
                  { id: 'controls', label: 'Controls' },
                  { id: 'solver', label: 'Solver' },
                  { id: 'studio', label: 'Studio' },
                ] as Array<{ id: DockTab; label: string }>
              ).map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    role="tab"
                    aria-selected={isActive}
                    type="button"
                    onClick={() => onChangeTab(tab.id)}
                    className={`px-3.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'bg-[#282f3f] text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Quick Reset & Undo */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onUndo}
                disabled={!canUndo || isBusy}
                title="Undo last move (Z)"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white hover:bg-white/8 disabled:opacity-35 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span>Undo</span>
              </button>
              <button
                type="button"
                onClick={onReset}
                title="Reset to solved cube"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white hover:bg-white/8 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>
          </div>

          {/* Tab Body */}
          <div className="p-4">
            {activeTab === 'controls' && (
              <div className="flex flex-col gap-3.5">
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {FACE_MOVES.map((fm) => (
                    <div
                      key={fm.base}
                      className="flex items-center justify-between gap-1 p-1 bg-[#12151d] border border-white/8 rounded-xl"
                    >
                      <button
                        type="button"
                        onClick={() => onMove(fm.cw)}
                        disabled={isPlayingSolution}
                        title={
                          fm.base === 'D'
                            ? `Turn ${fm.label} clockwise`
                            : `Turn ${fm.label} clockwise (${fm.base})`
                        }
                        className="flex-1 py-2 text-xs font-mono-tabular font-semibold text-slate-100 hover:bg-white/10 disabled:opacity-40 rounded-lg transition-colors cursor-pointer"
                      >
                        {fm.cw}
                      </button>
                      <div className="w-px h-4 bg-white/10" />
                      <button
                        type="button"
                        onClick={() => onMove(fm.ccw)}
                        disabled={isPlayingSolution}
                        title={
                          fm.base === 'D'
                            ? `Turn ${fm.label} counter-clockwise`
                            : `Turn ${fm.label} counter-clockwise (Shift+${fm.base})`
                        }
                        className="flex-1 py-2 text-xs font-mono-tabular font-semibold text-slate-400 hover:text-slate-100 hover:bg-white/10 disabled:opacity-40 rounded-lg transition-colors cursor-pointer"
                      >
                        {fm.ccw}
                      </button>
                    </div>
                  ))}
                </div>

                {/* Sideways Whole-Cube Rotation + Flip to Bottom Button */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/8">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-medium text-slate-400">Rotate Cube</span>
                    <div
                      title="Rotate cube sideways (Arrow Left / Arrow Right)"
                      className="flex items-center bg-[#12151d] border border-white/8 rounded-lg p-0.5"
                    >
                      <button
                        type="button"
                        onClick={() => onMove('Y')}
                        disabled={isPlayingSolution}
                        className="px-3 py-1 text-xs font-medium text-slate-200 hover:bg-white/10 disabled:opacity-40 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        ← Left (Y)
                      </button>
                      <div className="w-px h-3.5 bg-white/10" />
                      <button
                        type="button"
                        onClick={() => onMove("Y'")}
                        disabled={isPlayingSolution}
                        className="px-3 py-1 text-xs font-medium text-slate-200 hover:bg-white/10 disabled:opacity-40 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Right (Y') →
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => onMove('X2')}
                      disabled={isPlayingSolution}
                      title="Flip cube upside down to bring the bottom face to the top"
                      className="px-3 py-1.5 text-xs font-semibold text-amber-300 bg-[#12151d] hover:bg-white/10 disabled:opacity-40 border border-white/8 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Flip Top / Bottom
                    </button>
                  </div>

                  <span className="hidden lg:inline font-mono-tabular text-xs text-slate-500">
                    WASD: Freelook Camera · ←/→: Rotate Sideways · U R F L B: Faces · Z: Undo
                  </span>
                </div>
              </div>
            )}

            {activeTab === 'solver' && (
              <div className="flex flex-col gap-3">
                {/* Solver Action + Summary Header */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={onSolveAnalyze}
                      disabled={isBusy || isSolved}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Wand2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{solveResult ? 'Re-Solve Cube' : 'Solve Cube'}</span>
                    </button>

                    {solveResult && !solveResult.alreadySolved && (
                      <div className="flex items-center gap-2 text-xs text-slate-400 whitespace-nowrap">
                        <span className="text-slate-200 font-medium">{solveResult.methodLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">{solveResult.solveTimeMs} ms</span>
                      </div>
                    )}
                  </div>

                  {/* Playback Controls */}
                  {solveResult && !solveResult.alreadySolved && solveResult.moves.length > 0 && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={onSolveStepBack}
                        disabled={solveStepIndex === 0 || isPlayingSolution || isBusy}
                        title="Previous step"
                        className="p-2 text-slate-300 hover:text-white hover:bg-white/8 disabled:opacity-35 disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer"
                      >
                        <SkipBack className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={onSolveTogglePlay}
                        disabled={solveStepIndex >= solveResult.moves.length}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#283042] hover:bg-[#323c52] disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {isPlayingSolution ? (
                          <>
                            <Pause className="w-3.5 h-3.5" />
                            <span>Pause</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5" />
                            <span>Play</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={onSolveStepForward}
                        disabled={solveStepIndex >= solveResult.moves.length || isPlayingSolution || isBusy}
                        title="Next step"
                        className="p-2 text-slate-300 hover:text-white hover:bg-white/8 disabled:opacity-35 disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer"
                      >
                        <SkipForward className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={onSolveApplyAll}
                        disabled={solveStepIndex >= solveResult.moves.length || isPlayingSolution}
                        title="Apply all remaining moves"
                        className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-slate-300 hover:text-white hover:bg-white/8 disabled:opacity-35 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <FastForward className="w-3.5 h-3.5" />
                        <span>Finish</span>
                      </button>

                      {/* Speed Selector */}
                      <div className="hidden sm:flex items-center gap-0.5 ml-1 p-0.5 bg-[#12151d] border border-white/8 rounded-lg">
                        {[0.5, 1, 2].map((spd) => (
                          <button
                            key={spd}
                            type="button"
                            onClick={() => onSolveSpeedChange(spd)}
                            className={`px-2 py-1 text-[11px] font-mono-tabular font-medium rounded-md transition-colors cursor-pointer ${
                              solveSpeed === spd
                                ? 'bg-[#282f3f] text-amber-300'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {spd}×
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Solver State Area */}
                {isSolved ? (
                  <div className="flex items-center justify-between gap-4 px-3.5 py-2.5 bg-[#12161f] border border-emerald-500/20 rounded-xl">
                    <div className="flex items-center gap-2 text-xs text-emerald-300">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>
                        This {cubeSize}×{cubeSize} cube is solved. Scramble or twist faces to generate a solution.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={onScramble}
                      disabled={isBusy}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-white/8 hover:bg-white/14 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Shuffle className="w-3.5 h-3.5" />
                      <span>Scramble</span>
                    </button>
                  </div>
                ) : !solveResult ? (
                  <div className="px-3.5 py-2.5 bg-[#12161f] border border-white/8 rounded-xl text-xs text-slate-400">
                    Click <strong className="text-slate-200 font-semibold">Solve Cube</strong> to compute{' '}
                    {cubeSize === 2
                      ? 'an optimal shortest-path solution (≤11 moves)'
                      : 'a staged CFOP solution (Cross, F2L, OLL, PLL)'}{' '}
                    from the current cube state.
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {/* Stage progress (for 3x3 or multi-stage) */}
                    {solveResult.stages.length > 1 && (
                      <div className="flex items-center gap-2 overflow-x-auto clean-scroll pb-0.5 text-[11px]">
                        {solveResult.stages.map((st, idx) => {
                          const done = completedStages.has(st.name);
                          const active = activeStageName === st.name;
                          return (
                            <div key={st.name} className="flex items-center gap-2 shrink-0">
                              <span
                                className={`inline-flex items-center gap-1 font-medium ${
                                  done
                                    ? 'text-emerald-400'
                                    : active
                                    ? 'text-amber-300'
                                    : 'text-slate-500'
                                }`}
                              >
                                {done && <Check className="w-3 h-3" />}
                                <span>{st.name}</span>
                              </span>
                              {idx < solveResult.stages.length - 1 && (
                                <span className="text-slate-600" aria-hidden="true">
                                  /
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Move sequence strip */}
                    <div className="flex items-center gap-1.5 overflow-x-auto clean-scroll px-2.5 py-2 bg-[#11141c] border border-white/8 rounded-xl">
                      <span className="text-[11px] font-mono-tabular text-slate-500 mr-1.5 shrink-0">
                        {solveStepIndex}/{solveResult.moves.length}
                      </span>
                      {solveResult.moves.map((move, idx) => {
                        const isDone = idx < solveStepIndex;
                        const isCurrent = idx === solveStepIndex;
                        return (
                          <span
                            key={`${idx}-${move}`}
                            ref={isCurrent ? activeStepRef : null}
                            className={`px-2 py-0.5 text-xs font-mono-tabular rounded-md shrink-0 transition-colors ${
                              isCurrent
                                ? 'bg-amber-400 text-slate-950 font-semibold'
                                : isDone
                                ? 'text-slate-500 bg-white/4'
                                : 'text-slate-200 bg-white/8'
                            }`}
                          >
                            {move}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'studio' && (
              <div className="flex flex-wrap items-center justify-between gap-4">
                {/* Finish Picker */}
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-slate-400">Surface Finish</span>
                  <div className="flex items-center gap-1 p-1 bg-[#11141c] border border-white/8 rounded-lg">
                    {(
                      [
                        { id: 'gloss', label: 'Classic Gloss' },
                        { id: 'matte', label: 'Matte Speed' },
                        { id: 'carbon', label: 'Carbon Inlay' },
                      ] as Array<{ id: CubeFinish; label: string }>
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onChangeFinish(item.id)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          finish === item.id
                            ? 'bg-[#282f3f] text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Camera Presets */}
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-slate-400">Camera Angle</span>
                  <div className="flex items-center gap-1 p-1 bg-[#11141c] border border-white/8 rounded-lg">
                    {(
                      [
                        { id: 'iso', label: 'Isometric' },
                        { id: 'topFront', label: 'Top-Front' },
                        { id: 'backBottom', label: 'Back-Bottom' },
                      ] as Array<{ id: CameraPreset; label: string }>
                    ).map((cam) => (
                      <button
                        key={cam.id}
                        type="button"
                        onClick={() => onChangeCameraPreset(cam.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white hover:bg-white/8 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Camera className="w-3 h-3 text-slate-400" />
                        <span>{cam.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Sound Toggle */}
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-slate-400">Tactile Audio</span>
                  <button
                    type="button"
                    onClick={onToggleSound}
                    className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-200 bg-[#11141c] hover:bg-[#1e2330] border border-white/8 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {soundEnabled ? (
                      <>
                        <Volume2 className="w-3.5 h-3.5 text-amber-400" />
                        <span>Sound On</span>
                      </>
                    ) : (
                      <>
                        <VolumeX className="w-3.5 h-3.5 text-slate-500" />
                        <span>Sound Off</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
