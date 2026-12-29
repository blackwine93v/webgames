// ===== Hằng số & dữ liệu game =====
export const WORLD = 160;          // mét, khu vực chơi (vuông)
export const CELL = 0.1;           // mét / ô
export const N = WORLD / CELL;     // 1600 ô mỗi chiều
export const CELL_AREA = CELL * CELL;
export const PRICE = 10000;        // $ / m²  (1 cm² = $1)
export const EARTH = 5.1e14;       // m² bề mặt Trái Đất

export const BAG_CAPS = [0.4, 1, 3, 8, 20, 50, 120, 300, 800, 2000, 5000];

export const TOOL_INFO = {
  hand:   { name: 'Đôi tay',               size: 0.30, icon: '🖐️' },
  butter: { name: 'Dao bơ',                size: 0.55, icon: '🧈' },
  putty:  { name: 'Dao trét tường',        size: 1.00, icon: '🔪' },
  floor:  { name: 'Xẻng cạo sàn',          size: 1.70, icon: '🧹' },
  wall:   { name: 'Dao cạo giấy dán tường', size: 2.80, icon: '📏' },
  giant:  { name: 'Lưỡi ủi khổng lồ',      size: 4.50, icon: '🚜' },
};
export const TOOL_CHAIN = ['butter', 'putty', 'floor', 'wall', 'giant'];

// công thức theo cấp
export const F = {
  speed: l => 1.4 ** l,
  bag: l => BAG_CAPS[l],
  move: l => 4.2 * 1.12 ** l,
  sprint: l => 1.5 + 0.2 * l,
  tapeW: l => 1.2 + 0.6 * l,
  tapeLen: l => 10 + 8 * l,
  tapeCd: l => 9 * 0.8 ** l,
  rSpeed: l => 0.5 * 1.35 ** l,
  rBin: l => 2 * 2.5 ** l,
  vacR: l => 3 + 1.8 * l,
  vacCd: l => 12 * 0.8 ** l,
  price: l => 1 + 0.2 * l,
};

const G = (b, m) => l => Math.round(b * Math.pow(m, l));
const f1 = v => (+v).toFixed(v < 10 ? 2 : v < 100 ? 1 : 0).replace('.', ',');

