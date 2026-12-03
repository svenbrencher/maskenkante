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

  // ---------------------------------------------------------- Kantenerkennung

  function gradientMagnitude(M, w, h) {
    const out = new Float32Array(M.length);
    for (let y = 0; y < h; y++) {
      const ym = y > 0 ? y - 1 : 0;
      const yp = y < h - 1 ? y + 1 : h - 1;
      for (let x = 0; x < w; x++) {
        const xm = x > 0 ? x - 1 : 0;
        const xp = x < w - 1 ? x + 1 : w - 1;
        const dx = (M[y * w + xp] - M[y * w + xm]) * 0.5;
        const dy = (M[yp * w + x] - M[ym * w + x]) * 0.5;
        out[y * w + x] = Math.sqrt(dx * dx + dy * dy);
      }
    }
    return out;
  }

  // Quadratischer Maximumfilter (separierbar)
  function maxFilter(src, w, h, r) {
    if (r <= 0) return Float32Array.from(src);
    const tmp = new Float32Array(src.length);
    const out = new Float32Array(src.length);
    for (let y = 0; y < h; y++) {
      const o = y * w;
      for (let x = 0; x < w; x++) {
        let m = 0;
        const x0 = Math.max(0, x - r), x1 = Math.min(w - 1, x + r);
        for (let xx = x0; xx <= x1; xx++) if (src[o + xx] > m) m = src[o + xx];
        tmp[o + x] = m;
      }
    }
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(h - 1, y + r);
      for (let x = 0; x < w; x++) {
        let m = 0;
        for (let yy = y0; yy <= y1; yy++) if (tmp[yy * w + x] > m) m = tmp[yy * w + x];
        out[y * w + x] = m;
      }
    }
    return out;
  }

  function smoothstep(a, b, x) {
    const t = clamp01((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  }

  /*
   * Findet Kanten, die hart sein sollten (Haut, Kleidung), und lässt Haare aus.
   * Liefert eine weiche Auswahl 0..1 entlang dieser Kanten (beidseitig).
   *
   * Zwei Messgrößen je Ort, beide so normiert, dass eine einzelne gerade Kante ~1 ergibt:
   *  - C "Kantendichte": weichgezeichneter Gradientenbetrag · σ√2π.
   *    Eine Kontur -> ~1, viele Haarsträhnen nebeneinander -> deutlich mehr.
   *  - P "Halbtransparenz": weichgezeichnetes 4·m·(1−m) · σ√2π ≈ Breite der
   *    halbtransparenten Zone in Pixeln. Harte Kante schmal, Haare breit.
   * Jeweils das lokale Maximum entscheidet, damit Haare auch ihre Nachbarschaft sperren.
   *
   * opts: { tolerance 0..100 (höher = mehr wird als hart akzeptiert), scale (Verkleinerungsfaktor
   *         der Analyse gegenüber dem Original), sigma (Analyse-Radius in Analyse-Pixeln) }
   */
  function detectHardEdges(M, w, h, opts) {
    const o = opts || {};
    const tol = o.tolerance === undefined ? 50 : o.tolerance;
    const k = o.scale || 1;
    const sigma = o.sigma || 4;
    const f = 0.6 + (0.8 * tol) / 100; // Toleranz-Faktor 0.6..1.4
    const norm = sigma * Math.sqrt(2 * Math.PI);
    const n = M.length;

    const C = gaussianBlur(gradientMagnitude(M, w, h), w, h, sigma);
    const P0 = new Float32Array(n);
    for (let i = 0; i < n; i++) P0[i] = 4 * M[i] * (1 - M[i]);
    const P = gaussianBlur(P0, w, h, sigma);
    for (let i = 0; i < n; i++) {
      C[i] *= norm;
      P[i] *= norm;
    }

    // Füllgrad der Umgebung: echte Kante trennt voll von leer (~0.5),
    // eine einzelne dünne Strähne liegt in fast leerer Umgebung
    const B = gaussianBlur(M, w, h, 2 * sigma);

    const r = Math.ceil(2.5 * sigma);
    const Cpk = maxFilter(C, w, h, r);
    const Ppk = maxFilter(P, w, h, r);

    // Schwellen (bei Toleranz 50)
    const cLo = 1.45 * f, cHi = 2.1 * f;
    // Halbtransparenz in Original-Pixeln gedacht, nach unten durch die Analyse-Auflösung begrenzt
    const pLo = Math.max(1.1, 3 / k) * f;
    const pHi = pLo + Math.max(1.0, 4 / k) * f;

    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const band = smoothstep(0.12, 0.3, C[i]) * smoothstep(0.04, 0.15, Math.min(B[i], 1 - B[i]));
      if (band === 0) continue;
      const hair = Math.max(smoothstep(cLo, cHi, Cpk[i]), smoothstep(pLo, pHi, Ppk[i]));
      out[i] = band * (1 - hair);
    }
    return gaussianBlur(out, w, h, 1);
  }

  // ---------------------------------------------------------- Kantenfarbe bereinigen

  function minFilter(src, w, h, r) {
    const inv = new Float32Array(src.length);
    for (let i = 0; i < src.length; i++) inv[i] = 1 - src[i];
    const m = maxFilter(inv, w, h, r);
    for (let i = 0; i < m.length; i++) m[i] = 1 - m[i];
    return m;
  }

  /*
   * Gewichte der "sicheren" Farben: Pixel, die voll in der Maske liegen
   * (und deckend sind), mit etwas Abstand zur Kante, weil auch voll maskierte
   * Pixel direkt an der Kante oft noch Hintergrundfarbe enthalten.
   * M: Maske 0..1, A: Ebenen-Deckkraft 0..1 oder null, inset in Pixeln.
   */
  function colorSourceWeights(M, A, w, h, inset) {
    const n = M.length;
    const wt = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      wt[i] = smoothstep(0.94, 0.995, M[i]) * (A ? smoothstep(0.94, 0.995, A[i]) : 1);
    }
    return inset > 0 ? minFilter(wt, w, h, Math.max(1, Math.round(inset))) : wt;
  }

  /*
   * Setzt die Farben aus den sicheren Bereichen nach außen fort
   * (normierte Faltung auf mehreren Skalen, grob -> fein).
   * channels: [R, G, B] Float32 0..1. Liefert [R, G, B].
   */
  function extrapolateColors(channels, wt, w, h, sigmas) {
    const n = wt.length;
    const out = channels.map(() => new Float32Array(n));
    const weighted = channels.map((c) => {
      const a = new Float32Array(n);
      for (let i = 0; i < n; i++) a[i] = c[i] * wt[i];
      return a;
    });
    for (let s = sigmas.length - 1; s >= 0; s--) {
      const sig = sigmas[s];
      const den = gaussianBlur(wt, w, h, sig);
      const nums = weighted.map((a) => gaussianBlur(a, w, h, sig));
      const coarsest = s === sigmas.length - 1;
      for (let i = 0; i < n; i++) {
        const d = den[i];
        if (d <= 1e-6) continue;
        const t = coarsest ? 1 : clamp01(d / 0.15);
        if (t === 0) continue;
        for (let c = 0; c < out.length; c++) {
          const v = nums[c][i] / d;
          out[c][i] += (v - out[c][i]) * t;
        }
      }
    }
    return out;
  }

  /*
   * Deckkraft der Farbkorrektur: 1 an der Kante und in allen halbtransparenten
   * Bereichen (Haare), läuft über "width" Pixel ins Innere aus, 0 im Hintergrund.
   */
  function colorBand(M, w, h, width) {
    const wd = Math.max(0.5, width);
    const sig = Math.max(0.6, wd / 2);
    const b = gaussianBlur(M, w, h, sig);
    const out = new Float32Array(M.length);
    for (let i = 0; i < M.length; i++) {
      if (M[i] <= 0.001) continue;
      const depth = sig * probit(b[i]); // > 0 innen
      out[i] = depth <= 0 ? 1 : 1 - smoothstep(0, wd, depth);
    }
    return maxFilter(out, w, h, 1);
  }

  /*
   * Rechnet von Photoshop gelieferte Kanäle (Größe iw×ih, deckt den Dokumentbereich sb ab)
   * bilinear auf ein Raster gw×gh um, das das ganze Dokument docW×docH abdeckt.
   * Photoshop liefert bei verkleinerten Abfragen oft eine andere Größe als angefragt
   * (nächste Stufe der Bildpyramide), daher immer über Dokumentkoordinaten gehen.
   * fill: Wert außerhalb von sb, oder null = Randwert fortsetzen.
   */
  function resampleToGrid(chans, iw, ih, sb, docW, docH, gw, gh, fill) {
    const b = sb || { left: 0, top: 0, right: docW, bottom: docH };
    const kx = iw / (b.right - b.left), ky = ih / (b.bottom - b.top); // Bildpixel je Dokumentpixel
    const gsx = docW / gw, gsy = docH / gh;                            // Dokumentpixel je Rasterpixel
    if (iw === gw && ih === gh && b.left === 0 && b.top === 0 && b.right === docW && b.bottom === docH) {
      return chans;
    }
    return chans.map((src) => {
      const out = new Float32Array(gw * gh);
      for (let gy = 0; gy < gh; gy++) {
        const Y = (gy + 0.5) * gsy;
        let fy = (Y - b.top) * ky - 0.5;
        const outY = Y < b.top || Y >= b.bottom;
        fy = fy < 0 ? 0 : fy > ih - 1 ? ih - 1 : fy;
        const y0 = fy | 0, y1 = Math.min(ih - 1, y0 + 1), ty = fy - y0;
        for (let gx = 0; gx < gw; gx++) {
          const X = (gx + 0.5) * gsx;
          if (fill !== null && (outY || X < b.left || X >= b.right)) {
            out[gy * gw + gx] = fill;
            continue;
          }
          let fx = (X - b.left) * kx - 0.5;
          fx = fx < 0 ? 0 : fx > iw - 1 ? iw - 1 : fx;
          const x0 = fx | 0, x1 = Math.min(iw - 1, x0 + 1), tx = fx - x0;
          const a = src[y0 * iw + x0] + (src[y0 * iw + x1] - src[y0 * iw + x0]) * tx;
          const c = src[y1 * iw + x0] + (src[y1 * iw + x1] - src[y1 * iw + x0]) * tx;
          out[gy * gw + gx] = a + (c - a) * ty;
        }
      }
      return out;
    });
  }

  // Bilinear auf Originalgröße (Bereich rect) skalieren, RGBA verschachtelt
  function upsampleRGBA(chs, alpha, w, h, sx, sy, rect, maxVal) {
    const rw = rect.right - rect.left;
    const rh = rect.bottom - rect.top;
    const out = maxVal > 255 ? new Uint16Array(rw * rh * 4) : new Uint8Array(rw * rh * 4);
    const src = [chs[0], chs[1], chs[2], alpha];
    for (let j = 0; j < rh; j++) {
      let fy = (rect.top + j + 0.5) / sy - 0.5;
      fy = fy < 0 ? 0 : fy > h - 1 ? h - 1 : fy;
      const y0 = fy | 0, y1 = Math.min(h - 1, y0 + 1), ty = fy - y0;
      for (let i = 0; i < rw; i++) {
        let fx = (rect.left + i + 0.5) / sx - 0.5;
        fx = fx < 0 ? 0 : fx > w - 1 ? w - 1 : fx;
        const x0 = fx | 0, x1 = Math.min(w - 1, x0 + 1), tx = fx - x0;
        const i00 = y0 * w + x0, i01 = y0 * w + x1, i10 = y1 * w + x0, i11 = y1 * w + x1;
        const o = (j * rw + i) * 4;
        for (let c = 0; c < 4; c++) {
          const s = src[c];
          const a = s[i00] + (s[i01] - s[i00]) * tx;
          const b = s[i10] + (s[i11] - s[i10]) * tx;
          out[o + c] = Math.round(clamp01(a + (b - a) * ty) * maxVal);
        }
      }
    }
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

  // Bereich (Original-Koordinaten), in dem src > thr ist; null wenn leer
  function boundsAbove(src, w, h, sx, sy, thr, pad, fullW, fullH) {
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (src[y * w + x] > thr) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    }
    if (x1 < 0) return null;
    return {
      left: Math.max(0, Math.floor((x0 - 1) * sx) - pad),
      top: Math.max(0, Math.floor((y0 - 1) * sy) - pad),
      right: Math.min(fullW, Math.ceil((x1 + 2) * sx) + pad),
      bottom: Math.min(fullH, Math.ceil((y1 + 2) * sy) + pad),
    };
  }

  // Skaliert src (w×h, Faktor sx/sy) bilinear auf den Bereich rect in Originalgröße, als 8 Bit
  function upsampleRegionToUint8(src, w, h, sx, sy, rect) {
    const rw = rect.right - rect.left;
    const rh = rect.bottom - rect.top;
    const out = new Uint8Array(rw * rh);
    for (let j = 0; j < rh; j++) {
      let fy = (rect.top + j + 0.5) / sy - 0.5;
      fy = fy < 0 ? 0 : fy > h - 1 ? h - 1 : fy;
      const y0 = fy | 0, y1 = Math.min(h - 1, y0 + 1), ty = fy - y0;
      for (let i = 0; i < rw; i++) {
        let fx = (rect.left + i + 0.5) / sx - 0.5;
        fx = fx < 0 ? 0 : fx > w - 1 ? w - 1 : fx;
        const x0 = fx | 0, x1 = Math.min(w - 1, x0 + 1), tx = fx - x0;
        const a = src[y0 * w + x0] + (src[y0 * w + x1] - src[y0 * w + x0]) * tx;
        const b = src[y1 * w + x0] + (src[y1 * w + x1] - src[y1 * w + x0]) * tx;
        out[j * rw + i] = Math.round(clamp01(a + (b - a) * ty) * 255);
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
    detectHardEdges,
    colorSourceWeights,
    extrapolateColors,
    colorBand,
    upsampleRGBA,
    resampleToGrid,
    boundsAbove,
    upsampleRegionToUint8,
    downsample,
    upsample,
    toFloat,
    toInt,
  };
})();

if (typeof module !== "undefined" && module.exports) module.exports = MaskMath;
