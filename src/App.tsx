import { useCallback, useEffect, useRef, useState } from 'react';
import { soundEngine } from './audio/soundEngine';
import { BottomDock } from './components/BottomDock';
import { TopBar } from './components/TopBar';
import {
  applyMove,
  applyMoves,
  createSolvedCube,
  generateScramble,
  invertMove,
  isCubeSolved,
} from './cube/cubeLogic';
import { solve2x2 } from './cube/solver2x2';
import { solve3x3 } from './cube/solver3x3';
import {
  CameraPreset,
  CubeFinish,
  CubeSize,
  CubeState,
  DockTab,
  Move,
  SolveResult,
} from './cube/types';
import { CubeSceneManager } from './three/CubeSceneManager';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<CubeSceneManager | null>(null);

  const [cubeSize, setCubeSize] = useState<CubeSize>(3);
  const [cubeState, setCubeState] = useState<CubeState>(() => createSolvedCube(3));
  const cubeStateRef = useRef<CubeState>(cubeState);

  const [activeTab, setActiveTab] = useState<DockTab>('controls');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [finish, setFinish] = useState<CubeFinish>('gloss');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [webglError, setWebglError] = useState(false);

  const [moveCount, setMoveCount] = useState(0);
  const [undoStack, setUndoStack] = useState<Move[]>([]);
  const [isScrambling, setIsScrambling] = useState(false);

  // Timer state
  const [timerRunning, setTimerRunning] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const timerStartRef = useRef<number>(0);
  const hasScrambledRef = useRef<boolean>(false);

  // Solver state
  const [solveResult, setSolveResult] = useState<SolveResult | null>(null);
  const [solveStepIndex, setSolveStepIndex] = useState(0);
  const [isPlayingSolution, setIsPlayingSolution] = useState(false);
  const [solveSpeed, setSolveSpeed] = useState<number>(1);

  const playbackTokenRef = useRef<number>(0);
  const isPlayingRef = useRef<boolean>(false);
  const solveSpeedRef = useRef<number>(1);
  const solveResultRef = useRef<SolveResult | null>(null);
  const solveStepIndexRef = useRef<number>(0);

  useEffect(() => {
    cubeStateRef.current = cubeState;
  }, [cubeState]);

  useEffect(() => {
    solveSpeedRef.current = solveSpeed;
  }, [solveSpeed]);

  useEffect(() => {
    solveResultRef.current = solveResult;
  }, [solveResult]);

  useEffect(() => {
    solveStepIndexRef.current = solveStepIndex;
  }, [solveStepIndex]);

  useEffect(() => {
    isPlayingRef.current = isPlayingSolution;
  }, [isPlayingSolution]);

  const stopPlayback = useCallback(() => {
    playbackTokenRef.current += 1;
    setIsPlayingSolution(false);
    isPlayingRef.current = false;
  }, []);

  const commitLogicalMove = useCallback((move: Move, trackUndo = true, countAsSolveMove = true) => {
    const wasSolved = isCubeSolved(cubeStateRef.current);
    const next = applyMove(cubeStateRef.current, move);
    cubeStateRef.current = next;
    setCubeState(next);

    if (trackUndo) {
      setUndoStack((prev) => [...prev, move]);
    }
    if (countAsSolveMove) {
      setMoveCount((c) => c + 1);
      if (hasScrambledRef.current && !isCubeSolved(next)) {
        setTimerRunning((running) => {
          if (!running) {
            timerStartRef.current = performance.now();
          }
          return true;
        });
      }
    }

    if (!wasSolved && isCubeSolved(next)) {
      setTimerRunning(false);
      hasScrambledRef.current = false;
      soundEngine.playSolvedChime();
    }
  }, []);

  const handleUserMove = useCallback(
    (move: Move) => {
      if (isPlayingRef.current) return;
      const isWholeCube = move[0] === 'X' || move[0] === 'Y' || move[0] === 'Z';
      setSolveResult(null);
      setSolveStepIndex(0);
      commitLogicalMove(move, true, !isWholeCube);
      sceneRef.current?.enqueueMove(move, isWholeCube ? 210 : 175, false);
    },
    [commitLogicalMove]
  );

  // Mount Three.js scene once
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const manager = new CubeSceneManager(
      mount,
      {
        onUserMove: (m) => handleUserMoveRef.current(m),
        onTurnSound: () => soundEngine.playTurn(0.95 + Math.random() * 0.12),
        onWebGLUnavailable: () => setWebglError(true),
      },
      3,
      'gloss'
    );
    sceneRef.current = manager;

    return () => {
      manager.dispose();
      sceneRef.current = null;
    };
  }, []);

  const handleUserMoveRef = useRef(handleUserMove);
  useEffect(() => {
    handleUserMoveRef.current = handleUserMove;
  }, [handleUserMove]);

  // Live timer ticker
  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setElapsedMs(performance.now() - timerStartRef.current);
    }, 80);
    return () => clearInterval(id);
  }, [timerRunning]);

  const handleScramble = useCallback(() => {
    if (isScrambling) return;
    stopPlayback();
    sceneRef.current?.clearQueue();

    const size = cubeStateRef.current.size;
    const scrambleMoves = generateScramble(size);

    setIsScrambling(true);
    setSolveResult(null);
    setSolveStepIndex(0);
    setUndoStack([]);
    setMoveCount(0);
    setTimerRunning(false);
    setElapsedMs(0);
    hasScrambledRef.current = true;

    const nextState = applyMoves(cubeStateRef.current, scrambleMoves);
    cubeStateRef.current = nextState;
    setCubeState(nextState);

    sceneRef.current?.enqueueMoves(scrambleMoves, 75, () => {
      setIsScrambling(false);
    });
  }, [isScrambling, stopPlayback]);

  const handleReset = useCallback(() => {
    stopPlayback();
    const size = cubeStateRef.current.size;
    const solved = createSolvedCube(size);
    cubeStateRef.current = solved;
    setCubeState(solved);
    setUndoStack([]);
    setMoveCount(0);
    setTimerRunning(false);
    setElapsedMs(0);
    setIsScrambling(false);
    setSolveResult(null);
    setSolveStepIndex(0);
    hasScrambledRef.current = false;
    sceneRef.current?.resetSolved(size);
  }, [stopPlayback]);

  const handleChangeSize = useCallback(
    (newSize: CubeSize) => {
      if (newSize === cubeSize) return;
      stopPlayback();
      const solved = createSolvedCube(newSize);
      cubeStateRef.current = solved;
      setCubeSize(newSize);
      setCubeState(solved);
      setUndoStack([]);
      setMoveCount(0);
      setTimerRunning(false);
      setElapsedMs(0);
      setIsScrambling(false);
      setSolveResult(null);
      setSolveStepIndex(0);
      hasScrambledRef.current = false;
      sceneRef.current?.resetSolved(newSize);
    },
    [cubeSize, stopPlayback]
  );

  const handleUndo = useCallback(() => {
    if (isScrambling || isPlayingSolution || undoStack.length === 0) return;
    const last = undoStack[undoStack.length - 1];
    const isWholeCube = last[0] === 'X' || last[0] === 'Y' || last[0] === 'Z';
    const inv = invertMove(last);
    setUndoStack((prev) => prev.slice(0, -1));
    setSolveResult(null);
    setSolveStepIndex(0);
    commitLogicalMove(inv, false, false);
    if (!isWholeCube) {
      setMoveCount((c) => Math.max(0, c - 1));
    }
    sceneRef.current?.enqueueMove(inv, 165, false);
  }, [commitLogicalMove, isPlayingSolution, isScrambling, undoStack]);

  const handleSolveAnalyze = useCallback(() => {
    if (isScrambling || isPlayingSolution) return;
    const current = cubeStateRef.current;
    const res = current.size === 2 ? solve2x2(current) : solve3x3(current);
    setSolveResult(res);
    setSolveStepIndex(0);
    solveResultRef.current = res;
    solveStepIndexRef.current = 0;
  }, [isPlayingSolution, isScrambling]);

  const handleSolveStepForward = useCallback(() => {
    const res = solveResultRef.current;
    const idx = solveStepIndexRef.current;
    if (!res || idx >= res.moves.length || sceneRef.current?.isAnimating()) return;
    const move = res.moves[idx];
    const nextIdx = idx + 1;
    setSolveStepIndex(nextIdx);
    solveStepIndexRef.current = nextIdx;
    commitLogicalMove(move, true, true);
    const dur = Math.round(210 / solveSpeedRef.current);
    sceneRef.current?.enqueueMove(move, dur, false);
  }, [commitLogicalMove]);

  const handleSolveStepBack = useCallback(() => {
    const res = solveResultRef.current;
    const idx = solveStepIndexRef.current;
    if (!res || idx <= 0 || sceneRef.current?.isAnimating()) return;
    const prevIdx = idx - 1;
    const inv = invertMove(res.moves[prevIdx]);
    setSolveStepIndex(prevIdx);
    solveStepIndexRef.current = prevIdx;
    setUndoStack((prev) => prev.slice(0, -1));
    commitLogicalMove(inv, false, false);
    setMoveCount((c) => Math.max(0, c - 1));
    const dur = Math.round(210 / solveSpeedRef.current);
    sceneRef.current?.enqueueMove(inv, dur, false);
  }, [commitLogicalMove]);

  const runPlaybackStep = useCallback(
    (token: number) => {
      if (playbackTokenRef.current !== token || !isPlayingRef.current) return;
      const res = solveResultRef.current;
      const idx = solveStepIndexRef.current;
      if (!res || idx >= res.moves.length) {
        stopPlayback();
        return;
      }

      const move = res.moves[idx];
      const nextIdx = idx + 1;
      setSolveStepIndex(nextIdx);
      solveStepIndexRef.current = nextIdx;
      commitLogicalMove(move, true, true);

      const dur = Math.round(230 / solveSpeedRef.current);
      sceneRef.current?.enqueueMove(move, dur, false, () => {
        if (playbackTokenRef.current === token && isPlayingRef.current) {
          if (nextIdx >= res.moves.length) {
            stopPlayback();
          } else {
            runPlaybackStep(token);
          }
        }
      });
    },
    [commitLogicalMove, stopPlayback]
  );

  const handleSolveTogglePlay = useCallback(() => {
    const res = solveResultRef.current;
    if (!res || solveStepIndexRef.current >= res.moves.length) return;

    if (isPlayingRef.current) {
      stopPlayback();
    } else {
      const token = playbackTokenRef.current + 1;
      playbackTokenRef.current = token;
      setIsPlayingSolution(true);
      isPlayingRef.current = true;
      runPlaybackStep(token);
    }
  }, [runPlaybackStep, stopPlayback]);

  const handleSolveApplyAll = useCallback(() => {
    const res = solveResultRef.current;
    const idx = solveStepIndexRef.current;
    if (!res || idx >= res.moves.length) return;
    stopPlayback();

    const remaining = res.moves.slice(idx);
    const nextState = applyMoves(cubeStateRef.current, remaining);
    cubeStateRef.current = nextState;
    setCubeState(nextState);
    setUndoStack((prev) => [...prev, ...remaining]);
    setMoveCount((c) => c + remaining.length);
    setSolveStepIndex(res.moves.length);
    solveStepIndexRef.current = res.moves.length;

    sceneRef.current?.applyInstantMoves(remaining);

    if (isCubeSolved(nextState)) {
      setTimerRunning(false);
      hasScrambledRef.current = false;
      soundEngine.playSolvedChime();
    }
  }, [stopPlayback]);

  const handleChangeTab = useCallback(
    (tab: DockTab) => {
      setActiveTab(tab);
      if (tab === 'solver' && !solveResultRef.current && !isCubeSolved(cubeStateRef.current)) {
        // Auto-compute solution immediately when opening the Solver tab!
        const current = cubeStateRef.current;
        const res = current.size === 2 ? solve2x2(current) : solve3x3(current);
        setSolveResult(res);
        setSolveStepIndex(0);
      }
    },
    []
  );

  const handleChangeFinish = useCallback((nextFinish: CubeFinish) => {
    setFinish(nextFinish);
    sceneRef.current?.setFinish(nextFinish);
  }, []);

  const handleChangeCameraPreset = useCallback((preset: CameraPreset) => {
    sceneRef.current?.setCameraPreset(preset);
  }, []);

  const handleToggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      soundEngine.enabled = next;
      return next;
    });
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const key = e.key.toUpperCase();

      if (key === 'H') {
        setDockCollapsed((c) => !c);
        return;
      }
      if (key === 'Z') {
        handleUndo();
        return;
      }
      if (key === 'ARROWLEFT' || key === 'ARROWRIGHT') {
        e.preventDefault();
        if (isScrambling || isPlayingRef.current) return;
        if (e.repeat && sceneRef.current?.isAnimating()) return;
        if (key === 'ARROWLEFT') handleUserMove('Y');
        else handleUserMove("Y'");
        return;
      }
      if (['U', 'R', 'F', 'L', 'B'].includes(key)) {
        if (isScrambling || isPlayingRef.current) return;
        const move = (e.shiftKey ? `${key}'` : key) as Move;
        handleUserMove(move);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleUserMove, isScrambling]);

  const isSolved = isCubeSolved(cubeState);

  return (
    <div className="relative flex flex-col w-full h-full bg-[#13161d] overflow-hidden">
      <TopBar
        cubeSize={cubeSize}
        moveCount={moveCount}
        elapsedMs={elapsedMs}
        isSolved={isSolved}
        isBusy={isScrambling || isPlayingSolution}
        onScramble={handleScramble}
      />

      {/* Full-viewport unobstructed 3D WebGL stage */}
      <main className="relative flex-1 w-full h-full overflow-hidden">
        <div ref={canvasMountRef} className="w-full h-full" />

        {webglError && (
          <div className="absolute inset-0 flex items-center justify-center p-6 bg-[#13161d]">
            <div className="max-w-md p-6 bg-[#1a1f2b] border border-white/10 rounded-2xl text-center">
              <h2 className="font-display text-lg font-semibold text-white mb-2">
                3D Graphics Unavailable
              </h2>
              <p className="text-sm text-slate-400">
                Your browser or device does not have WebGL enabled. Please enable hardware acceleration or try a modern browser.
              </p>
            </div>
          </div>
        )}
      </main>

      <BottomDock
        cubeSize={cubeSize}
        activeTab={activeTab}
        collapsed={dockCollapsed}
        isSolved={isSolved}
        isBusy={isScrambling}
        canUndo={undoStack.length > 0}
        finish={finish}
        soundEnabled={soundEnabled}
        solveResult={solveResult}
        solveStepIndex={solveStepIndex}
        isPlayingSolution={isPlayingSolution}
        solveSpeed={solveSpeed}
        onToggleCollapse={() => setDockCollapsed((c) => !c)}
        onChangeSize={handleChangeSize}
        onChangeTab={handleChangeTab}
        onMove={handleUserMove}
        onScramble={handleScramble}
        onUndo={handleUndo}
        onReset={handleReset}
        onSolveAnalyze={handleSolveAnalyze}
        onSolveStepForward={handleSolveStepForward}
        onSolveStepBack={handleSolveStepBack}
        onSolveTogglePlay={handleSolveTogglePlay}
        onSolveApplyAll={handleSolveApplyAll}
        onSolveSpeedChange={setSolveSpeed}
        onChangeFinish={handleChangeFinish}
        onChangeCameraPreset={handleChangeCameraPreset}
        onToggleSound={handleToggleSound}
      />
    </div>
  );
}
