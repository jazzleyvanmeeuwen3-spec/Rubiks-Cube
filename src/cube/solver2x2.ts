import { applyMove, createSolvedCube, isCubeSolved } from './cubeLogic';
import { BaseMove, CubeState, FaceColor, FaceName, Move, SolveResult } from './types';

const GEN_MOVES: Move[] = ['U', "U'", 'U2', 'R', "R'", 'R2', 'F', "F'", 'F2'];

// 7 moving corners (DBL is fixed reference): [U/D facelet, cw1 facelet, cw2 facelet]
const CORNER_POS: Array<[FaceName, number, FaceName, number, FaceName, number]> = [
  ['U', 3, 'R', 0, 'F', 1], // 0: URF
  ['U', 2, 'F', 0, 'L', 1], // 1: UFL
  ['U', 0, 'L', 0, 'B', 1], // 2: ULB
  ['U', 1, 'B', 0, 'R', 1], // 3: UBR
  ['D', 1, 'F', 3, 'R', 2], // 4: DFR
  ['D', 3, 'R', 3, 'B', 2], // 5: DRB
  ['D', 0, 'L', 3, 'F', 2], // 6: DLF
];

// Generate all 24 whole-cube orientations of a solved 2x2 cube
function generateAllSolved2x2Orientations(): CubeState[] {
  const orientations: CubeState[] = [];
  const seen = new Set<string>();

  const rotX = (s: CubeState): CubeState => {
    // Rotate whole cube around +X by -90 deg (same direction as R): F->U->B->D->F
    // Equivalent to R followed by L'
    return applyMove(applyMove(s, 'R'), "L'");
  };
  const rotY = (s: CubeState): CubeState => {
    // Rotate whole cube around +Y by -90 deg (same direction as U): F->L->B->R->F
    return applyMove(applyMove(s, 'U'), "D'");
  };
  const rotZ = (s: CubeState): CubeState => {
    // Rotate whole cube around +Z by -90 deg (same direction as F): U->R->D->L->U
    return applyMove(applyMove(s, 'F'), "B'");
  };

  let cur = createSolvedCube(2);
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 4; j++) {
      const key = (['U', 'R', 'F', 'D', 'L', 'B'] as FaceName[])
        .map((f) => cur.faces[f].join(''))
        .join('');
      if (!seen.has(key)) {
        seen.add(key);
        orientations.push(cur);
      }
      cur = rotY(cur);
    }
    cur = i % 2 === 0 ? rotX(cur) : rotZ(cur);
  }
  return orientations;
}

const SOLVED_ORIENTATIONS = generateAllSolved2x2Orientations();

function findTargetSolvedOrientation(state: CubeState): CubeState | null {
  const cD = state.faces.D[2];
  const cB = state.faces.B[3];
  const cL = state.faces.L[2];
  for (const ori of SOLVED_ORIENTATIONS) {
    if (ori.faces.D[2] === cD && ori.faces.B[3] === cB && ori.faces.L[2] === cL) {
      return ori;
    }
  }
  return null;
}

// Corner move permutations & orientation deltas on the 7 moving corners for U, R, F
// Perm: newCornerAt[i] = oldCornerAt[perm[i]]
// Ori delta: added mod 3 when moving from old slot to new slot
const BASE_PERM: Record<'U' | 'R' | 'F', number[]> = {
  // U CW: URF<-UBR, UFL<-URF, ULB<-UFL, UBR<-ULB
  U: [3, 0, 1, 2, 4, 5, 6],
  // R CW: URF<-DFR, UBR<-URF, DRB<-UBR, DFR<-DRB
  R: [4, 1, 2, 0, 5, 3, 6],
  // F CW: URF<-UFL, UFL<-DLF, DLF<-DFR, DFR<-URF
  F: [1, 6, 2, 3, 0, 5, 4],
};

const BASE_ORI_DELTA: Record<'U' | 'R' | 'F', number[]> = {
  U: [0, 0, 0, 0, 0, 0, 0],
  // R twists corners in R-layer: +1/+2 alternating around the 4-cycle
  R: [2, 0, 0, 1, 1, 2, 0],
  // F twists corners in F-layer
  F: [1, 2, 0, 0, 2, 0, 1],
};

const FACTORIAL = [1, 1, 2, 6, 24, 120, 720, 5040];

function encodePerm(p: number[]): number {
  let code = 0;
  for (let i = 0; i < 7; i++) {
    let smaller = 0;
    for (let j = i + 1; j < 7; j++) {
      if (p[j] < p[i]) smaller++;
    }
    code += smaller * FACTORIAL[6 - i];
  }
  return code;
}

