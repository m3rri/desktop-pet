// 기본 캐릭터(곰, 검은 고양이, 푸들, 오목눈이, 토끼, 쿼카)의 상태별 이미지와 앱 아이콘을 만든다.
// 그림체: 손그림 느낌의 굵은 갈색 외곽선, 납작하고 둥근 떡 같은 몸, 작은 점 눈, 큰 분홍 볼터치, 파스텔 단색.
// 외곽선은 펜으로 긋듯 그림: 굵기가 조금씩 변하고, 끝은 가늘어지며, 군데군데 끊겨 끝과 끝이 맞닿지 않음.
// 선 위치도 미세하게 흔들어 매끈하지 않게 하고, 프레임마다 흔들림을 바꿔 선이 살짝 일렁이게 함 (선 떨림).
//
// 출력: assets/pets/default (곰), cat (고양이), dog (강아지), bird (오목눈이), rabbit (토끼), quokka (쿼카), assets/icon.ico, icon.png, tray.png
// 모두 APNG(.png): 반투명 가장자리를 살리기 위해 (GIF는 계단 현상)
//
// 사용법: node scripts/make-pets.js [assets 폴더]
const fs = require('fs');
const path = require('path');
const { W, H, encodePNG, encodeAPNG, encodeICO } = require('./image-encode');

const ASSETS = process.argv[2] || path.join(__dirname, '..', 'assets');

const INK = [62, 44, 38];          // 외곽선·눈·입
const BLUSH = [247, 150, 168];
const CREAM = [255, 248, 236];     // 앞발, 고양이 눈 흰자 대신
const HEART = [255, 110, 140];

const PALETTE = {
  bear: { fur: [242, 200, 150], light: [253, 234, 208], earIn: [245, 170, 160], paw: CREAM },
  cat: { fur: [70, 64, 78], light: [98, 90, 106], earIn: [240, 160, 180], paw: [250, 244, 236], eye: [238, 226, 160] },
  // 푸들: 곰(주황빛 갈색)과 구분되는 밝은 크림 베이지, 귀는 조금 진하게
  dog: { fur: [242, 222, 192], ear: [229, 202, 166], light: [251, 241, 224], paw: [251, 241, 224], tongue: [244, 128, 148] },
  // 토끼: 하얀 몸, 분홍 귀 안쪽
  rabbit: { fur: [255, 253, 252], light: [255, 244, 246], earIn: [248, 182, 196], paw: [255, 255, 255], nose: [246, 150, 170] },
  // 쿼카: 따뜻한 회갈색 몸, 밝은 주둥이·앞발, 동그란 작은 귀
  quokka: { fur: [196, 160, 126], light: [238, 218, 194], earIn: [222, 168, 150], paw: [240, 224, 204] },
  // 오목눈이: 흰 몸, 하늘색은 날개에만
  bird: { fur: [253, 253, 255], light: [238, 238, 242], feather: [212, 214, 224], blue: [132, 182, 236], blueDeep: [82, 128, 204], blueLight: [205, 226, 250], beak: [70, 66, 82], feet: [110, 92, 92] },
};

// ---------- 래스터 ----------
// 도형은 "로컬 좌표"(발 밑 중앙이 원점, 위쪽이 음수)로 정의. 픽셀마다 3x3 표본을 로컬 좌표로 역변환해
// 도형 안인지 검사(안티에일리어싱). 몸 전체를 기울이거나 늘리는 변형이 모든 도형에 똑같이 적용됨
const SS = 3;
let CW = W, CH = H;

function blendPx(px, x, y, [r, g, b], a) {
  if (a <= 0) return;
  const i = (y * CW + x) * 4;
  const da = px[i + 3] / 255, sa = Math.min(1, a);
  const oa = sa + da * (1 - sa);
  [r, g, b].forEach((c, k) => { px[i + k] = Math.round((c * sa + px[i + k] * da * (1 - sa)) / (oa || 1)); });
  px[i + 3] = Math.round(oa * 255);
}

// pose: 128 캔버스 기준 위치·변형. icon: 아이콘 캔버스로 옮길 때 { scale, ox, oy }
function makeView({ dx = 0, dy = 0, sx = 1, sy = 1, rot = 0 } = {}, icon = null) {
  const k = 0.8, pivotY = -40;
  const cos = Math.cos(rot), sin = Math.sin(rot);
  const toLocal = (wx, wy) => {
    if (icon) { wx = (wx - icon.ox) / icon.scale; wy = (wy - icon.oy) / icon.scale; }
    const u = (wx - 64 - dx) / k, v = (wy - 118 - dy) / k - pivotY;
    const a = cos * u + sin * v, b = -sin * u + cos * v;
    return [a / sx, b / sy + pivotY];
  };
  const toWorld = (lx, ly) => {
    const a = lx * sx, b = (ly - pivotY) * sy;
    const u = cos * a - sin * b, v = sin * a + cos * b;
    let wx = 64 + dx + k * u, wy = 118 + dy + k * (v + pivotY);
    if (icon) { wx = icon.ox + icon.scale * wx; wy = icon.oy + icon.scale * wy; }
    return [wx, wy];
  };
  return { toLocal, toWorld };
}
const SCREEN = { toLocal: (x, y) => [x, y], toWorld: (x, y) => [x, y] };

// shape: { inside(x, y), bbox: [x0, y0, x1, y1] (로컬) }. 검사는 화면에서 도형이 차지하는 영역만
function fill(px, view, shape, color, alpha = 1) {
  const [x0, y0, x1, y1] = shape.bbox;
  const corners = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => view.toWorld(x, y));
  const minX = Math.max(0, Math.floor(Math.min(...corners.map((c) => c[0])) - 2));
  const maxX = Math.min(CW - 1, Math.ceil(Math.max(...corners.map((c) => c[0])) + 2));
  const minY = Math.max(0, Math.floor(Math.min(...corners.map((c) => c[1])) - 2));
  const maxY = Math.min(CH - 1, Math.ceil(Math.max(...corners.map((c) => c[1])) + 2));
  for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
    let n = 0;
    for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) {
      const [lx, ly] = view.toLocal(x + (i + 0.5) / SS, y + (j + 0.5) / SS);
      if (shape.inside(lx, ly)) n++;
    }
    if (n) blendPx(px, x, y, color, alpha * n / (SS * SS));
  }
}

// ---------- 도형 ----------
// 손그림 타원: 둥근 사각형에 가까운 초타원(n), 아래쪽을 납작하게(flat), 각도에 따라 반지름을 흔듦(wob)
// grow: 외곽선용으로 바깥쪽으로 키우는 두께
// fluff: 아래쪽 반 윤곽에 잔물결을 넣어 깃털·솜털처럼 보송보송하게 (새 몸)
const fluffAt = (t, fluff, phase) => (fluff && Math.sin(t) > 0 ? fluff * Math.sin(t) * Math.abs(Math.sin(11 * t + phase * 0.3)) : 0);
function blob(cx, cy, rx, ry, { n = 2, flat = 1, wob = 0, phase = 0, grow = 0, fluff = 0 } = {}) {
  const RX = rx + grow, RT = ry + grow, RB = ry * flat + grow;
  return {
    bbox: [cx - RX * 1.1, cy - RT * 1.1, cx + RX * 1.1, cy + RB * 1.1],
    inside(x, y) {
      const u = (x - cx) / RX, v = (y - cy) / (y > cy ? RB : RT);
      const t = Math.atan2(v, u);
      const f = 1 + wob * (0.6 * Math.sin(3 * t + phase) + 0.4 * Math.sin(5 * t + phase * 1.7 + 1.3)) + fluffAt(t, fluff, phase);
      return Math.pow(Math.abs(u), n) + Math.pow(Math.abs(v), n) <= Math.pow(f, n);
    },
  };
}
function stroke(pts, r) {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return {
    bbox: [Math.min(...xs) - r, Math.min(...ys) - r, Math.max(...xs) + r, Math.max(...ys) + r],
    inside(x, y) {
      for (let i = 0; i + 1 < pts.length; i++) {
        const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
        const vx = bx - ax, vy = by - ay;
        const t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy || 1)));
        if (Math.hypot(x - (ax + t * vx), y - (ay + t * vy)) <= r) return true;
      }
      return false;
    },
  };
}
function polygon(pts) {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return {
    bbox: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
    inside(x, y) {
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i], [xj, yj] = pts[j];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    },
  };
}

// ---------- 손그림 선 ----------
// 닫힌 윤곽(점 목록)을 따라 펜으로 긋듯 그린 외곽선.
//  - gaps: [[시작, 길이], ...] 둘레 비율(0~1). 그 구간은 긋지 않아서 선의 끝과 끝이 맞닿지 않음
//  - 선 굵기를 조금씩 바꾸고 끝은 가늘게(펜을 떼는 느낌), 선 위치도 미세하게 흔들어 매끈하지 않게
//  - seed: 도형마다 다른 흔들림, boil: 프레임마다 다른 흔들림(선 떨림)
const LINE_R = 2.2; // 외곽선 반폭 (로컬 단위, 화면에서 전체 굵기 약 3.5px)

// 굵기가 변하는 선분들 → 도형. 선분이 많아서 격자로 나눠 가까운 선분만 검사
function varStroke(segs) {
  const xs = segs.flatMap((s) => [s.ax - s.ra, s.bx - s.rb, s.ax + s.ra, s.bx + s.rb]);
  const ys = segs.flatMap((s) => [s.ay - s.ra, s.by - s.rb, s.ay + s.ra, s.by + s.rb]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), x1 = Math.max(...xs), y1 = Math.max(...ys);
  const G = 6, grid = new Map();
  segs.forEach((s, idx) => {
    const r = Math.max(s.ra, s.rb);
    for (let gx = Math.floor((Math.min(s.ax, s.bx) - r - x0) / G); gx <= Math.floor((Math.max(s.ax, s.bx) + r - x0) / G); gx++)
      for (let gy = Math.floor((Math.min(s.ay, s.by) - r - y0) / G); gy <= Math.floor((Math.max(s.ay, s.by) + r - y0) / G); gy++) {
        const key = gx * 10007 + gy;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(idx);
      }
  });
  return {
    bbox: [x0, y0, x1, y1],
    inside(x, y) {
      const list = grid.get(Math.floor((x - x0) / G) * 10007 + Math.floor((y - y0) / G));
      if (!list) return false;
      for (const idx of list) {
        const s = segs[idx];
        const vx = s.bx - s.ax, vy = s.by - s.ay;
        const t = Math.max(0, Math.min(1, ((x - s.ax) * vx + (y - s.ay) * vy) / (vx * vx + vy * vy || 1)));
        if (Math.hypot(x - (s.ax + t * vx), y - (s.ay + t * vy)) <= s.ra + (s.rb - s.ra) * t) return true;
      }
      return false;
    },
  };
}

function sketchLine(pts, { r = LINE_R, gaps = [], seed = 0, boil = 0, rough = 0.7 } = {}) {
  const N = pts.length;
  const inGap = (i) => gaps.some(([s, l]) => (((i / N - s) % 1) + 1) % 1 < l);
  // 법선 방향으로 미세하게 흔들어 매끈하지 않게
  const jit = pts.map(([x, y], i) => {
    const [ax, ay] = pts[(i - 1 + N) % N], [bx, by] = pts[(i + 1) % N];
    let nx = by - ay, ny = -(bx - ax);
    const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
    const d = rough * (0.65 * Math.sin(i * 0.3 + seed * 1.7 + boil * 1.9) + 0.35 * Math.sin(i * 0.77 + seed * 3.1 - boil * 1.3));
    return [x + nx * d, y + ny * d];
  });
  // 끊긴 틈을 기준으로 이어진 구간(run)으로 나눔
  let runs = [];
  if (!gaps.length) runs = [[...pts.keys(), 0]];
  else {
    let start = 0;
    while (!inGap(start)) start++;
    let cur = [];
    for (let k = 1; k <= N; k++) {
      const i = (start + k) % N;
      if (!inGap(i)) cur.push(i);
      else { if (cur.length > 1) runs.push(cur); cur = []; }
    }
    if (cur.length > 1) runs.push(cur);
  }
  const segs = [];
  for (const run of runs) {
    const L = run.length;
    const rad = run.map((i, j) => {
      const m = gaps.length ? Math.min(j, L - 1 - j) : 99;
      const taper = Math.min(1, 0.55 + (0.45 * m) / 4); // 끝으로 갈수록 조금 가늘게
      return r * (1 + 0.16 * Math.sin(i * 0.37 + seed * 2.3 + boil * 0.9) + 0.06 * Math.sin(i * 1.1 + seed)) * taper;
    });
    for (let j = 0; j + 1 < L; j++) {
      const [ax, ay] = jit[run[j]], [bx, by] = jit[run[j + 1]];
      segs.push({ ax, ay, bx, by, ra: rad[j], rb: rad[j + 1] });
    }
  }
  return varStroke(segs);
}

// 손그림 타원의 윤곽 점 (blob()과 같은 모양). t=0이 오른쪽, 아래쪽(화면 기준)으로 돌아감
function blobPts(cx, cy, rx, ry, { n = 2, flat = 1, wob = 0, phase = 0, fluff = 0 } = {}) {
  const steps = Math.max(28, Math.round((Math.PI * (rx + ry)) / 1.4));
  const pts = [];
  for (let i = 0; i < steps; i++) {
    const t = (2 * Math.PI * i) / steps, c = Math.cos(t), s = Math.sin(t);
    const f = 1 + wob * (0.6 * Math.sin(3 * t + phase) + 0.4 * Math.sin(5 * t + phase * 1.7 + 1.3)) + fluffAt(t, fluff, phase);
    const ex = Math.sign(c) * Math.pow(Math.abs(c), 2 / n), ey = Math.sign(s) * Math.pow(Math.abs(s), 2 / n);
    pts.push([cx + rx * f * ex, cy + (s > 0 ? ry * flat : ry) * f * ey]);
  }
  return pts;
}
// 닫힌 윤곽을 일정한 간격의 점으로 다시 찍음
function resample(pts, step) {
  const out = [];
  let carry = 0;
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
    const L = Math.hypot(bx - ax, by - ay);
    let d = carry;
    while (d < L) { out.push([ax + ((bx - ax) * d) / L, ay + ((by - ay) * d) / L]); d += step; }
    carry = d - L;
  }
  return out;
}
// 곱슬 윤곽 (푸들): 닫힌 윤곽의 점을 중심에서 바깥쪽으로 밀어 bumps개의 몽글몽글한 털뭉치를 만듦
function curlPts(pts, amp, bumps, phase = 0) {
  const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  return pts.map(([x, y], i) => {
    const d = amp * Math.abs(Math.sin((Math.PI * bumps * i) / pts.length + phase * 0.05));
    const l = Math.hypot(x - cx, y - cy) || 1;
    return [x + ((x - cx) / l) * d, y + ((y - cy) / l) * d];
  });
}

// 꼭짓점 목록 → 모서리를 둥글린(Chaikin) 촘촘한 점
function smoothPts(verts, iter = 3, step = 1.4) {
  let p = verts;
  for (let k = 0; k < iter; k++) {
    const q = [];
    p.forEach(([x, y], i) => {
      const [nx, ny] = p[(i + 1) % p.length];
      q.push([0.75 * x + 0.25 * nx, 0.75 * y + 0.25 * ny], [0.25 * x + 0.75 * nx, 0.25 * y + 0.75 * ny]);
    });
    p = q;
  }
  const out = [];
  p.forEach(([x, y], i) => {
    const [nx, ny] = p[(i + 1) % p.length];
    const n = Math.max(1, Math.round(Math.hypot(nx - x, ny - y) / step));
    for (let k = 0; k < n; k++) out.push([x + ((nx - x) * k) / n, y + ((ny - y) * k) / n]);
  });
  return out;
}
// 꼬리: 중심선 양옆으로 두께만큼 벌린 윤곽 (끝은 둥글게)
function tubePts(center, r) {
  const dense = [];
  for (let i = 0; i + 1 < center.length; i++) {
    const [ax, ay] = center[i], [bx, by] = center[i + 1];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 1.4));
    for (let k = 0; k < n; k++) dense.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]);
  }
  dense.push(center[center.length - 1]);
  const normal = (i) => {
    const [ax, ay] = dense[Math.max(0, i - 1)], [bx, by] = dense[Math.min(dense.length - 1, i + 1)];
    const l = Math.hypot(bx - ax, by - ay) || 1;
    return [-(by - ay) / l, (bx - ax) / l];
  };
  const left = dense.map((p, i) => { const [nx, ny] = normal(i); return [p[0] + nx * r, p[1] + ny * r]; });
  const right = dense.map((p, i) => { const [nx, ny] = normal(i); return [p[0] - nx * r, p[1] - ny * r]; });
  const [ex, ey] = dense[dense.length - 1], [nx, ny] = normal(dense.length - 1);
  const a0 = Math.atan2(ny, nx), cap = [];
  for (let k = 1; k < 10; k++) { const a = a0 - (Math.PI * k) / 10; cap.push([ex + Math.cos(a) * r, ey + Math.sin(a) * r]); }
  return [...left, ...cap, ...right.reverse()];
}
// 하트 윤곽 (위쪽 오목한 곳에서 시작)
function heartPts(cx, cy, s) {
  const pts = [];
  for (let i = 0; i < 64; i++) {
    const t = (2 * Math.PI * i) / 64;
    pts.push([cx + (s * 16 * Math.sin(t) ** 3) / 16, cy - (s * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))) / 16]);
  }
  return pts;
}

// ---------- 캐릭터 ----------
// 색을 칠한 뒤 손그림 외곽선
function part(F, fillShape, color, pts, lineOpt) {
  F(fillShape, color);
  F(sketchLine(pts, lineOpt), INK);
}
// 두 도형이 겹치는 부분만 (몸 안쪽 무늬)
const both = (a, b) => ({ bbox: a.bbox, inside: (x, y) => a.inside(x, y) && b.inside(x, y) });
// 점 목록을 pivot 기준으로 회전
const rotPts = (pts, [px0, py0], ang) => {
  const c = Math.cos(ang), s = Math.sin(ang);
  return pts.map(([x, y]) => { const u = x - px0, v = y - py0; return [px0 + c * u - s * v, py0 + s * u + c * v]; });
};

// 캐릭터마다 다른 얼굴·몸 위치 (로컬 좌표)
const LAYOUT = {
  bear: { body: [0, -38, 46, 37, 2.35], eyeX: 14, eyeY: -41, blush: [26, -31, 8.5, 7] },
  cat: { body: [0, -38, 46, 37, 2.35], eyeX: 14, eyeY: -41, blush: [26, -31, 8.5, 7] },
  dog: { body: [0, -38, 46, 37, 2.35], eyeX: 14, eyeY: -44, blush: [21, -31, 6.5, 5] },
  // 토끼: 볼이 빵빵하도록 몸을 조금 넓게
  rabbit: { body: [0, -37, 48, 36, 2.3], eyeX: 14, eyeY: -41, blush: [29, -26, 10, 8] },
  quokka: { body: [0, -38, 45, 37, 2.3], eyeX: 13, eyeY: -43, blush: [26, -29, 7.5, 6] },
  // 새: 동그란 공 모양, 발이 보이도록 몸을 띄움
  bird: { body: [0, -50, 42, 39, 2.05], eyeX: 12, eyeY: -56, blush: [22, -46, 6, 4.5] },
};

