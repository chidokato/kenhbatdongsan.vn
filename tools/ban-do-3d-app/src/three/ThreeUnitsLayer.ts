import * as THREE from 'three';
import maplibregl from 'maplibre-gl';
import { ColorMode, MergedUnit } from '../types';
import { getProductTypeColor, STATUS_META } from '../services/storageService';

/**
 * High-contrast 512x512 Neo-classical facade texture:
 * Ivory limestone pilasters, crisp 5-story French balconies/windows, and sunlit ground-floor shopfront.
 */
function createFacadeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Bright warm limestone base
  ctx.fillStyle = '#fcfaf5';
  ctx.fillRect(0, 0, 512, 512);

  // Corner & bay Neo-classical vertical pilasters
  ctx.fillStyle = '#ece6d8';
  for (let x = 0; x < 512; x += 128) {
    ctx.fillRect(x, 0, 14, 512);
    ctx.fillRect(x + 114, 0, 14, 512);
  }

  // 4 upper residential floors
  const floors = 4;
  const upperH = 384;
  const floorH = upperH / floors;

  for (let f = 0; f < floors; f++) {
    const fy = f * floorH;

    // Horizontal white molded slab ledge
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, fy + floorH - 8, 512, 6);
    ctx.fillStyle = '#d6cfc2';
    ctx.fillRect(0, fy + floorH - 2, 512, 2);

    // 4 window bays per side
    for (let col = 0; col < 4; col++) {
      const wx = col * 128 + 26;
      const wy = fy + 12;
      const ww = 76;
      const wh = floorH - 24;

      // Crisp bright window surround
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(wx - 4, wy - 4, ww + 8, wh + 8);

      // Glass interior gradient
      const grad = ctx.createLinearGradient(wx, wy, wx, wy + wh);
      grad.addColorStop(0, '#274059');
      grad.addColorStop(0.5, '#1e293b');
      grad.addColorStop(1, '#334155');
      ctx.fillStyle = grad;
      ctx.fillRect(wx, wy, ww, wh);

      // Fine mullions
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(wx + ww / 2 - 1.5, wy, 3, wh);
      ctx.fillRect(wx, wy + wh * 0.42, ww, 2);

      // Dark wrought-iron balcony railing bottom third
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(wx - 2, wy + wh - 14, ww + 4, 2);
      for (let bx = wx + 4; bx < wx + ww; bx += 10) {
        ctx.fillRect(bx, wy + wh - 13, 2, 13);
      }
    }
  }

  // Ground floor commercial storefront (bottom 128px)
  ctx.fillStyle = '#e7e1d3';
  ctx.fillRect(0, 384, 512, 128);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0, 384, 512, 6);

  for (let col = 0; col < 4; col++) {
    const sx = col * 128 + 20;
    const gGrad = ctx.createLinearGradient(sx, 398, sx, 500);
    gGrad.addColorStop(0, '#1e293b');
    gGrad.addColorStop(1, '#475569');
    ctx.fillStyle = gGrad;
    ctx.fillRect(sx, 398, 88, 102);

    // Warm golden retail interior glow
    ctx.fillStyle = 'rgba(254, 243, 199, 0.36)';
    ctx.fillRect(sx + 10, 412, 68, 76);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(sx + 43, 398, 2, 102);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Unit 1x1x1 body box with base at Z=0 and top at Z=1.
 */
function createUnitBodyGeometry(): THREE.BufferGeometry {
  const geom = new THREE.BoxGeometry(1, 1, 1);
  geom.rotateX(Math.PI / 2);
  geom.translate(0, 0, 0.5);
  return geom;
}

/**
 * White Neo-classical cornice collar (1.06 x 1.06 overhang) framing the Mansard roof base.
 */
function createCorniceGeometry(): THREE.BufferGeometry {
  const geom = new THREE.BoxGeometry(1.06, 1.06, 1.0);
  geom.translate(0, 0, 0.5);
  return geom;
}

/**
 * Truncated Neo-classical Mansard roof frustum (Z=0..1, tapered from ±0.53 to ±0.34).
 * Leaves a sunlit flat crown plateau + 4 bevelled slate slopes so every individual house reads clearly!
 */
function createMansardRoofGeometry(): THREE.BufferGeometry {
  const b = 0.53;
  const t = 0.34;
  const z0 = 0.0;
  const z1 = 1.0;

  const p0 = [-b, -b, z0];
  const p1 = [ b, -b, z0];
  const p2 = [ b,  b, z0];
  const p3 = [-b,  b, z0];

  const q0 = [-t, -t, z1];
  const q1 = [ t, -t, z1];
  const q2 = [ t,  t, z1];
  const q3 = [-t,  t, z1];

  const positions: number[] = [];
  const pushQuad = (a: number[], bPt: number[], c: number[], d: number[]) => {
    positions.push(...a, ...bPt, ...c, ...a, ...c, ...d);
  };

  // 4 sloped Mansard skirts
  pushQuad(p0, p1, q1, q0); // South
  pushQuad(p1, p2, q2, q1); // East
  pushQuad(p2, p3, q3, q2); // North
  pushQuad(p3, p0, q0, q3); // West
  // Flat sunlit crown terrace
  pushQuad(q0, q1, q2, q3);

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
  corniceHeightM: number;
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
  private corniceMesh: THREE.InstancedMesh | null = null;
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
  private colorMode: ColorMode = 'arch';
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

    const hemi = new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 1.15);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfffaf0, 0.95);
    sun.position.set(140, -110, 260);
    this.scene.add(sun);

    const fill = new THREE.DirectionalLight(0xe0f2fe, 0.45);
    fill.position.set(-140, 120, 140);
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
    [this.bodiesMesh, this.corniceMesh, this.roofsMesh].forEach((mesh) => {
      if (mesh) {
        this.scene.remove(mesh);
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
      }
    });
    this.bodiesMesh = null;
    this.corniceMesh = null;
    this.roofsMesh = null;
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
      const yMeters = (this.originMerc.y - m.y) / this.meterScale;

      const totalH = Math.max(4, u.height - u.base_height);
      const isHighRise = u.height > 26 || (this.maxFloorByBuilding.get(u.building) || 1) > 1;
      const corniceH = isHighRise ? 0.35 : 0.45;
      const roofH = isHighRise ? Math.min(1.6, totalH * 0.12) : Math.min(2.1, totalH * 0.18);
      const bodyH = Math.max(2.5, totalH - roofH - corniceH);

      const widthM = u.lot_width_m && u.lot_width_m > 0 ? u.lot_width_m : 5.0;
      const depthM = u.lot_depth_m && u.lot_depth_m > 0 ? u.lot_depth_m : 8.6;
      const angleRad = -((u.angle_deg || 0) * Math.PI) / 180;

      return {
        unit: u,
        xMeters,
        yMeters,
        widthM,
        depthM,
        baseM: u.base_height || 0,
        bodyHeightM: bodyH,
        corniceHeightM: corniceH,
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

    const bodyMat = new THREE.MeshLambertMaterial({
      map: this.facadeTex,
      color: 0xffffff,
      side: THREE.DoubleSide,
    });
    this.bodiesMesh = new THREE.InstancedMesh(createUnitBodyGeometry(), bodyMat, count);
    this.bodiesMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.bodiesMesh.frustumCulled = false;

    const corniceMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
    });
    this.corniceMesh = new THREE.InstancedMesh(createCorniceGeometry(), corniceMat, count);
    this.corniceMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.corniceMesh.frustumCulled = false;

    const roofMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
    });
    this.roofsMesh = new THREE.InstancedMesh(createMansardRoofGeometry(), roofMat, count);
    this.roofsMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.roofsMesh.frustumCulled = false;

    this.scene.add(this.bodiesMesh);
    this.scene.add(this.corniceMesh);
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

  private getRoofColor(
    unit: MergedUnit,
    idx: number,
    isSelected: boolean,
    isHovered: boolean,
    dimmed: boolean
  ): THREE.Color {
    if (isSelected) return new THREE.Color('#dc2626');
    if (isHovered) return new THREE.Color('#2563eb');

    let hex = '#475569';
    if (this.colorMode === 'type') {
      hex = getProductTypeColor(unit.type);
    } else if (this.colorMode === 'status') {
      hex = STATUS_META[unit.status].color;
    } else {
      // Neo-classical slate blue-charcoal variation between Variant A & B so every house reads crisply
      const t = unit.type.toLowerCase();
      if (t.includes('shophouse')) hex = idx % 2 === 0 ? '#334155' : '#3e4c5e';
      else if (t.includes('biệt thự')) hex = idx % 2 === 0 ? '#475569' : '#57534e';
      else hex = idx % 2 === 0 ? '#4b5563' : '#5b6575';
    }
    const c = new THREE.Color(hex);
    if (dimmed) {
      c.lerp(new THREE.Color('#cbd5e1'), 0.65);
    }
    return c;
  }

  private applyAppearance() {
    if (!this.bodiesMesh || !this.corniceMesh || !this.roofsMesh) return;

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
        this.corniceMesh.setMatrixAt(i, zeroScale);
        this.roofsMesh.setMatrixAt(i, zeroScale);
        continue;
      }

      const boost = isSelected ? 1.07 : isHovered ? 1.03 : 1.0;

      // 1. Body
      dummy.position.set(inst.xMeters, inst.yMeters, inst.baseM);
      dummy.rotation.set(0, 0, inst.angleRad);
      dummy.scale.set(inst.widthM * boost, inst.depthM * boost, inst.bodyHeightM * boost);
      dummy.updateMatrix();
      this.bodiesMesh.setMatrixAt(i, dummy.matrix);

      // 2. White Neo-classical eave/cornice collar
      dummy.position.set(inst.xMeters, inst.yMeters, inst.baseM + inst.bodyHeightM * boost);
      dummy.rotation.set(0, 0, inst.angleRad);
      dummy.scale.set(inst.widthM * boost, inst.depthM * boost, inst.corniceHeightM * boost);
      dummy.updateMatrix();
      this.corniceMesh.setMatrixAt(i, dummy.matrix);

      // 3. Truncated Mansard roof
      dummy.position.set(
        inst.xMeters,
        inst.yMeters,
        inst.baseM + (inst.bodyHeightM + inst.corniceHeightM) * boost
      );
      dummy.rotation.set(0, 0, inst.angleRad);
      dummy.scale.set(inst.widthM * boost, inst.depthM * boost, inst.roofHeightM * boost);
      dummy.updateMatrix();
      this.roofsMesh.setMatrixAt(i, dummy.matrix);

      const dimmed = Boolean(this.selectedCode) && !isSelected;
      const bodyColor = isSelected
        ? new THREE.Color('#ffe4e6')
        : isHovered
        ? new THREE.Color('#dbeafe')
        : dimmed
        ? new THREE.Color('#cbd5e1')
        : new THREE.Color(i % 2 === 0 ? '#ffffff' : '#f1ede4');
      this.bodiesMesh.setColorAt(i, bodyColor);

      const corniceColor = isSelected
        ? new THREE.Color('#fecaca')
        : dimmed
        ? new THREE.Color('#cbd5e1')
        : new THREE.Color('#ffffff');
      this.corniceMesh.setColorAt(i, corniceColor);

      const roofColor = this.getRoofColor(inst.unit, i, isSelected, isHovered, dimmed);
      this.roofsMesh.setColorAt(i, roofColor);
    }

    this.bodiesMesh.instanceMatrix.needsUpdate = true;
    this.corniceMesh.instanceMatrix.needsUpdate = true;
    this.roofsMesh.instanceMatrix.needsUpdate = true;
    if (this.bodiesMesh.instanceColor) this.bodiesMesh.instanceColor.needsUpdate = true;
    if (this.corniceMesh.instanceColor) this.corniceMesh.instanceColor.needsUpdate = true;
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
