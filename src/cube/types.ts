export type CubeSize = 2 | 3;

export type FaceName = 'U' | 'R' | 'F' | 'D' | 'L' | 'B';

export type FaceColor = 'W' | 'R' | 'G' | 'Y' | 'O' | 'B';

export type BaseMove = 'U' | 'R' | 'F' | 'D' | 'L' | 'B' | 'M' | 'E' | 'S' | 'X' | 'Y' | 'Z';

export type MoveModifier = '' | "'" | '2';

export type Move = `${BaseMove}${MoveModifier}`;

export type CubeFaces = Record<FaceName, FaceColor[]>;

export interface CubeState {
  size: CubeSize;
  faces: CubeFaces;
}

export interface SolveStage {
  name: string;
  moves: Move[];
}

export interface SolveResult {
  solved: boolean;
  alreadySolved: boolean;
  moves: Move[];
  stages: SolveStage[];
  solveTimeMs: number;
  methodLabel: string;
}

export type CubeFinish = 'gloss' | 'matte' | 'carbon';

export type CameraPreset = 'iso' | 'topFront' | 'backBottom';

export type DockTab = 'controls' | 'solver' | 'studio';