function drawPet(px, kind, {
  pose = {}, icon = null, boil = 0, eyes = 'open', look = 0, mouth = 'w', paws = 'front', feet = null,
  tail = 0, ears = 0, blush = 1, wings = null, perk = 0,
  brows = null, props = null, pawPos = null, belly = false, puff = 0, earsBack = 0, rump = null, headTilt = 0, arms = null, afterPaws = null, tear = false,
} = {}) {
  const C = PALETTE[kind];
  const L = LAYOUT[kind];
  const view = makeView(pose, icon);
  const F = (shape, color, alpha) => fill(px, view, shape, color, alpha);
  // headTilt: 몸(아래쪽)은 그대로 두고 머리(귀·얼굴)만 갸웃. 목 위치(HP)를 축으로 얼굴 요소를 돌리고,
  // 몸 윤곽은 위로 갈수록 많이 돌아가게 휘어서 머리 부분만 기울어 보이게 함
  const HP = kind === 'bird' ? [0, -34] : [0, -22];
  const rotAt = (x, y, a) => { const c = Math.cos(a), sn = Math.sin(a), u = x - HP[0], v = y - HP[1]; return [HP[0] + c * u - sn * v, HP[1] + sn * u + c * v]; };
  const hview = headTilt ? { toLocal: (wx, wy) => rotAt(...view.toLocal(wx, wy), -headTilt), toWorld: (lx, ly) => view.toWorld(...rotAt(lx, ly, headTilt)) } : view;
  const FH = headTilt ? (shape, color, alpha) => fill(px, hview, shape, color, alpha) : F;
  const neckW = (y) => { const t = Math.max(0, Math.min(1, (HP[1] - y) / 30)); return t * t * (3 - 2 * t); };
  const bend = (pts) => (headTilt ? pts.map(([x, y]) => rotAt(x, y, headTilt * neckW(y))) : pts);
  const ph = boil * 2.1; // 프레임마다 다른 흔들림 → 선 떨림
  const wob = 0.022;
  const B = (cx, cy, rx, ry, o = {}) => ({ shape: blob(cx, cy, rx, ry, o), pts: blobPts(cx, cy, rx, ry, o) });
  const [bx, by, brx, bry, bn] = L.body;
  const bodyOpt = { n: bn, flat: 0.92, wob, phase: ph, fluff: kind === 'bird' ? 0.03 : 0 };
  // 푸들은 몸 윤곽 전체가 곱슬
  // 토끼는 완전한 타원이 아니라 위(이마)가 좁고 아래(주둥이·볼)가 넓은 얼굴
  // 토끼 얼굴: 둥근 이마 + 양옆 아래로 빵빵하게 튀어나온 동그란 볼 + 턱. 세 도형을 합친 윤곽이라
  // 이마와 볼이 만나는 옆선이 움푹 들어가 확실히 구분됨. 바닥은 납작하게
  const rabbitPts = () => {
    const parts = [[0, -45, 35, 31], [-27, -22, 22, 21], [27, -22, 22, 21], [0, -17, 30, 17]];
    const pts = [];
    for (let k = 0; k < 120; k++) {
      const t = (k / 120) * Math.PI * 2, c = Math.cos(t), sn = Math.sin(t);
      // 중심(0, -36)에서 나가는 방향으로 각 타원을 빠져나가는 거리 중 가장 먼 값
      let r = 0;
      for (const [cx, cy, rx, ry] of parts) {
        const ox = -cx / rx, oy = (-36 - cy) / ry, dx = c / rx, dy = sn / ry;
        const A = dx * dx + dy * dy, Bq = 2 * (ox * dx + oy * dy), Cq = ox * ox + oy * oy - 1, disc = Bq * Bq - 4 * A * Cq;
        if (disc >= 0) r = Math.max(r, (-Bq + Math.sqrt(disc)) / (2 * A));
      }
      r *= 1 + wob * (0.6 * Math.sin(3 * t + ph) + 0.4 * Math.sin(5 * t + ph * 1.7 + 1.3));
      pts.push([c * r, Math.min(-36 + sn * r, -0.5)]);
    }
    return resample(smoothPts(pts, 2, 99), 1.4); // 점 간격을 다른 캐릭터 윤곽(약 1.4)과 맞춰야 선 떨림이 같은 느낌
  };
  const bodyPts = kind === 'dog' ? curlPts(blobPts(bx, by, brx - 2, bry - 2, bodyOpt), 2.8, 15)
    : kind === 'rabbit' ? rabbitPts()
    : kind === 'quokka' ? blobPts(bx, by, brx, bry, bodyOpt).map(([x, y]) => [x * (1 + 0.1 * Math.max(-1, Math.min(0.6, (y - by) / bry))), y]) : blobPts(bx, by, brx, bry, bodyOpt);
  const bodyShape0 = kind === 'dog' || kind === 'rabbit' || kind === 'quokka' ? polygon(bodyPts) : blob(bx, by, brx, bry, bodyOpt);
  const bodyPtsT = bend(bodyPts), bodyShape = headTilt ? polygon(bodyPtsT) : bodyShape0;

  // ----- 몸 뒤: 꼬리, 펼친 날개, 귀 -----
  // 꼬리는 진행 방향의 뒤쪽에 붙어야 함. 원본 이미지는 오른쪽으로 가는 기준(facing: right)이므로 꼬리를 왼쪽에 그림.
  // 왼쪽으로 갈 때는 앱이 좌우를 뒤집으므로 꼬리가 오른쪽에 옴
  const back = (pts) => pts.map(([x, y]) => [-x, y]);
  // 사냥 준비 자세(고양이): 머리 뒤로 치켜든 엉덩이와 곧게 선 꼬리가 보이고, rump만큼 좌우로 씰룩임
  if (kind === 'cat' && rump !== null) {
    const rx0 = rump;
    const tc = rotPts([[rx0 - 4, -88], [rx0 - 8, -102], [rx0 - 5, -113], [rx0 + 3, -117]], [rx0 - 4, -88], rump * 0.035);
    const tl = tubePts(tc, 5.8);
    part(F, polygon(tl), C.fur, tl, { seed: 11, boil, gaps: [[0.47, 0.05], [0.97, 0.06]] });
    const rp = rotPts(blobPts(rx0, -80, 25, 16, { wob, phase: ph + 3 }), [0, -64], rump * 0.012); // 엉덩이를 흔들 때 살짝 기울어짐
    part(F, polygon(rp), C.fur, rp, { seed: 19, boil, gaps: [[0.62, 0.06]] });
  }
  if (kind === 'cat' && rump === null) {
    const center = back(rotPts([[26, -9], [44, -12], [54, -22], [56, -36], [51, -48]], [30, -10], tail));
    // puff: 하악질할 때 꼬리털을 부풀림 (굵고 삐죽삐죽)
    const outline = puff ? curlPts(tubePts(center, 6.5 + puff), puff * 0.7, 26, boil) : tubePts(center, 6.5);
    part(F, polygon(outline), C.fur, outline, { seed: 11, boil, gaps: [[0.47, 0.05], [0.97, 0.06]] });
  }
  if (kind === 'dog') { // 푸들 방울 꼬리: 짧은 꼬리 끝에 동그란 곱슬 털뭉치. 평소·걷기에도 보이도록 몸 바깥쪽으로 뺌
    const center = back(rotPts([[37, -11], [47, -14], [54, -20]], [37, -11], tail));
    const stick = tubePts(center, 3.6);
    part(F, polygon(stick), C.fur, stick, { r: 1.7, seed: 12, boil, gaps: [[0.95, 0.07]] });
    const [px0, py0] = center[2];
    const pom = curlPts(blobPts(px0, py0 - 2, 7, 7, { phase: ph }), 1.6, 9, boil);
    part(F, polygon(pom), C.fur, pom, { r: 1.8, seed: 14, boil, gaps: [[0.2, 0.1]] });
  }
  if (kind === 'quokka') { // 짧고 가는 꼬리 (진행 방향 뒤쪽 아래)
    const center = back(rotPts([[30, -10], [42, -6], [52, -4], [58, -6]], [30, -10], tail * 0.4));
    const tl = tubePts(center, 3.6);
    part(F, polygon(tl), C.fur, tl, { r: 1.6, seed: 13, boil, gaps: [[0.95, 0.07]] });
  }
  if (kind === 'rabbit') { // 동그란 솜뭉치 꼬리 (몸 뒤 아래쪽, 진행 방향 뒤쪽)
    const [cx, cy] = back(rotPts([[42, -14]], [30, -14], tail))[0];
    const t = B(cx, cy, 8.5, 8, { wob: wob * 2, phase: ph + 4 });
    part(F, t.shape, C.fur, t.pts, { r: 1.7, seed: 17, boil, gaps: [[0.1, 0.12]] });
  }
  if (kind === 'bird') {
    // 꼬리깃: 몸 뒤에서 아래로 곧게 늘어진 긴 깃털 두 장 (포유류 꼬리처럼 휘지 않음). 발보다 조금 아래까지 내려옴.
    // 날개와 같은 색, 가운데 진한 줄, 끝은 살짝 갈라짐. tail만큼 뿌리를 축으로 까딱임
    const tb = [-6, -36], tip = [-16, 3];
    const R = (pts) => rotPts(pts, tb, -tail * 0.5);
    const ux = (tip[0] - tb[0]) / Math.hypot(tip[0] - tb[0], tip[1] - tb[1]), uy = (tip[1] - tb[1]) / Math.hypot(tip[0] - tb[0], tip[1] - tb[1]);
    const nx = -uy, ny = ux;
    const at = (t, w) => [tb[0] + (tip[0] - tb[0]) * t + nx * w, tb[1] + (tip[1] - tb[1]) * t + ny * w];
    const tailPts = smoothPts(R([at(0, 5), at(0.55, 5.6), at(1, 5.4), at(1.04, 2.6), at(0.95, 0), at(1.04, -2.6), at(1, -5.4), at(0.55, -5.6), at(0, -5)]), 2, 1.2);
    part(F, polygon(tailPts), C.blue, tailPts, { r: 1.7, seed: 13, boil, gaps: [[0.62, 0.05]] });
    F(both(polygon(tailPts), polygon(R([at(0, 1.6), at(1.1, 1.6), at(1.1, -1.6), at(0, -1.6)]))), C.blueDeep);
    for (const w of [3.4, -3.4]) F(stroke(R([at(0.25, w), at(0.92, w)]), 0.5), C.blueLight); // 깃털 결
    // 펼친 날개 (클릭·들기): wings = 날갯짓 각도(라디안). 몸 옆구리에서 바깥으로 펼치고 어깨를 축으로 퍼덕임.
    // 뒤쪽 가장자리는 깃털 끝처럼 물결 모양
    if (wings !== null) for (const s of [-1, 1]) {
      const sh = [s * 34, -54];
      const R = (pts) => rotPts(pts.map(([x, y]) => [s * x, y]), sh, -s * wings);
      const wingPts = smoothPts(R([[30, -60], [46, -70], [60, -74], [72, -70],
        [73, -63], [67, -61], [69, -55], [61, -53], [62, -47], [53, -46], [50, -42], [40, -44]]), 2);
      part(F, polygon(wingPts), C.blue, wingPts, { r: 1.9, seed: 20 + s, boil, gaps: [[0.18, 0.06]] });
      // 바깥쪽 깃털은 진한 색
      F(both(polygon(wingPts), polygon(R([[58, -80], [80, -74], [78, -50], [60, -44], [56, -60]]))), C.blueDeep);
      // 깃털 사이 결 (물결 안쪽으로 짧게)
      for (const [x0, y0, x1, y1] of [[67, -61], [61, -53], [53, -46]].map(([x, y]) => [x, y, x - 8, y - 5])) {
        F(stroke(R([[x0, y0], [x1, y1]]), 0.75), C.blueLight);
      }
    }
  }
  for (const side of [-1, 1]) {
    if (kind === 'bear') {
      const ex = side * 30, ey = -66;
      const e = B(ex, ey, 11, 10, { wob: wob * 1.5, phase: ph + side });
      part(FH, e.shape, C.fur, e.pts, { seed: 3 + side, boil, gaps: [[side > 0 ? 0.8 : 0.62, 0.09]] });
      FH(blob(ex, ey + 1, 5.5, 5, { wob, phase: ph }), C.earIn);
    } else if (kind === 'quokka') { // 머리 양옆 위의 작고 동그란 귀
      const ex = side * 24, ey = -74;
      const e = B(ex, ey, 10, 10, { wob: wob * 1.5, phase: ph + side });
      part(FH, e.shape, C.fur, e.pts, { seed: 3 + side, boil, gaps: [[side > 0 ? 0.8 : 0.62, 0.09]] });
      FH(blob(ex, ey + 1.5, 4.6, 5.4, { wob, phase: ph }), C.earIn);
    } else if (kind === 'rabbit') {
      const ang = side * (0.1 + 0.22 * Math.min(perk, 1.2)) + ears * 0.02 * side;
      const pivot = [side * 15, -64];
      const outer = rotPts(blobPts(side * 16, -86, 9.5, 24, { wob, phase: ph + side }), pivot, ang);
      part(FH, polygon(outer), C.fur, outer, { seed: 60 + side, boil, gaps: [[side > 0 ? 0.92 : 0.58, 0.07]] });
      FH(polygon(rotPts(blobPts(side * 16, -86, 4.6, 17, {}), pivot, ang)), C.earIn);
    } else if (kind === 'cat') {
      // earsBack: 하악질할 때 귀를 옆으로 납작하게 눕힘 (귀 끝이 바깥·아래로)
      const tilt = ears * side, bx2 = side * 16 * earsBack, by2 = 22 * earsBack;
      const outline = smoothPts([[side * 42 + tilt, -50], [side * 32 + tilt * 2 + bx2, -88 + by2], [side * 11, -66]]);
      part(FH, polygon(outline), C.fur, outline, { seed: 5 + side, boil, gaps: [[0.3, 0.07]] });
      FH(polygon(smoothPts([[side * 35 + tilt, -58], [side * 31 + tilt * 2 + bx2 * 0.8, -78 + by2 * 0.8], [side * 21, -65]], 2)), C.earIn);
    }
  }

  // ----- 몸 -----
  part(F, bodyShape, C.fur, bodyPtsT, { seed: 1, boil, gaps: [[0.85, 0.042], [0.4, 0.03]] });
  // 쿼카: 머리 위에 먹던 나뭇잎 한 장 (한쪽이 베어 먹혀 움푹). 모든 상태에서 보이고 고개를 기울이면 같이 기울어짐
  if (kind === 'quokka') {
    const base = [-5, -70], ang = -0.5, L = 24, W = 7.6;
    const at = (t, w) => { const c = Math.cos(ang), sn = Math.sin(ang); const x = L * t, y = w; return [base[0] + c * x - sn * y, base[1] + sn * x + c * y]; };
    const bite = [0.62, 0.78, 0.9].map((t, k) => at(t, -W * [0.35, 0.05, 0.4][k])); // 위쪽 가장자리를 동그랗게 베어 문 자리
    const leaf = smoothPts([at(0, 0), at(0.3, W), at(0.65, W * 0.85), at(1, 0), at(0.93, -W * 0.45), ...bite.reverse(), at(0.45, -W * 0.95), at(0.2, -W * 0.7)], 2, 1);
    part(FH, polygon(leaf), [128, 196, 108], leaf, { r: 1.2, rough: 0.3, seed: 93, boil, gaps: [[0.55, 0.04]] });
    FH(stroke([at(-0.05, 0), at(0.85, 0)], 0.55), [92, 156, 80]); // 잎맥
    FH(stroke([at(0, 0), at(-0.18, 0.6)], 0.9), [92, 156, 80]);    // 꼭지
  }
  // 발라당 누웠을 때 보이는 밝은 배
  if (belly) F(both(blob(0, -10, 27, 14, { wob, phase: ph }), bodyShape), C.light);

  if (kind === 'dog') {
    // 푸들: 밝은 주둥이만. 털은 따로 그리지 않고 구불구불한 곱슬 윤곽으로만 표현
    FH(blob(look, -30, 15, 11, { wob, phase: ph + 2 }), C.light);
  } else if (kind === 'bird') {
    // 오목눈이: 머리·몸은 흰색 그대로 (색은 날개에만). 배 쪽에 옅은 그림자 + 가슴·배에 작은 깃털 결
    FH(both(blob(0, -16, 34, 12, { wob, phase: ph }), bodyShape), C.light);
    const tuft = (x, y, w) => FH(stroke([[x - w, y - w * 0.5], [x, y + w * 0.35], [x + w, y - w * 0.5]], 0.62), C.feather);
    for (const [x, y, w] of [[-14, -33, 3], [-4, -29, 3.2], [7, -32, 3], [16, -27, 2.8], [-18, -22, 2.8], [-7, -19, 3], [5, -21, 3.2], [15, -17, 2.6], [-1, -12, 2.6]]) tuft(x + look * 0.3, y, w);
  } else {
    // 주둥이 쪽 밝은 털
    if (kind === 'quokka') FH(both(blob(look, -22, 27, 17, { wob, phase: ph + 2 }), bodyShape), C.light); // 쿼카는 볼·턱 아래쪽이 넓게 밝은 색
    else FH(blob(look, -29, 15, 10, { wob, phase: ph + 2 }), C.light, kind === 'bear' ? 1 : 0.9);
  }

  // 볼터치
  const [cx, cy, crx, cry] = L.blush;
  for (const s of [-1, 1]) FH(blob(s * cx + look, cy, crx * blush, cry * blush, { wob, phase: ph + s }), BLUSH, kind === 'bird' ? 0.75 : 0.95);

  // ----- 눈 -----
  // 웃는 눈(happy)은 캐릭터마다 다른 모양: 고양이 반달 눈웃음, 곰 하트 눈, 강아지 초롱초롱 눈, 새 눈꼬리 없는 반달
  const HAPPY = { cat: 'crescent', bear: 'heart', dog: 'sparkle', bird: 'crescent', rabbit: 'crescent', quokka: 'crescent' };
  if (eyes === 'happy') eyes = HAPPY[kind];
  const ex = (s) => s * L.eyeX + look, ey = L.eyeY;
  const eyeColor = kind === 'cat' ? C.eye : INK;
  // 고양이 눈: 둥근 눈을 까만 동공이 거의 채우고, 둘레에 연노랑 테두리만 얇게 + 큰 반사광
  const catEye = (x, y, k) => {
    FH(blob(x, y, 5.9 * k, 5.6 * k, {}), eyeColor);
    FH(blob(x + look * 0.15, y + 0.15, 4.9 * k, 4.7 * k, {}), [16, 14, 20]);
    FH(blob(x - 1.8 * k, y - 1.8 * k, 1.75 * k, 1.6 * k, {}), [255, 255, 255]);
    FH(blob(x + 1.9 * k, y + 1.7 * k, 0.75 * k, 0.75 * k, {}), [255, 255, 255], 0.9);
  };
  const dot = kind === 'bird' ? [2.7, 2.9] : kind === 'dog' ? [3.8, 4] : [3, 4]; // 평소 눈 크기 (푸들은 크고 동그란 눈)
  const bigR = kind === 'bird' ? 3.7 : 5;                                          // 커진 눈: 동그랗게
  const lineEye = kind === 'cat' ? eyeColor : INK;
  const es = kind === 'bird' ? 0.8 : 1; // 새는 눈 표정 선도 작게
  if (eyes === 'open') {
    for (const s of [-1, 1]) {
      if (kind === 'cat') catEye(ex(s), ey, 1.1);
      else FH(blob(ex(s), ey, dot[0], dot[1], {}), INK);
    }
  } else if (eyes === 'hunt') { // 평소보다 조금 커진 눈 (사냥감에 집중)
    for (const s of [-1, 1]) catEye(ex(s), ey - 0.5, 1.24);
  } else if (eyes === 'big') {
    for (const s of [-1, 1]) {
      if (kind === 'cat') catEye(ex(s), ey - 1, 1.18);
      else { FH(blob(ex(s), ey - 1, bigR, bigR, {}), INK); FH(blob(ex(s) - bigR * 0.32, ey - 1 - bigR * 0.34, bigR * 0.3, bigR * 0.3, {}), [255, 255, 255]); }
    }
  } else if (eyes === 'happy') { // ^ ^
    for (const s of [-1, 1]) FH(stroke([[ex(s) - 5 * es, ey + 3 * es], [ex(s), ey - 3 * es], [ex(s) + 5 * es, ey + 3 * es]], 1.6 * es), lineEye);
  } else if (eyes === 'heart') { // ♥ ♥ 하트 눈
    for (const s of [-1, 1]) {
      const hp = heartPts(ex(s), ey + 0.6, 5.2 * es);
      FH(polygon(hp), HEART);
      FH(sketchLine(hp, { r: 0.75, rough: 0.15, seed: 50 + s, boil, gaps: [[0.97, 0.05]] }), INK);
      FH(blob(ex(s) - 1.9 * es, ey - 1.6 * es, 1.1 * es, 0.9 * es, {}), [255, 255, 255], 0.9);
    }
  } else if (eyes === 'sparkle') { // ✧ 초롱초롱: 크고 동그란 눈 + 별 반짝임
    const star = (x, y, r) => FH(polygon([[x, y - r], [x + r * 0.28, y - r * 0.28], [x + r, y], [x + r * 0.28, y + r * 0.28],
      [x, y + r], [x - r * 0.28, y + r * 0.28], [x - r, y], [x - r * 0.28, y - r * 0.28]]), [255, 255, 255]);
    for (const s of [-1, 1]) {
      const x = ex(s), y = ey - 1, R = kind === 'bird' ? 4.2 : 6;
      if (kind === 'cat') { FH(blob(x, y, R + 0.8, R + 0.5, {}), eyeColor); FH(blob(x, y + 0.2, R - 0.1, R - 0.2, {}), [16, 14, 20]); }
      else FH(blob(x, y, R, R, {}), INK);
      star(x - R * 0.3, y - R * 0.3, R * 0.62);
      FH(blob(x + R * 0.38, y + R * 0.4, R * 0.15, R * 0.15, {}), [255, 255, 255]);
    }
  } else if (eyes === 'crescent') { // ◠ 반달 눈웃음: 도톰한 반달 + 바깥 눈꼬리 살짝
    for (const s of [-1, 1]) {
      const x = ex(s), y = ey + 1;
      const upper = blob(x, y, 5.6 * es, 4.6 * es, {}), lower = blob(x, y + 2.6 * es, 5.9 * es, 4.4 * es, {});
      FH({ bbox: upper.bbox, inside: (px, py) => upper.inside(px, py) && !lower.inside(px, py) && py < y + 1.5 * es }, lineEye);
      if (kind !== 'bird') FH(stroke([[x + s * 4.6 * es, y - 1.2 * es], [x + s * 7 * es, y - 3 * es]], 0.8 * es), lineEye); // 눈꼬리
    }
  } else if (eyes === 'closed') { // ︶ ︶
    for (const s of [-1, 1]) FH(stroke([[ex(s) - 5 * es, ey - 1], [ex(s) - 2 * es, ey + 1.5 * es], [ex(s) + 2 * es, ey + 1.5 * es], [ex(s) + 5 * es, ey - 1]], 1.5 * es), lineEye);
  } else if (eyes === 'squint') { // > <
    for (const s of [-1, 1]) {
      const x = ex(s), d = -s;
      FH(stroke([[x - 4 * d * es, ey - 4 * es], [x + 4 * d * es, ey], [x - 4 * d * es, ey + 4 * es]], 1.6 * es), lineEye);
    }
  }

  // 하품할 때 눈꼬리에 맺힌 눈물
  if (tear) for (const s of [-1, 1]) FH(blob(ex(s) + s * 6, ey + 3, 1.6, 2.1, { n: 2.2 }), [150, 200, 240], 0.9);
  // 화난 눈썹: 안쪽 끝이 아래로 내려옴
  if (brows === 'angry') for (const s of [-1, 1]) {
    FH(stroke([[ex(s) - s * 4.5, ey - 8.5], [ex(s) + s * 5, ey - 12.5]], 1.25), kind === 'cat' ? C.eye : INK);
  }

  // ----- 코·입 -----
  if (kind === 'bird') {
    // 작은 부리. 입을 벌리면 위아래로 벌어짐
    const open = mouth === 'open';
    FH(polygon([[look - 3.4, -50.5], [look + 3.4, -50.5], [look, open ? -47.5 : -46]]), C.beak);
    if (open) FH(polygon([[look - 2.4, -46.5], [look + 2.4, -46.5], [look, -44]]), C.beak);
  } else {
    if (kind === 'cat') FH(polygon([[look - 3, -35.5], [look + 3, -35.5], [look, -33]]), C.earIn);
    else if (kind === 'rabbit') {
      FH(blob(look, -34.4, 2.8, 2, { n: 2.2 }), C.nose);
      FH(blob(look - 0.8, -35, 0.8, 0.5, {}), [255, 255, 255], 0.85);
    } else if (kind === 'quokka') {
      // 쿼카는 크고 까만 코가 핵심 (다른 캐릭터의 약 2배). 입과 겹치지 않게 조금 위로
      FH(blob(look, -37.3, 6.8, 5.2, { n: 2.3 }), INK);
      FH(blob(look - 2, -38.9, 2, 1.3, {}), [255, 255, 255], 0.85);
    } else if (kind === 'bear') {
      FH(blob(look, -34, 3.6, 2.6, { n: 2.3 }), INK);
      FH(blob(look - 1.1, -34.8, 1.1, 0.7, {}), [255, 255, 255], 0.85);
    } else { // 강아지: 크고 까만 코
      FH(blob(look, -35.5, 5, 3.6, { n: 2.3 }), INK);
      FH(blob(look - 1.6, -36.6, 1.5, 0.9, {}), [255, 255, 255], 0.85);
    }
    const mouthInk = kind === 'cat' ? C.eye : INK;
    const my = kind === 'bear' || kind === 'rabbit' ? 1.2 : kind === 'dog' ? 2.2 : 0;
    // 쿼카: 세상에서 가장 행복한 동물 → ω 대신 양끝이 올라간 큰 미소
    // 쿼카는 웃는 얼굴이 핵심이라 평소에도 입을 벌리고 활짝 웃음: 양끝이 올라간 입, 윗니 두 개, 작은 혀
    const w = kind === 'quokka' ? () => {
      FH(stroke([[look, -32.6], [look, -30.6]], 0.85), INK);
      const m = smoothPts([[look - 10, -32.5], [look - 5, -30.4], [look, -30], [look + 5, -30.4], [look + 10, -32.5],
        [look + 8, -27], [look + 4.5, -23], [look, -22], [look - 4.5, -23], [look - 8, -27]], 2, 1);
      const mouthShape = polygon(m);
      FH(mouthShape, [92, 44, 46]);
      FH(both(mouthShape, blob(look, -23.2, 5.4, 3.2, {})), [240, 128, 140]);
      for (const sd of [-1, 1]) FH(both(mouthShape, polygon([[look + sd * 0.3, -31], [look + sd * 3, -31], [look + sd * 2.8, -27], [look + sd * 0.4, -27]])), [255, 255, 255]);
      FH(sketchLine(m, { r: 0.8, rough: 0.2, seed: 21, boil, gaps: [[0.999, 0.001]] }), INK);
    } : () => FH(stroke([[look - 5, -31 + my], [look - 2.5, -28.5 + my], [look, -31 + my], [look + 2.5, -28.5 + my], [look + 5, -31 + my]], 1.15), mouthInk);
    if (mouth === 'tongue') { // 강아지: ω 입 아래로 혀를 쏙 내밀기
      const ty = -21.5 + my, tongue = B(look, ty, 7, 10, { phase: ph }); // 혀를 크게 (귀여움 포인트)
      part(FH, both(tongue.shape, { bbox: tongue.shape.bbox, inside: (x, y) => y > -28.5 + my }), C.tongue,
        tongue.pts.filter(([, y]) => y > -28 + my), { r: 1.2, rough: 0.25, seed: 15, boil, gaps: [[0.999, 0.001]] });
      FH(stroke([[look, ty - 6], [look, ty + 3.5]], 0.8), [210, 80, 105]);
      w();
    } else if (mouth === 'w') w();
    else if (mouth === 'open') { FH(blob(look, -29 + my, 4, 4.6, {}), INK); FH(blob(look, -27.6 + my, 2.4, 2, {}), [235, 110, 120]); }
    else if (mouth === 'small' && kind === 'quokka') FH(stroke([[look - 5, -31], [look - 2.5, -28.6], [look, -28.3], [look + 2.5, -28.6], [look + 5, -31]], 1.1), INK); // 자면서도 미소
    else if (mouth === 'small') FH(stroke([[look - 2, -30 + my], [look + 2, -30 + my]], 1.1), mouthInk);
    else if (mouth === 'yawn') { // 하품: 세로로 길게 벌린 입
      const o = B(look, -25 + my, 5.2, 6.8, { phase: ph });
      F(o.shape, [70, 40, 44]);
      F(both(o.shape, blob(look, -20.5 + my, 4.2, 3, {})), [235, 110, 130]);
      F(sketchLine(o.pts, { r: 0.8, rough: 0.2, seed: 18, boil, gaps: [[0.999, 0.001]] }), mouthInk);
    }
    else if (mouth === 'munch') { FH(blob(look, -29.3 + my, 2.6, 2.3, {}), INK); FH(blob(look, -28.6 + my, 1.5, 1.1, {}), [235, 110, 120]); } // 오물오물
    else if (mouth === 'lick') { // 혀를 살짝 내밀어 핥기 (앞발 쪽으로)
      w();
      const t = B(look + 5, -26.5 + my, 3.2, 4.4, { phase: ph });
      part(FH, t.shape, [240, 140, 160], t.pts, { r: 0.9, rough: 0.2, seed: 16, boil, gaps: [[0.999, 0.001]] });
    } else if (mouth === 'hiss') { // 하악: 크게 벌린 입 + 송곳니
      const o = B(look, -25.5 + my, 8.5, 7, { phase: ph });
      FH(o.shape, [44, 30, 38]);
      FH(both(o.shape, blob(look, -20.5 + my, 6.5, 4, {})), [235, 110, 130]);
      for (const s of [-1, 1]) FH(polygon([[look + s * 2.6, -31.8 + my], [look + s * 6.2, -31.2 + my], [look + s * 4.6, -25.6 + my]]), [255, 255, 255]);
      FH(sketchLine(o.pts, { r: 0.8, rough: 0.2, seed: 18, boil, gaps: [[0.999, 0.001]] }), mouthInk);
    }
  }

  if (kind === 'cat') for (const s of [-1, 1]) { // 수염
    FH(stroke([[s * 33 + look, -33], [s * 44 + look, -35]], 0.8), [190, 182, 196]);
    FH(stroke([[s * 33 + look, -29.5], [s * 44 + look, -28.5]], 0.8), [190, 182, 196]);
  }

  // ----- 몸 앞: 강아지 귀, 새 접은 날개·발, 앞발 -----
  if (kind === 'dog') {
    // 푸들의 늘어진 곱슬 귀. 신날 때(perk) 귀가 들썩이며 바깥으로 살짝 펄럭임.
    // 좌우 귀가 프레임마다 살짝 엇갈리게 움직여 들썩이는 느낌
    for (const s of [-1, 1]) {
      // 귀가 붙은 곳(머리 위쪽 안쪽)을 축으로 회전
      const pivot = [s * 25, -70];
      const base = curlPts(blobPts(s * 40, -46, 12, 23, {}), 2.6, 7);
      // 푸들 귀는 세우면 머리에 꼬리가 달린 것처럼 보여서, 신날 때도 늘어진 채로 바깥으로 살짝(최대 약 30°) 펄럭이기만 함
      const lift = perk > 0 ? 0.45 * (perk + s * 0.15 * Math.sin(boil * 1.7)) : 0;
      const sc = 1;
      const scaled = base.map(([x, y]) => [pivot[0] + (x - pivot[0]) * sc, pivot[1] + (y - pivot[1]) * sc]);
      const ear = rotPts(scaled, pivot, -s * lift);
      part(FH, polygon(ear), C.ear, ear, { seed: 30 + s, boil, gaps: [[s > 0 ? 0.08 : 0.55, 0.08]] });
    }
  }
  // 손에 든 물건 등 (앞발보다 뒤, 몸보다 앞). 로컬 좌표로 그림
  if (props) props({ F, part, B, ph, boil, C });
  if (kind === 'bird') {
    if (wings === null) for (const s of [-1, 1]) { // 접은 날개: 옆구리 아래쪽에 붙임
      const w = B(s * 35, -36, 8, 14, { wob, phase: ph + s });
      part(F, w.shape, C.blue, w.pts, { r: 1.7, seed: 40 + s, boil, gaps: [[s > 0 ? 0.2 : 0.3, 0.1]] });
      F(both(w.shape, blob(s * 35, -25, 9, 6)), C.blueDeep);
      // 겹쳐진 깃털 결
      for (const y of [-42, -34]) F(both(w.shape, stroke([[s * 29, y - 2], [s * 35, y + 2], [s * 41, y - 2]], 0.6)), C.blueLight);
    }
    // 새발: 다리 + 앞으로 세 발가락 + 뒤로 한 발가락
    const lift = feet || [0, 0];
    [-1, 1].forEach((s, i) => {
      const x = s * 10, top = by + bry - 4, foot = -2 + lift[i];
      const col = C.feet;
      F(stroke([[x, top], [x, foot]], 1.15), col);
      for (const [tx, ty] of [[-5, 1.5], [0.5, 2.6], [5.5, 1.2]]) F(stroke([[x, foot], [x + tx, foot + ty]], 1), col);
      F(stroke([[x, foot], [x - 2, foot - 2.2]], 0.9), col);
    });
  } else {
    // 걷기 발 (몸 아래로 살짝 보임)
    if (feet) for (const [fx, lift] of [[-18, feet[0]], [18, feet[1]]]) {
      const f = B(fx, -4 + lift, 9, 6, { wob, phase: ph + fx });
      part(F, f.shape, C.paw, f.pts, { r: 1.7, seed: fx, boil, gaps: [[0.62, 0.12]] });
    }
    // 앞발: 몸 앞에 모은 작은 손 / 들려 있을 때 늘어진 손 / 볼을 감싼 손
    const PAW = { front: [12, -12, 6.5, 5.2], dangle: [13, -7, 6, 5.8], cheeks: [22, -22, 6.5, 5.5] }[paws];
    // pawPos: 앞발 위치를 직접 지정 [[x, y, rx, ry] (왼쪽), [...] (오른쪽)]
    // arms: 팔을 쭉 뻗을 때 손 위치 [[x, y] (왼쪽), [...] (오른쪽)]. 어깨에서 손까지 털색 팔을 그리고 끝에 앞발
    if (arms) [-1, 1].forEach((s, i) => {
      const [hx, hy] = arms[i], sh = [s * 36, -36];
      const arm = tubePts([sh, [(sh[0] + hx) / 2 + s * 2, (sh[1] + hy) / 2], [hx, hy]], 6);
      part(F, polygon(arm), C.fur, arm, { r: 1.6, seed: 24 + s, boil, gaps: [[0.02, 0.06]] });
      const p = B(hx, hy, 6.5, 5.6, { wob, phase: ph + s * 2 });
      part(F, p.shape, C.paw, p.pts, { r: 1.5, rough: 0.35, seed: 7 + s, boil, gaps: [[s > 0 ? 0.78 : 0.6, 0.1]] });
    });
    else if (PAW || pawPos) [-1, 1].forEach((s, i) => {
      const [x, y, rx, ry] = pawPos ? pawPos[i] : [s * PAW[0], ...PAW.slice(1)];
      const p = B(x, y, rx, ry, { wob, phase: ph + s * 2 });
      part(F, p.shape, C.paw, p.pts, { r: 1.5, rough: 0.35, seed: 7 + s, boil, gaps: [[s > 0 ? 0.78 : 0.6, 0.1]] });
    });
  }
  if (afterPaws) afterPaws({ F, part, B, ph, boil, C });
}

function heart(px, x, y, s, a = 1, boil = 0) {
  const pts = heartPts(x, y, s);
  fill(px, SCREEN, polygon(pts), HEART, a);
  fill(px, SCREEN, sketchLine(pts, { r: 1.3, rough: 0.25, seed: 9, boil, gaps: [[0.97, 0.06]] }), INK, a);
}
// 열린 손그림 선 (Z 글자): 양 끝이 가늘고 굵기가 조금씩 변함
function openLine(pts, { r = 1.25, seed = 0, boil = 0, step = 0.8 } = {}) {
  const dense = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 0; k < n; k++) dense.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]);
  }
  dense.push(pts[pts.length - 1]);
  const L = dense.length;
  const rad = dense.map((_, j) => r * (1 + 0.2 * Math.sin(j * 0.7 + seed + boil)) * Math.min(1, 0.4 + (0.6 * Math.min(j, L - 1 - j)) / 4));
  const segs = [];
  for (let j = 0; j + 1 < L; j++) segs.push({ ax: dense[j][0], ay: dense[j][1], bx: dense[j + 1][0], by: dense[j + 1][1], ra: rad[j], rb: rad[j + 1] });
  return varStroke(segs);
}
function zz(px, x, y, s, a = 1, boil = 0) {
  fill(px, SCREEN, openLine([[x, y], [x + s, y], [x, y + s], [x + s, y + s]], { seed: 4, boil }), INK, a);
}
const deg = (d) => (d * Math.PI) / 180;
const frame = (draw) => { const px = Buffer.alloc(CW * CH * 4); draw(px); return px; };

// ---------- 상태별 이미지 ----------
const NAMES = { bear: '곰', cat: '검은 고양이', dog: '푸들', bird: '오목눈이', rabbit: '토끼', quokka: '쿼카' };
// 더블클릭하면 말풍선에 무작위로 보여줄 대사 (pet.json phrases)
const PHRASES = {
  bear: ['꿀 먹고 싶다', '오늘도 수고했어!', '하암… 졸려', '같이 쉬었다 하자', '꿀단지 어디 뒀더라?'],
  cat: ['냥?', '쓰다듬어도 돼', '간식 시간 아니야?', '집사, 일 열심히 해', '흥, 별로 안 반가워'],
  dog: ['산책 가자!', '헥헥 신난다!', '놀아줘 놀아줘!', '오늘 최고야!', '꼬리가 멈추질 않아'],
  rabbit: ['당근 있어?', '깡총!', '오늘도 힘내!', '귀 쫑긋', '세수 다 했어'],
  quokka: ['오늘도 웃자!', '나뭇잎 맛있다', '행복은 가까이에 있어', '헤헤', '같이 사진 찍을래?'],
  bird: ['짹짹!', '날씨 좋다!', '조금만 쉬어가', '포르르', '오늘 하늘 봤어?'],
};

