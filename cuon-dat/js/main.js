// ===== CUỘN ĐẤT (web) — gameplay, UI, điều khiển =====
import { createWorld, BOXES, HUT, groundY } from './world.js';
import { WORLD, CELL, N, CELL_AREA, PRICE, EARTH, UPG, TOOL_INFO, stats, fmtMoney, fmtArea } from './config.js';
import { audioInit, sfx, setMuted, setVolume, isMuted, setNight } from './audio.js';
import { createFx } from './fx.js';
import { createHandKit } from './hand.js';

const $ = id => document.getElementById(id);
const Q = new URLSearchParams(location.search);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TOUCH = Q.get('touch') === '1' || (Q.get('touch') !== '0' && (matchMedia('(pointer:coarse)').matches || (navigator.maxTouchPoints > 1 && /Mac|iPhone|iPad/.test(navigator.userAgent))));
if (TOUCH) document.body.classList.add('touch');
/* ---- cài đặt người chơi (lưu riêng, không bị xóa khi "Xóa tiến trình") ---- */
const SET_KEY = 'peel-the-earth-settings-v1';
const SETTINGS = { vol: 80, sens: 100, invertY: false, reduceMotion: matchMedia('(prefers-reduced-motion: reduce)').matches, quality: 'auto', muted: false };
try {
  const d = JSON.parse(localStorage.getItem(SET_KEY) || '{}') || {};
  if (Number.isFinite(+d.vol)) SETTINGS.vol = clamp(Math.round(+d.vol), 0, 100);
  if (Number.isFinite(+d.sens)) SETTINGS.sens = clamp(Math.round(+d.sens), 40, 200);
  if (typeof d.invertY === 'boolean') SETTINGS.invertY = d.invertY;
  if (typeof d.reduceMotion === 'boolean') SETTINGS.reduceMotion = d.reduceMotion;
  if (typeof d.muted === 'boolean') SETTINGS.muted = d.muted;
  if (['auto', 'low', 'high'].includes(d.quality)) SETTINGS.quality = d.quality;
} catch (e) { /* dùng mặc định */ }
const saveSettings = () => { try { localStorage.setItem(SET_KEY, JSON.stringify(SETTINGS)); } catch (e) { /* bỏ qua */ } };
const qual = Q.get('q') || (SETTINGS.quality !== 'auto' ? SETTINGS.quality : (TOUCH ? 'low' : 'high'));
const low = qual === 'low';
const W = createWorld({ low, grassCount: low ? 70000 : 190000, GR: low ? 16 : 22, dpr: Math.min(devicePixelRatio || 1, low ? 1.25 : 1.5), aa: !low });
const { THREE, scene, camera, mask, maskTex, U } = W;
const canvas = $('gl');
const FX = createFx({ THREE, scene, camera, W, low, TOUCH, sfx, reduced: () => SETTINGS.reduceMotion });
setVolume(SETTINGS.vol / 100); setMuted(SETTINGS.muted);
W.setScale(low ? 0.85 : 1);
const lookQ = { x: 0, y: 0 };            // phần kéo nhìn (cảm ứng) chờ được làm mượt
const deny = () => { sfx.deny(); FX.addTrauma(.07); FX.aber(.004); FX.buzz(30); };

/* =================== trạng thái =================== */
const SAVE_KEY = 'peel-the-earth-web-v1';
const DAY_LEN = 300;                       // giây / ngày
const S = { money: 0, lv: {}, bagCells: 0, carriedCells: 0, totalCells: 0, tod: 0.32, day: 1, robots: [], won: false };
let ST = stats(S.lv);
const P = { x: 0, z: 5.5, yaw: 0, pitch: -0.32, vy: 0, jy: 0, gy: 0, bob: 0, stepT: 0, vx: 0, vz: 0, dip: 0, sprint: 0 };
let mode = 'menu';                         // menu | play | ui
let slot = 'scrape';
const inp = { l: false, run: false, mx: 0, mz: 0 };
const keys = {};
let clearedCells = 0;

const cellOf = v => Math.floor((v + WORLD / 2) / CELL);
const cellC = i => (i + 0.5) * CELL - WORLD / 2;

/* ---- khu dọn sẵn quanh chòi ---- */
for (let j = cellOf(-7); j <= cellOf(2); j++) for (let i = cellOf(-7); i <= cellOf(7); i++) { mask[j * N + i] = 3; clearedCells++; }

/* =================== cuộn cỏ =================== */
const CAND = new Int32Array(700000);
const dirty = { i0: N, i1: -1, j0: N, j1: -1 };
const pend = { i0: N, i1: -1, j0: N, j1: -1 };
let maskDirty = false, maskUploadT = 0;
const ex = (b, i, j) => { if (i < b.i0) b.i0 = i; if (i > b.i1) b.i1 = i; if (j < b.j0) b.j0 = j; if (j > b.j1) b.j1 = j; };

function peelCells(i0, j0, i1, j1, test, budget, keyFn) {
  if (budget <= 0) return 0;
  i0 = Math.max(0, i0); j0 = Math.max(0, j0); i1 = Math.min(N - 1, i1); j1 = Math.min(N - 1, j1);
  let n = 0;
  for (let j = j0; j <= j1; j++) { const row = j * N; for (let i = i0; i <= i1; i++) { if (mask[row + i] !== 0) continue; if (test && !test(i, j)) continue; if (n < CAND.length) CAND[n++] = row + i; } }
  if (!n) return 0;
  const take = Math.min(n, budget);
  let list = null;
  if (n > take) { list = Array.from(CAND.subarray(0, n)); if (keyFn) list.sort((a, b) => keyFn(a) - keyFn(b)); }
  for (let k = 0; k < take; k++) { const id = list ? list[k] : CAND[k]; mask[id] = 1; const i = id % N, j = (id / N) | 0; ex(pend, i, j); }
  maskDirty = true; S.totalCells += take; return take;
}
function countFree(i0, j0, i1, j1) {
  let c = 0; i0 = Math.max(0, i0); j0 = Math.max(0, j0); i1 = Math.min(N - 1, i1); j1 = Math.min(N - 1, j1);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (mask[j * N + i] === 0) c++;
  return c;
}
const roomCells = () => Math.max(0, Math.round(ST.bagCap / CELL_AREA) - S.bagCells);
const cellsValue = c => c * CELL_AREA * PRICE * ST.priceMul;

function patchAt(x, z, size) {
  const nc = Math.max(1, Math.round(size / CELL));
  const i0 = cellOf(x) - (nc >> 1), j0 = cellOf(z) - (nc >> 1);
  return { i0, j0, i1: i0 + nc - 1, j1: j0 + nc - 1, cx: (i0 + nc / 2) * CELL - WORLD / 2, cz: (j0 + nc / 2) * CELL - WORLD / 2, size: nc * CELL };
}
function doScrape(p) {
  const ci = (p.i0 + p.i1) / 2, cj = (p.j0 + p.j1) / 2;
  const got = peelCells(p.i0, p.j0, p.i1, p.j1, null, roomCells(), id => { const i = id % N - ci, j = ((id / N) | 0) - cj; return i * i + j * j; });
  if (got) {
    S.bagCells += got; const cmb = FX.comboHit();
    FX.peelBurst(p.cx, p.cz, p.size, got, cmb); sfx.peel(p.size, cmb); kick = 1;
    FX.addTrauma(.11 + Math.min(.2, p.size * .16)); FX.punch(1.6 + p.size); FX.aber(.0035); FX.crossHit(); FX.buzz(12); FX.pop($('bag'), 'bump');
    floatAt(new THREE.Vector3(p.cx, .3, p.cz), '+' + fmtArea(got * CELL_AREA) + ' m²', 'sm');
  }
  return got;
}
function peelDisc(x, z, rad, budget) {
  const r = Math.ceil(rad / CELL);
  return peelCells(cellOf(x) - r, cellOf(z) - r, cellOf(x) + r, cellOf(z) + r, (i, j) => { const dx = cellC(i) - x, dz = cellC(j) - z; return dx * dx + dz * dz <= rad * rad; }, budget, null);
}

/* ---- trải lên bản đồ ---- */
function pasteOnMap() {
  if (pend.i1 < 0) return;
  for (let j = pend.j0; j <= pend.j1; j++) for (let i = pend.i0; i <= pend.i1; i++) { const id = j * N + i; if (mask[id] === 1) mask[id] = 2; }
  W.refreshMap(pend.i0, pend.j0, pend.i1, pend.j1); W.updateTable();
  pend.i0 = N; pend.i1 = -1; pend.j0 = N; pend.j1 = -1; maskDirty = true;
}
function depositPlayer() {
  const cells = S.bagCells + S.carriedCells;
  if (!cells) { toast('Giỏ trống — hãy đi cuộn cỏ trước!'); deny(); return; }
  const v = Math.round(cellsValue(cells));
  S.money += v; S.bagCells = 0; S.carriedCells = 0; pasteOnMap();
  sfx.cash(); floatAt(new THREE.Vector3(HUT.tableX, 2.1, HUT.tableZ), '+' + fmtMoney(v), 'big'); toast('Đã trải lên bản đồ: +' + fmtMoney(v)); saveSoon();
  const tp = project(V3(HUT.tableX, 1.3, HUT.tableZ)), sx = tp.behind ? innerWidth / 2 : clamp(tp.x, 60, innerWidth - 60), sy = tp.behind ? innerHeight * .6 : clamp(tp.y, 110, innerHeight - 110);
  FX.coinsFly(sx, sy, Math.min(14, 5 + Math.floor(Math.log10(v + 1) * 1.6)), i => { sfx.coin(i); FX.pop($('money')); });
  FX.coinBurst(HUT.tableX, 1.25, HUT.tableZ, low ? 16 : 28); FX.sparkle(HUT.tableX, 1.3, HUT.tableZ, 14, true); FX.ring(HUT.tableX, HUT.tableZ + .6, 3.4, .75, 0xffd24a, .6);
  FX.addTrauma(.22); FX.punch(2.6); FX.flash(.16); FX.aber(.006); FX.buzz([20, 30, 45]); FX.deltaText('+' + fmtMoney(v), 'up');
}

