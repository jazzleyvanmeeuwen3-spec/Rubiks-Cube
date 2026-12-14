import { applyMove, applyMoves, cloneCubeState, isCubeSolved, parseMove, simplifyMoves } from './cubeLogic';
import { BaseMove, CubeState, FaceColor, Move, SolveResult, SolveStage } from './types';

const SIDE_FACES_CW: BaseMove[] = ['F', 'R', 'B', 'L'];

function rotateBaseY(base: BaseMove, k: number): BaseMove {
  if (base === 'U' || base === 'D') return base;
  const idx = SIDE_FACES_CW.indexOf(base);
  return SIDE_FACES_CW[(idx + k) % 4];
}

function rotateMoveY(move: Move, k: number): Move {
  const { base, turns } = parseMove(move);
  const rb = rotateBaseY(base, k);
  if (turns === 1) return rb as Move;
  if (turns === 2) return `${rb}2` as Move;
  return `${rb}'` as Move;
}

class SolverSession {
  state: CubeState;
  stages: SolveStage[] = [];
  currentStageMoves: Move[] = [];

  constructor(initial: CubeState) {
    this.state = cloneCubeState(initial);
  }

  beginStage(name: string): void {
    this.currentStageMoves = [];
    this.stages.push({ name, moves: this.currentStageMoves });
  }

  push(moves: Move[], k = 0): void {
    for (const m of moves) {
      const rm = k === 0 ? m : rotateMoveY(m, k);
      this.state = applyMove(this.state, rm);
      this.currentStageMoves.push(rm);
    }
  }

  finishStage(): void {
    const simplified = simplifyMoves(this.currentStageMoves);
    const last = this.stages[this.stages.length - 1];
    last.moves = simplified;
    if (simplified.length === 0) {
      this.stages.pop();
    }
  }
}

/**
 * Helper to read sticker in a Y-rotated frame k (0=F, 1=R, 2=B, 3=L).
 */
function getRotatedColors(state: CubeState, k: number) {
  const fNames = ['F', 'R', 'B', 'L'] as const;
  const F = state.faces[fNames[k % 4]];
  const R = state.faces[fNames[(k + 1) % 4]];
  const B = state.faces[fNames[(k + 2) % 4]];
  const L = state.faces[fNames[(k + 3) % 4]];

  // U indices: 0=ULB, 1=UB, 2=UBR, 3=UL, 4=U, 5=UR, 6=UFL, 7=UF, 8=URF
  // When new Front is old Right (k+1): old UR (5: r=1,c=2) becomes new UF (7: r=2,c=1)
  // => next[r][c] = cur[2-c][r]
  const rotU = (arr: FaceColor[], steps: number): FaceColor[] => {
    let cur = [...arr];
    for (let s = 0; s < steps; s++) {
      const next = new Array<FaceColor>(9);
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          next[r * 3 + c] = cur[(2 - c) * 3 + r];
        }
      }
      cur = next;
    }
    return cur;
  };

  // D indices: 0=DLF, 1=DF, 2=DFR, 3=DL, 4=D, 5=DR, 6=DBL, 7=DB, 8=DRB
  // When new Front is old Right (k+1): old DR (5: r=1,c=2) becomes new DF (1: r=0,c=1)
  // => next[r][c] = cur[c][2-r]
  const rotD = (arr: FaceColor[], steps: number): FaceColor[] => {
    let cur = [...arr];
    for (let s = 0; s < steps; s++) {
      const next = new Array<FaceColor>(9);
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          next[r * 3 + c] = cur[c * 3 + (2 - r)];
        }
      }
      cur = next;
    }
    return cur;
  };

  return {
    U: rotU(state.faces.U, k % 4),
    D: rotD(state.faces.D, k % 4),
    F,
    R,
    B,
    L,
  };
}

