import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { COLOR_HEX, parseMove } from '../cube/cubeLogic';
import { BaseMove, CameraPreset, CubeFinish, CubeSize, FaceColor, Move } from '../cube/types';

// Reusable module-scope math helpers (zero GC in render loop)
const _vec2A = new THREE.Vector2();
const _vec2B = new THREE.Vector2();
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3C = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _axisX = new THREE.Vector3(1, 0, 0);
const _axisY = new THREE.Vector3(0, 1, 0);
const _axisZ = new THREE.Vector3(0, 0, 1);
const _offset = new THREE.Vector3();
const _spherical = new THREE.Spherical();
const _worldUp = new THREE.Vector3(0, 1, 0);

interface CubieEntry {
  group: THREE.Group;
  gridPos: THREE.Vector3; // snapped integer (3x3) or half-integer (2x2)
  stickers: THREE.Mesh[];
}

interface QueuedTurn {
  move: Move;
  durationMs: number;
  silent?: boolean;
  onComplete?: () => void;
}

interface ActiveTurn {
  axis: 'x' | 'y' | 'z';
  layerCoord: number;
  targetAngle: number;
  elapsed: number;
  duration: number;
  pivot: THREE.Group;
  cubies: CubieEntry[];
  onComplete?: () => void;
}

export interface SceneCallbacks {
  onUserMove: (move: Move) => void;
  onTurnSound?: () => void;
  onWebGLUnavailable?: () => void;
}

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createCarbonTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#151820';
  ctx.fillRect(0, 0, 128, 128);

  for (let y = 0; y < 128; y += 8) {
    for (let x = 0; x < 128; x += 8) {
      const parity = ((x + y) / 8) % 2 === 0;
      ctx.fillStyle = parity ? '#1d212b' : '#101319';
      ctx.fillRect(x, y, 7, 7);
      ctx.fillStyle = 'rgba(255,255,255,0.035)';
      ctx.fillRect(x + 1, y + 1, 5, 2);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createPedestalTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(256, 256, 20, 256, 256, 256);
  grad.addColorStop(0, '#232834');
  grad.addColorStop(0.65, '#191d26');
  grad.addColorStop(1, '#14171f');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Precision concentric rings
  ctx.strokeStyle = 'rgba(255,255,255,0.045)';
  ctx.lineWidth = 1.5;
  [120, 185, 235].forEach((r) => {
    ctx.beginPath();
    ctx.arc(256, 256, r, 0, Math.PI * 2);
    ctx.stroke();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 124);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.28)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStickerGeometry(size: number): THREE.ExtrudeGeometry {
  const half = size * 0.5;
  const r = size * 0.14;
  const shape = new THREE.Shape();
  shape.moveTo(-half + r, -half);
  shape.lineTo(half - r, -half);
  shape.quadraticCurveTo(half, -half, half, -half + r);
  shape.lineTo(half, half - r);
  shape.quadraticCurveTo(half, half, half - r, half);
  shape.lineTo(-half + r, half);
  shape.quadraticCurveTo(-half, half, -half, half - r);
  shape.lineTo(-half, -half + r);
  shape.quadraticCurveTo(-half, -half, -half + r, -half);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 2,
    curveSegments: 6,
  });
  geo.center();
  return geo;
}

const CAMERA_PRESETS: Record<CameraPreset, THREE.Vector3> = {
  iso: new THREE.Vector3(4.3, 3.3, 4.7),
  topFront: new THREE.Vector3(2.4, 4.8, 4.4),
  backBottom: new THREE.Vector3(-4.4, -2.5, -4.5),
};

// Default camera elevation angle (from +Y) so pedestal remains steady below cube at all freelook angles
const BASE_PEDESTAL_PHI = Math.acos(3.65 / Math.hypot(4.3, 3.65, 4.7));

export class CubeSceneManager {
  private container: HTMLElement;
  private callbacks: SceneCallbacks;
  private isSoftwareGl: boolean;

  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private renderer!: THREE.WebGLRenderer;
  private clock = new THREE.Clock();

  private cubeRoot = new THREE.Group();
  private coreGroup = new THREE.Group();
  private pedestalGroup = new THREE.Group();
  private cubies: CubieEntry[] = [];
  private stickerMeshes: THREE.Mesh[] = [];
  private size: CubeSize = 3;
  private finish: CubeFinish = 'gloss';