/* =================== hạt / hiệu ứng: xem fx.js =================== */

/* =================== mô hình tay / dụng cụ (góc nhìn thứ nhất) =================== */
const skin = new THREE.MeshLambertMaterial({ color: 0xe3a98a, emissive: 0x7a5646 });
const mSteel = new THREE.MeshLambertMaterial({ color: 0xcfd3d6 });
const mOrange = new THREE.MeshLambertMaterial({ color: 0xd9741c });
const mGreen = new THREE.MeshLambertMaterial({ color: 0x3fae3a });
const mTeal = new THREE.MeshLambertMaterial({ color: 0x2f9a93 });
const mDarkG = new THREE.MeshLambertMaterial({ color: 0x333a3d });
const bx = (w, h, d, x, y, z, m, p) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); p.add(o); return o; };
const vm = new THREE.Group(); camera.add(vm); vm.position.set(0.26, -0.27, -0.45); vm.scale.setScalar(0.85);
const vmTool = new THREE.Group(); vm.add(vmTool);
const vmLeft = new THREE.Group(); vm.add(vmLeft); vmLeft.position.set(-0.44, -0.1, -0.12);
const HK = createHandKit(THREE, {});
const handR = HK.makeHand(1), handL = HK.makeHand(-1);
vmLeft.add(handL);
function placeLeft(pose, yaw, dir, roll = 0) { handL.rotation.set(0, 0, roll); handL.userData.aim(yaw, dir); handL.userData.setPose(pose); }
function placeRight(pose, x, y, z, yaw, dir, roll = 0) { handR.position.set(x, y, z); handR.rotation.set(0, 0, roll); handR.userData.aim(yaw, dir); handR.userData.setPose(pose); vmTool.add(handR); }
const VM_SCRAPER = { butter: [.03, .22, .12], putty: [.09, .16, .16], floor: [.22, .12, .45], wall: [.34, .12, .6], giant: [.6, .16, .8] };

function makeRobotMesh() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(.24, .34, 6, 12), mGreen); body.rotation.x = Math.PI / 2; body.position.y = .27; g.add(body);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(.13, 10, 8), new THREE.MeshLambertMaterial({ color: 0x1c6a2a })); dome.position.set(0, .5, .05); g.add(dome);
  const led = new THREE.Mesh(new THREE.SphereGeometry(.05, 8, 6), new THREE.MeshBasicMaterial({ color: 0x66ff66 })); led.position.set(0, .56, .14); g.add(led);
  for (const s of [-1, 1]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(.13, .13, .09, 12), mDarkG); w.rotation.z = Math.PI / 2; w.position.set(s * .3, .13, .05); g.add(w); }
  bx(.62, .04, .1, 0, .08, .42, mSteel, g);                                  // chổi lột phía trước
  bx(.5, .32, .44, 0, .3, -.46, mTeal, g); bx(.54, .04, .48, 0, .48, -.46, new THREE.MeshLambertMaterial({ color: 0x23756f }), g); // thùng
  const blob = new THREE.Mesh(new THREE.CircleGeometry(.5, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .3, depthWrite: false }));
  blob.position.y = .015; blob.scale.set(1, 1, 1.3); blob.renderOrder = 1; g.add(blob);
  g.userData.led = led; return g;
}

let vmSlot = '', vmToolId = '';
function buildVM() {
  while (vmTool.children.length) vmTool.remove(vmTool.children[0]);
  vmTool.rotation.set(0, 0, 0); vmTool.position.set(0, 0, 0);
  vmSlot = slot; vmToolId = ST.tool;
  if (slot === 'scrape') {
    if (ST.tool === 'hand') { placeRight('flat', 0, 0, 0, 0, [.42, -.34, 1]); placeLeft('flat', 0, [-.42, -.34, 1]); vmLeft.visible = true; }
    else {
      const [bw, bl, hl] = VM_SCRAPER[ST.tool]; vmLeft.visible = true;
      bx(.04, .04, hl, 0, 0, -hl / 2, mOrange, vmTool); bx(bw, .012, bl, 0, -.012, -hl - bl / 2, mSteel, vmTool);
      placeRight('grip', .046, .043, -.035, Math.PI / 2, [.6, -.3, .8]); placeLeft('open', 0, [-.42, -.34, 1]); vmTool.rotation.x = -.42; vmTool.position.set(0, .02, .1);
    }
  } else if (slot === 'tape') {
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(.1, .1, .1, 16), mGreen); roll.rotation.z = Math.PI / 2; vmTool.add(roll);
    const hole = new THREE.Mesh(new THREE.CylinderGeometry(.045, .045, .11, 12), mDarkG); hole.rotation.z = Math.PI / 2; vmTool.add(hole);
    placeRight('cup', 0, .112, .0, 0, [.4, -.3, 1]); placeLeft('open', 0, [-.42, -.34, 1]);
  } else if (slot === 'vac') {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(.06, .06, .55, 12), mDarkG); t.rotation.x = Math.PI / 2; t.position.z = -.25; vmTool.add(t);
    const n = new THREE.Mesh(new THREE.CylinderGeometry(.06, .13, .16, 12), mSteel); n.rotation.x = Math.PI / 2; n.position.z = -.58; vmTool.add(n);
    placeRight('cup', .066, .074, .02, Math.PI / 2, [.6, -.3, .8]); placeLeft('open', 0, [-.42, -.34, 1]); vmTool.rotation.x = -.2;
  } else if (slot === 'robot') {
    const r = makeRobotMesh(); r.scale.setScalar(.2); r.rotation.y = Math.PI; r.position.set(0, -.08, -.25); vmTool.add(r);
    placeRight('open', 0, -.118, -.19, 0, [-.4, .4, 1], Math.PI); placeLeft('open', 0, [-.42, -.34, 1]);
  }
}

