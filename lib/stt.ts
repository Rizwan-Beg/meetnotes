export type Segment = {
  speaker: string; start_ms: number; text: string; is_final: boolean;
};

const workletLoads = new WeakMap<AudioContext, Promise<void>>();

async function ensureWorklet(ctx: AudioContext) {
  if (ctx.state === "closed") {
    throw new Error("AudioContext is closed.");
  }
  if (ctx.state === "suspended") {
    await ctx.resume();
  }
  let load = workletLoads.get(ctx);
  if (!load) {
    load = ctx.audioWorklet.addModule("/pcm-worklet.js").catch((err) => {
      workletLoads.delete(ctx);
      throw err;
    });
    workletLoads.set(ctx, load);
  }
  await load;
}

export async function startSource(opts: {
  stream: MediaStream;
  label: string;                 // "You" or "Remote"
  recordingStart: number;        // Date.now() when user hit Record
  onSegment: (s: Segment) => void;
  onLevel?: (level: number) => void;
  ctx: AudioContext;             // shared, created on the click
}) {
  const track = opts.stream.getAudioTracks()[0];
  if (!track || track.readyState !== "live") {
    throw new Error(`${opts.label} audio track is not active.`);
  }
  track.enabled = true;

  await ensureWorklet(opts.ctx);

  const { token } = await fetch("/api/deepgram-token", { method: "POST" })
    .then(r => r.json());

  const url = "wss://api.deepgram.com/v1/listen?" + new URLSearchParams({
    model: "nova-3", encoding: "linear16", sample_rate: "16000",
    channels: "1", interim_results: "true", smart_format: "true",
    diarize: "true", endpointing: "300",
  });
  const ws = new WebSocket(url, ["bearer", token]);
  ws.binaryType = "arraybuffer";

  await new Promise<void>((res, rej) => {
    ws.onopen = () => res();
    ws.onerror = () => rej(new Error(`Deepgram connection failed (${opts.label})`));
  });
  const offsetMs = Date.now() - opts.recordingStart;

  let src: MediaStreamAudioSourceNode;
  let node: AudioWorkletNode;
  let analyser: AnalyserNode | null = null;
  let rafId = 0;

  try {
    await ensureWorklet(opts.ctx);
    src = opts.ctx.createMediaStreamSource(opts.stream);
    node = new AudioWorkletNode(opts.ctx, "pcm-worklet");
    src.connect(node);

    if (opts.onLevel) {
      analyser = opts.ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const onLevel = opts.onLevel;
      const tick = () => {
        if (!analyser) return;
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
          const v = (data[i] - 128) / 128;
          sum += v * v;
        }
        onLevel(Math.min(1, Math.sqrt(sum / data.length) * 3.5));
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    }
  } catch (err) {
    if (ws.readyState === 1) ws.close();
    throw err;
  }

  node.port.onmessage = e => ws.readyState === 1 && ws.send(e.data);

  const keepAlive = setInterval(
    () => ws.readyState === 1 && ws.send(JSON.stringify({ type: "KeepAlive" })), 8000);

  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.type !== "Results") return;
    const alt = m.channel.alternatives[0];
    if (!alt?.transcript) return;
    // for the tab source, diarization gives words[].speaker
    const spk = opts.label === "Remote" && alt.words?.[0]?.speaker != null
      ? `Speaker ${alt.words[0].speaker + 1}` : opts.label;
    opts.onSegment({
      speaker: spk,
      start_ms: offsetMs + Math.round(m.start * 1000),
      text: alt.transcript,
      is_final: m.is_final,
    });
  };

  return () => {
    clearInterval(keepAlive);
    if (rafId) cancelAnimationFrame(rafId);
    opts.onLevel?.(0);
    src.disconnect();
    node.disconnect();
    analyser?.disconnect();
    analyser = null;
    if (ws.readyState === 1) ws.send(JSON.stringify({ type: "CloseStream" }));
    setTimeout(() => ws.close(), 1500);
  };
}
