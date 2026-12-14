import * as THREE from 'three';
import maplibregl from 'maplibre-gl';
import { ColorMode, MergedUnit } from '../types';
import { getProductTypeColor, STATUS_META } from '../services/storageService';

/**
 * Creates a crisp procedural architectural facade texture (windows, balconies, ground-floor vitrines).
 */
function createFacadeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Base warm limestone / ivory plaster
  ctx.fillStyle = '#f5f1e8';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle vertical pilasters
  ctx.fillStyle = '#e7e0d2';
  for (let x = 0; x < 256; x += 64) {
    ctx.fillRect(x, 0, 6, 256);
  }

  // 4 upper residential/commercial floors
  const floors = 4;
  const upperHeight = 192;
  const floorH = upperHeight / floors;

  for (let f = 0; f < floors; f++) {
    const fy = f * floorH;
    // Floor cornice ledge
    ctx.fillStyle = '#e2dcd0';
    ctx.fillRect(0, fy + floorH - 5, 256, 5);

    // 4 bays of windows per face
    for (let col = 0; col < 4; col++) {
      const wx = col * 64 + 12;
      const wy = fy + 8;
      const ww = 40;
      const wh = floorH - 16;

      // White window frame
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);

      // Glass gradient
      const grad = ctx.createLinearGradient(wx, wy, wx, wy + wh);
      grad.addColorStop(0, '#1e3a5f');
      grad.addColorStop(0.55, '#334155');
      grad.addColorStop(1, '#0f172a');
      ctx.fillStyle = grad;
      ctx.fillRect(wx, wy, ww, wh);

      // Mullion + balcony bar
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(wx + ww / 2 - 1, wy, 2, wh);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(wx - 1, wy + wh - 6, ww + 2, 2);
    }
  }

  // Ground floor commercial storefront (bottom 64px)
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, 192, 256, 64);
  for (let col = 0; col < 4; col++) {
    const sx = col * 64 + 8;
    const gGrad = ctx.createLinearGradient(sx, 200, sx, 252);
    gGrad.addColorStop(0, '#0f172a');
    gGrad.addColorStop(1, '#475569');
    ctx.fillStyle = gGrad;
    ctx.fillRect(sx, 200, 48, 52);

    // Warm interior lighting hint
    ctx.fillStyle = 'rgba(253, 230, 138, 0.28)';
    ctx.fillRect(sx + 6, 208, 36, 36);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Creates a unit 1x1x1 box with origin at bottom center (Z from 0 to 1)
 * and clean UV orientation so walls show vertical building facades.
 */
function createUnitBodyGeometry(): THREE.BufferGeometry {
  const geom = new THREE.BoxGeometry(1, 1, 1);
  // Rotate from Three's Y-up so height is Z-up while UVs point vertically
  geom.rotateX(Math.PI / 2);
  geom.translate(0, 0, 0.5);
  return geom;
}

/**
 * Creates a pitched gable architectural roof sitting from Z=0 to Z=1 across (-0.54..+0.54).
 */
function createPitchedRoofGeometry(): THREE.BufferGeometry {
  const hx = 0.54;
  const hy = 0.54;
  const rz = 1.0;
  // Vertices for triangular gable roof along X-axis ridge (or Y-axis ridge)
  const positions: number[] = [];
  const pushTri = (a: number[], b: number[], c: number[]) => {
    positions.push(...a, ...b, ...c);
  };

  // Ridge endpoints along X-axis at (-0.36..+0.36) -> slight hipped bevel looks great on both townhouses & villas!
  const rx = 0.34;
  const pBL = [-hx, -hy, 0];
  const pBR = [ hx, -hy, 0];
  const pTR = [ hx,  hy, 0];
  const pTL = [-hx,  hy, 0];
  const rL  = [-rx,  0, rz];
  const rR  = [ rx,  0, rz];

  // South slope
  pushTri(pBL, pBR, rR);
  pushTri(pBL, rR, rL);
  // North slope
  pushTri(pTR, pTL, rL);
  pushTri(pTR, rL, rR);
  // West hip
  pushTri(pTL, pBL, rL);
  // East hip
  pushTri(pBR, pTR, rR);
  // Bottom cap
  pushTri(pBL, pTL, pTR);
  pushTri(pBL, pTR, pBR);

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.computeVertexNormals();
  return geom;
}

interface PlacedInstance {
  unit: MergedUnit;
  xMeters: number;
  yMeters: number;
  widthM: number;
  depthM: number;
  baseM: number;
  bodyHeightM: number;
  roofHeightM: number;
  angleRad: number;
}

export class ThreeUnitsLayer implements maplibregl.CustomLayerInterface {
  id = 'three-units-layer';
  type: 'custom' = 'custom';
  renderingMode: '3d' = '3d';

  private map: maplibregl.Map | null = null;
  private camera = new THREE.Camera();
  private scene = new THREE.Scene();
  private renderer: THREE.WebGLRenderer | null = null;

  private bodiesMesh: THREE.InstancedMesh | null = null;
  private roofsMesh: THREE.InstancedMesh | null = null;
  private facadeTex: THREE.CanvasTexture | null = null;

  private originMerc: maplibregl.MercatorCoordinate;
  private meterScale: number;
  private lMatrix = new THREE.Matrix4();
  private lastMvpMatrix = new THREE.Matrix4();

  private instances: PlacedInstance[] = [];
  private unitIndexByCode = new Map<string, number>();

  private filteredCodes = new Set<string>();
  private selectedCode: string | null = null;
  private hoveredCode: string | null = null;
  private colorMode: ColorMode = 'type';
  private maxFloorByBuilding = new Map<string, number>();
  private visible = true;

  private raycaster = new THREE.Raycaster();

  constructor(centerLngLat: [number, number]) {
    this.originMerc = maplibregl.MercatorCoordinate.fromLngLat(centerLngLat, 0);
    this.meterScale = this.originMerc.meterInMercatorCoordinateUnits();
    this.rebuildLocalMatrix();
  }

  private rebuildLocalMatrix() {
    this.lMatrix
      .makeTranslation(this.originMerc.x, this.originMerc.y, this.originMerc.z ?? 0)
      .scale(new THREE.Vector3(this.meterScale, -this.meterScale, this.meterScale));
  }

  public setOrigin(centerLngLat: [number, number]) {
    this.originMerc = maplibregl.MercatorCoordinate.fromLngLat(centerLngLat, 0);
    this.meterScale = this.originMerc.meterInMercatorCoordinateUnits();
    this.rebuildLocalMatrix();
  }

  public setVisible(v: boolean) {
    this.visible = v;
    if (this.map) this.map.triggerRepaint();
  }

  onAdd(map: maplibregl.Map, gl: WebGLRenderingContext) {
    this.map = map;

    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x94a3b8, 0.95);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff7ed, 1.05);
    sun.position.set(120, -90, 220);
    this.scene.add(sun);

    const fill = new THREE.DirectionalLight(0xe0f2fe, 0.45);
    fill.position.set(-140, 110, 120);
    this.scene.add(fill);

    this.facadeTex = createFacadeTexture();

    this.renderer = new THREE.WebGLRenderer({
      canvas: map.getCanvas(),
      context: gl,
      antialias: true,
    });
    this.renderer.autoClear = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.rebuildMeshes();
  }

  onRemove() {
    this.clearMeshes();
    this.facadeTex?.dispose();
    this.facadeTex = null;
    this.map = null;
  }

  private clearMeshes() {
    if (this.bodiesMesh) {
      this.scene.remove(this.bodiesMesh);
      this.bodiesMesh.geometry.dispose();
      (this.bodiesMesh.material as THREE.Material).dispose();
      this.bodiesMesh = null;
    }
    if (this.roofsMesh) {
      this.scene.remove(this.roofsMesh);
      this.roofsMesh.geometry.dispose();
      (this.roofsMesh.material as THREE.Material).dispose();
      this.roofsMesh = null;
    }
  }

  public setUnits(units: MergedUnit[], centerLngLat: [number, number]) {
    this.setOrigin(centerLngLat);
    this.maxFloorByBuilding.clear();
    units.forEach((u) => {
      const prev = this.maxFloorByBuilding.get(u.building) || 1;
      if (u.floor > prev) this.maxFloorByBuilding.set(u.building, u.floor);
    });

    this.unitIndexByCode.clear();
    this.instances = units.map((u, idx) => {
      this.unitIndexByCode.set(u.code, idx);
      const m = maplibregl.MercatorCoordinate.fromLngLat(u.center, 0);
      const xMeters = (m.x - this.originMerc.x) / this.meterScale;
      // Since local +Y is North and Mercator Y increases South:
      const yMeters = (this.originMerc.y - m.y) / this.meterScale;

      const totalH = Math.max(4, u.height - u.base_height);
      const isHighRise = u.height > 26 || (this.maxFloorByBuilding.get(u.building) || 1) > 1;
      const roofH = isHighRise ? Math.min(2.2, totalH * 0.14) : Math.min(3.4, totalH * 0.24);
      const bodyH = Math.max(2.5, totalH - roofH);

      const widthM = u.lot_width_m && u.lot_width_m > 0 ? u.lot_width_m : 6.0;
      const depthM = u.lot_depth_m && u.lot_depth_m > 0 ? u.lot_depth_m : 14.0;
      // Positive CSS clockwise angle_deg maps to negative rotation around +Z North-up
      const angleRad = -((u.angle_deg || 0) * Math.PI) / 180;

      return {
        unit: u,
        xMeters,
        yMeters,
        widthM,
        depthM,
        baseM: u.base_height || 0,
        bodyHeightM: bodyH,
        roofHeightM: roofH,
        angleRad,
      };
    });

    if (this.map) {
      this.rebuildMeshes();
    }
  }

  private rebuildMeshes() {
    this.clearMeshes();
    const count = this.instances.length;
    if (count === 0) return;

    const bodyGeom = createUnitBodyGeometry();
    const bodyMat = new THREE.MeshLambertMaterial({
      map: this.facadeTex,
      color: 0xffffff,
      side: THREE.DoubleSide,
    });
    this.bodiesMesh = new THREE.InstancedMesh(bodyGeom, bodyMat, count);
    this.bodiesMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.bodiesMesh.frustumCulled = false;

    const roofGeom = createPitchedRoofGeometry();
    const roofMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
    });
    this.roofsMesh = new THREE.InstancedMesh(roofGeom, roofMat, count);
    this.roofsMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.roofsMesh.frustumCulled = false;

    this.scene.add(this.bodiesMesh);
    this.scene.add(this.roofsMesh);
    this.applyAppearance();
  }

  public setState(
    filteredCodes: Set<string>,
    selectedCode: string | null,
    hoveredCode: string | null,
    colorMode: ColorMode
  ) {
    this.filteredCodes = filteredCodes;
    this.selectedCode = selectedCode;
    this.hoveredCode = hoveredCode;
    this.colorMode = colorMode;
    this.applyAppearance();
  }

  private getRoofColor(unit: MergedUnit, isSelected: boolean, isHovered: boolean, dimmed: boolean): THREE.Color {
    if (isSelected) return new THREE.Color('#dc2626');
    if (isHovered) return new THREE.Color('#3b82f6');

    let hex = '#334155';
    if (this.colorMode === 'type') {
      hex = getProductTypeColor(unit.type);
    } else if (this.colorMode === 'status') {
      hex = STATUS_META[unit.status].color;
    } else {
      const t = unit.type.toLowerCase();
      if (t.includes('shophouse')) hex = '#2f3640';
      else if (t.includes('biệt thự')) hex = '#3b4252';
      else hex = '#383d47';
    }
    const c = new THREE.Color(hex);
    if (dimmed) {
      c.lerp(new THREE.Color('#cbd5e1'), 0.72);
    }
    return c;
  }

  private applyAppearance() {
    if (!this.bodiesMesh || !this.roofsMesh) return;

    const selectedInst = this.selectedCode
      ? this.instances[this.unitIndexByCode.get(this.selectedCode) ?? -1]
      : undefined;
    const selectedMaxFloor = selectedInst
      ? this.maxFloorByBuilding.get(selectedInst.unit.building) || 1
      : 1;

    const dummy = new THREE.Object3D();
    const zeroScale = new THREE.Matrix4().makeScale(0, 0, 0);

    for (let i = 0; i < this.instances.length; i++) {
      const inst = this.instances[i];
      const code = inst.unit.code;
      const isSelected = code === this.selectedCode;
      const isHovered = code === this.hoveredCode;

      const visibleByFilter = this.filteredCodes.has(code) || isSelected;
      let visibleByFloorCut = true;
      if (selectedInst && selectedMaxFloor > 1 && inst.unit.building === selectedInst.unit.building) {
        if (inst.unit.floor > selectedInst.unit.floor) visibleByFloorCut = false;
      }

      if (!visibleByFilter || !visibleByFloorCut) {
        this.bodiesMesh.setMatrixAt(i, zeroScale);
        this.roofsMesh.setMatrixAt(i, zeroScale);
        continue;
      }

      const boost = isSelected ? 1.06 : isHovered ? 1.03 : 1.0;

      // Body transform
      dummy.position.set(inst.xMeters, inst.yMeters, inst.baseM);
      dummy.rotation.set(0, 0, inst.angleRad);
      dummy.scale.set(inst.widthM * boost, inst.depthM * boost, inst.bodyHeightM * boost);
      dummy.updateMatrix();
      this.bodiesMesh.setMatrixAt(i, dummy.matrix);

      // Roof transform
      dummy.position.set(
        inst.xMeters,
        inst.yMeters,
        inst.baseM + inst.bodyHeightM * boost
      );
      dummy.rotation.set(0, 0, inst.angleRad);
      dummy.scale.set(inst.widthM * boost, inst.depthM * boost, inst.roofHeightM * boost);
      dummy.updateMatrix();
      this.roofsMesh.setMatrixAt(i, dummy.matrix);

      const dimmed = Boolean(this.selectedCode) && !isSelected;
      const bodyColor = isSelected
        ? new THREE.Color('#fff1f2')
        : isHovered
        ? new THREE.Color('#dbeafe')
        : dimmed
        ? new THREE.Color('#94a3b8')
        : new THREE.Color('#faf7f0');
      this.bodiesMesh.setColorAt(i, bodyColor);

      const roofColor = this.getRoofColor(inst.unit, isSelected, isHovered, dimmed);
      this.roofsMesh.setColorAt(i, roofColor);
    }

    this.bodiesMesh.instanceMatrix.needsUpdate = true;
    this.roofsMesh.instanceMatrix.needsUpdate = true;
    if (this.bodiesMesh.instanceColor) this.bodiesMesh.instanceColor.needsUpdate = true;
    if (this.roofsMesh.instanceColor) this.roofsMesh.instanceColor.needsUpdate = true;

    this.map?.triggerRepaint();
  }

  public pickUnitAtScreenPoint(px: number, py: number, canvasW: number, canvasH: number): MergedUnit | null {
    if (!this.visible || !this.bodiesMesh || !this.roofsMesh || canvasW <= 0 || canvasH <= 0) {
      return null;
    }
    if (this.lastMvpMatrix.determinant() === 0) return null;

    const inv = this.lastMvpMatrix.clone().invert();
    const ndcX = (px / canvasW) * 2 - 1;
    const ndcY = 1 - (py / canvasH) * 2;

    const nearPt = new THREE.Vector3(ndcX, ndcY, -1).applyMatrix4(inv);
    const farPt = new THREE.Vector3(ndcX, ndcY, 1).applyMatrix4(inv);
    const dir = farPt.sub(nearPt).normalize();

    this.raycaster.set(nearPt, dir);
    const roofHits = this.raycaster.intersectObject(this.roofsMesh, false);
    const bodyHits = this.raycaster.intersectObject(this.bodiesMesh, false);

    let bestHit: THREE.Intersection | null = null;
    if (roofHits.length > 0 && bodyHits.length > 0) {
      bestHit = roofHits[0].distance <= bodyHits[0].distance ? roofHits[0] : bodyHits[0];
    } else {
      bestHit = roofHits[0] || bodyHits[0] || null;
    }

    if (bestHit && bestHit.instanceId !== undefined) {
      const inst = this.instances[bestHit.instanceId];
      return inst ? inst.unit : null;
    }
    return null;
  }

  render: maplibregl.CustomRenderMethod = (_gl, matrix) => {
    if (!this.visible || !this.renderer || this.instances.length === 0) return;

    const m = new THREE.Matrix4().fromArray(Array.from(matrix));
    this.lastMvpMatrix.copy(m).multiply(this.lMatrix);
    this.camera.projectionMatrix.copy(this.lastMvpMatrix);

    this.renderer.resetState();
    this.renderer.render(this.scene, this.camera);
  };
}
