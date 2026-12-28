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
  function analyze(mid, side, sr, progress = () => {}, ai = null) {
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
    // Neural transcription (88 keys, note + onset probability per frame) brought onto our frames
    const AF = 36164 / 142 / sr, an = ai ? Math.floor(ai.length / 176) : 0;
    const prob = (t, m, on = 0) => { const f = Math.round(t / AF); return f < 0 || f >= an || m < 21 || m > 108 ? 0 : ai[f * 176 + on * 88 + m - 21]; };
    const fuse = (sal, n, lo, k) => { if (ai) for (let f = 0; f < F; f++) for (let s = 0; s < n; s++) { const p = Math.max(prob(f * dt, lo + s), prob(f * dt + dt / 2, lo + s)); sal[f * n + s] *= k + (1.25 - k) * Math.min(1, p * 1.6); } return sal; };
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
    const bLo = 28, bN = 25, bs = fuse(salience(bLo, bN, { max: 74, pow: .7, harm: 4, decay: .75, weight: m => m < 58 ? 1 : .45 }), bN, bLo, .5);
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
          let ok = !ai || lo < 40; if (ai && !ok) for (let j = -3; j <= 3; j++) if (prob(g * dt + j * AF, lo + p, 1) > .5) ok = true;
          if (ok && (g - from) * dt > .11 && v > back * (ai && lo > 40 ? 1.25 : re) && v > top * .3) { seg.push([from, g - 1]); from = g - 1; }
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
    const mLo = 52, mN = 42, ms = fuse(salience(mLo, mN, { max: 109, pow: .62, harm: 8, decay: .8, center: !!side, weight: m => 1 / (1 + Math.exp((57 - m) / 3)) }), mN, mLo, .3);
    progress(.86, '멜로디를 따는 중');
    const mb = new Float32Array(mN); for (let s = 0; s < mN; s++) mb[s] = (scale.has((mLo + s) % 12) ? 1 : .93) * (1 - .00045 * Math.max(0, Math.abs(mLo + s - 69) - 5) ** 2);
    const melody = toNotes(track(ms, mN, { change: 1.5, gate: .5, bias: mb, jump: .035 }), ms, mN, mLo, .07, Math.min(.05, beatLen / 10), 1.55);

    const loudAt = (t, m) => { let s = 0; for (const [h, w] of [[0, 1], [12, .8], [19, .6], [24, .5]]) { let v = 0; for (const j of [0, 1]) { const q = Math.max(0, Math.min(F - 1, Math.floor(t / dt) + j)), p = pkF[q], a = pkA[q]; for (let i = 0; i < p.length; i++) if (Math.abs(p[i] - tune - m - h) < .6 && a[i] > v) v = a[i]; } s += v * w; } return s; };
    const comp = ai ? accompany() : null;
    if (ai) { // a held line, not separate blips: borrow accompaniment notes for long rests, then join what is close
      const add = []; let end = 0;
      for (const x of [...melody, { t: dur, d: 0 }]) {
        if (x.t - end > .3) for (let i = comp.length - 1; i >= 0; i--) { const c = comp[i]; if (!c.soft && c.m >= 55 && c.t >= end - .03 && c.t + c.d <= x.t + .08 && !comp.some(k => k !== c && !k.soft && k.m > c.m && Math.min(k.t + k.d, c.t + c.d) - Math.max(k.t, c.t) > .05)) { add.push(c); comp.splice(i, 1); } }
        end = x.t + x.d;
      }
      melody.push(...add); melody.sort((a, b) => a.t - b.t);
      for (let i = 0; i + 1 < melody.length; i++) { const a = melody[i], b = melody[i + 1], g = b.t - a.t - a.d; if (g < Math.max(.3, beatLen * .75)) { a.d = Math.max(.04, b.t - a.t); a.tie = a.m !== b.m; } }
      for (let i = 0; i + 1 < bass.length; i++) { const a = bass[i], b = bass[i + 1]; if (b.t - a.t - a.d < beatLen * .6) a.d = Math.max(.04, b.t - a.t); }
      for (const c of comp) c.d += .09;
    }
    if (ai) { // every note swells and fades the way it does in the recording
      const EV = .06, shape = (list, boost, fixed) => { for (const x of list) { x.e = []; for (let t = 0; t < x.d; t += EV) x.e.push(loudAt(x.t + t + .03, x.m)); for (let i = 1; i < x.e.length - 1; i++) x.e[i] = Math.max(Math.min(x.e[i - 1], x.e[i + 1]), Math.min(x.e[i], Math.max(x.e[i - 1], x.e[i + 1]))); } const mx = quantile(list.map(x => Math.max(...x.e)), .85) || 1; return fixed || mx; };
      const rl = shape(melody, 1), rc = shape(comp, 1), R = Math.max(rl, rc * .8), rb = shape(bass, 1);
      const lev = (list, ref, k, lo) => { for (const x of list) x.e = x.e.map(v => Math.min(1, Math.max(lo, k * (v / ref) ** .6))); };
      lev(melody, .5 * R + .5 * rl, 1, .4); lev(comp, R, .95, .25); lev(bass, rb, 1, .3);
      for (const x of comp) if (x.soft) x.e = x.e.map(v => Math.min(.4, v));
    }
    function accompany() {
      const top = 88, busy = new Uint8Array(an + 1), all = [], out = [], lead = new Uint8Array(an + 1), low = new Uint8Array(an + 1);
      for (const x of melody) for (let f = Math.max(0, Math.round(x.t / AF)); f < Math.min(an, (x.t + x.d) / AF); f++) lead[f] = x.m;
      for (const x of bass) for (let f = Math.max(0, Math.round(x.t / AF)); f < Math.min(an, (x.t + x.d) / AF); f++) low[f] = x.m;
      const P = (f, m) => ai[f * 176 + m - 21], O = (f, m) => ai[f * 176 + 88 + m - 21];
      const loud = (f, m) => loudAt(f * AF, m);
      for (let m = 45; m <= top; m++) {
        const need = scale.has(m % 12) ? .26 : .36;
        for (let f = 1; f < an - 1; f++) {
          // a note starts on an onset peak, or where the note probability holds high without one
          const peak = O(f, m) > need + .08 && O(f, m) >= O(f - 1, m) && O(f, m) > O(f + 1, m), soft = P(f, m) > need + .2 && P(f - 1, m) <= need + .2;
          if (!peak && !soft) continue;
          let e = f + 1, miss = 0; for (; e < an && miss < 9; e++) { if (P(e, m) < need - .07) miss++; else miss = 0; if (e - f > 8 && O(e, m) > .5 && O(e, m) >= O(e - 1, m) && O(e, m) > (O(e + 1, m) || 0)) break; } if (miss >= 9) e -= miss;
          if (e - f >= 8) { let c = 0; for (let j = f; j < e; j++) c += P(j, m); c /= e - f; if (c > need - .02) all.push({ a: f, b: e, m, c, v: Math.max(loud(f + 3, m), loud(Math.min(e, f + 8), m)) }); }
          f = Math.max(f, e - 1);
        }
      }
      const vr = quantile(all.map(x => x.v), .9) || 1; for (const x of all) x.s = x.c * Math.sqrt(x.b - x.a) * Math.sqrt(Math.min(1, x.v / vr) + .05);
      all.sort((p, q) => q.s - p.s);
      for (const x of all) {
        const L = x.b - x.a; let dup = 0, full = 0, ghost = 0;
        for (let f = x.a; f < x.b; f++) { const d = x.m - lead[f], b = x.m - low[f]; if (lead[f] && (Math.abs(d) <= 1 || d === 12 || d === -12 || d === 19 || d === 24)) dup++; else if (low[f] && b === 0) dup++; if (busy[f] >= 3) full++; }
        for (const y of out) if ([12, 19, 24, 28].includes(x.m - y.m) || Math.abs(x.m - y.m) === 1) { const o = Math.min(x.b, y.b) - Math.max(x.a, y.a); if (o > 0 && x.v < y.v * .8) ghost = Math.max(ghost, o); }
        if (dup > L * .45 || full > L * .3 || ghost > L * .5) continue;
        for (let f = x.a; f < x.b; f++) busy[f]++; out.push(x);
      }
      // where a chord tone is clearly in the harmony but nobody plays it, add it softly underneath
      const near = (f, pc) => { for (const y of out) if (y.a <= f && f < y.b && y.m % 12 === pc) return true; return lead[f] % 12 === pc && lead[f] > 0; };
      for (const c of chords) for (let t = c.t; t < c.t + c.d - .05; t += beatLen) {
        const a = Math.round(t / AF), b = Math.min(an, Math.round(Math.min(c.t + c.d, t + beatLen) / AF)), h = a + b >> 1; let bi = 0; while (bi < nb - 1 && beats[bi + 1] <= t + .02) bi++;
        for (const m of c.m) { let hi = 0; for (let k = 0; k < 12; k++) hi = Math.max(hi, chroma[bi * 12 + k]); if (busy[h] >= 3 || near(h, m % 12) || near(a + 3, m % 12) || chroma[bi * 12 + m % 12] < hi * .3) continue; const y = { a, b, m, v: 0, soft: true }; for (const q of [m - 12, m, m + 12]) y.v = Math.max(y.v, loud(h, q)); out.push(y); for (let f = a; f < b; f++) busy[f]++; }
      }
      out.sort((p, q) => p.a - q.a); // one held chord tone instead of one per beat
      for (let i = 0; i < out.length; i++) if (out[i]?.soft) for (let j = i + 1; j < out.length && out[j].a <= out[i].b + 2; j++) if (out[j].soft && out[j].m === out[i].m && Math.abs(out[j].a - out[i].b) < 3 && out[i].b - out[i].a < 2.2 * beatLen / AF) { out[i].b = out[j].b; out.splice(j, 1); j--; }
      return out.map(x => { const t = snap(x.a * AF, Math.min(.05, beatLen / 9)); return { t, d: Math.max(.09, x.b * AF - t), m: x.m, v: x.soft ? .4 : .8, soft: x.soft }; }).sort((p, q) => p.t - q.t);
    }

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
    return { tune, comp, dur, bpm: Math.round(60 / beatLen), key: NAMES[key] + (minor ? ' 단조' : ' 장조'), beat: beatLen, melody, bass, chords, drums };
  }

  // ---------- Degrade the recording, then clean the crackle out of it ----------
  const GRADES = [[2, 40], [3, 32], [4, 26], [5, 22]]; // keep one sample in n; volume steps each side of zero
  function degrade(x, sr, grade, progress = () => {}) {
    const [D, Q] = GRADES[grade], n = x.length, T = 48, fc = .42 / D, h = new Float32Array(2 * T + 1); let hs = 0;
    for (let i = -T; i <= T; i++) hs += h[i + T] = (i ? Math.sin(2 * Math.PI * fc * i) / (Math.PI * i) : 2 * fc) * (.5 + .5 * Math.cos(Math.PI * i / (T + 1)));
    const lp = (a, step) => { const b = new Float32Array(n); for (let i = 0; i < n; i += step) { let s = 0; for (let k = -T; k <= T; k++) s += h[k + T] * (a[i + k] || 0); b[i] = s / hs; } return b; };
    // even out loudness, keep one sample in D, round it to a few steps (finer steps when quiet)
    const a = lp(x, D), held = new Float32Array(n), fall = Math.exp(-D / (.3 * sr)); let e = 0;
    for (let i = 0; i < n; i += D) { const v = a[i]; e = Math.max(Math.abs(v), e * fall); const u = Math.tanh(v * 1.1 * (.85 / Math.max(e, .08)) ** .55), q = Math.sign(u) * (Math.round(Math.abs(u) ** .6 * Q) / Q) ** (1 / .6); for (let k = 0; k < D && i + k < n; k++) held[i + k] = q; }
    progress(.3, '음질을 낮추는 중');
    const b = lp(held, 1); progress(.5, '지지직거리는 소리를 지우는 중');
    // rounding leaves a rough floor between the notes: keep what stands out in the spectrum, drop the floor
    const N = 1024, H = 256, fft = FFT(N), w = hann(N), re = new Float32Array(N), im = new Float32Array(N), y = new Float32Array(n + N), mag = new Float32Array(N / 2 + 1), g = new Float32Array(N / 2 + 1), lm = new Float32Array(N / 2 + 1); let ref = 0;
    for (let o = -N + H, c = 0; o < n; o += H, c++) {
      for (let i = 0; i < N; i++) { re[i] = (b[o + i] || 0) * w[i]; im[i] = 0; } fft(re, im); let mx = 0;
      for (let k = 0; k <= N / 2; k++) { mag[k] = Math.hypot(re[k], im[k]); if (mag[k] > mx) mx = mag[k]; } ref = Math.max(mx, ref * .995);
      for (let k = 0; k <= N / 2; k++) { let m = 0; for (let j = Math.max(0, k - 14); j <= Math.min(N / 2, k + 14); j++) if (mag[j] > m) m = mag[j]; lm[k] = m; }
      for (let k = 0; k <= N / 2; k++) { const s = (mag[k - 1] || mag[k]) * .25 + mag[k] * .5 + (mag[k + 1] || mag[k]) * .25, t = Math.min(1, (s / (lm[k] * .16 + ref * .012 + 1e-9)) ** 2); g[k] = t > g[k] ? g[k] + (t - g[k]) * .7 : g[k] + (t - g[k]) * .35; const v = .03 + .97 * g[k]; re[k] *= v; im[k] *= v; if (k && k < N / 2) { re[N - k] *= v; im[N - k] *= v; } }
      for (let i = 0; i < N; i++) im[i] = -im[i]; fft(re, im); for (let i = 0; i < N; i++) if (o + i >= 0 && o + i < n) y[o + i] += re[i] / N * w[i] / 1.5;
      if (c % 200 === 0) progress(.5 + .5 * Math.max(0, o) / n, '지지직거리는 소리를 지우는 중');
    }
    const out = new Int16Array(n); for (let i = 0; i < n; i++) out[i] = Math.max(-1, Math.min(1, y[i])) * 32767; return out;
  }
  // Stack chord tones under every melody note, moving in the same rhythm
  function harmonize(song) {
    const out = []; let i = 0;
    for (const x of song.melody) {
      while (i + 1 < song.chords.length && song.chords[i + 1].t <= x.t + .06) i++; const c = song.chords[i]; if (!c) break;
      const pc = c.m.map(m => m % 12); let k = 0; for (let m = x.m - 3; m > x.m - 17 && k < 2; m--) if (pc.includes((m + 120) % 12)) { out.push({ ...x, m }); k++; m -= 2; }
    }
    return out;
  }

  // ---------- Turn the recording itself into chip waves ----------
  // Split it into semitone bands and let each band's own oscillation flip a square wave. Pitch and timing come
  // straight from the recording, so nothing can drop out. Done once per song; playback only reads the result.
  function squared(x, sr, tune = 0, progress = () => {}) {
    const L = 245, R = sr * 2, n = x.length, out = new Int16Array(n * 2), bp = (f, q) => { const w = 2 * Math.PI * f / sr, al = Math.sin(w) / 2 / q, m = 1 + al; return [al / m, -2 * Math.cos(w) / m, (1 - al) / m]; };
    const B = []; for (let m = 33; m < 93; m++) { const f = 440 * 2 ** ((m + tune - 69) / 12); B.push({ f, k: bp(f, 12), s: new Float64Array(8), e: 0, g: 0, to: 0, v: new Float32Array(L + 1), r: new Float32Array(L), rel: Math.exp(-1 / (Math.max(.012, 2 / f) * sr)), w: 1 / (1 + (f / 900) ** 2) ** .35 }); }
    const air = [[3200, .8], [7000, .9]].map(([f, q]) => ({ k: bp(f, q), s: new Float64Array(4), e: 0, g: 0, to: 0 }));
    const slew = 1 / (.006 * R), agc = Math.exp(-L / (.35 * sr)), arl = Math.exp(-1 / (.025 * sr)), y = new Float32Array(L * 2); let lv = 0, reg = 1, nc = 0, no = 1;
    for (let o = 0, bl = 0; o < n; o += L, bl++) {
      const N = Math.min(L, n - o); let pk = 0; for (let i = 0; i < N; i++) { const a = Math.abs(x[o + i]); if (a > pk) pk = a; }
      lv = Math.max(pk, lv * agc); const gain = (.8 / Math.max(lv, .06)) ** .6; let top = 0; y.fill(0);
      for (const b of B) {
        const [k0, k1, k2] = b.k, s = b.s, V = b.v, E = b.r, rel = b.rel; let x1 = s[0], x2 = s[1], u1 = s[2], u2 = s[3], v1 = s[4], v2 = s[5], e = b.e, m = 0; V[0] = V[L];
        for (let i = 0; i < N; i++) { const q = x[o + i], u = k0 * (q - x2) - k1 * u1 - k2 * u2 + 1e-18, v = k0 * (u - u2) - k1 * v1 - k2 * v2; x2 = x1; x1 = q; u2 = u1; u1 = u; v2 = v1; v1 = v; const a = v < 0 ? -v : v; e = a > e ? e + (a - e) * .05 : e * rel; if (e > m) m = e; V[i + 1] = v; E[i] = e; }
        s[0] = x1; s[1] = x2; s[2] = u1; s[3] = u2; s[4] = v1; s[5] = v2; b.e = e + 1e-18; b.m = m; if (N < L) V[L] = V[N]; if (m > top) top = m;
      }
      for (let i = 0; i < B.length; i++) { // the loudest bands speak, weaker neighbours step back; 2 dB volume steps
        const b = B[i], h = Math.max(B[i - 1]?.m || 0, B[i + 1]?.m || 0), q = b.m * Math.min(1, b.m / (h * .85 + 1e-6)) ** 4 * Math.min(1, b.m / (top * .22 + 1e-6)) ** .8 * gain;
        b.to = q < .004 ? 0 : 10 ** (Math.round(10 * Math.log10(q)) / 10); if (!b.to && !b.g) continue;
        const V = b.v, E = b.r, w = b.w * .95, to = b.to, kind = b.f < 150 ? 0 : b.f < 420 ? 1 : 2; let g = b.g;
        for (let j = 0; j < N * 2; j++) {
          const p = j >> 1, r = (j & 1 ? V[p + 1] : (V[p] + V[p + 1]) / 2) / (E[p] + 1e-5); g = g < to ? Math.min(to, g + slew) : Math.max(to, g - slew);
          const z = kind === 0 ? Math.round(r * 7) / 7 * 1.25 : kind === 1 ? (r > .2 ? 1 : r < -.2 ? -1 : r * 5) : (r > .616 ? 1.3 : r < .284 ? -.7 : (r - .45) * 6 + .3); y[j] += z * g * w; // stepped triangle, square, narrow pulse
        }
        b.g = g;
      }
      for (const b of air) { const s = b.s, k = b.k; let m = 0; for (let i = 0; i < N; i++) { const q = x[o + i], u = k[0] * (q - s[1]) - k[1] * s[2] - k[2] * s[3] + 1e-18; s[1] = s[0]; s[0] = q; s[3] = s[2]; s[2] = u; const a = Math.abs(u); b.e = a > b.e ? b.e + (a - b.e) * .2 : b.e * arl; if (b.e > m) m = b.e; } b.to = Math.round(m * gain * 40) / 40; }
      for (let j = 0; j < N * 2; j++) { nc += 15000 / R; if (nc >= 1) { nc -= 1; reg = reg >> 1 | ((reg ^ reg >> 1) & 1) << 14; no = reg & 1 ? 1 : -1; } let nz = 0; for (const b of air) { b.g += Math.max(-slew, Math.min(slew, b.to - b.g)); nz += b.g; } const q = y[j] + no * nz * .15; out[(o * 2) + j] = Math.max(-1, Math.min(1, Math.tanh(q * .9) * 1.05)) * 32767; }
      if (bl % 200 === 0) progress(o / n, '소리를 게임기 파형으로 바꾸는 중');
    }
    return out;
  }

  // ---------- Synth: four chip channels, rendered block by block ----------
  const BAYER = 15;
  function Synth(song, sr, orig, origSr) {
    const st = {}, hz = m => 440 * 2 ** ((m - 69 + (song.tune || 0)) / 12);
    let pos = 0;
    const seek = t => {
      pos = Math.round(t * sr);
      for (const k of ['mel', 'echo', 'bass', 'chord']) st[k] = { i: 0, ph: 0, a: 0 };
      st.poly = { of: null };
      st.drum = { i: 0, cur: { k: null, s: null, h: null }, reg: 1, c: 0, out: 1, kp: 0 }; st.crush = { n: 1, v: 0, e: 0, o: 0, z: [0, 0, 0, 0] }; st.hp = { x: 0, y: 0 };
      while (st.drum.i < song.drums.length && song.drums[st.drum.i].t < t) st.drum.i++;
    };
    const blep = (t, d) => t < d ? (t /= d, t + t - t * t - 1) : t > 1 - d ? (t = (t - 1) / d, t * t + t + t + 1) : 0;
    const pulse = (s, f, duty) => { const d = f / sr; s.ph += d; if (s.ph >= 1) s.ph -= 1; let q = s.ph - duty; if (q < 0) q += 1; return (s.ph < duty ? 1 : -1) - (2 * duty - 1) + blep(s.ph, d) - blep(q, d); };
    const at = (list, s, t) => { while (s.i > 0 && list[s.i] && list[s.i].t > t) s.i--; while (s.i + 1 < list.length && list[s.i + 1].t <= t) s.i++; const n = list[s.i]; return n && t >= n.t && t < n.t + n.d ? n : null; };
    const wave = (s, f, w) => w === 'tri' ? (s.ph = (s.ph + f / sr) % 1, Math.round((s.ph < .5 ? 4 * s.ph - 1 : 3 - 4 * s.ph) * 7.5) / 7.5 * 1.5)
      : w === 'saw' ? (s.ph = (s.ph + f / sr) % 1, Math.round((2 * s.ph - 1) * 7) / 7 * .9) : pulse(s, f, w);
    seek(0);
    const parts = o => o.harm ? song.harm ??= harmonize(song) : song.comp;
    const render = (out, n, o) => {
      const PL = o.poly || o.harm ? parts(o) : null; if (PL !== st.poly.of) { st.poly = { i: 0, on: [], of: PL }; const t = pos / sr; if (PL) while (st.poly.i < PL.length && PL[st.poly.i].t < t) { const x = PL[st.poly.i++]; if (x.t + x.d > t + .03) st.poly.on.push({ x, ph: 0, a: 0, f: 0 }); } }
      const mel = { v: o.mel.on ? o.mel.v : 0, w: o.mel.w }, ch = { v: o.chord.on ? o.chord.v : 0, w: o.chord.w }, ba = { v: o.bass.on ? o.bass.v : 0, w: o.bass.w }, dr = o.drum.on ? o.drum.v : 0;
      const dly = song.beat * .75, step = o.arp === 'fast' ? 1 / 20 : o.arp === '8' ? song.beat / 2 : song.beat / 4, edge = 1 / (.003 * sr), lp = 1 - Math.exp(-2 * Math.PI * 7000 / sr);
      const lead = (s, t, gain) => {
        const x = at(song.melody, s, t); let g = 0;
        if (x) { const a = t - x.t; s.f = hz(x.m + 12 * o.oct) * (o.vib && a > .22 ? 1 + .006 * Math.sin(2 * Math.PI * 6 * (a - .22)) : 1); g = Math.round(BAYER * (x.e && o.poly ? x.e[Math.min(x.e.length - 1, Math.floor(a / .06))] : x.v * (.62 + .38 * Math.exp(-Math.floor(a * 60) / 14)))) / BAYER; if (x.d - a < .012 && !x.tie) g = 0; }
        s.a += Math.max(-edge, Math.min(edge, g - s.a)); return s.a > 0 && s.f ? wave(s, s.f, mel.w) * s.a * gain : 0;
      };
      for (let i = 0; i < n; i++, pos++) {
        const t = pos / sr; let y = 0, crushed = 0;
        if (mel.v) { y += lead(st.mel, t, .3 * mel.v); if (o.echo) y += lead(st.echo, t - dly, .3 * mel.v * .3); }
        if (PL) {
          const P = st.poly; while (P.i < PL.length && PL[P.i].t <= t) P.on.push({ x: PL[P.i++], ph: 0, a: 0, f: 0 });
          for (let q = P.on.length - 1; q >= 0; q--) {
            const s = P.on[q], x = s.x, a = t - x.t, g = a < x.d - (x.tie ? 0 : .012) ? Math.round(BAYER * (x.e ? x.e[Math.min(x.e.length - 1, Math.floor(a / .06))] : x.v)) / BAYER : 0;
            s.a += Math.max(-edge, Math.min(edge, g - s.a)); if (s.a <= 0 && a > x.d) { P.on.splice(q, 1); continue; }
            s.f ||= hz(x.m); if (ch.v && s.a > 0) y += wave(s, s.f, ch.w) * s.a * .16 * ch.v;
          }
        } else if (ch.v) {
          const s = st.chord, x = at(song.chords, s, t); let g = 0;
          if (x) { const a = t - x.t, k = Math.floor(a / step + 1e-6), z = a - k * step; s.f = hz(x.m[o.arp === 'fast' ? k % 3 : [0, 1, 2, 1][k % 4]]); g = Math.round(BAYER * x.v * (o.arp === 'fast' ? .7 : .35 + .55 * Math.exp(-z * 9))) / BAYER; }
          s.a += Math.max(-edge, Math.min(edge, g - s.a)); if (s.a > 0 && s.f) y += wave(s, s.f, ch.w) * s.a * .17 * ch.v;
        }
        if (ba.v) {
          const s = st.bass, x = at(song.bass, s, t); let g = 0;
          if (x) { const a = t - x.t; s.f = hz(x.m < 33 ? x.m + 12 : x.m); g = x.d - a < .015 ? 0 : x.e && o.poly ? .35 + .65 * x.e[Math.min(x.e.length - 1, Math.floor(a / .06))] : .75 + .25 * x.v; }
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
        if (o.mix && song.cr) { const p = t * origSr, j = Math.floor(p), S = song.cr.x, u = S[j] || 0; crushed = (u + ((S[j + 1] || 0) - u) * (p - j)) / 32767 * o.mix * .8; }
        const h = st.hp; h.y = y - h.x + .996 * h.y; h.x = y;
        let z = h.y * .95; if (PL) z = h.l = (h.l || 0) + lp * (z - (h.l || 0));
        z += crushed; if (o.sq && song.sq) { const p = t * 44100, j = Math.floor(p), S = song.sq, u = S[j] || 0; z += (u + ((S[j + 1] || 0) - u) * (p - j)) / 32767 * o.sq; } out[i] = z > .8 ? .8 + .2 * Math.tanh((z - .8) * 5) : z < -.8 ? -.8 + .2 * Math.tanh((z + .8) * 5) : z;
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
    tr(0, 80, song.melody.map(x => [x.t, x.d, x.m + 12 * o.oct, x.v])); tr(1, 80, o.harm ? (song.harm ??= harmonize(song)).map(x => [x.t, x.d, x.m, x.v * .6]) : o.poly && song.comp ? song.comp.map(x => [x.t, x.d, x.m, x.v * .7]) : song.chords.flatMap(x => x.m.map(m => [x.t, x.d, m, x.v * .6]))); tr(2, 38, song.bass.map(x => [x.t, x.d, x.m, x.v])); tr(9, null, song.drums.map(x => [x.t, .06, { k: 36, s: 38, h: 42 }[x.k], x.v]));
    return Uint8Array.from([77, 84, 104, 100, 0, 0, 0, 6, 0, 1, 0, T.length, PPQ >> 8, PPQ & 255, ...[].concat(...T)]);
  }
  return { analyze, squared, degrade, Synth, wav, midi };
}