/* =================== robot =================== */
const HUT_BLOCK = [-4.2, 4.2, -5.9, -0.3];
const inHut = (x, z) => x > HUT_BLOCK[0] && x < HUT_BLOCK[1] && z > HUT_BLOCK[2] && z < HUT_BLOCK[3];
const robotBinCap = () => Math.round(ST.robotBin / CELL_AREA);
function addRobot(x, z, binCells = 0) {
  const r = { x, z, ang: Math.random() * 6.28, vis: 0, binCells, state: 'work', timer: 0, idle: 0, hx: x, hz: z, mesh: makeRobotMesh() };
  r.vis = r.ang; scene.add(r.mesh); r.mesh.position.set(x, 0.02, z); S.robots.push(r); return r;
}
function pickHeading(r) {
  let best = -1e9, bestA = r.ang;
  for (let k = 0; k < 16; k++) {
    const a = k / 16 * Math.PI * 2 + Math.random() * .2; let s = 0;
    for (const d of [1, 2, 3, 4, 6, 9, 13, 18, 26, 36]) {
      const x = r.x + Math.sin(a) * d, z = r.z + Math.cos(a) * d;
      if (Math.abs(x) > WORLD / 2 - 1.5 || Math.abs(z) > WORLD / 2 - 1.5 || inHut(x, z)) { s -= 1.5; continue; }
      if (mask[cellOf(z) * N + cellOf(x)] === 0) s += 1 / (1 + d * .12);
    }
    s += Math.cos(a - r.ang) * .35 + Math.random() * .25;
    if (s > best) { best = s; bestA = a; }
  }
  r.ang = bestA; r.timer = 2 + Math.random() * 3; r.idle = 0;
}
/* ---- điều hướng quanh kho: đi vòng theo góc chòi thay vì húc tường ---- */
const NAV_M = 1.0;                                        // lề an toàn quanh chòi
const NAV_R = 0.35;                                       // bán kính robot khi kiểm tra tầm nhìn
const RB = [HUT_BLOCK[0] - NAV_R, HUT_BLOCK[1] + NAV_R, HUT_BLOCK[2] - NAV_R, HUT_BLOCK[3] + NAV_R];
const NAV_C = [[HUT_BLOCK[0] - NAV_M, HUT_BLOCK[2] - NAV_M], [HUT_BLOCK[1] + NAV_M, HUT_BLOCK[2] - NAV_M], [HUT_BLOCK[1] + NAV_M, HUT_BLOCK[3] + NAV_M], [HUT_BLOCK[0] - NAV_M, HUT_BLOCK[3] + NAV_M]];
function segHitsHut(ax, az, bx, bz) {                     // đoạn thẳng có cắt vùng cấm (Liang–Barsky)
  const dx = bx - ax, dz = bz - az; let t0 = 0, t1 = 1;
  for (const [p, q] of [[-dx, ax - RB[0] - .001], [dx, RB[1] - ax - .001], [-dz, az - RB[2] - .001], [dz, RB[3] - az - .001]]) {
    if (p === 0) { if (q < 0) return false; }
    else { const t = q / p; if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; } }
  }
  return t0 < t1;
}
function navWaypoint(sx, sz, tx, tz) {                    // trả về điểm kế tiếp cần đi tới
  if (sx > RB[0] && sx < RB[1] && sz > RB[2] && sz < RB[3]) {  // đang sát tường (trong lề): lùi ra khỏi lề trước
    const d = [sx - RB[0], RB[1] - sx, sz - RB[2], RB[3] - sz], i = d.indexOf(Math.min(...d)), e = .08;
    return i === 0 ? [RB[0] - e, sz] : i === 1 ? [RB[1] + e, sz] : i === 2 ? [sx, RB[2] - e] : [sx, RB[3] + e];
  }
  if (!segHitsHut(sx, sz, tx, tz)) return [tx, tz];
  const pts = [[sx, sz], ...NAV_C, [tx, tz]], n = pts.length, dist = new Array(n).fill(Infinity), prev = new Array(n).fill(-1), done = new Array(n).fill(false);
  dist[0] = 0;
  for (let it = 0; it < n; it++) {
    let u = -1; for (let i = 0; i < n; i++) if (!done[i] && (u < 0 || dist[i] < dist[u])) u = i;
    if (u < 0 || dist[u] === Infinity) break; done[u] = true;
    for (let v = 0; v < n; v++) {
      if (done[v] || segHitsHut(pts[u][0], pts[u][1], pts[v][0], pts[v][1])) continue;
      const d = dist[u] + Math.hypot(pts[u][0] - pts[v][0], pts[u][1] - pts[v][1]); if (d < dist[v]) { dist[v] = d; prev[v] = u; }
    }
  }
  if (prev[n - 1] < 0) return [tx, tz];
  let k = n - 1; while (prev[k] > 0) k = prev[k];
  return pts[k];
}
function ejectFromHut(r) {                                // robot lỡ nằm trong chòi: đẩy ra cạnh gần nhất
  if (!inHut(r.x, r.z)) return;
  const d = [r.x - HUT_BLOCK[0], HUT_BLOCK[1] - r.x, r.z - HUT_BLOCK[2], HUT_BLOCK[3] - r.z], m = Math.min(...d), i = d.indexOf(m);
  if (i === 0) r.x = HUT_BLOCK[0] - .5; else if (i === 1) r.x = HUT_BLOCK[1] + .5; else if (i === 2) r.z = HUT_BLOCK[2] - .5; else r.z = HUT_BLOCK[3] + .5;
}
function steerTo(r, tx, tz, sp, dt) {
  [tx, tz] = navWaypoint(r.x, r.z, tx, tz);
  let a = Math.atan2(tx - r.x, tz - r.z);
  for (const off of [0, .6, -.6, 1.2, -1.2, 1.8, -1.8]) {
    const aa = a + off, nx = r.x + Math.sin(aa) * sp * dt * 4, nz = r.z + Math.cos(aa) * sp * dt * 4;
    if (!inHut(nx, nz)) { a = aa; break; }
  }
  r.ang = a; r.x += Math.sin(a) * sp * dt; r.z += Math.cos(a) * sp * dt;
}
function updateRobot(r, dt) {
  const cap = robotBinCap();
  ejectFromHut(r);
  if (r.state === 'toHut' || r.state === 'back') {         // chống kẹt: quá lâu mà chưa tới thì đưa về cửa kho
    r.navT = (r.navT || 0) + dt;
    if (r.navT > 45) { r.navT = 0; r.x = 0; r.z = 3; }
  } else r.navT = 0;
  if (r.state === 'full') { /* chờ người lấy thùng */ }
  else if (r.state === 'toHut') {
    steerTo(r, 0, 0.8, ST.robotSpeed * 2.4, dt);
    if (Math.hypot(r.x - 0, r.z - 0.8) < 0.9) {
      const v = Math.round(cellsValue(r.binCells)); S.money += v; r.binCells = 0; pasteOnMap(); sfx.cash();
      floatAt(new THREE.Vector3(r.x, 1.2, r.z), '+' + fmtMoney(v), 'big'); r.state = 'back'; saveSoon();
      FX.coinBurst(r.x, .7, r.z, 14); FX.ring(r.x, r.z, 2, .6, 0xffd24a, .3); FX.deltaText('+' + fmtMoney(v), 'up'); FX.pop($('money')); FX.flash(.05);
    }
  } else if (r.state === 'back') {
    steerTo(r, r.hx, r.hz, ST.robotSpeed * 2.4, dt);
    if (Math.hypot(r.x - r.hx, r.z - r.hz) < 1.2) { r.state = 'work'; pickHeading(r); }
  } else {
    r.timer -= dt; if (r.timer <= 0) pickHeading(r);
    const sp = ST.robotSpeed, nx = r.x + Math.sin(r.ang) * sp * dt, nz = r.z + Math.cos(r.ang) * sp * dt;
    if (Math.abs(nx) > WORLD / 2 - 1.2 || Math.abs(nz) > WORLD / 2 - 1.2 || inHut(nx, nz)) pickHeading(r);
    else { r.x = nx; r.z = nz; }
    const got = peelDisc(r.x + Math.sin(r.ang) * .35, r.z + Math.cos(r.ang) * .35, .5, cap - r.binCells);
    if (got) { r.binCells += got; r.idle = 0; if (Math.random() < .5) FX.crumbs(r.x + Math.sin(r.ang) * .4, r.z + Math.cos(r.ang) * .4, .5); }
    else { r.idle += dt; if (r.idle > 1.0) pickHeading(r); }
    if (r.binCells >= cap * (ST.robotAuto ? 0.95 : 1) - 0.5) r.state = ST.robotAuto ? 'toHut' : 'full';
  }
  let d = r.ang - r.vis; d = Math.atan2(Math.sin(d), Math.cos(d)); r.vis += d * Math.min(1, dt * 8);
  r.mesh.position.set(r.x, 0.02, r.z); r.mesh.rotation.y = r.vis;
  if (r.state !== 'full' && Math.random() < dt * 3) FX.dust(r.x - Math.sin(r.ang) * .3, r.z - Math.cos(r.ang) * .3, 1, .2, .06, .5);
  const fill = cap ? r.binCells / cap : 0;
  r.mesh.userData.led.material.color.setRGB(r.state === 'full' ? 1 : fill, r.state === 'full' ? .2 : 1 - fill * .6, .25);
}
const nearestRobot = (maxD = 3.2) => { let b = null, bd = maxD; for (const r of S.robots) { const d = Math.hypot(r.x - P.x, r.z - P.z); if (d < bd) { bd = d; b = r; } } return b; };

/* =================== kỹ năng: keo, máy hút =================== */
const tape = { on: false, s: 0, ox: 0, oz: 0, dx: 0, dz: 0, w: 0, len: 0, cd: 0 };
const vac = { on: false, t: 0, x: 0, z: 0, R: 0, r0: -1, cd: 0 };
const fwd = () => [-Math.sin(P.yaw), -Math.cos(P.yaw)];
function fireTape() {
  if (tape.on) return;
  if (tape.cd > 0) { toast('Cuộn keo đang hồi: ' + tape.cd.toFixed(1) + ' s'); return; }
  if (roomCells() <= 0) { toast('Giỏ đầy! Về chòi bản đồ trải cỏ đã.'); deny(); return; }
  const [dx, dz] = fwd(); Object.assign(tape, { on: true, s: 0, dx, dz, ox: P.x + dx * 1.0, oz: P.z + dz * 1.0, w: ST.tapeW, len: ST.tapeLen, cd: ST.tapeCd }); sfx.tape(); kick = 1;
  FX.addTrauma(.3); FX.punch(2.5); FX.flash(.08); FX.buzz(30); FX.ring(tape.ox, tape.oz, tape.w * 1.2 + .7, .5, 0xffffff, .2);
}
function updateTape(dt) {
  tape.cd = Math.max(0, tape.cd - dt);
  if (!tape.on) return;
  const s0 = tape.s; tape.s = Math.min(tape.len, tape.s + 45 * dt);
  const { ox, oz, dx, dz, w } = tape, hw = w / 2;
  let xs = [], zs = [];
  for (const a of [s0, tape.s]) for (const b of [-hw, hw]) { xs.push(ox + dx * a - dz * b); zs.push(oz + dz * a + dx * b); }
  const along = (x, z) => (x - ox) * dx + (z - oz) * dz;
  const got = peelCells(cellOf(Math.min(...xs)), cellOf(Math.min(...zs)), cellOf(Math.max(...xs)), cellOf(Math.max(...zs)),
    (i, j) => { const x = cellC(i), z = cellC(j), a = along(x, z), c = -(x - ox) * dz + (z - oz) * dx; return a >= s0 && a < tape.s && Math.abs(c) <= hw; },
    roomCells(), id => along(cellC(id % N), cellC((id / N) | 0)));
  if (got) { S.bagCells += got; const m = (s0 + tape.s) / 2, bx = ox + dx * m, bz = oz + dz * m; for (let k = 0; k < 3; k++) FX.crumbs(bx + (Math.random() - .5) * w, bz + (Math.random() - .5) * w, w * .5); if (Math.random() < .3) FX.dust(bx, bz, 1, w * .5); FX.pop($('bag'), 'bump'); }
  if (tape.s >= tape.len || roomCells() <= 0) { tape.on = false; FX.dust(ox + dx * tape.s, oz + dz * tape.s, 4, w * .5); FX.ring(ox + dx * tape.s, oz + dz * tape.s, w + .6, .4, 0xffffff, .1); if (roomCells() <= 0) toast('Giỏ đầy!'); }
}
function fireVac(aim) {
  if (vac.on) return;
  if (vac.cd > 0) { toast('Máy hút đang hồi: ' + vac.cd.toFixed(1) + ' s'); return; }
  if (!aim.ok) { toast('Nhắm xuống mặt đất để hút'); return; }
  if (roomCells() <= 0) { toast('Giỏ đầy! Về chòi bản đồ trải cỏ đã.'); deny(); return; }
  Object.assign(vac, { on: true, t: 0, x: aim.x, z: aim.z, R: ST.vacR, r0: -1, cd: ST.vacCd }); sfx.vacStart(); kick = 1;
  FX.addTrauma(.35); FX.flash(.1); FX.buzz(45); FX.ring(aim.x, aim.z, ST.vacR * 1.05, 1.3, 0x8fe8ff, .3); FX.ring(aim.x, aim.z, ST.vacR * .5, .8, 0xffffff, .1);
}
function updateVac(dt) {
  vac.cd = Math.max(0, vac.cd - dt);
  if (!vac.on) return;
  vac.t += dt; const dur = 1.3, r1 = vac.R * Math.min(1, vac.t / dur), r0 = Math.max(vac.r0, 0), cx = vac.x, cz = vac.z, R = Math.ceil(r1 / CELL);
  const got = peelCells(cellOf(cx) - R, cellOf(cz) - R, cellOf(cx) + R, cellOf(cz) + R,
    (i, j) => { const dx = cellC(i) - cx, dz = cellC(j) - cz, d2 = dx * dx + dz * dz; return d2 < r1 * r1 && d2 >= r0 * r0 - 1e-6; },
    roomCells(), id => { const dx = cellC(id % N) - cx, dz = cellC((id / N) | 0) - cz; return dx * dx + dz * dz; });
  vac.r0 = r1; S.bagCells += got;
  FX.suck(cx, cz, Math.max(.6, r1)); FX.addTrauma(dt * 1.4); if (got) FX.pop($('bag'), 'bump');
  if (vac.t >= dur || roomCells() <= 0) { vac.on = false; FX.dust(cx, cz, 8, vac.R * .5); FX.ring(cx, cz, vac.R * 1.15, .5, 0xffffff, vac.R * .8); FX.punch(-1.2); FX.aber(.004); }
}