function decodePerm(code: number): number[] {
  const avail = [0, 1, 2, 3, 4, 5, 6];
  const p = new Array<number>(7);
  let rem = code;
  for (let i = 0; i < 7; i++) {
    const f = FACTORIAL[6 - i];
    const idx = Math.floor(rem / f);
    rem %= f;
    p[i] = avail[idx];
    avail.splice(idx, 1);
  }
  return p;
}

function encodeOri(o: number[]): number {
  let code = 0;
  for (let i = 0; i < 6; i++) {
    code = code * 3 + o[i];
  }
  return code;
}

function decodeOri(code: number): number[] {
  const o = new Array<number>(7);
  let rem = code;
  let sum = 0;
  for (let i = 5; i >= 0; i--) {
    o[i] = rem % 3;
    sum += o[i];
    rem = Math.floor(rem / 3);
  }
  o[6] = (3 - (sum % 3)) % 3;
  return o;
}

// Precomputed move transition tables
let permMoveTable: Int16Array | null = null; // 5040 * 9
let oriMoveTable: Int16Array | null = null; // 729 * 9

function ensureTables(): void {
  if (permMoveTable && oriMoveTable) return;

  permMoveTable = new Int16Array(5040 * 9);
  oriMoveTable = new Int16Array(729 * 9);

  // Build move definitions for all 9 moves (U, U', U2, R, R', R2, F, F', F2)
  const movePerms: number[][] = [];
  const moveOris: number[][] = [];

  for (const base of ['U', 'R', 'F'] as const) {
    const bp = BASE_PERM[base];
    const bo = BASE_ORI_DELTA[base];

    // 1 turn
    const p1 = [...bp];
    const o1 = [...bo];
    // 2 turns
    const p2 = p1.map((v) => p1[v]);
    const o2 = p1.map((v, idx) => (o1[v] + o1[idx]) % 3);
    // 3 turns (prime)
    const p3 = p2.map((v) => p1[v]);
    const o3 = p2.map((v, idx) => (o2[v] + o1[idx]) % 3);

    movePerms.push(p1, p3, p2);
    moveOris.push(o1, o3, o2);
  }

  for (let pCode = 0; pCode < 5040; pCode++) {
    const p = decodePerm(pCode);
    for (let m = 0; m < 9; m++) {
      const mp = movePerms[m];
      const nextP = mp.map((slot) => p[slot]);
      permMoveTable[pCode * 9 + m] = encodePerm(nextP);
    }
  }

  for (let oCode = 0; oCode < 729; oCode++) {
    const o = decodeOri(oCode);
    for (let m = 0; m < 9; m++) {
      const mp = movePerms[m];
      const mo = moveOris[m];
      const nextO = mp.map((slot, idx) => (o[slot] + mo[idx]) % 3);
      oriMoveTable[oCode * 9 + m] = encodeOri(nextO);
    }
  }
}

function encodeCube2x2(state: CubeState, target: CubeState): number {
  const targetCorners: Array<[FaceColor, FaceColor, FaceColor]> = CORNER_POS.map(
    ([f0, i0, f1, i1, f2, i2]) => [target.faces[f0][i0], target.faces[f1][i1], target.faces[f2][i2]]
  );

  const perm = new Array<number>(7);
  const ori = new Array<number>(7);

  for (let slot = 0; slot < 7; slot++) {
    const [f0, i0, f1, i1, f2, i2] = CORNER_POS[slot];
    const c0 = state.faces[f0][i0];
    const c1 = state.faces[f1][i1];
    const c2 = state.faces[f2][i2];

    let matchedId = -1;
    let matchedOri = 0;

    for (let id = 0; id < 7; id++) {
      const [t0, t1, t2] = targetCorners[id];
      if (c0 === t0 && c1 === t1 && c2 === t2) {
        matchedId = id;
        matchedOri = 0;
        break;
      }
      if (c1 === t0 && c2 === t1 && c0 === t2) {
        matchedId = id;
        matchedOri = 1;
        break;
      }
      if (c2 === t0 && c0 === t1 && c1 === t2) {
        matchedId = id;
        matchedOri = 2;
        break;
      }
    }

    if (matchedId === -1) return -1;
    perm[slot] = matchedId;
    ori[slot] = matchedOri;
  }

  return encodePerm(perm) * 729 + encodeOri(ori);
}

const INVERT_MOVE_IDX = [1, 0, 2, 4, 3, 5, 7, 6, 8]; // U<->U', U2<->U2, etc.

