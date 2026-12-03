/*
 * Test "Kantenfarbe bereinigen": orangefarbenes, strukturiertes Motiv mit Haaren
 * vor grünem Hintergrund, Kanten grün verunreinigt. Korrektur wird mit der
 * Füllmethode "Farbe" (W3C SetLum) simuliert und vor neuen Hintergrund gesetzt.
 * Aufruf: node tests/edgecolor-test.js [bildordner] [breite] [deckkraft%]
 */
const path = require("path");
const fs = require("fs");
const M = require(path.join(__dirname, "../Maskenkante/maskmath.js"));

const W = 800, H = 600;
let seed = 11;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// Maske: Kreis mit weicher Kante + Strähnen
const mask = new Float32Array(W * H);
const cx = 400, cy = 330, R = 190;
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const d = Math.hypot(x - cx, y - cy) - R;
  mask[y * W + x] = Math.min(1, Math.max(0, 0.5 - d / 1.5));
}
function splat(x, y, a) {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  [[x0, y0, (1 - fx) * (1 - fy)], [x0 + 1, y0, fx * (1 - fy)], [x0, y0 + 1, (1 - fx) * fy], [x0 + 1, y0 + 1, fx * fy]]
    .forEach(([xx, yy, wg]) => {
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) return;
      const i = yy * W + xx;
      mask[i] = Math.max(mask[i], Math.min(1, mask[i] + a * wg));
    });
}
for (let s = 0; s < 500; s++) {
  const t = Math.PI * (1.1 + rnd() * 0.8);
  let x = cx + Math.cos(t) * (R - 5), y = cy + Math.sin(t) * (R - 5), dir = t + (rnd() - 0.5) * 0.6;
  const len = 20 + rnd() * 60, a = 0.3 + rnd() * 0.6;
  for (let i = 0; i < len; i++) { dir += (rnd() - 0.5) * 0.15; x += Math.cos(dir); y += Math.sin(dir); splat(x, y, a); }
}

// Vordergrund: Orange mit Helligkeitsstruktur (Zeichnung), Hintergrund: Grün
const fgCol = [0.85, 0.55, 0.35], bgCol = [0.15, 0.75, 0.2], newBg = [0.12, 0.12, 0.14];
const texture = (x, y) => 0.75 + 0.25 * Math.sin(x * 0.9) * Math.sin(y * 0.7) + 0.1 * Math.sin(x * 0.13 + y * 0.05);
const img = [new Float32Array(W * H), new Float32Array(W * H), new Float32Array(W * H)];
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const i = y * W + x, m = mask[i];
  // Verunreinigung: auch innen in einem 3-px-Ring grüner Schimmer
  const d = Math.hypot(x - cx, y - cy) - R;
  const halo = d < 0 && d > -3 ? 0.35 * (1 + d / 3) : 0;
  const tex = texture(x, y);
  for (let c = 0; c < 3; c++) {
    const fg = fgCol[c] * tex * (1 - halo) + bgCol[c] * halo;
    img[c][i] = m * fg + (1 - m) * bgCol[c]; // gespeicherte Pixel enthalten Hintergrundfarbe
  }
}

// --- Korrektur
const width = process.argv[3] ? Number(process.argv[3]) : 4;
const opacity = process.argv[4] ? Number(process.argv[4]) / 100 : 1;
let t = Date.now();
const wt = M.colorSourceWeights(mask, null, W, H, 2);
const sig = [Math.max(0.8, width * 0.5), Math.max(2, width * 1.5), Math.max(6, width * 4), Math.max(18, width * 12)];
const col = M.extrapolateColors(img, wt, W, H, sig);
const band = M.colorBand(mask, W, H, width);
console.log("Rechenzeit:", Date.now() - t, "ms (" + W + "×" + H + ")");

// Füllmethode Farbe (W3C): Farbton/Sättigung von oben, Luminanz von unten
const lum = (r, g, b) => 0.3 * r + 0.59 * g + 0.11 * b;
function setLum(r, g, b, l) {
  const d = l - lum(r, g, b);
  r += d; g += d; b += d;
  const L = lum(r, g, b), n = Math.min(r, g, b), x = Math.max(r, g, b);
  if (n < 0) { r = L + (r - L) * L / (L - n); g = L + (g - L) * L / (L - n); b = L + (b - L) * L / (L - n); }
  if (x > 1) { r = L + (r - L) * (1 - L) / (x - L); g = L + (g - L) * (1 - L) / (x - L); b = L + (b - L) * (1 - L) / (x - L); }
  return [r, g, b];
}
function composite(withFix) {
  const out = [new Float32Array(W * H), new Float32Array(W * H), new Float32Array(W * H)];
  for (let i = 0; i < W * H; i++) {
    let p = [img[0][i], img[1][i], img[2][i]];
    if (withFix) {
      const q = setLum(col[0][i], col[1][i], col[2][i], lum(p[0], p[1], p[2]));
      const a = band[i] * opacity;
      p = p.map((v, c) => v + (q[c] - v) * a);
    }
    for (let c = 0; c < 3; c++) out[c][i] = mask[i] * p[c] + (1 - mask[i]) * newBg[c];
  }
  return out;
}
const before = composite(false), after = composite(true);