function solveCross(session: SolverSession): void {
  session.beginStage('White Cross');
  const cD = session.state.faces.D[4];

  for (let k = 0; k < 4; k++) {
    const targetF = getRotatedColors(session.state, k).F[4];
    const isThisSolved = () => {
      const g = getRotatedColors(session.state, k);
      return g.D[1] === cD && g.F[7] === targetF;
    };

    if (isThisSolved()) continue;

    // 1. Ensure target edge is in U layer without disturbing already-solved D edges (0..k-1)
    const findInU = (): number => {
      const g = getRotatedColors(session.state, k);
      const uEdges: Array<[FaceColor, FaceColor]> = [
        [g.U[7], g.F[1]], // 0: UF
        [g.U[5], g.R[1]], // 1: UR
        [g.U[1], g.B[1]], // 2: UB
        [g.U[3], g.L[1]], // 3: UL
      ];
      for (let i = 0; i < 4; i++) {
        const [a, b] = uEdges[i];
        if ((a === cD && b === targetF) || (a === targetF && b === cD)) return i;
      }
      return -1;
    };

    if (findInU() === -1) {
      // Check E-slice slots (m = 0..3: FR, RB, BL, LF in global frame)
      let found = false;
      for (let m = 0; m < 4 && !found; m++) {
        const gm = getRotatedColors(session.state, m);
        const a = gm.F[5];
        const b = gm.R[3];
        if ((a === cD && b === targetF) || (a === targetF && b === cD)) {
          // Bring FR to U without breaking any D-edge!
          // R U R' moves FR -> UF, restores DR (and any other D edges)
          // Wait: if k > 0, check if m+1 is already solved? No, R U R' restores DR!
          session.push(['R', 'U', "R'"], m);
          found = true;
        }
      }

      // Check D-layer slots (m = 0..3: DF, DR, DB, DL in global frame)
      for (let m = 0; m < 4 && !found; m++) {
        const gm = getRotatedColors(session.state, m);
        const a = gm.D[1];
        const b = gm.F[7];
        if ((a === cD && b === targetF) || (a === targetF && b === cD)) {
          // Slot m is guaranteed NOT to be an already-solved edge
          session.push(['F2'], m);
          found = true;
        }
      }
    }

    // 2. Align target edge in U layer above slot k (at UF in k's frame)
    const uSlot = findInU();
    if (uSlot === 1) session.push(['U'], k);
    else if (uSlot === 2) session.push(['U2'], k);
    else if (uSlot === 3) session.push(["U'"], k);

    // 3. Insert UF into DF in k's frame
    const g = getRotatedColors(session.state, k);
    if (g.U[7] === cD) {
      session.push(['F2'], k);
    } else {
      // Flipped at UF: U' R' F R inserts UF -> DF while restoring DR
      session.push(["U'", "R'", 'F', 'R'], k);
    }
  }

  session.finishStage();
}

function solveFirstLayerCorners(session: SolverSession): void {
  session.beginStage('First Layer Corners');
  const cD = session.state.faces.D[4];

  for (let k = 0; k < 4; k++) {
    const gk0 = getRotatedColors(session.state, k);
    const cF = gk0.F[4];
    const cR = gk0.R[4];

    const matchesTarget = (a: FaceColor, b: FaceColor, c: FaceColor) => {
      const s = [a, b, c];
      return s.includes(cD) && s.includes(cF) && s.includes(cR);
    };

    const isSolved = () => {
      const g = getRotatedColors(session.state, k);
      return g.D[2] === cD && g.F[8] === cF && g.R[6] === cR;
    };

    if (isSolved()) continue;

    // Check if corner is in D-layer (DFR in some frame m)
    for (let m = 0; m < 4; m++) {
      const gm = getRotatedColors(session.state, m);
      if (matchesTarget(gm.D[2], gm.F[8], gm.R[6])) {
        session.push(['R', 'U', "R'"], m);
        break;
      }
    }

    // Find corner in U-layer in k's frame (0=URF, 1=UBR, 2=ULB, 3=UFL)
    const g = getRotatedColors(session.state, k);
    const uCorners: Array<[FaceColor, FaceColor, FaceColor]> = [
      [g.U[8], g.F[2], g.R[0]], // 0: URF
      [g.U[2], g.R[2], g.B[0]], // 1: UBR
      [g.U[0], g.B[2], g.L[0]], // 2: ULB
      [g.U[6], g.L[2], g.F[0]], // 3: UFL
    ];

    let uSlot = -1;
    for (let i = 0; i < 4; i++) {
      if (matchesTarget(...uCorners[i])) {
        uSlot = i;
        break;
      }
    }

    if (uSlot === 1) session.push(['U'], k);
    else if (uSlot === 2) session.push(['U2'], k);
    else if (uSlot === 3) session.push(["U'"], k);

    // Insert URF into DFR
    const g2 = getRotatedColors(session.state, k);
    if (g2.R[0] === cD) {
      session.push(['R', 'U', "R'"], k);
    } else if (g2.F[2] === cD) {
      session.push(["F'", "U'", 'F'], k);
    } else {
      // cD is on U[8]
      session.push(['R', 'U2', "R'", "U'", 'R', 'U', "R'"], k);
    }
  }

  session.finishStage();
}