function makeSet(kind, outDir, clicks) {
  fs.mkdirSync(outDir, { recursive: true });
  for (const f of fs.readdirSync(outDir)) if (/\.(png|gif|webp|apng)$/i.test(f)) fs.unlinkSync(path.join(outDir, f));
  const write = (name, buf) => { fs.writeFileSync(path.join(outDir, name), buf); console.log(`${kind}/${name}`, buf.length, 'bytes'); };
  // 강아지: 클릭·걷기에서는 혀를 내밀고 있음 (작은 입만 그대로)
  const D = (o) => frame((px) => drawPet(px, kind, kind === 'dog' && o.tongue ? { ...o, mouth: o.mouth === 'small' ? 'small' : 'tongue' } : o));

  // 대기: 선만 살짝 일렁임
  write('idle.png', encodeAPNG([0, 1, 2].map((b) => D({ boil: b })), 220));

  // 걷기 (새는 깡충깡충)
  const walk = kind === 'bird'
    ? [[0, 0, 0], [-6, -3, -3], [-9, -4, -4], [-4, -2, -2]].map(([dy, f0, f1], i) => D({ boil: i, pose: { dy }, look: 3, feet: [f0, f1], tail: -dy * 0.03 }))
    : [[0, -5, 0, 0.1], [-2, -2, -2, 0.05], [0, 0, -5, -0.05], [-2, -2, -2, 0.05]].map(([dy, f0, f1, t], i) =>
      D({ boil: i, pose: { dy }, look: 4, feet: [f0, f1], tail: kind === 'dog' ? [0.25, 0, -0.25, 0][i] : t, tongue: true, perk: [0.3, 0.22, 0.3, 0.22][i] }));
  write('walk.png', encodeAPNG(walk, kind === 'bird' ? 110 : 140));

  clicks.forEach((name, i) => write(`click_${i + 1}.png`, CLICKS[name](kind, (o) => D({ tongue: true, ...o }))));

  // 잠자기: 눈 감고 숨쉬기 + Z
  write('sleep.png', encodeAPNG([0, 1, 2, 3].map((i) => frame((px) => {
    drawPet(px, kind, { boil: i, eyes: 'closed', mouth: 'small', pose: { sy: i % 2 ? 1.02 : 0.98, dy: i % 2 ? -1 : 0 }, tail: 0.25 });
    const zy = kind === 'bird' ? 30 : 40;
    zz(px, 90, zy - i * 4, 6 + i, 1, i);
    if (i >= 2) zz(px, 103, zy - 13 - (i - 2) * 4, 4 + (i - 2), 0.8, i);
  })), 450));

  // 들려 있을 때: 동그란 눈, 벌린 입, 늘어진 앞발 (새는 날개를 퍼덕임)
  write('drag.png', encodeAPNG([0, 1, 2].map((b) => D({
    boil: b, eyes: 'big', mouth: 'open', paws: 'dangle', pose: { sy: 1.05 }, tail: 0.35,
    ...(kind === 'bird' ? { wings: [0.35, -0.1, 0.2][b] } : {}), ...(kind === 'dog' ? { perk: 1.05 } : {}),
  })), 160));

  // 밥 먹기 (반복): 밥그릇 뒤에 서서 고개를 숙였다 들며 오물오물. 앱이 캐릭터 앞에 밥그릇을 겹쳐 띄워서 아래쪽은 그릇에 가려짐
  write('eat.png', encodeAPNG([0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
    const down = i % 2 === 0;
    return kind === 'bird'
      ? D({ boil: i, eyes: down ? 'closed' : 'crescent', mouth: down ? 'small' : 'open', pose: { dy: down ? 10 : 3, rot: deg(down ? 6 : 0) }, tail: down ? 0.2 : -0.1 })
      : D({ boil: i, eyes: down ? 'closed' : 'crescent', mouth: down ? 'munch' : 'w', blush: 1.15, pose: { dy: down ? 8 : 4, sy: down ? 0.92 : 0.96, sx: down ? 1.04 : 1.02 },
        tail: i % 4 < 2 ? 0.25 : -0.25 });
  }), 150));
  writeBowls(outDir, PET_FOOD[kind], kind);

  fs.writeFileSync(path.join(outDir, 'pet.json'), JSON.stringify({
    name: NAMES[kind], size: 128, speed: 80, facing: 'right', sleepAfterSec: 600, phrases: PHRASES[kind],
  }, null, 2) + '\n');
}

// 클릭할 때 무작위로 하나씩 재생 (1회)
const CLICKS = {
  jump: (kind, D) => encodeAPNG([
    { pose: { dy: 4, sx: 1.08, sy: 0.9 }, eyes: 'squint' },
    { pose: { dy: -10, sx: 0.96, sy: 1.06 }, eyes: 'happy', tail: -0.2, perk: 1.0 },
    { pose: { dy: -20 }, eyes: 'happy', mouth: 'open', tail: -0.35, perk: 1.12 },
    { pose: { dy: -23 }, eyes: 'happy', mouth: 'open', tail: -0.4, perk: 1.18 },
    { pose: { dy: -16 }, eyes: 'happy', tail: -0.25, perk: 1.12 },
    { pose: { dy: -6, sx: 0.97, sy: 1.04 }, eyes: 'happy', perk: 1.02 },
    { pose: { dy: 4, sx: 1.1, sy: 0.88 }, eyes: 'squint' },
    {},
  ].map((o, i) => D({ boil: i, ...o, // 강아지는 귀가 신남을 보여주므로 점프를 낮게 (선 귀가 위쪽에서 잘리지 않게)
    pose: kind === 'dog' && o.pose ? { ...o.pose, dy: (o.pose.dy || 0) * 0.5 } : o.pose })), 70),
  // 몸은 그대로, 고개만 한쪽으로 갸웃 (궁금한 듯 동그란 눈)
  headTilt: (kind, D) => encodeAPNG([0, 8, 14, 16, 16, 16, 16, 14, 8, 0].map((d, i) =>
    D({ boil: i, headTilt: deg(d), eyes: d >= 14 ? 'big' : 'open', perk: kind === 'dog' && d >= 14 ? 0.5 : 0 })), 90),
  blush: (kind, D) => encodeAPNG([0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
    const mid = i > 0 && i < 7;
    const t = Math.sin((i / 7) * Math.PI);
    return D({ boil: i, eyes: mid ? 'squint' : 'open', paws: mid ? 'cheeks' : 'front', blush: 1 + 0.35 * t, pose: { sx: 1 + 0.04 * t, sy: 1 - 0.04 * t } });
  }), 90),
  tail: (kind, D) => encodeAPNG([0, 0.28, -0.25, 0.3, -0.25, 0.28, -0.15, 0].map((tail, i) =>
    D({ boil: i, tail: kind === 'dog' ? tail * 1.6 : tail, eyes: i === 0 || i === 7 ? 'open' : 'happy', pose: { dy: i % 2 ? -2 : 0 }, perk: i === 0 || i === 7 ? 0 : 1.0 + 0.1 * (i % 2) })), 90),
  heart: (kind, D) => encodeAPNG([0, 1, 2, 3, 4, 5, 6, 7].map((i) => frame((px) => {
    drawPet(px, kind, { boil: i, eyes: i === 0 || i === 7 ? 'open' : 'happy', pose: { dy: i >= 1 && i <= 6 ? -2 : 0 }, tail: i % 2 ? 0.15 : -0.1 });
    if (i >= 1 && i <= 6) {
      const t = (i - 1) / 5;
      heart(px, 64, 40 - t * 14, 5.5 + t * 3.5, i === 6 ? 0.5 : 1, i);
      if (i >= 3) heart(px, 90, 44 - (t - 0.4) * 14, 3.5 + t * 2, i === 6 ? 0.4 : 0.9, i);
    }
  })), 90),
  // 새: 클릭하면 항상 날개가 보임
  flap: (kind, D) => encodeAPNG([0, 0.45, -0.15, 0.45, -0.15, 0.45, -0.1, 0].map((w, i) =>
    D({ boil: i, wings: w, eyes: i === 0 || i === 7 ? 'open' : 'happy', pose: { dy: -Math.abs(w) * 10 }, feet: [-1, -1], tail: w * 0.4 })), 75),
  birdJump: (kind, D) => encodeAPNG([
    { pose: { dy: 3, sx: 1.06, sy: 0.92 }, eyes: 'squint' }, // 웅크릴 때는 날개를 접음
    { pose: { dy: -10 }, eyes: 'happy', wings: 0.4, mouth: 'open' },
    { pose: { dy: -20 }, eyes: 'happy', wings: -0.1, mouth: 'open' },
    { pose: { dy: -24 }, eyes: 'happy', wings: 0.4, mouth: 'open' },
    { pose: { dy: -18 }, eyes: 'happy', wings: -0.1 },
    { pose: { dy: -8 }, eyes: 'happy', wings: 0.3 },
    { pose: { dy: 3, sx: 1.08, sy: 0.9 }, eyes: 'squint' },
    {},
  ].map((o, i) => D({ boil: i, ...o })), 75),
  birdHeart: (kind, D) => encodeAPNG([0, 1, 2, 3, 4, 5, 6, 7].map((i) => frame((px) => {
    const mid = i >= 1 && i <= 6;
    drawPet(px, kind, { boil: i, eyes: mid ? 'happy' : 'open', wings: mid ? (i % 2 ? 0.3 : 0.05) : null, pose: { dy: mid ? -3 : 0 } });
    if (mid) {
      const t = (i - 1) / 5;
      heart(px, 64, 26 - t * 12, 5 + t * 3, i === 6 ? 0.5 : 1, i);
    }
  })), 90),
  // 쿼카: 두 앞발로 나뭇잎을 들고 오물오물. 한 입씩 줄어듦
  leaf: (kind, D) => encodeAPNG([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => {
    const bite = [0, 0, 1, 1, 2, 2, 3, 3, 4, 4][i], chew = i % 2 === 1;
    return D({ boil: i, eyes: i === 0 ? 'open' : 'crescent', mouth: chew ? 'munch' : 'w', blush: 1 + 0.1 * Math.min(bite, 2),
      pose: { sx: chew ? 1.03 : 1, sy: chew ? 0.98 : 1 }, pawPos: [[-10, -17, 5.6, 4.8], [11, -17, 5.6, 4.8]], props: (ctx) => leafProp(ctx, bite) });
  }), 120),
  // 곰: 꿀단지를 안고 앞발로 꿀을 찍어 할짝할짝
  honey: (kind, D) => encodeAPNG([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => {
    const atMouth = [0, 0, 1, 1, 0, 1, 1, 0, 0, 0][i], lick = atMouth && i % 2 === 0, dip = !atMouth && i >= 1 && i <= 8;
    const hand = atMouth ? [13, -27] : dip ? [7, -24] : [12, -14];
    return D({ boil: i, eyes: i >= 8 ? 'happy' : i >= 1 ? 'closed' : 'open', mouth: lick ? 'lick' : 'w', blush: i >= 8 ? 1.2 : 1,
      pawPos: [[-17, -13, 6.5, 5.4], [hand[0], hand[1], 6.5, 5.4]],
      props: (ctx) => honeyPot(ctx),
      afterPaws: i >= 2 && i <= 7 ? ({ F }) => { F(blob(hand[0] + 1, hand[1] - 4, 3.6, 2.4, {}), [255, 192, 60]); F(blob(hand[0] + 3, hand[1] - 1, 1.3, 2.2, {}), [255, 192, 60]); } : null });
  }), 120),
  // 곰: 하품. 입을 크게 벌리고 한쪽 앞발을 입 옆에 갖다 댐, 눈꼬리에 눈물
  stretch: (kind, D) => {
    const P = (y) => [[-12, -12, 6.5, 5.2], [13, y, 6.5, 5.4]];
    return encodeAPNG([
      {}, { eyes: 'closed', mouth: 'small', pawPos: P(-17) },
      { eyes: 'closed', mouth: 'yawn', pawPos: P(-22), pose: { sy: 1.02 } },
      { eyes: 'closed', mouth: 'yawn', pawPos: P(-24), pose: { sy: 1.04 }, tear: true },
      { eyes: 'closed', mouth: 'yawn', pawPos: P(-24), pose: { sy: 1.05, dy: -1 }, tear: true },
      { eyes: 'closed', mouth: 'yawn', pawPos: P(-25), pose: { sy: 1.05, dy: -1 }, tear: true },
      { eyes: 'closed', mouth: 'yawn', pawPos: P(-24), pose: { sy: 1.04 }, tear: true },
      { eyes: 'closed', mouth: 'small', pawPos: P(-19), tear: true },
      { eyes: 'closed', mouth: 'w', pose: { sx: 1.03, sy: 0.97 } },
      { eyes: 'closed', mouth: 'w' }, {},
    ].map((o, i) => D({ boil: i, ...o })), 120);
  },
  // 고양이: 하악질. 눈은 평소 그대로 + 화난 눈썹, 귀를 옆으로 눕히고 꼬리털을 부풀림, 몸을 뒤로 살짝 젖힘
  hiss: (kind, D) => encodeAPNG([0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
    const mid = i >= 1 && i <= 6, open = i >= 2 && i <= 6;
    return D({ boil: i, brows: mid ? 'angry' : null, mouth: open ? 'hiss' : 'w', earsBack: mid ? 1 : 0, puff: mid ? 3 : 0, tail: mid ? -0.35 : 0,
      pose: mid ? { dx: -2 + (i % 2 ? 1 : -1) * 0.8, rot: deg(-4), sx: 1.04, sy: 1.05 } : {} });
  }), 100),
  // 고양이: 사냥 전 엉덩이 씰룩씰룩. 몸을 낮게 웅크리고 눈을 조금 크게 뜬 채 엉덩이를 좌우로 흔듦
  hunt: (kind, D) => encodeAPNG([null, 0, -9, 9, -9, 9, -10, 10, -10, 10, 0, null].map((r, i) => {
    const crouch = r !== null;
    return D({ boil: i, rump: r, eyes: crouch ? 'hunt' : 'open', mouth: crouch ? 'small' : 'w',
      pose: crouch ? { dy: 5, sx: 1.06, sy: 0.88 } : {} });
  }), 85),
  // 고양이: 그루밍. 한쪽 앞발을 입가로 들어 올려 혀로 핥음 (눈 감고)
  groom: (kind, D) => encodeAPNG([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => {
    const mid = i >= 1 && i <= 8, lick = mid && i % 2 === 0;
    return D({ boil: i, eyes: mid ? 'closed' : 'open', mouth: lick ? 'lick' : 'w', tail: mid ? 0.12 * (i % 2 ? 1 : -1) : 0,
      pawPos: mid ? [[-12, -12, 6.5, 5.2], [14, lick ? -25 : -21, 7.2, 6.2]] : null, pose: { rot: mid ? deg(4) : 0 } });
  }), 110),
  // 고양이: 몸은 그대로 두고 얼굴만 오른쪽으로 기울여 부비부비 (반달 눈웃음)
  rub: (kind, D) => encodeAPNG([0, 9, 15, 10, 16, 10, 16, 10, 15, 0].map((d, i) =>
    D({ boil: i, headTilt: deg(d), eyes: d ? 'crescent' : 'open', blush: d ? 1.2 : 1, tail: d ? 0.12 * (i % 2 ? 1 : -1) : 0 })), 110),
  // 토끼: 두 앞발로 얼굴 닦기 (세수). 귀 뿌리 근처에서 볼까지 쓸어내리기를 두 번, 눈은 질끈
  wash: (kind, D) => {
    const PATH = [[21, -60], [26, -49], [28, -38], [27, -27]]; // 위 → 아래
    const seq = [null, 0, 1, 2, 3, 0, 1, 2, 3, null];
    return encodeAPNG(seq.map((k, i) => {
      if (k === null) return D({ boil: i });
      const [x, y] = PATH[k], [x2, y2] = PATH[Math.max(0, k - 1)]; // 오른발이 조금 늦게 따라 내려옴
      return D({ boil: i, eyes: 'squint', mouth: 'small', pawPos: [[-x, y, 6.4, 5.6], [x2, y2, 6.4, 5.6]],
        perk: k === 0 ? 0.6 : 0.2, pose: { sy: k === 0 ? 1.02 : 1, dy: k === 0 ? -1 : 0 } });
    }), 110);
  },
  // 강아지: 발라당 (등을 대고 누워 배를 보이고 네 발을 버둥버둥)
  // 구르는 중간 과정 없이 바로 뒤집힌 상태로 시작해서 버둥거린 뒤 바로 대기로 돌아감
  rollover: (kind, D) => encodeAPNG([176, 176, 176, 176, 176, 176, 176, 176].map((d, i) => {
    const up = d >= 160;
    // 뒤집혔을 때 네 발이 배 위로 쭉 올라와 버둥버둥 (로컬 y가 +일수록 화면 위)
    return D({ boil: i, belly: d >= 40, pose: { rot: deg(-d), dy: up ? -2 : d >= 100 ? -13 : d ? -6 : 0 }, eyes: up ? 'happy' : 'open',
      feet: d >= 100 ? (i % 2 ? [9, 5] : [5, 9]) : null, tail: up ? (i % 2 ? 0.3 : -0.3) : 0, perk: up ? 0.6 : 0,
      pawPos: up ? (i % 2 ? [[-8, 4, 6, 5.2], [8, 1, 6, 5.2]] : [[-8, 1, 6, 5.2], [8, 4, 6, 5.2]]) : null });
  }), 90),
  // 토끼: 앞발로 당근을 잡고 뇸뇸. 한 입씩 줄어듦
  carrot: (kind, D) => encodeAPNG([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => {
    const bite = [0, 0, 1, 1, 2, 2, 3, 3, 4, 4][i], chew = i % 2 === 1;
    return D({ boil: i, eyes: i === 0 ? 'open' : 'crescent', mouth: chew ? 'munch' : 'w', blush: 1 + 0.12 * Math.min(bite, 2),
      pose: { sx: chew ? 1.03 : 1, sy: chew ? 0.98 : 1 }, pawPos: [[8, -21, 5.2, 4.6], [22, -12, 5.2, 4.6]], props: (ctx) => carrotProp(ctx, bite, i) });
  }), 120),
};

// 꿀단지: 몸 앞 아래쪽에 안고 있는 갈색 단지, 입구에 노란 꿀이 넘쳐 흐름
function honeyPot({ F, part, ph, boil }) {
  const pot = smoothPts([[-13, -20], [-16, -12], [-14, -3], [-8, 0], [8, 0], [14, -3], [16, -12], [13, -20]], 2, 1);
  part(F, polygon(pot), [190, 126, 76], pot, { r: 1.4, rough: 0.3, seed: 85, boil, gaps: [[0.97, 0.03]] });
  F(stroke([[-15, -9], [15, -9]], 0.9), [160, 100, 58]); // 단지 띠
  const rim = blobPts(0, -20, 13, 3.6, { phase: ph });
  part(F, polygon(rim), [255, 196, 64], rim, { r: 1.2, rough: 0.2, seed: 86, boil, gaps: [[0.99, 0.01]] });
  F(polygon(smoothPts([[-9, -20], [-8, -14], [-6.5, -12.5], [-5, -14], [-4, -19]], 2, 1)), [255, 196, 64]); // 흘러내린 꿀
}
// 나뭇잎: 세로로 든 초록 잎. 윗부분(입 쪽)부터 bite만큼 줄어듦
function leafProp({ F, part, boil }, bite) {
  const top = -32 + bite * 3.2, bottom = -8;
  const mid = (top + bottom) / 2, h = bottom - top;
  const leaf = smoothPts([[0, bottom], [-10, mid + h * 0.15], [-7, top + h * 0.2], bite ? [-3, top] : [0, top - 2], ...(bite ? [[0, top + 1.5], [3, top]] : []), [7, top + h * 0.2], [10, mid + h * 0.15]], 2, 1);
  part(F, polygon(leaf), [128, 196, 108], leaf, { r: 1.2, rough: 0.3, seed: 92, boil, gaps: [[0.5, 0.04]] });
  F(stroke([[0, bottom - 1], [0, top + 2]], 0.6), [92, 156, 80]); // 잎맥
  for (const t of [0.35, 0.6]) { const y = bottom - h * t; if (y > top + 2) for (const sd of [-1, 1]) F(stroke([[0, y], [sd * 4, y - 3]], 0.5), [92, 156, 80]); }
  F(stroke([[0, bottom], [1, bottom + 4]], 0.9), [92, 156, 80]); // 꼭지
}
// 당근: 끝(입 쪽)이 bite만큼 줄어듦. 밑동에 초록 잎
function carrotProp({ F, part, ph, boil }, bite, i) {
  const base = [31, -9], tip0 = [2, -27];
  const k = 1 - bite * 0.13;
  const tip = [base[0] + (tip0[0] - base[0]) * k, base[1] + (tip0[1] - base[1]) * k];
  const len = Math.hypot(tip[0] - base[0], tip[1] - base[1]);
  const ux = (tip[0] - base[0]) / len, uy = (tip[1] - base[1]) / len, nx = -uy, ny = ux;
  const at = (t, w) => [base[0] + ux * len * t + nx * w, base[1] + uy * len * t + ny * w];
  for (const [a, l] of [[-0.8, 12], [-0.2, 14], [0.45, 11]]) { // 잎
    const c = Math.cos(a), sn = Math.sin(a), dx = -ux * c + uy * sn, dy = -uy * c - ux * sn;
    const leaf = smoothPts([[base[0], base[1]], [base[0] + dx * l * 0.5 - dy * 2.6, base[1] + dy * l * 0.5 + dx * 2.6], [base[0] + dx * l, base[1] + dy * l], [base[0] + dx * l * 0.5 + dy * 2.6, base[1] + dy * l * 0.5 - dx * 2.6]], 2, 1);
    part(F, polygon(leaf), [126, 196, 108], leaf, { r: 1.1, rough: 0.3, seed: 90 + l, boil, gaps: [[0.98, 0.03]] });
  }
  const tipW = bite ? 2.6 + bite * 0.5 : 0.8; // 베어 문 끝은 뭉툭하고 들쭉날쭉
  const body = smoothPts([at(0, 8), at(0.5, 6.4), at(1, tipW), ...(bite ? [at(1.03, tipW * 0.3), at(0.97, -tipW * 0.2)] : []), at(1, -tipW), at(0.5, -6.4), at(0, -8)], 2, 1);
  part(F, polygon(body), [250, 150, 70], body, { r: 1.3, rough: 0.3, seed: 95, boil, gaps: [[0.5, 0.04]] });
  for (const t of [0.25, 0.5, 0.72]) if (t < 0.95) F(stroke([at(t, -2.5), at(t + 0.04, 0.6)], 0.55), [214, 112, 44]); // 당근 결
  if (bite && i % 2 === 1) for (const [cx, cy] of [[-7, -24], [7, -33], [-4, -19]]) F(blob(cx, cy, 1.1, 1.1, {}), [250, 150, 70]); // 부스러기
}

// ---------- 밥그릇 (더블클릭하면 캐릭터가 먹으러 옴) ----------
// 캐릭터와 따로 띄우는 창에 그리는 112x72 이미지. 캐릭터 그림과 같은 128 기준 픽셀 크기라 캐릭터 크기 설정을 따라 같이 커지고 작아짐.
// 캐릭터마다 다른 음식: 곰 연어(한입 베어 문 자리에 주황 살), 고양이 생선, 푸들 사료, 토끼 당근, 쿼카 나뭇잎, 오목눈이 씨앗.
// level: 2 가득 / 1 반쯤 / 0 빈 그릇 (먹는 동안 줄어듦)
const BOWL_W = 112, BOWL_H = 72;
const BOWL = { body: [150, 196, 232], rim: [208, 230, 248], inside: [100, 138, 178], paw: [255, 248, 236] };
const minus = (a, b) => ({ bbox: a.bbox, inside: (x, y) => a.inside(x, y) && !b.inside(x, y) });
const rotAround = (pts, cx, cy, a) => rotPts(pts, [cx, cy], a);

function drawBowl(px, food, level, boil = 0) {
  const F = (shape, color, alpha) => fill(px, SCREEN, shape, color, alpha);
  const ph = boil * 2.1;
  const cx = 56, rimY = 40;
  // 그릇 몸통 (위가 넓고 아래가 좁은 사발)
  const bodyPts = smoothPts([[11, rimY], [101, rimY], [94, 58], [84, 67], [28, 67], [18, 58]], 2, 1.4);
  part(F, polygon(bodyPts), BOWL.body, bodyPts, { r: 1.9, seed: 81, boil, gaps: [[0.62, 0.04]] });
  for (const [x, y, r] of [[cx, 59.5, 3.4], [cx - 5, 54.6, 1.6], [cx, 53.4, 1.7], [cx + 5, 54.6, 1.6]]) F(blob(x, y, r, r * 0.9, {}), BOWL.paw); // 앞면 발자국 무늬
  // 입구: 바깥 테두리 타원 + 안쪽 그늘
  const outer = blob(cx, rimY, 45, 9.5, { wob: 0.01, phase: ph }), inner = blob(cx, rimY - 0.6, 38.5, 6.6, { wob: 0.01, phase: ph + 1 });
  F(outer, BOWL.rim);
  F(inner, BOWL.inside);
  // 음식 (입구 위로 소복이)
  if (level > 0) FOODS[food](F, level, boil);
  // 앞쪽 테두리를 음식 위에 다시 그려서 음식이 그릇 안에 담긴 것처럼
  F({ bbox: outer.bbox, inside: (x, y) => outer.inside(x, y) && !inner.inside(x, y) && y > rimY - 1 }, BOWL.rim);
  F(sketchLine(blobPts(cx, rimY, 45, 9.5, { wob: 0.01, phase: ph }), { r: 1.7, seed: 83, boil, gaps: [[0.3, 0.03]] }), INK);
  if (level === 0) for (const [x, y] of [[44, 40], [61, 41.5], [70, 39]]) F(blob(x, y, 1.3, 1, {}), FOOD_CRUMB[food]); // 빈 그릇에 남은 부스러기
}

const FOOD_CRUMB = { salmon: [250, 140, 90], fish: [150, 168, 190], kibble: [176, 120, 72], carrot: [250, 150, 70], leaf: [128, 196, 108], seed: [222, 196, 150] };

// 생선 한 마리: 머리(왼쪽)에 눈, 오른쪽에 꼬리. bite: 등에 한입 베어 문 자리 (연어는 안쪽 주황 살이 보임)
function fishShape(F, { x, y, len, ang, skin, belly, bite = null, flesh = null, seed, boil }) {
  const rx = len / 2, ry = len * 0.2;
  const R = (pts) => rotAround(pts, x, y, ang);
  const bodyPts = R(blobPts(x, y, rx, ry, { phase: boil }));
  const tailPts = R(smoothPts([[x + rx - 3, y], [x + rx + ry * 1.3, y - ry * 1.1], [x + rx + ry * 0.9, y], [x + rx + ry * 1.3, y + ry * 1.1]], 1, 1));
  let body = polygon(bodyPts);
  part(F, polygon(tailPts), skin, tailPts, { r: 1.2, rough: 0.3, seed: seed + 1, boil, gaps: [[0.98, 0.02]] });
  let biteShape = null;
  if (bite) {
    const [bx, by] = R([[x + bite.dx, y - ry * 0.75]])[0];
    biteShape = blob(bx, by, bite.r, bite.r * 0.85, { wob: 0.08, phase: seed });
    body = minus(body, biteShape);
  }
  F(body, skin);
  F(both(body, polygon(R(blobPts(x, y + ry * 0.45, rx * 0.85, ry * 0.5, {})))), belly); // 배 쪽 밝은 색
  if (biteShape) { // 베어 문 자리 안쪽: 주황 살 + 흰 결
    const [bx, by] = R([[x + bite.dx, y - ry * 0.75]])[0];
    const ring = minus(both(polygon(bodyPts), blob(bx, by, bite.r + 5, (bite.r + 5) * 0.85, {})), biteShape);
    F(ring, flesh);
    for (const k of [-1, 1]) F(both(ring, stroke([[bx + k * (bite.r + 1.5), by - 4], [bx + k * (bite.r + 0.6), by + 4]], 0.45)), [255, 236, 220]);
  }
  const outline = sketchLine(bodyPts, { r: 1.25, rough: 0.3, seed, boil, gaps: [[0.97, 0.03]] });
  F(biteShape ? minus(outline, biteShape) : outline, INK); // 베어 문 자리에는 몸 외곽선이 없음
  if (biteShape) { // 베어 문 자리 테두리는 몸 안쪽에만
    const [bx, by] = R([[x + bite.dx, y - ry * 0.75]])[0];
    F(both(polygon(bodyPts), sketchLine(blobPts(bx, by, bite.r, bite.r * 0.85, { wob: 0.08, phase: seed }), { r: 0.9, rough: 0.2, seed: seed + 3, boil })), INK);
  }
  const [ex, ey] = R([[x - rx * 0.62, y - ry * 0.15]])[0];
  F(blob(ex, ey, 1.4, 1.4, {}), INK); // 눈
  F(stroke(R([[x - rx * 0.4, y - ry * 0.7], [x - rx * 0.32, y + ry * 0.6]]), 0.55), INK); // 아가미
}