  // Shared disposable assets
  private bodyGeometry!: RoundedBoxGeometry;
  private stickerGeometry!: THREE.ExtrudeGeometry;
  private bodyMaterial!: THREE.MeshStandardMaterial;
  private carbonTexture!: THREE.CanvasTexture;
  private stickerMaterials = new Map<FaceColor, THREE.MeshPhysicalMaterial>();
  private disposableTextures: THREE.Texture[] = [];
  private disposableGeometries: THREE.BufferGeometry[] = [];
  private disposableMaterials: THREE.Material[] = [];

  // Render on demand & pacing
  private frameId = 0;
  private renderBusy = false;
  private renderDirty = false;
  private disposed = false;

  // Turn animation queue
  private turnQueue: QueuedTurn[] = [];
  private activeTurn: ActiveTurn | null = null;

  // Camera transition & WASD freelook orbit
  private cameraTarget = new THREE.Vector3(0, -0.35, 0);
  private cameraTargetPos: THREE.Vector3 | null = null;
  private pressedKeys = new Set<string>();
  private wasdVelTheta = 0;
  private wasdVelPhi = 0;
  private targetDistance = 7.15;

  // Direct 3D slice dragging
  private raycaster = new THREE.Raycaster();
  private dragState: {
    active: boolean;
    consumed: boolean;
    startX: number;
    startY: number;
    cubie: CubieEntry;
    worldNormal: THREE.Vector3;
  } | null = null;

  private resizeObserver: ResizeObserver | null = null;

  constructor(container: HTMLElement, callbacks: SceneCallbacks, initialSize: CubeSize, initialFinish: CubeFinish) {
    this.container = container;
    this.callbacks = callbacks;
    this.size = initialSize;
    this.finish = initialFinish;
    this.isSoftwareGl = detectSoftwareGl();

    this.initScene();
    this.buildSharedAssets();
    this.buildCube(this.size);
    this.bindEvents();
    this.requestRender();
  }

  private initScene(): void {
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#13161d');
    this.scene.fog = new THREE.FogExp2('#13161d', 0.032);

    this.camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    this.camera.position.copy(CAMERA_PRESETS.iso);

    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      this.callbacks.onWebGLUnavailable?.();
      return;
    }

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.touchAction = 'none';
    this.container.appendChild(canvas);

    // Studio IBL environment
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = envRT.texture;
    roomEnv.dispose();
    pmrem.dispose();

    // Initial camera framing (offset target slightly downward so cube sits above bottom dock)
    this.camera.lookAt(this.cameraTarget);
    this.targetDistance = this.camera.position.distanceTo(this.cameraTarget);

