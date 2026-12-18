import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { CenterVoid } from "./centerVoid.js";

function createGlowTexture() {
  const size = 256;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.04, size / 2, size / 2, size * 0.5);
  g.addColorStop(0.0, "rgba(255, 255, 255, 0.92)");
  g.addColorStop(0.28, "rgba(255, 255, 255, 0.48)");
  g.addColorStop(0.62, "rgba(255, 255, 255, 0.14)");
  g.addColorStop(1.0, "rgba(255, 255, 255, 0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

// 借鉴 GitHub:
// - brucira/3D-radial-gallery (无边界环形3D画廊 + 拖拽惯性阻尼 + 悬停抬升)
// - threejs/three.js (OrbitControls 360° 独立检视 + 双轴球面阻尼视角)
// 支持鼠标上下左右任意拖拽改变环绕矩阵倾角与方位，滚轮缩放，全程持续 360° 自转与翻转。

const DEFAULT_PITCH = 0.86;
const DEFAULT_YAW = 0.0;
const MIN_PITCH = -1.28;
const MAX_PITCH = 1.38;
const MIN_DIST = 6.2;
const MAX_DIST = 21.0;

function makeCircleLine(radius, segments, opacity = 0.16, color = 0xffffff, tiltX = 0, tiltZ = 0) {
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
  }
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity });
  const line = new THREE.LineLoop(geo, mat);
  line.rotation.set(tiltX, 0, tiltZ);
  return line;
}

export class CapOrbitScene {
  constructor(container, capsDb, callbacks = {}) {
    this.container = container;
    this.capsDb = capsDb;
    this.cb = callbacks;

    this.mode = "orbit"; // 'orbit' | 'focus'
    this.layout = "dual"; // 'ring' | 'dual' | 'sphere'
    this.filterCat = "all";
    this.standardCapId = "";
    this.alertState = "pass"; // 'pass' | 'review' | 'fail'
    this.focusedIndex = -1;
    this.hoveredIndex = -1;
    this.voidHovered = false;

    // 环绕矩阵状态：支持鼠标上下左右任意改变倾角(pitch)与方位(yaw)，带惯性动量
    this.orbitAngle = 0;
    this.matrixPitch = DEFAULT_PITCH;
    this.matrixYaw = DEFAULT_YAW;
    this.velPitch = 0;
    this.velYaw = 0;
    this.savedMatrixState = { pitch: DEFAULT_PITCH, yaw: DEFAULT_YAW, dist: 15.2 };

    this.baseCamDist = 15.2;
    this.camDist = 15.2;
    this.targetCamDist = 15.2;

    this.motionEnabled = true;
    this.selfSpinTime = 0;
    this.focusSpinAngle = 0;
    this.isUserOrbitingFocus = false;

    this.isDragging = false;
    this.dragMoved = false;
    this.lastPointer = { x: 0, y: 0, t: 0 };

    this.items = [];
    this.pickMeshes = [];
    this.raycaster = new THREE.Raycaster();
    this.pointerNdc = new THREE.Vector2(-9, -9);

    this.colStdPass = new THREE.Color(0x30d158);
    this.colStdReview = new THREE.Color(0xff9f0a);
    this.colStdFail = new THREE.Color(0xff453a);

    this.yAxis = new THREE.Vector3(0, 1, 0);
    this.tmpTiltQuat = new THREE.Quaternion();
    this.tmpSpinQuat = new THREE.Quaternion();
    this.tmpWorldPos = new THREE.Vector3();
    this.tmpProjVec = new THREE.Vector3();
    this.tmpEdgePos = new THREE.Vector3();

    this.initRenderer();
    this.initScene();
    this.initLights();
    this.initEvents();
    this.updateResponsiveCamDist(true);
    this.loadAllModels();

    this.clock = new THREE.Clock();
    this.rafId = requestAnimationFrame(this.animate);
  }

  initRenderer() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = false;
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(36, w / h, 0.1, 100);
    this.camera.position.set(0, 0.18, this.camDist);
    this.camera.lookAt(0, 0, 0);

    // 360° 单颗细部检视模式专用 OrbitControls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.minDistance = 1.8;
    this.controls.maxDistance = 8.0;
    this.controls.enabled = false;
    this.controls.target.set(0, 0, 0);