const FOODS = {
  salmon(F, level, boil) { // 곰: 연어. 등을 한입 베어 물어 안쪽 주황 살이 보임
    // 가득: 등 가운데를 한입 / 반쯤: 머리 쪽을 크게 먹어 꼬리 쪽만 남음
    if (level === 2) fishShape(F, { x: 55, y: 31, len: 58, ang: -0.08, skin: [188, 196, 212], belly: [244, 196, 186], bite: { dx: 2, r: 7 }, flesh: [250, 136, 84], seed: 120, boil });
    else fishShape(F, { x: 58, y: 33, len: 44, ang: -0.08, skin: [188, 196, 212], belly: [244, 196, 186], bite: { dx: -15, r: 10 }, flesh: [250, 136, 84], seed: 121, boil });
  },
  fish(F, level, boil) { // 고양이: 생선 두 마리 (반쯤이면 한 마리)
    if (level === 2) fishShape(F, { x: 68, y: 30, len: 36, ang: 0.22, skin: [132, 152, 178], belly: [222, 230, 240], seed: 150, boil });
    fishShape(F, { x: 47, y: 34, len: 42, ang: -0.18, skin: [150, 168, 190], belly: [222, 230, 240], seed: 140, boil });
  },
  kibble(F, level, boil) { // 푸들(그리고 사용자 캐릭터 기본): 동글동글 사료
    const all = [[30, 37], [40, 36], [50, 37], [60, 36], [70, 37], [80, 36], [35, 31], [45, 30], [55, 30], [65, 30], [75, 31], [50, 25], [60, 25]]; // 납작하게 쌓아서 먹는 얼굴을 가리지 않게
    const list = level === 2 ? all : all.slice(0, 8);
    list.forEach(([x, y], i) => {
      const k = B4(x, y, 5.4, 4.4, boil + i);
      part(F, k.shape, i % 3 ? [184, 126, 76] : [160, 104, 60], k.pts, { r: 1, rough: 0.2, seed: 160 + i, boil, gaps: [[0.98, 0.02]] });
      F(blob(x - 1.4, y - 1.2, 1.4, 1, {}), [214, 168, 120]); // 반짝
    });
  },
  carrot(F, level, boil) { // 토끼: 뾰족한 끝을 그릇 안에 묻고 비스듬히 꽂힌 당근 (잎이 위로)
    const list = level === 2 ? [[40, 36, -0.45], [56, 34, -0.05], [72, 36, 0.4]] : [[56, 35, -0.15]];
    list.forEach(([x, y, a], i) => {
      const R = (pts) => rotAround(pts, x, y, a);
      for (const [lx, la] of [[-2.6, -0.45], [0, 0], [2.6, 0.45]]) {
        const leaf = R(smoothPts([[x + lx * 0.5, y - 17], [x + lx - 2.2, y - 23], [x + lx + la * 5, y - 30], [x + lx + 2.2, y - 23]], 2, 1));
        part(F, polygon(leaf), [126, 196, 108], leaf, { r: 0.9, rough: 0.2, seed: 170 + i * 3 + lx, boil, gaps: [[0.98, 0.02]] });
      }
      const body = R(smoothPts([[x - 6, y - 17], [x + 6, y - 17], [x + 4.6, y - 6], [x + 1.4, y + 5], [x - 1.4, y + 5], [x - 4.6, y - 6]], 2, 1));
      part(F, polygon(body), [250, 150, 70], body, { r: 1.1, rough: 0.25, seed: 175 + i, boil, gaps: [[0.98, 0.02]] });
      for (const t of [-12, -6]) F(stroke(R([[x - 3.6, y + t], [x + 0.6, y + t + 1]]), 0.5), [214, 112, 44]);
    });
  },
  leaf(F, level, boil) { // 쿼카: 나뭇잎 더미
    const list = level === 2 ? [[42, 34, -0.6], [70, 34, 0.6], [56, 30, 0], [48, 24, -0.3], [64, 25, 0.35]] : [[48, 34, -0.5], [62, 33, 0.4]];
    list.forEach(([x, y, a], i) => {
      const R = (pts) => rotAround(pts, x, y, a);
      const leaf = R(smoothPts([[x - 13, y], [x - 4, y - 6.5], [x + 13, y], [x - 4, y + 6.5]], 2, 1));
      part(F, polygon(leaf), i % 2 ? [128, 196, 108] : [112, 180, 96], leaf, { r: 1, rough: 0.25, seed: 180 + i, boil, gaps: [[0.98, 0.02]] });
      F(stroke(R([[x - 11, y], [x + 10, y]]), 0.5), [86, 146, 76]);
    });
  },
  seed(F, level, boil) { // 오목눈이: 씨앗 (줄무늬 해바라기씨 + 작은 곡식)
    const all = [[34, 37, 0.4], [44, 35, -0.3], [54, 37, 0.1], [64, 35, 0.5], [74, 37, -0.4], [39, 30, -0.6], [49, 29, 0.3], [59, 29, -0.2], [69, 30, 0.6], [46, 24, 0.2], [56, 24, -0.5], [66, 25, 0.1]];
    const list = level === 2 ? all : all.slice(0, 7);
    list.forEach(([x, y, a], i) => {
      const sun = i % 3 === 0;
      const pts = rotAround(blobPts(x, y, sun ? 5.5 : 3.6, sun ? 2.8 : 2.4, {}), x, y, a);
      part(F, polygon(pts), sun ? [96, 90, 96] : [232, 206, 156], pts, { r: 0.8, rough: 0.15, seed: 190 + i, boil, gaps: [[0.98, 0.02]] });
      if (sun) F(stroke(rotAround([[x - 4, y], [x + 4, y]], x, y, a), 0.6), [236, 230, 220]); // 해바라기씨 줄무늬
    });
  },
};
// 동글동글한 작은 사료 한 알 (도형 + 외곽선 점)
function B4(x, y, rx, ry, phase) { return { shape: blob(x, y, rx, ry, { n: 2.2, wob: 0.05, phase }), pts: blobPts(x, y, rx, ry, { n: 2.2, wob: 0.05, phase }) }; }

const PET_FOOD = { bear: 'salmon', cat: 'fish', dog: 'kibble', rabbit: 'carrot', quokka: 'leaf', bird: 'seed' };

// 밥그릇 3장(가득·반쯤·빈 그릇)을 캐릭터 폴더에 씀. 선 일렁임은 대기 상태처럼 3장
function writeBowls(outDir, food, label) {
  const save = [CW, CH];
  CW = BOWL_W; CH = BOWL_H;
  for (const [name, level] of [['bowl_full.png', 2], ['bowl_half.png', 1], ['bowl_empty.png', 0]]) {
    const frames = [0, 1, 2].map((b) => frame((px) => drawBowl(px, food, level, b)));
    const buf = encodeAPNG(frames, 220, BOWL_W, BOWL_H);
    fs.writeFileSync(path.join(outDir, name), buf);
    console.log(`${label}/${name}`, buf.length, 'bytes');
  }
  [CW, CH] = save;
}


// ---------- 펭귄 (머리:몸통 = 1:1) ----------
const PENGUIN_WING_MAX = 1.05; // 날개를 가장 많이 벌리는 각도 (라디안, 약 60°)
const PENGUIN = { fur: [82, 86, 98], deep: [66, 70, 82], white: [248, 248, 251], beak: [248, 196, 64], feet: [54, 54, 62] }; // 발은 검정에 가깝게 (외곽선과 구분되도록 아주 조금 밝게)
// wingAngle: 날개가 몸 바깥으로 벌어진 각도(라디안), look: 얼굴을 옆으로 돌린 정도(px), feet: [왼발, 오른발] 들어 올린 높이(음수가 위)
// eyeTilt: 눈 기울기(라디안). +면 바깥쪽 끝이 처짐, -면 안쪽 끝이 처짐. 기본은 안쪽 끝이 7° 처진 새침한 눈.
// 반사광은 기본으로 넣지 않고, 표정 변화가 필요한 상태(놀람·신남 등)에서만 넣음
// eyes: 'tilt' 기본 새침한 눈 / 'round' 놀라서 동그래진 눈(반사광) / 'closed' 눈 감고 웃음
// beak: 'closed' / 'open' (먹이를 받으려고 벌림), fish: 부리에 문 물고기·튀어 오르는 물고기 { x, y, ang, len, wiggle }, splash: 물방울 [[x, y, r], ...]
function drawPenguin(px, { boil = 0, pose = {}, wingAngle = 0.36, look = 0, feet = [0, 0], eyeTilt = -7 * Math.PI / 180,
  eyes = 'tilt', beak: beakShape = 'closed', fish = null, splash = null, blushK = 1, headTilt = 0, lookY = 0, bellyShift = 0, feetBack = null, extra = null, hideWing = 0, wingShift = 0, wingDown = 0, neckFill = false, profile = null, flatBelly = 0 } = {}) {
  const C = PENGUIN;
  const view = makeView(pose);
  const F = (shape, color, alpha) => fill(px, view, shape, color, alpha);
  // headTilt: 몸은 그대로 두고 머리만 갸웃. 목(0, -46)을 축으로 얼굴 요소를 돌리고, 윤곽선도 머리 쪽만 휘게 함
  const NECK = [0, -46];
  const rotAt = (x, y, a) => { const c = Math.cos(a), sn = Math.sin(a), u = x - NECK[0], v = y - NECK[1]; return [NECK[0] + c * u - sn * v, NECK[1] + sn * u + c * v]; };
  const neckW = (y) => Math.max(0, Math.min(1, (-40 - y) / 18));
  const hview = { toLocal: (wx, wy) => rotAt(...view.toLocal(wx, wy), -headTilt), toWorld: (lx, ly) => view.toWorld(...rotAt(lx, ly, headTilt)) };
  const FH = headTilt ? (shape, color, alpha) => fill(px, hview, shape, color, alpha) : F;
  const ph = boil * 2.1, wob = 0.022;
  const B = (cx, cy, rx, ry, o = {}) => ({ shape: blob(cx, cy, rx, ry, o), pts: blobPts(cx, cy, rx, ry, o) });
  // 발 (몸 뒤로 살짝 보임)
  // 발: 펭귄 물갈퀴 발을 둥글둥글하게. 납작한 주걱 모양에 앞쪽 가장자리가 발가락 세 개로 동글동글, 발끝은 살짝 바깥쪽.
  // 몸 아래에 겹쳐서 몸과 발 사이에 빈틈이 보이지 않게 함
  for (const [s, lift] of [[-1, feet[0]], [1, feet[1]]]) {
    const fb = feetBack ? feetBack[s < 0 ? 0 : 1] : [0, 0, 0];
    const fx = s * 11.5 + fb[0], fy = -1 + lift + fb[1]; // 몸 아래쪽에 더 깊이 겹쳐서, 둥근 몸 밑동과 발 사이가 비어 보이지 않게 (보이는 발도 조금 작아짐)
    const toes = [];
    for (let k = 0; k <= 24; k++) { // 아래쪽 가장자리: 오른쪽 → 왼쪽, 발가락 세 개 볼록
      const u = 1 - k / 24, x = -10 + 20 * u;
      toes.push([fx + x, fy + 2.6 + 2.2 * Math.abs(Math.sin(u * Math.PI * 3)) * Math.pow(Math.sin(u * Math.PI), 0.5)]);
    }
    if (feetBack && Math.hypot(fb[0], fb[1]) > 4) { // 발을 몸 밖으로 뻗으면 짧은 다리로 몸과 이어 줌
      const leg = [[s * 11.5 + fb[0] * 0.25, -8], [fx, fy - 2]];
      F(stroke(leg, 4.6), INK); F(stroke(leg, 3.2), C.feet);
    }
    const foot = rotPts(smoothPts([[fx - 7, fy - 4], [fx + 7, fy - 4], [fx + 10.5, fy + 0.5], ...toes, [fx - 10.5, fy + 0.5]], 1, 1), [fx, fy], s * 0.22 + fb[2]);
    part(F, polygon(foot), C.feet, foot, { r: 1.4, rough: 0.3, seed: 40 + s, boil, gaps: [[0.15, 0.06]] });
  }
  // 머리와 몸통을 하나의 윤곽으로 (경계선 없음): 머리를 몸통에 깊게 겹쳐 얹고, 두 덩어리를 합친 모양의 둘레만 그림.
  // 목 덩어리는 넣지 않아서 머리와 몸통이 만나는 곳이 자연스럽게 살짝 들어감
  const parts = [[0, -66, 31, 24, 2.2], [0, -28, 34, 26, 2.25]];
  if (neckFill) parts.push([0, -47, 33, 17, 2.4]); // 엎드리면 머리와 몸이 만나는 곳의 패임이 경계처럼 보여서 메움 (서 있을 때는 넣지 않음)
  const insideAt = (x, y) => parts.some(([cx, cy, rx, ry, n]) => Math.abs((x - cx) / rx) ** n + Math.abs((y - cy) / ry) ** n <= 1);
  const outline = [];
  for (let k = 0; k < 140; k++) {
    const t = (k / 140) * Math.PI * 2, c = Math.cos(t), sn = Math.sin(t);
    let lo = 0, hi = 90; // 중심(0, -50)에서 바깥쪽으로 경계를 이분 탐색
    for (let it = 0; it < 24; it++) { const mid = (lo + hi) / 2; if (insideAt(c * mid, -50 + sn * mid)) lo = mid; else hi = mid; }
    const r = lo * (1 + wob * (0.6 * Math.sin(3 * t + ph) + 0.4 * Math.sin(5 * t + ph * 1.7 + 1.3)));
    let ox = c * r;
    if (flatBelly && ox > flatBelly) ox = flatBelly + (ox - flatBelly) * 0.12; // 엎드린 배: 바닥 쪽(+x)을 평평하게 눌러 매끄럽게 미끄러지는 느낌
    outline.push([ox, Math.min(-50 + sn * r, -0.5)]);
  }
  const silPts = resample(smoothPts(outline, 2, 99), 1.4).map(([x, y]) => (headTilt ? rotAt(x, y, headTilt * neckW(y)) : [x, y]));
  const sil = polygon(silPts);
  part(F, sil, C.fur, silPts, { seed: 1, boil, gaps: [[0.62, 0.035], [0.3, 0.03], [0.9, 0.025]] });
  const body = { shape: sil };
  // 하얀 얼굴과 배는 하나로 이어진 호리병 모양: 얼굴과 넓은 배 두 덩어리가 겹친 곳이 살짝만 잘록함. 날개보다 먼저 칠해서 날개가 겹치면 날개가 위
  const LY = lookY;
  const faceWhite = { bbox: [-30 + look, -80 + LY, 30 + look, -44 + LY], inside: (x, y) => [blob(-11 + look, -64 + LY, 13.5, 12.5, {}), blob(11 + look, -64 + LY, 13.5, 12.5, {}), blob(look, -56 + LY, 17, 9.5, {})].some((b) => b.inside(x, y)) };
  const bellyWhite = blob(bellyShift, -29, 26, 21.5, { wob, phase: ph + 1 });
  const silH = headTilt ? { bbox: [-60, -110, 60, 10], inside: (x, y) => sil.inside(...rotAt(x, y, headTilt)) } : sil; // 머리 좌표에서 본 몸 윤곽
  // profile: 엎드린 옆모습 (배밀기). 로컬 좌표 그대로 몸을 눕혀 그리므로 +x가 바닥 쪽, -y가 앞(머리) 쪽.
  //   흰 배는 바닥 쪽에 얇은 띠로만, 얼굴은 눈 하나·볼터치 하나·앞으로 뾰족한 부리
  //   { edge: 흰 배가 시작하는 x, eyes, blushK }
  if (profile) {
    const E = profile.edge;
    const band = { bbox: [E - 4, -96, 40, 2], inside: (x, y) => x > E + (profile.notch || 0) * Math.exp(-(((y + 60) / 7) ** 2)) && y > -86 }; // notch: 하트 얼굴 뒤쪽 잘록한 곳 (흰 띠가 바닥 쪽으로 물러남)
    F(both(band, sil), C.white);
  } else {
  FH(both(faceWhite, silH), C.white);
  F(both(bellyWhite, sil), C.white); // 배 아래는 진회색 띠를 남겨 발과 흰 배가 맞닿지 않게 // 이음 덩어리 없이 넓힌 배가 얼굴 아래에 바로 겹침
  }
  // 날개: 어깨에서 몸 바깥쪽으로 비스듬히 뻗은 작은 지느러미 (끝이 바깥·아래로)
  for (const s of [-1, 1]) {
    if (s === hideWing) continue; // 엎드렸을 때 등 쪽 날개는 몸에 가려 안 보임
    // 어깨가 몸에서 자연스럽게 이어지도록: 날개 뿌리를 몸 안쪽으로 깊게 넣고 몸과 같은 색으로 칠한 뒤,
    // 외곽선은 몸 바깥으로 나온 부분에만 그림 (몸 외곽선도 날개가 덮은 곳은 지워짐). 날개를 돌려도 뿌리는 늘 몸 안에 있음
    // 축(어깨)은 머리와 몸통이 만나는 목 쪽 가까이에 둠 → 머리 옆선에서 날개 바깥선으로 바로 이어져 어깨 윤곽이 단순해짐
    // 날개를 많이 벌릴수록 축을 조금 아래로 내림 (활짝 펴면 얼굴 옆에서 바로 나오는 것처럼 보였음).
    // 벌리는 각도도 PENGUIN_WING_MAX까지만
    const ang = Math.min(wingAngle, PENGUIN_WING_MAX); // 음수면 날개가 몸 앞(배 쪽)으로 겹침 (배밀기)
    const drop = 7 * Math.max(0, Math.min(1, (ang - 0.36) / (PENGUIN_WING_MAX - 0.36)));
    // wingShift: 날개를 몸 안쪽으로 옮김 (배밀기에서 옆구리 진회색 부분에 붙임)
    const wp = rotPts(blobPts(s * (26 - wingShift), -35 + drop + wingDown, 7.5, 18, { wob, phase: ph + s * 2 }), [s * (21 - wingShift), -51 + drop + wingDown], -s * ang); // wingDown: 날개를 발 쪽으로
    const wing = polygon(wp);
    F(wing, wingAngle < 0 ? C.deep : C.fur); // 몸 위에 겹친 날개는 살짝 진하게 해서 몸과 구분
    F(wingAngle < 0 ? minus(sketchLine(wp, { r: 1.3, rough: 0.4, seed: 20 + s, boil, gaps: [] }), blob(s * (21 - wingShift), -51 + drop + wingDown, 9, 9, {})) : minus(sketchLine(wp, { r: 1.8, seed: 20 + s, boil, gaps: [] }), sil), INK); // 몸 위에 겹친 날개는 둘레를 그리되 어깨(뿌리) 쪽은 몸과 이어지게 비움
    F(both(wing, minus(blob(s * 33, -22, 10, 10, {}), sil)), C.deep, 0.55); // 날개 끝만 살짝 진하게
    // 겨드랑이 아래쪽 안쪽 선만 가늘게: 날개가 몸에 붙어 있다는 것만 보이고 어깨 쪽은 이어진 채로
    F(both(both(sil, { bbox: [-60, -40, 60, 0], inside: (x, y) => y > -38 }), sketchLine(wp, { r: 1.1, rough: 0.3, seed: 24 + s, boil, gaps: [] })), INK);
  }
  const head = { shape: sil }; // 얼굴 가면은 합친 윤곽 안쪽에만
  // 얼굴: 눈 둘레가 하얀 하트 모양 가면
  if (profile) {
    // 옆얼굴: 눈 둘레부터 앞얼굴·턱까지 흰색이 배로 이어짐, 볼터치는 눈 아래 바닥 쪽, 부리는 머리 앞 끝에서 앞으로
    const ex = -2, ey = -76;
    // 정면의 하트 모양 흰 얼굴을 옆에서 본 모양: 눈을 감싸는 둥근 볼록(하트 한쪽)이 뒤로 솟고, 그 뒤가 잘록하게 들어갔다가 흰 배로 이어짐
    const lobe = blob(ex - 1.5, ey + 1.5, 9.5, 10.5, { wob, phase: ph });   // 하트 한쪽 (눈 둘레)
    const chin = blob(9, -86, 14, 17, { wob, phase: ph + 1 });             // 앞얼굴·턱
    F(both({ bbox: [-20, -110, 40, -50], inside: (x, y) => lobe.inside(x, y) || chin.inside(x, y) }, sil), C.white);
    F(blob(ex + 9.5, ey + 3, 4.4 * (profile.blushK || 1), 3.4 * (profile.blushK || 1), { wob, phase: ph }), BLUSH, 0.9);
    if ((profile.eyes || 'tilt') === 'closed') F(stroke([[ex - 0.5, ey - 3.2], [ex + 1.4, ey - 1], [ex + 1.4, ey + 1], [ex - 0.5, ey + 3.2]], 1.2), INK); // 감은 눈 ︶ (화면 가로 = 로컬 y)
    else F(polygon(rotPts(blobPts(ex, ey, 3.4, 3.8, { n: 2 }), [ex, ey], 0.2)), INK);
    const bk = smoothPts([[-7, -85], [4, -84], [0.5, -91], [-1.5, -100]], 1, 1); // 앞으로 뾰족
    part(F, polygon(bk), C.beak, bk, { r: 1, rough: 0.2, seed: 9, boil, gaps: [[0.999, 0.001]] });
  } else {
  // 볼터치, 눈
  for (const s of [-1, 1]) FH(blob(s * 19 + look, -57.7 + LY, 6 * blushK, 4.4 * blushK, { wob, phase: ph + s }), BLUSH, 0.9); // 볼터치 높이(8.8)의 25%만큼 올림
  // 눈: 아기 펭귄처럼 가로로 긴 아몬드 모양을 살짝 기울임 (안쪽 끝이 7° 처진 새침한 눈. 더 기울이면 사나워 보임)
  for (const s of [-1, 1]) {
    const ex = s * 11 + look, ey = -65 + LY;
    if (eyes === 'round') { // 놀람: 동그랗게 커진 눈 + 반사광 (표정이 바뀔 때만 반사광을 넣음)
      FH(blob(ex, ey - 0.5, 4.2, 4.6, {}), INK);
      FH(blob(ex - 1.4, ey - 2, 1.4, 1.3, {}), [255, 255, 255], 0.95);
    } else if (eyes === 'closed') { // 눈 감고 웃음 ︶
      FH(stroke([[ex - 4.5, ey - 1], [ex - 2, ey + 1.4], [ex + 2, ey + 1.4], [ex + 4.5, ey - 1]], 1.25), INK);
    } else {
      const eye = rotPts(blobPts(ex, ey, 4.6, 3.4, { n: 2 }), [ex, ey], s * eyeTilt);
      FH(polygon(eye), INK);
    }
  }
  // 노란 부리 (작고 둥근 세모)
  if (beakShape === 'open' || beakShape === 'wide') {
    const wd = beakShape === 'wide' ? 2.2 : 0; // 꽥: 더 크게 벌림 // 위아래로 벌린 부리
    const up = smoothPts([[-6 + look, -62 + LY], [6 + look, -62 + LY], [0.8 + look, -57.5 + LY], [-0.8 + look, -57.5 + LY]], 2, 1);
    const lo = smoothPts([[-4.2 + look, -56 + wd + LY], [4.2 + look, -56 + wd + LY], [0.6 + look, -52 + wd * 1.4 + LY], [-0.6 + look, -52 + wd * 1.4 + LY]], 2, 1);
    FH(blob(look, -56.8 + wd * 0.5 + LY, 3.6 + wd * 0.4, 2.2 + wd * 0.7, {}), [214, 104, 112]); // 입 안
    part(FH, polygon(up), C.beak, up, { r: 1, rough: 0.2, seed: 9, boil, gaps: [[0.999, 0.001]] });
    part(FH, polygon(lo), C.beak, lo, { r: 1, rough: 0.2, seed: 10, boil, gaps: [[0.999, 0.001]] });
  } else {
    const beak = smoothPts([[-6 + look, -61 + LY], [6 + look, -61 + LY], [1 + look, -53.8 + LY], [-1 + look, -53.8 + LY]], 2, 1);
    part(FH, polygon(beak), C.beak, beak, { r: 1.05, rough: 0.2, seed: 9, boil, gaps: [[0.999, 0.001]] });
    FH(stroke([[-3.6 + look, -59 + LY], [3.6 + look, -59 + LY]], 0.55), [214, 156, 40]); // 부리 가운데 선
  }
  }
  // 물고기: 구멍에서 튀어 오르거나 부리에 물려 있음. 그림 아래쪽(구멍 높이)에서 잘려 물속에서 나오는 것처럼 보임
  if (extra) extra({ F, FH, part, B, ph, boil, stroke, sketchLine, INK });
  if (fish) fishShape(F, { x: fish.x, y: fish.y, len: fish.len || 26, ang: fish.ang || 0, skin: [126, 170, 214], belly: [214, 232, 246], seed: 200 + boil, boil });
  if (splash) for (const [x, y, r] of splash) { const d = B(x, y, r, r * 1.15, { phase: ph }); part(F, d.shape, [196, 228, 250], d.pts, { r: 0.8, rough: 0.1, seed: 210, boil, gaps: [[0.999, 0.001]] }); }
}


// ---------- 펭귄 얼음 구멍 (밥그릇 대신) ----------
// 밥그릇과 같은 112x72. level 2: 물속에 물고기 그림자 / 1: 막 잡아서 물결 / 0: 잔잔한 물결 (더블클릭하면 다시 물고기)
function drawIceHole(px, level, boil = 0, wave = 0) { // wave: 물고기 그림자 일렁임 프레임 (0~5)
  const F = (shape, color, alpha) => fill(px, SCREEN, shape, color, alpha);
  const ph = boil * 2.1;
  const floePts = blobPts(56, 46, 53, 19, { n: 2.4, wob: 0.03, phase: ph });
  const floe = polygon(floePts);
  F(floe, [226, 240, 251]);
  F(both(floe, blob(52, 39, 44, 11, {})), [244, 250, 255]); // 위쪽 밝은 면
  for (const [x0, y0, x1, y1] of [[14, 50, 22, 47], [92, 40, 100, 44], [84, 58, 92, 55]]) F(stroke([[x0, y0], [x1, y1]], 0.6), [176, 206, 232]); // 얼음 금
  F(sketchLine(floePts, { r: 1.6, seed: 220, boil, gaps: [[0.3, 0.03], [0.75, 0.025]] }), INK);
  // 구멍: 진한 물 + 앞쪽 얼음 두께
  const holePts = blobPts(56, 46, 29, 9, { wob: 0.05, phase: ph + 1 });
  const hole = polygon(holePts);
  F({ bbox: [24, 36, 88, 60], inside: (x, y) => blob(56, 47.5, 30, 10, {}).inside(x, y) && !hole.inside(x, y) && y > 46 }, [176, 214, 240]);
  F(hole, [70, 116, 166]);
  F(both(hole, blob(56, 50, 26, 5, {})), [54, 96, 146]); // 물 아래쪽 그늘
  if (level === 2) { // 물고기 그림자: 물결 때문에 일렁이며 천천히 좌우로 헤엄침 (frame: 0~5 한 바퀴)
    const t = (wave / 6) * Math.PI * 2;
    const dx = 3 * Math.sin(t), tilt = 0.06 * Math.sin(t + 1);
    const base = smoothPts([[44, 46], [52, 43.5], [62, 44.5], [66, 46], [71, 43.5], [70.5, 46], [71, 48.5], [66, 46.5], [62, 48], [52, 48.5]], 2, 1)
      .map(([x, y]) => [56 + (x - 57) * 1.3, 45.5 + (y - 46) * 1.3]); // 그림자를 조금 크게 (색은 그대로 연하게)
    const fishPts = rotPts(base.map(([x, y]) => [x + dx + 0.5 * Math.sin(y * 0.9 + t * 2), y + 0.9 * Math.sin(x * 0.45 - t * 2)]), [56 + dx, 46], tilt); // 물결에 비친 듯 윤곽이 출렁임
    F(both(polygon(fishPts), hole), [44, 80, 122], 0.7 + 0.12 * Math.sin(t * 2));
    // 그림자 위로 지나가는 밝은 물결 한 줄
    const wy = 44 + 2.5 * Math.sin(t);
    F(both(hole, stroke([[40, wy + 1], [50, wy - 0.5], [60, wy + 0.8], [72, wy - 0.4]], 0.5)), [150, 196, 232], 0.6);
  } else {
    for (const [cx, rx] of [[56, 9], [56, 16]]) F(both(hole, minus(blob(cx, 46, rx, rx * 0.3, {}), blob(cx, 46, rx - 1.2, (rx - 1.2) * 0.3, {}))), [146, 192, 230], level === 1 ? 0.9 : 0.5);
  }
  F(sketchLine(holePts, { r: 1.25, rough: 0.3, seed: 224, boil, gaps: [[0.55, 0.04]] }), INK);
}

