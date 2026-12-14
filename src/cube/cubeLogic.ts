import { BaseMove, CubeFaces, CubeSize, CubeState, FaceColor, FaceName, Move } from './types';

export const FACE_ORDER: FaceName[] = ['U', 'R', 'F', 'D', 'L', 'B'];

export const SOLVED_FACE_COLOR: Record<FaceName, FaceColor> = {
  U: 'W',
  R: 'R',
  F: 'G',
  D: 'Y',
  L: 'O',
  B: 'B',
};

export const COLOR_HEX: Record<FaceColor, string> = {
  W: '#F4F6FA',
  R: '#DC2626',
  G: '#16A34A',
  Y: '#FACC15',
  O: '#EA580C',
  B: '#2563EB',
};

export const COLOR_LABEL: Record<FaceColor, string> = {
  W: 'White',
  R: 'Red',
  G: 'Green',
  Y: 'Yellow',
  O: 'Orange',
  B: 'Blue',
};

export const OPPOSITE_FACE: Record<BaseMove, BaseMove> = {
  U: 'D',
  D: 'U',
  R: 'L',
  L: 'R',
  F: 'B',
  B: 'F',
  M: 'M',
  E: 'E',
  S: 'S',
  X: 'X',
  Y: 'Y',
  Z: 'Z',
};

export const OPPOSITE_COLOR: Record<FaceColor, FaceColor> = {
  W: 'Y',
  Y: 'W',
  R: 'O',
  O: 'R',
  G: 'B',
  B: 'G',
};

export function createSolvedCube(size: CubeSize): CubeState {
  const len = size * size;
  const faces: CubeFaces = {
    U: Array(len).fill('W'),
    R: Array(len).fill('R'),
    F: Array(len).fill('G'),
    D: Array(len).fill('Y'),
    L: Array(len).fill('O'),
    B: Array(len).fill('B'),
  };
  return { size, faces };
}

export function cloneCubeState(state: CubeState): CubeState {
  return {
    size: state.size,
    faces: {
      U: [...state.faces.U],
      R: [...state.faces.R],
      F: [...state.faces.F],
      D: [...state.faces.D],
      L: [...state.faces.L],
      B: [...state.faces.B],
    },
  };
}

export function isCubeSolved(state: CubeState): boolean {
  for (const face of FACE_ORDER) {
    const arr = state.faces[face];
    const first = arr[0];
    for (let i = 1; i < arr.length; i++) {
      if (arr[i] !== first) return false;
    }
  }
  return true;
}

/**
 * Rotate a single N x N face array 90 degrees clockwise.
 */
function rotateFaceCW(face: FaceColor[], n: number): FaceColor[] {
  const next = new Array<FaceColor>(n * n);
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      next[c * n + (n - 1 - r)] = face[r * n + c];
    }
  }
  return next;
}

/**
 * Applies a single quarter-turn clockwise move (U, R, F, D, L, B, M, E, S) in-place.
 */