export function solve2x2(state: CubeState): SolveResult {
  const t0 = performance.now();

  if (isCubeSolved(state)) {
    return {
      solved: true,
      alreadySolved: true,
      moves: [],
      stages: [],
      solveTimeMs: Math.round((performance.now() - t0) * 10) / 10,
      methodLabel: 'Optimal Bidirectional BFS',
    };
  }

  ensureTables();
  const target = findTargetSolvedOrientation(state);
  if (!target) {
    return {
      solved: false,
      alreadySolved: false,
      moves: [],
      stages: [],
      solveTimeMs: Math.round((performance.now() - t0) * 10) / 10,
      methodLabel: 'Optimal Bidirectional BFS',
    };
  }

  const startCode = encodeCube2x2(state, target);
  if (startCode < 0) {
    return {
      solved: false,
      alreadySolved: false,
      moves: [],
      stages: [],
      solveTimeMs: Math.round((performance.now() - t0) * 10) / 10,
      methodLabel: 'Optimal Bidirectional BFS',
    };
  }

  // Solved state has perm = 0 ([0,1,2,3,4,5,6]) and ori = 0 ([0,0,0,0,0,0])
  const goalCode = 0;
  if (startCode === goalCode) {
    return {
      solved: true,
      alreadySolved: true,
      moves: [],
      stages: [],
      solveTimeMs: Math.round((performance.now() - t0) * 10) / 10,
      methodLabel: 'Optimal Bidirectional BFS',
    };
  }

  const pTable = permMoveTable!;
  const oTable = oriMoveTable!;

  // Bidirectional BFS:
  // Map stores stateCode -> packed parent info: (parentState * 10 + moveIdxUsedFromParent) or -1 for root
  // Wait: stateCode <= 3,674,159, so (parentCode * 16 + moveIdx) <= 58,786,559 (fits cleanly in 32-bit int / JS safe int)
  const fwdParent = new Map<number, number>();
  const bwdParent = new Map<number, number>();

  fwdParent.set(startCode, -1);
  bwdParent.set(goalCode, -1);

  let fwdFrontier: Array<{ code: number; lastFace: number }> = [{ code: startCode, lastFace: -1 }];
  let bwdFrontier: Array<{ code: number; lastFace: number }> = [{ code: goalCode, lastFace: -1 }];

  let meetCode = -1;

  const expand = (
    frontier: Array<{ code: number; lastFace: number }>,
    selfMap: Map<number, number>,
    otherMap: Map<number, number>
  ): Array<{ code: number; lastFace: number }> | null => {
    const nextFrontier: Array<{ code: number; lastFace: number }> = [];
    for (let i = 0; i < frontier.length; i++) {
      const { code, lastFace } = frontier[i];
      const pCode = Math.floor(code / 729);
      const oCode = code % 729;

      for (let m = 0; m < 9; m++) {
        const face = Math.floor(m / 3);
        if (face === lastFace) continue;

        const np = pTable[pCode * 9 + m];
        const no = oTable[oCode * 9 + m];
        const nextCode = np * 729 + no;

        if (!selfMap.has(nextCode)) {
          selfMap.set(nextCode, code * 16 + m);
          if (otherMap.has(nextCode)) {
            meetCode = nextCode;
            return null;
          }
          nextFrontier.push({ code: nextCode, lastFace: face });
        }
      }
    }
    return nextFrontier;
  };

  for (let depth = 0; depth < 12; depth++) {
    if (fwdFrontier.length <= bwdFrontier.length) {
      const res = expand(fwdFrontier, fwdParent, bwdParent);
      if (meetCode !== -1) break;
      fwdFrontier = res!;
    } else {
      const res = expand(bwdFrontier, bwdParent, fwdParent);
      if (meetCode !== -1) break;
      bwdFrontier = res!;
    }
    if (fwdFrontier.length === 0 || bwdFrontier.length === 0) break;
  }

  if (meetCode === -1) {
    return {
      solved: false,
      alreadySolved: false,
      moves: [],
      stages: [],
      solveTimeMs: Math.round((performance.now() - t0) * 10) / 10,
      methodLabel: 'Optimal Bidirectional BFS',
    };
  }

  // Reconstruct path from startCode -> meetCode -> goalCode
  const fwdMoves: Move[] = [];
  let cur = meetCode;
  while (cur !== startCode) {
    const packed = fwdParent.get(cur)!;
    const m = packed & 15;
    const prev = (packed - m) / 16;
    fwdMoves.push(GEN_MOVES[m]);
    cur = prev;
  }
  fwdMoves.reverse();

  const bwdMoves: Move[] = [];
  cur = meetCode;
  while (cur !== goalCode) {
    const packed = bwdParent.get(cur)!;
    const m = packed & 15;
    const prev = (packed - m) / 16;
    bwdMoves.push(GEN_MOVES[INVERT_MOVE_IDX[m]]);
    cur = prev;
  }

  const moves = [...fwdMoves, ...bwdMoves];
  const solveTimeMs = Math.round((performance.now() - t0) * 10) / 10;

  return {
    solved: true,
    alreadySolved: false,
    moves,
    stages: [{ name: 'Optimal Solution', moves }],
    solveTimeMs,
    methodLabel: `Optimal (${moves.length} moves)`,
  };
}
