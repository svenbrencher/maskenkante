/*
 * MaskMath – reine Rechenfunktionen für Maskenkante (kein Photoshop-Bezug).
 * Alle Masken sind Float32Arrays mit Werten 0..1, zeilenweise, Breite w, Höhe h.
 */
var MaskMath = (function () {
  "use strict";

  const SMOOTH_EDGE_WIDTH = 2.5; // Kantenbreite in px nach dem Glätten (größer = softer)
  const SHIFT_EDGE_WIDTH = 1.2;  // Kantenbreite, wenn nur verschoben wird
  const MIN_SIGMA = 0.7;

  // ---------------------------------------------------------- Hilfsfunktionen

  function clamp01(x) {
    return x < 0 ? 0 : x > 1 ? 1 : x;
  }

  // Inverse Normalverteilung (Acklam), als Tabelle für Tempo
  function probitExact(p) {
    const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
    const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
    const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
    const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
    const plow = 0.02425;
    if (p < plow) {
      const q = Math.sqrt(-2 * Math.log(p));
      return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    }
    if (p > 1 - plow) {
      const q = Math.sqrt(-2 * Math.log(1 - p));
      return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    }
    const q = p - 0.5;
    const r = q * q;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }

  const LUT_SIZE = 65536;
  const PROBIT_LUT = (function () {
    const t = new Float32Array(LUT_SIZE + 1);
    const eps = 1e-7;
    for (let i = 0; i <= LUT_SIZE; i++) {
      const p = Math.min(1 - eps, Math.max(eps, i / LUT_SIZE));
      t[i] = probitExact(p);
    }
    return t;
  })();

  function probit(p) {
    const f = clamp01(p) * LUT_SIZE;
    const i = f | 0;
    if (i >= LUT_SIZE) return PROBIT_LUT[LUT_SIZE];
    const fr = f - i;
    return PROBIT_LUT[i] + (PROBIT_LUT[i + 1] - PROBIT_LUT[i]) * fr;
  }

  // ---------------------------------------------------------- Weichzeichnen

  function boxesForGauss(sigma, n) {
    const wIdeal = Math.sqrt((12 * sigma * sigma) / n + 1);
    let wl = Math.floor(wIdeal);
    if (wl % 2 === 0) wl--;
    const wu = wl + 2;
    const mIdeal = (12 * sigma * sigma - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4);
    const m = Math.round(mIdeal);
    const radii = [];
    for (let i = 0; i < n; i++) radii.push(((i < m ? wl : wu) - 1) / 2);
    return radii;
  }

  function boxH(src, dst, w, h, r) {
    if (r <= 0) { dst.set(src); return; }
    const inv = 1 / (2 * r + 1);
    const last = w - 1;
    for (let y = 0; y < h; y++) {
      const o = y * w;
      let val = 0;
      for (let j = -r; j <= r; j++) val += src[o + (j < 0 ? 0 : j > last ? last : j)];
      for (let x = 0; x < w; x++) {
        dst[o + x] = val * inv;
        const add = x + r + 1;
        const sub = x - r;
        val += src[o + (add > last ? last : add)] - src[o + (sub < 0 ? 0 : sub)];
      }
    }
  }

  function boxV(src, dst, w, h, r) {
    if (r <= 0) { dst.set(src); return; }
    const inv = 1 / (2 * r + 1);
    const last = h - 1;
    for (let x = 0; x < w; x++) {
      let val = 0;
      for (let j = -r; j <= r; j++) val += src[(j < 0 ? 0 : j > last ? last : j) * w + x];
      for (let y = 0; y < h; y++) {
        dst[y * w + x] = val * inv;
        const add = y + r + 1;
        const sub = y - r;
        val += src[(add > last ? last : add) * w + x] - src[(sub < 0 ? 0 : sub) * w + x];
      }
    }
  }

  function kernelBlur(src, w, h, sigma) {
    const rad = Math.max(1, Math.ceil(sigma * 3));
    const k = new Float32Array(2 * rad + 1);
    let sum = 0;
    for (let i = -rad; i <= rad; i++) {
      const v = Math.exp(-(i * i) / (2 * sigma * sigma));
      k[i + rad] = v;
      sum += v;
    }
    for (let i = 0; i < k.length; i++) k[i] /= sum;
    const tmp = new Float32Array(src.length);
    const out = new Float32Array(src.length);
    for (let y = 0; y < h; y++) {
      const o = y * w;
      for (let x = 0; x < w; x++) {
        let acc = 0;
        for (let i = -rad; i <= rad; i++) {
          let xx = x + i;
          xx = xx < 0 ? 0 : xx >= w ? w - 1 : xx;
          acc += src[o + xx] * k[i + rad];
        }
        tmp[o + x] = acc;
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let acc = 0;
        for (let i = -rad; i <= rad; i++) {
          let yy = y + i;
          yy = yy < 0 ? 0 : yy >= h ? h - 1 : yy;
          acc += tmp[yy * w + x] * k[i + rad];
        }
        out[y * w + x] = acc;
      }
    }
    return out;
  }

  // Gaußscher Weichzeichner, gibt neues Array zurück (Quelle bleibt unverändert)
  function gaussianBlur(src, w, h, sigma) {
    if (!(sigma > 0)) return Float32Array.from(src);
    if (sigma < 1.5) return kernelBlur(src, w, h, sigma);
    let a = Float32Array.from(src);
    const b = new Float32Array(src.length);
    for (const r of boxesForGauss(sigma, 3)) {
      boxH(a, b, w, h, r);
      boxV(b, a, w, h, r);
    }
    return a;
  }

  // ---------------------------------------------------------- Bearbeitung

  /*
   * p = { smooth, shift, feather, contrast } in Pixel bzw. Prozent.
   * Glätten und Verschieben: weichzeichnen, aus dem Profil den Abstand zur Kante
   * zurückrechnen (Probit) und daraus eine neue, saubere Kante mit fester Breite
   * bauen. So wird die Kontur begradigt und um Bruchteile von Pixeln verschiebbar.
   */
  function processMask(B, w, h, p) {
    let v;
    if (p.smooth > 0 || p.shift !== 0) {
      const sigma = Math.max(p.smooth, Math.abs(p.shift) / 2, MIN_SIGMA);
      v = gaussianBlur(B, w, h, sigma);
      const width = Math.max(0.3, p.smooth > 0 ? (p.edgeWidth || SMOOTH_EDGE_WIDTH) : (p.shiftEdgeWidth || SHIFT_EDGE_WIDTH));
      const d = p.shift;
      for (let i = 0; i < v.length; i++) {
        const x = -sigma * probit(v[i]); // Abstand nach außen
        v[i] = clamp01(0.5 + (d - x) / width);
      }
    } else {
      v = Float32Array.from(B);
    }

    if (p.feather > 0) v = gaussianBlur(v, w, h, p.feather);

    if (p.contrast > 0) {
      const k = Math.min(0.995, p.contrast / 100);
      const g = 1 / (1 - k);
      for (let i = 0; i < v.length; i++) v[i] = clamp01((v[i] - 0.5) * g + 0.5);
    }
    return v;
  }

  // Gewichtung 0..1: wie stark die Korrektur wirkt. 0 außerhalb der Auswahl,
  // steigt vom Auswahlrand über "t" Pixel nach innen auf 1 an.
  function transitionWeight(S, w, h, t) {
    if (!(t > 0)) return Float32Array.from(S);
    const sigma = Math.max(0.5, t / 2);
    const b = gaussianBlur(S, w, h, sigma);
    const out = new Float32Array(S.length);
    for (let i = 0; i < S.length; i++) {
      const depth = sigma * probit(b[i]); // Abstand nach innen
      let wgt = clamp01(depth / t);
      wgt = wgt * wgt * (3 - 2 * wgt); // weicher Verlauf
      out[i] = wgt * S[i];
    }
    return out;
  }

  function blend(B, P, W) {
    const out = new Float32Array(B.length);
    for (let i = 0; i < B.length; i++) out[i] = B[i] + (P[i] - B[i]) * W[i];
    return out;
  }

  // ---------------------------------------------------------- Skalierung (Entwurf)

  function downsample(src, w, h, s) {
    const ws = Math.ceil(w / s);
    const hs = Math.ceil(h / s);
    const out = new Float32Array(ws * hs);
    for (let ys = 0; ys < hs; ys++) {
      const y0 = ys * s, y1 = Math.min(h, y0 + s);
      for (let xs = 0; xs < ws; xs++) {
        const x0 = xs * s, x1 = Math.min(w, x0 + s);
        let acc = 0, n = 0;
        for (let y = y0; y < y1; y++) {
          const o = y * w;
          for (let x = x0; x < x1; x++) { acc += src[o + x]; n++; }
        }
        out[ys * ws + xs] = acc / n;
      }
    }
    return { data: out, w: ws, h: hs };
  }

  function upsample(src, ws, hs, s, w, h) {
    const out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      let fy = (y + 0.5) / s - 0.5;
      if (fy < 0) fy = 0;
      if (fy > hs - 1) fy = hs - 1;
      const y0 = fy | 0, y1 = Math.min(hs - 1, y0 + 1), ty = fy - y0;
      for (let x = 0; x < w; x++) {
        let fx = (x + 0.5) / s - 0.5;
        if (fx < 0) fx = 0;
        if (fx > ws - 1) fx = ws - 1;
        const x0 = fx | 0, x1 = Math.min(ws - 1, x0 + 1), tx = fx - x0;
        const a = src[y0 * ws + x0] + (src[y0 * ws + x1] - src[y0 * ws + x0]) * tx;
        const b = src[y1 * ws + x0] + (src[y1 * ws + x1] - src[y1 * ws + x0]) * tx;
        out[y * w + x] = a + (b - a) * ty;
      }
    }
    return out;
  }

  // ---------------------------------------------------------- Umwandlung

  function toFloat(arr, maxVal) {
    const out = new Float32Array(arr.length);
    const inv = 1 / maxVal;
    for (let i = 0; i < arr.length; i++) out[i] = arr[i] * inv;
    return out;
  }

  function toInt(arr, maxVal) {
    const out = maxVal > 255 ? new Uint16Array(arr.length) : new Uint8Array(arr.length);
    for (let i = 0; i < arr.length; i++) out[i] = Math.round(clamp01(arr[i]) * maxVal);
    return out;
  }

  return {
    SMOOTH_EDGE_WIDTH,
    SHIFT_EDGE_WIDTH,
    probit,
    gaussianBlur,
    processMask,
    transitionWeight,
    blend,
    downsample,
    upsample,
    toFloat,
    toInt,
  };
})();

if (typeof module !== "undefined" && module.exports) module.exports = MaskMath;