function solveMiddleLayer(session: SolverSession): void {
  session.beginStage('Middle Layer');

  for (let k = 0; k < 4; k++) {
    const gk0 = getRotatedColors(session.state, k);
    const cF = gk0.F[4];
    const cR = gk0.R[4];

    const isSolved = () => {
      const g = getRotatedColors(session.state, k);
      return g.F[5] === cF && g.R[3] === cR;
    };

    if (isSolved()) continue;

    // Check if edge is in E-slice in some frame m
    for (let m = 0; m < 4; m++) {
      const gm = getRotatedColors(session.state, m);
      const a = gm.F[5];
      const b = gm.R[3];
      if ((a === cF && b === cR) || (a === cR && b === cF)) {
        session.push(['U', 'R', "U'", "R'", "U'", "F'", 'U', 'F'], m);
        break;
      }
    }

    // Find in U-layer in k's frame (0=UF, 1=UR, 2=UB, 3=UL)
    const g = getRotatedColors(session.state, k);
    const uEdges: Array<[FaceColor, FaceColor]> = [
      [g.U[7], g.F[1]], // 0: UF
      [g.U[5], g.R[1]], // 1: UR
      [g.U[1], g.B[1]], // 2: UB
      [g.U[3], g.L[1]], // 3: UL
    ];

    let uSlot = -1;
    for (let i = 0; i < 4; i++) {
      const [a, b] = uEdges[i];
      if ((a === cF && b === cR) || (a === cR && b === cF)) {
        uSlot = i;
        break;
      }
    }

    const [topColor] = uEdges[uSlot];
    if (topColor === cR) {
      // Front sticker is cF -> align to UF (slot 0) and insert right
      if (uSlot === 1) session.push(['U'], k);
      else if (uSlot === 2) session.push(['U2'], k);
      else if (uSlot === 3) session.push(["U'"], k);
      session.push(['U', 'R', "U'", "R'", "U'", "F'", 'U', 'F'], k);
    } else {
      // Side sticker is cR -> align to UR (slot 1) and insert left into FR
      if (uSlot === 0) session.push(["U'"], k);
      else if (uSlot === 2) session.push(['U'], k);
      else if (uSlot === 3) session.push(['U2'], k);
      session.push(["U'", "F'", 'U', 'F', 'U', 'R', "U'", "R'"], k);
    }
  }

  session.finishStage();
}

function solveYellowCross(session: SolverSession): void {
  session.beginStage('Last Layer Cross');
  const cU = session.state.faces.U[4];

  for (let guard = 0; guard < 4; guard++) {
    const u = session.state.faces.U;
    const ub = u[1] === cU;
    const ur = u[5] === cU;
    const uf = u[7] === cU;
    const ul = u[3] === cU;
    const count = Number(ub) + Number(ur) + Number(uf) + Number(ul);

    if (count === 4) break;

    if (count === 0) {
      session.push(['F', 'R', 'U', "R'", "U'", "F'"]);
    } else if (ul && ur) {
      // Horizontal line
      session.push(['F', 'R', 'U', "R'", "U'", "F'"]);
    } else if (ub && uf) {
      // Vertical line -> U then line alg
      session.push(['U', 'F', 'R', 'U', "R'", "U'", "F'"]);
    } else {
      // L-shape: put at UB & UL
      if (ub && ur) session.push(["U'"]);
      else if (ur && uf) session.push(['U2']);
      else if (uf && ul) session.push(['U']);
      session.push(['F', 'U', 'R', "U'", "R'", "F'"]);
    }
  }

  session.finishStage();
}

