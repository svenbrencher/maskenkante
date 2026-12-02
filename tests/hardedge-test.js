/*
 * Test der Kantenerkennung an einer künstlichen Porträtmaske:
 * Schultern und Kinn = harte, leicht zackige Kanten, Oberkopf = Haare.
 * Aufruf: node tests/hardedge-test.js [ausgabeordner-für-bilder] [toleranz]
 */
const path = require("path");
const fs = require("fs");
const M = require(path.join(__dirname, "../Maskenkante/maskmath.js"));

const W = 1600, H = 1200;
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// zackiger Rand wie bei der Objektauswahl: geglättetes Rauschen ±1.5 px
function jitterArray(n) {
  const a = new Float32Array(n);
  let v = 0;
  for (let i = 0; i < n; i++) { v = v * 0.6 + (rnd() - 0.5) * 2.2; a[i] = v; }
  return a;
}
const jx = jitterArray(W), ja = jitterArray(3600);

const mask = new Float32Array(W * H);
const cx = 800, cy = 470, R = 260;
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    // Schultern
    const top = 820 + 90 * Math.cos((x - 800) / 420) * -1 + jx[x];
    const sh = Math.min(1, Math.max(0, 0.5 + (y - top)));
    // Kopf
    const dx = x - cx, dy = y - cy;
    const ang = Math.round(((Math.atan2(dy, dx) + Math.PI) / (2 * Math.PI)) * 3599);
    const d = Math.sqrt(dx * dx + dy * dy) - R - ja[ang];
    const head = Math.min(1, Math.max(0, 0.5 - d));
    // Hals
    const neck = Math.abs(dx) < 110 + jx[y] && y > cy ? 1 : 0;
    mask[y * W + x] = Math.max(sh, head, neck);
  }
}

// Haare: Strähnen am Oberkopf (Winkel oberhalb der Ohren)
function splat(x, y, a) {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const put = (xx, yy, wgt) => {
    if (xx < 0 || yy < 0 || xx >= W || yy >= H) return;
    const i = yy * W + xx;
    mask[i] = Math.max(mask[i], Math.min(1, mask[i] + a * wgt));
  };
  put(x0, y0, (1 - fx) * (1 - fy)); put(x0 + 1, y0, fx * (1 - fy));
  put(x0, y0 + 1, (1 - fx) * fy); put(x0 + 1, y0 + 1, fx * fy);
}
for (let s = 0; s < 1400; s++) {
  const t = Math.PI * (1.05 + rnd() * 0.9); // obere Hälfte
  let x = cx + Math.cos(t) * (R - 10), y = cy + Math.sin(t) * (R - 10);
  let dir = t + (rnd() - 0.5) * 0.8;
  const len = 25 + rnd() * 90, a = 0.25 + rnd() * 0.7;
  for (let i = 0; i < len; i++) {
    dir += (rnd() - 0.5) * 0.15;
    x += Math.cos(dir); y += Math.sin(dir);
    splat(x, y, a);
  }
}

// Bereiche zur Bewertung
const isHairZone = (x, y) => {
  const dx = x - cx, dy = y - cy, r = Math.sqrt(dx * dx + dy * dy);
  return dy < -40 && r > R - 30 && r < R + 120;
};
const isHardZone = (x, y) => {
  const dx = x - cx, dy = y - cy, r = Math.sqrt(dx * dx + dy * dy);
  const chin = dy > 120 && Math.abs(dx) > 120 && Math.abs(r - R) < 6;      // Kinn/Wange
  const shoulder = (x < 520 || x > 1080) && Math.abs(y - (820 - 90 * Math.cos((x - 800) / 420) + jx[x])) < 3 && x > 20 && x < W - 20;
  return chin || shoulder;
};

function evaluate(sel, w, h, k, label) {
  let hardSum = 0, hardN = 0, hairMax = 0, hairSum = 0, hairN = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = sel[Math.min(h - 1, Math.floor(y / k)) * w + Math.min(w - 1, Math.floor(x / k))];
    if (isHardZone(x, y)) { hardSum += v; hardN++; }
    if (isHairZone(x, y) && mask[y * W + x] > 0.02 && mask[y * W + x] < 0.98) { hairSum += v; hairN++; if (v > hairMax) hairMax = v; }
  }
  console.log(label, "harte Kanten erfasst:", (hardSum / hardN).toFixed(2),
    " Haare erfasst (Mittel/Max):", (hairSum / hairN).toFixed(3), "/", hairMax.toFixed(2));
}

const tol = process.argv[3] ? Number(process.argv[3]) : 50;
let t = Date.now();
const sel1 = M.detectHardEdges(mask, W, H, { tolerance: tol, scale: 1 });
console.log("Zeit k=1:", Date.now() - t, "ms");
evaluate(sel1, W, H, 1, "k=1");
const ds = M.downsample(mask, W, H, 3);
t = Date.now();
const sel3 = M.detectHardEdges(ds.data, ds.w, ds.h, { tolerance: tol, scale: 3 });
console.log("Zeit k=3:", Date.now() - t, "ms");
evaluate(sel3, ds.w, ds.h, 3, "k=3");

const outDir = process.argv[2];
if (outDir) {
  const pgm = (file, data, w, h) => {
    const buf = Buffer.alloc(w * h);
    for (let i = 0; i < w * h; i++) buf[i] = Math.round(Math.min(1, Math.max(0, data[i])) * 255);
    fs.writeFileSync(path.join(outDir, file), Buffer.concat([Buffer.from(`P5 ${w} ${h} 255\n`), buf]));
  };
  pgm("mask.pgm", mask, W, H);
  pgm("sel_k1.pgm", sel1, W, H);
  pgm("sel_k3.pgm", sel3, ds.w, ds.h);
}