// ---------- 푸들 (몸 있는 버전) ----------
// 펭귄처럼 머리와 몸통 두 덩어리를 합친 윤곽 하나 (경계선 없음). 곱슬 윤곽, 머리 위 곱슬 방울, 늘어진 곱슬 귀,
// 앞다리 둘, 몸 옆에 살짝 보이는 뒷다리, 방울 꼬리
// eyes: open / big(동그란 눈+반사광) / sparkle(초롱초롱) / closed(︶) / squint(> <)
// mouth: w / tongue(혀 내밂) / open / munch(오물오물)
// legs: [왼, 오른] 앞다리 높이(음수가 위, 양수면 아래로 늘어짐), headTilt: 몸은 두고 머리만 갸웃, perk: 귀가 바깥으로 들썩
// belly: 발라당 누웠을 때 넓은 밝은 배
const DOG2 = { fur: [242, 222, 192], ear: [229, 202, 166], light: [251, 241, 224], tongue: [244, 128, 148] };
function drawDog2(px, { boil = 0, pose = {}, look = 0, legs = [0, 0], tail = 0, eyes = 'open', mouth = 'w', headTilt = 0, perk = 0, blushK = 1, belly = false, hind = [0, 0], legX = 9, pawsUp = false, lie = false, opt = {} } = {}) {
  const C = DOG2, o = { headR: [33, 27], headY: -70, bodyR: [24, 23], bodyY: -27, curl: 2.4, topknot: true, headX: 0, bodyX: 0, ...(lie ? { headY: -36, headX: 11, bodyR: [36, 21], bodyY: -24, bodyX: -14 } : {}), ...opt };
  look += o.headX;
  // lie: 편하게 엎드림 (정면). 머리를 앞발 위에 얹고, 몸은 머리 뒤로 낮고 넓게 깔림
  if (mouth === 'tongue') { mouth = 'w'; o.tongue = true; }
  const view = makeView(pose);
  const F = (shape, color, alpha) => fill(px, view, shape, color, alpha);
  const NECK = [0, -46];
  const rotAt = (x, y, a) => { const c = Math.cos(a), sn = Math.sin(a), u = x - NECK[0], v = y - NECK[1]; return [NECK[0] + c * u - sn * v, NECK[1] + sn * u + c * v]; };
  const neckW = (y) => Math.max(0, Math.min(1, (-42 - y) / 16));
  const hview = { toLocal: (wx, wy) => rotAt(...view.toLocal(wx, wy), -headTilt), toWorld: (lx, ly) => view.toWorld(...rotAt(lx, ly, headTilt)) };
  const FH = headTilt ? (shape, color, alpha) => fill(px, hview, shape, color, alpha) : F;
  const ph = boil * 2.1, wob = 0.02;
  const back = (pts) => pts.map(([x, y]) => [-x, y]);
  const B2 = (cx, cy, rx, ry, phase) => ({ shape: blob(cx, cy, rx, ry, { wob, phase }), pts: blobPts(cx, cy, rx, ry, { wob, phase }) });
  // 꼬리 (몸 뒤, 진행 방향 반대쪽 = 왼쪽): 짧은 꼬리 + 방울. 귀 끝보다 아래로 빼서 늘 보이게
  {
    const center = lie ? back(rotPts([[40, -14], [50, -12], [57, -15]], [40, -14], tail)) : back(rotPts([[20, -16], [32, -19], [40, -26]], [20, -16], tail));
    const stick = tubePts(center, 3.4);
    part(F, polygon(stick), C.fur, stick, { r: 1.7, seed: 12, boil, gaps: [[0.95, 0.07]] });
    const [x0, y0] = center[2];
    const pom = curlPts(blobPts(x0, y0 - 2, 7, 7, { phase: ph }), 1.6, 9, boil);
    part(F, polygon(pom), C.fur, pom, { r: 1.8, seed: 14, boil, gaps: [[0.2, 0.1]] });
  }
  // 뒷다리: 몸 양옆 아래에 둥근 허벅지가 살짝 (hind: 위로 들어 올림)
  if (lie) { // 엎드린 뒷다리: 몸 왼쪽 아래로 접힌 허벅지 하나
    const h = curlPts(blobPts(-36, -9, 12, 9, { wob, phase: ph }), 1.4, 7, boil);
    part(F, polygon(h), C.fur, h, { seed: 51, boil, gaps: [[0.7, 0.06]] });
  }
  if (!lie) for (const s of [-1, 1]) {
    const h = curlPts(blobPts(s * (19 + Math.max(0, legX - 9) * 0.6), -9 + hind[s < 0 ? 0 : 1], 11, 10, { wob, phase: ph + s }), 1.4, 7, boil);
    part(F, polygon(h), C.fur, h, { seed: 50 + s, boil, gaps: [[s > 0 ? 0.3 : 0.7, 0.06]] });
  }
  // 머리 + 몸통 (+ 머리 위 곱슬 방울) 합친 윤곽 (곱슬). 갸웃하면 머리 쪽만 휨
  const parts = [[o.headX, o.headY, o.headR[0], o.headR[1], 2.1], [o.bodyX, o.bodyY, o.bodyR[0], o.bodyR[1], 2.2]];
  if (o.topknot) parts.push([o.headX, o.headY - 24, 15, 10, 2]);
  const insideAt = (x, y) => parts.some(([cx, cy, rx, ry, n]) => Math.abs((x - cx) / rx) ** n + Math.abs((y - cy) / ry) ** n <= 1);
  const outline = [];
  for (let k = 0; k < 160; k++) {
    const t = (k / 160) * Math.PI * 2, c = Math.cos(t), sn = Math.sin(t);
    let lo = 0, hi = 90;
    for (let it = 0; it < 24; it++) { const mid = (lo + hi) / 2; if (insideAt(c * mid, (lie ? -26 : -48) + sn * mid)) lo = mid; else hi = mid; }
    const r = lo * (1 + wob * (0.6 * Math.sin(3 * t + ph) + 0.4 * Math.sin(5 * t + ph * 1.7 + 1.3)));
    outline.push([c * r, Math.min((lie ? -26 : -48) + sn * r, -2)]);
  }
  const smooth = resample(smoothPts(outline, 2, 99), 1.4);
  const silPts = curlPts(smooth, o.curl, 26, boil).map(([x, y]) => (headTilt ? rotAt(x, y, headTilt * neckW(y)) : [x, y]));
  const sil = polygon(silPts);
  part(F, sil, C.fur, silPts, { seed: 1, boil, gaps: [[0.62, 0.035], [0.3, 0.03], [0.9, 0.025]] });
  // 가슴: 밝은 털 (발라당이면 배까지 넓게)
  if (!lie) F(both(belly ? blob(0, -30, 18, 16, { wob, phase: ph }) : blob(0, -33, 15, 13, { wob, phase: ph }), sil), C.light, 0.9);
  // 앞다리: 가슴 아래로 짧고 둥근 두 다리, 발끝은 동글
  if (pawsUp) { // 뒷발로 서서 앞발을 가슴 앞으로 들어 올림: 앞발은 짧게 굽혀 동그란 발끝이 턱 아래 (아래쪽 앞다리는 그리지 않음, 몸 옆 뒷다리로 섬)
    for (const s of [-1, 1]) {
      const arm = tubePts([[s * 13, -26], [s * 14, -35], [s * 11, -41]], 5.2);
      F(polygon(arm), C.fur);
      F(minus(sketchLine(arm, { r: 1.7, seed: 66 + s, boil, gaps: [] }), sil), INK);
      const paw = B2(s * 10.5, -42, 5.6, 5, ph + s * 2);
      part(F, paw.shape, C.fur, paw.pts, { r: 1.7, seed: 68 + s, boil, gaps: [[0.999, 0.001]] });
    }
  }
  if (lie) { // 엎드린 앞발: 턱 아래로 앞으로 뻗은 두 발
    for (const s of [-1, 1]) {
      const fx = o.headX + s * 11;
      const fp = B2(fx, -3, 8.5, 5.2, ph + s);
      part(F, fp.shape, C.fur, fp.pts, { r: 1.7, seed: 64 + s, boil, gaps: [[0.999, 0.001]] });
      for (const dx of [-2.2, 2.2]) F(stroke([[fx + dx, -1.5], [fx + dx, 1.4]], 0.7), INK, 0.7);
    }
  }
  if (!pawsUp && !lie) for (const [s, lift] of [[-1, legs[0]], [1, legs[1]]]) {
    const top = -20, bot = -1 + lift, lx = s * legX, tip = (legX - 9) * 0.5 * s; // legX를 넓히면 발끝이 바깥으로 벌어짐 (발라당)
    const leg = smoothPts([[lx - 6, top], [lx + 6, top], [lx + tip + 6.5, bot - 3], [lx + tip + 4, bot + 0.5], [lx + tip - 4, bot + 0.5], [lx + tip - 6.5, bot - 3]], 2, 1);
    F(polygon(leg), C.fur);
    F(minus(sketchLine(leg, { r: 1.8, seed: 60 + s, boil, gaps: [] }), { bbox: [-40, -40, 40, top + 4], inside: (x, y) => y < top + 4 }), INK); // 몸에 붙은 위쪽은 선 없이
    F(stroke([[lx + tip + (s > 0 ? -2 : 2), bot - 2.5], [lx + tip + (s > 0 ? -2 : 2), bot + 0.2]], 0.7), INK, 0.7); // 발가락 선
  }
  // ----- 얼굴 (갸웃하면 같이 기울어짐) -----
  const ey = o.headY + 2;
  FH(blob(look, ey + 11, 13, 9, { wob, phase: ph + 2 }), C.light); // 주둥이
  for (const s of [-1, 1]) FH(blob(s * 19 + look, ey + 9, 6 * blushK, 4.6 * blushK, { wob, phase: ph + s }), BLUSH, 0.95);
  const ex = (s) => s * 12 + look;
  if (eyes === 'big') {
    for (const s of [-1, 1]) { FH(blob(ex(s), ey - 1, 5, 5, {}), INK); FH(blob(ex(s) - 1.6, ey - 2.7, 1.5, 1.5, {}), [255, 255, 255]); }
  } else if (eyes === 'sparkle') { // ✧ 초롱초롱
    const star = (x, y, r) => FH(polygon([[x, y - r], [x + r * 0.28, y - r * 0.28], [x + r, y], [x + r * 0.28, y + r * 0.28],
      [x, y + r], [x - r * 0.28, y + r * 0.28], [x - r, y], [x - r * 0.28, y - r * 0.28]]), [255, 255, 255]);
    for (const s of [-1, 1]) {
      const x = ex(s), y = ey - 1, R = 5.6;
      FH(blob(x, y, R, R, {}), INK); star(x - R * 0.3, y - R * 0.3, R * 0.62); FH(blob(x + R * 0.38, y + R * 0.4, R * 0.15, R * 0.15, {}), [255, 255, 255]);
    }
  } else if (eyes === 'closed') {
    for (const s of [-1, 1]) FH(stroke([[ex(s) - 5, ey - 1], [ex(s) - 2, ey + 1.5], [ex(s) + 2, ey + 1.5], [ex(s) + 5, ey - 1]], 1.5), INK);
  } else if (eyes === 'squint') {
    for (const s of [-1, 1]) { const x = ex(s), d = -s; FH(stroke([[x - 4 * d, ey - 4], [x + 4 * d, ey], [x - 4 * d, ey + 4]], 1.6), INK); }
  } else {
    for (const s of [-1, 1]) FH(blob(ex(s), ey, 3.8, 4, {}), INK);
  }
  FH(blob(look, ey + 6.5, 4.6, 3.3, { n: 2.3 }), INK); // 코
  FH(blob(look - 1.5, ey + 5.5, 1.4, 0.8, {}), [255, 255, 255], 0.85);
  const my = ey + 11;
  if (mouth === 'open') { FH(blob(look, my + 1.5, 3.6, 4, {}), INK); FH(blob(look, my + 2.8, 2.2, 1.8, {}), [235, 110, 120]); }
  else if (mouth === 'munch') { FH(blob(look, my + 0.8, 2.6, 2.3, {}), INK); FH(blob(look, my + 1.5, 1.5, 1.1, {}), [235, 110, 120]); }
  else {
    FH(stroke([[look, my - 1.6], [look, my]], 0.8), INK);
    if (o.tongue) FH(blob(look, my + 3.2, 3, 3.4, {}), C.tongue); // 혀 (걷기·신날 때)
    FH(stroke([[look - 5, my - 0.5], [look - 2.5, my + 1.4], [look, my], [look + 2.5, my + 1.4], [look + 5, my - 0.5]], 0.85), INK); // ω
  }
  // 늘어진 곱슬 귀. perk: 신날 때 귀가 붙은 곳을 축으로 바깥으로 살짝 펄럭 (좌우가 엇갈리게)
  for (const s of [-1, 1]) {
    const pivot = [o.headX + s * (o.headR[0] - 6), o.headY - 12];
    const lift = perk > 0 ? 0.45 * (perk + s * 0.15 * Math.sin(boil * 1.7)) : 0;
    const ear = rotPts(curlPts(lie ? blobPts(o.headX + s * (o.headR[0] + 3), o.headY + 16, 12, 18, {}) : blobPts(s * (o.headR[0] + 3), o.headY + 12, 11, 22, {}), 2.6, 7), pivot, -s * lift + (lie ? -s * 0.25 : 0)); // 엎드리면 귀가 바닥 쪽으로 퍼짐
    part(FH, polygon(ear), C.ear, ear, { seed: 30 + s, boil, gaps: [[s > 0 ? 0.08 : 0.55, 0.08]] });
  }
}

// ---------- 검은 고양이 (몸 있는 버전) ----------
// 머리와 몸통을 합친 매끈한 윤곽 하나. 몸통은 앉은 뒷다리 때문에 아래로 갈수록 직선으로 넓어짐(flare).
// 앞다리 끝은 하얀 양말. 꼬리: wrap(발 둘레로 감음, 앉아 있을 때) / up(몸 뒤로 세운 S자, 걷기·하악질 등)
// eyes: open / big / hunt(조금 커짐) / closed(︶) / crescent(반달 눈웃음) / squint
// mouth: w / hiss / lick / small / munch / open
// headTilt: 머리만 기울임, earsBack: 귀를 옆으로 눕힘(하악질), puff: 꼬리털 부풀림, brows: 'angry'
// pawUp: 오른쪽 앞발을 입가로 들어 올림(그루밍), rump: 사냥 준비 자세에서 머리 뒤로 보이는 엉덩이의 좌우 위치(null이면 없음)
// lie: 엎드림 (머리를 앞발 위에, 몸은 왼쪽 뒤로)
const CAT2 = { fur: [70, 64, 78], light: [98, 90, 106], earIn: [240, 160, 180], paw: [250, 244, 236], eye: [238, 226, 160], whisker: [190, 182, 196] };
function drawCat2(px, { boil = 0, pose = {}, look = 0, legs = [0, 0], tail = 0, eyes = 'open', mouth = 'w', tailStyle = 'wrap', headTilt = 0, earsBack = 0, puff = 0,
  brows = null, pawUp = 0, rump = null, lie = false, blushK = 1, headLift = 0, gaze = null, opt = {} } = {}) {
  const crouch = rump !== null; // 사냥 준비: 머리를 앞발 높이까지 완전히 내리고 엉덩이를 머리 위로
  const C = CAT2, o = { headR: [35, 27], headY: -70, headX: 0, bodyR: [22, 24], bodyY: -26, flare: 0.47, ...(lie ? { headY: -36, headX: 11 } : {}), ...(crouch ? { headY: -29 } : {}), ...opt };
  look += o.headX;
  const view = makeView(pose);
  const F = (shape, color, alpha) => fill(px, view, shape, color, alpha);
  const NECK = [o.headX, o.headY + 24];
  // headLift: 머리를 위로 옮김 (부비부비). 갸웃과 함께 목 위쪽만
  const rotAt = (x, y, a, w = 1) => { const c = Math.cos(a), sn = Math.sin(a), u = x - NECK[0], v = y - NECK[1]; return [NECK[0] + c * u - sn * v, NECK[1] + sn * u + c * v - headLift * w]; };
  const unrot = (x, y, a) => { const c = Math.cos(-a), sn = Math.sin(-a), u = x - NECK[0], v = y + headLift - NECK[1]; return [NECK[0] + c * u - sn * v, NECK[1] + sn * u + c * v]; };
  const neckW = (y) => Math.max(0, Math.min(1, (NECK[1] + 4 - y) / 16));
  const hview = { toLocal: (wx, wy) => unrot(...view.toLocal(wx, wy), headTilt), toWorld: (lx, ly) => view.toWorld(...rotAt(lx, ly, headTilt)) };
  const FH = headTilt || headLift ? (shape, color, alpha) => fill(px, hview, shape, color, alpha) : F;
  const ph = boil * 2.1, wob = 0.02;
  const back = (pts) => pts.map(([x, y]) => [-x, y]);
  const B2 = (cx, cy, rx, ry, phase) => ({ shape: blob(cx, cy, rx, ry, { wob, phase }), pts: blobPts(cx, cy, rx, ry, { wob, phase }) });
  const tailTube = (center, r) => (puff ? curlPts(tubePts(center, r + puff), puff * 0.7, 26, boil) : tubePts(center, r));
  // 사냥 준비: 머리 뒤로 치켜든 엉덩이와 곧게 선 꼬리 (rump만큼 좌우로 씰룩)
  if (crouch) {
    const tc = rotPts([[rump - 4, -70], [rump - 8, -86], [rump - 5, -98], [rump + 3, -103]], [rump - 4, -70], rump * 0.035);
    const tl = tubePts(tc, 5.6);
    part(F, polygon(tl), C.fur, tl, { seed: 11, boil, gaps: [[0.47, 0.05], [0.97, 0.06]] });
    const rp = rotPts(blobPts(rump, -60, 27, 16, { wob, phase: ph + 3 }), [0, -45], rump * 0.012);
    part(F, polygon(rp), C.fur, rp, { seed: 19, boil, gaps: [[0.62, 0.06]] });
  }
  // 몸 뒤로 세운 꼬리
  if (tailStyle === 'up' && rump === null) {
    const center = back(rotPts([[18, -12], [34, -14], [44, -24], [46, -40], [41, -52]], [18, -12], tail));
    const tl = tailTube(center, 5.6);
    part(F, polygon(tl), C.fur, tl, { seed: 11, boil, gaps: [[0.47, 0.05], [0.97, 0.06]] });
  }
  // 귀 (머리 뒤): 뾰족한 세모, 안쪽 분홍. earsBack이면 옆으로 납작하게 눕힘
  for (const s of [-1, 1]) {
    const hx = o.headX, hy = o.headY - (-70);
    const bx = s * 16 * earsBack, by = 24 * earsBack;
    const ear = smoothPts([[hx + s * 37, -68 + hy], [hx + s * 33 + bx, -108 + hy + by], [hx + s * 9, -88 + hy]]);
    part(FH, polygon(ear), C.fur, ear, { seed: 5 + s, boil, gaps: [[0.3, 0.07]] });
    // 귀 안쪽 분홍: 평소엔 앞을 향하고, 귀를 눕히면(earsBack) 바닥을 향하도록 귀 아래쪽 가장자리로 옮김
    const L = (a, b) => a + (b - a) * earsBack;
    FH(both(polygon(ear), polygon(smoothPts([[hx + s * L(31, 36), L(-80, -70) + hy], [hx + s * L(31, 47), L(-101, -84) + hy], [hx + s * L(17, 27), L(-90, -76) + hy]], 2))), C.earIn);
  }
  // 머리 + 몸통 합친 매끈한 윤곽. 몸통은 가슴에서 바닥으로 갈수록 폭이 직선으로 넓어지는 사다리꼴 (바닥 모서리만 둥글게)
  const yTop = -48, yBot = -2, wt = o.bodyR[0], wb = o.bodyR[0] * (1 + o.flare), rc = 7;
  const bodyHalf = (y) => {
    if (y < yTop || y > yBot) return -1;
    let hw = wt + (wb - wt) * (y - yTop) / (yBot - yTop);
    if (y > yBot - rc) hw -= rc - Math.sqrt(Math.max(0, rc * rc - (y - (yBot - rc)) ** 2));
    return hw;
  };
  const lieBody = (x, y) => Math.abs((x + 14) / 36) ** 2.2 + Math.abs((y + 22) / 21) ** 2.2 <= 1; // 엎드린 몸: 머리 왼쪽 뒤로 낮고 넓게
  const insideAt = (x, y) => Math.abs((x - o.headX) / o.headR[0]) ** 2.15 + Math.abs((y - o.headY) / o.headR[1]) ** 2.15 <= 1
    || (lie ? lieBody(x, y) : crouch ? Math.abs(x / 32) ** 2.2 + Math.abs((y + 22) / 17) ** 2.2 <= 1 : Math.abs(x) <= bodyHalf(y));
  const CY = lie ? -28 : crouch ? -26 : -48, outline = [];
  for (let k = 0; k < 160; k++) {
    const t = (k / 160) * Math.PI * 2, c = Math.cos(t), sn = Math.sin(t);
    let lo = 0, hi = 90;
    for (let it = 0; it < 24; it++) { const mid = (lo + hi) / 2; if (insideAt(c * mid, CY + sn * mid)) lo = mid; else hi = mid; }
    const r = lo * (1 + wob * (0.6 * Math.sin(3 * t + ph) + 0.4 * Math.sin(5 * t + ph * 1.7 + 1.3)));
    outline.push([c * r, Math.min(CY + sn * r, -2)]);
  }
  const silPts = resample(smoothPts(outline, 2, 99), 1.4).map(([x, y]) => (headTilt || headLift ? rotAt(x, y, headTilt * neckW(y), neckW(y)) : [x, y]));
  const sil = polygon(silPts);
  part(F, sil, C.fur, silPts, { seed: 1, boil, gaps: [[0.85, 0.042], [0.4, 0.03]] });
  // 꼬리를 발 둘레로 감음. 앞발 뒤로 지나가서 하얀 발끝은 보임 (엎드리면 몸 앞쪽 바닥으로)
  if (tailStyle === 'wrap' && rump === null) {
    const center = lie ? [[-44, -8], [-30, -2], [-10, -1.5], [0, -4]] : rotPts([[-24, -8], [-12, -3], [6, -2.5], [20, -5], [28, -11]], [-24, -8], tail);
    const tl = tailTube(center, 4.8);
    part(F, polygon(tl), C.fur, tl, { seed: 11, boil, gaps: [[0.97, 0.06]] });
  }
  // 앞다리
  const legPts = (lx, top, bot) => smoothPts([[lx - 6, top], [lx + 6, top], [lx + 6.5, bot - 3], [lx + 4, bot + 0.5], [lx - 4, bot + 0.5], [lx - 6.5, bot - 3]], 2, 1);
  const drawLeg = (s, leg, tipX, tipY, top) => {
    F(polygon(leg), C.fur);
    F(both(polygon(leg), blob(tipX, tipY, 9, 8, {})), C.paw); // 하얀 발끝
    F(minus(sketchLine(leg, { r: 1.8, seed: 60 + s, boil, gaps: [] }), { bbox: [-60, -80, 60, top + 4], inside: (x, y) => y < top + 4 && Math.abs(x) < 30 }), INK);
  };
  if (lie || crouch) { // 엎드린 앞발: 턱 아래로 앞으로 뻗은 하얀 두 발 (사냥 준비 때도)
    for (const s of [-1, 1]) {
      const fx = o.headX + s * 11, fp = B2(fx, -3, 8.5, 5.2, ph + s);
      part(F, fp.shape, C.paw, fp.pts, { r: 1.7, seed: 64 + s, boil, gaps: [[0.999, 0.001]] });
    }
  } else for (const [s, lift] of [[-1, legs[0]], [1, legs[1]]]) {
    if ((s > 0 && pawUp) || o.noLegs) continue; // noLegs: 앞발을 따로 그릴 때 (상자에 걸친 발)
    const lx = s * 9, top = -20, bot = -1 + lift;
    drawLeg(s, legPts(lx, top, bot), lx, bot - 1, top);
    F(stroke([[lx + (s > 0 ? -2 : 2), bot - 2.5], [lx + (s > 0 ? -2 : 2), bot + 0.2]], 0.7), INK, 0.7);
  }
  // ----- 얼굴 (갸웃하면 같이 기울어짐) -----
  const ey = o.headY + 2;
  FH(blob(look, ey + 8, 14, 8, { wob, phase: ph + 2 }), C.light, 0.9); // 밝은 주둥이
  for (const s of [-1, 1]) FH(blob(s * 22 + look, ey + 8, 6.5 * blushK, 4.8 * blushK, { wob, phase: ph + s }), BLUSH, 0.95);
  const catEye = (x, y, k) => {
    FH(blob(x, y, 5.9 * k, 5.6 * k, {}), C.eye);
    FH(blob(x + (gaze ?? look * 0.15), y + 0.15, 4.9 * k, 4.7 * k, {}), [16, 14, 20]); // gaze: 눈동자 위치 (0이면 정면 응시)
    FH(blob(x - 1.8 * k, y - 1.8 * k, 1.75 * k, 1.6 * k, {}), [255, 255, 255]);
    FH(blob(x + 1.9 * k, y + 1.7 * k, 0.75 * k, 0.75 * k, {}), [255, 255, 255], 0.9);
  };
  const ex = (s) => s * 13.5 + look;
  if (eyes === 'big') for (const s of [-1, 1]) catEye(ex(s), ey - 2, 1.3);
  else if (eyes === 'hunt') for (const s of [-1, 1]) catEye(ex(s), ey - 1.5, 1.24);
  else if (eyes === 'closed') for (const s of [-1, 1]) FH(stroke([[ex(s) - 5, ey - 2], [ex(s) - 2, ey + 0.5], [ex(s) + 2, ey + 0.5], [ex(s) + 5, ey - 2]], 1.5), C.eye);
  else if (eyes === 'crescent') for (const s of [-1, 1]) {
    const x = ex(s), y = ey;
    const upper = blob(x, y, 5.6, 4.6, {}), lower = blob(x, y + 2.6, 5.9, 4.4, {});
    FH({ bbox: upper.bbox, inside: (px2, py) => upper.inside(px2, py) && !lower.inside(px2, py) && py < y + 1.5 }, C.eye);
    FH(stroke([[x + s * 4.6, y - 1.2], [x + s * 7, y - 3]], 0.8), C.eye);
  } else if (eyes === 'squint') for (const s of [-1, 1]) { const x = ex(s), d = -s; FH(stroke([[x - 4 * d, ey - 5], [x + 4 * d, ey - 1], [x - 4 * d, ey + 3]], 1.6), C.eye); }
  else for (const s of [-1, 1]) catEye(ex(s), ey - 1, 1.12);
  if (brows === 'angry') for (const s of [-1, 1]) FH(stroke([[ex(s) - s * 4.5, ey - 9.5], [ex(s) + s * 5, ey - 13.5]], 1.25), C.eye);
  FH(polygon(smoothPts([[look - 3.8, ey + 4.6], [look + 3.8, ey + 4.6], [look, ey + 8]], 2, 1)), C.earIn); // 코
  const my = ey + 10;
  const w = () => FH(stroke([[look - 5, my - 1.5], [look - 2.5, my + 1], [look, my - 1.5], [look + 2.5, my + 1], [look + 5, my - 1.5]], 1.1), C.eye);
  if (mouth === 'hiss') {
    const om = B2(look, my + 4, 8, 6.5, ph);
    FH(om.shape, [44, 30, 38]);
    FH(both(om.shape, blob(look, my + 8.5, 6, 3.6, {})), [235, 110, 130]);
    for (const s of [-1, 1]) FH(polygon([[look + s * 2.4, my - 2], [look + s * 5.8, my - 1.4], [look + s * 4.3, my + 3.6]]), [255, 255, 255]);
    FH(sketchLine(om.pts, { r: 0.8, rough: 0.2, seed: 18, boil, gaps: [[0.999, 0.001]] }), C.eye);
  } else if (mouth === 'lick') {
    w();
    const t = B2(look + 4.5, my + 3, 3, 4, ph);
    part(FH, t.shape, [240, 140, 160], t.pts, { r: 0.9, rough: 0.2, seed: 16, boil, gaps: [[0.999, 0.001]] });
  } else if (mouth === 'small') FH(stroke([[look - 2, my], [look + 2, my]], 1.1), C.eye);
  else if (mouth === 'tongue') { // 혀를 쏙 내밀어 핥아 먹기 (예전 오물오물 입 크기의 2배)
    const t = B2(look, my + 3.4, 5.2, 4.5, ph);
    part(FH, both(t.shape, { bbox: t.shape.bbox, inside: (x, y) => y > my - 0.5 }), [240, 130, 150], t.pts.filter(([, y]) => y > my), { r: 1, rough: 0.2, seed: 15, boil, gaps: [[0.999, 0.001]] });
    FH(stroke([[look, my + 0.5], [look, my + 4.8]], 0.7), [205, 85, 110]);
    w();
  }
  else if (mouth === 'munch') { FH(blob(look, my + 0.6, 2.6, 2.3, {}), [44, 30, 38]); FH(blob(look, my + 1.3, 1.5, 1.1, {}), [235, 110, 120]); }
  else if (mouth === 'open') { FH(blob(look, my + 1.5, 3.8, 4.2, {}), [44, 30, 38]); FH(blob(look, my + 3, 2.3, 1.8, {}), [235, 110, 130]); }
  else w();
  for (const s of [-1, 1]) { // 수염
    FH(stroke([[s * 26 + look, ey + 4], [s * 38 + look, ey + 2]], 0.8), C.whisker);
    FH(stroke([[s * 26 + look, ey + 7.5], [s * 38 + look, ey + 8.5]], 0.8), C.whisker);
  }
  // 그루밍: 오른쪽 앞발을 입가로 들어 올림 (가슴에서 굽혀 올라온 짧은 팔 + 하얀 발)
  if (pawUp) {
    const tip = [13, my + 6 - 3 * pawUp];
    const arm = tubePts([[11, -24], [15, -34], tip], 5.4);
    F(polygon(arm), C.fur);
    F(minus(sketchLine(arm, { r: 1.7, seed: 66, boil, gaps: [] }), sil), INK);
    const paw = B2(tip[0], tip[1], 6.6, 5.8, ph + 2);
    part(FH, paw.shape, C.paw, paw.pts, { r: 1.7, seed: 68, boil, gaps: [[0.999, 0.001]] });
  }
}

