// ===== Hiệu ứng phản hồi (juice): hạt, vòng sóng, rung màn hình, FOV, flash, xu bay, combo, rung máy =====
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createFx({ THREE, scene, camera, W, low, TOUCH, sfx, reduced = () => false }) {
  const $ = id => document.getElementById(id);

  /* ---------------- hệ hạt (điểm tròn mềm, kích thước + độ mờ riêng) ---------------- */
  function makePS(max, additive) {
    const pos = new Float32Array(max * 3), col = new Float32Array(max * 3), vel = new Float32Array(max * 3);
    const life = new Float32Array(max), life0 = new Float32Array(max), grav = new Float32Array(max), size = new Float32Array(max);
    const grow = new Float32Array(max), drag = new Float32Array(max), bnc = new Uint8Array(max), aSize = new Float32Array(max), aAlpha = new Float32Array(max);
    for (let i = 0; i < max; i++) pos[i * 3 + 1] = -999;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(aSize, 1)); g.setAttribute('aAlpha', new THREE.BufferAttribute(aAlpha, 1));
    const m = new THREE.ShaderMaterial({
      uniforms: { uPx: W.U.uPx }, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: `attribute vec3 aCol; attribute float aSize,aAlpha; uniform float uPx; varying vec3 vC; varying float vA;
        void main(){ vC=aCol; vA=aAlpha; vec4 mv=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*mv; gl_PointSize=clamp(aSize*uPx/max(-mv.z,.1),1.,120.); }`,
      fragmentShader: additive
        ? `varying vec3 vC; varying float vA; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,.0,d); gl_FragColor=vec4(vC*a*a*vA,1.); }`
        : `varying vec3 vC; varying float vA; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,.5,d)*vA; if(a<.01) discard; gl_FragColor=vec4(vC,a); }`,
    });
    const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = additive ? 5 : 4; scene.add(pts);
    let head = 0;
    function spawn(x, y, z, vx, vy, vz, r, gg, b, lf, gr = 9, sz = .06, gw = 0, dr = 0, bo = 0) {
      const k = head; head = (head + 1) % max; const k3 = k * 3;
      pos[k3] = x; pos[k3 + 1] = y; pos[k3 + 2] = z; vel[k3] = vx; vel[k3 + 1] = vy; vel[k3 + 2] = vz;
      col[k3] = r; col[k3 + 1] = gg; col[k3 + 2] = b; life[k] = life0[k] = lf; grav[k] = gr; size[k] = sz; grow[k] = gw; drag[k] = dr; bnc[k] = bo;
    }
    function update(dt) {
      for (let i = 0; i < max; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt; const k = i * 3;
        if (life[i] <= 0) { pos[k + 1] = -999; aAlpha[i] = 0; continue; }
        vel[k + 1] -= grav[i] * dt;
        if (drag[i]) { const d = Math.max(0, 1 - drag[i] * dt); vel[k] *= d; vel[k + 1] *= d; vel[k + 2] *= d; }
        pos[k] += vel[k] * dt; pos[k + 1] += vel[k + 1] * dt; pos[k + 2] += vel[k + 2] * dt;
        if (pos[k + 1] < 0.02 && grav[i] > 0) {
          if (bnc[i] && vel[k + 1] < -0.6) { pos[k + 1] = .02; vel[k + 1] *= -.32; vel[k] *= .55; vel[k + 2] *= .55; if (life[i] > .5) life[i] = .5; }
          else { life[i] = 0; pos[k + 1] = -999; aAlpha[i] = 0; continue; }
        }
        size[i] += grow[i] * dt; aSize[i] = size[i];
        aAlpha[i] = Math.min(1, life[i] / (life0[i] * .5)) * Math.min(1, (life0[i] - life[i]) / .04 + .2);
      }
      const A = g.attributes; A.position.needsUpdate = A.aCol.needsUpdate = A.aSize.needsUpdate = A.aAlpha.needsUpdate = true;
    }
    return { spawn, update };
  }
  const ps = makePS(low ? 1000 : 2200, false), pa = makePS(low ? 500 : 1100, true);

  /* ---------------- vòng sóng trên mặt đất ---------------- */
  const ringGeo = new THREE.RingGeometry(.86, 1, 56).rotateX(-Math.PI / 2);
  const rings = Array.from({ length: 12 }, () => {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }));
    m.visible = false; m.renderOrder = 3; scene.add(m); return { m, t: 0, life: 1, r0: .2, r1: 1 };
  });
  let ringHead = 0;
  function ring(x, z, r1, life = .5, color = 0xffffff, r0 = .15) {
    const r = rings[ringHead]; ringHead = (ringHead + 1) % rings.length;
    r.t = 0; r.life = life; r.r0 = r0; r.r1 = r1; r.m.material.color.setHex(color); r.m.position.set(x, .045, z); r.m.visible = true;
  }

  /* ---------------- rung màn hình / FOV / flash / quang sai ---------------- */
  let trauma = 0, punchV = 0, flashV = 0, aberV = 0, fovCur = 72, sprintS = 0, tt = 0, vacS = 0;
  const shake = { rx: 0, ry: 0, rz: 0, py: 0 };
  const addTrauma = a => { if (!reduced()) trauma = Math.min(1, trauma + a); };
  const punch = d => { if (!reduced()) punchV = clamp(punchV + d, -8, 8); };
  const flash = a => { if (!reduced()) flashV = Math.min(.55, flashV + a); };
  const aber = a => { if (!reduced()) aberV = Math.min(.02, aberV + a); };
  function buzz(p) { if (TOUCH && navigator.vibrate) { try { navigator.vibrate(p); } catch (e) { /* bỏ qua */ } } }

  /* ---------------- combo ---------------- */
  const combo = { n: 0, t: 0 };
  function comboHit() {
    combo.n++; combo.t = 1.5;
    const el = $('combo');
    if (combo.n >= 2) {
      el.textContent = 'x' + combo.n; el.className = 'show c' + Math.min(4, Math.floor(combo.n / 5));
      el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
    }
    if (combo.n % 5 === 0) { sfx.chime(combo.n / 5); flash(.12); punch(2); addTrauma(.15); buzz([15, 25, 30]); sparkle(camera.position.x, 1.2, camera.position.z, 18, true); }
    return combo.n;
  }

  /* ---------------- tiện ích hạt ---------------- */
  const GRASS = [[.28, .5, .1], [.35, .58, .14], [.5, .6, .18], [.22, .42, .08]];
  const DIRT = [[.32, .22, .13], [.24, .16, .1], [.4, .3, .2]];
  function peelBurst(x, z, size, got, cmb) {
    const n = Math.min(low ? 22 : 40, 9 + (got / 5 | 0)), px = camera.position.x, pz = camera.position.z;
    let tx = px - x, tz = pz - z; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    for (let i = 0; i < n; i++) {                       // mảnh cỏ văng lên, hơi hướng về phía người chơi
      const a = rnd(0, 6.283), sp = rnd(.8, 3.2) * (1 + size * .7), c = GRASS[(Math.random() * GRASS.length) | 0], v = rnd(.85, 1.15);
      ps.spawn(x + rnd(-.5, .5) * size, .07, z + rnd(-.5, .5) * size, Math.cos(a) * sp + tx * 1.2, rnd(2.6, 5.8), Math.sin(a) * sp + tz * 1.2, c[0] * v, c[1] * v, c[2] * v, rnd(.7, 1.3), 9, rnd(.04, .085), 0, .3, 1);
    }
    for (let i = 0; i < (n >> 1); i++) {                // cục đất
      const a = rnd(0, 6.283), sp = rnd(.6, 2.4), c = DIRT[(Math.random() * DIRT.length) | 0];
      ps.spawn(x + rnd(-.4, .4) * size, .05, z + rnd(-.4, .4) * size, Math.cos(a) * sp, rnd(1.8, 4.2), Math.sin(a) * sp, c[0], c[1], c[2], rnd(.6, 1.1), 15, rnd(.05, .1), 0, .1, 1);
    }
    dust(x, z, 2 + Math.min(4, size * 3 | 0), size);
    ring(x, z, size * 1.6 + .5, .42, 0xfff4c8, size * .4);
    if (cmb >= 3) sparkle(x, .3, z, Math.min(14, cmb), false);
  }
  function crumbs(x, z, size) {
    for (let i = 0; i < 2; i++) {
      const c = Math.random() < .6 ? GRASS[(Math.random() * 4) | 0] : DIRT[(Math.random() * 3) | 0];
      ps.spawn(x + rnd(-.5, .5) * size, .06, z + rnd(-.5, .5) * size, rnd(-1, 1), rnd(1.2, 2.8), rnd(-1, 1), c[0], c[1], c[2], rnd(.4, .7), 9, rnd(.035, .06), 0, .2, 1);
    }
  }
  function dust(x, z, n, spread = .5, y = .12, k = 1) {
    for (let i = 0; i < n; i++) {
      const a = rnd(0, 6.283), sp = rnd(.3, 1.1) * k;
      ps.spawn(x + rnd(-1, 1) * spread * .4, y, z + rnd(-1, 1) * spread * .4, Math.cos(a) * sp, rnd(.3, .9), Math.sin(a) * sp, .62, .56, .44, rnd(.5, .9), 0, rnd(.16, .26), rnd(.5, .9), 1.6, 0);
    }
  }
  function sparkle(x, y, z, n, big) {
    for (let i = 0; i < n; i++) {
      const a = rnd(0, 6.283), sp = rnd(.8, big ? 4 : 2.4);
      pa.spawn(x + rnd(-.3, .3), y + rnd(0, .4), z + rnd(-.3, .3), Math.cos(a) * sp, rnd(.8, 3.5), Math.sin(a) * sp, 1, rnd(.7, .9), rnd(.2, .45), rnd(.5, 1.0), 4, rnd(.05, .1), -.03, .8, 0);
    }
  }
  function coinBurst(x, y, z, n) {
    for (let i = 0; i < n; i++) {
      const a = rnd(0, 6.283), sp = rnd(.8, 3);
      pa.spawn(x, y, z, Math.cos(a) * sp, rnd(2.5, 5.5), Math.sin(a) * sp, 1, rnd(.78, .9), rnd(.15, .35), rnd(.7, 1.3), 10, rnd(.07, .13), 0, .2, 1);
    }
  }
  function suck(cx, cz, r) {
    for (let i = 0; i < (low ? 5 : 10); i++) {
      const a = rnd(0, 6.283), d = r * rnd(.55, 1), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      const sp = rnd(4, 7), tx = -Math.sin(a) * 2.4;
      pa.spawn(x, rnd(.1, .9), z, -Math.cos(a) * sp + tx, rnd(.8, 2.2), -Math.sin(a) * sp + Math.cos(a) * 2.4, .5, .85, 1, rnd(.3, .5), 0, rnd(.05, .09), 0, .3, 0);
    }
    for (let i = 0; i < (low ? 3 : 6); i++) {
      const a = rnd(0, 6.283), d = r * rnd(0, 1);
      ps.spawn(cx + Math.cos(a) * d, .08, cz + Math.sin(a) * d, -Math.cos(a) * 3.5, rnd(2.5, 5), -Math.sin(a) * 3.5, .3, .52, .12, rnd(.4, .7), 3, rnd(.04, .08), 0, 0, 0);
    }
  }
  function steps(x, z, running) { dust(x, z, running ? 3 : 1, .3, .06, running ? 1.2 : .6); }

  /* ---------------- DOM: xu bay vào HUD, confetti, pop ---------------- */
  function pop(el, cls = 'pop') { if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
  function moneyTarget() { const r = $('money').getBoundingClientRect(); return { x: r.left + Math.min(40, r.width / 2), y: r.top + r.height / 2 }; }
  function coinsFly(sx, sy, n, onLand) {
    const host = $('floats'), t = moneyTarget();
    for (let i = 0; i < n; i++) {
      const c = document.createElement('i'); c.className = 'coin'; c.textContent = '🪙'; host.appendChild(c);
      const mx = sx + rnd(-90, 90), my = sy - rnd(60, 150), dur = 650 + Math.random() * 350;
      const a = c.animate([
        { transform: `translate(${sx}px,${sy}px) translate(-50%,-50%) scale(.5)`, opacity: 1 },
        { transform: `translate(${mx}px,${my}px) translate(-50%,-50%) scale(1.1)`, opacity: 1, offset: .38 },
        { transform: `translate(${t.x}px,${t.y}px) translate(-50%,-50%) scale(.55)`, opacity: .9 },
      ], { duration: dur, delay: i * 38, easing: 'cubic-bezier(.35,.1,.3,1)', fill: 'both' });
      a.onfinish = () => { c.remove(); if (onLand) onLand(i, n); };
    }
  }
  function confetti(x, y, n = 18) {
    if (reduced()) n = 6;
    const host = $('fxTop'), cols = ['#ffd24a', '#7fe05a', '#5ac8ff', '#ff7a6a', '#fff'];
    for (let i = 0; i < n; i++) {
      const c = document.createElement('i'); c.className = 'cf'; c.style.background = cols[i % cols.length]; host.appendChild(c);
      const a = rnd(0, 6.283), d = rnd(50, 150);
      const an = c.animate([
        { transform: `translate(${x}px,${y}px) translate(-50%,-50%) rotate(0) scale(1)`, opacity: 1 },
        { transform: `translate(${x + Math.cos(a) * d}px,${y + Math.sin(a) * d - 40}px) translate(-50%,-50%) rotate(${rnd(-540, 540)}deg) scale(1)`, opacity: 1, offset: .55 },
        { transform: `translate(${x + Math.cos(a) * d * 1.15}px,${y + Math.sin(a) * d + 60}px) translate(-50%,-50%) rotate(${rnd(-720, 720)}deg) scale(.6)`, opacity: 0 },
      ], { duration: rnd(650, 1000), easing: 'cubic-bezier(.2,.6,.4,1)', fill: 'both' });
      an.onfinish = () => c.remove();
    }
  }
  function deltaText(txt, cls, el) {
    const m = el || $('money'), d = document.createElement('span'); d.className = 'delta ' + cls; d.textContent = txt; m.appendChild(d); setTimeout(() => d.remove(), 1300);
  }
  function crossHit() { pop($('cross'), 'hit'); }

  /* ---------------- cập nhật mỗi khung ---------------- */
  // ctx: { sprint:0/1, vac:bool, dt }
  function update(dt, ctx) {
    tt += dt;
    ps.update(dt); pa.update(dt);
    for (const r of rings) {
      if (!r.m.visible) continue;
      r.t += dt; const k = r.t / r.life;
      if (k >= 1) { r.m.visible = false; continue; }
      const e = 1 - (1 - k) * (1 - k), s = r.r0 + (r.r1 - r.r0) * e;
      r.m.scale.set(s, 1, s); r.m.material.opacity = (1 - k) * .75;
    }
    trauma = Math.max(0, trauma - dt * 1.5);
    const sh = trauma * trauma;
    shake.rx = (Math.sin(tt * 37) + Math.sin(tt * 61 + 1.3)) * .5 * .045 * sh;
    shake.ry = (Math.sin(tt * 43 + .7) + Math.sin(tt * 57 + 2.1)) * .5 * .045 * sh;
    shake.rz = (Math.sin(tt * 29 + 2) + Math.sin(tt * 71)) * .5 * .06 * sh;
    shake.py = Math.sin(tt * 53) * .035 * sh;
    punchV *= Math.exp(-dt * 8); flashV *= Math.exp(-dt * 5); aberV *= Math.exp(-dt * 6);
    const rm = reduced();
    sprintS += ((rm ? 0 : ctx.sprint) - sprintS) * Math.min(1, dt * 5); vacS += ((ctx.vac && !rm ? 1 : 0) - vacS) * Math.min(1, dt * 8);
    const target = 72 + sprintS * 6 + punchV - vacS * 3.5;
    fovCur += (target - fovCur) * Math.min(1, dt * 14);
    if (Math.abs(camera.fov - fovCur) > .02) { camera.fov = fovCur; camera.updateProjectionMatrix(); }
    const PU = W.PU;
    PU.uFlash.value = flashV; PU.uAber.value = aberV + sh * .006 + vacS * .002; PU.uBlur.value = sprintS * .22 + vacS * .18;
    if (combo.n) { combo.t -= dt; if (combo.t <= 0) { combo.n = 0; $('combo').className = ''; } }
  }
  function reset() { trauma = punchV = flashV = aberV = sprintS = vacS = 0; combo.n = 0; $('combo').className = ''; const PU = W.PU; PU.uFlash.value = 0; PU.uAber.value = 0; PU.uBlur.value = 0; camera.fov = 72; fovCur = 72; camera.updateProjectionMatrix(); }

  return { ps, pa, ring, addTrauma, punch, flash, aber, buzz, shake, combo, comboHit, peelBurst, crumbs, dust, sparkle, coinBurst, suck, steps, pop, coinsFly, confetti, deltaText, crossHit, update, reset, moneyTarget };
}
