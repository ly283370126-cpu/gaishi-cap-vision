import * as THREE from "three";

// 中心可点击光学空洞（Apple Pro 级极简暗场孔径）
// 无地球/无球体：仅以纯黑深邃圆形空洞 + 精密抗锯齿金属钛银细环 + 极克制光学微光界定可点击入口。
// 正常态呈现冷冽钛银微光，悬停时平滑微扩提亮，异常失败态转为苹果红告警并扩散细脉冲环。

export class CenterVoid {
  constructor() {
    this.group = new THREE.Group();
    this.billboard = new THREE.Group();
    this.group.add(this.billboard);

    this.state = "pass"; // 'pass' | 'review' | 'fail'
    this.hovered = false;
    this.curScale = 1.0;
    this.hoverAmt = 0.0;

    // 空洞半径（与 18 款瓶盖内圈留白比例精准匹配，形成视觉呼吸中心）
    this.radius = 0.96;

    this.colPass = new THREE.Color(0xe5e7eb);   // 苹果钛银白
    this.colReview = new THREE.Color(0xff9f0a); // Apple 琥珀
    this.colFail = new THREE.Color(0xff453a);   // Apple 警示红

    this.haloPass = new THREE.Color(0xd1d5db);
    this.haloReview = new THREE.Color(0xff9f0a);
    this.haloFail = new THREE.Color(0xff453a);

    // 1. 纯黑空洞主体 + 精密 Shader 光学边缘环（单面抗锯齿程序化绘制，边缘如精密铣削般锐利）
    this.apertureMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uHover: { value: 0 },
        uFail: { value: 0 },
        uRingColor: { value: this.colPass.clone() },
        uHaloColor: { value: this.haloPass.clone() },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uHover;
        uniform float uFail;
        uniform vec3 uRingColor;
        uniform vec3 uHaloColor;
        varying vec2 vUv;

        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          float ang = atan(p.y, p.x);

          // 空洞边界位于半径 0.62 处（保留外围柔光溢出空间）
          float edge = 0.62;

          // 内部深邃纯黑空洞（略带极微弱内凹暗场质感，完整遮挡背后星点形成真实“空洞”）
          float insideMask = 1.0 - smoothstep(edge - 0.012, edge + 0.004, r);
          // 内壁极微弱暗影渐层，强化光学孔径纵深
          float innerRimShadow = smoothstep(edge - 0.14, edge - 0.006, r) * insideMask;
          vec3 voidCore = mix(vec3(0.002, 0.002, 0.004), vec3(0.018, 0.020, 0.024), innerRimShadow * 0.55);

          // 精密 1px 级别主金属发丝环（顶部与右下带细腻苹果金属高光流转）
          float ringDist = abs(r - edge);
          float crispRing = 1.0 - smoothstep(0.0035, 0.0115, ringDist);

          // 极细柔和的高光方向调制（模拟顶部棚拍软箱与底部反光）
          float sweep = 0.66 + 0.34 * sin(ang - 0.95 + uTime * 0.22);
          float secondarySweep = 0.5 + 0.5 * cos(ang * 2.0 - 1.2);
          float rimSpec = mix(sweep, 0.85 + 0.15 * secondarySweep, uHover * 0.65);

          // 内侧极克制微光渗入（仅在边界内 2% 处）
          float innerGlow = exp(-max(edge - r, 0.0) * 18.0) * step(r, edge) * (0.09 + 0.10 * uHover + 0.18 * uFail);

          // 外侧苹果级光学羽化晕（克制不泛滥）
          float outerDist = max(r - edge, 0.0);
          float outerHalo = exp(-outerDist * 9.5) * step(edge, r) * (0.20 + 0.22 * uHover + 0.32 * uFail);
          float softBloom = exp(-outerDist * 4.2) * step(edge, r) * (0.045 + 0.06 * uHover + 0.12 * uFail);

          // 极细外辅助刻度微环（悬停时浮现，增加精密仪器感）
          float auxRing = (1.0 - smoothstep(0.002, 0.007, abs(r - (edge + 0.075)))) * (0.06 + 0.20 * uHover);

          // 合成颜色与透明度
          float ringStrength = crispRing * (0.76 + 0.24 * uHover) * rimSpec;
          vec3 col = voidCore * insideMask;
          col += uRingColor * ringStrength;
          col += uHaloColor * (innerGlow + outerHalo * (0.65 + 0.35 * sweep) + softBloom + auxRing);

          float alpha = clamp(insideMask * 0.96 + ringStrength + outerHalo + softBloom + auxRing, 0.0, 1.0);
          if (alpha < 0.003) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const planeSize = this.radius * 3.2;
    this.apertureMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(planeSize, planeSize),
      this.apertureMat
    );
    this.billboard.add(this.apertureMesh);

