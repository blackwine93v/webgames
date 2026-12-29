// ===== Bàn tay góc nhìn thứ nhất (dựng bằng code, không dùng asset) =====
// Mỗi bàn tay: cổ tay + tay áo có viền, lòng bàn tay, 4 ngón (3 đốt), ngón cái (2 đốt), móng tay.
// Trục cục bộ: ngón tay duỗi về -Z, mu bàn tay hướng +Y, cẳng tay kéo dài về +Z.

export function createHandKit(THREE, { skin, skinShade, sleeve, trim, nail }) {
  const M = (c, em = 0) => new THREE.MeshLambertMaterial({ color: c, emissive: em });
  const mSkin = skin ?? M(0xd8a081, 0x4a3226);
  const mShade = skinShade ?? M(0xc48a6c, 0x3e281e);
  const mSleeve = sleeve ?? M(0xd9741c, 0x3a1c04);
  const mTrim = trim ?? M(0x3b2a1d);
  const mNail = nail ?? M(0xf6d9cb, 0x5a4a44);

  // viên nang nằm dọc trục -Z, bắt đầu từ gốc khớp
  const capsule = (r, len, mat) => {
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 10), mat);
    m.rotation.x = Math.PI / 2; m.position.z = -(len + 2 * r) / 2 + r * 0.35;
    return m;
  };
  const segLen = (r, len) => len + 2 * r - r * 0.7; // khoảng cách tới khớp kế tiếp (chồng nhẹ để không hở)

  function makeFinger(x, y, z, r, lens, rest) {
    const root = new THREE.Group(); root.position.set(x, y, z);
    const joints = [root];
    let parent = root, rr = r;
    lens.forEach((len, i) => {
      parent.add(capsule(rr, len, mSkin));
      if (i === lens.length - 1) {
        const n = new THREE.Mesh(new THREE.BoxGeometry(rr * 1.35, rr * 0.35, len * .45 + rr * .6), mNail);
        n.position.set(0, rr * .72, -(len + 2 * rr) * .72); parent.add(n);
      }
      if (i < lens.length - 1) {
        const j = new THREE.Group(); j.position.z = -segLen(rr, len); parent.add(j); joints.push(j); parent = j; rr *= 0.9;
      }
    });
    root.userData.joints = joints; root.userData.rest = rest;
    return root;
  }

  function makeHand(side = 1) {            // side: +1 tay phải, -1 tay trái
    const hand = new THREE.Group();
    const pg = new THREE.Group(); hand.add(pg);         // nhóm bàn tay (có thể xoay hướng ngón)

    // lòng bàn tay + mu bàn tay
    const palm = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), mSkin); palm.scale.set(.044, .02, .05); palm.position.set(0, 0, -.012); pg.add(palm);
    const heel = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), mShade); heel.scale.set(.034, .017, .03); heel.position.set(-side * .004, -.004, .022); pg.add(heel);
    const bridge = new THREE.Mesh(new THREE.CapsuleGeometry(.0125, .066, 4, 10), mSkin); bridge.rotation.z = Math.PI / 2; bridge.position.set(0, .002, -.052); pg.add(bridge);

    // 4 ngón: trỏ, giữa, nhẫn, út (từ phía ngón cái ra ngoài)
    const spec = [
      { r: .0112, lens: [.026, .022, .018], dz: 0 },
      { r: .0116, lens: [.030, .025, .019], dz: -.003 },
      { r: .0108, lens: [.027, .023, .018], dz: -.001 },
      { r: .0097, lens: [.021, .018, .015], dz: .004 },
    ];
    const fingers = spec.map((s, i) => {
      const f = makeFinger(0, .0, -.058 + s.dz, s.r, s.lens);
      pg.add(f); return f;
    });
    // đặt ngang: ngón trỏ cạnh ngón cái. Tay phải: ngón cái bên trái (-X) → trỏ ở -X.
    const slotsX = [-.030, -.010, .010, .028];
    fingers.forEach((f, i) => { f.position.x = (side > 0 ? slotsX[i] : -slotsX[i]); });

    // ngón cái
    const th = new THREE.Group(); th.position.set(side > 0 ? -.034 : .034, -.004, -.012); pg.add(th);
    const th1 = new THREE.Group(); th.add(th1);
    th1.add(capsule(.0128, .026, mSkin));
    const th2 = new THREE.Group(); th2.position.z = -segLen(.0128, .026); th1.add(th2);
    th2.add(capsule(.0112, .022, mSkin));
    const tn = new THREE.Mesh(new THREE.BoxGeometry(.015, .005, .014), mNail); tn.position.set(0, .0085, -.026); th2.add(tn);
    const pad = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), mSkin); pad.scale.set(.019, .014, .026); pad.position.set(side > 0 ? -.03 : .03, -.004, -.004); pg.add(pad);

    // cổ tay + tay áo
    const fa = new THREE.Group(); hand.add(fa);
    const wrist = new THREE.Mesh(new THREE.CylinderGeometry(.026, .03, .075, 16), mSkin); wrist.rotation.x = Math.PI / 2; wrist.position.z = .058; fa.add(wrist);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(.042, .056, .42, 20), mSleeve); cuff.rotation.x = Math.PI / 2; cuff.position.z = .305; fa.add(cuff);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.043, .0085, 8, 28), mTrim); ring.position.z = .097; fa.add(ring);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(.0455, .005, 8, 28), mTrim); ring2.position.z = .12; fa.add(ring2);

    const A = (a, b, c) => [a, b, c];
    const POSES = {
      // duỗi tự nhiên, hơi cong
      open: { f: [A(-.10, -.20, -.12), A(-.08, -.22, -.14), A(-.12, -.26, -.16), A(-.16, -.30, -.18)], spread: [-.05, -.01, .03, .08], th: { yaw: .55, c1: -.15, c2: -.2 } },
      // bàn tay trần: lòng bàn tay úp, các ngón mở như đang cạo
      flat: { f: [A(-.05, -.12, -.06), A(-.04, -.12, -.06), A(-.06, -.14, -.08), A(-.08, -.18, -.1)], spread: [-.1, -.03, .04, .11], th: { yaw: .75, c1: -.08, c2: -.1 } },
      // nắm cán dụng cụ (ngón quấn quanh trục Z khi tay xoay 90°)
      grip: { f: [A(-1.15, -1.45, -.95), A(-1.2, -1.5, -1.0), A(-1.22, -1.5, -1.0), A(-1.18, -1.45, -.95)], spread: [0, 0, 0, 0], th: { yaw: .15, c1: -.55, c2: -.7 } },
      // ôm vật tròn (cuộn keo, robot)
      cup: { f: [A(-.75, -.95, -.6), A(-.8, -1.0, -.65), A(-.85, -1.05, -.65), A(-.85, -1.05, -.6)], spread: [-.02, 0, .02, .04], th: { yaw: .4, c1: -.4, c2: -.5 } },
    };
    const mulFinger = [1, 1.04, 1.04, 1.12];
    hand.userData = { fingers, th1, th2, th, POSES, pg, fa, side };
    hand.userData.setPose = (name, amt = 1) => {
      const p = POSES[name] || POSES.open;
      fingers.forEach((f, i) => {
        const js = f.userData.joints;
        js.forEach((j, k) => { j.rotation.x = p.f[i][k] * mulFinger[i] * amt; });
        js[0].rotation.y = p.spread[i] * (side > 0 ? 1 : -1);
      });
      th.rotation.y = (side > 0 ? 1 : -1) * p.th.yaw;
      th1.rotation.x = p.th.c1 * amt; th2.rotation.x = p.th.c2 * amt;
      // ngón cái cuộn vào trong khi nắm
      th1.rotation.z = (side > 0 ? 1 : -1) * (name === 'grip' || name === 'cup' ? .5 : .12) * amt;
    };
    // hướng ngón tay (yaw) và hướng cẳng tay (vector trong hệ tay)
    hand.userData.aim = (fingerYaw, forearmDir) => {
      pg.rotation.y = fingerYaw;
      const d = new THREE.Vector3(...forearmDir).normalize();
      fa.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d);
    };
    hand.userData.setPose('open'); hand.userData.aim(0, [0, 0, 1]);
    return hand;
  }
  return { makeHand };
}
