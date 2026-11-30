// Microphone capture: level meter, noise check, silence detection and 16 kHz WAV encoding.

let stream = null;
let ctx = null;
let processor = null;
const sinks = new Set();
const levelListeners = new Set();

export const micState = { ready: false, level: 0, noiseFloor: 0.006 };

export function micSupported() {
  return Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.isSecureContext);
}

export function onLevel(fn) {
  levelListeners.add(fn);
  return () => levelListeners.delete(fn);
}

export async function openMic() {
  if (ctx && stream) {
    if (ctx.state === 'suspended') await ctx.resume();
    return true;
  }
  if (!micSupported()) throw new Error('mic_unsupported');
  stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 }
  });
  const AC = window.AudioContext || window.webkitAudioContext;
  ctx = new AC();
  const source = ctx.createMediaStreamSource(stream);
  processor = ctx.createScriptProcessor(4096, 1, 1);
  const mute = ctx.createGain();
  mute.gain.value = 0;
  source.connect(processor);
  processor.connect(mute);
  mute.connect(ctx.destination);
  processor.onaudioprocess = (e) => {
    const input = e.inputBuffer.getChannelData(0);
    let sum = 0;
    let peak = 0;
    for (let i = 0; i < input.length; i++) {
      const v = input[i];
      sum += v * v;
      const a = v < 0 ? -v : v;
      if (a > peak) peak = a;
    }
    const rms = Math.sqrt(sum / input.length);
    micState.level = rms;
    levelListeners.forEach((fn) => fn(rms, peak));
    if (sinks.size) {
      const copy = new Float32Array(input);
      sinks.forEach((s) => s.push(copy, rms, peak));
    }
  };
  micState.ready = true;
  return true;
}

// Listen to the room for a moment and remember the background noise level.
export function measureNoise(ms = 700) {
  return new Promise((resolve) => {
    if (!ctx) return resolve(micState.noiseFloor);
    const values = [];
    const sink = { push: (buf, rms) => values.push(rms) };
    sinks.add(sink);
    setTimeout(() => {
      sinks.delete(sink);
      if (values.length) {
        values.sort((a, b) => a - b);
        micState.noiseFloor = values[Math.floor(values.length / 2)];
      }
      resolve(micState.noiseFloor);
    }, ms);
  });
}

// Record until the speaker goes quiet, a time limit is hit, or stop() is called.
export function record({ maxMs = 25000, silenceMs = 2200, noSpeechMs = 9000, minSpeechMs = 350 } = {}) {
  const sampleRate = ctx ? ctx.sampleRate : 48000;
  const chunks = [];
  let total = 0;
  const startedAt = performance.now();
  let speechMs = 0;
  let lastSpeechAt = startedAt;
  let hadSpeech = false;
  let clippedFrames = 0;
  let frames = 0;
  let stopped = false;
  let resolveFn;
  const threshold = Math.max(0.012, (micState.noiseFloor || 0.006) * 2.8);

  const promise = new Promise((r) => { resolveFn = r; });

  function finish(reason) {
    if (stopped) return;
    stopped = true;
    sinks.delete(sink);
    const merged = mergeChunks(chunks, total);
    const pcm16k = downsample(merged, sampleRate, 16000);
    resolveFn({
      wav: total ? encodeWav(pcm16k, 16000) : null,
      durationMs: (total / sampleRate) * 1000,
      hadSpeech,
      reason,
      clipped: frames > 0 && clippedFrames / frames > 0.05
    });
  }

  const sink = {
    push(buf, rms, peak) {
      if (stopped) return;
      chunks.push(buf);
      total += buf.length;
      frames++;
      if (peak > 0.98) clippedFrames++;
      const now = performance.now();
      if (rms > threshold) {
        speechMs += (buf.length / sampleRate) * 1000;
        lastSpeechAt = now;
        if (speechMs >= minSpeechMs) hadSpeech = true;
      }
      const elapsed = now - startedAt;
      if (hadSpeech && now - lastSpeechAt > silenceMs) finish('silence');
      else if (!hadSpeech && elapsed > noSpeechMs) finish('nospeech');
      else if (elapsed > maxMs) finish('max');
    }
  };

  if (!ctx) {
    setTimeout(() => finish('nomic'), 0);
  } else {
    sinks.add(sink);
  }
  return { promise, stop: (reason = 'manual') => finish(reason) };
}

function mergeChunks(chunks, total) {
  const out = new Float32Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

function downsample(input, fromRate, toRate) {
  if (fromRate === toRate || !input.length) return input;
  const ratio = fromRate / toRate;
  const length = Math.floor(input.length / ratio);
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const pos = i * ratio;
    const i0 = Math.floor(pos);
    const i1 = Math.min(i0 + 1, input.length - 1);
    const frac = pos - i0;
    out[i] = input[i0] * (1 - frac) + input[i1] * frac;
  }
  return out;
}

function encodeWav(samples, sampleRate) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeStr = (offset, s) => { for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i)); };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([view], { type: 'audio/wav' });
}