    // 程序化 HDR 棚拍反射
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTex;
    pmrem.dispose();
  }

  initScene() {
    // 核心环绕矩阵容器：鼠标上下左右拖拽直接旋转/俯仰整个矩阵空间
    this.matrixGroup = new THREE.Group();
    this.matrixGroup.position.set(0, -0.42, 0);
    this.matrixGroup.rotation.order = "XYZ";
    this.matrixGroup.rotation.set(this.matrixPitch, this.matrixYaw, 0);
    this.scene.add(this.matrixGroup);

    // 精密双层光学轨道线（随双环/单环/球阵同步倾斜，高级苹果金属银丝质感）
    this.guides = {
      ring: new THREE.Group(),
      dual: new THREE.Group(),
      sphere: new THREE.Group(),
    };
    this.guides.ring.add(makeCircleLine(3.85, 180, 0.24, 0xeef2f7));
    this.guides.ring.add(makeCircleLine(3.89, 180, 0.08, 0x94a3b8));
    this.guides.ring.visible = false;

    this.guides.dual.add(makeCircleLine(3.95, 180, 0.22, 0xeef2f7, 0.18, 0.24));
    this.guides.dual.add(makeCircleLine(3.99, 180, 0.08, 0x94a3b8, 0.18, 0.24));
    this.guides.dual.add(makeCircleLine(2.65, 140, 0.20, 0xe2e8f0, -0.45, -0.22));
    this.guides.dual.add(makeCircleLine(2.69, 140, 0.07, 0x94a3b8, -0.45, -0.22));
    this.guides.dual.visible = true;

    this.guides.sphere.add(makeCircleLine(3.05, 140, 0.14, 0xeef2f7, 0, 0));
    this.guides.sphere.add(makeCircleLine(3.05, 140, 0.10, 0xe2e8f0, Math.PI * 0.5, 0));
    this.guides.sphere.add(makeCircleLine(3.05, 140, 0.10, 0xe2e8f0, Math.PI * 0.5, Math.PI * 0.5));
    this.guides.sphere.visible = false;

    this.matrixGroup.add(this.guides.ring, this.guides.dual, this.guides.sphere);

    // 极克制苹果深空微粒背景（低对比微尘质感，不喧宾夺主）
    this.starGroup = new THREE.Group();
    this.scene.add(this.starGroup);
    this.initSpaceBackdrop();

    // 中心可点击光学空洞（移除原地球，只留极简纯黑空洞入口，点击进入对比库）
    this.centerVoid = new CenterVoid();
    this.centerVoid.group.position.set(0, -0.42, 0);
    this.scene.add(this.centerVoid.group);

    this.glowTex = createGlowTexture();
  }

  initSpaceBackdrop() {
    const makeStars = (count, minR, maxR, size, opacity, tintPalette, tiltX = 0, bandFlat = 1.0) => {
      const pos = new Float32Array(count * 3);
      const col = new Float32Array(count * 3);
      const tmp = new THREE.Color();
      for (let i = 0; i < count; i++) {
        const u = Math.random();
        const v = Math.random();
        const theta = u * Math.PI * 2;
        const phi = Math.acos(2 * v - 1);
        const r = minR + Math.random() * (maxR - minR);
        pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
        pos[i * 3 + 1] = r * Math.cos(phi) * bandFlat;
        pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

        tmp.setHex(tintPalette[i % tintPalette.length]);
        const dim = 0.55 + Math.random() * 0.45;
        col[i * 3] = tmp.r * dim;
        col[i * 3 + 1] = tmp.g * dim;
        col[i * 3 + 2] = tmp.b * dim;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
      const mat = new THREE.PointsMaterial({
        size,
        sizeAttenuation: true,
        vertexColors: true,
        transparent: true,
        opacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const pts = new THREE.Points(geo, mat);
      pts.rotation.set(tiltX, 0, tiltX * 0.55);
      return pts;
    };

    // 极细腻棚拍级深空微尘与柔和空间景深光（为前台苹果液态毛玻璃提供高级折射纵深）
    this.farStars = makeStars(1500, 26, 58, 0.16, 0.42, [0xffffff, 0xe2e8f0, 0xcbd5e1, 0xf8fafc]);
    this.midStars = makeStars(140, 18, 38, 0.24, 0.48, [0xffffff, 0xdbeafe, 0xe2e8f0]);
    this.starGroup.add(this.farStars, this.midStars);

    // 极克制苹果钛灰冷银棚拍体积软光（非霓虹，提供高级明暗景深与毛玻璃背景透射质感）
    const ambTex = createGlowTexture();
    const studioLightTop = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: ambTex,
        color: new THREE.Color(0x94a3b8),
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    studioLightTop.position.set(0, 5.2, -16);
    studioLightTop.scale.set(26, 13, 1);

    const studioLightSide = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: ambTex,
        color: new THREE.Color(0x64748b),
        transparent: true,
        opacity: 0.11,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    studioLightSide.position.set(-7.5, -2.5, -20);
    studioLightSide.scale.set(22, 14, 1);

    const studioLightRight = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: ambTex,
        color: new THREE.Color(0x475569),
        transparent: true,
        opacity: 0.10,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    studioLightRight.position.set(8.2, 1.2, -22);
    studioLightRight.scale.set(24, 15, 1);

    this.ambTex = ambTex;
    this.studioLightTop = studioLightTop;
    this.scene.add(studioLightTop, studioLightSide, studioLightRight);
  }

  initLights() {
    const hemi = new THREE.HemisphereLight(0xf6f8fc, 0x20242d, 0.55);
    this.scene.add(hemi);

    // 主软箱键光（左上前方）
    const key = new THREE.DirectionalLight(0xfffaf2, 1.55);
    key.position.set(-4.8, 6.2, 6.0);
    this.scene.add(key);

    // 右侧柔和冷调补光
    const fill = new THREE.DirectionalLight(0xdceaff, 0.65);
    fill.position.set(5.8, 2.0, 4.8);
    this.scene.add(fill);

    // 后上方冷白强轮廓光（勾勒 4 颗炭黑盖边缘与齿棱）
    const rim = new THREE.DirectionalLight(0xffffff, 1.75);
    rim.position.set(1.8, 4.2, -6.8);
    this.scene.add(rim);

    // 底部柔和反光补光（翻转露出白色 PE 内垫与内塞环时依然通透立体）
    const bounce = new THREE.DirectionalLight(0xdbe3f0, 0.72);
    bounce.position.set(0.0, -5.6, 4.2);
    this.scene.add(bounce);
  }

  updateResponsiveCamDist(immediate = false) {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const aspect = Math.max(0.65, w / Math.max(1, h));
    const tanHalfV = Math.tan(THREE.MathUtils.degToRad(36 * 0.5));
    const tanHalfH = tanHalfV * aspect;
    // 确保无论宽屏还是窄屏，双环 18 款瓶盖都以舒展大气的远景留白完整居中呈现
    const needByW = 5.80 / tanHalfH;
    const needByH = 4.94 / tanHalfV;
    this.baseCamDist = THREE.MathUtils.clamp(Math.max(15.2, needByW, needByH), 15.2, 20.5);
    if (immediate) {
      this.camDist = this.baseCamDist;
      this.targetCamDist = this.baseCamDist;
    } else if (this.mode === "orbit") {
      this.targetCamDist = Math.max(this.targetCamDist, this.baseCamDist * 0.85);
    }
  }

  async loadAllModels() {
    const loader = new GLTFLoader();
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    let loaded = 0;
    const total = this.capsDb.length;

    const loadOne = (data, idx) =>
      new Promise((resolve) => {
        loader.load(
          data.modelUrl,
          (gltf) => {
            const wrapper = new THREE.Group();
            const pivot = new THREE.Group();
            const model = gltf.scene;

            const BASE_SCALE = 25.0;
            model.scale.setScalar(BASE_SCALE);
            const box = new THREE.Box3().setFromObject(model);
            const center = box.getCenter(new THREE.Vector3());
            model.position.sub(center);

            const cat = data.spec.category;
            const matRecords = [];
            model.traverse((obj) => {
              if (!obj.isMesh) return;
              obj.userData.capIndex = idx;
              this.pickMeshes.push(obj);

              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              mats.forEach((m) => {
                if (!m) return;
                if (m.map) {
                  m.map.anisotropy = maxAniso;
                  m.map.colorSpace = THREE.SRGBColorSpace;
                }
                if (m.normalMap) m.normalMap.anisotropy = maxAniso;
                if (m.roughnessMap) m.roughnessMap.anisotropy = maxAniso;

                if (cat === "crown") {
                  m.envMapIntensity = 0.88;
                  if (typeof m.metalness === "number") m.metalness = Math.min(0.42, m.metalness);
                  if (typeof m.roughness === "number") m.roughness = Math.max(0.32, m.roughness);
                  if ("clearcoat" in m) m.clearcoat = 0.35;
                } else if (cat === "water") {
                  if ("transmission" in m) m.transmission = 0.0;
                  m.transparent = false;
                  m.opacity = 1.0;
                  m.depthWrite = true;
                  m.envMapIntensity = 0.82;
                  if (typeof m.roughness === "number") m.roughness = 0.28;
                  if ("clearcoat" in m) {
                    m.clearcoat = 0.32;
                    m.clearcoatRoughness = 0.2;
                  }
                  if (data.id === "water_chunyue_pw" && m.color) {
                    m.color.setRGB(0.84, 0.86, 0.89);
                  }
                } else {
                  m.envMapIntensity = data.id.includes("zero") ? 0.94 : 0.76;
                  if (m.name && m.name.includes("TopFace")) {
                    if (typeof m.roughness === "number") m.roughness = Math.max(0.44, m.roughness);
                    if ("clearcoat" in m) m.clearcoat = 0.05;
                    m.envMapIntensity = 0.44;
                  }
                }
                if (m.emissive) {
                  matRecords.push({
                    mat: m,
                    baseEmissive: m.emissive.clone(),
                    baseIntensity: m.emissiveIntensity || 0,
                  });
                }
                m.needsUpdate = true;
              });
            });

            pivot.add(model);
            wrapper.add(pivot);

            // 今日标准盖专属柔和发光晕（正常微绿光，失败变强红光告警）
            const glowMat = new THREE.SpriteMaterial({
              map: this.glowTex,
              color: this.colStdPass.clone(),
              transparent: true,
              opacity: 0.0,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
            });
            const glowSprite = new THREE.Sprite(glowMat);
            glowSprite.scale.set(1.45, 1.45, 1);
            wrapper.add(glowSprite);

            // 今日标准盖专属极细光环标记
            const stdGeo = new THREE.RingGeometry(0.48, 0.505, 64);
            const stdMat = new THREE.MeshBasicMaterial({
              color: 0x34d399,
              transparent: true,
              opacity: 0.0,
              side: THREE.DoubleSide,
              depthWrite: false,
            });
            const stdRing = new THREE.Mesh(stdGeo, stdMat);
            stdRing.rotation.x = -Math.PI * 0.5;
            stdRing.position.set(0, -0.44, 0);
            wrapper.add(stdRing);

            this.matrixGroup.add(wrapper);

            this.items[idx] = {
              idx,
              data,
              wrapper,
              pivot,
              stdRing,
              glowSprite,
              matRecords,
              curPos: new THREE.Vector3(),
              tgtPos: new THREE.Vector3(),
              curScale: 0.01,
              tgtScale: 1.0,
              curQuat: new THREE.Quaternion(),
              tgtQuat: new THREE.Quaternion(),
            };

            loaded++;
            this.cb.onProgress?.(loaded, total);
            resolve();
          },
          undefined,
          (err) => {
            console.error("加载模型失败:", data.modelUrl, err);
            loaded++;
            this.cb.onProgress?.(loaded, total);
            resolve();
          }
        );
      });

    await Promise.all(this.capsDb.map((d, i) => loadOne(d, i)));
    this.items = this.items.filter(Boolean);
    this.computeTargets();
    for (const it of this.items) {
      it.curPos.copy(it.tgtPos);
      it.curQuat.copy(it.tgtQuat);
      it.wrapper.position.copy(it.curPos);
      it.pivot.quaternion.copy(it.curQuat);
    }
    this.cb.onReady?.();
  }

  setStandardCap(capId) {
    this.standardCapId = capId;
  }

  setAlertState(state) {
    if (state === "fail" || state === "review" || state === "pass") {
      this.alertState = state;
      this.centerVoid?.setState(state);
    }
  }

  setFilter(cat) {
    this.filterCat = cat;
    if (this.mode === "focus") this.returnToOrbit();
    this.computeTargets();
  }

  setLayout(layout) {
    if (!["ring", "dual", "sphere"].includes(layout)) return;
    this.layout = layout;
    this.guides.ring.visible = layout === "ring" && this.mode === "orbit";
    this.guides.dual.visible = layout === "dual" && this.mode === "orbit";
    this.guides.sphere.visible = layout === "sphere" && this.mode === "orbit";
    this.computeTargets();
  }

  toggleMotion() {
    this.motionEnabled = !this.motionEnabled;
    return this.motionEnabled;
  }

  computeMatrixPose(item, activeIndices, posInList) {
    const count = activeIndices.length;
    let pos;

    if (this.layout === "dual" && count >= 6) {
      // 双环浑天仪矩阵：外环逆时针，内环倾角交错顺时针
      const outerCount = Math.ceil(count * 0.62);
      const isOuter = posInList < outerCount;
      const localCount = isOuter ? outerCount : count - outerCount;
      const localPos = isOuter ? posInList : posInList - outerCount;
      const r = isOuter ? 3.95 : 2.65;
      const ang = (localPos / Math.max(1, localCount)) * Math.PI * 2 + (isOuter ? this.orbitAngle : -this.orbitAngle * 1.35);
      const raw = new THREE.Vector3(Math.cos(ang) * r, 0, Math.sin(ang) * r);
      const euler = isOuter ? new THREE.Euler(0.18, 0, 0.24) : new THREE.Euler(-0.45, 0, -0.22);
      pos = raw.applyEuler(euler);
    } else if (this.layout === "sphere" && count >= 4) {
      // 黄金螺旋球阵：环绕空旷中心形成悬浮 3D 矩阵球
      const r = 3.05;
      const t = (posInList + 0.5) / count;
      const phi = Math.acos(1 - 2 * t);
      const golden = Math.PI * (3 - Math.sqrt(5));
      const theta = golden * posInList + this.orbitAngle * 0.9;
      pos = new THREE.Vector3(
        r * Math.sin(phi) * Math.cos(theta),
        r * Math.cos(phi) * 0.85,
        r * Math.sin(phi) * Math.sin(theta)
      );
    } else {
      // 默认经典单环：标准 3D 正圆环，通过 matrixGroup 上下左右俯仰变为任意椭圆或正侧环
      const r = count === 18 ? 3.85 : count >= 8 ? 3.45 : 2.65;
      const startAngle = count === 4 ? Math.PI * 0.25 : Math.PI * 0.5;
      const ang = startAngle + (posInList / Math.max(1, count)) * Math.PI * 2 + this.orbitAngle;
      const y = Math.sin(this.selfSpinTime * 0.85 + item.idx * 0.65) * 0.08;
      pos = new THREE.Vector3(Math.cos(ang) * r, y, Math.sin(ang) * r);
    }

    // 全程持续 360° 自身旋转 + 连续 360° 空间翻转（顶面/侧齿/内垫全部展示）
    const spinSpeed = item.idx % 2 === 0 ? 1.25 : -1.12;
    const spinAngle = this.selfSpinTime * spinSpeed + item.idx * 0.55;
    const flipDir = item.idx % 3 === 1 ? -1 : 1;
    const flipSpeed = flipDir * (0.46 + (item.idx % 3) * 0.07);
    const flipAngle = this.selfSpinTime * flipSpeed + item.idx * 0.85;
    const rollOsc = Math.sin(this.selfSpinTime * 0.58 + item.idx * 1.15) * 0.28;
    this.tmpTiltQuat.setFromEuler(new THREE.Euler(flipAngle, 0, rollOsc, "XYZ"));
    this.tmpSpinQuat.setFromAxisAngle(this.yAxis, spinAngle);
    const quat = this.tmpTiltQuat.clone().multiply(this.tmpSpinQuat);
    return { pos, quat };
  }

  computeTargets() {
    const activeIndices = [];
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      if (!it || !it.data) continue;
      if (this.filterCat === "all" || it.data.spec.category === this.filterCat) {
        activeIndices.push(i);
      }
    }
    const posMap = new Map();
    activeIndices.forEach((idx, k) => posMap.set(idx, k));

    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      if (!it) continue;
      const isStd = it.data.id === this.standardCapId;

      if (this.mode === "focus") {
        if (i === this.focusedIndex) {
          it.tgtPos.set(0, 0, 0);
          it.tgtScale = 3.0;
          const focusPitch = Math.sin(this.selfSpinTime * 0.65) * 0.45;
          this.tmpTiltQuat.setFromEuler(new THREE.Euler(focusPitch, 0, 0, "XYZ"));
          this.tmpSpinQuat.setFromAxisAngle(this.yAxis, this.focusSpinAngle);
          it.tgtQuat.copy(this.tmpTiltQuat).multiply(this.tmpSpinQuat);
          it.stdRing.material.opacity = 0.0;
        } else {
          const ang = (i / Math.max(1, this.items.length)) * Math.PI * 2;
          it.tgtPos.set(Math.cos(ang) * 9.8, 0, Math.sin(ang) * 9.8);
          it.tgtScale = 0.001;
          it.stdRing.material.opacity = 0.0;
        }
      } else {
        if (posMap.has(i)) {
          const { pos, quat } = this.computeMatrixPose(it, activeIndices, posMap.get(i));
          const isHover = i === this.hoveredIndex;
          it.tgtPos.copy(pos);
          if (isHover) {
            it.tgtScale = 1.38;
          } else {
            it.tgtScale = this.filterCat === "all" ? 1.0 : 1.18;
          }
          it.tgtQuat.copy(quat);
          it.stdRing.material.opacity = isStd ? 0.55 : 0.0;
        } else {
          const ang = (i / Math.max(1, this.items.length)) * Math.PI * 2;
          it.tgtPos.set(Math.cos(ang) * 8.6, 0, Math.sin(ang) * 8.6);
          it.tgtScale = 0.001;
          it.stdRing.material.opacity = 0.0;
        }
      }
    }
  }

  focusCap(capIdx) {
    if (capIdx < 0 || capIdx >= this.items.length || !this.items[capIdx]) return;
    if (this.mode === "orbit") {
      this.savedMatrixState = {
        pitch: this.matrixPitch,
        yaw: this.matrixYaw,
        dist: this.targetCamDist,
      };
    }
    this.mode = "focus";
    this.focusedIndex = capIdx;
    this.hoveredIndex = -1;
    this.focusSpinAngle = 0;
    this.velPitch = 0;
    this.velYaw = 0;
    this.cb.onHover?.(null, 0, 0);

    this.guides.ring.visible = false;
    this.guides.dual.visible = false;
    this.guides.sphere.visible = false;

    this.controls.target.set(0, 0, 0);
    this.camera.position.set(0, 2.75, 4.15);
    this.controls.enabled = true;
    this.controls.update();
    this.computeTargets();
  }

  returnToOrbit() {
    this.mode = "orbit";
    this.focusedIndex = -1;
    this.controls.enabled = false;
    this.matrixPitch = this.savedMatrixState.pitch;
    this.matrixYaw = this.savedMatrixState.yaw;
    this.targetCamDist = this.savedMatrixState.dist;
    this.guides.ring.visible = this.layout === "ring";
    this.guides.dual.visible = this.layout === "dual";
    this.guides.sphere.visible = this.layout === "sphere";
    this.computeTargets();
  }

  resetView() {
    this.velPitch = 0;
    this.velYaw = 0;
    if (this.mode === "focus") {
      this.focusSpinAngle = 0;
      this.camera.position.set(0, 2.75, 4.15);
      this.controls.target.set(0, 0, 0);
      this.controls.update();
    } else {
      this.matrixPitch = DEFAULT_PITCH;
      this.matrixYaw = DEFAULT_YAW;
      this.orbitAngle = 0;
      this.targetCamDist = this.baseCamDist;
    }
  }

  getWorldScreenPos(wrapper) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    wrapper.getWorldPosition(this.tmpWorldPos);
    this.tmpProjVec.copy(this.tmpWorldPos).project(this.camera);
    return {
      x: rect.left + (this.tmpProjVec.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-this.tmpProjVec.y * 0.5 + 0.5) * rect.height,
    };
  }

  updateHover(clientX, clientY) {
    if (this.mode !== "orbit" || this.isDragging) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const targets = this.centerVoid?.group.visible
      ? [...this.pickMeshes, this.centerVoid.hitMesh]
      : this.pickMeshes;
    const hits = this.raycaster.intersectObjects(targets, false);
    let hitIdx = -1;
    let hitVoid = false;
    for (const h of hits) {
      if (h.object.userData.isCenterVoid) {
        hitVoid = true;
        break;
      }
      const ci = h.object.userData.capIndex;
      const it = this.items[ci];
      if (it && it.curScale > 0.25) {
        hitIdx = ci;
        break;
      }
    }
    if (hitIdx !== this.hoveredIndex || hitVoid !== this.voidHovered) {
      this.hoveredIndex = hitIdx;
      this.voidHovered = hitVoid;
      this.centerVoid?.setHovered(hitVoid);
      this.renderer.domElement.style.cursor = hitIdx >= 0 || hitVoid ? "pointer" : "grab";
    }
  }

  initEvents() {
    const dom = this.renderer.domElement;

    this._onResize = () => {
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.updateResponsiveCamDist(false);
    };
    window.addEventListener("resize", this._onResize);

    this._onPointerDown = (e) => {
      if (this.mode !== "orbit" || e.button !== 0) return;
      this.isDragging = true;
      this.dragMoved = false;
      this.velPitch = 0;
      this.velYaw = 0;
      this.lastPointer = { x: e.clientX, y: e.clientY, t: performance.now() };
      dom.style.cursor = "grabbing";
    };

    this._onPointerMove = (e) => {
      if (this.mode === "orbit" && this.isDragging) {
        const now = performance.now();
        const dx = e.clientX - this.lastPointer.x;
        const dy = e.clientY - this.lastPointer.y;
        const dtMs = Math.max(8, now - this.lastPointer.t);
        if (Math.hypot(dx, dy) > 2) this.dragMoved = true;

        // 上下拖拽改变矩阵俯仰(pitch)，左右拖拽改变矩阵方位(yaw)
        const sensitivity = 0.0056;
        const dYaw = dx * sensitivity;
        const dPitch = dy * sensitivity;
        this.matrixYaw += dYaw;
        this.matrixPitch = THREE.MathUtils.clamp(this.matrixPitch + dPitch, MIN_PITCH, MAX_PITCH);

        // 记录惯性角速度（单位：弧度/秒）
        const k = 1000 / dtMs;
        this.velYaw = THREE.MathUtils.clamp(dYaw * k, -6.5, 6.5);
        this.velPitch = THREE.MathUtils.clamp(dPitch * k, -5.0, 5.0);

        this.lastPointer = { x: e.clientX, y: e.clientY, t: now };
        this.cb.onInteract?.();
      } else {
        this.updateHover(e.clientX, e.clientY);
      }
    };

    this._onPointerUp = (e) => {
      if (this.mode !== "orbit" || !this.isDragging) return;
      const wasDrag = this.dragMoved;
      this.isDragging = false;
      dom.style.cursor = this.hoveredIndex >= 0 ? "pointer" : "grab";
      if (!wasDrag) {
        this.velPitch = 0;
        this.velYaw = 0;
        this.updateHover(e.clientX, e.clientY);
        if (this.voidHovered) {
          this.cb.onOpenCompare?.();
        } else if (this.hoveredIndex >= 0 && this.items[this.hoveredIndex]?.data) {
          this.cb.onSelect?.(this.hoveredIndex);
        }
      }
    };

    this._onPointerCancel = () => {
      this.isDragging = false;
      dom.style.cursor = "grab";
    };

    this._onPointerLeave = () => {
      if (!this.isDragging) {
        this.hoveredIndex = -1;
        this.voidHovered = false;
        this.centerVoid?.setHovered(false);
        this.cb.onHover?.(null, 0, 0);
      }
    };

    this._onWheel = (e) => {
      if (this.mode !== "orbit") return;
      e.preventDefault();
      this.targetCamDist = THREE.MathUtils.clamp(
        this.targetCamDist + e.deltaY * 0.0065,
        MIN_DIST,
        MAX_DIST
      );
      this.cb.onInteract?.();
    };

    this._onDblClick = () => {
      if (this.mode === "orbit" && this.hoveredIndex < 0) {
        this.resetView();
      }
    };

    dom.addEventListener("pointerdown", this._onPointerDown);
    window.addEventListener("pointermove", this._onPointerMove);
    window.addEventListener("pointerup", this._onPointerUp);
    window.addEventListener("pointercancel", this._onPointerCancel);
    dom.addEventListener("pointerleave", this._onPointerLeave);
    dom.addEventListener("wheel", this._onWheel, { passive: false });
    dom.addEventListener("dblclick", this._onDblClick);

    this.controls.addEventListener("start", () => {
      this.isUserOrbitingFocus = true;
    });
    this.controls.addEventListener("end", () => {
      this.isUserOrbitingFocus = false;
    });
  }

  animate = () => {
    this.rafId = requestAnimationFrame(this.animate);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.getElapsedTime();

    if (this.mode === "orbit") {
      // 拖拽释放后平滑惯性滑行（brucira/3D-radial-gallery 物理阻尼）
      if (!this.isDragging) {
        const friction = Math.exp(-dt * 4.4);
        this.matrixYaw += this.velYaw * dt;
        this.matrixPitch = THREE.MathUtils.clamp(this.matrixPitch + this.velPitch * dt, MIN_PITCH, MAX_PITCH);
        this.velYaw *= friction;
        this.velPitch *= friction;
        if (Math.abs(this.velYaw) < 0.0005) this.velYaw = 0;
        if (Math.abs(this.velPitch) < 0.0005) this.velPitch = 0;
      }

      if (this.motionEnabled) {
        // 全程持续公转不断档（悬停时柔和放缓至 55% 方便看清点击）
        const orbitMul = this.hoveredIndex >= 0 ? 0.55 : 1.0;
        this.orbitAngle += dt * 0.17 * orbitMul;
        this.selfSpinTime += dt;
      }

      // 矩阵容器平滑跟手响应上下左右倾角，居中偏下留出顶部「智能识别系统」大标题与指标条的黄金留白
      const mEase = 1 - Math.exp(-dt * 12.0);
      this.matrixGroup.position.y += (-0.42 - this.matrixGroup.position.y) * mEase;
      this.matrixGroup.rotation.x += (this.matrixPitch - this.matrixGroup.rotation.x) * mEase;
      this.matrixGroup.rotation.y += (this.matrixYaw - this.matrixGroup.rotation.y) * mEase;
      this.matrixGroup.rotation.z += (0 - this.matrixGroup.rotation.z) * mEase;

      // 滚轮缩放阻尼
      this.camDist += (this.targetCamDist - this.camDist) * (1 - Math.exp(-dt * 8.0));
      this.camera.position.set(0, 0.18, this.camDist);
      this.camera.lookAt(0, 0, 0);
    } else if (this.mode === "focus") {
      // 聚焦检视时平滑将矩阵归零，避免坐标偏移
      const mEase = 1 - Math.exp(-dt * 8.0);
      this.matrixGroup.position.y += (0 - this.matrixGroup.position.y) * mEase;
      this.matrixGroup.rotation.x += (0 - this.matrixGroup.rotation.x) * mEase;
      this.matrixGroup.rotation.y += (0 - this.matrixGroup.rotation.y) * mEase;
      this.matrixGroup.rotation.z += (0 - this.matrixGroup.rotation.z) * mEase;

      if (this.motionEnabled && !this.isUserOrbitingFocus) {
        this.focusSpinAngle += dt * 0.90;
        this.selfSpinTime += dt;
      }
      this.controls.update();
    }

    if (this.items.length > 0) {
      this.computeTargets();
      const ease = 1 - Math.exp(-dt * 6.8);
      const isFail = this.alertState === "fail";
      const isReview = this.alertState === "review";
      const stateCol = isFail ? this.colStdFail : isReview ? this.colStdReview : this.colStdPass;
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * (isFail ? 5.2 : 1.9));

      for (const it of this.items) {
        if (!it) continue;
        it.curPos.lerp(it.tgtPos, ease);
        it.curScale += (it.tgtScale - it.curScale) * ease;
        it.curQuat.slerp(it.tgtQuat, ease);

        it.wrapper.position.copy(it.curPos);
        it.wrapper.scale.setScalar(Math.max(0.0005, it.curScale));
        it.wrapper.visible = it.curScale > 0.015;
        it.pivot.quaternion.copy(it.curQuat);

        // 今日标准盖专属：正常微绿光晕，失败时变红+呼吸闪烁+轻微故障震颤！
        const isStd = it.data.id === this.standardCapId;
        const glowOn = isStd && (this.mode === "orbit" || this.focusedIndex === it.idx);
        if (glowOn && it.glowSprite) {
          it.glowSprite.material.color.lerp(stateCol, 1 - Math.exp(-dt * 6.0));
          it.stdRing.material.color.lerp(stateCol, 1 - Math.exp(-dt * 6.0));
          if (isFail) {
            const gScale = 1.68 + pulse * 0.34;
            it.glowSprite.scale.set(gScale, gScale, 1);
            it.glowSprite.material.opacity = 0.62 + pulse * 0.28;
            it.stdRing.material.opacity = this.mode === "orbit" ? 0.68 + pulse * 0.30 : 0.0;
            // 故障轻微颤动（变的像出问题）
            const amp = this.mode === "orbit" ? 0.028 * (0.45 + pulse * 0.55) : 0.008;
            it.pivot.position.set(
              Math.sin(elapsed * 37.0) * amp,
              Math.cos(elapsed * 43.0) * amp * 0.6,
              Math.sin(elapsed * 29.0) * amp * 0.5
            );
          } else {
            const gScale = 1.38 + pulse * 0.14;
            it.glowSprite.scale.set(gScale, gScale, 1);
            it.glowSprite.material.opacity = isReview ? 0.38 + pulse * 0.14 : 0.30 + pulse * 0.10;
            it.stdRing.material.opacity = this.mode === "orbit" ? 0.52 + pulse * 0.18 : 0.0;
            it.pivot.position.lerp(this.tmpWorldPos.set(0, 0, 0), ease);
          }
          // 柔和自发光提亮选中瓶盖材质，失败态直接染成警示红！
          for (const mr of it.matRecords) {
            mr.mat.emissive.lerp(stateCol, 1 - Math.exp(-dt * 6.0));
            const targetInt = isFail ? 0.36 + pulse * 0.30 : isReview ? 0.16 + pulse * 0.08 : 0.13 + pulse * 0.06;
            mr.mat.emissiveIntensity += (targetInt - mr.mat.emissiveIntensity) * (1 - Math.exp(-dt * 6.0));
          }
        } else {
          if (it.glowSprite) it.glowSprite.material.opacity *= Math.exp(-dt * 8.0);
          it.pivot.position.set(0, 0, 0);
          for (const mr of it.matRecords) {
            mr.mat.emissive.lerp(mr.baseEmissive, 1 - Math.exp(-dt * 6.0));
            mr.mat.emissiveIntensity += (mr.baseIntensity - mr.mat.emissiveIntensity) * (1 - Math.exp(-dt * 6.0));
          }
        }
      }
    }

    // 宇宙星空极慢自转 + 随鼠标拖拽轻微视差联动
    if (this.starGroup) {
      this.starGroup.rotation.y = elapsed * 0.008 + this.matrixYaw * 0.14;
      this.starGroup.rotation.x = this.matrixPitch * 0.10;
    }
    if (this.midStars) {
      this.midStars.material.opacity = 0.30 + 0.12 * Math.sin(elapsed * 1.1);
    }

    // 更新中心可点击光学空洞
    this.centerVoid?.group.position.set(0, this.matrixGroup.position.y, 0);
    this.centerVoid?.update(dt, elapsed, this.mode === "orbit", this.camera.position);

    if (this.mode === "orbit") {
      if (this.centerVoid?.group.visible) {
        const rect = this.renderer.domElement.getBoundingClientRect();
        const pt = this.getWorldScreenPos(this.centerVoid.group);
        this.centerVoid.group.getWorldPosition(this.tmpEdgePos);
        this.tmpEdgePos.y -= this.centerVoid.radius * this.centerVoid.curScale;
        this.tmpProjVec.copy(this.tmpEdgePos).project(this.camera);
        const bottomY = rect.top + (-this.tmpProjVec.y * 0.5 + 0.5) * rect.height;
        this.cb.onVoidFrame?.(true, pt.x, pt.y, bottomY, this.voidHovered, this.alertState);
      } else {
        this.cb.onVoidFrame?.(false, 0, 0, 0, false, this.alertState);
      }

      if (!this.voidHovered && this.hoveredIndex >= 0 && this.items[this.hoveredIndex]?.data) {
        const hit = this.items[this.hoveredIndex];
        const pt = this.getWorldScreenPos(hit.wrapper);
        this.cb.onHover?.(hit.data, pt.x, pt.y);
      } else {
        this.cb.onHover?.(null, 0, 0);
      }
    } else {
      this.cb.onVoidFrame?.(false, 0, 0, 0, false, this.alertState);
    }

    this.renderer.render(this.scene, this.camera);
  };

  dispose() {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener("resize", this._onResize);
    window.removeEventListener("pointermove", this._onPointerMove);
    window.removeEventListener("pointerup", this._onPointerUp);
    window.removeEventListener("pointercancel", this._onPointerCancel);
    this.controls.dispose();
    this.renderer.dispose();
    this.centerVoid?.dispose();
    this.glowTex?.dispose();
    this.ambTex?.dispose();
    if (this.envTex) this.envTex.dispose();
  }
}