/* =================== xem trước (khung trắng trên mặt đất) =================== */
const mkMat = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthTest: false, depthWrite: false });
const lineMat = new THREE.LineBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true });
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const sqPts = [V3(-.5, 0, -.5), V3(.5, 0, -.5), V3(.5, 0, .5), V3(-.5, 0, .5)];
const cirPts = Array.from({ length: 72 }, (_, i) => V3(Math.cos(i / 72 * 6.2832), 0, Math.sin(i / 72 * 6.2832)));
const pvSq = new THREE.Group(), pvStrip = new THREE.Group(), pvCir = new THREE.Group();
const sqFillGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const sqFill = new THREE.Mesh(sqFillGeo, mkMat(0xffffff, .16)); const sqLine = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(sqPts), lineMat); pvSq.add(sqFill, sqLine);
const stFill = new THREE.Mesh(sqFillGeo, mkMat(0x7dff6a, .2)); const stLine = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(sqPts), lineMat); pvStrip.add(stFill, stLine);
const ciFill = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), mkMat(0xffffff, .13)); const ciLine = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(cirPts), lineMat); pvCir.add(ciFill, ciLine);
for (const g of [pvSq, pvStrip, pvCir]) { g.visible = false; g.traverse(o => o.renderOrder = 50); scene.add(g); }

/* =================== ngắm & dụng cụ =================== */
const aim = { ok: false, x: 0, z: 0 };
function updateAim() {
  const cp = Math.cos(P.pitch), dy = Math.sin(P.pitch);
  aim.ok = false;
  if (dy < -0.03) {
    const t = -camera.position.y / dy, hx = camera.position.x - Math.sin(P.yaw) * cp * t, hz = camera.position.z - Math.cos(P.yaw) * cp * t;
    const reach = slot === 'scrape' ? 3.4 + ST.toolSize * 1.2 : slot === 'vac' ? 14 : 12;
    if (Math.hypot(hx - P.x, hz - P.z) <= reach && Math.abs(hx) < WORLD / 2 - .5 && Math.abs(hz) < WORLD / 2 - .5) { aim.ok = true; aim.x = hx; aim.z = hz; }
  }
}
let peelProg = 0, kick = 0, fullToastT = 0, lPrev = false, curPatch = null, scratchT = 0;
const peelTime = () => (0.35 + 0.25 * ST.toolSize) / ST.speedMul;

function updateTools(dt) {
  updateAim();
  pvSq.visible = pvStrip.visible = pvCir.visible = false;
  const press = inp.l && !lPrev; lPrev = inp.l;
  fullToastT -= dt;
  if (slot === 'scrape') {
    if (aim.ok) {
      const p = patchAt(aim.x, aim.z, ST.toolSize); curPatch = p;
      const free = countFree(p.i0, p.j0, p.i1, p.j1);
      pvSq.visible = true; pvSq.position.set(p.cx, .03, p.cz); const ps_ = p.size * (1 - .07 * peelProg); pvSq.scale.set(ps_, 1, ps_); sqFill.material.opacity = .16 + .36 * peelProg;
      lineMat.color.setHex(free > 0 ? 0xffffff : 0xff7060);
      if (inp.l && free > 0) {
        if (roomCells() <= 0) { if (fullToastT <= 0) { toast('Giỏ đầy! Chạy về chòi bản đồ để trải cỏ.'); deny(); fullToastT = 1.6; } peelProg = 0; }
        else {
          peelProg += dt / peelTime(); scratchT -= dt;
          if (scratchT <= 0 && peelProg < 1) { scratchT = .085; FX.crumbs(p.cx, p.cz, p.size); sfx.scratch(peelProg); }
          if (peelProg >= 1) { peelProg = 0; doScrape(p); }
        }
      } else peelProg = Math.max(0, peelProg - dt * 3);
    } else { curPatch = null; peelProg = Math.max(0, peelProg - dt * 3); }
  } else if (slot === 'tape') {
    const [dx, dz] = fwd(), len = ST.tapeLen, w = ST.tapeW;
    pvStrip.visible = true; pvStrip.position.set(P.x + dx * (1 + len / 2), .03, P.z + dz * (1 + len / 2)); pvStrip.rotation.y = Math.atan2(-dx, -dz) + 0; pvStrip.scale.set(w, 1, len);
    lineMat.color.setHex(tape.cd > 0 ? 0xff9a70 : 0xffffff);
    if (press) fireTape();
  } else if (slot === 'vac') {
    if (aim.ok) { pvCir.visible = true; pvCir.position.set(aim.x, .03, aim.z); pvCir.scale.set(ST.vacR, 1, ST.vacR); lineMat.color.setHex(vac.cd > 0 ? 0xff9a70 : 0xffffff); }
    if (press) fireVac(aim);
  } else if (slot === 'robot') {
    if (aim.ok) { pvCir.visible = true; pvCir.position.set(aim.x, .03, aim.z); pvCir.scale.set(.7, 1, .7); lineMat.color.setHex(0xffffff); }
    if (press) {
      if (S.robots.length >= ST.robotOwned) { toast('Đã đặt hết robot (' + ST.robotOwned + '). Nhặt bớt để đặt chỗ khác.'); deny(); }
      else if (!aim.ok) toast('Nhắm xuống mặt đất để đặt robot');
      else { addRobot(aim.x, aim.z); sfx.place(); FX.dust(aim.x, aim.z, 6, .6); FX.sparkle(aim.x, .4, aim.z, 12, false); FX.ring(aim.x, aim.z, 1.6, .5, 0x9dff7a, .2); FX.addTrauma(.12); FX.buzz(20); toast('Robot bắt đầu làm việc! Thùng đầy thì lại gần để lấy (E).'); }
    }
  }
  updateTape(dt); updateVac(dt);
  const pe = slot === 'scrape' && curPatch && inp.l && peelProg > .02;
  U.uPeel.value.set(curPatch ? curPatch.cx : 0, curPatch ? curPatch.cz : 0, curPatch ? curPatch.size / 2 + .08 : 0, pe ? peelProg : 0);
}

/* =================== người chơi =================== */
function movePlayer(dt) {
  // nhìn mượt (cảm ứng): tiêu thụ dần phần kéo đã tích lũy
  if (lookQ.x || lookQ.y) { const k = 1 - Math.exp(-dt * 26), ax = lookQ.x * k, ay = lookQ.y * k; lookQ.x -= ax; lookQ.y -= ay; P.yaw -= ax; P.pitch = clamp(P.pitch - ay, -1.5, 1.5); }
  let mx = inp.mx + ((keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0)), mz = inp.mz + ((keys.KeyS ? 1 : 0) - (keys.KeyW ? 1 : 0));
  const l = Math.hypot(mx, mz); if (l > 1) { mx /= l; mz /= l; }
  const running = keys.ShiftLeft || keys.ShiftRight || inp.run;
  const sp = ST.walk * (running ? ST.sprint : 1);
  const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw);
  // tăng/giảm tốc mượt thay vì đổi vận tốc tức thì
  const kv = 1 - Math.exp(-dt * (P.jy > 0 ? 5 : 15));
  P.vx += ((rx * mx - fx * mz) * sp - P.vx) * kv; P.vz += ((rz * mx - fz * mz) * sp - P.vz) * kv;
  let nx = P.x + P.vx * dt, nz = P.z + P.vz * dt;
  const lim = WORLD / 2 - 0.6; nx = clamp(nx, -lim, lim); nz = clamp(nz, -lim, lim);
  const R = 0.35;
  for (const [x0, x1, z0, z1] of BOXES) {
    const cx = clamp(nx, x0, x1), cz = clamp(nz, z0, z1), dx = nx - cx, dz = nz - cz, d2 = dx * dx + dz * dz;
    if (d2 < R * R) {
      if (d2 > 1e-8) { const d = Math.sqrt(d2); nx = cx + dx / d * R; nz = cz + dz / d * R; }
      else { const o = [nx - x0, x1 - nx, nz - z0, z1 - nz], m = Math.min(...o); const k = o.indexOf(m); if (k === 0) nx = x0 - R; else if (k === 1) nx = x1 + R; else if (k === 2) nz = z0 - R; else nz = z1 + R; }
    }
  }
  const moved = Math.hypot(nx - P.x, nz - P.z); P.x = nx; P.z = nz;
  // nhảy + hiệu ứng tiếp đất
  const air = P.jy > 0 || P.vy > 0;
  P.vy -= 16 * dt; P.jy += P.vy * dt;
  if (P.jy < 0) {
    if (air && P.vy < -2.5) { const imp = -P.vy; P.dip = Math.min(.15, imp * .02); FX.dust(P.x, P.z, 6, .5, .08, 1.4); sfx.land(); FX.addTrauma(.1 + imp * .012); FX.buzz(15); }
    P.jy = 0; P.vy = 0;
  }
  P.dip *= Math.exp(-dt * 9);
  P.gy += (groundY(P.x, P.z) - P.gy) * Math.min(1, dt * 12);
  P.sprint = running && moved > 0.001 && P.jy === 0 ? 1 : 0;
  if (moved > 0.001 && P.jy === 0) { P.bob += moved * 5.5; P.stepT += moved; if (P.stepT > 1.9) { P.stepT = 0; sfx.step(); if (running) FX.steps(P.x + Math.sin(P.yaw) * .5, P.z + Math.cos(P.yaw) * .5, true); } }
  const sh = FX.shake, rm = SETTINGS.reduceMotion, bobAmp = rm ? 0.006 : running ? 0.055 : 0.035;
  camera.position.set(P.x, P.gy + 1.65 + P.jy + Math.sin(P.bob) * bobAmp - P.dip + sh.py, P.z);
  camera.rotation.set(P.pitch + sh.rx, P.yaw + sh.ry, sh.rz + (rm ? 0 : Math.cos(P.bob * .5) * (running ? .006 : .003) * (moved > 0.001 ? 1 : 0)));
}
function jump() { if (mode === 'play' && P.jy === 0) { P.vy = 5.4; sfx.jump(); FX.dust(P.x, P.z, 3, .4, .06, .9); FX.punch(1.2); } }