// x,y = vị trí trên cây (đơn vị lưới); parent = nút cần có trước; need = điều kiện phụ
export const UPG = [
  // --- dụng cụ cầm tay (nhánh trái)
  { id: 'butter', name: 'Dao bơ', icon: '🧈', max: 1, cost: G(350, 1), parent: 'root', x: -1, y: 0,
    about: 'Lột miếng 0,55 × 0,55 m mỗi lần.' },
  { id: 'putty', name: 'Dao trét tường', icon: '🔪', max: 1, cost: G(13000, 1), parent: 'butter', x: -2, y: 0,
    about: 'Lột miếng 1,0 × 1,0 m mỗi lần.' },
  { id: 'floor', name: 'Xẻng cạo sàn', icon: '🧹', max: 1, cost: G(150000, 1), parent: 'putty', x: -3, y: 0,
    about: 'Lột miếng 1,7 × 1,7 m mỗi lần.' },
  { id: 'wall', name: 'Dao cạo giấy dán tường', icon: '📏', max: 1, cost: G(900000, 1), parent: 'floor', x: -4, y: 0,
    about: 'Lột miếng 2,8 × 2,8 m mỗi lần.' },
  { id: 'giant', name: 'Lưỡi ủi khổng lồ', icon: '🚜', max: 1, cost: G(6000000, 1), parent: 'wall', x: -5, y: 0,
    about: 'Lột miếng 4,5 × 4,5 m mỗi lần.' },

  // --- tốc độ lột & giá bán (nhánh trên)
  { id: 'speed', name: 'Tốc độ lột', icon: '⚡', max: 8, cost: G(600, 3.2), parent: 'root', x: 1, y: -1,
    about: 'Mỗi cú lột nhanh hơn.', fmt: l => `×${f1(F.speed(l))}` },
  { id: 'price', name: 'Hợp đồng bản đồ', icon: '💰', max: 6, cost: G(50000, 4), parent: 'root', x: 0, y: -1,
    about: 'Cục Bản Đồ trả giá cao hơn cho mỗi m².', fmt: l => `×${f1(F.price(l))}` },

  // --- băng dính
  { id: 'tape', name: 'Cuộn băng dính', icon: '🧻', max: 1, cost: G(150000, 1), parent: 'speed', x: 2, y: -1,
    about: 'Kỹ năng [2]: tung cuộn băng dính, bóc cả dải cỏ dài về phía trước.' },
  { id: 'tapesize', name: 'Băng dính bản rộng', icon: '↔️', max: 5, cost: G(200000, 3.2), parent: 'tape', x: 3, y: -1,
    about: 'Dải băng dính rộng và dài hơn.', fmt: l => `${f1(F.tapeW(l))} × ${F.tapeLen(l)} m` },
  { id: 'tapecd', name: 'Hồi băng dính', icon: '⏱️', max: 5, cost: G(300000, 3.4), parent: 'tapesize', x: 4, y: -1,
    about: 'Giảm thời gian hồi chiêu.', fmt: l => `${f1(F.tapeCd(l))} s` },

  // --- robot
  { id: 'robot', name: 'Robot lột cỏ', icon: '🤖', max: 1, cost: G(1100000, 1), parent: 'tape', x: 2, y: -2,
    about: 'Kỹ năng [4]: đặt robot tự đi lột cỏ. Thùng đầy thì mang về chòi.' },
  { id: 'robotcount', name: 'Thêm robot', icon: '🤖', max: 2, cost: G(3000000, 3), parent: 'robot', x: 3, y: -2,
    about: 'Được đặt nhiều robot cùng lúc.', fmt: l => `${1 + l} robot` },
  { id: 'robotspeed', name: 'Tốc độ robot', icon: '🏎️', max: 6, cost: G(1500000, 2.8), parent: 'robotcount', x: 4, y: -2,
    about: 'Robot chạy nhanh hơn.', fmt: l => `${f1(F.rSpeed(l))} m/s` },
  { id: 'robotbin', name: 'Thùng robot', icon: '🗑️', max: 6, cost: G(1000000, 3), parent: 'robotspeed', x: 5, y: -2,
    about: 'Thùng chứa của robot lớn hơn.', fmt: l => `${f1(F.rBin(l))} m²` },
  { id: 'robotauto', name: 'Robot tự đổ thùng', icon: '🔁', max: 1, cost: G(3500000, 1), parent: 'robotbin', x: 6, y: -2,
    about: 'Robot tự chạy về chòi bán cỏ rồi quay lại làm tiếp.' },

  // --- túi & di chuyển (nhánh dưới)
  { id: 'bag', name: 'Túi đựng cỏ', icon: '🎒', max: 10, cost: G(800, 3.4), parent: 'root', x: 1, y: 1,
    about: 'Mang được nhiều cỏ hơn mỗi chuyến.', fmt: l => `${f1(F.bag(l))} m²` },
  { id: 'move', name: 'Tốc độ chạy bộ', icon: '👟', max: 6, cost: G(1500, 3), parent: 'bag', x: 2, y: 1,
    about: 'Đi nhanh hơn.', fmt: l => `${f1(F.move(l))} m/s` },
  { id: 'sprint', name: 'Chạy nước rút', icon: '💨', max: 4, cost: G(5000, 5), parent: 'move', x: 3, y: 1,
    about: 'Giữ Shift (hoặc nút ⚡) để chạy nước rút nhanh hơn.', fmt: l => `×${f1(F.sprint(l))}` },

  // --- máy hút bụi
  { id: 'vacuum', name: 'Máy hút bụi', icon: '🌀', max: 1, cost: G(1600000, 1), parent: 'bag', need: { bag: 3 }, x: 1, y: 2,
    about: 'Kỹ năng [3]: hút sạch một vòng tròn cỏ quanh điểm ngắm.' },
  { id: 'vacsize', name: 'Máy hút công suất lớn', icon: '⭕', max: 6, cost: G(2000000, 2.8), parent: 'vacuum', x: 2, y: 2,
    about: 'Vòng hút rộng hơn.', fmt: l => `bán kính ${f1(F.vacR(l))} m` },
  { id: 'vaccd', name: 'Hồi máy hút', icon: '⏱️', max: 5, cost: G(3000000, 3), parent: 'vacsize', x: 3, y: 2,
    about: 'Giảm thời gian hồi.', fmt: l => `${f1(F.vacCd(l))} s` },
];

export function stats(lv) {
  const L = id => lv[id] || 0;
  let tool = 'hand';
  for (const t of TOOL_CHAIN) if (L(t)) tool = t;
  return {
    tool,
    toolSize: TOOL_INFO[tool].size,
    speedMul: F.speed(L('speed')),
    bagCap: F.bag(L('bag')),
    walk: F.move(L('move')),
    sprint: F.sprint(L('sprint')),
    priceMul: F.price(L('price')),
    tapeOwned: L('tape') > 0,
    tapeW: F.tapeW(L('tapesize')), tapeLen: F.tapeLen(L('tapesize')), tapeCd: F.tapeCd(L('tapecd')),
    robotOwned: L('robot') > 0 ? 1 + L('robotcount') : 0,
    robotSpeed: F.rSpeed(L('robotspeed')), robotBin: F.rBin(L('robotbin')), robotAuto: L('robotauto') > 0,
    vacOwned: L('vacuum') > 0, vacR: F.vacR(L('vacsize')), vacCd: F.vacCd(L('vaccd')),
  };
}

export function fmtMoney(v) {
  v = Math.floor(v);
  if (v < 10000) return '$' + v.toLocaleString('en-US');
  const u = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']];
  for (const [d, s] of u) if (v >= d) { const x = v / d; return '$' + x.toFixed(x < 10 ? 2 : x < 100 ? 1 : 0) + s; }
  return '$' + v;
}
export function fmtArea(m2) {
  if (m2 < 10) return m2.toFixed(3).replace('.', ',');
  if (m2 < 1000) return m2.toFixed(1).replace('.', ',');
  return Math.round(m2).toLocaleString('en-US');
}
