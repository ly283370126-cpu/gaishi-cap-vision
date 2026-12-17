import * as THREE from "three";

// 迷你写实 3D 地球（零外部贴图依赖，Canvas 程序化绘制蓝海/浅海/陆地生态色/雪原 + 独立云层 + GLSL 大气辉光）
// 正常态呈现真实蓝绿地球；告警失败态平滑染为警示红并扩散脉冲雷达波环。

const LAND_POLYGONS = [
  // 北美洲
  { biome: "land", pts: [[-168,66],[-162,70],[-140,70],[-124,70],[-105,68],[-92,62],[-82,63],[-76,60],[-65,58],[-55,51],[-64,45],[-70,41],[-76,35],[-81,25],[-84,29],[-90,29],[-97,26],[-97,20],[-87,21],[-84,15],[-80,8],[-84,10],[-92,15],[-105,20],[-112,24],[-117,32],[-124,40],[-125,49],[-136,56],[-148,60],[-160,56]] },
  // 格陵兰（冰雪）
  { biome: "ice", pts: [[-55,60],[-42,60],[-20,70],[-18,80],[-35,83],[-58,80],[-64,74],[-54,67]] },
  // 南美洲
  { biome: "forest", pts: [[-78,9],[-68,11],[-60,8],[-50,1],[-40,-3],[-35,-8],[-38,-16],[-42,-23],[-50,-28],[-55,-35],[-65,-42],[-68,-54],[-74,-52],[-72,-40],[-70,-28],[-72,-18],[-81,-5],[-78,2]] },
  // 欧洲
  { biome: "land", pts: [[-9,37],[-9,43],[-2,43],[0,48],[-4,51],[2,52],[8,54],[10,58],[5,62],[12,68],[22,71],[32,70],[40,66],[52,68],[60,64],[58,52],[46,46],[38,44],[28,41],[22,38],[18,40],[14,45],[8,44],[3,42],[-5,36]] },
  // 英国
  { biome: "land", pts: [[-6,50],[1,51],[1,54],[-2,58],[-6,58],[-5,54]] },
  // 非洲
  { biome: "land", pts: [[-17,15],[-12,24],[-6,35],[4,36],[12,33],[22,32],[32,31],[36,22],[42,12],[51,11],[48,4],[41,-5],[40,-16],[34,-24],[28,-33],[18,-34],[14,-22],[12,-10],[8,4],[0,5],[-8,5],[-14,10]] },
  // 马达加斯加
  { biome: "forest", pts: [[44,-25],[47,-25],[50,-14],[48,-12],[44,-18]] },
  // 欧亚主大陆（含中国/印度/东南亚）
  { biome: "land", pts: [[28,41],[40,42],[52,46],[58,52],[60,64],[72,72],[100,74],[130,72],[158,68],[172,64],[160,55],[142,54],[135,44],[128,38],[122,39],[121,31],[120,24],[114,21],[106,18],[108,10],[102,14],[98,16],[94,22],[88,22],[80,10],[77,8],[72,20],[62,25],[54,24],[48,29],[42,20],[36,28],[35,36]] },
  // 台湾与海南
  { biome: "forest", pts: [[120,22],[122,22.5],[122,25],[120.5,25]] },
  { biome: "forest", pts: [[108.5,18.2],[111,18.5],[111,20],[108.8,19.8]] },
  // 日本
  { biome: "forest", pts: [[130,31],[136,34],[141,38],[145,44],[141,44],[137,37],[131,34]] },
  // 菲律宾/婆罗洲/苏门答腊/爪哇
  { biome: "forest", pts: [[120,18],[126,14],[125,7],[121,10]] },
  { biome: "forest", pts: [[95,5],[105,-6],[106,-7],[96,2]] },
  { biome: "forest", pts: [[109,-1],[116,4],[119,1],[115,-4]] },
  { biome: "forest", pts: [[106,-6],[115,-8],[115,-9],[106,-7.5]] },
  // 澳大利亚
  { biome: "desert", pts: [[114,-22],[122,-17],[132,-12],[142,-11],[150,-22],[153,-28],[148,-38],[138,-35],[128,-32],[115,-34],[113,-27]] },
  // 新西兰
  { biome: "forest", pts: [[167,-46],[172,-41],[176,-37],[174,-43],[168,-47]] },
  // 南极洲
  { biome: "ice", pts: [[-180,-72],[-120,-74],[-60,-68],[0,-70],[60,-69],[120,-67],[180,-72],[180,-90],[-180,-90]] },
];