    // 2. 异常告警扩散脉冲环（仅失败态显现，克制纤细）
    const pulseGeo = new THREE.RingGeometry(this.radius * 0.99, this.radius * 1.018, 96);
    this.pulseMat = new THREE.MeshBasicMaterial({
      color: 0xff453a,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.pulseRing = new THREE.Mesh(pulseGeo, this.pulseMat);
    this.pulseRing.position.z = 0.01;
    this.billboard.add(this.pulseRing);

    // 3. 精准圆形不可见拾取区域（覆盖空洞及外缘，点击非常跟手）
    this.hitMesh = new THREE.Mesh(
      new THREE.CircleGeometry(this.radius * 1.06, 48),
      new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide })
    );
    this.hitMesh.userData.isCenterVoid = true;
    this.billboard.add(this.hitMesh);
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
    const tgtScale = visible ? (this.hovered ? 1.055 : 1.0) : 0.001;
    const ease = 1 - Math.exp(-dt * 9.0);
    this.curScale += (tgtScale - this.curScale) * ease;
    this.group.scale.setScalar(Math.max(0.0005, this.curScale));
    this.group.visible = this.curScale > 0.02;
    if (!this.group.visible) return;

    // 始终正对相机，确保无论如何拖拽俯仰旋转瓶盖环，中心空洞永远是规整锐利的精密圆孔
    if (camPos) {
      this.billboard.lookAt(camPos);
    }

    const tgtHover = this.hovered ? 1.0 : 0.0;
    this.hoverAmt += (tgtHover - this.hoverAmt) * (1 - Math.exp(-dt * 10.0));

    const cEase = 1 - Math.exp(-dt * 6.0);
    const tgtRing = this.state === "fail" ? this.colFail : this.state === "review" ? this.colReview : this.colPass;
    const tgtHalo = this.state === "fail" ? this.haloFail : this.state === "review" ? this.haloReview : this.haloPass;
    const tgtFail = this.state === "fail" ? 1.0 : 0.0;

    this.apertureMat.uniforms.uTime.value = elapsed;
    this.apertureMat.uniforms.uHover.value = this.hoverAmt;
    this.apertureMat.uniforms.uFail.value += (tgtFail - this.apertureMat.uniforms.uFail.value) * cEase;
    this.apertureMat.uniforms.uRingColor.value.lerp(tgtRing, cEase);
    this.apertureMat.uniforms.uHaloColor.value.lerp(tgtHalo, cEase);

    if (this.state === "fail") {
      const t = (elapsed * 0.68) % 1.0;
      const smooth = 1.0 - Math.pow(1.0 - t, 2.0);
      this.pulseRing.scale.setScalar(1.0 + smooth * 0.52);
      this.pulseMat.opacity = (1.0 - t) * 0.52;
    } else {
      this.pulseMat.opacity *= Math.exp(-dt * 8.0);
    }
  }

  dispose() {
    this.apertureMesh.geometry.dispose();
    this.apertureMat.dispose();
    this.pulseRing.geometry.dispose();
    this.pulseMat.dispose();
    this.hitMesh.geometry.dispose();
    this.hitMesh.material.dispose();
  }
}
