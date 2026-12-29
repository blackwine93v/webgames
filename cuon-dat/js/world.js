// ===== Thế giới 3D: render, shader cỏ, bầu trời, chòi bản đồ =====
import * as THREE from '../vendor/three.module.js';
import { WORLD, CELL, N } from './config.js';

THREE.ColorManagement.enabled = false;      // toàn bộ màu dùng trực tiếp (không đổi không gian màu)

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const HUT = { tableX: 0, tableZ: -3, lampX: 0, lampY: 2.55, lampZ: -2.8 };
// hộp va chạm [minx,maxx,minz,maxz]
export const BOXES = [
  [-3.25, 3.25, -5.3, -4.95],   // tường sau
  [-3.25, -2.95, -5.3, -0.85],  // tường trái
  [2.95, 3.25, -5.3, -0.85],    // tường phải
  [-1.35, 1.35, -3.85, -2.15],  // bàn
  [1.75, 2.45, -2.15, -1.45],   // thùng
];
export function groundY(x, z) {
  return (x > -3.3 && x < 3.3 && z > -5.3 && z < -0.75) ? 0.18 : 0;
}

/* ---------------- GLSL ---------------- */
const NOISE = `
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.;
  #ifdef LOWQ
  for(int i=0;i<2;i++){ s+=a*noise(p); p*=2.03; a*=.5; }
  #else
  for(int i=0;i<4;i++){ s+=a*noise(p); p*=2.03; a*=.5; }
  #endif
  return s; }
`;

const FOGFN = `
uniform vec3 uSunV,uGlow;
vec3 applyFog(vec3 col, vec3 w){
  vec3 d=w-uCam; float dist=length(d); vec3 vd=d/max(dist,1e-3);
  float f=1.-exp(-uFog*uFog*dist*dist);
  vec3 fc=uFogCol+uGlow*pow(max(dot(vd,uSunV),0.),5.);
  return mix(col,fc,f);
}`;

