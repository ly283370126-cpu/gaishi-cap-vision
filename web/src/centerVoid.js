import * as THREE from "three";

// 极迷你可点击光学空洞（Apple Pro 精密微孔孔径）
// 尺寸极致克制（半径 0.34），无地球、无多余文字遮挡；
// 纯黑深邃微孔 + 精密高光微环 + 悬停微扩与优雅呼吸光晕，点击直达对比库。

export class CenterVoid {
  constructor() {
    this.group = new THREE.Group();
    this.billboard = new THREE.Group();
    this.group.add(this.billboard);

    this.state = "pass"; // 'pass' | 'review' | 'fail'
    this.hovered = false;
    this.curScale = 1.0;
    this.hoverAmt = 0.0;

    // 极致小巧的光学空洞半径（仅约原尺寸 1/3，为双环 18 款瓶盖留出最大呼吸空间）
    this.radius = 0.34;

    this.colPass = new THREE.Color(0xf1f5f9);   // 冰银白高光
    this.colReview = new THREE.Color(0xff9f0a); // Apple 琥珀
    this.colFail = new THREE.Color(0xff453a);   // Apple 警示红

    this.haloPass = new THREE.Color(0xcbd5e1);
    this.haloReview = new THREE.Color(0xff9f0a);
    this.haloFail = new THREE.Color(0xff453a);

    // 1. 精密微孔 Shader：纯黑内孔 + 刀锋级镜面金属微环 + 克制光学折射柔晕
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

          // 空洞半径位于 UV 0.44 处，预留更细腻的外侧折射柔光空间
          float edge = 0.44;

          // 纯黑深邃孔洞本体（微弱镜面内壁倒角感）
          float insideMask = 1.0 - smoothstep(edge - 0.018, edge + 0.005, r);
          float innerBevel = smoothstep(edge - 0.13, edge - 0.008, r) * insideMask;
          vec3 voidCore = mix(vec3(0.002, 0.003, 0.005), vec3(0.025, 0.030, 0.038), innerBevel * 0.55);

          // 精密极细高光圆环（带缓缓旋转的棚拍高光折射）
          float ringDist = abs(r - edge);
          float crispRing = 1.0 - smoothstep(0.005, 0.017, ringDist);
          float sweep = 0.62 + 0.38 * sin(ang - 1.05 + uTime * 0.38);
          float glint = pow(max(0.0, sin(ang + 0.85 - uTime * 0.25)), 6.0) * 0.45;
          float rimSpec = mix(sweep + glint, 0.92 + 0.20 * glint, uHover * 0.7);

          // 极细外层悬停刻度光圈（悬停或告警时显现）
          float outerTick = (1.0 - smoothstep(0.003, 0.011, abs(r - (edge + 0.13)))) * (0.04 + 0.30 * uHover + 0.22 * uFail);

          // 内外克制光学柔晕
          float innerGlow = exp(-max(edge - r, 0.0) * 16.0) * step(r, edge) * (0.08 + 0.12 * uHover + 0.20 * uFail);
          float outerDist = max(r - edge, 0.0);
          float outerHalo = exp(-outerDist * 8.0) * step(edge, r) * (0.22 + 0.28 * uHover + 0.38 * uFail);
          float softBloom = exp(-outerDist * 3.6) * step(edge, r) * (0.05 + 0.08 * uHover + 0.14 * uFail);

          float ringStrength = crispRing * (0.80 + 0.26 * uHover) * rimSpec;
          vec3 col = voidCore * insideMask;
          col += uRingColor * ringStrength;
          col += uHaloColor * (innerGlow + outerHalo * (0.68 + 0.32 * sweep) + softBloom + outerTick);

          float alpha = clamp(insideMask * 0.98 + ringStrength + outerHalo + softBloom + outerTick, 0.0, 1.0);
          if (alpha < 0.003) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const planeSize = this.radius * 4.55;
    this.apertureMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(planeSize, planeSize),
      this.apertureMat
    );
    this.billboard.add(this.apertureMesh);

    // 2. 异常告警扩散脉冲环（纤细克制）
    const pulseGeo = new THREE.RingGeometry(this.radius * 0.98, this.radius * 1.03, 80);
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

    // 3. 适度宽容的隐形点击热区（视觉极致小巧，但鼠标依然好点不费力）
    this.hitMesh = new THREE.Mesh(
      new THREE.CircleGeometry(this.radius * 1.48, 40),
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
    const tgtScale = visible ? (this.hovered ? 1.14 : 1.0) : 0.001;
    const ease = 1 - Math.exp(-dt * 9.5);
    this.curScale += (tgtScale - this.curScale) * ease;
    this.group.scale.setScalar(Math.max(0.0005, this.curScale));
    this.group.visible = this.curScale > 0.02;
    if (!this.group.visible) return;

    if (camPos) {
      this.billboard.lookAt(camPos);
    }

    const tgtHover = this.hovered ? 1.0 : 0.0;
    this.hoverAmt += (tgtHover - this.hoverAmt) * (1 - Math.exp(-dt * 11.0));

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
      const t = (elapsed * 0.72) % 1.0;
      const smooth = 1.0 - Math.pow(1.0 - t, 2.0);
      this.pulseRing.scale.setScalar(1.0 + smooth * 0.95);
      this.pulseMat.opacity = (1.0 - t) * 0.62;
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