// ---------- 토끼 (몸 있는 버전) ----------
// 지금 토끼 얼굴(이마 + 빵빵한 양 볼)에 아래로 넓어지는 몸통. 뒷발은 그리지 않음. 솜뭉치 꼬리, 긴 귀
// sniff: 분홍 코를 위아래로 움직여 킁킁 (모든 상태에서 프레임마다 번갈아)
// eyes: open / big / closed / crescent / squint, mouth: w / open / munch / small / puff()-( 볼 빵빵), mouthK: 입 폭
// paws: 앞발을 들어 올린 위치 [[x, y], [x, y]] (null이면 서 있는 앞다리), props: 앞발보다 뒤·몸보다 앞에 그리는 물건
// lie: 엎드림 (머리를 앞발 위에, 몸은 왼쪽 뒤로, 귀는 등 쪽으로 눕힘)
const RAB2 = { fur: [255, 253, 252], earIn: [248, 182, 196], nose: [246, 150, 170], sole: [250, 222, 230] };
function drawRabbit2(px, { boil = 0, pose = {}, look = 0, legs = [0, 0], tail = 0, eyes = 'open', mouth = 'w', perk = 0, sniff = 0, blushK = 1,
  paws = null, props = null, lie = false, mouthK = 1, thump = null, brows = null, opt = {} } = {}) {
  // thump: 꼬리 반대편(오른쪽) 뒷발로 바닥을 팡팡 (0 = 바닥에 붙임, 1 = 발끝을 가장 높이 듦), brows: 'angry'
  const C = RAB2, o = { headY: -66, headX: 0, bodyR: [23, 24], flare: 0.35, ...(lie ? { headY: -32, headX: 12 } : {}), ...opt };
  look += o.headX;
  const view = makeView(pose);
  const F = (shape, color, alpha) => fill(px, view, shape, color, alpha);
  const ph = boil * 2.1, wob = 0.02;
  const B2 = (cx, cy, rx, ry, phase) => ({ shape: blob(cx, cy, rx, ry, { wob, phase }), pts: blobPts(cx, cy, rx, ry, { wob, phase }) });
  const H = o.headY, HX = o.headX;
  // 솜뭉치 꼬리 (몸 뒤 왼쪽 아래)
  if (!lie) { const t = B2(-31 + tail * 4, -13, 8.5, 8, ph + 4); part(F, t.shape, C.fur, t.pts, { r: 1.7, seed: 17, boil, gaps: [[0.1, 0.12]] }); } // 엎드리면 뒷발 사이에 그림
  // 엎드려 잘 때 뒷발을 뒤로 쭉 뻗음 (발바닥이 위를 향함)
  // 꼬리는 두 뒷발 사이: 먼(위) 발 → 꼬리 → 가까운(아래) 발 순서로 그림
  if (lie) for (const [y, x1, sd] of [[-13, -78, 0], [-5, -82, 1]]) {
    const ft = smoothPts([[-36, y - 4], [x1 + 4, y - 4.2], [x1, y - 2], [x1, y + 2], [x1 + 4, y + 4], [-36, y + 4]], 2, 1);
    part(F, polygon(ft), C.fur, ft, { r: 1.7, seed: 74 + sd, boil, gaps: [[0.999, 0.001]] });
    F(both(polygon(ft), blob(x1 + 11, y - 0.6, 6.5, 2, {})), C.sole); // 위를 향한 발바닥: 발끝 쪽 작은 분홍 패드만
    if (sd === 0) { const t = B2(-55, -11, 7.5, 7, ph + 4); part(F, t.shape, C.fur, t.pts, { r: 1.7, seed: 17, boil, gaps: [[0.1, 0.12]] }); }
  }
  // 긴 귀 (머리 뒤). perk: 쫑긋하며 살짝 벌어짐. 엎드리면 등 쪽(왼쪽)으로 눕힘
  for (const s of [-1, 1]) {
    const ang = lie ? -1.25 + s * 0.12 : s * (0.1 + 0.22 * Math.min(perk, 1.2)), pivot = [HX + s * 13, H - 22];
    const outer = rotPts(blobPts(HX + s * 14, H - 38, 8.5, 18.5, { wob, phase: ph + s }), pivot, ang);
    part(F, polygon(outer), C.fur, outer, { seed: 60 + s, boil, gaps: [[s > 0 ? 0.92 : 0.58, 0.07]] });
    F(polygon(rotPts(blobPts(HX + s * 14, H - 38, 4.2, 13, {}), pivot, ang)), C.earIn);
  }
  // 머리: 이마 + 빵빵한 양 볼 + 턱, 몸통: 아래로 넓어지는 사다리꼴 (엎드리면 머리 왼쪽 뒤로 낮고 넓게)
  const head = [[HX, H - 6, 32, 26], [HX - 25, H + 11, 20, 18], [HX + 25, H + 11, 20, 18], [HX, H + 16, 28, 14]];
  const yTop = -46, yBot = -2, wt = o.bodyR[0], wb = o.bodyR[0] * (1 + o.flare), rc = 8;
  const bodyHalf = (y) => {
    if (y < yTop || y > yBot) return -1;
    let hw = wt + (wb - wt) * (y - yTop) / (yBot - yTop);
    if (y > yBot - rc) hw -= rc - Math.sqrt(Math.max(0, rc * rc - (y - (yBot - rc)) ** 2));
    return hw;
  };
  const insideAt = (x, y) => head.some(([cx, cy, rx, ry]) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1)
    || (lie ? Math.abs((x + 16) / 36) ** 2.2 + Math.abs((y + 20) / 19) ** 2.2 <= 1 : Math.abs(x) <= bodyHalf(y));
  const CY = lie ? -26 : -50, outline = [];
  for (let k = 0; k < 170; k++) {
    const t = (k / 170) * Math.PI * 2, c = Math.cos(t), sn = Math.sin(t);
    let lo = 0, hi = 90;
    for (let it = 0; it < 24; it++) { const mid = (lo + hi) / 2; if (insideAt(c * mid, CY + sn * mid)) lo = mid; else hi = mid; }
    const r = lo * (1 + wob * (0.6 * Math.sin(3 * t + ph) + 0.4 * Math.sin(5 * t + ph * 1.7 + 1.3)));
    outline.push([c * r, Math.min(CY + sn * r, -2)]);
  }
  const silPts = resample(smoothPts(outline, 2, 99), 1.4);
  const sil = polygon(silPts);
  part(F, sil, C.fur, silPts, { seed: 1, boil, gaps: [[0.85, 0.042], [0.4, 0.03]] });
  // 팡팡: 오른쪽 뒷발. 레버처럼 돌리지 않고 허벅지째 발을 들어 올렸다가 발바닥을 바닥에 평평하게 쾅 (닿는 순간 발이 살짝 눌려 퍼짐)
  if (thump !== null) {
    const up = 6.5 * thump, hit = thump === 0;
    const thigh = B2(28, -11 - up * 0.6, 10, 9, ph + 5); // 허벅지 (몸 옆 아래로 볼록)
    F(thigh.shape, C.fur); // 허벅지가 몸 윤곽선을 덮고,
    F(minus(sketchLine(thigh.pts, { r: 1.7, seed: 78, boil, gaps: [[0.75, 0.08]] }), sil), INK); // 몸과 겹치는 곳에는 허벅지 윤곽선을 그리지 않음
    const sx = hit ? 1.08 : 1, sy = hit ? 0.82 : 1, cx = 38, ang = -0.12 * thump;
    const ft = rotPts(smoothPts([[cx - 10, -8], [cx + 8, -7.5], [cx + 12, -3.8], [cx + 8, 0.5], [cx - 10, 0.5]], 2, 1)
      .map(([x, y]) => [cx + (x - cx) * sx, -up + y * sy]), [cx - 8, -up], ang);
    F(polygon(ft), C.fur); // 발이 허벅지 선을 덮고,
    F(minus(sketchLine(ft, { r: 1.7, seed: 76, boil, gaps: [[0.999, 0.001]] }), thigh.shape), INK); // 허벅지와 겹치는 곳에는 발 윤곽선을 그리지 않음 (한 덩어리로 이어짐)
    if (hit) for (const [x0, y0, x1, y1] of [[54, -4, 60, -7], [55, 1, 62, 1], [52, -9, 56, -13], [22, -4, 17, -7]]) F(stroke([[x0, y0], [x1, y1]], 0.9), INK, 0.8);
  }
  // 앞발
  if (lie) for (const s of [-1, 1]) {
    const fp = B2(HX + s * 11, -3, 8, 5, ph + s);
    part(F, fp.shape, C.fur, fp.pts, { r: 1.7, seed: 64 + s, boil, gaps: [[0.999, 0.001]] });
  } else if (!paws) for (const [s, lift] of [[-1, legs[0]], [1, legs[1]]]) {
    const lx = s * 8, top = -22, bot = -4 + lift;
    const leg = smoothPts([[lx - 5.5, top], [lx + 5.5, top], [lx + 6, bot - 3], [lx + 3.6, bot + 0.5], [lx - 3.6, bot + 0.5], [lx - 6, bot - 3]], 2, 1);
    F(polygon(leg), C.fur);
    F(minus(sketchLine(leg, { r: 1.7, seed: 62 + s, boil, gaps: [] }), { bbox: [-40, -40, 40, top + 4], inside: (x, y) => y < top + 4 }), INK);
  }
  // 얼굴
  const ey = H + 4;
  for (const s of [-1, 1]) F(blob(s * 27 + look, ey + 10, 9.5 * blushK, 7.6 * blushK, { wob, phase: ph + s }), BLUSH, 0.95);
  const ex = (s) => s * 13 + look;
  if (eyes === 'big') for (const s of [-1, 1]) { F(blob(ex(s), ey - 1, 4.6, 4.8, {}), INK); F(blob(ex(s) - 1.5, ey - 2.6, 1.4, 1.4, {}), [255, 255, 255]); }
  else if (eyes === 'closed') for (const s of [-1, 1]) F(stroke([[ex(s) - 4.5, ey - 1], [ex(s) - 1.8, ey + 1.4], [ex(s) + 1.8, ey + 1.4], [ex(s) + 4.5, ey - 1]], 1.4), INK);
  else if (eyes === 'crescent') for (const s of [-1, 1]) {
    const x = ex(s), y = ey;
    const upper = blob(x, y, 5, 4.2, {}), lower = blob(x, y + 2.4, 5.3, 4, {});
    F({ bbox: upper.bbox, inside: (a, b) => upper.inside(a, b) && !lower.inside(a, b) && b < y + 1.4 }, INK);
  } else if (eyes === 'squint') for (const s of [-1, 1]) { const x = ex(s), d = -s; F(stroke([[x - 3.6 * d, ey - 3.6], [x + 3.6 * d, ey], [x - 3.6 * d, ey + 3.6]], 1.5), INK); }
  else for (const s of [-1, 1]) F(blob(ex(s), ey, 3, 4, {}), INK);
  if (brows === 'angry') for (const s of [-1, 1]) F(stroke([[ex(s) - s * 4, ey - 8], [ex(s) + s * 4.5, ey - 11]], 1.2), INK); // 살짝 화난 눈썹 (안쪽이 내려감)
  // 분홍 코: sniff만큼 위아래로 (킁킁)
  const ny = ey + 6.2 + sniff;
  F(blob(look, ny, 2.8, 2, { n: 2.2 }), C.nose);
  F(blob(look - 0.8, ny - 0.6, 0.8, 0.5, {}), [255, 255, 255], 0.85);
  const my = ey + 9;
  if (mouth === 'open') { F(blob(look, my + 1.6, 3.4, 3.8, {}), [92, 44, 46]); F(blob(look, my + 2.9, 2.1, 1.6, {}), [240, 128, 140]); }
  else if (mouth === 'munch') { F(blob(look, my + 0.8, 2.4, 2.1, {}), [92, 44, 46]); F(blob(look, my + 1.4, 1.4, 1, {}), [240, 128, 140]); }
  else if (mouth === 'small') F(stroke([[look - 2, my + 0.5], [look + 2, my + 0.5]], 1), INK);
  else if (mouth === 'puff') { // )-( 볼이 빵빵하게 오물오물. 높이는 평소 입(코 아래 선 ~ ω 아래) 안쪽으로
    F(stroke([[look - 4.4 * mouthK, my - 1.4], [look - 3 * mouthK, my], [look - 4.4 * mouthK, my + 1.4]], 0.95), INK);
    F(stroke([[look - 3 * mouthK, my], [look + 3 * mouthK, my]], 0.95), INK);
    F(stroke([[look + 4.4 * mouthK, my - 1.4], [look + 3 * mouthK, my], [look + 4.4 * mouthK, my + 1.4]], 0.95), INK);
  }
  else {
    // mouthK: ω 입 크기 (옴뇸뇸할 때 커졌다 작아졌다)
    const W = (dx, dy) => [look + dx * mouthK, my + dy * mouthK];
    F(stroke([[look, ny + 1.6], [look, my]], 0.9), INK);
    F(stroke([W(-4.5, -1), W(-2.2, 1.2), W(0, 0), W(2.2, 1.2), W(4.5, -1)], 1.05), INK);
  }
  // 들고 있는 물건, 들어 올린 앞발 (팔을 길게 그리면 갑자기 길어져 보여서 동그란 발만)
  if (props) props({ F, part, ph, boil, px, pose });
  if (paws) for (const [k, [tx, ty]] of paws.entries()) {
    const s = k === 0 ? -1 : 1;
    const pw = B2(tx, ty, 6, 5.4, ph + s);
    part(F, pw.shape, C.fur, pw.pts, { r: 1.6, seed: 68 + s, boil, gaps: [[0.999, 0.001]] });
  }
}

// ---------- 토끼 캐릭터 세트 (몸 있는 버전) ----------
function makeRabbit2Set(outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  for (const f of fs.readdirSync(outDir)) if (/\.(png|gif|webp|apng)$/i.test(f)) fs.unlinkSync(path.join(outDir, f));
  const write = (name, buf) => { fs.writeFileSync(path.join(outDir, name), buf); console.log(`rabbit/${name}`, buf.length, 'bytes'); };
  const SN = (i) => (i % 2 ? -1.3 : 0); // 킁킁: 프레임마다 코가 위아래로
  const A = (list, ms) => encodeAPNG(list.map((o, i) => frame((px) => drawRabbit2(px, { boil: i % 3, sniff: SN(i), ...o }))), ms);

  // 대기: 코만 킁킁
  write('idle.png', A([0, 1, 2, 3, 4, 5].map(() => ({})), 160));
  // 걷기: 깡총깡총 (몸이 통통 뜨고 앞발을 모음)
  // 걷기: 깡총깡총. 앉아서 잠깐 쉬었다가(2프레임) → 웅크려 박차고 → 높이(9) 떠올랐다 → 착지하며 찌그러짐
  write('walk.png', A([
    { pose: { dy: 0 }, perk: 0.2 },
    { pose: { dy: 0 }, perk: 0.2 },
    { pose: { dy: 2, sx: 1.06, sy: 0.92 }, perk: 0.1 },                      // 웅크림
    { pose: { dy: -5, sx: 0.96, sy: 1.07 }, legs: [-2, -2], perk: 0.6, tail: 0.2 }, // 박참
    { pose: { dy: -9 }, legs: [-3, -3], perk: 0.8, tail: 0.3 },              // 가장 높이
    { pose: { dy: -7 }, legs: [-3, -3], perk: 0.7, tail: 0.25 },
    { pose: { dy: -2, sx: 0.98, sy: 1.04 }, legs: [-1, -1], perk: 0.5, tail: 0.1 },
    { pose: { dy: 2, sx: 1.07, sy: 0.91 }, perk: 0.3 },                      // 착지
  ].map((o) => ({ look: 3, ...o })), 100));

  // 클릭 1: 점프
  write('click_1.png', A([
    { pose: { dy: 3, sx: 1.06, sy: 0.92 }, eyes: 'squint' },
    { pose: { dy: -5, sx: 0.97, sy: 1.05 }, eyes: 'crescent', perk: 0.8, legs: [-2, -2] },
    { pose: { dy: -10 }, eyes: 'crescent', mouth: 'open', perk: 1.0, legs: [-3, -3] },
    { pose: { dy: -12 }, eyes: 'crescent', mouth: 'open', perk: 1.1, legs: [-3, -3] },
    { pose: { dy: -8 }, eyes: 'crescent', perk: 1.0, legs: [-2, -2] },
    { pose: { dy: -3, sx: 0.98, sy: 1.03 }, eyes: 'crescent', perk: 0.8 },
    { pose: { dy: 3, sx: 1.08, sy: 0.9 }, eyes: 'squint' },
    {},
  ], 70));
  // 클릭 2: 하트
  write('click_2.png', encodeAPNG([0, 1, 2, 3, 4, 5, 6, 7].map((i) => frame((px) => {
    drawRabbit2(px, { boil: i, sniff: SN(i), eyes: i === 0 || i === 7 ? 'open' : 'crescent', blushK: i === 0 || i === 7 ? 1 : 1.15, perk: i === 0 || i === 7 ? 0 : 0.5, pose: { dy: i >= 1 && i <= 6 ? -2 : 0 } });
    if (i >= 1 && i <= 6) {
      const t = (i - 1) / 5;
      heart(px, 64, 22 - t * 12, 5 + t * 3, i === 6 ? 0.5 : 1, i);
      if (i >= 3) heart(px, 94, 34 - (t - 0.4) * 12, 3.5 + t * 2, i === 6 ? 0.4 : 0.9, i);
    }
  })), 90));
  // 클릭 3: 당근 뇸뇸 (두 앞발로 당근을 잡고 한 입씩, 당근이 줄어듦). 당근은 입 높이로 옮겨 그림. 씹을 때는 밥 먹기처럼 )-( 볼 빵빵 입
  write('click_3.png', A([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => {
    const bite = [0, 0, 1, 1, 2, 2, 3, 3, 4, 4][i], chew = i % 2 === 1;
    return { eyes: i === 0 ? 'open' : 'crescent', mouth: chew ? 'puff' : 'w', blushK: 1 + 0.12 * Math.min(bite, 2) + (chew ? 0.08 : 0),
      pose: { sx: chew ? 1.03 : 1, sy: chew ? 0.98 : 1 }, paws: [[6, -44], [20, -35]],
      props: ({ px, pose, ph, boil }) => { // 예전 토끼용 당근을 입 높이(20만큼 위)로 옮겨 그림
        const v = makeView({ ...pose, dy: (pose.dy || 0) - 20 * 0.8 });
        carrotProp({ F: (sh, col, a) => fill(px, v, sh, col, a), part, ph, boil }, bite, i);
      } };
  }), 120));
  // 클릭 4: 세수 (귀 뿌리 근처에서 볼까지 두 앞발로 쓸어내리기를 두 번, 눈은 질끈)
  {
    const PATH = [[20, -86], [26, -74], [29, -62], [28, -51]];
    const seq = [null, 0, 1, 2, 3, 0, 1, 2, 3, null];
    write('click_4.png', A(seq.map((k) => {
      if (k === null) return {};
      const [x, y] = PATH[k], [x2, y2] = PATH[Math.max(0, k - 1)]; // 오른발이 조금 늦게 따라 내려옴
      return { eyes: 'squint', mouth: 'small', paws: [[-x, y], [x2, y2]], perk: k === 0 ? 0.6 : 0.2, pose: { sy: k === 0 ? 1.02 : 1, dy: k === 0 ? -1 : 0 } };
    }), 110));
  }

  // 클릭 5: 팡팡 (살짝 화난 얼굴로 꼬리 반대편 뒷발을 들었다 바닥을 세 번 침)
  write('click_5.png', A([0.2, 0.7, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0.2].map((t, i) => ({
    thump: t, brows: 'angry', eyes: 'squint', mouth: 'small', // 눈은 내내 > <
    pose: { dy: t === 0 && i > 2 && i < 11 ? 1.2 : 0, sy: t === 0 && i > 2 && i < 11 ? 0.97 : 1 }, perk: t === 0 ? 0.3 : 0.1,
  })), 90));

  // 잠자기: 엎드려 앞발 위에 턱을 얹고, 귀를 등 쪽으로 눕힌 채 쌕쌕 + Z
  write('sleep.png', encodeAPNG([0, 1, 2, 3].map((i) => frame((px) => {
    drawRabbit2(px, { boil: i, sniff: i % 2 ? -0.6 : 0, lie: true, eyes: 'closed', mouth: 'small', pose: { dx: 6, sy: i % 2 ? 1.03 : 0.98 } }); // 뒷발을 뒤로 뻗어서 오른쪽으로 조금 옮김
    zz(px, 104, 52 - i * 4, 6 + i, 1, i);
    if (i >= 2) zz(px, 114, 39 - (i - 2) * 4, 4 + (i - 2), 0.8, i);
  })), 450));
  // 들려 있을 때: 동그란 눈, 벌린 입, 앞발이 아래로 늘어짐, 귀 쫑긋
  write('drag.png', A([0, 1, 2].map((b) => ({ eyes: 'big', mouth: 'open', legs: [3 + (b % 2), 4 - (b % 2)], perk: 1.0 + 0.1 * (b % 2), pose: { sy: 1.04 } })), 160));
  // 밥 먹기 (반복): 그릇에 고개를 한 번 숙여 물고 → 평소 얼굴로 돌아와 → )-( 볼 빵빵 입과 ω 입을 번갈아 옴뇸뇸 3번
  write('eat.png', A([
    { eyes: 'closed', pose: { dy: 9, sy: 0.94, sx: 1.03 }, perk: 0.1 },   // 고개 숙여 한 입
    { eyes: 'closed', pose: { dy: 9, sy: 0.94, sx: 1.03 }, perk: 0.1 },
    { pose: { dy: 3 }, perk: 0.25 },                                       // 평소 얼굴로
    ...[0, 1, 2].flatMap(() => [
      { mouth: 'puff', blushK: 1.18, pose: { dy: 3, sx: 1.03, sy: 0.98 }, perk: 0.3 }, // )-( 볼 빵빵
      { blushK: 1.08, pose: { dy: 3 }, perk: 0.25 },                                  // ω
    ]),
  ], 140));
  writeBowls(outDir, PET_FOOD.rabbit, 'rabbit');

  fs.writeFileSync(path.join(outDir, 'pet.json'), JSON.stringify({
    name: NAMES.rabbit, size: 128, speed: 80, facing: 'right', sleepAfterSec: 600, phrases: PHRASES.rabbit,
  }, null, 2) + '\n');
}