/* =================== tương tác ở chòi / robot =================== */
const nearTable = () => Math.hypot(P.x - HUT.tableX, P.z - HUT.tableZ) < 3.6;
function interact() {
  if (mode !== 'play') return;
  if (nearTable()) { depositPlayer(); return; }
  const r = nearestRobot();
  if (r) {
    if (r.binCells > 0) { S.carriedCells += r.binCells; toast('Đã lấy thùng robot: +' + fmtArea(r.binCells * CELL_AREA) + ' m² (mang về chòi)'); r.binCells = 0; if (r.state === 'full') { r.state = 'work'; pickHeading(r); } sfx.pick(); }
    else toast('Thùng robot đang trống');
    return;
  }
  toast('Lại gần chòi bản đồ (hoặc robot) để tương tác');
}
function pickRobot() {
  if (mode !== 'play') return;
  const r = nearestRobot(); if (!r) return;
  S.carriedCells += r.binCells; scene.remove(r.mesh); S.robots.splice(S.robots.indexOf(r), 1); sfx.pick(); toast('Đã nhặt robot');
}

/* =================== chọn dụng cụ =================== */
const SLOTS = [
  { k: 'scrape', icon: () => TOOL_INFO[ST.tool].icon, ok: () => true, name: () => TOOL_INFO[ST.tool].name },
  { k: 'tape', icon: () => '🧻', ok: () => ST.tapeOwned, name: () => 'Cuộn keo' },
  { k: 'vac', icon: () => '🌀', ok: () => ST.vacOwned, name: () => 'Máy hút đất' },
  { k: 'robot', icon: () => '🤖', ok: () => ST.robotOwned > 0, name: () => 'Robot cuộn cỏ' },
];
function setSlot(i) {
  const s = SLOTS[i]; if (!s) return;
  if (!s.ok()) { toast('Chưa mở khóa — mở trong cây nâng cấp'); deny(); return; }
  slot = s.k; peelProg = 0; buildVM(); renderToolbar();
}
const tb = $('toolbar');
SLOTS.forEach((s, i) => {
  const d = document.createElement('div'); d.className = 'slot'; d.innerHTML = `<b>${i + 1}</b><span></span><em></em>`;
  d.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); setSlot(i); });
  tb.appendChild(d);
});
function renderToolbar() {
  SLOTS.forEach((s, i) => {
    const d = tb.children[i]; d.classList.toggle('on', slot === s.k); d.classList.toggle('off', !s.ok());
    d.children[1].textContent = s.icon();
    d.children[2].textContent = s.k === 'robot' && ST.robotOwned ? `${S.robots.length}/${ST.robotOwned}` : s.k === 'tape' && tape.cd > 0 ? tape.cd.toFixed(0) : s.k === 'vac' && vac.cd > 0 ? vac.cd.toFixed(0) : '';
  });
}

/* =================== HUD =================== */
let toastT = 0;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2400); }
const floats = [];
function floatAt(pos, text, cls = '') {
  const d = document.createElement('div'); d.className = 'fl ' + cls; d.textContent = text; $('floats').appendChild(d);
  floats.push({ el: d, pos: pos.clone(), t: 0 }); setTimeout(() => d.remove(), 1700);
}
const tv = new THREE.Vector3();
function project(pos) {
  tv.copy(pos).project(camera);
  const behind = tv.z > 1; return { x: (tv.x * .5 + .5) * innerWidth, y: (-tv.y * .5 + .5) * innerHeight, behind, nx: tv.x, ny: tv.y };
}
const markers = {};
function marker(id, icon, label, pos, alert) {
  let m = markers[id];
  if (!m) { m = markers[id] = document.createElement('div'); m.className = 'mk'; m.innerHTML = '<i></i><span></span>'; $('markers').appendChild(m); }
  const p = project(pos); let x = p.x, y = p.y;
  if (p.behind) { x = innerWidth - x; y = innerHeight - 60; }
  x = clamp(x, 40, innerWidth - 40); y = clamp(y, 90, innerHeight - 90);
  m.style.left = x + 'px'; m.style.top = y + 'px'; m.classList.toggle('alert', !!alert);
  m.children[0].textContent = icon; m.children[1].textContent = label; m.style.display = 'block'; m._seen = true;
}
function updateMarkers() {
  for (const k in markers) markers[k]._seen = false;
  const dh = Math.hypot(P.x - HUT.tableX, P.z - HUT.tableZ);
  if (dh > 7) marker('hut', '🏠', Math.round(dh) + ' m', V3(0, 2.6, -3), S.bagCells >= Math.round(ST.bagCap / CELL_AREA) && S.bagCells > 0);
  S.robots.forEach((r, i) => { const d = Math.hypot(P.x - r.x, P.z - r.z); if (d > 6 || r.state === 'full') marker('r' + i, r.state === 'full' ? '❗' : '🤖', Math.round(d) + ' m', V3(r.x, 1.2, r.z), r.state === 'full'); });
  for (const k in markers) if (!markers[k]._seen) markers[k].style.display = 'none';
}
let hudT = 0, dispMoney = 0, moneyTxt = '';
function updateHUD(dt) {
  const needLock = mode === 'play' && !TOUCH && !document.pointerLockElement && !window.__noLockPause;
  if (needLock !== lockHintOn) { lockHintOn = needLock; showEl('lockhint', needLock); }
  dispMoney += (S.money - dispMoney) * Math.min(1, dt * 8); if (Math.abs(S.money - dispMoney) < 1) dispMoney = S.money;
  const mt = fmtMoney(Math.round(dispMoney)); if (mt !== moneyTxt) { moneyTxt = mt; $('money').childNodes[0].nodeValue = mt; }
  // phần động — mỗi frame
  for (let i = floats.length - 1; i >= 0; i--) {                 // dọn chữ bay đã hết hạn (trước đây mảng này phình mãi)
    const f = floats[i]; f.t += dt;
    if (f.t > 1.8 || !f.el.isConnected) { floats.splice(i, 1); continue; }
    const p = project(f.pos); f.el.style.left = p.x + 'px'; f.el.style.top = p.y + 'px'; f.el.style.display = p.behind ? 'none' : '';
  }
  updateMarkers();
  const ring = $('peelring');
  if (slot === 'scrape' && peelProg > 0.01) { ring.style.opacity = .95; ring.style.background = `conic-gradient(#fff ${peelProg * 360}deg, #ffffff22 0)`; } else ring.style.opacity = 0;
  hudT -= dt; if (hudT > 0) return; hudT = 0.1;
  const cap = ST.bagCap, bag = S.bagCells * CELL_AREA;
  $('bagtxt').textContent = `${fmtArea(bag)} / ${fmtArea(cap)} m²`;
  { const fill = clamp(bag / cap, 0, 1), bb = $('bagbar'); bb.style.width = fill * 100 + '%'; bb.style.background = roomCells() <= 0 ? '' : `hsl(${105 - fill * 70},72%,52%)`; }
  { const full = roomCells() <= 0, bg = $('bag'); if (full && !bg.classList.contains('full')) FX.pop(bg, 'shake'); bg.classList.toggle('full', full); }
  $('carried').textContent = S.carriedCells ? `+ ${fmtArea(S.carriedCells * CELL_AREA)} m² (thùng robot)` : '';
  const pct = S.totalCells * CELL_AREA / EARTH * 100;
  $('earthpct').textContent = pct.toFixed(pct < 1e-3 ? 14 : 10) + '%';
  $('areapct').textContent = (S.totalCells / (N * N - clearedCells) * 100).toFixed(2).replace('.', ',') + '%';
  $('day').textContent = S.day;
  const hh = (S.tod * 24 + 0) % 24; $('clock').textContent = String(Math.floor(hh)).padStart(2, '0') + ':' + String(Math.floor(hh % 1 * 60)).padStart(2, '0');
  renderToolbar();
  // gợi ý
  let pr = '', pulse = false, showR = false;
  const K = k => TOUCH ? '' : `<kbd>${k}</kbd>`;
  const tot = S.bagCells + S.carriedCells, r = nearestRobot();
  if (nearTable()) { pr = tot ? `${K('E')}Trải lên bản đồ · +${fmtMoney(cellsValue(tot))}` : 'Chòi bản đồ — mang cỏ về đây để bán'; pulse = tot > 0; }
  else if (r) { pr = r.binCells ? `${K('E')}Lấy thùng robot (${fmtArea(r.binCells * CELL_AREA)} m²) · ${K('R')}Nhặt robot` : `Robot đang làm việc · ${K('R')}Nhặt robot`; pulse = r.binCells > 0; showR = true; }
  else if (roomCells() <= 0) pr = '🎒 Giỏ đầy — chạy về chòi bản đồ!';
  const pe = $('prompt'); pe.innerHTML = pr; pe.style.display = pr ? 'block' : 'none';
  if (TOUCH) { $('bE').classList.toggle('pulse', pulse); $('bR').style.display = showR ? 'flex' : 'none'; }
}