function applyQuarterMoveInPlace(state: CubeState, base: BaseMove): void {
  const n = state.size;
  const f = state.faces;
  const idx = (r: number, c: number) => r * n + c;

  if (base === 'U' || base === 'R' || base === 'F' || base === 'D' || base === 'L' || base === 'B') {
    f[base] = rotateFaceCW(f[base], n);
  }

  if (base === 'U') {
    const temp = Array.from({ length: n }, (_, c) => f.F[idx(0, c)]);
    for (let c = 0; c < n; c++) f.F[idx(0, c)] = f.R[idx(0, c)];
    for (let c = 0; c < n; c++) f.R[idx(0, c)] = f.B[idx(0, c)];
    for (let c = 0; c < n; c++) f.B[idx(0, c)] = f.L[idx(0, c)];
    for (let c = 0; c < n; c++) f.L[idx(0, c)] = temp[c];
  } else if (base === 'D') {
    const r = n - 1;
    const temp = Array.from({ length: n }, (_, c) => f.F[idx(r, c)]);
    for (let c = 0; c < n; c++) f.F[idx(r, c)] = f.L[idx(r, c)];
    for (let c = 0; c < n; c++) f.L[idx(r, c)] = f.B[idx(r, c)];
    for (let c = 0; c < n; c++) f.B[idx(r, c)] = f.R[idx(r, c)];
    for (let c = 0; c < n; c++) f.R[idx(r, c)] = temp[c];
  } else if (base === 'R') {
    const colR = n - 1;
    const temp = Array.from({ length: n }, (_, i) => f.U[idx(i, colR)]);
    for (let i = 0; i < n; i++) f.U[idx(i, colR)] = f.F[idx(i, colR)];
    for (let i = 0; i < n; i++) f.F[idx(i, colR)] = f.D[idx(i, colR)];
    for (let i = 0; i < n; i++) f.D[idx(i, colR)] = f.B[idx(n - 1 - i, 0)];
    for (let i = 0; i < n; i++) f.B[idx(n - 1 - i, 0)] = temp[i];
  } else if (base === 'L') {
    const colR = n - 1;
    const temp = Array.from({ length: n }, (_, i) => f.U[idx(i, 0)]);
    for (let i = 0; i < n; i++) f.U[idx(i, 0)] = f.B[idx(n - 1 - i, colR)];
    for (let i = 0; i < n; i++) f.B[idx(n - 1 - i, colR)] = f.D[idx(i, 0)];
    for (let i = 0; i < n; i++) f.D[idx(i, 0)] = f.F[idx(i, 0)];
    for (let i = 0; i < n; i++) f.F[idx(i, 0)] = temp[i];
  } else if (base === 'F') {
    const last = n - 1;
    const temp = Array.from({ length: n }, (_, i) => f.U[idx(last, i)]);
    for (let i = 0; i < n; i++) f.U[idx(last, i)] = f.L[idx(last - i, last)];
    for (let i = 0; i < n; i++) f.L[idx(last - i, last)] = f.D[idx(0, last - i)];
    for (let i = 0; i < n; i++) f.D[idx(0, last - i)] = f.R[idx(i, 0)];
    for (let i = 0; i < n; i++) f.R[idx(i, 0)] = temp[i];
  } else if (base === 'B') {
    const last = n - 1;
    const temp = Array.from({ length: n }, (_, i) => f.U[idx(0, i)]);
    for (let i = 0; i < n; i++) f.U[idx(0, i)] = f.R[idx(i, last)];
    for (let i = 0; i < n; i++) f.R[idx(i, last)] = f.D[idx(last, last - i)];
    for (let i = 0; i < n; i++) f.D[idx(last, last - i)] = f.L[idx(last - i, 0)];
    for (let i = 0; i < n; i++) f.L[idx(last - i, 0)] = temp[i];
  } else if (base === 'M' && n === 3) {
    // M follows L direction: U -> F -> D -> B -> U along middle col c=1
    const temp = Array.from({ length: 3 }, (_, i) => f.U[idx(i, 1)]);
    for (let i = 0; i < 3; i++) f.U[idx(i, 1)] = f.B[idx(2 - i, 1)];
    for (let i = 0; i < 3; i++) f.B[idx(2 - i, 1)] = f.D[idx(i, 1)];
    for (let i = 0; i < 3; i++) f.D[idx(i, 1)] = f.F[idx(i, 1)];
    for (let i = 0; i < 3; i++) f.F[idx(i, 1)] = temp[i];
  } else if (base === 'E' && n === 3) {
    // E follows D direction: F -> R -> B -> L -> F along middle row r=1
    const temp = Array.from({ length: 3 }, (_, c) => f.F[idx(1, c)]);
    for (let c = 0; c < 3; c++) f.F[idx(1, c)] = f.L[idx(1, c)];
    for (let c = 0; c < 3; c++) f.L[idx(1, c)] = f.B[idx(1, c)];
    for (let c = 0; c < 3; c++) f.B[idx(1, c)] = f.R[idx(1, c)];
    for (let c = 0; c < 3; c++) f.R[idx(1, c)] = temp[c];
  } else if (base === 'S' && n === 3) {
    // S follows F direction: U -> R -> D -> L -> U along middle layer
    const temp = Array.from({ length: 3 }, (_, i) => f.U[idx(1, i)]);
    for (let i = 0; i < 3; i++) f.U[idx(1, i)] = f.L[idx(2 - i, 1)];
    for (let i = 0; i < 3; i++) f.L[idx(2 - i, 1)] = f.D[idx(1, 2 - i)];
    for (let i = 0; i < 3; i++) f.D[idx(1, 2 - i)] = f.R[idx(i, 1)];
    for (let i = 0; i < 3; i++) f.R[idx(i, 1)] = temp[i];
  } else if (base === 'X') {
    // Whole-cube rotation around +X by -90 deg (same direction as R)
    applyQuarterMoveInPlace(state, 'R');
    if (n === 3) {
      applyQuarterMoveInPlace(state, 'M');
      applyQuarterMoveInPlace(state, 'M');
      applyQuarterMoveInPlace(state, 'M');
    }
    applyQuarterMoveInPlace(state, 'L');
    applyQuarterMoveInPlace(state, 'L');
    applyQuarterMoveInPlace(state, 'L');
  } else if (base === 'Y') {
    // Whole-cube rotation around +Y by -90 deg (same direction as U)
    applyQuarterMoveInPlace(state, 'U');
    if (n === 3) {
      applyQuarterMoveInPlace(state, 'E');
      applyQuarterMoveInPlace(state, 'E');
      applyQuarterMoveInPlace(state, 'E');
    }
    applyQuarterMoveInPlace(state, 'D');
    applyQuarterMoveInPlace(state, 'D');
    applyQuarterMoveInPlace(state, 'D');
  } else if (base === 'Z') {
    // Whole-cube rotation around +Z by -90 deg (same direction as F)
    applyQuarterMoveInPlace(state, 'F');
    if (n === 3) {
      applyQuarterMoveInPlace(state, 'S');
    }
    applyQuarterMoveInPlace(state, 'B');
    applyQuarterMoveInPlace(state, 'B');
    applyQuarterMoveInPlace(state, 'B');
  }
}