// ---------- 쿼카 (몸 있는 버전) ----------
// 기본 자세: 뒷발로 서서 앞발을 가슴 앞에 모아 들고 있음. 활짝 웃는 입, 큰 까만 코, 밝은 볼·턱·가슴, 머리 위 나뭇잎, 가는 꼬리
// eyes: open / big / closed / crescent / squint, mouth: smile(기본, 활짝 웃는 입) / munch / sleep(자면서도 미소) / open(크게)
// paws: 앞발 위치 [[x, y], [x, y]] (기본은 가슴 앞), headTilt: 머리만 기울임, props: 앞발 뒤·몸 앞에 그리는 물건, lie: 엎드림
const QUO2 = { fur: [196, 160, 126], light: [238, 218, 194], earIn: [222, 168, 150], paw: [240, 224, 204] };
function drawQuokka2(px, { boil = 0, pose = {}, look = 0, feet = [0, 0], tail = 0, eyes = 'open', mouth = 'smile', paws = null, headTilt = 0, blushK = 1,
  props = null, lie = false, opt = {} } = {}) {
  const C = QUO2, o = { headY: -68, headX: 0, headR: [34, 27], bodyR: [22, 24], flare: 0.35, ...(lie ? { headY: -32, headX: 12 } : {}), ...opt };
  look += o.headX;
  const H = o.headY, HX = o.headX;
  const view = makeView(pose);
  const F = (shape, color, alpha) => fill(px, view, shape, color, alpha);
  const NECK = [HX, H + 24];
  const rotAt = (x, y, a) => { const c = Math.cos(a), sn = Math.sin(a), u = x - NECK[0], v = y - NECK[1]; return [NECK[0] + c * u - sn * v, NECK[1] + sn * u + c * v]; };
  const neckW = (y) => Math.max(0, Math.min(1, (NECK[1] + 4 - y) / 16));
  const hview = { toLocal: (wx, wy) => rotAt(...view.toLocal(wx, wy), -headTilt), toWorld: (lx, ly) => view.toWorld(...rotAt(lx, ly, headTilt)) };
  const FH = headTilt ? (shape, color, alpha) => fill(px, hview, shape, color, alpha) : F;
  const ph = boil * 2.1, wob = 0.02;
  const B2 = (cx, cy, rx, ry, phase) => ({ shape: blob(cx, cy, rx, ry, { wob, phase }), pts: blobPts(cx, cy, rx, ry, { wob, phase }) });
  // 짧고 가는 꼬리 (몸 뒤 왼쪽 아래로 늘어짐)
  { const c = lie ? [[-40, -8], [-54, -5], [-64, -6], [-70, -10]] : rotPts([[-18, -10], [-34, -7], [-46, -6], [-53, -10]], [-18, -10], tail); const tl = tubePts(c, 3.2);
    part(F, polygon(tl), C.fur, tl, { r: 1.6, seed: 13, boil, gaps: [[0.95, 0.07]] }); }
  // 작고 동그란 귀 (머리 양옆 위)
  for (const s of [-1, 1]) {
    const e = B2(HX + s * 24, H - 22, 10, 10, ph + s);
    part(FH, e.shape, C.fur, e.pts, { seed: 3 + s, boil, gaps: [[s > 0 ? 0.8 : 0.62, 0.09]] });
    FH(blob(HX + s * 24, H - 20.5, 4.6, 5.4, { wob, phase: ph }), C.earIn);
  }
  // 머리 + 아래로 넓어지는 몸통 (엎드리면 머리 왼쪽 뒤로 낮고 넓게)
  const yTop = -46, yBot = -2, wt = o.bodyR[0], wb = o.bodyR[0] * (1 + o.flare), rc = 8;
  const bodyHalf = (y) => {
    if (y < yTop || y > yBot) return -1;
    let hw = wt + (wb - wt) * (y - yTop) / (yBot - yTop);
    if (y > yBot - rc) hw -= rc - Math.sqrt(Math.max(0, rc * rc - (y - (yBot - rc)) ** 2));
    return hw;
  };
  const insideAt = (x, y) => Math.abs((x - HX) / o.headR[0]) ** 2.2 + Math.abs((y - H) / o.headR[1]) ** 2.2 <= 1
    || (lie ? Math.abs((x + 16) / 36) ** 2.2 + Math.abs((y + 20) / 19) ** 2.2 <= 1 : Math.abs(x) <= bodyHalf(y));
  const CY = lie ? -26 : -48, outline = [];
  for (let k = 0; k < 160; k++) {
    const t = (k / 160) * Math.PI * 2, c = Math.cos(t), sn = Math.sin(t);
    let lo = 0, hi = 90;
    for (let it = 0; it < 24; it++) { const mid = (lo + hi) / 2; if (insideAt(c * mid, CY + sn * mid)) lo = mid; else hi = mid; }
    const r = lo * (1 + wob * (0.6 * Math.sin(3 * t + ph) + 0.4 * Math.sin(5 * t + ph * 1.7 + 1.3)));
    outline.push([c * r, Math.min(CY + sn * r, -2)]);
  }
  const silPts = resample(smoothPts(outline, 2, 99), 1.4).map(([x, y]) => (headTilt ? rotAt(x, y, headTilt * neckW(y)) : [x, y]));
  const sil = polygon(silPts);
  part(F, sil, C.fur, silPts, { seed: 1, boil, gaps: [[0.85, 0.042], [0.4, 0.03]] });
  const silH = headTilt ? { bbox: [-80, -140, 80, 10], inside: (x, y) => sil.inside(...rotAt(x, y, headTilt)) } : sil;
  // 밝은 볼·턱 (얼굴 아래쪽 넓게), 밝은 가슴·배
  FH(both(blob(look, H + 12, 26, 15, { wob, phase: ph + 2 }), silH), C.light);
  if (!lie) F(both(blob(0, -26, 15, 17, { wob, phase: ph }), sil), C.light, 0.9);
  // 발
  if (lie) for (const s of [-1, 1]) {
    const fp = B2(HX + s * 11, -3, 8, 5, ph + s);
    part(F, fp.shape, C.paw, fp.pts, { r: 1.7, seed: 64 + s, boil, gaps: [[0.999, 0.001]] });
  } else for (const s of [-1, 1]) { // 서 있는 뒷발: 몸 아래로 작게
    const fp = B2(s * 11, -2 + feet[s < 0 ? 0 : 1], 7.5, 4.2, ph + s);
    part(F, fp.shape, C.paw, fp.pts, { r: 1.6, seed: 70 + s, boil, gaps: [[0.999, 0.001]] });
  }
  // 얼굴: 점 눈, 볼터치, 큰 까만 코, 활짝 웃는 입 (윗니 두 개, 작은 혀)
  const ey = H - 1;
  for (const s of [-1, 1]) FH(blob(s * 24 + look, ey + 13, 6.5 * blushK, 5.2 * blushK, { wob, phase: ph + s }), BLUSH, 0.95);
  const ex = (s) => s * 13 + look;
  if (eyes === 'big') for (const s of [-1, 1]) { FH(blob(ex(s), ey - 1, 4.6, 4.8, {}), INK); FH(blob(ex(s) - 1.5, ey - 2.6, 1.4, 1.4, {}), [255, 255, 255]); }
  else if (eyes === 'closed') for (const s of [-1, 1]) FH(stroke([[ex(s) - 4.5, ey - 1], [ex(s) - 1.8, ey + 1.4], [ex(s) + 1.8, ey + 1.4], [ex(s) + 4.5, ey - 1]], 1.4), INK);
  else if (eyes === 'crescent') for (const s of [-1, 1]) {
    const x = ex(s), y = ey;
    const upper = blob(x, y, 5, 4.2, {}), lower = blob(x, y + 2.4, 5.3, 4, {});
    FH({ bbox: upper.bbox, inside: (a, b) => upper.inside(a, b) && !lower.inside(a, b) && b < y + 1.4 }, INK);
  } else if (eyes === 'squint') for (const s of [-1, 1]) { const x = ex(s), d = -s; FH(stroke([[x - 3.6 * d, ey - 3.6], [x + 3.6 * d, ey], [x - 3.6 * d, ey + 3.6]], 1.5), INK); }
  else for (const s of [-1, 1]) FH(blob(ex(s), ey, 3, 4, {}), INK);
  const ny = ey + 7;
  FH(blob(look, ny, 6.6, 5, { n: 2.3 }), INK);
  FH(blob(look - 2, ny - 1.6, 2, 1.3, {}), [255, 255, 255], 0.85);
  const my = ny + 6.5;
  if (mouth === 'munch') { FH(stroke([[look, ny + 4], [look, my]], 0.85), INK); FH(blob(look, my + 1.5, 2.6, 2.3, {}), [92, 44, 46]); FH(blob(look, my + 2.2, 1.5, 1.1, {}), [240, 128, 140]); }
  else if (mouth === 'sleep') { FH(stroke([[look, ny + 4], [look, my]], 0.85), INK); FH(stroke([[look - 5, my - 0.5], [look - 2.5, my + 1.9], [look, my + 2.2], [look + 2.5, my + 1.9], [look + 5, my - 0.5]], 1.1), INK); }
  else {
    const k2 = mouth === 'open' ? 1.25 : 1; // 크게 웃음
    FH(stroke([[look, ny + 4], [look, my]], 0.85), INK);
    const m = smoothPts([[look - 9, my - 0.4], [look - 4.5, my + 1.4], [look, my + 1.8], [look + 4.5, my + 1.4], [look + 9, my - 0.4],
      [look + 7, my + 4.6 * k2], [look + 4, my + 8.2 * k2], [look, my + 9.2 * k2], [look - 4, my + 8.2 * k2], [look - 7, my + 4.6 * k2]], 2, 1);
    const mouthShape = polygon(m);
    FH(mouthShape, [92, 44, 46]);
    FH(both(mouthShape, blob(look, my + 8 * k2, 4.8, 2.9, {})), [240, 128, 140]);
    for (const sd of [-1, 1]) FH(both(mouthShape, polygon([[look + sd * 0.3, my], [look + sd * 2.7, my], [look + sd * 2.5, my + 3.6], [look + sd * 0.4, my + 3.6]])), [255, 255, 255]);
    FH(sketchLine(m, { r: 0.8, rough: 0.2, seed: 21, boil, gaps: [[0.999, 0.001]] }), INK);
  }
  // 머리 위에 먹던 나뭇잎 한 장 (한쪽이 베어 먹혀 움푹). 고개를 기울이면 같이
  {
    const base = [HX - 5, H - 24], ang = -0.5 + (lie ? -0.3 : 0), L = 24, W = 7.6;
    const at = (t, w) => { const c = Math.cos(ang), sn = Math.sin(ang); const x = L * t, y = w; return [base[0] + c * x - sn * y, base[1] + sn * x + c * y]; };
    const bite = [0.62, 0.78, 0.9].map((t, k) => at(t, -W * [0.35, 0.05, 0.4][k]));
    const leaf = smoothPts([at(0, 0), at(0.3, W), at(0.65, W * 0.85), at(1, 0), at(0.93, -W * 0.45), ...bite.reverse(), at(0.45, -W * 0.95), at(0.2, -W * 0.7)], 2, 1);
    part(FH, polygon(leaf), [128, 196, 108], leaf, { r: 1.2, rough: 0.3, seed: 93, boil, gaps: [[0.55, 0.04]] });
    FH(stroke([at(-0.05, 0), at(0.85, 0)], 0.55), [92, 156, 80]);
    FH(stroke([at(0, 0), at(-0.18, 0.6)], 0.9), [92, 156, 80]);
  }
  // 들고 있는 물건, 앞발 (기본: 가슴 앞에 모아 듦. 짧은 팔 없이 동그란 발만 몸에 붙임)
  if (props) props({ F, part, ph, boil, px, pose });
  if (!lie) for (const [k, [tx, ty]] of (paws || [[-7, -34], [7, -34]]).entries()) {
    const s = k === 0 ? -1 : 1, pw = B2(tx, ty, 5.6, 5, ph + s);
    part(F, pw.shape, C.paw, pw.pts, { r: 1.6, seed: 68 + s, boil, gaps: [[0.999, 0.001]] });
    F(stroke([[tx + s * 1.2, ty + 2], [tx + s * 1.2, ty + 4.6]], 0.6), INK, 0.6); // 발가락 선
  }
}

// ---------- 쿼카 캐릭터 세트 (몸 있는 버전) ----------
function makeQuokka2Set(outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  for (const f of fs.readdirSync(outDir)) if (/\.(png|gif|webp|apng)$/i.test(f)) fs.unlinkSync(path.join(outDir, f));
  const write = (name, buf) => { fs.writeFileSync(path.join(outDir, name), buf); console.log(`quokka/${name}`, buf.length, 'bytes'); };
  const A = (list, ms) => encodeAPNG(list.map((o, i) => frame((px) => drawQuokka2(px, { boil: i % 3, ...o }))), ms);

  // 대기: 앞발을 가슴 앞에 모으고 활짝 웃는 얼굴 (꼬리 끝만 살짝)
  write('idle.png', A([0, 0.04, 0.08, 0.04, 0, -0.03].map((tail) => ({ tail })), 220));
  // 걷기: 뒷발로 콩콩 뛰어감 (앞발은 가슴 앞에 든 채)
  write('walk.png', A([
    { pose: { dy: 0 } }, { pose: { dy: 2, sx: 1.05, sy: 0.93 } },
    { pose: { dy: -5, sx: 0.97, sy: 1.05 }, feet: [-2, -2], tail: 0.1 }, { pose: { dy: -7 }, feet: [-3, -3], tail: 0.15 },
    { pose: { dy: -3, sx: 0.98, sy: 1.03 }, feet: [-1, -1], tail: 0.05 }, { pose: { dy: 2, sx: 1.06, sy: 0.92 } },
  ].map((o) => ({ look: 3, ...o })), 100));

  // 클릭 1: 점프
  write('click_1.png', A([
    { pose: { dy: 3, sx: 1.06, sy: 0.92 }, eyes: 'squint' },
    { pose: { dy: -6, sx: 0.97, sy: 1.05 }, eyes: 'crescent', feet: [-2, -2] },
    { pose: { dy: -12 }, eyes: 'crescent', mouth: 'open', feet: [-3, -3], paws: [[-12, -44], [12, -44]] },
    { pose: { dy: -14 }, eyes: 'crescent', mouth: 'open', feet: [-3, -3], paws: [[-13, -46], [13, -46]] },
    { pose: { dy: -10 }, eyes: 'crescent', feet: [-2, -2], paws: [[-12, -44], [12, -44]] },
    { pose: { dy: -4, sx: 0.98, sy: 1.03 }, eyes: 'crescent' },
    { pose: { dy: 3, sx: 1.08, sy: 0.9 }, eyes: 'squint' },
    {},
  ], 70));
  // 클릭 2: 고개 갸웃
  write('click_2.png', A([0, 8, 14, 16, 16, 16, 16, 14, 8, 0].map((d) => ({ headTilt: deg(d), eyes: d >= 14 ? 'big' : 'open' })), 90));
  // 클릭 3: 하트
  write('click_3.png', encodeAPNG([0, 1, 2, 3, 4, 5, 6, 7].map((i) => frame((px) => {
    drawQuokka2(px, { boil: i, eyes: i === 0 || i === 7 ? 'open' : 'crescent', blushK: i === 0 || i === 7 ? 1 : 1.15, pose: { dy: i >= 1 && i <= 6 ? -2 : 0 } });
    if (i >= 1 && i <= 6) {
      const t = (i - 1) / 5;
      heart(px, 64, 28 - t * 14, 5.5 + t * 3.5, i === 6 ? 0.5 : 1, i);
      if (i >= 3) heart(px, 92, 36 - (t - 0.4) * 14, 3.5 + t * 2, i === 6 ? 0.4 : 0.9, i);
    }
  })), 90));
  // 클릭 4: 나뭇잎 오물오물 (두 앞발로 잎을 잡고 한 입씩, 잎이 줄어듦). 잎은 입 높이로 옮겨 그림
  write('click_4.png', A([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => {
    const bite = [0, 0, 1, 1, 2, 2, 3, 3, 4, 4][i], chew = i % 2 === 1;
    return { eyes: i === 0 ? 'open' : 'crescent', mouth: chew ? 'munch' : 'smile', blushK: 1 + 0.1 * Math.min(bite, 2),
      pose: { sx: chew ? 1.03 : 1, sy: chew ? 0.98 : 1 }, paws: [[-10, -41], [11, -41]],
      props: ({ px, pose }) => { const v = makeView({ ...pose, dy: (pose.dy || 0) - 24 * 0.8 }); leafProp({ F: (sh, col, a) => fill(px, v, sh, col, a), part, boil: i % 3 }, bite); } };
  }), 120));

  // 클릭 5: 육아낭 (앞발을 옆으로 벌리면 배의 육아낭에서 아기 쿼카가 빼꼼 → 두리번 → 쏙 들어감)
  {
    const rimY = (x) => -21 + 3.5 * (1 - Math.min(1, (x / 13) ** 2)); // 육아낭 입구: 가운데가 처진 곡선
    const baby = ({ F: FF, part: pt, boil: b, ph }, rise, blook) => {
      if (rise <= 0) return;
      const cx = blook, cy = -18 - rise;
      for (const s of [-1, 1]) { const e = blobPts(cx + s * 6, cy - 7, 3.2, 3.2, { wob: 0.03, phase: ph + s }); pt(FF, polygon(e), QUO2.fur, e, { r: 1.2, seed: 140 + s, boil: b, gaps: [[0.999, 0.001]] }); }
      const hd = blobPts(cx, cy, 9.5, 8.5, { wob: 0.02, phase: ph });
      pt(FF, polygon(hd), QUO2.fur, hd, { r: 1.4, seed: 142, boil: b, gaps: [[0.999, 0.001]] });
      FF(both(polygon(hd), blob(cx, cy + 4.5, 7, 4.2, {})), QUO2.light);
      if (rise >= 8) { // 눈이 보일 만큼 올라왔을 때만 얼굴
        for (const s of [-1, 1]) FF(blob(cx + s * 3.8, cy - 1, 1.2, 1.6, {}), INK);
        for (const s of [-1, 1]) FF(blob(cx + s * 6.4, cy + 3, 2, 1.5, {}), BLUSH, 0.9);
        FF(blob(cx, cy + 2, 2.2, 1.6, { n: 2.3 }), INK);
        FF(stroke([[cx - 2.2, cy + 4.2], [cx, cy + 5.4], [cx + 2.2, cy + 4.2]], 0.6), INK);
      }
      // 육아낭 앞면이 아기의 아랫부분을 가림
      const front = { bbox: [-20, -26, 20, -8], inside: (x, y) => y > rimY(x) && ((x / 15) ** 2 + ((y + 26) / 17) ** 2 <= 1) };
      FF(front, QUO2.light);
      FF(openLine(resample(Array.from({ length: 14 }, (_, k) => { const x = -13 + (26 * k) / 13; return [x, rimY(x)]; }), 1.2), { r: 0.9, seed: 144, boil: b }), INK, 0.8);
    };
    const SEQ = [
      { rise: 0 }, { rise: 0, pouch: true }, { rise: 4, pouch: true }, { rise: 9, pouch: true },
      { rise: 13, pouch: true, happy: true }, { rise: 13, pouch: true, happy: true, blook: -2 }, { rise: 13, pouch: true, happy: true, blook: 2 },
      { rise: 13, pouch: true, happy: true }, { rise: 8, pouch: true, happy: true }, { rise: 3, pouch: true }, { rise: 0 },
    ];
    write('click_5.png', A(SEQ.map((st) => ({
      eyes: st.happy ? 'crescent' : 'open', blushK: st.happy ? 1.15 : 1,
      paws: st.pouch ? [[-17, -27], [17, -27]] : null, // 앞발을 육아낭 양옆으로 벌림
      props: st.pouch ? (ctx) => baby(ctx, st.rise, st.blook || 0) : null,
    })), 110));
  }

  // 잠자기: 엎드려 앞발 위에 턱을 얹고 미소 지은 채 쌕쌕 + Z
  write('sleep.png', encodeAPNG([0, 1, 2, 3].map((i) => frame((px) => {
    drawQuokka2(px, { boil: i, lie: true, eyes: 'closed', mouth: 'sleep', pose: { dx: 4, sy: i % 2 ? 1.03 : 0.98 } });
    zz(px, 102, 52 - i * 4, 6 + i, 1, i);
    if (i >= 2) zz(px, 114, 39 - (i - 2) * 4, 4 + (i - 2), 0.8, i);
  })), 450));
  // 들려 있을 때: 동그란 눈, 크게 벌린 입, 앞발을 벌리고 뒷발이 늘어짐
  write('drag.png', A([0, 1, 2].map((b) => ({ eyes: 'big', mouth: 'open', paws: [[-14 - (b % 2), -40], [14 + (b % 2), -40]], feet: [3, 3], pose: { sy: 1.04 } })), 160));
  // 밥 먹기 (반복): 그릇 뒤에서 고개를 숙였다 들며 오물오물
  write('eat.png', A([0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
    const down = i % 2 === 0;
    return { eyes: down ? 'closed' : 'crescent', mouth: down ? 'munch' : 'smile', blushK: 1.15, pose: { dy: down ? 8 : 4, sy: down ? 0.94 : 0.97, sx: down ? 1.03 : 1.01 } };
  }), 150));
  writeBowls(outDir, PET_FOOD.quokka, 'quokka');

  fs.writeFileSync(path.join(outDir, 'pet.json'), JSON.stringify({
    name: NAMES.quokka, size: 128, speed: 80, facing: 'right', sleepAfterSec: 600, phrases: PHRASES.quokka,
  }, null, 2) + '\n');
}

// ---------- 펭귄 캐릭터 세트 ----------
// 다른 캐릭터(drawPet)와 달리 머리와 몸통이 있는 펭귄 전용 그림(drawPenguin)을 씀. 밥그릇 대신 얼음 구멍에서 물고기를 낚아 먹음
function makePenguinSet(outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  for (const f of fs.readdirSync(outDir)) if (/\.(png|gif|webp|apng)$/i.test(f)) fs.unlinkSync(path.join(outDir, f));
  const write = (name, buf) => { fs.writeFileSync(path.join(outDir, name), buf); console.log(`penguin/${name}`, buf.length, 'bytes'); };
  const A = (list, ms) => encodeAPNG(list.map((o, i) => frame((px) => drawPenguin(px, { boil: i % 3, ...o }))), ms);

  // 대기: 선만 살짝 일렁임
  write('idle.png', A([{}, {}, {}], 220));

  // 걷기: 좌우로 뒤뚱뒤뚱 종종걸음 (다른 캐릭터보다 빠른 0.075초 간격). 기울어진 쪽 발로 서고 반대 발을 살짝 들며, 날개를 최대로 벌려 균형을 잡음
  write('walk.png', A([0, 1, 2, 3, 4, 5].map((i) => {
    const sn = Math.sin((i / 6) * Math.PI * 2), rot = deg(5) * sn;
    return {
      look: 3, pose: { rot, dx: 32 * Math.sin(rot), dy: -1 * Math.abs(sn) },
      feet: [-1.3 * Math.max(0, sn), -1.3 * Math.max(0, -sn)], // 발은 거의 끌듯이 살짝만 (뚜벅뚜벅 걷지 않게)
      wingAngle: PENGUIN_WING_MAX - 0.06 * Math.abs(sn),
    };
  }), 75));

  // 클릭할 때 무작위로 하나씩 (1회)
  // 1. 날개 파닥파닥: 신나서 날개를 빠르게 위아래로, 가운데쯤 살짝 깡충 (신남 → 반사광 있는 동그란 눈)
  const flapW = [0.36, 1.0, 0.3, 1.05, 0.3, 1.05, 0.3, 1.0, 0.36, 0.36];
  const flapDy = [2, 0, -3, -6, -8, -6, -3, 0, 2, 0];
  write('click_1.png', A( flapW.map((w, i) => ({
    wingAngle: w, pose: { dy: flapDy[i], sy: i === 0 || i === 8 ? 0.95 : 1 },
    feet: flapDy[i] < -2 ? [-1.5, -1.5] : [0, 0],
    eyes: i === 9 ? 'tilt' : 'round', beak: flapDy[i] <= -6 ? 'open' : 'closed',
  })), 70));

  // 2. 배밀기: 앞으로 엎드려 몸을 수평으로 납작하게 붙이고, 날개는 옆구리(배 쪽)에 붙인 채
  //    (보는 쪽 날개는 옆구리 진회색 부분에, 반대쪽 날개는 몸에 가려 안 보임) 작은 발로 번갈아 뒤를 차며 앞으로 스윽 → 다시 벌떡
  const LIE = { rot: 1.62, sx: 0.8, sy: 1.1, dy: 16 };
  const slide = [
    { pose: { dy: 1, sy: 0.94 } },
    { pose: { rot: 0.6, dy: -4 }, look: 4, bellyShift: 5, headTilt: -0.3, wingAngle: 0.5 },
    { pose: { rot: 1.25, sx: 0.88, sy: 1.12, dy: 4, dx: 3 }, profile: { edge: 6, notch: 9 }, flatBelly: 24, neckFill: true, wingAngle: -0.1, wingShift: 20, wingDown: 12, hideWing: 1 },
  ];
  // 두 발을 동시에: 바닥을 찍고 → 함께 뒤로 쭉 밀면 그때만 앞으로 스윽 미끄러짐 → 들어 올려 → 다시 당김
  // 발 위치 (로컬: +x 바닥 쪽, +y 꼬리 쪽 = 화면 왼쪽), 각도. 다리는 몸 밖으로 조금만 나옴
  const FOOT = [
    [20, 2, -0.2],   // 바닥에 찍음
    [22, 5, -0.9],   // 바닥을 뒤로 밀며 쭉 뻗음 (발끝이 뒤로)
    [10, 5.3, -1.3], // 뒤로 들어 올림
    [8, 2.7, -0.6],  // 몸 쪽으로 당겨 다시 앞으로
  ];
  // 발차기 한 번 (0.09초 프레임 9개 ≈ 0.8초): 바닥 찍고 잠깐 → 확 밀면서 스윽(이때만 앞으로) → 남은 힘으로 조금 더 → 들어 올림 → 당김
  // 발차기 3번 + 엎드리기·일어나기 = 전체 약 3초
  const KICK = [
    { foot: 0, move: 0 }, { foot: 0, move: 0 },
    { foot: 1, move: 2.1, push: true },
    { foot: 1, move: 0.2, glide: true }, { foot: 1, move: 0.1, glide: true },
    { foot: 2, move: 0 }, { foot: 2, move: 0 },
    { foot: 3, move: 0 }, { foot: 3, move: 0 },
  ];
  const KICKS = 3;
  let x = -3.6;
  for (let k = 0; k < KICKS * KICK.length; k++) {
    const st = KICK[k % KICK.length], f = FOOT[st.foot], pushing = !!st.push, gliding = pushing || !!st.glide;
    x += st.move;
    slide.push({
      pose: { ...LIE, dx: 5 + x, dy: LIE.dy + (pushing ? -0.6 : 0) }, profile: { edge: 6, notch: 10, eyes: 'closed', blushK: 1.15 }, flatBelly: 20, neckFill: true, // 배는 평평하게 // 엎드린 옆모습: 흰 배는 바닥 쪽 띠, 눈 하나
      hideWing: 1, wingShift: 22, wingDown: 14, wingAngle: pushing ? -0.14 : -0.2, // 보는 쪽(왼쪽) 날개: 등과 배 경계 옆구리에 붙임
      feetBack: [f, [f[0] - 10, f[1] - 1, f[2]]], // 두 발이 같은 동작 (바닥 쪽 발이 조금 아래)
      extra: ({ F, B, part, stroke, INK, ph }) => {
        // 발로 민 자리에 눈가루
        if (pushing) for (const [px, py, r] of [[30, 24 + (k % 3), 2.4], [26, 29, 1.7], [32, 31, 1.3]]) {
          const d = B(px, py, r, r, { phase: ph }); part(F, d.shape, [255, 255, 255], d.pts, { r: 0.8, rough: 0.1, seed: 300 + k, boil: k % 3, gaps: [[0.999, 0.001]] });
        }
        // 속도선: 미끄러지는 동안만
        if (gliding) for (const [lx, y0, len] of [[-20, 12, 5], [-6, 17, 3.6]]) F(stroke([[lx, y0], [lx, y0 + len]], 0.85), INK, pushing ? 0.45 : 0.25);
      },
    });
  }
  slide.push(
    { pose: { rot: 1.05, sx: 0.92, sy: 1.08, dy: 1, dx: 6 }, profile: { edge: 5, notch: 9 }, flatBelly: 24, neckFill: true, wingAngle: -0.05, wingShift: 18, wingDown: 10, hideWing: 1 },
    { pose: { rot: 0.35, dy: -4, sy: 1.04, dx: 3 }, look: 2, bellyShift: 3, wingAngle: 0.8, eyes: 'round', feet: [-2, -2] },
    { pose: { dy: 1, sy: 0.95, dx: 1 }, wingAngle: 0.45 },
    {},
  );
  write('click_2.png', A(slide, 90));

  // 3. 하늘 보고 꽥: 고개를 들고 부리를 크게 벌려 꽥 (날개를 펴고 몸을 쭉). 울음선 몇 개
  const sq = [
    { lookY: 0 }, { lookY: -3, wingAngle: 0.5, pose: { sy: 1.02 } },
    ...[0, 1, 2, 3, 4].map((k) => ({ lookY: -6, wingAngle: 0.85 + (k % 2) * 0.08, pose: { sy: 1.05, dy: k % 2 ? -0.6 : 0 }, beak: 'wide', eyes: 'closed',
      extra: ({ F, stroke, INK }) => { // 부리 위로 퍼지는 울음선
        for (const a of [-0.55, 0, 0.55]) { const r0 = 36 + (k % 2) * 2, r1 = r0 + 6; F(stroke([[Math.sin(a) * r0, -60 - Math.cos(a) * r0], [Math.sin(a) * r1, -60 - Math.cos(a) * r1]], 1.1), INK, 0.8); }
      } })),
    { lookY: -3, wingAngle: 0.5 }, {},
  ];
  write('click_3.png', A(sq, 110));

  // 4. 고개 갸웃: 몸은 그대로, 머리만 기울이고 궁금한 동그란 눈
  write('click_4.png', A([0, 8, 14, 16, 16, 16, 16, 14, 8, 0].map((d) => ({ headTilt: deg(d), eyes: d >= 14 ? 'round' : 'tilt' })), 90));


  // 잠자기: 눈 감고 날개를 내린 채 숨쉬기 + Z
  write('sleep.png', encodeAPNG([0, 1, 2, 3].map((i) => frame((px) => {
    drawPenguin(px, { boil: i, eyes: 'closed', wingAngle: 0.2, lookY: 1.5, pose: { sy: i % 2 ? 1.02 : 0.98, dy: i % 2 ? -1 : 0 } });
    zz(px, 90, 40 - i * 4, 6 + i, 1, i);
    if (i >= 2) zz(px, 103, 27 - (i - 2) * 4, 4 + (i - 2), 0.8, i);
  })), 450));

  // 들려 있을 때: 놀란 눈, 벌린 부리, 날개를 허우적, 발은 아래로 늘어짐
  write('drag.png', A([1.0, 0.55, 0.9].map((w) => ({ eyes: 'round', beak: 'open', wingAngle: w, feet: [1.5, 1.5], pose: { sy: 1.05 } })), 160));

  // 얼음 구멍에서 낚아채기 (먹기 전 1회): 물고기가 튀어 오르면 부리로 받아 뭄. 앱이 캐릭터 창을 얼음 구멍 창 앞에 띄우고,
  // 그림 아래쪽(구멍 뒤쪽 높이)에서 잘린 물고기가 물속에서 나오는 것처럼 보임
  const UP = Math.PI / 2;
  const F2 = (o) => ({ wingAngle: o.w, pose: { dy: o.dy }, eyes: o.eyes || 'tilt', beak: o.beak || 'closed', fish: o.fish ? { len: 26, ...o.fish } : null, splash: o.splash || null, blushK: o.blushK || 1 });
  write('catch.png', A([
    { w: 0.5, dy: 2 }, { w: 0.5, dy: 2 },
    { w: 0.6, dy: 2, eyes: 'round', fish: { x: 2, y: 16, ang: UP }, splash: [[-6, 9, 2], [8, 8, 1.6]] },
    { w: 0.75, dy: 4, eyes: 'round', beak: 'open', fish: { x: 1.5, y: -8, ang: UP + 0.1 }, splash: [[-9, 3, 1.8], [10, 1, 1.5], [3, 6, 1.2]] },
    { w: 0.85, dy: 5, eyes: 'round', beak: 'open', fish: { x: 1, y: -30, ang: UP + 0.15 }, splash: [[-12, -4, 1.4], [13, -6, 1.3]] },
    { w: 0.9, dy: 6, eyes: 'round', beak: 'open', fish: { x: 0.5, y: -46, ang: UP + 0.25 } },
    { w: 0.7, dy: 3, eyes: 'closed', fish: { x: 13, y: -57, ang: 0.05 } },
    { w: 0.55, dy: 0, eyes: 'closed', fish: { x: 13, y: -57.5, ang: 0.18 } },
    { w: 0.5, dy: 0, eyes: 'closed', fish: { x: 13, y: -57, ang: -0.12 } },
  ].map(F2), 100));
  // 먹기 (반복): 문 물고기를 오물오물
  write('eat.png', A([0, 1, 2, 3, 4, 5].map((i) => F2({ w: 0.42, dy: i % 2 ? 2 : 0, eyes: 'closed', blushK: 1.15,
    fish: { x: 9 + (i % 3), y: -57, len: 18 - (i % 3), ang: [0.15, -0.1, 0.1, -0.15, 0.12, -0.08][i] } })), 140));

  // 얼음 구멍 (밥그릇 자리, 112x72): 물고기 그림자가 일렁임 / 막 잡은 물결 / 잔잔한 물결
  CW = BOWL_W; CH = BOWL_H;
  write('bowl_full.png', encodeAPNG([0, 1, 2, 3, 4, 5].map((i) => frame((px) => drawIceHole(px, 2, i % 3, i))), 180, BOWL_W, BOWL_H));
  write('bowl_half.png', encodeAPNG([0, 1, 2].map((b) => frame((px) => drawIceHole(px, 1, b))), 220, BOWL_W, BOWL_H));
  write('bowl_empty.png', encodeAPNG([0, 1, 2].map((b) => frame((px) => drawIceHole(px, 0, b))), 220, BOWL_W, BOWL_H));
  CW = W; CH = H;

  fs.writeFileSync(path.join(outDir, 'pet.json'), JSON.stringify({
    name: '펭귄', size: 128, speed: 80, facing: 'right', sleepAfterSec: 600,
    // 얼음 구멍에서 먹을 때: 구멍 뒤쪽 얼음 위(구멍 이미지 기준 높이 30)에 서고, 캐릭터가 구멍보다 앞에 보임
    eat: { feetY: 30, inFront: true },
    phrases: ['물고기 먹고 싶다 🐟', '얼음 위가 제일 시원해', '배로 미끄러지는 거 재밌어!', '뒤뚱뒤뚱~', '오늘도 수고했어!'],
  }, null, 2) + '\n');
}