/* =================== cây nâng cấp =================== */
const SX = 118, SY = 112;
const U_BY_ID = Object.fromEntries(UPG.map(u => [u.id, u]));
const lvOf = id => S.lv[id] || 0;
function unlocked(u) {
  if (u.parent !== 'root' && lvOf(u.parent) < 1) return false;
  if (u.need) for (const k in u.need) if (lvOf(k) < u.need[k]) return false;
  return true;
}
const canBuy = u => lvOf(u.id) < u.max && unlocked(u);
let selId = null, treeScale = 1, treeTx = 0, treeTy = 0, treeBuilt = false;
function buildTree() {
  const tree = $('tree'); tree.innerHTML = '';
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'); tree.appendChild(svg);
  const pos = { root: [0, 0] }; UPG.forEach(u => pos[u.id] = [u.x * SX, u.y * SY]);
  UPG.forEach(u => {
    const [x1, y1] = pos[u.parent], [x2, y2] = pos[u.id], l = document.createElementNS(NS, 'line');
    l.setAttribute('x1', x1); l.setAttribute('y1', y1); l.setAttribute('x2', x2); l.setAttribute('y2', y2); l.dataset.id = u.id; svg.appendChild(l);
  });
  const root = document.createElement('div'); root.className = 'node root'; root.id = 'rootNode'; root.style.left = '0px'; root.style.top = '0px'; tree.appendChild(root);
  UPG.forEach(u => {
    const n = document.createElement('div'); n.className = 'node'; n.dataset.id = u.id; n.style.left = pos[u.id][0] + 'px'; n.style.top = pos[u.id][1] + 'px';
    n.innerHTML = `${u.icon}<span class="lvl"></span><span class="tag"></span>`;
    n.addEventListener('click', () => { if (treeDragged) return; if (selId === u.id) buyUpgrade(u.id); else { selId = u.id; refreshTree(); } });
    tree.appendChild(n);
  });
  treeBuilt = true;
  treeScale = clamp(Math.min(innerWidth / (12.6 * SX), (innerHeight - 190) / (5.6 * SY)), 0.45, 1);
  treeTx = -0.5 * SX * treeScale; treeTy = 0; applyTreeXform();
}
function applyTreeXform() { $('tree').style.transform = `translate(${treeTx}px,${treeTy}px) scale(${treeScale})`; }
function refreshTree() {
  $('upgMoney').textContent = fmtMoney(S.money); $('rootNode').textContent = fmtMoney(S.money);
  document.querySelectorAll('#tree .node[data-id]').forEach(n => {
    const u = U_BY_ID[n.dataset.id], l = lvOf(u.id), un = unlocked(u), max = l >= u.max;
    n.classList.toggle('locked', !un && l < 1); n.classList.toggle('owned', l > 0 && !max); n.classList.toggle('maxed', max);
    n.classList.toggle('sel', selId === u.id); n.classList.toggle('afford', canBuy(u) && S.money >= u.cost(l));
    n.querySelector('.lvl').textContent = u.max > 1 ? `${l}/${u.max}` : (l ? '✓' : ''); n.querySelector('.lvl').style.display = (u.max > 1 || l) ? '' : 'none';
    n.querySelector('.tag').textContent = max ? '' : fmtMoney(u.cost(l));
  });
  document.querySelectorAll('#tree line').forEach(l => l.classList.toggle('on', lvOf(l.dataset.id) > 0));
  const u = selId && U_BY_ID[selId], btn = $('infoBuy');
  if (!u) { $('infoIcon').textContent = '🌳'; $('infoText').innerHTML = '<b>Chạm vào một nút</b><br><span>Chạm lần nữa (hoặc bấm “Mua”) để nâng cấp.</span>'; btn.disabled = true; btn.textContent = 'Mua'; return; }
  const l = lvOf(u.id), max = l >= u.max, un = unlocked(u);
  let eff = u.fmt ? `<br>Hiệu ứng: ${u.fmt(l)}${max ? '' : ' → <b>' + u.fmt(l + 1) + '</b>'}` : '';
  let req = '';
  if (!un) { const need = []; if (u.parent !== 'root' && lvOf(u.parent) < 1) need.push(U_BY_ID[u.parent].name); if (u.need) for (const k in u.need) if (lvOf(k) < u.need[k]) need.push(`${U_BY_ID[k].name} cấp ${u.need[k]}`); req = `<br><span style="color:#ff9c8a">🔒 Cần: ${need.join(', ')}</span>`; }
  $('infoIcon').textContent = u.icon;
  $('infoText').innerHTML = `<b>${u.name}</b> ${u.max > 1 ? `(${l}/${u.max})` : l ? '(đã có)' : ''}<br>${u.about}${eff}${req}`;
  btn.textContent = max ? 'Tối đa' : 'Mua ' + fmtMoney(u.cost(l)); btn.disabled = max || !un || S.money < u.cost(l);
}
function buyUpgrade(id) {
  const u = U_BY_ID[id], l = lvOf(id);
  if (!canBuy(u)) { deny(); return; }
  const c = u.cost(l); if (S.money < c) { deny(); toast('Chưa đủ tiền'); return; }
  S.money -= c; S.lv[id] = l + 1; ST = stats(S.lv); sfx.buy();
  { const el = document.querySelector('#tree .node[data-id="' + id + '"]'); if (el) { const r = el.getBoundingClientRect(); FX.confetti(r.left + r.width / 2, r.top + r.height / 2); FX.pop(el, 'pop'); } FX.deltaText('-' + fmtMoney(c), 'down', $('upgMoney')); FX.buzz(25); }
  if (['butter', 'putty', 'floor', 'wall', 'giant'].includes(id)) { vmToolId = ''; }
  if (id === 'tape' || id === 'vacuum' || id === 'robot') toast(`Mở khóa: ${u.name} — phím ${id === 'tape' ? 2 : id === 'vacuum' ? 3 : 4}`);
  buildVM(); renderToolbar(); if (treeBuilt) refreshTree(); saveSoon();
}
$('infoBuy').addEventListener('click', () => selId && buyUpgrade(selId));
$('upgClose').addEventListener('click', closeUi);
// kéo để di chuyển cây
let treeDragged = false;
{
  const tvw = $('treeView'); let down = null;
  tvw.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, tx: treeTx, ty: treeTy }; treeDragged = false; });
  addEventListener('pointermove', e => { if (!down) return; const dx = e.clientX - down.x, dy = e.clientY - down.y; if (Math.hypot(dx, dy) > 8) treeDragged = true; if (treeDragged) { treeTx = down.tx + dx; treeTy = down.ty + dy; applyTreeXform(); } });
  addEventListener('pointerup', () => { down = null; setTimeout(() => treeDragged = false, 0); });
  tvw.addEventListener('wheel', e => { e.preventDefault(); treeScale = clamp(treeScale * (e.deltaY < 0 ? 1.1 : .9), .4, 1.6); applyTreeXform(); }, { passive: false });
}

/* =================== bản đồ =================== */
function mapMarks() {
  const wrap = $('mapMarks'); if (!wrap) return;
  const items = [['🏠', 0, -3], ['🔵', P.x, P.z], ...S.robots.map(r => ['🤖', r.x, r.z])];
  while (wrap.children.length < items.length) { const d = document.createElement('div'); d.style.cssText = 'position:absolute;transform:translate(-50%,-50%);font-size:18px;text-shadow:0 0 4px #000'; wrap.appendChild(d); }
  [...wrap.children].forEach((d, i) => { const it = items[i]; if (!it) { d.style.display = 'none'; return; } d.style.display = ''; d.textContent = it[0]; d.style.left = ((it[1] / WORLD + .5) * 100) + '%'; d.style.top = ((it[2] / WORLD + .5) * 100) + '%'; });
}

