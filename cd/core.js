function makeCore() {
  // ---------- FFT ----------
  function FFT(n) {
    const cos = new Float32Array(n / 2), sin = new Float32Array(n / 2), rev = new Uint32Array(n);
    for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = Math.sin(2 * Math.PI * i / n); }
    const bits = Math.log2(n);
    for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) if (i >> b & 1) r |= 1 << (bits - 1 - b); rev[i] = r; }
    return (re, im) => {
      for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
      for (let s = 2; s <= n; s <<= 1) {
        const h = s >> 1, st = n / s;
        for (let i = 0; i < n; i += s) for (let k = 0; k < h; k++) {
          const c = cos[k * st], d = -sin[k * st], a = i + k, b = a + h;
          const xr = re[b] * c - im[b] * d, xi = re[b] * d + im[b] * c;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        }
      }
    };
  }
  const hann = n => Float32Array.from({ length: n }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / n));
  const quantile = (arr, q) => { const a = Float32Array.from(arr).sort(); return a.length ? a[Math.min(a.length - 1, Math.floor(q * a.length))] : 0; };
  const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

  // ---------- Analysis: mid (and optional side) at 22050 Hz -> song ----------
  function analyze(mid, side, sr, progress = () => {}) {
    const HOP = 512, N = 4096, dt = HOP / sr, dur = mid.length / sr;
    const F = Math.max(1, Math.floor(mid.length / HOP)), fps = 1 / dt;
    const fft = FFT(N), win = hann(N), re = new Float32Array(N), im = new Float32Array(N);
    const K = Math.ceil(5000 * N / sr), M = new Float32Array(K + 2), S = new Float32Array(K + 2);

    // Spectral peaks per frame; mid and side share one complex FFT
    const pkF = [], pkA = [], pkC = [], level = new Float32Array(F);
    let tuneX = 0, tuneY = 0;
    for (let f = 0; f < F; f++) {
      const o = f * HOP - N / 2;
      for (let i = 0; i < N; i++) { const j = o + i, ok = j >= 0 && j < mid.length; re[i] = ok ? mid[j] * win[i] : 0; im[i] = ok && side ? side[j] * win[i] : 0; }
      fft(re, im);
      let e = 0;
      for (let k = 1; k <= K + 1; k++) {
        const a = re[k], b = im[k], c = re[N - k], d = im[N - k];
        M[k] = Math.hypot(a + c, b - d) / N * 2; S[k] = Math.hypot(b + d, c - a) / N * 2; e += M[k] * M[k];
      }
      level[f] = Math.sqrt(e);
      const ff = [], aa = [], cc = [];
      let mx = 0; for (let k = 5; k < K; k++) if (M[k] > mx) mx = M[k];
      const floor = Math.max(mx * .012, 1e-5);
      for (let k = 6; k < K; k++) if (M[k] > floor && M[k] > M[k - 1] && M[k] >= M[k + 1]) {
        const l = Math.log(M[k - 1] + 1e-9), c = Math.log(M[k]), r = Math.log(M[k + 1] + 1e-9);
        const p = .5 * (l - r) / (l - 2 * c + r || -1), hz = (k + p) * sr / N;
        const m = 69 + 12 * Math.log2(hz / 440);
        ff.push(m); aa.push(M[k]); cc.push(Math.max(.15, 1 - S[k] / M[k]));
        if (hz > 200 && hz < 2500) { tuneX += M[k] * Math.cos(2 * Math.PI * m); tuneY += M[k] * Math.sin(2 * Math.PI * m); }
      }
      pkF.push(ff); pkA.push(aa); pkC.push(cc);
      if (f % 200 === 0) progress(.4 * f / F, '소리를 쪼개는 중');
    }
    const tune = Math.atan2(tuneY, tuneX) / (2 * Math.PI);
    const ref = quantile(level, .95) || 1e-6;

    // Pitch salience by harmonic summation (3 bins per semitone, folded to semitones)
    const H = [0, 12, 19.02, 24, 27.86, 31.02, 33.69, 36];
    const salience = (lo, n, opt) => {
      const out = new Float32Array(F * n), fine = new Float32Array(n * 3 + 6);
      for (let f = 0; f < F; f++) {
        fine.fill(0);
        const P = pkF[f], A = pkA[f], C = pkC[f];
        for (let i = 0; i < P.length; i++) {
          const m = P[i] - tune; if (m > opt.max) break;
          let a = Math.pow(A[i] / ref, opt.pow);
          if (opt.center) a *= C[i];
          a *= opt.weight(m);
          for (let h = 0; h < opt.harm; h++) {
            const x = (m - H[h] - lo) * 3 + 1, c = Math.round(x);
            if (c < -1) break;
            for (let b = c - 2; b <= c + 2; b++) if (b >= 0 && b < n * 3) {
              const d = Math.abs(b - x) / 2.4; if (d < 1) { const w = Math.cos(d * Math.PI / 2); fine[b] += a * opt.decay ** h * w * w; }
            }
          }
        }
        for (let s = 0; s < n; s++) out[f * n + s] = Math.max(fine[s * 3 + 1], .9 * fine[s * 3], .9 * fine[s * 3 + 2]);
      }
      return out;
    };
    // Path through salience: which pitch (or silence) sounds in every frame
    const track = (sal, n, { change, gate, bias, jump }) => {
      const T = n + 1, cost = new Float32Array(T), next = new Float32Array(T), back = new Uint8Array(F * T);
      const tops = new Float32Array(F);
      for (let f = 0; f < F; f++) { let m = 0; for (let s = 0; s < n; s++) m = Math.max(m, sal[f * n + s]); tops[f] = m; }
      const g = quantile(tops, .8) || 1e-9;
      for (let f = 0; f < F; f++) {
        // running local loudness so quiet sections are still followed
        const norm = .55 * tops[f] + .45 * g;
        let bi = 0; for (let s = 1; s < T; s++) if (cost[s] > cost[bi]) bi = s;
        for (let s = 0; s < T; s++) {
          let best = cost[s], from = s;
          if (s === n) { const c = cost[bi] - change * .6; if (c > best) { best = c; from = bi; } }
          else {
            const q = cost[n] - change * .6; if (q > best) { best = q; from = n; }
            for (let p = 0; p < n; p++) { const c = cost[p] - change - jump * Math.min(12, Math.abs(p - s)); if (c > best) { best = c; from = p; } }
          }
          next[s] = best + (s === n ? gate : sal[f * n + s] / norm * bias[s]); back[f * T + s] = from;
        }
        let m = -1e9; for (let s = 0; s < T; s++) m = Math.max(m, next[s]);
        for (let s = 0; s < T; s++) cost[s] = next[s] - m;
      }
      const path = new Int16Array(F); let s = 0; for (let i = 1; i < T; i++) if (cost[i] > cost[s]) s = i;
      for (let f = F - 1; f >= 0; f--) { path[f] = s === n ? -1 : s; s = back[f * T + s]; }
      return path;
    };

    // ---------- Onsets, tempo, beats ----------
    progress(.42, '박자를 찾는 중');
    const n2 = 1024, h2 = 256, F2 = Math.max(1, Math.floor(mid.length / h2)), fps2 = sr / h2;
    const fft2 = FFT(n2), w2 = hann(n2), r2 = new Float32Array(n2), i2 = new Float32Array(n2);
    const hz2 = sr / n2, B = [[1, 6], [8, 24], [70, 230], [330, 505]]; // kick, snare body, snare noise, hat
    const flux = B.map(() => new Float32Array(F2)), all = new Float32Array(F2), prev = new Float32Array(n2 / 2), prev2 = new Float32Array(n2 / 2);
    for (let f = 0; f < F2; f++) {
      const o = f * h2 - n2 / 2;
      for (let i = 0; i < n2; i++) { const j = o + i; r2[i] = j >= 0 && j < mid.length ? mid[j] * w2[i] : 0; i2[i] = 0; }
      fft2(r2, i2);
      for (let k = 1; k < n2 / 2; k++) {
        const v = Math.log1p(60 * Math.hypot(r2[k], i2[k]) / ref / n2), d = v - Math.min(9, Math.max(prev[k], prev2[k]));
        if (d > 0) { all[f] += d; for (let b = 0; b < 4; b++) if (k >= B[b][0] && k < B[b][1]) flux[b][f] += d / (B[b][1] - B[b][0]); }
        prev2[k] = prev[k]; prev[k] = v;
      }
      if (f % 800 === 0) progress(.42 + .15 * f / F2, '박자를 찾는 중');
    }
    const env = new Float32Array(F2);
    { let mean = 0; const W = 43; let sum = 0; for (let f = 0; f < F2; f++) { sum += all[f]; if (f >= W) sum -= all[f - W]; mean = sum / Math.min(f + 1, W); env[f] = Math.max(0, all[f] - mean); } }
    const sd = Math.sqrt(env.reduce((a, b) => a + b * b, 0) / F2) || 1; for (let f = 0; f < F2; f++) env[f] /= sd;
    let bestLag = Math.round(fps2 * .5), bestV = -1; const ac = [];
    const maxLag = Math.min(F2 - 1, Math.ceil(fps2 * 2.2));
    for (let L = 10; L <= maxLag; L++) { let s = 0; for (let f = L; f < F2; f++) s += env[f] * env[f - L]; ac[L] = s / (F2 - L); }
    for (let L = Math.round(fps2 * 60 / 200); L <= Math.min(maxLag, fps2 * 60 / 55); L++) {
      const pr = Math.exp(-.5 * (Math.log2(60 * fps2 / L / 118) / .75) ** 2);
      const v = ((ac[L] || 0) + .5 * (ac[2 * L] || 0)) * pr; if (v > bestV) { bestV = v; bestLag = L; }
    }
    if (60 * fps2 / bestLag < 76) bestLag = Math.round(bestLag / 2);
    // dynamic-programming beat tracker; follows small tempo drift
    const beats = [];
    {
      const sc = new Float32Array(F2), from = new Int32Array(F2).fill(-1);
      for (let f = 0; f < F2; f++) {
        let b = 0, bi = -1;
        for (let p = f - Math.round(bestLag * 1.8); p <= f - Math.round(bestLag * .55); p++) if (p >= 0) { const v = sc[p] - 60 * Math.log((f - p) / bestLag) ** 2; if (v > b) { b = v; bi = p; } }
        sc[f] = env[f] + b; from[f] = bi;
      }
      let e = F2 - 1; for (let f = Math.max(0, F2 - Math.round(bestLag * 1.2)); f < F2; f++) if (sc[f] > sc[e]) e = f;
      for (; e >= 0; e = from[e]) beats.unshift(e / fps2);
      const per = beats.length > 3 ? (beats[beats.length - 1] - beats[0]) / (beats.length - 1) : bestLag / fps2;
      if (!beats.length) beats.push(0);
      while (beats[0] - per > -per * .5) beats.unshift(beats[0] - per);
      while (beats[beats.length - 1] < dur) beats.push(beats[beats.length - 1] + per);
      var beatLen = per;
    }
    const grid = []; for (let i = 0; i + 1 < beats.length; i++) for (let q = 0; q < 4; q++) grid.push(beats[i] + (beats[i + 1] - beats[i]) * q / 4);
    const snap = (t, tol) => { let a = 0, b = grid.length - 1; while (a < b) { const c = a + b >> 1; if (grid[c] < t) a = c + 1; else b = c; } let g = grid[a]; if (a && Math.abs(grid[a - 1] - t) < Math.abs(g - t)) g = grid[a - 1]; return Math.abs(g - t) <= tol ? Math.max(0, g) : t; };

    // ---------- Chords and key ----------
    progress(.58, '화음을 읽는 중');
    const nb = beats.length - 1, chroma = new Float32Array(nb * 12), beatLv = new Float32Array(nb), total = new Float32Array(12);
    for (let b = 0; b < nb; b++) {
      const f0 = Math.max(0, Math.round(beats[b] * fps)), f1 = Math.min(F, Math.round(beats[b + 1] * fps));
      for (let f = f0; f < f1; f++) {
        const P = pkF[f], A = pkA[f];
        for (let i = 0; i < P.length; i++) { const m = P[i] - tune; if (m < 40 || m > 88) continue; const r = Math.round(m), off = Math.abs(m - r); chroma[b * 12 + (r % 12)] += Math.sqrt(A[i] / ref) * (1 - off) * (m > 76 ? .5 : 1); }
        beatLv[b] += level[f] / Math.max(1, f1 - f0);
      }
      let s = 0; for (let c = 0; c < 12; c++) s += chroma[b * 12 + c] ** 2; s = Math.sqrt(s) || 1;
      for (let c = 0; c < 12; c++) { chroma[b * 12 + c] /= s; total[c] += chroma[b * 12 + c] * Math.min(1, beatLv[b] / ref); }
    }
    const MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], MIN = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
    const corr = (x, y) => { const mx = x.reduce((a, b) => a + b) / 12, my = y.reduce((a, b) => a + b) / 12; let a = 0, b = 0, c = 0; for (let i = 0; i < 12; i++) { a += (x[i] - mx) * (y[i] - my); b += (x[i] - mx) ** 2; c += (y[i] - my) ** 2; } return a / Math.sqrt(b * c || 1); };
    let key = 0, minor = false, kb = -9; const tot = [...total];
    for (let k = 0; k < 12; k++) for (const [pf, mn] of [[MAJ, false], [MIN, true]]) { const v = corr(tot, pf.map((_, i) => pf[(i - k + 12) % 12])); if (v > kb) { kb = v; key = k; minor = mn; } }
    const scale = new Set((minor ? [0, 2, 3, 5, 7, 8, 10, 11] : [0, 2, 4, 5, 7, 9, 11]).map(x => (x + key) % 12));
    const chordOf = [];
    {
      const SH = [[0, 4, 7], [0, 3, 7]], st = []; for (let q = 0; q < 2; q++) for (let r = 0; r < 12; r++) st.push(SH[q].map(x => (x + r) % 12));
      const fit = st.map(c => c.every(x => scale.has(x)) ? .06 : 0);
      let c0 = new Float32Array(24); const bk = [];
      for (let b = 0; b < nb; b++) {
        const c1 = new Float32Array(24), k = new Uint8Array(24); let m = 0; for (let s = 1; s < 24; s++) if (c0[s] > c0[m]) m = s;
        for (let s = 0; s < 24; s++) { const stay = c0[s] >= c0[m] - .22; k[s] = stay ? s : m; let e = fit[s]; for (const x of st[s]) e += chroma[b * 12 + x] / 1.732; c1[s] = (stay ? c0[s] : c0[m] - .22) + e; }
        bk.push(k); c0 = c1;
      }
      let s = 0; for (let i = 1; i < 24; i++) if (c0[i] > c0[s]) s = i;
      for (let b = nb - 1; b >= 0; b--) { chordOf[b] = s; s = bk[b][s]; }
    }
    const vol = (x, r) => Math.max(.3, Math.min(1, Math.sqrt(x / (r || 1))));
    const chords = [];
    for (let b = 0; b < nb; b++) {
      if (beatLv[b] < ref * .05) continue;
      const t = Math.max(0, beats[b]), e = Math.min(dur, beats[b + 1]), root = chordOf[b] % 12, mn = chordOf[b] > 11, v = vol(beatLv[b], ref), L = chords[chords.length - 1];
      if (e <= t) continue;
      if (L && L.r === root && L.mn === mn && Math.abs(L.t + L.d - t) < .01 && L.n < 4) { L.d = e - L.t; L.v = Math.max(L.v, v); L.n++; continue; }
      const base = 55 + (root + 12 - 7) % 12, third = base + (mn ? 3 : 4), fifth = base + 7;
      chords.push({ t, d: e - t, r: root, mn, m: [base, third, fifth].map(x => x > 67 ? x - 12 : x).sort((a, b) => a - b), v, n: 1 });
    }

    // ---------- Bass ----------
    progress(.64, '베이스를 따는 중');
    const bLo = 28, bN = 25, bs = salience(bLo, bN, { max: 74, pow: .7, harm: 4, decay: .75, weight: m => m < 58 ? 1 : .45 });
    const bias = new Float32Array(bN).fill(1); for (let s = 0; s < bN; s++) if (!scale.has((bLo + s) % 12)) bias[s] = .88;
    for (let f = 0; f < F; f++) { // lean toward the notes of the current chord
      let b = 0; const t = f * dt; b = Math.max(0, Math.min(nb - 1, Math.floor((t - beats[0]) / beatLen))); while (b > 0 && beats[b] > t) b--; while (b < nb - 1 && beats[b + 1] <= t) b++;
      const r = chordOf[b] % 12; for (let s = 0; s < bN; s++) { const p = (bLo + s) % 12; if (p === r) bs[f * bN + s] *= 1.15; }
    }
    const toNotes = (path, sal, n, lo, minD, tol, re) => {
      const out = [];
      const tops = []; for (let f = 0; f < F; f++) if (path[f] >= 0) tops.push(sal[f * n + path[f]]); const top = quantile(tops, .9) || 1;
      for (let f = 0; f < F;) {
        const p = path[f]; if (p < 0) { f++; continue; }
        let g = f + 1, low = sal[f * n + p], from = f; const seg = [];
        for (; g < F && path[g] === p; g++) { // a dip followed by a rise is the same key struck again
          const v = sal[g * n + p], back = sal[Math.max(from, g - 3) * n + p];
          if ((g - from) * dt > .11 && v > back * re && v > top * .3) { seg.push([from, g - 1]); from = g - 1; }
        }
        seg.push([from, g]);
        for (const [a, b] of seg) { let v = 0; for (let i = a; i < b; i++) v = Math.max(v, sal[i * n + p]); if ((b - a) * dt >= minD) out.push({ t: a * dt, d: (b - a) * dt, m: lo + p, v: vol(v, top) }); }
        f = g;
      }
      for (const x of out) { const e = x.t + x.d; x.t = snap(x.t, tol); x.d = Math.max(.05, snap(e, tol) - x.t); }
      for (let i = 0; i + 1 < out.length; i++) { const a = out[i], gap = out[i + 1].t - a.t - a.d; if (gap < .07) a.d = Math.max(.04, out[i + 1].t - a.t); }
      return out;
    };
    const bass = toNotes(track(bs, bN, { change: 1.6, gate: .42, bias, jump: .02 }), bs, bN, bLo, .08, Math.min(.06, beatLen / 9), 1.7);

    // ---------- Melody ----------
    progress(.74, '멜로디를 따는 중');
    const mLo = 52, mN = 42, ms = salience(mLo, mN, { max: 109, pow: .62, harm: 8, decay: .8, center: !!side, weight: m => 1 / (1 + Math.exp((57 - m) / 3)) });
    progress(.86, '멜로디를 따는 중');
    const mb = new Float32Array(mN); for (let s = 0; s < mN; s++) mb[s] = (scale.has((mLo + s) % 12) ? 1 : .93) * (1 - .00045 * Math.max(0, Math.abs(mLo + s - 69) - 5) ** 2);
    const melody = toNotes(track(ms, mN, { change: 1.5, gate: .5, bias: mb, jump: .035 }), ms, mN, mLo, .07, Math.min(.05, beatLen / 10), 1.55);

    // ---------- Drums ----------
    progress(.94, '드럼을 따는 중');
    const pick = (x, k, frac, gap) => {
      const hi = quantile(x, .99) || 1e-9, out = []; let last = -99;
      for (let f = 2; f < F2 - 2; f++) {
        if (x[f] < x[f - 1] || x[f] < x[f + 1] || x[f] < x[f - 2] || x[f] < x[f + 2]) continue;
        let s = 0, c = 0; for (let j = Math.max(0, f - 16); j < Math.min(F2, f + 16); j++) { s += x[j]; c++; }
        if (x[f] > k * s / c && x[f] > hi * frac && x[f] > .02 && f - last > gap * fps2) { out.push({ f, v: Math.min(1, x[f] / hi) }); last = f; }
      }
      return out;
    };
    const drums = [], hit = (a, f) => a.find(x => Math.abs(x.f - f) <= 3);
    let sn = pick(Float32Array.from(flux[2], (v, i) => Math.sqrt(v * Math.max(flux[1][i], flux[1][i - 1] || 0, flux[1][i + 1] || 0))), 2.2, .35, .12);
    let kk = pick(flux[0], 2.2, .35, .11);
    const hh = pick(flux[3], 1.7, .12, .07);
    // a kick has a click and a snare has a thump: where both fire, the stronger one wins
    const k0 = kk, s0 = sn;
    kk = k0.filter(x => { const y = hit(s0, x.f); return !y || x.v >= y.v * .92; });
    sn = s0.filter(x => { const y = hit(k0, x.f); return !y || x.v >= y.v * .92; });
    const put = (a, k) => { for (const x of a) drums.push({ t: snap(x.f / fps2, Math.min(.045, beatLen / 10)), k, v: .55 + .45 * x.v }); };
    put(kk, 'k'); put(sn, 's'); put(hh.filter(x => !hit(sn, x.f)), 'h');
    drums.sort((a, b) => a.t - b.t);
    progress(1, '완성');
    return { tune, dur, bpm: Math.round(60 / beatLen), key: NAMES[key] + (minor ? ' 단조' : ' 장조'), beat: beatLen, melody, bass, chords, drums };
  }

  // ---------- Exact engine: explain every moment of the source as a sum of chip waves ----------
  // Each frame's spectrum is solved as a non-negative mix of real chip notes (soft triangle + bright pulse
  // for each semitone), so replaying that mix gives back nearly the same spectrum. Noise fills in the rest.
  const LO = 28, NOTES = 74, WAVES = 2, NB = [[250, 1200], [1200, 3000], [3000, 6000], [6000, 10500]];
  const harmonics = (w, n) => w === 'tri' ? (n % 2 ? .81 / (n * n) : 0) : w === 'saw' ? .57 / n : 1.27 / n * Math.abs(Math.sin(Math.PI * n * w)) * 1.0;
  function exact(mid, sr, song, progress = () => {}) {
    const HOP = 512, F = Math.max(1, Math.floor(mid.length / HOP)), A = NOTES * WAVES, K = 97 * 3, B0 = LO - 1;
    const specs = [4096, 2048].map(n => ({ n, fft: FFT(n), win: hann(n), re: new Float32Array(n), im: new Float32Array(n), mag: new Float32Array(n / 2 + 1) }));
    const S1 = { n: 1024, fft: FFT(1024), win: hann(1024), re: new Float32Array(1024), im: new Float32Array(1024), mag: new Float32Array(513) };
    const spec = (s, x, c) => { const { n, re, im, win, mag } = s, o = c - n / 2; for (let i = 0; i < n; i++) { const v = x[o + i]; re[i] = v === undefined ? 0 : v * win[i]; im[i] = 0; } s.fft(re, im); for (let k = 0; k <= n / 2; k++) mag[k] = Math.hypot(re[k], im[k]) * 4 / n; };
    const ST = song.tune || 0, map = [];
    for (let b = 0; b < K; b++) { const m = B0 + b / 3 + ST, s = specs[m < 78 ? 0 : 1], c = 440 * 2 ** ((m - 69) / 12) * s.n / sr, h = c * (2 ** (1 / 72) - 1); map.push([m < 78 ? 0 : 1, c, Math.floor(c - h), Math.ceil(c + h)]); }
    const fold = out => { for (let b = 0; b < K; b++) { const [q, c, a, z] = map[b], M = specs[q].mag; if (z >= M.length) { out[b] = 0; continue; } if (z - a <= 2) { const i = Math.floor(c), f = c - i; out[b] = M[i] * (1 - f) + M[i + 1] * f; } else { let v = 0; for (let i = a; i <= z; i++) if (M[i] > v) v = M[i]; out[b] = v; } } };

    // what each chip note looks like through the same lens
    const D = new Float32Array(A * K), x = new Float32Array(4096), row = new Float32Array(K);
    for (let a = 0; a < A; a++) {
      const f = 440 * 2 ** ((LO + (a >> 1) + ST - 69) / 12), w = a & 1 ? .25 : 'tri'; x.fill(0);
      for (let n = 1; n * f < 10500; n++) { const h = harmonics(w, n); if (h > .002) for (let i = 0; i < 4096; i++) x[i] += h * Math.sin(2 * Math.PI * n * f * i / sr + n * n); }
      for (const s of specs) spec(s, x, 2048); fold(row); D.set(row, a * K);
      if (a % 30 === 0) progress(.03 * a / A, '원곡을 정밀하게 듣는 중');
    }
    // observe the song
    const V = new Float32Array(F * K), noise = new Float32Array(F * 4), env = new Float32Array(F * 4), pk = [], EB = [[1, 10], [10, 38], [38, 140], [140, 500]];
    for (let f = 0; f < F; f++) {
      const c = f * HOP; for (const s of specs) spec(s, mid, c); fold(row); spec(S1, mid, c);
      for (let b = 0; b < 4; b++) {
        const a = Math.round(NB[b][0] * 1024 / sr), z = Math.min(511, Math.round(NB[b][1] * 1024 / sr)), q = quantile(S1.mag.subarray(a, z), .3) / .597;
        noise[f * 4 + b] = q * Math.sqrt(1024 / 6) * Math.sqrt((NB[b][1] - NB[b][0]) / (sr / 2)) * (b ? 1 : .6);
        let e = 0; for (let k = EB[b][0]; k < EB[b][1]; k++) e += S1.mag[k] ** 2; env[f * 4 + b] = Math.sqrt(e);
      }
      for (let b = 0; b < K; b++) {
        const hz = 440 * 2 ** ((B0 + b / 3 - 69) / 12); let q = -1; for (let i = 0; i < 4; i++) if (hz >= NB[i][0] && hz < NB[i][1]) q = i;
        const s = q < 0 ? 0 : noise[f * 4 + q] / Math.sqrt((NB[q][1] - NB[q][0]) / (sr / 2)) * Math.sqrt(6 / specs[map[b][0]].n);
        V[f * K + b] = Math.max(0, row[b] - 1.2 * s);
      }
      const M = specs[0].mag, P = []; let mx = 0; for (let k = 6; k < 700; k++) if (M[k] > mx) mx = M[k];
      for (let k = 6; k < 700; k++) if (M[k] > mx * .01 && M[k] > M[k - 1] && M[k] >= M[k + 1]) { const l = Math.log(M[k - 1] + 1e-9), m = Math.log(M[k] + 1e-9), r = Math.log(M[k + 1] + 1e-9); P.push(69 + 12 * Math.log2((k + .5 * (l - r) / (l - 2 * m + r || -1)) * sr / 4096 / 440), M[k]); }
      pk.push(P);
      if (f % 100 === 0) progress(.03 + .37 * f / F, '원곡을 정밀하게 듣는 중');
    }
    // even out loud and quiet registers so high notes matter as much as bass
    const avg = new Float32Array(K); for (let f = 0; f < F; f++) for (let b = 0; b < K; b++) avg[b] += V[f * K + b] / F;
    let am = 0; for (const v of avg) if (v > am) am = v; const wt = avg.map(v => 1 / Math.sqrt(v + am * .03));
    const G = new Float32Array(A * A), DW = new Float32Array(A * K);
    for (let a = 0; a < A; a++) for (let b = 0; b < K; b++) DW[a * K + b] = D[a * K + b] * wt[b];
    for (let a = 0; a < A; a++) for (let c = a; c < A; c++) { let s = 0; for (let b = 0; b < K; b++) s += DW[a * K + b] * DW[c * K + b]; G[a * A + c] = G[c * A + a] = s; }
    const amp = new Float32Array(F * A), bend = new Int8Array(F * NOTES), h = new Float32Array(A), t = new Float32Array(A), d = new Float32Array(A), v = new Float32Array(K);
    let peak = 1e-6;
    for (let f = 0; f < F; f++) {
      let en = 0; for (let b = 0; b < K; b++) { v[b] = V[f * K + b] * wt[b]; en += v[b]; }
      if (en < 1e-5) { h.fill(0); continue; }
      let idx = []; for (let a = 0; a < A; a++) { let s = 0; const o = a * K; for (let b = 0; b < K; b++) s += DW[o + b] * v[b]; t[a] = s; idx.push(a); h[a] = .5 * h[a] + .5 * s / G[a * A + a] * .15 + 1e-7; }
      const iter = n => { for (let r = 0; r < n; r++) { for (const a of idx) { let s = 1e-9; const o = a * A; for (let i = 0; i < idx.length; i++) s += G[o + idx[i]] * h[idx[i]]; d[a] = s; } for (const a of idx) h[a] *= t[a] / d[a]; } };
      iter(5); let mx = 0; for (let a = 0; a < A; a++) if (h[a] > mx) mx = h[a];
      idx = idx.filter(a => h[a] > mx * .012 || (h[a] = 0)); iter(14); idx = idx.filter(a => h[a] > mx * .008 || (h[a] = 0)); iter(14);
      // follow the true pitch (slides, vibrato) of every sounding note
      const P = pk[f], at = {};
      for (let n = 0; n < NOTES; n++) {
        const s = h[2 * n] + h[2 * n + 1]; if (!s) continue; let best = 0, off = 0; const m = LO + n + ST;
        for (let i = 0; i < P.length; i += 2) if (Math.abs(P[i] - m) < .75 && P[i + 1] > best) { best = P[i + 1]; off = P[i] - m; }
        let u = n; const key = best ? Math.round((m + off) * 20) : -n;
        if (best && at[key] !== undefined && at[key] !== n) { const p = at[key]; if (h[2 * p] + h[2 * p + 1] >= s) { u = p; } else { amp[f * A + 2 * n] += amp[f * A + 2 * p]; amp[f * A + 2 * n + 1] += amp[f * A + 2 * p + 1]; amp[f * A + 2 * p] = amp[f * A + 2 * p + 1] = 0; } }
        amp[f * A + 2 * u] += h[2 * n]; amp[f * A + 2 * u + 1] += h[2 * n + 1];
        if (u === n) { at[key] = n; bend[f * NOTES + n] = Math.round(Math.max(-.7, Math.min(.7, off * (m < 42 ? .3 : 1))) * 127); }
      }
      if (f % 100 === 0) progress(.4 + .57 * f / F, '게임기 소리로 맞추는 중');
    }
    // long windows blur attacks; put the punch back with a short-window envelope
    for (let b = 0; b < 4; b++) {
      const g = new Float32Array(F);
      for (let f = 0; f < F; f++) { let s = 0, c = 0; for (let j = -3; j <= 3; j++) { const e = env[(f + j) * 4 + b]; if (f + j < 0 || f + j >= F) continue; const w = Math.cos(j * Math.PI / 8) ** 4; s += w * e * e; c += w; } g[f] = Math.max(.25, Math.min(1.8, env[f * 4 + b] / (Math.sqrt(s / c) + 1e-6))); }
      for (let n = 0; n < NOTES; n++) { const hz = 440 * 2 ** ((LO + n - 69) / 12), q = hz < 200 ? 0 : hz < 800 ? 1 : 2; for (let k = 0; k < 2; k++) if ((q === b)) for (let f = 0; f < F; f++) amp[f * A + 2 * n + k] *= g[f]; }
    }
    for (let i = 0; i < amp.length; i++) if (amp[i] > peak) peak = amp[i];
    // 2 dB volume steps, like the volume tables in sound chips
    const lv = new Uint8Array(amp.length), floor = peak * 1e-3; for (let i = 0; i < amp.length; i++) lv[i] = amp[i] <= floor ? 0 : Math.max(0, 31 + Math.round(10 * Math.log10(amp[i] / peak)));
    // which part each note belongs to
    const part = new Uint8Array(F * NOTES).fill(1); let mi = 0;
    for (let f = 0; f < F; f++) { const s = f * HOP / sr; while (mi < song.melody.length && song.melody[mi].t + song.melody[mi].d < s) mi++; const y = song.melody[mi]; for (let n = 0; n < NOTES; n++) if (LO + n < 48) part[f * NOTES + n] = 2; if (y && y.t <= s) for (let j = -1; j <= 1; j++) part[f * NOTES + y.m - LO + j] = 0; }
    // set the loudness from a quick trial run
    const X = { F, dt: HOP / sr, peak, lv, bend, part, noise, tune: ST, gain: 1 }, p = { on: true, v: .9, w: 'auto' }, y = Synth({ ...song, exact: X }, sr), z = new Float32Array(8192); let top = .05;
    for (let i = 0; i < mid.length; i += 8192) { y.render(z, 8192, { mel: p, chord: p, bass: p, drum: { on: true, v: .8 }, oct: 0, mix: 0, exact: true, raw: true }); for (const q of z) if (Math.abs(q) > top) top = Math.abs(q); }
    X.gain = Math.min(4, .92 / top); return X;
  }
  const tables = {}, SINE = Float32Array.from({ length: 1024 }, (_, i) => Math.sin(2 * Math.PI * i / 1024));
  const LEVEL = Float32Array.from({ length: 32 }, (_, i) => i ? 10 ** ((i - 31) / 10) : 0);

  // ---------- Synth: four chip channels, rendered block by block ----------
  const BAYER = 15;
  function Synth(song, sr, orig, origSr) {
    const st = {}, hz = m => 440 * 2 ** ((m - 69) / 12);
    let pos = 0;
    const seek = t => {
      pos = Math.round(t * sr);
      for (const k of ['mel', 'echo', 'bass', 'chord']) st[k] = { i: 0, ph: 0, a: 0 };
      st.drum = { i: 0, cur: { k: null, s: null, h: null }, reg: 1, c: 0, out: 1, kp: 0 }; st.crush = { n: 0, v: 0 }; st.hp = { x: 0, y: 0 };
      while (st.drum.i < song.drums.length && song.drums[st.drum.i].t < t) st.drum.i++;
    };
    const X = song.exact, osc = [];
    const table = (n, w) => tables[[n, w, X.tune, sr]] ??= (() => { const f = hz(LO + n + X.tune), T = new Float32Array(1025), top = Math.min(15000, sr * .45); for (let k = 1; k * f < top; k++) { const h = harmonics(w, k); if (h > .001) { const q = Math.round(1024 * (1 + (w === 'tri' ? (k % 4 === 3 ? Math.PI : 0) : w === 'saw' ? 0 : Math.PI / 2 - Math.PI * k * w + (Math.sin(Math.PI * k * w) < 0 ? Math.PI : 0)) / (2 * Math.PI) % 1)); for (let i = 0; i < 1024; i++) T[i] += h * SINE[k * i + q & 1023]; } } T[1024] = T[0]; return T; })();
    // noise bands: one-bit noise through a band filter, scaled to unit loudness
    const bands = X ? NB.map(([a, b]) => { const f = Math.sqrt(a * b), w = 2 * Math.PI * f / sr, q = f / (b - a), al = Math.sin(w) / 2 / q, n = 1 + al, c = { b: al / n, a1: -2 * Math.cos(w) / n, a2: (1 - al) / n, x1: 0, x2: 0, y1: 0, y2: 0, g: 0 }; let e = 0, r = 1; for (let i = 0; i < 20000; i++) { r = r >> 1 | ((r ^ r >> 1) & 1) << 14; const x = r & 1 ? 1 : -1, y = c.b * (x - c.x2) - c.a1 * c.y1 - c.a2 * c.y2; c.x2 = c.x1; c.x1 = x; c.y2 = c.y1; c.y1 = y; e += y * y; } c.k = 1 / Math.sqrt(e / 20000); return c; }) : [];
    let reg = 1;
    const exactRender = (out, n, o) => {
      const A = NOTES * 2, P = [o.mel, o.chord, o.bass], gain = P.map(p => p.on ? p.v / .9 : 0), dr = o.drum.on ? o.drum.v / .8 : 0, ramp = 1 / (.005 * sr);
      out.fill(0, 0, n);
      for (let i = 0; i < n;) {
        const f = Math.floor((pos + i) / sr / X.dt + .5), end = Math.min(n, Math.max(i + 1, Math.ceil((f + .5) * X.dt * sr) - pos)), inside = f < X.F;
        let cut = 1; if (o.max && inside) { const H = new Uint8Array(32); for (let a = 0; a < A; a++) H[X.lv[f * A + a]]++; let c = 0, l = 31; while (l > 1 && c + H[l] <= o.max) c += H[l--]; cut = Math.min(31, l + (l > 1 ? 1 : 0)); }
        for (let a = 0; a < A; a++) {
          const nt = a >> 1, v = inside ? X.lv[f * A + a] : 0, l = v >= cut ? v : 0; let u = osc[a]; if (!l && !u) continue;
          u ??= osc[a] = { p: (a * .37) % 1, g: 0, t: null, w: null };
          const pt = inside ? X.part[f * NOTES + nt] : 1; let w = P[pt].w; if (w === 'auto') w = a & 1 ? .25 : 'tri';
          if (l || !u.t) { if (u.w !== w) { u.w = w; u.t = table(nt, w); } u.d = hz(LO + nt + X.tune + 12 * (pt ? 0 : o.oct) + X.bend[Math.min(f, X.F - 1) * NOTES + nt] / 127) / sr; }
          const to = LEVEL[l] * X.peak * gain[pt], T = u.t, d = u.d; let g = u.g, p = u.p; const st = (to - g) * ramp, k = Math.min(end, i + Math.ceil(1 / ramp));
          for (let j = i; j < end; j++) { if (j < k) g += st; else g = to; p += d; if (p >= 1) p -= 1; const z = p * 1024, q = z | 0; out[j] += g * (T[q] + (T[q + 1] - T[q]) * (z - q)); }
          u.g = g; u.p = p; if (!to && end - i >= 1 / ramp) osc[a] = undefined;
        }
        for (let j = i; j < end; j++) {
          reg = reg >> 1 | ((reg ^ reg >> 1) & 1) << 14; const x = reg & 1 ? 1 : -1;
          for (let b = 0; b < 4; b++) { const c = bands[b], y = c.b * (x - c.x2) - c.a1 * c.y1 - c.a2 * c.y2; c.x2 = c.x1; c.x1 = x; c.y2 = c.y1; c.y1 = y; const to = inside ? X.noise[f * 4 + b] * dr : 0; c.g += (to - c.g) * ramp * 2; out[j] += y * c.k * c.g; }
        }
        i = end;
      }
      for (let i = 0; i < n; i++, pos++) { let y = out[i] * X.gain; if (o.mix && orig) { const c = st.crush; c.n += 9000 / sr; if (c.n >= 1) { c.n -= 1; c.v = Math.round((orig[Math.floor(pos / sr * origSr)] || 0) * 14) / 14; } y = y * (1 - .5 * o.mix) + c.v * o.mix * .7; } y *= o.raw ? .3 : 1; out[i] = o.raw ? y / .3 : y > .8 ? .8 + .2 * Math.tanh((y - .8) * 5) : y < -.8 ? -.8 + .2 * Math.tanh((y + .8) * 5) : y; }
    };
    const blep = (t, d) => t < d ? (t /= d, t + t - t * t - 1) : t > 1 - d ? (t = (t - 1) / d, t * t + t + t + 1) : 0;
    const pulse = (s, f, duty) => { const d = f / sr; s.ph += d; if (s.ph >= 1) s.ph -= 1; let q = s.ph - duty; if (q < 0) q += 1; return (s.ph < duty ? 1 : -1) - (2 * duty - 1) + blep(s.ph, d) - blep(q, d); };
    const at = (list, s, t) => { while (s.i > 0 && list[s.i] && list[s.i].t > t) s.i--; while (s.i + 1 < list.length && list[s.i + 1].t <= t) s.i++; const n = list[s.i]; return n && t >= n.t && t < n.t + n.d ? n : null; };
    const wave = (s, f, w) => w === 'tri' ? (s.ph = (s.ph + f / sr) % 1, Math.round((s.ph < .5 ? 4 * s.ph - 1 : 3 - 4 * s.ph) * 7.5) / 7.5 * 1.5)
      : w === 'saw' ? (s.ph = (s.ph + f / sr) % 1, Math.round((2 * s.ph - 1) * 7) / 7 * .9) : pulse(s, f, w);
    seek(0);
    const render = (out, n, o) => {
      if (X && o.exact) return exactRender(out, n, o);
      const W = (w, d) => w === 'auto' ? d : w, mel = { v: o.mel.on ? o.mel.v : 0, w: W(o.mel.w, .25) }, ch = { v: o.chord.on ? o.chord.v : 0, w: W(o.chord.w, .125) }, ba = { v: o.bass.on ? o.bass.v : 0, w: W(o.bass.w, 'tri') }, dr = o.drum.on ? o.drum.v : 0;
      const dly = song.beat * .75, step = o.arp === 'fast' ? 1 / 20 : o.arp === '8' ? song.beat / 2 : song.beat / 4, edge = 1 / (.003 * sr);
      const lead = (s, t, gain) => {
        const x = at(song.melody, s, t); let g = 0;
        if (x) { const a = t - x.t; s.f = hz(x.m + 12 * o.oct) * (o.vib && a > .22 ? 1 + .006 * Math.sin(2 * Math.PI * 6 * (a - .22)) : 1); g = Math.round(BAYER * x.v * (.62 + .38 * Math.exp(-Math.floor(a * 60) / 14))) / BAYER; if (x.d - a < .012) g = 0; }
        s.a += Math.max(-edge, Math.min(edge, g - s.a)); return s.a > 0 && s.f ? wave(s, s.f, mel.w) * s.a * gain : 0;
      };
      for (let i = 0; i < n; i++, pos++) {
        const t = pos / sr; let y = 0;
        if (mel.v) { y += lead(st.mel, t, .3 * mel.v); if (o.echo) y += lead(st.echo, t - dly, .3 * mel.v * .3); }
        if (ch.v) {
          const s = st.chord, x = at(song.chords, s, t); let g = 0;
          if (x) { const a = t - x.t, k = Math.floor(a / step + 1e-6), z = a - k * step; s.f = hz(x.m[o.arp === 'fast' ? k % 3 : [0, 1, 2, 1][k % 4]]); g = Math.round(BAYER * x.v * (o.arp === 'fast' ? .7 : .35 + .55 * Math.exp(-z * 9))) / BAYER; }
          s.a += Math.max(-edge, Math.min(edge, g - s.a)); if (s.a > 0 && s.f) y += wave(s, s.f, ch.w) * s.a * .17 * ch.v;
        }
        if (ba.v) {
          const s = st.bass, x = at(song.bass, s, t); let g = 0;
          if (x) { const a = t - x.t; s.f = hz(x.m < 33 ? x.m + 12 : x.m); g = x.d - a < .015 ? 0 : .75 + .25 * x.v; }
          s.a += Math.max(-edge, Math.min(edge, g - s.a)); if (s.a > 0 && s.f) y += wave(s, s.f, ba.w) * s.a * .24 * ba.v;
        }
        const d = st.drum;
        while (d.i < song.drums.length && song.drums[d.i].t <= t) { const x = song.drums[d.i++]; d.cur[x.k] = x; if (x.k === 'k') d.kp = 0; }
        if (dr) {
          let nv = 0, rate = 0; const c = d.cur;
          if (c.h) { const a = t - c.h.t; if (a < .05) { nv = .28 * c.h.v * (1 - a / .05); rate = 16000; } }
          if (c.s) { const a = t - c.s.t; if (a < .16) { nv = .85 * c.s.v * Math.exp(-a * 17); rate = a < .02 ? 9000 : 6500; } }
          if (c.k) { const a = t - c.k.t; if (a < .13) { d.kp += (45 + 140 * Math.exp(-a * 38)) / sr; const p = d.kp % 1; y += (p < .5 ? 4 * p - 1 : 3 - 4 * p) * .5 * c.k.v * dr * (1 - a / .13); if (a < .008) { nv = Math.max(nv, .4); rate = rate || 5000; } } }
          if (nv) { d.c += rate / sr; while (d.c >= 1) { d.c -= 1; const b = (d.reg ^ (d.reg >> 1)) & 1; d.reg = d.reg >> 1 | b << 14; d.out = d.reg & 1 ? 1 : -1; } y += d.out * Math.round(nv * 15) / 15 * .26 * dr; }
        }
        if (o.mix && orig) { // the source itself, crushed to a low rate and few levels
          const c = st.crush; c.n += 9000 / sr; if (c.n >= 1) { c.n -= 1; const j = Math.floor(t * origSr); c.v = Math.round((orig[j] || 0) * 14) / 14; } y += c.v * o.mix * .8;
        }
        const h = st.hp; h.y = y - h.x + .996 * h.y; h.x = y;
        const z = h.y * .95; out[i] = z > .8 ? .8 + .2 * Math.tanh((z - .8) * 5) : z < -.8 ? -.8 + .2 * Math.tanh((z + .8) * 5) : z;
      }
    };
    return { seek, render, get time() { return pos / sr; } };
  }

  function wav(song, o, orig, origSr, progress = () => {}) {
    const sr = 44100, n = Math.ceil((song.dur + .4) * sr), buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf), s = Synth(song, sr, orig, origSr), B = 16384, x = new Float32Array(B);
    const str = (p, t) => { for (let i = 0; i < t.length; i++) v.setUint8(p + i, t.charCodeAt(i)); };
    str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i += B) { const m = Math.min(B, n - i); s.render(x, m, o); for (let j = 0; j < m; j++) v.setInt16(44 + (i + j) * 2, Math.max(-1, Math.min(1, x[j])) * 32767, true); if (i / B % 20 === 0) progress(i / n); }
    return buf;
  }

  function midi(song, o) {
    const PPQ = 480, bpm = 60 / song.beat, tick = t => Math.max(0, Math.round(t / song.beat * PPQ));
    const vl = n => { const b = [n & 127]; while (n >>= 7) b.unshift(n & 127 | 128); return b; }, u32 = n => [n >>> 24, n >> 16 & 255, n >> 8 & 255, n & 255];
    const chunk = ev => { ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const d = []; let p = 0; for (const [t, , ...b] of ev) { d.push(...vl(t - p)); for (const x of b) d.push(x); p = t; } d.push(0, 255, 47, 0); return [77, 84, 114, 107, ...u32(d.length), ...d]; };
    const us = Math.round(6e7 / bpm), T = [chunk([[0, 0, 255, 81, 3, us >> 16 & 255, us >> 8 & 255, us & 255]])];
    const tr = (c, pr, notes) => { const e = pr == null ? [] : [[0, 0, 192 | c, pr]]; for (const [t, d, m, v] of notes) { const a = tick(t), b = Math.max(a + 10, tick(t + d)); e.push([a, 2, 144 | c, m, Math.round(40 + 80 * v)], [b, 1, 128 | c, m, 0]); } T.push(chunk(e)); };
    tr(0, 80, song.melody.map(x => [x.t, x.d, x.m + 12 * o.oct, x.v])); tr(1, 80, song.chords.flatMap(x => x.m.map(m => [x.t, x.d, m, x.v * .6]))); tr(2, 38, song.bass.map(x => [x.t, x.d, x.m, x.v])); tr(9, null, song.drums.map(x => [x.t, .06, { k: 36, s: 38, h: 42 }[x.k], x.v]));
    return Uint8Array.from([77, 84, 104, 100, 0, 0, 0, 6, 0, 1, 0, T.length, PPQ >> 8, PPQ & 255, ...[].concat(...T)]);
  }
  return { analyze, exact, Synth, wav, midi };
}
