// Runs the Basic Pitch note-transcription network on 22050 Hz mono audio, two seconds at a time
importScripts('tf.min.js', 'tf-backend-wasm.min.js', 'ai-wasm.js', 'ai-model.js');
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), wasm = bytes(self.TFW), net = self.fetch.bind(self);
self.fetch = (u, o) => /\.wasm$/.test(String(u?.url || u)) ? Promise.resolve(new Response(wasm, { headers: { 'Content-Type': 'application/wasm' } })) : net(u, o);
onmessage = async ({ data: { x } }) => {
  try {
    tf.env().set('WASM_HAS_MULTITHREAD_SUPPORT', false);
    if (!await tf.env().getAsync('WASM_HAS_SIMD_SUPPORT')) throw Error('no simd');
    tf.wasm.setWasmPaths({ 'tfjs-backend-wasm.wasm': 'a.wasm', 'tfjs-backend-wasm-simd.wasm': 'a.wasm', 'tfjs-backend-wasm-threaded-simd.wasm': 'a.wasm' });
    if (!await tf.setBackend('wasm')) throw Error('no wasm'); await tf.ready();
    const j = BP.json, model = await tf.loadGraphModel({ load: async () => ({ modelTopology: j.modelTopology, weightSpecs: j.weightsManifest.flatMap(w => w.weights), weightData: bytes(BP.bin).buffer, signature: j.signature }) });
    const N = 43844, H = 36164, W = Math.ceil(x.length / H), out = new Float32Array(W * 142 * 176);
    for (let w = 0; w < W; w++) {
      const s = new Float32Array(N); for (let i = 0; i < N; i++) s[i] = x[w * H - 3840 + i] || 0;
      const r = tf.tidy(() => model.execute(tf.tensor(s, [1, N, 1]), ['Identity_1', 'Identity_2'])), f = await r[0].data(), o = await r[1].data(); tf.dispose(r);
      for (let i = 0; i < 142; i++) { out.set(f.subarray((i + 15) * 88, (i + 16) * 88), (w * 142 + i) * 176); out.set(o.subarray((i + 15) * 88, (i + 16) * 88), (w * 142 + i) * 176 + 88); }
      postMessage({ p: (w + 1) / W });
    }
    postMessage({ out }, [out.buffer]);
  } catch (e) { postMessage({ e: String(e) }); }
};