/* =================== chế độ / menu =================== */
const showEl = (id, v) => $(id).classList.toggle('hidden', !v);
let lockHintOn = false;
function lockPointer() { if (!TOUCH) { try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => { }); } catch (e) { } } }
function unlockPointer() { if (!TOUCH && document.pointerLockElement) document.exitPointerLock(); }
document.addEventListener('fullscreenchange', () => {   // giữ phím Esc cho game khi toàn màn hình (Chrome); giữ Esc để thoát
  if (TOUCH || !navigator.keyboard) return;
  try { if (document.fullscreenElement) navigator.keyboard.lock(['Escape']).catch(() => { }); else navigator.keyboard.unlock(); } catch (e) { }
});
function goFullscreen() {
  const el = document.documentElement; const f = el.requestFullscreen || el.webkitRequestFullscreen;
  if (document.fullscreenElement) { document.exitFullscreen?.(); return; }
  if (f) { Promise.resolve(f.call(el, { navigationUI: 'hide' })).then(() => screen.orientation?.lock?.('landscape').catch(() => { })).catch(() => { }); }
}
function startGame() {
  audioInit(); showEl('menu', false); showEl('hud', true); showEl('touch', TOUCH);
  mode = 'play'; lockPointer(); if (TOUCH) goFullscreen();
  $('btnStart').textContent = '▶ Tiếp tục'; buildVM(); renderToolbar(); checkOrient();
}
function pause() { if (mode !== 'play') return; mode = 'menu'; clearInput(); unlockPointer(); showEl('menu', true); showEl('touch', false); }
function openUpg() { if (mode !== 'play') return; mode = 'ui'; clearInput(); unlockPointer(); if (!treeBuilt) buildTree(); refreshTree(); showEl('upg', true); }
function openMap() { if (mode !== 'play') return; mode = 'ui'; clearInput(); unlockPointer(); W.refreshMap(0, 0, N - 1, N - 1); showEl('map', true); mapMarks(); }
function closeUi() { if (mode !== 'ui') return; showEl('upg', false); showEl('map', false); mode = 'play'; lockPointer(); }
function clearInput() { inp.l = false; inp.mx = inp.mz = 0; for (const k in keys) keys[k] = false; $('bUse').classList.remove('held'); $('joy').style.display = 'none'; }
function checkOrient() { showEl('rotate', TOUCH && innerHeight > innerWidth && mode === 'play'); }
addEventListener('resize', checkOrient);

$('btnStart').addEventListener('click', startGame);
$('btnFull').addEventListener('click', goFullscreen);

/* ---- màn hình cài đặt ---- */
let qualChanged = false;
function applyUiSettings() { document.body.classList.toggle('rm', SETTINGS.reduceMotion); }
function syncSettingsUi() {
  $('setVol').value = SETTINGS.vol; $('setVolV').textContent = SETTINGS.vol + '%'; $('setSens').value = SETTINGS.sens; $('setSensV').textContent = SETTINGS.sens + '%';
  $('setInv').checked = SETTINGS.invertY; $('setRM').checked = SETTINGS.reduceMotion; $('setMute').checked = SETTINGS.muted; $('setQual').value = SETTINGS.quality;
}
$('btnSet').addEventListener('click', () => { syncSettingsUi(); qualChanged = false; $('setNote').textContent = ''; showEl('settings', true); });
$('setVol').addEventListener('input', e => { SETTINGS.vol = +e.target.value; $('setVolV').textContent = SETTINGS.vol + '%'; setVolume(SETTINGS.vol / 100); saveSettings(); });
$('setVol').addEventListener('change', () => { audioInit(); sfx.coin(2); });
$('setSens').addEventListener('input', e => { SETTINGS.sens = +e.target.value; $('setSensV').textContent = SETTINGS.sens + '%'; saveSettings(); });
$('setInv').addEventListener('change', e => { SETTINGS.invertY = e.target.checked; saveSettings(); });
$('setRM').addEventListener('change', e => { SETTINGS.reduceMotion = e.target.checked; applyUiSettings(); saveSettings(); });
$('setMute').addEventListener('change', e => { SETTINGS.muted = e.target.checked; setMuted(SETTINGS.muted); saveSettings(); });
$('setQual').addEventListener('change', e => { SETTINGS.quality = e.target.value; saveSettings(); qualChanged = true; $('setNote').textContent = 'Chất lượng đồ họa sẽ áp dụng khi bấm Xong (trang tải lại, tiến trình được lưu).'; });
$('setClose').addEventListener('click', () => { showEl('settings', false); if (qualChanged) { save(); location.reload(); } });
applyUiSettings();
let resetArm = 0;
$('btnReset').addEventListener('click', () => {
  if (!resetArm) { $('btnReset').textContent = '⚠ Bấm lần nữa để xác nhận xóa'; resetArm = setTimeout(() => { resetArm = 0; $('btnReset').textContent = '🗑 Xóa tiến trình'; }, 4000); return; }
  try { localStorage.removeItem(SAVE_KEY); } catch (e) { }
  noSave = true; location.reload();
});
$('winKeep').addEventListener('click', () => showEl('win', false));
$('mapClose').addEventListener('click', closeUi);

/* =================== bàn phím & chuột =================== */
addEventListener('keydown', e => {
  if (e.code === 'Escape' && !$('settings').classList.contains('hidden')) { e.preventDefault(); $('setClose').click(); return; }
  if (e.code === 'Tab' || e.code === 'Space') e.preventDefault();
  if (e.repeat) return;
  keys[e.code] = true;
  if (mode === 'play') {
    if (e.code === 'KeyE') interact(); else if (e.code === 'KeyR') pickRobot();
    else if (e.code === 'Space') jump();
    else if (e.code.startsWith('Digit')) setSlot(+e.code.slice(5) - 1);
    else if (e.code === 'Tab' || e.code === 'KeyU') openUpg();
    else if (e.code === 'KeyM') openMap();
    else if (e.code === 'KeyN') { setMuted(!isMuted()); SETTINGS.muted = isMuted(); saveSettings(); toast(isMuted() ? '🔇 Tắt âm' : '🔊 Bật âm'); }
    else if (e.code === 'Escape') unlockPointer();   // Esc không tạm dừng: chỉ thả chuột (tạm dừng bằng nút ⏸)
  } else if (mode === 'ui') {
    if (e.code === 'Tab' || e.code === 'KeyU' || e.code === 'Escape' || e.code === 'KeyM') closeUi();
    else if ((e.code === 'Enter' || e.code === 'Space') && selId && !$('upg').classList.contains('hidden')) buyUpgrade(selId);
  }
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { clearInput(); });
addEventListener('mousedown', e => {
  if (mode !== 'play' || TOUCH || e.button !== 0) return;
  if (document.pointerLockElement) inp.l = true;
  else if (!e.target.closest('button')) lockPointer();   // nhấp vào màn hình để khóa chuột lại
});
addEventListener('mouseup', e => { if (e.button === 0) inp.l = false; });
addEventListener('mousemove', e => {
  if (mode !== 'play' || TOUCH || !document.pointerLockElement) return;
  const k = 0.0022 * SETTINGS.sens / 100; P.yaw -= e.movementX * k; P.pitch = clamp(P.pitch - e.movementY * k * (SETTINGS.invertY ? -1 : 1), -1.5, 1.5);
});
addEventListener('wheel', e => { if (mode !== 'play' || TOUCH) return; const avail = SLOTS.map((s, i) => s.ok() ? i : -1).filter(i => i >= 0); const cur = avail.indexOf(SLOTS.findIndex(s => s.k === slot)); setSlot(avail[(cur + (e.deltaY > 0 ? 1 : -1) + avail.length) % avail.length]); }, { passive: true });
// mất khóa chuột (Esc của trình duyệt, đổi cửa sổ…) KHÔNG tạm dừng; hiện gợi ý nhấp để nhìn tiếp
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement) clearInput(); });
$('bPauseD').addEventListener('click', e => { e.stopPropagation(); pause(); });
$('bPauseD').addEventListener('mousedown', e => e.stopPropagation());
document.addEventListener('contextmenu', e => e.preventDefault());

/* =================== cảm ứng =================== */
if (TOUCH) {
  const joy = $('joy'), knob = joy.firstElementChild; let jid = null, jo = null;
  const jz = $('joyzone');
  jz.addEventListener('pointerdown', e => { if (jid !== null) return; e.preventDefault(); jz.setPointerCapture(e.pointerId); jid = e.pointerId; jo = { x: e.clientX, y: e.clientY }; joy.style.left = jo.x + 'px'; joy.style.top = jo.y + 'px'; joy.style.display = 'block'; knob.style.transform = 'translate(0,0)'; });
  jz.addEventListener('pointermove', e => {
    if (e.pointerId !== jid) return; e.preventDefault();
    let dx = e.clientX - jo.x, dy = e.clientY - jo.y; const m = 56, l = Math.hypot(dx, dy); if (l > m) { dx *= m / l; dy *= m / l; }
    knob.style.transform = `translate(${dx}px,${dy}px)`; let mx = dx / m, mz = dy / m; if (Math.hypot(mx, mz) < .12) mx = mz = 0; inp.mx = mx; inp.mz = mz;
  });
  const jend = e => { if (e.pointerId !== jid) return; jid = null; inp.mx = inp.mz = 0; joy.style.display = 'none'; };
  jz.addEventListener('pointerup', jend); jz.addEventListener('pointercancel', jend);
  const lz = $('lookzone'); let lid = null, lp = null;
  lz.addEventListener('pointerdown', e => { if (lid !== null) return; e.preventDefault(); lz.setPointerCapture(e.pointerId); lid = e.pointerId; lp = { x: e.clientX, y: e.clientY }; });
  lz.addEventListener('pointermove', e => { if (e.pointerId !== lid) return; e.preventDefault(); const k = 0.0052 * SETTINGS.sens / 100; lookQ.x += (e.clientX - lp.x) * k; lookQ.y += (e.clientY - lp.y) * k * (SETTINGS.invertY ? -1 : 1); lp = { x: e.clientX, y: e.clientY }; });
  const lend = e => { if (e.pointerId === lid) lid = null; };
  lz.addEventListener('pointerup', lend); lz.addEventListener('pointercancel', lend);
  const hold = (id, on, off) => { const b = $(id); b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); b.setPointerCapture(e.pointerId); on(b); }); const up = e => { off(b); }; b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); };
  hold('bUse', b => { inp.l = true; b.classList.add('held'); }, b => { inp.l = false; b.classList.remove('held'); });
  const tap = (id, fn) => hold(id, () => fn(), () => { });
  tap('bE', interact); tap('bR', pickRobot); tap('bJump', jump);
  tap('bRun', () => { inp.run = !inp.run; $('bRun').classList.toggle('on', inp.run); });
  tap('bUpg', openUpg); tap('bMap', openMap); tap('bPause', pause);
  document.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
  document.addEventListener('gesturestart', e => e.preventDefault());
}