// 푸들 발라당 (대각선으로 누워 배를 보임): 왼쪽 바닥에 뒤집힌 머리, 오른쪽 위로 올라간 엉덩이, 가슴 위에 오므린 앞발,
// 공중으로 든 뒷발(발바닥 젤리), 바닥에 늘어진 꼬리. 128px 안에 들어가도록 몸은 짧게
// kick: 뒷발 버둥 (-1~1), rock: 몸 들썩임(라디안), tail: 꼬리 흔들기
function drawDogRoll(px, { boil = 0, kick = 0, rock = 0, tail = 0, eyes = "closed", mouth = "tongue", dx = 0, k = 1, dy = 0, tilt = 0, o_ha = 165, hr = [30, 26] } = {}) {
  const C = DOG2;
  const view = makeView({ rot: rock + tilt, dx, dy, sx: k, sy: k }); // k: 다른 상태와 크기를 맞추려고 키움
  const F = (shape, color, alpha) => fill(px, view, shape, color, alpha);
  const ph = boil * 2.1, wob = 0.02;
  const B2 = (cx, cy, rx, ry, phase) => ({ shape: blob(cx, cy, rx, ry, { wob, phase }), pts: blobPts(cx, cy, rx, ry, { wob, phase }) });
  const HC = [-22, -27], HA = deg(o_ha); // 머리 중심, 머리 돌린 각도 (거의 거꾸로 뒤집혀서 정수리가 바닥 쪽)
  const fview = { toLocal: (wx, wy) => { const [x, y] = view.toLocal(wx, wy); const c = Math.cos(-HA), sn = Math.sin(-HA), u = x - HC[0], v = y - HC[1]; return [c * u - sn * v, sn * u + c * v]; },
    toWorld: (fx, fy) => { const c = Math.cos(HA), sn = Math.sin(HA); return view.toWorld(HC[0] + c * fx - sn * fy, HC[1] + sn * fx + c * fy); } };
  const FF = (shape, color, alpha) => fill(px, fview, shape, color, alpha); // 얼굴 좌표 (머리 중심이 원점, 위가 음수)
  const toW = (fx, fy) => { const c = Math.cos(HA), sn = Math.sin(HA); return [HC[0] + c * fx - sn * fy, HC[1] + sn * fx + c * fy]; };
  // 꼬리: 엉덩이에서 오른쪽 아래 바닥으로
  {
    const center = rotPts([[24, -16], [33, -9], [39, -5]], [24, -16], tail);
    const stick = tubePts(center, 3.4);
    part(F, polygon(stick), C.fur, stick, { r: 1.7, seed: 12, boil, gaps: [[0.95, 0.07]] });
    const [x0, y0] = center[2];
    const pom = curlPts(blobPts(x0 + 3, y0 - 1, 7, 6.5, { phase: ph }), 1.6, 9, boil);
    part(F, polygon(pom), C.fur, pom, { r: 1.8, seed: 14, boil, gaps: [[0.2, 0.1]] });
  }
  // 바닥에 퍼진 귀 (머리 뒤)
  for (const [x, y, rx, ry, a, sd] of [[-46, -10, 9, 17, deg(70), 31], [-8, -6, 8, 14, deg(-60), 32]]) {
    const ear = rotPts(curlPts(blobPts(x, y, rx, ry, {}), 2.4, 7), [x, y], a);
    part(F, polygon(ear), C.ear, ear, { seed: sd, boil, gaps: [[0.3, 0.08]] });
  }
  // 뒷발: 엉덩이에서 공중으로. 발끝에 발바닥 젤리
  const hindLeg = (base, tip, sd) => {
    const leg = tubePts([base, tip], 5.6);
    F(polygon(leg), C.fur);
    F(sketchLine(leg, { r: 1.7, seed: sd, boil, gaps: [] }), INK);
  };
  const tipA = [26 + 3 * kick, -56 - 3 * kick], tipB = [40 - 2 * kick, -44 + 3 * kick];
  hindLeg([20, -36], tipA, 81); hindLeg([27, -28], tipB, 82);
  // 몸 + 머리 (+ 정수리 곱슬 방울) 합친 곱슬 윤곽
  const body = { c: [4, -25], rx: 26, ry: 17, a: deg(-24) };
  const top = toW(0, -hr[1]);
  const insideAt = (x, y) => {
    const c = Math.cos(-body.a), sn = Math.sin(-body.a), u = x - body.c[0], v = y - body.c[1];
    const bu = c * u - sn * v, bv = sn * u + c * v;
    return Math.abs(bu / body.rx) ** 2.2 + Math.abs(bv / body.ry) ** 2.2 <= 1
      || Math.abs((x - HC[0]) / hr[0]) ** 2.1 + Math.abs((y - HC[1]) / hr[1]) ** 2.1 <= 1
      || Math.hypot((x - top[0]) / 12, (y - top[1]) / 9) <= 1;
  };
  const O = [-10, -26], outline = [];
  for (let i = 0; i < 180; i++) {
    const t = (i / 180) * Math.PI * 2, c = Math.cos(t), sn = Math.sin(t);
    let lo = 0, hi = 90;
    for (let it = 0; it < 24; it++) { const mid = (lo + hi) / 2; if (insideAt(O[0] + c * mid, O[1] + sn * mid)) lo = mid; else hi = mid; }
    const r = lo * (1 + wob * (0.6 * Math.sin(3 * t + ph) + 0.4 * Math.sin(5 * t + ph * 1.7 + 1.3)));
    outline.push([O[0] + c * r, Math.min(O[1] + sn * r, -1)]);
  }
  const silPts = curlPts(resample(smoothPts(outline, 2, 99), 1.4), 2.4, 30, boil);
  const sil = polygon(silPts);
  part(F, sil, C.fur, silPts, { seed: 1, boil, gaps: [[0.62, 0.035], [0.3, 0.03], [0.9, 0.025]] });
  // 하늘을 향한 밝은 배
  F(both(blob(8, -35, 17, 10, { wob, phase: ph }), sil), C.light, 0.9);
  // 앞발: 가슴 위로 오므림
  for (const [b, t2, sd] of [[[-8, -36], [-5, -46], 83], [[0, -38], [5, -47], 84]]) {
    const arm = tubePts([b, t2], 4.8);
    F(polygon(arm), C.fur);
    F(minus(sketchLine(arm, { r: 1.6, seed: sd, boil, gaps: [] }), sil), INK);
    const paw = B2(t2[0] + 1, t2[1] - 1, 5.2, 4.6, ph + sd);
    part(F, paw.shape, C.fur, paw.pts, { r: 1.6, seed: sd + 10, boil, gaps: [[0.999, 0.001]] });
  }
  // 뒷발 끝: 동그란 발 + 젤리
  for (const [tp, sd] of [[tipA, 85], [tipB, 86]]) {
    const paw = B2(tp[0], tp[1], 6.4, 6, ph + sd);
    part(F, paw.shape, C.fur, paw.pts, { r: 1.7, seed: sd, boil, gaps: [[0.999, 0.001]] });
    F(blob(tp[0], tp[1] + 1, 2.6, 2.1, {}), [110, 84, 78]);
    for (const [ox, oy] of [[-2.8, -2.2], [0, -3.2], [2.8, -2.2]]) F(blob(tp[0] + ox, tp[1] + oy, 1.1, 1, {}), [110, 84, 78]);
  }
  // 얼굴 (뒤집힌 머리)
  FF(blob(0, 13, 13, 9, { wob, phase: ph + 2 }), C.light);
  for (const s of [-1, 1]) FF(blob(s * 19, 11, 6, 4.6, { wob, phase: ph + s }), BLUSH, 0.95);
  for (const s of [-1, 1]) {
    if (eyes === 'closed') FF(stroke([[s * 12 - 5, 3.5], [s * 12 - 2, 1], [s * 12 + 2, 1], [s * 12 + 5, 3.5]], 1.5), INK); // 뒤집힌 얼굴에서도 화면에서는 ︶ 웃는 눈으로 보이게
    else FF(blob(s * 12, 2, 3.8, 4, {}), INK);
  }
  FF(blob(0, 8.5, 4.6, 3.3, { n: 2.3 }), INK);
  FF(blob(-1.5, 7.5, 1.4, 0.8, {}), [255, 255, 255], 0.85);
  FF(stroke([[0, 11.4], [0, 13]], 0.8), INK);
  if (mouth === 'tongue') FF(blob(0, 16.2, 3, 3.4, {}), C.tongue);
  FF(stroke([[-5, 12.5], [-2.5, 14.4], [0, 13], [2.5, 14.4], [5, 12.5]], 0.85), INK);
}

// ---------- 푸들 캐릭터 세트 (몸 있는 버전) ----------
function makeDog2Set(outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  for (const f of fs.readdirSync(outDir)) if (/\.(png|gif|webp|apng)$/i.test(f)) fs.unlinkSync(path.join(outDir, f));
  const write = (name, buf) => { fs.writeFileSync(path.join(outDir, name), buf); console.log(`dog/${name}`, buf.length, 'bytes'); };
  const A = (list, ms) => encodeAPNG(list.map((o, i) => frame((px) => drawDog2(px, { boil: i % 3, ...o }))), ms);

  // 대기: 꼬리만 천천히 살랑 (가만히 있어도 꼬리가 보이게)
  write('idle.png', A([0, 0.12, 0.2, 0.12, 0, -0.08].map((tail) => ({ tail })), 220));
  // 걷기: 앞발을 번갈아 들고 몸이 살짝 통통, 혀 내밀고 꼬리 흔들
  write('walk.png', A([0, 1, 2, 3].map((i) => ({
    look: 3, pose: { dy: [0, -2, 0, -2][i] }, legs: [[-4, 0], [-1, -1], [0, -4], [-1, -1]][i], hind: [[0, -1.5], [0, 0], [-1.5, 0], [0, 0]][i],
    tail: [0.3, 0, -0.3, 0][i], mouth: 'tongue', perk: [0.3, 0.22, 0.3, 0.22][i],
  })), 140));

  // 클릭 1: 앞발을 가슴 앞으로 들어 올린 채 깡충 (뒷발로 서서 웅크렸다 → 점프 → 착지)
  write('click_1.png', A([
    { pawsUp: true, eyes: 'sparkle', mouth: 'tongue', perk: 0.5 },
    { pawsUp: true, pose: { dy: 3, sx: 1.06, sy: 0.92 }, eyes: 'squint', perk: 0.3 },
    { pawsUp: true, pose: { dy: -6, sx: 0.97, sy: 1.05 }, eyes: 'sparkle', mouth: 'tongue', perk: 0.8, tail: -0.2 },
    { pawsUp: true, pose: { dy: -12 }, eyes: 'sparkle', mouth: 'open', legs: [-1.5, -1.5], perk: 1.0, tail: -0.35 },
    { pawsUp: true, pose: { dy: -14 }, eyes: 'sparkle', mouth: 'open', legs: [-1.5, -1.5], perk: 1.1, tail: -0.4 },
    { pawsUp: true, pose: { dy: -10 }, eyes: 'sparkle', mouth: 'tongue', perk: 1.0, tail: -0.25 },
    { pawsUp: true, pose: { dy: -4, sx: 0.98, sy: 1.03 }, eyes: 'sparkle', mouth: 'tongue', perk: 0.8 },
    { pawsUp: true, pose: { dy: 3, sx: 1.08, sy: 0.9 }, eyes: 'squint' },
    {},
  ], 75));
  // 클릭 2: 꼬리 붕붕 (신나서 꼬리를 크게 흔들고 귀가 들썩)
  write('click_2.png', A([0, 0.45, -0.4, 0.48, -0.4, 0.45, -0.25, 0].map((tail, i) => ({
    tail, eyes: i === 0 || i === 7 ? 'open' : 'sparkle', mouth: i === 0 || i === 7 ? 'w' : 'tongue', pose: { dy: i % 2 ? -2 : 0 }, perk: i === 0 || i === 7 ? 0 : 1.0 + 0.1 * (i % 2),
  })), 90));
  // 클릭 3: 고개 갸웃 (몸은 그대로 머리만)
  write('click_3.png', A([0, 8, 14, 16, 16, 16, 16, 14, 8, 0].map((d) => ({ headTilt: deg(d), eyes: d >= 14 ? 'big' : 'open', perk: d >= 14 ? 0.5 : 0 })), 90));
  // 클릭 4: 발라당 (대각선으로 누워 배를 보이고 뒷발 버둥버둥, 앞발은 가슴 위에 오므림)
  write('click_4.png', encodeAPNG([0, 1, 2, 3, 4, 5, 6, 7].map((i) => frame((px) => drawDogRoll(px, {
    boil: i % 3, kick: i % 2 ? 1 : -1, rock: deg(i % 2 ? 1.5 : -1.5), tail: i % 2 ? 0.3 : -0.3,
  }))), 90));
  // 잠자기: 편하게 엎드려 앞발 위에 턱을 얹고 쌕쌕 + Z (몸은 머리 뒤 왼쪽으로). 축 처진 느낌이 나게 머리 위 곱슬 방울 없이
  write('sleep.png', encodeAPNG([0, 1, 2, 3].map((i) => frame((px) => {
    drawDog2(px, { boil: i, lie: true, eyes: 'closed', opt: { topknot: false }, pose: { sy: i % 2 ? 1.03 : 0.98 }, tail: i % 2 ? 0.05 : 0 });
    zz(px, 98, 54 - i * 4, 6 + i, 1, i);
    if (i >= 2) zz(px, 110, 41 - (i - 2) * 4, 4 + (i - 2), 0.8, i);
  })), 450));
  // 들려 있을 때: 동그란 눈, 벌린 입, 다리가 아래로 늘어짐, 귀가 펄럭
  write('drag.png', A([0, 1, 2].map((b) => ({ eyes: 'big', mouth: 'open', legs: [3 + (b % 2), 4 - (b % 2)], hind: [2, 2], pose: { sy: 1.04 }, perk: 1.05, tail: 0.35 })), 160));
  // 밥 먹기 (반복): 그릇 뒤에 서서 고개를 숙였다 들며 오물오물
  write('eat.png', A([0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
    const down = i % 2 === 0;
    return { eyes: 'closed', mouth: down ? 'munch' : 'w', blushK: 1.15, pose: { dy: down ? 8 : 4, sy: down ? 0.94 : 0.97, sx: down ? 1.03 : 1.01 }, tail: i % 4 < 2 ? 0.25 : -0.25 };
  }), 150));
  writeBowls(outDir, PET_FOOD.dog, 'dog');

  fs.writeFileSync(path.join(outDir, 'pet.json'), JSON.stringify({
    name: NAMES.dog, size: 128, speed: 80, facing: 'right', sleepAfterSec: 600, phrases: PHRASES.dog,
  }, null, 2) + '\n');
}

// ---------- 검은 고양이 캐릭터 세트 (몸 있는 버전) ----------
function makeCat2Set(outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  for (const f of fs.readdirSync(outDir)) if (/\.(png|gif|webp|apng)$/i.test(f)) fs.unlinkSync(path.join(outDir, f));
  const write = (name, buf) => { fs.writeFileSync(path.join(outDir, name), buf); console.log(`cat/${name}`, buf.length, 'bytes'); };
  const A = (list, ms) => encodeAPNG(list.map((o, i) => frame((px) => drawCat2(px, { boil: i % 3, ...o }))), ms);

  // 대기: 발 둘레로 감은 꼬리 끝만 살짝
  write('idle.png', A([0, 0.03, 0.06, 0.03, 0, -0.02].map((tail) => ({ tail })), 220));
  // 걷기: 꼬리를 세우고 앞발을 번갈아, 몸이 살짝 통통
  write('walk.png', A([0, 1, 2, 3].map((i) => ({
    look: 3, tailStyle: 'up', pose: { dy: [0, -1.5, 0, -1.5][i] }, legs: [[-4, 0], [-1, -1], [0, -4], [-1, -1]][i], tail: [0.08, 0, -0.08, 0][i],
  })), 140));

  // 클릭 1: 하악질 (귀를 눕히고 꼬리털을 부풀려 송곳니를 보임)
  write('click_1.png', A([0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
    const mid = i >= 1 && i <= 6, open = i >= 2 && i <= 6;
    return { tailStyle: 'up', brows: mid ? 'angry' : null, mouth: open ? 'hiss' : 'w', earsBack: mid ? 1 : 0, puff: mid ? 3 : 0, tail: mid ? -0.35 : 0,
      pose: mid ? { dx: -2 + (i % 2 ? 1 : -1) * 0.8, rot: deg(-4), sx: 1.04, sy: 1.05 } : {} };
  }), 100));
  // 클릭 2: 그루밍 (오른쪽 앞발을 입가로 들어 올려 핥기, 눈 감고)
  write('click_2.png', A([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => {
    const mid = i >= 1 && i <= 8, lick = mid && i % 2 === 0;
    return { eyes: mid ? 'closed' : 'open', mouth: lick ? 'lick' : 'w', pawUp: mid ? (lick ? 1 : 0.4) : 0, tail: mid ? 0.04 * (i % 2 ? 1 : -1) : 0, pose: { rot: mid ? deg(4) : 0 } };
  }), 110));
  // 클릭 3: 사냥 전 엉덩이 씰룩씰룩 (몸을 낮게 웅크리고 머리 뒤로 치켜든 엉덩이를 좌우로)
  write('click_3.png', A([null, 0, -9, 9, -9, 9, -10, 10, -10, 10, 0, null].map((r) => {
    const crouch = r !== null;
    return { rump: r, eyes: crouch ? 'hunt' : 'open', mouth: crouch ? 'small' : 'w', pose: crouch ? { dy: 5, sx: 1.06, sy: 0.88 } : {} };
  }), 85));
  // 클릭 4: 상자 놀이 (상자 속으로 쏙 들어가 숨었다가 → 귀 → 눈만 빼꼼 → 두리번 → 앞발을 걸치고 쏙 나옴 → 뛰어나옴)
  const LV = makeView({});
  const BOX = { side: [214, 170, 122], dark: [150, 108, 72], inside: [118, 82, 56], flap: [226, 186, 138], tape: [236, 214, 170] };
  const boxBack = (px, b) => { // 상자 안쪽 (고양이 뒤)
    fill(px, LV, polygon([[-36, -40], [36, -40], [30, -48], [-30, -48]]), BOX.inside);
    fill(px, LV, openLine(resample([[-36, -40], [-30, -48], [30, -48], [36, -40]], 1.4), { r: 1.4, seed: 124, boil: b }), INK); // 상자 뒤쪽 테두리 (고양이 뒤)
  };
  const boxFront = (px, b) => { // 상자 앞면 + 벌어진 날개 (고양이 앞)
    const front = [[-38, -40], [38, -40], [36, 0], [-36, 0]];
    fill(px, LV, polygon(front), BOX.side);
    fill(px, LV, polygon([[-6, -40], [6, -40], [6, -26], [-6, -26]]), BOX.tape);
    fill(px, LV, sketchLine(resample([...front, front[0]], 1.4), { seed: 120, boil: b, gaps: [[0.3, 0.03]] }), INK); // 꼭짓점만 있으면 틈 찾기가 끝나지 않아서 촘촘하게
    for (const s of [-1, 1]) { // 양옆으로 벌어진 날개
      const fl = [[s * 38, -40], [s * 30, -48], [s * 50, -56], [s * 54, -46]];
      fill(px, LV, polygon(fl), BOX.flap);
      fill(px, LV, sketchLine(resample([...fl, fl[0]], 1.4), { r: 1.8, seed: 121 + s, boil: b, gaps: [[0.6, 0.04]] }), INK);
    }
  };
  const pawsOnRim = (px, b) => { // 상자 가장자리에 걸친 하얀 앞발
    for (const s of [-1, 1]) {
      const p = blobPts(s * 12, -41, 7, 5, { wob: 0.02, phase: b });
      fill(px, LV, polygon(p), CAT2.paw);
      fill(px, LV, sketchLine(p, { r: 1.6, seed: 130 + s, boil: b, gaps: [[0.999, 0.001]] }), INK);
    }
  };
  // 고양이를 따로 그려서 상자 바닥(로컬 y 0 = 화면 118) 아래로 내려간 부분은 지움
  const catIn = (o, b) => {
    const c = frame((px) => drawCat2(px, { boil: b, ...o }));
    for (let y = 119; y < CH; y++) for (let x = 0; x < CW; x++) c[(y * CW + x) * 4 + 3] = 0;
    return c;
  };
  const over = (dst, src) => {
    for (let k = 0; k < CW * CH; k++) {
      const a = src[k * 4 + 3] / 255;
      if (a > 0) blendPx(dst, k % CW, Math.floor(k / CW), [src[k * 4], src[k * 4 + 1], src[k * 4 + 2]], a);
    }
  };
  const BOXSEQ = [
    { dy: -8, eyes: 'sparkle', box: true }, // 상자를 보고 깡충
    { dy: 60, box: true }, { dy: 60, box: true },             // 쏙 들어가 숨음
    { dy: 46, box: true },                                    // 귀만
    { dy: 30, box: true },                                    // 이마까지
    { dy: 17, eyes: 'big', box: true },                       // 눈만 빼꼼
    { dy: 17, eyes: 'big', look: -5, box: true }, { dy: 17, eyes: 'big', look: 5, box: true }, // 두리번
    { dy: 3, eyes: 'crescent', blushK: 1.15, box: true, paws: true }, // 앞발을 걸치고 쏙
    { dy: 1, eyes: 'crescent', blushK: 1.15, box: true, paws: true },
    { dy: 3, eyes: 'crescent', blushK: 1.15, box: true, paws: true },
    { dy: -10, eyes: 'sparkle', box: true },                          // 뛰어나옴 (끝나면 앱이 대기 상태로 돌림)
  ];
  write('click_4.png', encodeAPNG(BOXSEQ.map((st, i) => frame((px) => {
    const b = i % 3, { dy = 0, box, paws, ...o } = st;
    if (!box) { drawCat2(px, { boil: b }); return; }
    boxBack(px, b);
    over(px, catIn({ pose: { dy }, tailStyle: 'none', ...o, ...(paws ? { opt: { noLegs: true } } : {}) }, b));
    boxFront(px, b);
    if (paws) pawsOnRim(px, b);
  })), 100));
  // 클릭 5: 부비부비 (다른 동물 갸웃처럼 머리를 기울이고 동그란 눈, 벽에 볼을 비비듯 머리를 위아래로 반복)
  write('click_5.png', A([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => {
    const on = i >= 1 && i <= 10, d = i === 1 || i === 10 ? 8 : 15;
    const lift = [0, 0, 2.5, 5, 2.5, 0, 2.5, 5, 2.5, 0, 0, 0][i];
    // 이목구비를 부비는 쪽(오른쪽)으로 머리 반폭의 20%만큼 옮김. 눈동자는 정면 응시
    return { headTilt: on ? deg(d) : 0, headLift: lift, look: on ? (d >= 14 ? 7 : 3.5) : 0, gaze: 0, eyes: on && d >= 14 ? 'big' : 'open', blushK: on ? 1.15 : 1, tail: on ? 0.04 * (i % 2 ? 1 : -1) : 0 };
  }), 100));
  // 잠자기: 엎드려 앞발 위에 턱을 얹고, 꼬리를 몸 앞으로 감은 채 쌕쌕 + Z
  write('sleep.png', encodeAPNG([0, 1, 2, 3].map((i) => frame((px) => {
    drawCat2(px, { boil: i, lie: true, eyes: 'closed', mouth: 'small', pose: { sy: i % 2 ? 1.03 : 0.98 } });
    zz(px, 100, 52 - i * 4, 6 + i, 1, i);
    if (i >= 2) zz(px, 112, 39 - (i - 2) * 4, 4 + (i - 2), 0.8, i);
  })), 450));
  // 들려 있을 때: 동그란 눈, 벌린 입, 다리가 아래로 늘어지고 꼬리도 축
  write('drag.png', A([0, 1, 2].map((b) => ({ eyes: 'big', mouth: 'open', tailStyle: 'up', tail: -0.9 + 0.06 * b, legs: [3 + (b % 2), 4 - (b % 2)], pose: { sy: 1.04 } })), 160));
  // 밥 먹기 (반복): 그릇 뒤에서 고개를 숙였다 들며 오물오물, 꼬리를 세우고 살랑
  write('eat.png', A([0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
    const down = i % 2 === 0;
    return { tailStyle: 'up', eyes: down ? 'closed' : 'crescent', mouth: down ? 'tongue' : 'w', blushK: 1.15, pose: { dy: down ? 8 : 4, sy: down ? 0.94 : 0.97, sx: down ? 1.03 : 1.01 }, tail: i % 4 < 2 ? 0.08 : -0.08 };
  }), 150));
  writeBowls(outDir, PET_FOOD.cat, 'cat');

  fs.writeFileSync(path.join(outDir, 'pet.json'), JSON.stringify({
    name: NAMES.cat, size: 128, speed: 80, facing: 'right', sleepAfterSec: 600, phrases: PHRASES.cat,
  }, null, 2) + '\n');
}

if (require.main === module) {
makeSet('bear', path.join(ASSETS, 'pets', 'default'), ['jump', 'headTilt', 'blush', 'honey', 'stretch']);
makeCat2Set(path.join(ASSETS, 'pets', 'cat')); // 몸 있는 고양이 (drawCat2)
makeDog2Set(path.join(ASSETS, 'pets', 'dog')); // 몸 있는 푸들 (drawDog2)
makeSet('bird', path.join(ASSETS, 'pets', 'bird'), ['flap', 'birdJump', 'birdHeart', 'headTilt']);
makeRabbit2Set(path.join(ASSETS, 'pets', 'rabbit')); // 몸 있는 토끼 (drawRabbit2)
makeQuokka2Set(path.join(ASSETS, 'pets', 'quokka')); // 몸 있는 쿼카 (drawQuokka2)
makePenguinSet(path.join(ASSETS, 'pets', 'penguin'));
// 밥그릇 이미지가 없는 사용자 캐릭터용 기본 밥그릇 (사료)
fs.mkdirSync(path.join(ASSETS, 'bowl'), { recursive: true });
writeBowls(path.join(ASSETS, 'bowl'), 'kibble', 'bowl');

// ---------- 앱 아이콘, 트레이 아이콘 ----------
// 크기마다 다시 그려야 작은 크기에서도 선명함. 곰이 128 캔버스에서 차지하는 영역(약 x 24~104, y 59~119)을 가운데에 맞춤
const ICON_SIZES = [16, 24, 32, 48, 64, 128, 256];
const icons = ICON_SIZES.map((size) => {
  CW = size; CH = size;
  const scale = (size * 0.94) / 84;
  const icon = { scale, ox: size / 2 - scale * 64, oy: size / 2 - scale * 87 };
  return { size, png: encodePNG(frame((px) => drawPet(px, 'bear', { icon })), size, size) };
});
CW = W; CH = H;
fs.writeFileSync(path.join(ASSETS, 'icon.ico'), encodeICO(icons));
fs.writeFileSync(path.join(ASSETS, 'icon.png'), icons[icons.length - 1].png);
fs.writeFileSync(path.join(ASSETS, 'tray.png'), icons.find((i) => i.size === 128).png);
console.log('icon.ico', ICON_SIZES.join(','), '/ icon.png / tray.png');
}

module.exports = { drawPet, frame, heart, encodePNG, W, H, writeBowls, PET_FOOD, drawPenguin, encodeAPNG, drawIceHole, makePenguinSet, drawDog2, makeDog2Set, drawDogRoll, drawCat2, makeCat2Set, drawRabbit2, makeRabbit2Set, drawQuokka2, makeQuokka2Set, setCanvas: (w, h) => { CW = w; CH = h; } };