    // 3-Point Studio Lighting
    const hemi = new THREE.HemisphereLight(0xcde0ff, 0x161b26, 0.78);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4e6, 2.15);
    keyLight.position.set(5.5, 9.5, 6.5);
    keyLight.castShadow = !this.isSoftwareGl;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 24;
    const d = 4.2;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x9bc4ff, 0.9);
    rimLight.position.set(-6.5, 4.5, -6.5);
    this.scene.add(rimLight);

    // Studio Ground Pedestal & Contact Shadow
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const pedTex = createPedestalTexture(maxAniso);
    const shadowTex = createContactShadowTexture();
    this.disposableTextures.push(pedTex, shadowTex);

    this.pedestalGroup.position.copy(this.cameraTarget);
    this.pedestalGroup.rotation.order = 'YXZ';
    this.scene.add(this.pedestalGroup);

    const pedGeo = new THREE.CylinderGeometry(2.85, 3.05, 0.14, 64);
    const pedMat = new THREE.MeshStandardMaterial({
      map: pedTex,
      roughness: 0.72,
      metalness: 0.18,
      emissive: new THREE.Color('#141822'),
      emissiveIntensity: 0.42,
    });
    const pedMesh = new THREE.Mesh(pedGeo, pedMat);
    pedMesh.position.set(0, -1.73, 0);
    this.pedestalGroup.add(pedMesh);

    const rimRingGeo = new THREE.RingGeometry(2.81, 2.85, 64);
    rimRingGeo.rotateX(-Math.PI / 2);
    const rimRingMat = new THREE.MeshStandardMaterial({
      color: '#323a4b',
      roughness: 0.35,
      metalness: 0.7,
      emissive: new THREE.Color('#1c222e'),
      emissiveIntensity: 0.35,
    });
    const rimRing = new THREE.Mesh(rimRingGeo, rimRingMat);
    rimRing.position.set(0, -1.658, 0);
    this.pedestalGroup.add(rimRing);

    const contactGeo = new THREE.PlaneGeometry(4.2, 4.2);
    contactGeo.rotateX(-Math.PI / 2);
    const contactMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    const contactPlane = new THREE.Mesh(contactGeo, contactMat);
    contactPlane.position.set(0, -1.65, 0);
    this.pedestalGroup.add(contactPlane);

    this.updatePedestalToCamera();

    this.disposableGeometries.push(pedGeo, rimRingGeo, contactGeo);
    this.disposableMaterials.push(pedMat, rimRingMat, contactMat);

    this.cubeRoot.position.set(0, 0.1, 0);
    this.scene.add(this.cubeRoot);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private buildSharedAssets(): void {
    const maxAniso = this.renderer ? this.renderer.capabilities.getMaxAnisotropy() : 1;
    this.carbonTexture = createCarbonTexture(maxAniso);
    this.disposableTextures.push(this.carbonTexture);

    this.bodyGeometry = new RoundedBoxGeometry(0.955, 0.955, 0.955, 4, 0.085);
    this.stickerGeometry = createStickerGeometry(0.76);
    this.disposableGeometries.push(this.bodyGeometry, this.stickerGeometry);

    this.bodyMaterial = new THREE.MeshStandardMaterial({
      color: '#171a21',
      roughness: 0.42,
      metalness: 0.08,
    });
    this.disposableMaterials.push(this.bodyMaterial);

    const colors: FaceColor[] = ['W', 'R', 'G', 'Y', 'O', 'B'];
    for (const c of colors) {
      const mat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(COLOR_HEX[c]),
        roughness: 0.15,
        metalness: 0.02,
        clearcoat: 0.88,
        clearcoatRoughness: 0.1,
      });
      this.stickerMaterials.set(c, mat);
      this.disposableMaterials.push(mat);
    }

    this.applyFinishMaterials(this.finish);
  }

  private applyFinishMaterials(finish: CubeFinish): void {
    this.finish = finish;
    if (!this.bodyMaterial) return;

    if (finish === 'gloss') {
      this.bodyMaterial.map = null;
      this.bodyMaterial.color.set('#161920');
      this.bodyMaterial.roughness = 0.4;
      this.bodyMaterial.metalness = 0.08;
      this.bodyMaterial.needsUpdate = true;

      this.stickerMaterials.forEach((mat) => {
        mat.roughness = 0.14;
        mat.metalness = 0.02;
        mat.clearcoat = 0.9;
        mat.clearcoatRoughness = 0.08;
        mat.needsUpdate = true;
      });
    } else if (finish === 'matte') {
      this.bodyMaterial.map = null;
      this.bodyMaterial.color.set('#1d222b');
      this.bodyMaterial.roughness = 0.68;
      this.bodyMaterial.metalness = 0.04;
      this.bodyMaterial.needsUpdate = true;

      this.stickerMaterials.forEach((mat) => {
        mat.roughness = 0.52;
        mat.metalness = 0.02;
        mat.clearcoat = 0.12;
        mat.clearcoatRoughness = 0.45;
        mat.needsUpdate = true;
      });
    } else {
      // carbon
      this.bodyMaterial.map = this.carbonTexture;
      this.bodyMaterial.color.set('#ffffff');
      this.bodyMaterial.roughness = 0.34;
      this.bodyMaterial.metalness = 0.25;
      this.bodyMaterial.needsUpdate = true;

      this.stickerMaterials.forEach((mat) => {
        mat.roughness = 0.22;
        mat.metalness = 0.06;
        mat.clearcoat = 0.55;
        mat.clearcoatRoughness = 0.18;
        mat.needsUpdate = true;
      });
    }
  }

  public setFinish(finish: CubeFinish): void {
    this.applyFinishMaterials(finish);
    this.requestRender();
  }

  public setCameraPreset(preset: CameraPreset): void {
    this.cameraTargetPos = CAMERA_PRESETS[preset].clone();
    this.targetDistance = this.cameraTargetPos.distanceTo(this.cameraTarget);
    this.requestRender();
  }

  private updatePedestalToCamera(): void {
    _offset.copy(this.camera.position).sub(this.cameraTarget);
    _spherical.setFromVector3(_offset);
    this.pedestalGroup.rotation.y = _spherical.theta;
    this.pedestalGroup.rotation.x = _spherical.phi - BASE_PEDESTAL_PHI;
  }

  private buildInternalCore(size: CubeSize): void {
    while (this.coreGroup.children.length > 0) {
      const child = this.coreGroup.children[0];
      this.coreGroup.remove(child);
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
        else child.material.dispose();
      }
    }

    const metalMat = new THREE.MeshStandardMaterial({
      color: '#64748b',
      roughness: 0.28,
      metalness: 0.85,
    });
    const coreMat = new THREE.MeshStandardMaterial({
      color: '#1e2430',
      roughness: 0.45,
      metalness: 0.4,
    });

    const coreSphere = new THREE.Mesh(new THREE.SphereGeometry(size === 2 ? 0.42 : 0.52, 24, 24), coreMat);
    this.coreGroup.add(coreSphere);

    const span = size === 2 ? 1.3 : 2.15;
    const rodGeo = new THREE.CylinderGeometry(0.09, 0.09, span, 16);

    const rodY = new THREE.Mesh(rodGeo, metalMat);
    const rodX = new THREE.Mesh(rodGeo.clone(), metalMat);
    rodX.rotation.z = Math.PI / 2;
    const rodZ = new THREE.Mesh(rodGeo.clone(), metalMat);
    rodZ.rotation.x = Math.PI / 2;
    this.coreGroup.add(rodY, rodX, rodZ);

    const capOffset = span * 0.5;
    const capGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.07, 20);
    const dirs: Array<[number, number, number, number, number, number]> = [
      [0, capOffset, 0, 0, 0, 0],
      [0, -capOffset, 0, Math.PI, 0, 0],
      [capOffset, 0, 0, 0, 0, -Math.PI / 2],
      [-capOffset, 0, 0, 0, 0, Math.PI / 2],
      [0, 0, capOffset, Math.PI / 2, 0, 0],
      [0, 0, -capOffset, -Math.PI / 2, 0, 0],
    ];
    for (const [x, y, z, rx, ry, rz] of dirs) {
      const cap = new THREE.Mesh(capGeo.clone(), metalMat);
      cap.position.set(x, y, z);
      cap.rotation.set(rx, ry, rz);
      this.coreGroup.add(cap);
    }

    this.cubeRoot.add(this.coreGroup);
  }

  public buildCube(size: CubeSize): void {
    this.size = size;
    this.turnQueue = [];
    this.activeTurn = null;

    // Clear existing cubies
    for (const c of this.cubies) {
      this.cubeRoot.remove(c.group);
    }
    this.cubies = [];
    this.stickerMeshes = [];

    this.buildInternalCore(size);

    const coords = size === 2 ? [-0.5, 0.5] : [-1, 0, 1];
    const maxCoord = size === 2 ? 0.5 : 1;
    const scale = size === 2 ? 1.18 : 0.92;
    this.cubeRoot.scale.setScalar(scale);

    const stickerOffset = 0.478;

    for (const x of coords) {
      for (const y of coords) {
        for (const z of coords) {
          if (size === 3 && x === 0 && y === 0 && z === 0) continue;

          const group = new THREE.Group();
          group.position.set(x, y, z);

          const body = new THREE.Mesh(this.bodyGeometry, this.bodyMaterial);
          body.castShadow = true;
          body.receiveShadow = true;
          group.add(body);

          const stickers: THREE.Mesh[] = [];
          const entry: CubieEntry = {
            group,
            gridPos: new THREE.Vector3(x, y, z),
            stickers,
          };
          body.userData.cubieEntry = entry;

          const addSticker = (
            color: FaceColor,
            pos: [number, number, number],
            rot: [number, number, number]
          ) => {
            const mat = this.stickerMaterials.get(color)!;
            const sticker = new THREE.Mesh(this.stickerGeometry, mat);
            sticker.position.set(pos[0], pos[1], pos[2]);
            sticker.rotation.set(rot[0], rot[1], rot[2]);
            sticker.castShadow = true;
            sticker.receiveShadow = true;
            sticker.userData.cubieEntry = entry;
            group.add(sticker);
            stickers.push(sticker);
            this.stickerMeshes.push(sticker);
          };

          if (Math.abs(y - maxCoord) < 0.01) {
            addSticker('W', [0, stickerOffset, 0], [-Math.PI / 2, 0, 0]);
          }
          if (Math.abs(y + maxCoord) < 0.01) {
            addSticker('Y', [0, -stickerOffset, 0], [Math.PI / 2, 0, 0]);
          }
          if (Math.abs(x - maxCoord) < 0.01) {
            addSticker('R', [stickerOffset, 0, 0], [0, Math.PI / 2, 0]);
          }
          if (Math.abs(x + maxCoord) < 0.01) {
            addSticker('O', [-stickerOffset, 0, 0], [0, -Math.PI / 2, 0]);
          }
          if (Math.abs(z - maxCoord) < 0.01) {
            addSticker('G', [0, 0, stickerOffset], [0, 0, 0]);
          }
          if (Math.abs(z + maxCoord) < 0.01) {
            addSticker('B', [0, 0, -stickerOffset], [0, Math.PI, 0]);
          }

          this.cubeRoot.add(group);
          this.cubies.push(entry);
        }
      }
    }

    this.requestRender();
  }

  public resetSolved(size?: CubeSize): void {
    this.buildCube(size ?? this.size);
  }

  public enqueueMove(move: Move, durationMs = 210, silent = false, onComplete?: () => void): void {
    this.turnQueue.push({ move, durationMs, silent, onComplete });
    this.startNextTurnIfIdle();
    this.requestRender();
  }

  public enqueueMoves(moves: Move[], durationMs = 170, onAllComplete?: () => void): void {
    if (moves.length === 0) {
      onAllComplete?.();
      return;
    }
    moves.forEach((m, idx) => {
      this.turnQueue.push({
        move: m,
        durationMs,
        onComplete: idx === moves.length - 1 ? onAllComplete : undefined,
      });
    });
    this.startNextTurnIfIdle();
    this.requestRender();
  }

  public applyInstantMoves(moves: Move[]): void {
    // Finish any active turn first
    if (this.activeTurn) {
      this.finalizeActiveTurn();
    }
    while (this.turnQueue.length > 0) {
      const q = this.turnQueue.shift()!;
      this.executeTurnInstant(q.move);
      q.onComplete?.();
    }
    for (const m of moves) {
      this.executeTurnInstant(m);
    }
    this.requestRender();
  }

  public clearQueue(): void {
    this.turnQueue = [];
  }

  public isAnimating(): boolean {
    return this.activeTurn !== null || this.turnQueue.length > 0;
  }

  private getTurnParams(move: Move): {
    axis: 'x' | 'y' | 'z';
    layerCoord: number;
    targetAngle: number;
    wholeCube: boolean;
  } {
    const { base, turns } = parseMove(move);
    const outer = this.size === 2 ? 0.5 : 1;

    let axis: 'x' | 'y' | 'z' = 'y';
    let layerCoord = outer;
    let cwAngle = -Math.PI / 2;
    let wholeCube = false;

    switch (base as BaseMove) {
      case 'U':
        axis = 'y';
        layerCoord = outer;
        cwAngle = -Math.PI / 2;
        break;
      case 'D':
        axis = 'y';
        layerCoord = -outer;
        cwAngle = Math.PI / 2;
        break;
      case 'E':
        axis = 'y';
        layerCoord = 0;
        cwAngle = Math.PI / 2;
        break;
      case 'R':
        axis = 'x';
        layerCoord = outer;
        cwAngle = -Math.PI / 2;
        break;
      case 'L':
        axis = 'x';
        layerCoord = -outer;
        cwAngle = Math.PI / 2;
        break;
      case 'M':
        axis = 'x';
        layerCoord = 0;
        cwAngle = Math.PI / 2;
        break;
      case 'F':
        axis = 'z';
        layerCoord = outer;
        cwAngle = -Math.PI / 2;
        break;
      case 'B':
        axis = 'z';
        layerCoord = -outer;
        cwAngle = Math.PI / 2;
        break;
      case 'S':
        axis = 'z';
        layerCoord = 0;
        cwAngle = -Math.PI / 2;
        break;
      case 'X':
        axis = 'x';
        cwAngle = -Math.PI / 2;
        wholeCube = true;
        break;
      case 'Y':
        axis = 'y';
        cwAngle = -Math.PI / 2;
        wholeCube = true;
        break;
      case 'Z':
        axis = 'z';
        cwAngle = -Math.PI / 2;
        wholeCube = true;
        break;
    }

    const targetAngle = turns === 1 ? cwAngle : turns === 2 ? cwAngle * 2 : -cwAngle;
    return { axis, layerCoord, targetAngle, wholeCube };
  }

  private executeTurnInstant(move: Move): void {
    const { axis, layerCoord, targetAngle, wholeCube } = this.getTurnParams(move);
    const axisVec = axis === 'x' ? _axisX : axis === 'y' ? _axisY : _axisZ;
    _quat.setFromAxisAngle(axisVec, targetAngle);

    for (const c of this.cubies) {
      if (wholeCube || Math.abs(c.gridPos[axis] - layerCoord) < 0.1) {
        c.group.position.applyQuaternion(_quat);
        c.group.quaternion.premultiply(_quat);
        this.snapCubieTransform(c);
      }
    }
  }

  private snapCubieTransform(c: CubieEntry): void {
    if (this.size === 2) {
      c.group.position.set(
        Math.round(c.group.position.x * 2) / 2,
        Math.round(c.group.position.y * 2) / 2,
        Math.round(c.group.position.z * 2) / 2
      );
    } else {
      c.group.position.set(
        Math.round(c.group.position.x),
        Math.round(c.group.position.y),
        Math.round(c.group.position.z)
      );
    }
    c.gridPos.copy(c.group.position);

    // Snap rotation matrix elements to {-1, 0, 1} to prevent floating-point drift
    _mat4.makeRotationFromQuaternion(c.group.quaternion);
    const e = _mat4.elements;
    for (let i = 0; i < 16; i++) {
      if (i % 4 !== 3 && i < 12) {
        e[i] = Math.round(e[i]);
      }
    }
    c.group.quaternion.setFromRotationMatrix(_mat4).normalize();
  }

  private startNextTurnIfIdle(): void {
    if (this.activeTurn || this.turnQueue.length === 0) return;

    const next = this.turnQueue.shift()!;
    const { axis, layerCoord, targetAngle, wholeCube } = this.getTurnParams(next.move);

    const sliceCubies = wholeCube
      ? [...this.cubies]
      : this.cubies.filter((c) => Math.abs(c.gridPos[axis] - layerCoord) < 0.1);
    const pivot = new THREE.Group();
    this.cubeRoot.add(pivot);
    for (const c of sliceCubies) {
      pivot.attach(c.group);
    }

    if (!next.silent) {
      this.callbacks.onTurnSound?.();
    }

    this.activeTurn = {
      axis,
      layerCoord,
      targetAngle,
      elapsed: 0,
      duration: Math.max(next.durationMs, 40) / 1000,
      pivot,
      cubies: sliceCubies,
      onComplete: next.onComplete,
    };
  }

  private finalizeActiveTurn(): void {
    const turn = this.activeTurn;
    if (!turn) return;

    turn.pivot.rotation[turn.axis] = turn.targetAngle;
    turn.pivot.updateMatrixWorld(true);

    for (const c of turn.cubies) {
      this.cubeRoot.attach(c.group);
      this.snapCubieTransform(c);
    }
    this.cubeRoot.remove(turn.pivot);
    this.activeTurn = null;
    turn.onComplete?.();
    this.startNextTurnIfIdle();
  }

  private bindEvents(): void {
    const canvas = this.renderer?.domElement;
    if (!canvas) return;

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 || this.isAnimating()) return;

      const rect = canvas.getBoundingClientRect();
      _vec2A.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _vec2A.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      this.raycaster.setFromCamera(_vec2A, this.camera);
      const hits = this.raycaster.intersectObjects(this.stickerMeshes, false);

      if (hits.length > 0) {
        const hit = hits[0];
        const cubie = hit.object.userData.cubieEntry as CubieEntry | undefined;
        if (cubie && hit.face) {
          // Compute hit face normal in world space and snap to cardinal axis
          _vec3A.copy(hit.face.normal).transformDirection(hit.object.matrixWorld);
          const ax = Math.abs(_vec3A.x);
          const ay = Math.abs(_vec3A.y);
          const az = Math.abs(_vec3A.z);
          const worldNormal = new THREE.Vector3();
          if (ax >= ay && ax >= az) worldNormal.set(Math.sign(_vec3A.x), 0, 0);
          else if (ay >= ax && ay >= az) worldNormal.set(0, Math.sign(_vec3A.y), 0);
          else worldNormal.set(0, 0, Math.sign(_vec3A.z));

          this.dragState = {
            active: true,
            consumed: false,
            startX: e.clientX,
            startY: e.clientY,
            cubie,
            worldNormal,
          };
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!this.dragState || !this.dragState.active || this.dragState.consumed) return;

      const dx = e.clientX - this.dragState.startX;
      const dy = e.clientY - this.dragState.startY;
      if (Math.hypot(dx, dy) < 14) return;

      this.dragState.consumed = true;
      const move = this.resolveDragMove(
        this.dragState.cubie,
        this.dragState.worldNormal,
        dx,
        dy
      );

      this.dragState = null;

      if (move) {
        this.callbacks.onUserMove(move);
      }
    };

    const onPointerUp = () => {
      if (this.dragState) {
        this.dragState = null;
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      this.cameraTargetPos = null;
      this.targetDistance = THREE.MathUtils.clamp(
        this.targetDistance + e.deltaY * 0.0045,
        4.2,
        12
      );
      this.requestRender();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === 'KeyW' || e.code === 'KeyA' || e.code === 'KeyS' || e.code === 'KeyD') {
        if (!this.pressedKeys.has(e.code)) {
          this.pressedKeys.add(e.code);
          this.cameraTargetPos = null;
          this.requestRender();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (this.pressedKeys.has(e.code)) {
        this.pressedKeys.delete(e.code);
        this.requestRender();
      }
    };

    const onWindowBlur = () => {
      this.pressedKeys.clear();
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);

    canvas.addEventListener('webglcontextlost', (ev) => {
      ev.preventDefault();
      cancelAnimationFrame(this.frameId);
      clearTimeout(this.frameId);
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.requestRender();
    });

    this.resizeObserver = new ResizeObserver(() => {
      if (this.disposed || !this.renderer) return;
      const w = Math.max(this.container.clientWidth, 1);
      const h = Math.max(this.container.clientHeight, 1);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.requestRender();
    });
    this.resizeObserver.observe(this.container);

    // Store cleanup on instance
    this.cleanupListeners = () => {
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('wheel', onWheel);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
    };
  }

  private cleanupListeners: () => void = () => {};

  private resolveDragMove(
    cubie: CubieEntry,
    worldNormal: THREE.Vector3,
    dx: number,
    dy: number
  ): Move | null {
    // Find the 2 cardinal tangent axes perpendicular to worldNormal
    const candidates: THREE.Vector3[] = [];
    if (Math.abs(worldNormal.x) < 0.5) candidates.push(new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0));
    if (Math.abs(worldNormal.y) < 0.5) candidates.push(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, -1, 0));
    if (Math.abs(worldNormal.z) < 0.5) candidates.push(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1));

    const rect = this.renderer.domElement.getBoundingClientRect();
    // Origin in screen pixels
    cubie.group.getWorldPosition(_vec3A);
    _vec3B.copy(_vec3A).project(this.camera);
    const originX = ((_vec3B.x + 1) / 2) * rect.width;
    const originY = ((-_vec3B.y + 1) / 2) * rect.height;

    _vec2A.set(dx, dy).normalize();

    let bestTangent: THREE.Vector3 | null = null;
    let bestDot = -Infinity;

    for (const cand of candidates) {
      _vec3C.copy(_vec3A).add(cand);
      _vec3C.project(this.camera);
      const px = ((_vec3C.x + 1) / 2) * rect.width;
      const py = ((-_vec3C.y + 1) / 2) * rect.height;
      _vec2B.set(px - originX, py - originY);
      if (_vec2B.lengthSq() < 1e-5) continue;
      _vec2B.normalize();
      const dot = _vec2A.dot(_vec2B);
      if (dot > bestDot) {
        bestDot = dot;
        bestTangent = cand;
      }
    }

    if (!bestTangent) return null;

    // Right-hand rotation axis = worldNormal x bestTangent
    const rotAxis = new THREE.Vector3().crossVectors(worldNormal, bestTangent);
    let axis: 'x' | 'y' | 'z' = 'y';
    let angleSign = 1;
    if (Math.abs(rotAxis.x) > 0.5) {
      axis = 'x';
      angleSign = Math.sign(rotAxis.x);
    } else if (Math.abs(rotAxis.y) > 0.5) {
      axis = 'y';
      angleSign = Math.sign(rotAxis.y);
    } else {
      axis = 'z';
      angleSign = Math.sign(rotAxis.z);
    }

    const coord = cubie.gridPos[axis];

    if (axis === 'y') {
      if (coord > 0.25) return (angleSign < 0 ? 'U' : "U'") as Move;
      if (coord < -0.25) return (angleSign > 0 ? 'D' : "D'") as Move;
      return (angleSign > 0 ? 'E' : "E'") as Move;
    }
    if (axis === 'x') {
      if (coord > 0.25) return (angleSign < 0 ? 'R' : "R'") as Move;
      if (coord < -0.25) return (angleSign > 0 ? 'L' : "L'") as Move;
      return (angleSign > 0 ? 'M' : "M'") as Move;
    }
    if (coord > 0.25) return (angleSign < 0 ? 'F' : "F'") as Move;
    if (coord < -0.25) return (angleSign > 0 ? 'B' : "B'") as Move;
    return (angleSign < 0 ? 'S' : "S'") as Move;
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  public requestRender(): void {
    if (this.disposed || !this.renderer) return;
    if (this.renderBusy) {
      this.renderDirty = true;
      return;
    }
    this.renderBusy = true;

    this.frameId = requestAnimationFrame(() => {
      if (this.disposed) return;
      this.renderDirty = false;
      const dt = Math.min(this.clock.getDelta(), 0.05);

      let keepAnimating = false;

      // Advance active slice turn
      if (this.activeTurn) {
        this.activeTurn.elapsed += dt;
        const t = Math.min(this.activeTurn.elapsed / this.activeTurn.duration, 1);
        // Smooth cubic ease-out
        const eased = 1 - Math.pow(1 - t, 3);
        this.activeTurn.pivot.rotation[this.activeTurn.axis] = this.activeTurn.targetAngle * eased;
        if (t >= 1) {
          this.finalizeActiveTurn();
        }
        if (this.activeTurn || this.turnQueue.length > 0) {
          keepAnimating = true;
        }
      }

      // Smooth damped camera preset transition
      if (this.cameraTargetPos) {
        const lambda = 7.5;
        this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.cameraTargetPos.x, lambda, dt);
        this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.cameraTargetPos.y, lambda, dt);
        this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.cameraTargetPos.z, lambda, dt);
        this.camera.up.lerp(_worldUp, 1 - Math.exp(-lambda * dt)).normalize();
        this.camera.lookAt(this.cameraTarget);
        if (
          this.camera.position.distanceToSquared(this.cameraTargetPos) < 0.0005 &&
          this.camera.up.distanceToSquared(_worldUp) < 0.0005
        ) {
          this.camera.position.copy(this.cameraTargetPos);
          this.camera.up.copy(_worldUp);
          this.camera.lookAt(this.cameraTarget);
          this.cameraTargetPos = null;
        } else {
          keepAnimating = true;
        }
      }

      // Smooth WASD freelook camera orbit (platform stays steady below the cube)
      const orbitSpeed = 2.4;
      const targetThetaVel =
        ((this.pressedKeys.has('KeyD') ? 1 : 0) - (this.pressedKeys.has('KeyA') ? 1 : 0)) * orbitSpeed;
      const targetPhiVel =
        ((this.pressedKeys.has('KeyS') ? 1 : 0) - (this.pressedKeys.has('KeyW') ? 1 : 0)) * orbitSpeed;

      this.wasdVelTheta = THREE.MathUtils.damp(this.wasdVelTheta, targetThetaVel, 12, dt);
      this.wasdVelPhi = THREE.MathUtils.damp(this.wasdVelPhi, targetPhiVel, 12, dt);

      if (Math.abs(this.wasdVelTheta) > 0.002 || Math.abs(this.wasdVelPhi) > 0.002) {
        _offset.copy(this.camera.position).sub(this.cameraTarget);
        _spherical.setFromVector3(_offset);
        _spherical.theta += this.wasdVelTheta * dt;
        _spherical.phi = THREE.MathUtils.clamp(
          _spherical.phi + this.wasdVelPhi * dt,
          0.18,
          Math.PI - 0.18
        );
        _offset.setFromSpherical(_spherical);
        this.camera.up.copy(_worldUp);
        this.camera.position.copy(this.cameraTarget).add(_offset);
        this.camera.lookAt(this.cameraTarget);
        keepAnimating = true;
      } else {
        this.wasdVelTheta = 0;
        this.wasdVelPhi = 0;
      }

      // Smooth wheel zoom distance
      _offset.copy(this.camera.position).sub(this.cameraTarget);
      const currDist = _offset.length();
      if (Math.abs(currDist - this.targetDistance) > 0.005) {
        const nextDist = THREE.MathUtils.damp(currDist, this.targetDistance, 14, dt);
        _offset.setLength(nextDist);
        this.camera.position.copy(this.cameraTarget).add(_offset);
        this.camera.lookAt(this.cameraTarget);
        keepAnimating = true;
      }

      this.updatePedestalToCamera();
      this.renderer.render(this.scene, this.camera);

      const done = () => {
        this.renderBusy = false;
        if (this.renderDirty || keepAnimating) {
          this.requestRender();
        }
      };

      if (this.isSoftwareGl) this.afterDraw(done);
      else done();
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.cleanupListeners();
    this.resizeObserver?.disconnect();

    this.disposableGeometries.forEach((g) => g.dispose());
    this.disposableMaterials.forEach((m) => m.dispose());
    this.disposableTextures.forEach((t) => t.dispose());
    this.renderer?.dispose();

    if (this.renderer?.domElement?.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