/* =================== lưu / tải =================== */
const rle = a => { const o = []; let v = a[0], c = 1; for (let i = 1; i < a.length; i++) { if (a[i] === v) c++; else { o.push(v, c); v = a[i]; c = 1; } } o.push(v, c); return o; };
const unrle = (o, a) => { let p = 0; for (let k = 0; k < o.length; k += 2) { a.fill(o[k], p, p + o[k + 1]); p += o[k + 1]; } };
let noSave = false, saveT = 0, saveReq = false;
const saveSoon = () => { saveReq = true; };
function save() {
  if (noSave) return; saveReq = false;
  try {
    const data = { v: 1, money: S.money, lv: S.lv, bag: S.bagCells, car: S.carriedCells, total: S.totalCells, tod: S.tod, day: S.day, won: S.won,
      robots: S.robots.map(r => ({ x: r.x, z: r.z, b: r.binCells, hx: r.hx, hz: r.hz })), mask: rle(mask) };
    const s = JSON.stringify(data);
    if (s.length > 4.6e6) { data.mask = null; localStorage.setItem(SAVE_KEY, JSON.stringify(data)); } else localStorage.setItem(SAVE_KEY, s);
  } catch (e) { console.warn('Không lưu được:', e); }
}
const sane = (n, lo, hi, d) => { n = Number(n); return Number.isFinite(n) ? clamp(n, lo, hi) : d; };
// kiểm tra mặt nạ nén RLE: giá trị 0..3, độ dài dương, tổng đúng bằng N*N — sai thì bỏ cả mặt nạ
function validRle(o) {
  if (!Array.isArray(o) || o.length < 2 || o.length % 2) return false;
  let sum = 0; for (let k = 0; k < o.length; k += 2) { const v = o[k], c = o[k + 1]; if (!Number.isInteger(v) || v < 0 || v > 3 || !Number.isInteger(c) || c < 1) return false; sum += c; if (sum > N * N) return false; }
  return sum === N * N;
}
function load() {
  let raw = null;
  try { raw = localStorage.getItem(SAVE_KEY); } catch (e) { return false; }
  if (!raw) return false;
  try {
    const d = JSON.parse(raw); if (!d || typeof d !== 'object' || d.v !== 1) throw new Error('save không hợp lệ hoặc khác phiên bản');
    const lv = {}; for (const u of UPG) { const v = Math.floor(sane(d.lv && d.lv[u.id], 0, u.max, 0)); if (v) lv[u.id] = v; }
    S.lv = lv; ST = stats(S.lv);
    S.money = Math.floor(sane(d.money, 0, 1e18, 0)); S.tod = sane(d.tod, 0, 0.9999, .32); S.day = Math.floor(sane(d.day, 1, 1e6, 1)); S.won = !!d.won;
    S.bagCells = Math.floor(sane(d.bag, 0, Math.round(ST.bagCap / CELL_AREA), 0)); S.carriedCells = Math.floor(sane(d.car, 0, 1e7, 0));
    if (validRle(d.mask)) {
      unrle(d.mask, mask); clearedCells = 0; S.totalCells = 0;
      for (let i = 0; i < mask.length; i++) { const v = mask[i]; if (v === 3) clearedCells++; else if (v) S.totalCells++; }
    } else { S.totalCells = 0; if (d.mask) { try { localStorage.setItem(SAVE_KEY + '-backup', raw); } catch (e2) { /* bỏ qua */ } } }
    const lim = WORLD / 2 - 1.5;
    for (const r of Array.isArray(d.robots) ? d.robots.slice(0, 8) : []) {
      if (!r || !Number.isFinite(+r.x) || !Number.isFinite(+r.z)) continue;
      const x = clamp(+r.x, -lim, lim), z = clamp(+r.z, -lim, lim), o = addRobot(x, z, Math.floor(sane(r.b, 0, robotBinCap(), 0)));
      o.hx = sane(r.hx, -lim, lim, x); o.hz = sane(r.hz, -lim, lim, z);
    }
    return true;
  } catch (e) {
    console.warn('Save lỗi, bỏ qua và giữ bản sao lưu:', e);
    try { localStorage.setItem(SAVE_KEY + '-backup', raw); } catch (e2) { /* hết dung lượng: bỏ qua */ }
    return false;
  }
}
addEventListener('pagehide', save);
document.addEventListener('visibilitychange', () => { if (document.hidden) { save(); if (mode === 'play') pause(); } });

/* =================== vòng lặp =================== */
let last = performance.now(), todT = 0, saveAcc = 0, kickV = 0, lastYaw = 0, lastPitch = 0, swayX = 0, swayY = 0;
let emaDt = .016, dynT = 0; const dynOn = Q.get('dyn') !== '0';
function update(dt) {
  S.tod += dt / DAY_LEN; if (S.tod >= 1) { S.tod -= 1; S.day++; toast('Ngày ' + S.day); }
  todT -= dt; if (todT <= 0) { todT = 0.2; const t = W.applyTime(S.tod); setNight(t.nightF); }
  movePlayer(dt); updateTools(dt);
  for (const r of S.robots) updateRobot(r, dt);
  FX.update(dt, { sprint: P.sprint, vac: vac.on });
  // chuyển động dụng cụ
  kick = Math.max(0, kick - dt * 4); const swing = Math.max(peelProg > 0.01 ? Math.sin(peelProg * Math.PI) : 0, kick);
  let dyaw = P.yaw - lastYaw; dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw)); lastYaw = P.yaw; const dpit = P.pitch - lastPitch; lastPitch = P.pitch;
  const kk = Math.min(1, dt * 10); swayX += (clamp(dyaw / Math.max(dt, .004) * .03, -.07, .07) - swayX) * kk; swayY += (clamp(-dpit / Math.max(dt, .004) * .03, -.05, .05) - swayY) * kk;
  const vib = peelProg > .02 ? Math.sin(performance.now() * .055) * .007 * (.4 + peelProg) : 0;
  vm.position.set(.26 + swayX + vib, -0.27 - swing * 0.05 + swayY + Math.sin(P.bob * .5) * .004, -0.45 - swing * 0.08); vm.rotation.set(-swing * 0.35, 0, swayX * 1.6 + vib * 3);
  if (slot !== vmSlot || ST.tool !== vmToolId) buildVM();
  // gửi mặt nạ lên GPU (giới hạn tần suất)
  maskUploadT -= dt; if (maskDirty && maskUploadT <= 0) { maskTex.needsUpdate = true; maskDirty = false; maskUploadT = low ? 0.125 : 0.066; }
  saveAcc += dt; if (saveReq && saveAcc > 3 || saveAcc > 20) { saveAcc = 0; save(); }
  if (!S.won && S.totalCells / (N * N - clearedCells) >= 0.985) {
    S.won = true; sfx.win(); $('winText').textContent = `Bạn đã cuộn sạch khu vực thử nghiệm: ${fmtArea(S.totalCells * CELL_AREA)} m² chỉ trong ${S.day} ngày. Trái Đất vẫn còn ${(100 - S.totalCells * CELL_AREA / EARTH * 100).toFixed(10)}% chưa cuộn… Hẹn gặp ở bản mở rộng!`; showEl('win', true); save();
  }
  updateHUD(dt);
}
function loop(now) {
  requestAnimationFrame(loop);
  const raw = (now - last) / 1000, dt = Math.min(0.05, raw); last = now;
  if (dynOn && raw < .5) {                                   // tự chỉnh độ phân giải render để giữ khung hình mượt
    emaDt += (raw - emaDt) * .05; dynT += raw;
    if (dynT > 1.2) { dynT = 0; const sc = W.getScale(); if (emaDt > .03 && sc > .55) W.setScale(sc - .1); else if (emaDt < .0195 && sc < (low ? .85 : 1)) W.setScale(sc + .05); }
  }
  if (mode === 'play') update(dt);
  else if (mode === 'ui') { if (!$('map').classList.contains('hidden')) mapMarks(); else if (!$('upg').classList.contains('hidden')) $('upgMoney').textContent = fmtMoney(S.money); }
  else { P.yaw += dt * 0.03; camera.position.set(P.x, 1.65, P.z); camera.rotation.set(P.pitch, P.yaw, 0); if (maskDirty) { maskTex.needsUpdate = true; maskDirty = false; } }
  W.frame(now / 1000);
}

/* =================== khởi động =================== */
const hadSave = load();
dispMoney = S.money;
W.refreshMap(0, 0, N - 1, N - 1); W.updateTable();
maskTex.needsUpdate = true; W.applyTime(S.tod);
camera.position.set(P.x, 1.65, P.z); camera.rotation.set(P.pitch, P.yaw, 0);
if (hadSave) $('btnStart').textContent = '▶ Tiếp tục';
setInterval(() => { if (mode === 'play') save(); }, 30000);
requestAnimationFrame(loop);
{ const b = $('boot'); if (b) b.style.display = 'none'; }

// cài như ứng dụng + chạy offline (chỉ khi mở qua http/https)
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { }));

// tiện cho gỡ lỗi
window.__game = { vm, vmTool, vmLeft, handR, handL,  step(dt, n) { for (let i = 0; i < n; i++) update(dt); }, S, P, mask, inp, keys, get ST() { return ST; }, get mode() { return mode; }, set slot(v) { slot = v; buildVM(); }, startNoLock() { window.__noLockPause = true; startGame(); }, buy: buyUpgrade, W, FX, get floats() { return floats; }, mapMarks, interact, pickRobot, jump, save, fireVac, fireTape, lookQ, peelCells, addRobot, depositPlayer, openUpg, openMap, closeUi, fmtMoney, setSlot, tape, vac };