function solveOrientCorners(session: SolverSession): void {
  session.beginStage('Orient Last Layer');
  const cU = session.state.faces.U[4];

  // Encode orientation (0=on U, 1=CW, 2=CCW) of the 4 U corners [ULB, UBR, URF, UFL]
  const getCornerOri = (s: CubeState): number => {
    const f = s.faces;
    // ULB: U[0], L[0], B[2] (CW from U: U->L->B)
    const o0 = f.U[0] === cU ? 0 : f.L[0] === cU ? 1 : 2;
    // UBR: U[2], B[0], R[2] (CW from U: U->B->R)
    const o1 = f.U[2] === cU ? 0 : f.B[0] === cU ? 1 : 2;
    // URF: U[8], R[0], F[2] (CW from U: U->R->F)
    const o2 = f.U[8] === cU ? 0 : f.R[0] === cU ? 1 : 2;
    // UFL: U[6], F[0], L[2] (CW from U: U->F->L)
    const o3 = f.U[6] === cU ? 0 : f.F[0] === cU ? 1 : 2;
    return ((o0 * 3 + o1) * 3 + o2) * 3 + o3;
  };

  const startCode = getCornerOri(session.state);
  if (startCode === 0) {
    session.finishStage();
    return;
  }

  // Tiny BFS over the 27 reachable corner orientation states using U turns + Sune + Antisune
  const SUNE: Move[] = ['R', 'U', "R'", 'U', 'R', 'U2', "R'"];
  const ANTISUNE: Move[] = ['R', 'U2', "R'", "U'", 'R', "U'", "R'"];
  const actions: Array<{ moves: Move[]; preU: Move[] }> = [
    { preU: [], moves: SUNE },
    { preU: ['U'], moves: SUNE },
    { preU: ["U'"], moves: SUNE },
    { preU: ['U2'], moves: SUNE },
    { preU: [], moves: ANTISUNE },
    { preU: ['U'], moves: ANTISUNE },
    { preU: ["U'"], moves: ANTISUNE },
    { preU: ['U2'], moves: ANTISUNE },
  ];

  const visited = new Set<number>([startCode]);
  const queue: Array<{ state: CubeState; path: Move[] }> = [
    { state: cloneCubeState(session.state), path: [] },
  ];

  let foundPath: Move[] | null = null;
  let head = 0;
  while (head < queue.length && !foundPath) {
    const cur = queue[head++];
    for (const act of actions) {
      const stepMoves = [...act.preU, ...act.moves];
      const nextState = applyMoves(cur.state, stepMoves);
      const code = getCornerOri(nextState);
      if (code === 0) {
        foundPath = [...cur.path, ...stepMoves];
        break;
      }
      if (!visited.has(code)) {
        visited.add(code);
        queue.push({ state: nextState, path: [...cur.path, ...stepMoves] });
      }
    }
  }

  if (foundPath) {
    session.push(foundPath);
  }

  session.finishStage();
}