export function parseMove(move: Move): { base: BaseMove; turns: 1 | 2 | 3 } {
  const base = move[0] as BaseMove;
  const mod = move.slice(1);
  const turns = mod === '2' ? 2 : mod === "'" ? 3 : 1;
  return { base, turns };
}

export function invertMove(move: Move): Move {
  const base = move[0] as BaseMove;
  const mod = move.slice(1);
  if (mod === '2') return `${base}2` as Move;
  if (mod === "'") return base as Move;
  return `${base}'` as Move;
}

export function applyMove(state: CubeState, move: Move): CubeState {
  const next = cloneCubeState(state);
  const { base, turns } = parseMove(move);
  for (let i = 0; i < turns; i++) {
    applyQuarterMoveInPlace(next, base);
  }
  return next;
}

export function applyMoves(state: CubeState, moves: Move[]): CubeState {
  let curr = cloneCubeState(state);
  for (const m of moves) {
    const { base, turns } = parseMove(m);
    for (let i = 0; i < turns; i++) {
      applyQuarterMoveInPlace(curr, base);
    }
  }
  return curr;
}

/**
 * Simplifies a sequence of moves by combining adjacent moves on the same face
 * and commuting opposite faces (e.g. U D U' -> D).
 */
export function simplifyMoves(moves: Move[]): Move[] {
  const result: { base: BaseMove; turns: number }[] = [];

  for (const m of moves) {
    const { base, turns } = parseMove(m);
    let inserted = false;

    // Look back past commuting opposite-face moves to merge if possible
    if (result.length > 0) {
      const last = result[result.length - 1];
      if (last.base === base) {
        const combined = (last.turns + turns) % 4;
        if (combined === 0) {
          result.pop();
        } else {
          last.turns = combined;
        }
        inserted = true;
      } else if (
        result.length >= 2 &&
        ['U', 'D', 'R', 'L', 'F', 'B'].includes(last.base) &&
        OPPOSITE_FACE[last.base] === base &&
        result[result.length - 2].base === base
      ) {
        const prev = result[result.length - 2];
        const combined = (prev.turns + turns) % 4;
        if (combined === 0) {
          result.splice(result.length - 2, 1);
        } else {
          prev.turns = combined;
        }
        inserted = true;
      }
    }

    if (!inserted) {
      result.push({ base, turns });
    }
  }

  return result.map(({ base, turns }) => {
    if (turns === 1) return base as Move;
    if (turns === 2) return `${base}2` as Move;
    return `${base}'` as Move;
  });
}

export function generateScramble(size: CubeSize): Move[] {
  const length = size === 2 ? 11 : 20;
  const bases: BaseMove[] = size === 2 ? ['U', 'R', 'F'] : ['U', 'D', 'R', 'L', 'F', 'B'];
  const mods: Array<'' | "'" | '2'> = ['', "'", '2'];
  const scramble: Move[] = [];

  let prevBase: BaseMove | null = null;
  let prevPrevBase: BaseMove | null = null;

  for (let i = 0; i < length; i++) {
    const candidates = bases.filter((b) => {
      if (b === prevBase) return false;
      if (prevBase && prevPrevBase === b && OPPOSITE_FACE[prevBase] === b) return false;
      return true;
    });
    const base = candidates[Math.floor(Math.random() * candidates.length)];
    const mod = mods[Math.floor(Math.random() * mods.length)];
    scramble.push(`${base}${mod}` as Move);
    prevPrevBase = prevBase;
    prevBase = base;
  }

  return scramble;
}