// Messung: Grünstich (G − (R+B)/2) und Luminanzabweichung in der Kantenzone
function stats(o) {
  let green = 0, lumErr = 0, n = 0, greenIn = 0, nIn = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, m = mask[i];
    const d = Math.hypot(x - cx, y - cy) - R;
    if (m > 0.15 && d > -4) {
      const r = (o[0][i] - (1 - m) * newBg[0]) / m, g = (o[1][i] - (1 - m) * newBg[1]) / m, b = (o[2][i] - (1 - m) * newBg[2]) / m;
      green += g - (r + b) / 2; n++;
      lumErr += Math.abs(lum(r, g, b) - lum(img[0][i] / 1, img[1][i], img[2][i]) / 1) * 0; // Luminanz bleibt per Definition
    }
    if (d < -20 && d > -60) { greenIn += o[1][i] - (o[0][i] + o[2][i]) / 2; nIn++; }
  }
  return { greenEdge: green / n, greenInside: greenIn / nIn };
}
const sb = stats(before), sa = stats(after);
console.log("Grünstich Kante  vorher:", sb.greenEdge.toFixed(3), " nachher:", sa.greenEdge.toFixed(3), " (Motiv innen:", sb.greenInside.toFixed(3) + ")");
// Zeichnung: Luminanz-Struktur an der Kante bleibt? Korrelation der Luminanz vorher/nachher
let sxy = 0, sxx = 0, syy = 0, mx = 0, my = 0, n = 0;
const ls = [];
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const i = y * W + x, d = Math.hypot(x - cx, y - cy) - R;
  if (mask[i] > 0.9 && d > -6 && d < -1) {
    const a = lum(img[0][i], img[1][i], img[2][i]);
    const p = [after[0][i], after[1][i], after[2][i]];
    ls.push([a, lum(p[0], p[1], p[2])]);
  }
}
ls.forEach(([a, b]) => { mx += a; my += b; n++; }); mx /= n; my /= n;
ls.forEach(([a, b]) => { sxy += (a - mx) * (b - my); sxx += (a - mx) ** 2; syy += (b - my) ** 2; });
console.log("Zeichnung erhalten (Luminanz-Korrelation an der Kante):", (sxy / Math.sqrt(sxx * syy)).toFixed(4));

const outDir = process.argv[2];
if (outDir) {
  const ppm = (file, o, x0, y0, w, h, scale) => {
    const buf = Buffer.alloc(w * scale * h * scale * 3);
    for (let y = 0; y < h * scale; y++) for (let x = 0; x < w * scale; x++) {
      const i = (y0 + Math.floor(y / scale)) * W + x0 + Math.floor(x / scale), o3 = (y * w * scale + x) * 3;
      for (let c = 0; c < 3; c++) buf[o3 + c] = Math.round(Math.min(1, Math.max(0, o[c][i])) * 255);
    }
    fs.writeFileSync(path.join(outDir, file), Buffer.concat([Buffer.from(`P6 ${w * scale} ${h * scale} 255\n`), buf]));
  };
  // Ausschnitt oben links: Haare + Kante, 3-fach vergrößert
  ppm("before.ppm", before, 200, 120, 200, 140, 3);
  ppm("after.ppm", after, 200, 120, 200, 140, 3);
  ppm("before_side.ppm", before, 560, 260, 60, 100, 4);
  ppm("after_side.ppm", after, 560, 260, 60, 100, 4);
}

// --- Raster-Test: Photoshop liefert Maske verkleinert (Faktor 2), Bild aber in voller Größe
{
  const k = 2, gw = W / k, gh = H / k;
  const maskSmall = M.downsample(mask, W, H, k).data;
  const grid = { w: gw, h: gh, sx: k, sy: k };
  const full = { left: 0, top: 0, right: W, bottom: H };
  const greenOf = (chs) => {
    // Grünstich der fortgesetzten Farbe in der Kantenzone (Maske 0.2..0.9)
    const wt2 = M.colorSourceWeights(maskSmall, null, gw, gh, 1);
    const sg = [1, 3, 8, 24];
    const col2 = M.extrapolateColors(chs, wt2, gw, gh, sg);
    let g = 0, n = 0;
    for (let i = 0; i < gw * gh; i++) if (maskSmall[i] > 0.2 && maskSmall[i] < 0.9) { g += col2[1][i] - (col2[0][i] + col2[2][i]) / 2; n++; }
    return g / n;
  };
  // neu: über Dokumentkoordinaten umrechnen
  const resampled = M.resampleToGrid(img, W, H, full, W, H, gw, gh, 0);
  // alt: linke obere Ecke ins Raster kopiert
  const cropped = img.map((c) => { const o = new Float32Array(gw * gh); for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) o[y * gw + x] = c[y * W + x]; return o; });
  // Referenz: Bild passend verkleinert
  const exact = img.map((c) => M.downsample(c, W, H, k).data);
  console.log("Raster-Test Grünstich der Kantenfarbe:  exakt", greenOf(exact).toFixed(3),
    " neu", greenOf(resampled).toFixed(3), " alt (Fehler)", greenOf(cropped).toFixed(3));
  // Teilbereich + Versatz: Bild deckt nur x 100..700 ab, in 3/4 Auflösung
  const sb = { left: 100, top: 50, right: 700, bottom: 550 };
  const iw = 450, ih = 375;
  const part = img.map((c) => { const o = new Float32Array(iw * ih); for (let y = 0; y < ih; y++) for (let x = 0; x < iw; x++) { const X = Math.min(W - 1, Math.floor(sb.left + (x + 0.5) * (600 / iw))), Y = Math.min(H - 1, Math.floor(sb.top + (y + 0.5) * (500 / ih))); o[y * iw + x] = c[Y * W + X]; } return o; });
  const rs = M.resampleToGrid(part, iw, ih, sb, W, H, gw, gh, 0);
  let err = 0, n = 0;
  for (let gy = 40; gy < 260; gy++) for (let gx = 60; gx < 340; gx++) { err += Math.abs(rs[0][gy * gw + gx] - exact[0][gy * gw + gx]); n++; }
  console.log("Raster-Test Teilbereich mit Versatz: mittlere Abweichung", (err / n).toFixed(4));
}