const GROUND_V = `
varying vec3 vW;
void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;

const GROUND_F = `
uniform sampler2D uMask; uniform float uWorld;
uniform vec3 uSunDir,uSunCol,uAmb,uFogCol,uLampPos,uLampCol,uCam; uniform float uFog,uLamp,uTime;
varying vec3 vW;
${NOISE}
${FOGFN}
float mk(vec2 ij){ vec2 uv=(ij+.5)/${N}.; if(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.) return 0.; return texture2D(uMask,uv).r*255.; }
float boxSd(vec2 p, vec2 c, vec2 h){ vec2 q=abs(p-c)-h; return length(max(q,0.))+min(max(q.x,q.y),0.); }
float hutShadow(vec2 xz){
  vec2 sv=-uSunDir.xz/max(uSunDir.y,.2)*3.1; float s=1e3;
  for(int k=0;k<4;k++){ float t=float(k)/3.; s=min(s,boxSd(xz-sv*t,vec2(0.,-3.),vec2(3.7,2.9))); }
  return 1.-smoothstep(-.2,.9,s);
}
void main(){
  vec2 xz=vW.xz;
  // mặt nạ lột: nội suy song tuyến + nhiễu → mép rách tự nhiên thay vì ô vuông
  vec2 t=(xz/uWorld+.5)*${N}.-.5; vec2 i0=floor(t), f=fract(t);
  float a=mk(i0), b=mk(i0+vec2(1.,0.)), c=mk(i0+vec2(0.,1.)), d=mk(i0+vec2(1.,1.));
  float v=mix(mix(step(.5,a),step(.5,b),f.x),mix(step(.5,c),step(.5,d),f.x),f.y);
  float fr=mix(mix(float(a>.5&&a<1.5),float(b>.5&&b<1.5),f.x),mix(float(c>.5&&c<1.5),float(d>.5&&d<1.5),f.x),f.y);
  float jit=(fbm(xz*7.)-.5)*.55;
  float p=smoothstep(.34,.66,v+jit*(1.-abs(v*2.-1.)*.6));
  float gn=fbm(xz*.35)+.6*fbm(xz*3.1);
  vec3 grass=mix(vec3(.10,.17,.05),vec3(.27,.34,.10),gn);
  grass*=.94+.12*sin(xz.x*.9+gn*6.)*sin(xz.y*.8);       // sọc cắt cỏ nhẹ
  float dn=fbm(xz*9.);
  vec3 dirt=mix(vec3(.10,.08,.06),vec3(.34,.27,.20),dn);
  #ifndef LOWQ
  float sp=step(.80,hash(floor(xz*55.)));
  dirt*=.82+.55*sp;
  float pebble=smoothstep(.86,.9,fbm(xz*22.)); dirt=mix(dirt,vec3(.42,.38,.33),pebble*.55);
  #endif
  dirt*=1.-.38*fr;                                       // đất mới lột còn ẩm → sẫm hơn
  float rim=p*(1.-smoothstep(.5,1.,v));                  // vành đất sát mép
  float halo=(1.-p)*smoothstep(.0,.55,v);                // cỏ sát mép: rễ xơ xác
  vec3 col=mix(grass,dirt,p);
  col*=1.-rim*.55;
  col=mix(col,vec3(.42,.40,.14),halo*.35);
  float sh=hutShadow(xz);
  float dl=distance(vW,uLampPos);
  vec3 light=uAmb+uSunCol*max(uSunDir.y,0.)*(1.-sh*.8)+uLampCol*uLamp*2.2/(1.+dl*dl*.07);
  col*=light;
  col=applyFog(col,vW);
  gl_FragColor=vec4(col,1.);
}`;

const GRASS_V = `
attribute vec3 aOff;
uniform vec3 uCam; uniform float uR,uTime,uWorld,uHeight,uFog,uLamp;
uniform sampler2D uMask; uniform vec4 uPeel;
uniform vec3 uSunCol,uAmb,uFogCol,uLampPos,uLampCol;
varying vec3 vCol;
float h11(float n){ return fract(sin(n)*43758.5453); }
${FOGFN}
void main(){
  vec2 base=aOff.xy; float seed=aOff.z;
  vec2 p=base+2.*uR*floor((uCam.xz-base)/(2.*uR)+.5);
  vec2 uv=p/uWorld+.5; float peeled=0.;
  if(uv.x>0.&&uv.x<1.&&uv.y>0.&&uv.y<1.) peeled=step(.001,texture2D(uMask,uv).r);
  vec2 pd=p-uCam.xz; float dist=length(pd);
  float fade=1.-smoothstep(uR*.7,uR,dist);
  float r1=h11(seed*1.7), r2=h11(seed*3.1), r3=h11(seed*7.3);
  float region=.8+.35*sin(p.x*.11+1.)*sin(p.y*.13);
  float h=(.5+.8*r1)*uHeight*region*fade*(1.-peeled);
  float ang=r2*6.2831853;
  vec2 dir=vec2(cos(ang),sin(ang)); vec2 perp=vec2(-dir.y,dir.x);
  float t=position.y;
  float w=position.x*(.05+.035*r3)*(1.-t*.88);
  float wind=sin(uTime*1.5+p.x*.35+p.y*.27)*.6+sin(uTime*2.6+p.x*.9+r1*3.)*.25;
  // cỏ bị giẫm: cúi xuống và ngả ra xa người chơi
  float push=1.-smoothstep(.2,1.5,dist); vec2 pdir=pd/max(dist,.001);
  // vùng đang lột: cỏ rung mạnh, co lại theo tiến độ
  vec2 q=abs(p-uPeel.xy); float inP=step(max(q.x,q.y),uPeel.z)*step(.001,uPeel.w);
  h*=(1.-push*.5)*(1.-inP*.3*uPeel.w);
  vec2 lean=dir*((.2+.5*r3)*t*t*h)+vec2(wind*.16,wind*.09)*t*t*h+pdir*push*t*h*.9;
  lean+=vec2(sin(uTime*58.+seed*5.),cos(uTime*49.+seed*3.))*inP*(.05+.12*uPeel.w)*t*t*h;
  vec3 wp=vec3(p.x,t*h,p.y);
  wp.xz+=perp*w+lean;
  float dry=r2*r3;
  vec3 bot=vec3(.06,.10,.03), tip=mix(vec3(.38,.50,.14),vec3(.62,.55,.24),dry);
  float fl=step(.987,r1*.7+r3*.3)*smoothstep(.55,.8,t);         // hoa dại li ti
  tip=mix(tip,mix(vec3(.95,.88,.35),vec3(.9,.9,.95),step(.5,r2)),fl);
  vec3 col=mix(bot,tip,t*(.7+.3*r1));
  float dl=distance(wp,uLampPos);
  vec3 light=uAmb+uSunCol*.75+uLampCol*uLamp*2./(1.+dl*dl*.07);
  col*=light*(.55+.45*t);
  vec3 vd=normalize(wp-uCam);
  col+=uGlow*pow(max(dot(vd,uSunV),0.),3.)*t*t*.55*(1.-fl);      // nắng xuyên qua lá
  col=applyFog(col,wp);
  vCol=col;
  gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
}`;
const GRASS_F = `varying vec3 vCol; void main(){ gl_FragColor=vec4(vCol,1.); }`;

const SKY_V = `varying vec3 vDir; void main(){ vDir=position; gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }`;
const SKY_F = `
uniform vec3 uZen,uHor,uSunDir,uSunCol,uCloud; uniform float uDay,uTime;
varying vec3 vDir;
${NOISE}
void main(){
  vec3 d=normalize(vDir);
  float h=clamp(d.y,0.,1.);
  vec3 col=mix(uHor,uZen,pow(h,.5));
  float s=max(dot(d,uSunDir),0.);
  col+=uSunCol*(pow(s,1200.)*5.+pow(s,12.)*.25*uDay+pow(s,3.)*.10);
  #ifndef LOWQ
  if(d.y>0.){
    vec2 uv=d.xz/(d.y+.18)*1.3+vec2(uTime*.01,0.);
    float c=smoothstep(.48,.78,fbm(uv*1.4));
    col=mix(col,uCloud,c*.55*smoothstep(0.,.2,d.y));
  }
  #endif
  if(d.y<0.) col=mix(uHor,uHor*.85,clamp(-d.y*5.,0.,1.));
  gl_FragColor=vec4(col,1.);
}`;

/* ---------------- canvas textures ---------------- */
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
const rnd = (a, b) => a + Math.random() * (b - a);
function woodTex() {
  return canvasTex(256, 256, (g, w, h) => {
    for (let i = 0; i < 8; i++) {
      const l = 40 + rnd(-6, 6);
      g.fillStyle = `hsl(28,${35 + rnd(-5, 5)}%,${l}%)`; g.fillRect(i * 32, 0, 32, h);
      g.fillStyle = '#00000055'; g.fillRect(i * 32, 0, 2, h);
      for (let k = 0; k < 14; k++) { g.fillStyle = `rgba(30,15,5,${rnd(.05, .18)})`; g.fillRect(i * 32 + rnd(2, 28), rnd(0, h), rnd(1, 2), rnd(20, 90)); }
    }
  });
}
function metalTex() {
  return canvasTex(128, 128, (g, w, h) => {
    for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#8b9296' : '#6f777b'; g.fillRect(i * 8, 0, 8, h); }
    for (let k = 0; k < 60; k++) { g.fillStyle = `rgba(110,60,30,${rnd(.04, .14)})`; g.fillRect(rnd(0, w), rnd(0, h), rnd(2, 12), rnd(2, 30)); }
  });
}
function signTex() {
  return canvasTex(1024, 160, (g, w, h) => {
    g.fillStyle = '#2b1d12'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#e7c46a'; g.lineWidth = 8; g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = '#f2d98a'; g.font = 'bold 74px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('VIỆN ĐỊA ĐỒ HOÀN HẢO', w / 2, h / 2 + 4);
  });
}

/* ---------------- tạo thế giới ---------------- */
export function createWorld(cfg) {
  const { low, grassCount, GR, dpr, aa } = cfg;
  const canvas = document.getElementById('gl');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.setPixelRatio(dpr);
  renderer.setSize(innerWidth, innerHeight, false);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.05, 1500);
  camera.rotation.order = 'YXZ';
  scene.add(camera);

  /* ----- mặt nạ cuộn cỏ: 0 cỏ, 1 đã lột (chưa dán), 2 đã trải, 3 khu dọn sẵn ----- */
  const mask = new Uint8Array(N * N);
  const maskTex = new THREE.DataTexture(mask, N, N, THREE.RedFormat, THREE.UnsignedByteType);
  maskTex.minFilter = maskTex.magFilter = THREE.NearestFilter;
  maskTex.generateMipmaps = false; maskTex.unpackAlignment = 1; maskTex.needsUpdate = true;

  const U = {
    uMask: { value: maskTex }, uWorld: { value: WORLD },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() },
    uAmb: { value: new THREE.Color() }, uFogCol: { value: new THREE.Color() }, uFog: { value: 0.011 },
    uLampPos: { value: new THREE.Vector3(HUT.lampX, HUT.lampY, HUT.lampZ) }, uLampCol: { value: new THREE.Color(1, .62, .28) },
    uLamp: { value: 0 }, uCam: { value: new THREE.Vector3() }, uTime: { value: 0 },
    uR: { value: GR }, uHeight: { value: 1.0 },
    uPx: { value: 600 }, uSunV: { value: new THREE.Vector3(0, 1, 0) }, uGlow: { value: new THREE.Color() }, uPeel: { value: new THREE.Vector4(0, 0, 0, 0) },
  };
  const defs = low ? { LOWQ: 1 } : {};

  /* ----- mặt đất ----- */
  const groundGeo = new THREE.PlaneGeometry(1400, 1400); groundGeo.rotateX(-Math.PI / 2);
  const ground = new THREE.Mesh(groundGeo, new THREE.ShaderMaterial({ uniforms: U, vertexShader: GROUND_V, fragmentShader: GROUND_F, defines: defs }));
  ground.frustumCulled = false; scene.add(ground);

  /* ----- cỏ (instanced, bao quanh người chơi) ----- */
  const bg = new THREE.InstancedBufferGeometry();
  bg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-.5, 0, 0, .5, 0, 0, -.42, .55, 0, .42, .55, 0, 0, 1, 0]), 3));
  bg.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
  const off = new Float32Array(grassCount * 3);
  for (let i = 0; i < grassCount; i++) { off[i * 3] = Math.random() * 2 * GR; off[i * 3 + 1] = Math.random() * 2 * GR; off[i * 3 + 2] = Math.random() * 1000; }
  bg.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 3));
  bg.instanceCount = grassCount;
  const grass = new THREE.Mesh(bg, new THREE.ShaderMaterial({ uniforms: U, vertexShader: GRASS_V, fragmentShader: GRASS_F, side: THREE.DoubleSide }));
  grass.frustumCulled = false; scene.add(grass);

  /* ----- bầu trời ----- */
  const SU = {
    uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3() },
    uSunCol: { value: new THREE.Color() }, uCloud: { value: new THREE.Color() }, uDay: { value: 1 }, uTime: U.uTime,
  };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 16),
    new THREE.ShaderMaterial({ uniforms: SU, vertexShader: SKY_V, fragmentShader: SKY_F, side: THREE.BackSide, depthWrite: false, defines: defs }));
  sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);

  const starPos = new Float32Array(900 * 3);
  for (let i = 0; i < 900; i++) {
    const a = Math.random() * 6.2832, y = 0.05 + Math.random() * 0.95, r = Math.sqrt(1 - y * y);
    starPos.set([Math.cos(a) * r * 950, y * 950, Math.sin(a) * r * 950], i * 3);
  }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.8, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false }));
  stars.frustumCulled = false; scene.add(stars);
  const moon = new THREE.Mesh(new THREE.SphereGeometry(22, 16, 12), new THREE.MeshBasicMaterial({ color: 0xe8efff, fog: false }));
  scene.add(moon);

  /* ----- núi xa (2 lớp, chuyển sắc về màu sương) ----- */
  const MU = { uCol: { value: new THREE.Color() }, uFogC: { value: new THREE.Color() }, uMix: { value: 0 } };
  const mountMats = [];
  function mountRing(R, seed, hs, mixK) {
    const segs = 200, mv = [], mi = [];
    for (let i = 0; i <= segs; i++) {
      const a = i / segs * Math.PI * 2;
      const hh = hs * (22 + 38 * Math.abs(Math.sin(a * 3.1 + seed)) * Math.abs(Math.sin(a * 1.3 + seed * .5)) + 18 * Math.sin(a * 11 + seed) * Math.sin(a * 7) + 12 * Math.sin(a * 23 + seed));
      mv.push(Math.cos(a) * R, -20, Math.sin(a) * R, Math.cos(a) * R, Math.max(hh, 8 * hs), Math.sin(a) * R);
      if (i < segs) { const k = i * 2; mi.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(mv, 3)); g.setIndex(mi);
    const m = new THREE.ShaderMaterial({
      uniforms: { uCol: MU.uCol, uFogC: MU.uFogC, uK: { value: mixK } },
      vertexShader: 'varying float vY; void main(){ vY=position.y; gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }',
      fragmentShader: 'uniform vec3 uCol,uFogC; uniform float uK; varying float vY; void main(){ float t=smoothstep(-10.,60.,vY); vec3 c=mix(uFogC,uCol,t*(1.-uK)); c=mix(c,uFogC,uK*.55); gl_FragColor=vec4(c,1.); }',
      side: THREE.DoubleSide, depthWrite: false,
    });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = -5; scene.add(mesh); mountMats.push(mesh); return mesh;
  }
  const mount = mountRing(720, 1, 1, 0.0), mount2 = mountRing(900, 4.3, 1.5, 0.55);

  /* ----- đom đóm ban đêm / phấn hoa ban ngày (chạy hoàn toàn trên GPU) ----- */
  const NM = low ? 70 : 150, mSeed = new Float32Array(NM * 3);
  for (let i = 0; i < NM * 3; i++) mSeed[i] = Math.random();
  const mg2 = new THREE.BufferGeometry(); mg2.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NM * 3), 3)); mg2.setAttribute('aSeed', new THREE.BufferAttribute(mSeed, 3));
  const MOTE = { uCam: U.uCam, uTime: U.uTime, uNight: { value: 0 }, uScale: U.uPx };
  const motes = new THREE.Points(mg2, new THREE.ShaderMaterial({
    uniforms: MOTE, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec3 aSeed; uniform vec3 uCam; uniform float uTime,uNight,uScale; varying float vA; varying vec3 vC;
      void main(){
        float R=13.; vec3 base=vec3(aSeed.x*2.*R,0.,aSeed.z*2.*R);
        vec3 w=base; w.xz+=2.*R*floor((uCam.xz-base.xz)/(2.*R)+.5);
        w.y=.35+aSeed.y*3.2+sin(uTime*.6+aSeed.x*30.)*.35; w.xz+=vec2(sin(uTime*.35+aSeed.y*40.),cos(uTime*.3+aSeed.z*50.))*.9;
        float d=length(w.xz-uCam.xz); float edge=1.-smoothstep(R*.6,R,d);
        float blink=pow(.5+.5*sin(uTime*(1.2+aSeed.z*2.)+aSeed.x*60.),2.5);
        float night=uNight, day=1.-uNight;
        vA=edge*(night*(.25+.75*blink)+day*.22);
        vC=mix(vec3(.9,.95,.8),vec3(.75,1.,.35),night);
        vec4 mv=viewMatrix*vec4(w,1.); gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp((night*.16+day*.05)*uScale/max(-mv.z,.3),1.,40.);
      }`,
    fragmentShader: `varying float vA; varying vec3 vC; void main(){ float d=length(gl_PointCoord-.5); float a=smoothstep(.5,.0,d); gl_FragColor=vec4(vC*a*vA,1.); }`,
  }));
  motes.frustumCulled = false; scene.add(motes);

  /* ----- ánh sáng cho vật thể thường ----- */
  const hemi = new THREE.HemisphereLight(0xbfd8ff, 0x403020, 1); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 1); scene.add(sun);
  const lamp = new THREE.PointLight(0xffb060, 0, 22, 1.6); lamp.position.set(HUT.lampX, HUT.lampY - .2, HUT.lampZ); scene.add(lamp);

  /* ----- chòi bản đồ ----- */
  const hut = new THREE.Group(); scene.add(hut);
  const tWood = woodTex(), tMetal = metalTex();
  const mWood = new THREE.MeshLambertMaterial({ map: tWood });
  const mDark = new THREE.MeshLambertMaterial({ color: 0x4a3626 });
  const mMetal = new THREE.MeshLambertMaterial({ map: tMetal });
  const box = (w, h, d, x, y, z, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); hut.add(m); return m; };
  box(6.6, .18, 4.6, 0, .09, -3.0, mWood);                 // sàn
  box(6.6, 2.9, .2, 0, 1.6, -5.1, mWood);                  // tường sau
  box(.2, 2.9, 4.4, -3.1, 1.6, -3.0, mWood);               // tường trái
  box(.2, 2.9, 4.4, 3.1, 1.6, -3.0, mWood);                // tường phải
  const roof = box(7.4, .14, 5.8, 0, 3.12, -3.0, mMetal); roof.rotation.x = 0.07;
  for (const [x, z] of [[-3.1, -0.85], [3.1, -0.85]]) box(.22, 3, .22, x, 1.6, z, mDark); // cột trước
  const signMat = new THREE.MeshLambertMaterial({ map: signTex() });
  box(4.6, .7, .1, 0, 2.7, -0.78, signMat);
  // bảng treo dụng cụ
  const board = box(3.4, 1.7, .06, 0, 1.75, -4.96, new THREE.MeshLambertMaterial({ color: 0xb78b57 }));
  const tm = new THREE.MeshLambertMaterial({ color: 0x2b2b2b });
  for (const [x, h] of [[-1.1, .7], [-.4, .9], [.35, .55], [1.1, 1.0]]) { box(.05, h, .03, x, 1.95 - h / 2 + .45, -4.9, tm); box(.22, .06, .03, x, 1.95 - h + .45, -4.9, tm); }
  // bàn bản đồ
  const tableCanvas = document.createElement('canvas'); tableCanvas.width = 960; tableCanvas.height = 600;
  const tableTex = new THREE.CanvasTexture(tableCanvas);
  const topMats = [mDark, mDark, new THREE.MeshLambertMaterial({ map: tableTex }), mDark, mDark, mDark];
  const top = new THREE.Mesh(new THREE.BoxGeometry(2.5, .09, 1.6), topMats); top.position.set(0, .18 + .92, HUT.tableZ); hut.add(top);
  box(2.62, .06, 1.72, 0, .18 + .87, HUT.tableZ, new THREE.MeshLambertMaterial({ color: 0x6b4a2b }));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(.09, .9, .09, sx * 1.15, .18 + .45, HUT.tableZ + sz * .7, new THREE.MeshLambertMaterial({ color: 0x1b1b1b }));
  box(.7, .6, .7, 2.1, .48, -1.8, new THREE.MeshLambertMaterial({ color: 0x2f9a93 }));   // thùng xanh
  box(.76, .06, .76, 2.1, .81, -1.8, new THREE.MeshLambertMaterial({ color: 0x23756f }));
  // đèn
  const cord = box(.03, .5, .03, HUT.lampX, 2.9, HUT.lampZ, mDark);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(.12, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffe0a0 })); bulb.position.set(HUT.lampX, HUT.lampY, HUT.lampZ); hut.add(bulb);
  const glowTex = canvasTex(128, 128, (g, w, h) => { const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(255,220,150,1)'); gr.addColorStop(.25, 'rgba(255,170,80,.45)'); gr.addColorStop(1, 'rgba(255,140,40,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false, opacity: 0 }));
  glow.position.copy(bulb.position); glow.scale.setScalar(2.6); hut.add(glow);

  /* ----- hàng rào quanh khu vực ----- */
  const half = WORLD / 2 - 0.3, step = 4, nPost = Math.round(WORLD / step);
  const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(.14, 1.3, .14), mWood, nPost * 4);
  const dm = new THREE.Object3D(); let pi = 0;
  for (let s = 0; s < 4; s++) for (let i = 0; i < nPost; i++) {
    const u = -half + i * step; const x = s < 2 ? u : (s === 2 ? -half : half), z = s < 2 ? (s === 0 ? -half : half) : u;
    dm.position.set(x, .65, z); dm.updateMatrix(); posts.setMatrixAt(pi++, dm.matrix);
  }
  scene.add(posts);
  for (const y of [.5, 1.0]) for (const [w, d, x, z] of [[WORLD, .06, 0, -half], [WORLD, .06, 0, half], [.06, WORLD, -half, 0], [.06, WORLD, half, 0]]) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(w, .08, d), mWood); r.position.set(x, y, z); scene.add(r);
  }

  /* ----- bản đồ (canvas 800×800, 1 pixel = 2×2 ô) ----- */
  const MS = N / 2;
  const mapCanvas = document.getElementById('mapCanvas');
  const mctx = mapCanvas.getContext('2d');
  const mapImg = mctx.createImageData(MS, MS);
  const px = (x, y, r, g, b) => { const k = (y * MS + x) * 4; mapImg.data[k] = r; mapImg.data[k + 1] = g; mapImg.data[k + 2] = b; mapImg.data[k + 3] = 255; };
  function paintPx(x, y, v) {
    const g = (x % 80 === 0 || y % 80 === 0);
    if (v === 2) { const n = ((x * 7 + y * 13) % 9) * 2; px(x, y, 112 + n, 168 + n, 58); }
    else if (v === 1) px(x, y, 132, 96, 66);
    else if (v === 3) px(x, y, 176, 150, 112);
    else if (g) px(x, y, 214, 202, 172); else px(x, y, 234, 224, 198);
  }
  for (let y = 0; y < MS; y++) for (let x = 0; x < MS; x++) paintPx(x, y, 0);
  function refreshMap(i0, j0, i1, j1) {
    const x0 = clamp(i0 >> 1, 0, MS - 1), x1 = clamp(i1 >> 1, 0, MS - 1), y0 = clamp(j0 >> 1, 0, MS - 1), y1 = clamp(j1 >> 1, 0, MS - 1);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const a = (y * 2) * N + x * 2;
      paintPx(x, y, Math.max(mask[a], mask[a + 1], mask[a + N], mask[a + N + 1]));
    }
    mctx.putImageData(mapImg, 0, 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
  }
  function updateTable() {
    const g = tableCanvas.getContext('2d');
    g.fillStyle = '#e8dcc0'; g.fillRect(0, 0, 960, 600);
    g.imageSmoothingEnabled = false; g.drawImage(mapCanvas, 180, 0, 600, 600);
    g.strokeStyle = '#6b4a2b'; g.lineWidth = 6; g.strokeRect(183, 3, 594, 594);
    tableTex.needsUpdate = true;
  }

  /* ----- ngày / đêm ----- */
  const c = { nZen: new THREE.Color(.01, .02, .06), dZen: new THREE.Color(.22, .46, .85), nHor: new THREE.Color(.04, .06, .12), dHor: new THREE.Color(.70, .82, .92), tw: new THREE.Color(1, .45, .18),
    nAmb: new THREE.Color(.13, .16, .27), dAmb: new THREE.Color(.40, .45, .52), sunDay: new THREE.Color(1, .96, .86), sunLow: new THREE.Color(1, .58, .3), moon: new THREE.Color(.30, .38, .6) };
  const tmp = new THREE.Color(), sunDir = new THREE.Vector3(), tmp2 = new THREE.Vector3();
  let nightF = 0;
  function applyTime(tod) {
    const a = (tod - 0.25) * Math.PI * 2;
    sunDir.set(Math.cos(a) * 0.85, Math.sin(a), 0.5).normalize();
    const e = sunDir.y;
    const day = smooth(-0.1, 0.25, e), twi = Math.exp(-(e * e) / 0.012) * 0.8;
    nightF = 1 - day;
    SU.uZen.value.copy(c.nZen).lerp(c.dZen, day);
    SU.uHor.value.copy(c.nHor).lerp(c.dHor, day).lerp(c.tw, twi * .55);
    SU.uDay.value = day; SU.uSunDir.value.copy(sunDir);
    SU.uSunCol.value.copy(c.sunLow).lerp(c.sunDay, smooth(0, .4, e));
    SU.uCloud.value.set(.95, .95, .98).multiplyScalar(.25 + .75 * day).lerp(c.tw, twi * .5);
    U.uFogCol.value.copy(SU.uHor.value).multiplyScalar(.9);
    U.uAmb.value.copy(c.nAmb).lerp(c.dAmb, day);
    const dirCol = new THREE.Color().copy(c.sunLow).lerp(c.sunDay, smooth(0, .4, e)).multiplyScalar(day * .8);
    dirCol.add(tmp.copy(c.moon).multiplyScalar(nightF * .55));
    U.uSunCol.value.copy(dirCol);
    const useMoon = e < -0.02; U.uSunDir.value.copy(sunDir); if (useMoon) U.uSunDir.value.negate();
    U.uSunDir.value.y = Math.max(U.uSunDir.value.y, .25);
    U.uLamp.value = nightF;
    lamp.intensity = 7 * nightF; bulb.material.color.setScalar(.35 + .65 * nightF).multiply(new THREE.Color(1, .88, .62));
    hemi.color.copy(SU.uZen.value).lerp(new THREE.Color(1, 1, 1), .4); hemi.groundColor.copy(U.uAmb.value).multiplyScalar(.6);
    hemi.intensity = Math.PI * (.35 + .5 * day);
    sun.color.copy(dirCol); sun.intensity = Math.PI; sun.position.copy(U.uSunDir.value).multiplyScalar(100);
    stars.material.opacity = clamp(nightF * 1.3 - .2, 0, 1);
    MU.uCol.value.copy(SU.uHor.value).multiplyScalar(.55); MU.uFogC.value.copy(U.uFogCol.value);
    const lightV = e >= -0.02 ? sunDir : tmp2.copy(sunDir).negate(); U.uSunV.value.copy(lightV);
    U.uGlow.value.copy(dirCol).multiplyScalar(.55); MOTE.uNight.value = nightF;
    glow.material.opacity = nightF * .9;
    moon.position.copy(sunDir).multiplyScalar(-850); moon.visible = e < 0.1;
    return { day, nightF, e };
  }

  /* ----- hậu kỳ: render ra texture (MSAA) → vignette, bloom nhẹ, quang sai, dither ----- */
  const gl2 = renderer.capabilities.isWebGL2;
  const rt = new THREE.WebGLRenderTarget(4, 4, { samples: (aa && gl2) ? 4 : 0, depthBuffer: true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
  const PU = {
    tDiffuse: { value: rt.texture }, uRes: { value: new THREE.Vector2(4, 4) }, uTime: U.uTime,
    uAber: { value: 0 }, uVig: { value: low ? .38 : .45 }, uFlash: { value: 0 }, uSat: { value: 1.1 }, uCon: { value: .3 }, uBlur: { value: 0 }, uBloom: { value: low ? 0 : .32 }, uBright: { value: 1 },
  };
  const postMat = new THREE.ShaderMaterial({
    uniforms: PU, depthTest: false, depthWrite: false, defines: low ? { LOWQ: 1 } : {},
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: `
      uniform sampler2D tDiffuse; uniform vec2 uRes; uniform float uTime,uAber,uVig,uFlash,uSat,uCon,uBlur,uBloom,uBright;
      varying vec2 vUv;
      float hsh(vec2 p){ p=fract(p*vec2(443.897,441.423)); p+=dot(p,p.yx+19.19); return fract((p.x+p.y)*p.x); }
      void main(){
        vec2 c=vUv-.5; float r2=dot(c,c);
        vec2 ab=c*uAber*(.3+r2*2.2);
        vec3 col;
        if(uBlur>.001){
          col=vec3(0.); for(int k=0;k<5;k++){ vec2 o=c*uBlur*float(k)*.012*(.4+r2*3.); col+=texture2D(tDiffuse,vUv-o).rgb; } col/=5.;
        } else {
          col.r=texture2D(tDiffuse,vUv-ab).r; col.g=texture2D(tDiffuse,vUv).g; col.b=texture2D(tDiffuse,vUv+ab).b;
        }
        #ifndef LOWQ
        vec3 bl=vec3(0.); vec2 px=1./uRes;
        for(int k=0;k<8;k++){ float a=float(k)*.7854; vec2 d=vec2(cos(a),sin(a));
          vec3 s1=texture2D(tDiffuse,vUv+d*px*4.).rgb, s2=texture2D(tDiffuse,vUv+d*px*11.).rgb;
          bl+=s1*smoothstep(.78,1.,dot(s1,vec3(.333)))+s2*smoothstep(.78,1.,dot(s2,vec3(.333))); }
        col+=bl*uBloom*.0625*vec3(1.,.96,.88);
        #endif
        col*=uBright;
        col=mix(col,col*col*(3.-2.*col),uCon);                  // đường cong tương phản mềm
        float l=dot(col,vec3(.299,.587,.114)); col=mix(vec3(l),col,uSat);
        col*=1.-uVig*smoothstep(.18,.62,length(c*vec2(1.,.85))*1.15);
        col+=uFlash*vec3(1.,.93,.7)*(1.-smoothstep(0.,.9,length(c)*1.5));
        col+=(hsh(gl_FragCoord.xy+fract(uTime)*91.)-.5)/200.;   // dither chống vệt màu ở bầu trời
        gl_FragColor=vec4(col,1.);
      }`,
  });
  const postScene = new THREE.Scene(), postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const postQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMat); postQuad.frustumCulled = false; postScene.add(postQuad);
  let rtScale = 1; const dbSize = new THREE.Vector2();
  function sizeRT() {
    renderer.getDrawingBufferSize(dbSize);
    const w = Math.max(2, Math.round(dbSize.x * rtScale)), h = Math.max(2, Math.round(dbSize.y * rtScale));
    rt.setSize(w, h); PU.uRes.value.set(w, h); U.uPx.value = h / (2 * Math.tan(72 * Math.PI / 360));
  }
  function setScale(v) { v = clamp(v, 0.5, 1); if (Math.abs(v - rtScale) > 1e-3) { rtScale = v; sizeRT(); } }
  function resize() {
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight, false); sizeRT();
  }
  addEventListener('resize', resize);
  sizeRT();

  function frame(t) {
    U.uTime.value = t; U.uCam.value.copy(camera.position);
    sky.position.copy(camera.position); stars.position.copy(camera.position);
    mount.position.set(camera.position.x, 0, camera.position.z); mount2.position.copy(mount.position);
    moon.position.copy(sunDir).multiplyScalar(-850).add(camera.position);
    renderer.setRenderTarget(rt); renderer.render(scene, camera);
    renderer.setRenderTarget(null); renderer.render(postScene, postCam);
  }

  return { THREE, renderer, scene, camera, mask, maskTex, U, PU, setScale, getScale: () => rtScale, sizeRT, applyTime, frame, refreshMap, updateTable, mapCanvas, resize, lamp, hut, getNight: () => nightF };
}