function solvePermuteLastLayer(session: SolverSession): void {
  session.beginStage('Permute Last Layer');

  // 1. Permute corners (Headlights check)
  const getHeadlightSide = (): number => {
    for (let m = 0; m < 4; m++) {
      const gm = getRotatedColors(session.state, m);
      if (gm.F[0] === gm.F[2]) return m;
    }
    return -1;
  };

  const countHeadlights = (): number => {
    let cnt = 0;
    for (let m = 0; m < 4; m++) {
      const gm = getRotatedColors(session.state, m);
      if (gm.F[0] === gm.F[2]) cnt++;
    }
    return cnt;
  };

  const hlCount = countHeadlights();
  if (hlCount === 0) {
    // Y-perm (diagonal corner swap)
    session.push(['F', 'R', "U'", "R'", "U'", 'R', 'U', "R'", "F'", 'R', 'U', "R'", "U'", "R'", 'F', 'R', "F'"]);
  } else if (hlCount === 1) {
    // Put headlights on Left (m === 3) and apply T-perm
    const side = getHeadlightSide();
    if (side === 0) session.push(['U']);
    else if (side === 1) session.push(['U2']);
    else if (side === 2) session.push(["U'"]);
    session.push(['R', 'U', "R'", "U'", "R'", 'F', 'R2', "U'", "R'", "U'", 'R', 'U', "R'", "F'"]);
  }

  // Align corners with centers
  const cF = session.state.faces.F[4];
  for (let a = 0; a < 4; a++) {
    if (session.state.faces.F[0] === cF) break;
    session.push(['U']);
  }

  // 2. Permute edges (Ua, Ub, H, Z via up to 2 U-perms)
  for (let guard = 0; guard < 3; guard++) {
    const solvedEdges: number[] = [];
    for (let m = 0; m < 4; m++) {
      const gm = getRotatedColors(session.state, m);
      if (gm.F[1] === gm.F[4]) solvedEdges.push(m);
    }

    if (solvedEdges.length === 4) break;

    if (solvedEdges.length === 0) {
      // Check if opposite swap (H-perm) or adjacent swap (Z-perm)
      // Applying Ua-perm in frame 0 always reduces 0-solved to 1-solved!
      session.push(['R', "U'", 'R', 'U', 'R', 'U', 'R', "U'", "R'", "U'", 'R2']);
    } else {
      // 1 solved edge: put solved edge at Back (k = (solvedEdges[0] + 2) % 4)
      const k = (solvedEdges[0] + 2) % 4;
      const gk = getRotatedColors(session.state, k);
      // Looking at k's F face: if F[1] === R[4], F needs to go to R? Wait:
      // Ua-perm: R U' R U R U R U' R' U' R2 cycles F -> L -> R -> F (CCW) or F -> R -> L -> F (CW)?
      // Let's check: R U' R U R U R U' R' U' R2:
      // Apply Ua to check, or pick Ua vs Ub based on whether F[1] === gk.R[4]!
      // Actually let's check both dynamically on a quick clone so it's 100% immune to chirality typos!
      const ua: Move[] = ['R', "U'", 'R', 'U', 'R', 'U', 'R', "U'", "R'", "U'", 'R2'];
      const ub: Move[] = ['R2', 'U', 'R', 'U', "R'", "U'", "R'", "U'", "R'", 'U', "R'"];
      const testState = applyMoves(
        session.state,
        ua.map((m) => rotateMoveY(m, k))
      );
      if (isCubeSolved(testState)) {
        session.push(ua, k);
      } else {
        session.push(ub, k);
      }
    }
  }

  // Final AUF just in case
  for (let a = 0; a < 4; a++) {
    if (isCubeSolved(session.state)) break;
    session.push(['U']);
  }

  session.finishStage();
}

export function solve3x3(initial: CubeState): SolveResult {
  const t0 = performance.now();

  if (isCubeSolved(initial)) {
    return {
      solved: true,
      alreadySolved: true,
      moves: [],
      stages: [],
      solveTimeMs: Math.round((performance.now() - t0) * 10) / 10,
      methodLabel: 'Staged CFOP (2-Look OLL/PLL)',
    };
  }

  const session = new SolverSession(initial);
  solveCross(session);
  solveFirstLayerCorners(session);
  solveMiddleLayer(session);
  solveYellowCross(session);
  solveOrientCorners(session);
  solvePermuteLastLayer(session);

  const allMoves = simplifyMoves(session.stages.flatMap((s) => s.moves));
  const verified = isCubeSolved(session.state);

  return {
    solved: verified,
    alreadySolved: false,
    moves: allMoves,
    stages: session.stages,
    solveTimeMs: Math.round((performance.now() - t0) * 10) / 10,
    methodLabel: `CFOP · ${allMoves.length} moves`,
  };
}