function drawPoly(ctx, pts, W, H) {
  ctx.beginPath();
  pts.forEach(([lon, lat], i) => {
    const x = ((lon + 180) / 360) * W;
    const y = ((90 - lat) / 180) * H;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
}

// 伪随机稳定哈希，用于地形/云层自然肌理
function hash2(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function createRealisticEarthTexture() {
  const W = 1024;
  const H = 512;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");

  // 1. 深邃蓝海渐变基底
  const oceanGrad = ctx.createLinearGradient(0, 0, 0, H);
  oceanGrad.addColorStop(0.0, "#10315a");
  oceanGrad.addColorStop(0.18, "#0b3d70");
  oceanGrad.addColorStop(0.5, "#072c58");
  oceanGrad.addColorStop(0.82, "#0b3d70");
  oceanGrad.addColorStop(1.0, "#14375d");
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(0, 0, W, H);

  // 2. 浅海大陆架柔光（沿岸青蓝）
  ctx.save();
  ctx.filter = "blur(10px)";
  ctx.fillStyle = "rgba(44, 152, 206, 0.52)";
  for (const p of LAND_POLYGONS) {
    drawPoly(ctx, p.pts, W, H);
    ctx.fill();
  }
  ctx.restore();

  // 3. 陆地分层生态着色
  for (const p of LAND_POLYGONS) {
    ctx.save();
    drawPoly(ctx, p.pts, W, H);
    if (p.biome === "ice") {
      ctx.fillStyle = "#dce6ef";
    } else if (p.biome === "desert") {
      ctx.fillStyle = "#b89563";
    } else if (p.biome === "forest") {
      ctx.fillStyle = "#2d7545";
    } else {
      ctx.fillStyle = "#3a7d4a";
    }
    ctx.fill();

    // 陆地内部细节渐变：撒哈拉/西亚/中亚沙漠与青藏高原、北方森林
    ctx.clip();
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    if (p.biome !== "ice") {
      grad.addColorStop(0.0, "rgba(218, 232, 240, 0.45)"); // 极圈雪原
      grad.addColorStop(0.18, "rgba(40, 92, 54, 0.35)");   // 寒温带针叶林
      grad.addColorStop(0.36, "rgba(186, 156, 102, 0.25)"); // 中低纬草原/荒漠带
      grad.addColorStop(0.50, "rgba(32, 102, 56, 0.42)");  // 赤道雨林
      grad.addColorStop(0.68, "rgba(176, 146, 98, 0.26)");
      grad.addColorStop(1.0, "rgba(220, 232, 242, 0.48)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      // 撒哈拉 + 阿拉伯沙漠柔斑
      const d1 = ctx.createRadialGradient(((12 + 180) / 360) * W, ((90 - 22) / 180) * H, 4, ((18 + 180) / 360) * W, ((90 - 22) / 180) * H, 88);
      d1.addColorStop(0, "rgba(202, 172, 114, 0.85)");
      d1.addColorStop(1, "rgba(202, 172, 114, 0)");
      ctx.fillStyle = d1;
      ctx.fillRect(0, 0, W, H);

      // 蒙古/西北沙漠斑
      const d2 = ctx.createRadialGradient(((92 + 180) / 360) * W, ((90 - 41) / 180) * H, 4, ((92 + 180) / 360) * W, ((90 - 41) / 180) * H, 54);
      d2.addColorStop(0, "rgba(188, 162, 112, 0.72)");
      d2.addColorStop(1, "rgba(188, 162, 112, 0)");
      ctx.fillStyle = d2;
      ctx.fillRect(0, 0, W, H);
    }

    // 细微自然噪点斑块
    for (let i = 0; i < 420; i++) {
      const rx = hash2(i, 1.3) * W;
      const ry = hash2(i, 7.9) * H;
      const rad = 2 + hash2(i, 3.1) * 14;
      ctx.fillStyle = hash2(i, 5.5) > 0.5 ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.09)";
      ctx.beginPath();
      ctx.arc(rx, ry, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 4. 海岸线极细微亮边
  ctx.strokeStyle = "rgba(148, 224, 255, 0.25)";
  ctx.lineWidth = 1.0;
  for (const p of LAND_POLYGONS) {
    drawPoly(ctx, p.pts, W, H);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createCloudTexture() {
  const W = 1024;
  const H = 512;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, W, H);

  // 热带辐合带与中纬度气旋云系（确保转到太平洋等海洋面时依然一眼认出是地球）
  for (let i = 0; i < 360; i++) {
    const x = hash2(i, 2.1) * W;
    const band = i % 3 === 0 ? 0.24 : i % 3 === 1 ? 0.50 : 0.74;
    const y = Math.min(0.92, Math.max(0.08, band + (hash2(i, 9.3) - 0.5) * 0.24)) * H;
    const rx = 22 + hash2(i, 4.4) * 86;
    const ry = 5 + hash2(i, 6.2) * 18;
    const a = 0.14 + hash2(i, 8.7) * 0.34;
    const g = ctx.createRadialGradient(x, y, 1, x, y, rx);
    g.addColorStop(0, `rgba(255, 255, 255, ${a})`);
    g.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((hash2(i, 5.1) - 0.5) * 0.35);
    ctx.scale(1, ry / rx);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 两极淡薄云盖
  const pTop = ctx.createLinearGradient(0, 0, 0, H * 0.16);
  pTop.addColorStop(0, "rgba(255,255,255,0.48)");
  pTop.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = pTop;
  ctx.fillRect(0, 0, W, H * 0.16);

  const pBot = ctx.createLinearGradient(0, H * 0.84, 0, H);
  pBot.addColorStop(0, "rgba(255,255,255,0)");
  pBot.addColorStop(1, "rgba(255,255,255,0.45)");
  ctx.fillStyle = pBot;
  ctx.fillRect(0, H * 0.84, W, H * 0.16);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createFresnelMaterial(side, power, intensity, colorHex) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uPower: { value: power },
      uIntensity: { value: intensity },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewPos = -mvPos.xyz;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uPower;
      uniform float uIntensity;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        vec3 n = normalize(vNormal);
        vec3 v = normalize(vViewPos);
        float f = pow(1.0 - max(dot(n, v), 0.0), uPower);
        gl_FragColor = vec4(uColor, f * uIntensity);
      }
    `,
    side,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
}

export class EarthGlobe {
  constructor() {
    this.group = new THREE.Group();
    this.tiltGroup = new THREE.Group();
    this.tiltGroup.rotation.z = THREE.MathUtils.degToRad(20); // 真实地轴倾角
    this.group.add(this.tiltGroup);

    this.state = "pass"; // 'pass' | 'review' | 'fail'
    this.hovered = false;
    this.curScale = 1.0;

    // 迷你珠宝级地球尺寸：半径 0.56（比初版缩小约 47%）
    this.radius = 0.56;

    this.tintPass = new THREE.Color(0xffffff);
    this.tintReview = new THREE.Color(0xfcd34d);
    this.tintFail = new THREE.Color(0xff4242);

    this.rimPass = new THREE.Color(0x60a5fa);   // 写实浅蓝地球大气层
    this.rimReview = new THREE.Color(0xf59e0b);
    this.rimFail = new THREE.Color(0xef4444);   // 异常变红告警

    this.emiPass = new THREE.Color(0x091a2e);
    this.emiReview = new THREE.Color(0x3a2404);
    this.emiFail = new THREE.Color(0x7a0d0d);

    // 1. 写实地球本体
    this.earthTex = createRealisticEarthTexture();
    this.surfaceMat = new THREE.MeshStandardMaterial({
      map: this.earthTex,
      color: this.tintPass.clone(),
      emissive: this.emiPass.clone(),
      emissiveIntensity: 0.48,
      roughness: 0.62,
      metalness: 0.08,
    });
    this.surfaceMesh = new THREE.Mesh(
      new THREE.SphereGeometry(this.radius, 64, 48),
      this.surfaceMat
    );
    // 初始精确朝向欧亚/中国/澳大利亚大陆群（Three.js SphereGeometry 经度偏移校准）
    this.surfaceMesh.rotation.y = 3.05;
    this.tiltGroup.add(this.surfaceMesh);

    // 2. 漂浮半透明白云层
    this.cloudTex = createCloudTexture();
    this.cloudMat = new THREE.MeshStandardMaterial({
      map: this.cloudTex,
      color: new THREE.Color(0xffffff),
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      roughness: 0.9,
      metalness: 0.0,
    });
    this.cloudMesh = new THREE.Mesh(
      new THREE.SphereGeometry(this.radius * 1.028, 48, 36),
      this.cloudMat
    );
    this.tiltGroup.add(this.cloudMesh);

    // 3. 大气边缘 Fresnel 辉光（正常淡蓝，失败炽红）
    this.frontRimMat = createFresnelMaterial(THREE.FrontSide, 2.8, 0.52, 0x60a5fa);
    this.group.add(new THREE.Mesh(new THREE.SphereGeometry(this.radius * 1.045, 48, 36), this.frontRimMat));

    // 4. 外层宇宙大气光晕
    this.outerHaloMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0x60a5fa) },
        uIntensity: { value: 0.36 },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewPos;
        void main() {
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vViewPos = -mvPos.xyz;
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uIntensity;
        varying vec3 vNormal;
        varying vec3 vViewPos;
        void main() {
          vec3 n = normalize(vNormal);
          vec3 v = normalize(vViewPos);
          float rim = pow(clamp(0.68 - dot(-n, v), 0.0, 1.0), 3.4);
          gl_FragColor = vec4(uColor, rim * uIntensity);
        }
      `,
      side: THREE.BackSide,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.group.add(new THREE.Mesh(new THREE.SphereGeometry(this.radius * 1.38, 48, 36), this.outerHaloMat));

    // 5. 异常红色脉冲雷达环（仅失败时扩散）
    const pulseGeo = new THREE.RingGeometry(this.radius * 1.18, this.radius * 1.23, 80);
    this.pulseMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.pulseRing = new THREE.Mesh(pulseGeo, this.pulseMat);
    this.group.add(this.pulseRing);

    // 6. 略大于迷你地球的不可见拾取球（点击更跟手）
    this.hitMesh = new THREE.Mesh(
      new THREE.SphereGeometry(this.radius * 1.24, 24, 18),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.hitMesh.userData.isEarth = true;
    this.group.add(this.hitMesh);
  }

  setState(state) {
    if (state === "fail" || state === "review" || state === "pass") {
      this.state = state;
    }
  }

  setHovered(on) {
    this.hovered = Boolean(on);
  }

  update(dt, elapsed, visible, camPos) {
    const tgtScale = visible ? (this.hovered ? 1.12 : 1.0) : 0.001;
    const ease = 1 - Math.exp(-dt * 8.0);
    this.curScale += (tgtScale - this.curScale) * ease;
    this.group.scale.setScalar(Math.max(0.0005, this.curScale));
    this.group.visible = this.curScale > 0.02;
    if (!this.group.visible) return;

    // 地球与云层差速自转，告警态加速
    const spinSpeed = this.state === "fail" ? 0.42 : 0.18;
    this.surfaceMesh.rotation.y += dt * spinSpeed;
    this.cloudMesh.rotation.y += dt * (spinSpeed * 1.32);

    const cEase = 1 - Math.exp(-dt * 5.0);
    const tgtTint = this.state === "fail" ? this.tintFail : this.state === "review" ? this.tintReview : this.tintPass;
    const tgtRim = this.state === "fail" ? this.rimFail : this.state === "review" ? this.rimReview : this.rimPass;
    const tgtEmi = this.state === "fail" ? this.emiFail : this.state === "review" ? this.emiReview : this.emiPass;

    this.surfaceMat.color.lerp(tgtTint, cEase);
    this.surfaceMat.emissive.lerp(tgtEmi, cEase);
    this.cloudMat.color.lerp(this.state === "fail" ? this.tintFail : this.tintPass, cEase);
    this.frontRimMat.uniforms.uColor.value.lerp(tgtRim, cEase);
    this.outerHaloMat.uniforms.uColor.value.lerp(tgtRim, cEase);

    if (this.state === "fail") {
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 5.0);
      this.surfaceMat.emissiveIntensity = 0.85 + pulse * 0.55;
      this.frontRimMat.uniforms.uIntensity.value = 0.78 + pulse * 0.34;
      this.outerHaloMat.uniforms.uIntensity.value = 0.62 + pulse * 0.32;
      this.cloudMat.opacity = 0.52 + pulse * 0.16;

      if (camPos) this.pulseRing.lookAt(camPos);
      const t = (elapsed * 0.78) % 1.0;
      this.pulseRing.scale.setScalar(1.0 + t * 0.72);
      this.pulseMat.opacity = (1.0 - t) * 0.62;
    } else {
      const calm = 0.5 + 0.5 * Math.sin(elapsed * 1.5);
      const hoverBoost = this.hovered ? 0.18 : 0.0;
      this.surfaceMat.emissiveIntensity = 0.44 + calm * 0.10 + hoverBoost;
      this.frontRimMat.uniforms.uIntensity.value = 0.46 + calm * 0.10 + hoverBoost;
      this.outerHaloMat.uniforms.uIntensity.value = 0.30 + calm * 0.08 + hoverBoost;
      this.cloudMat.opacity = 0.88;
      this.pulseMat.opacity = 0.0;
    }
  }

  dispose() {
    this.earthTex?.dispose();
    this.cloudTex?.dispose();
  }
}
