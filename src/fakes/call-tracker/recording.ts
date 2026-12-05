// A short made-up recording: a few seconds of tones as a WAV file, the same for the same call every time.

const sampleRate = 8000;

function hash(text: string): number {
  let h = 2166136261;
  for (const char of text) h = Math.imul(h ^ (char.codePointAt(0) ?? 0), 16777619);
  return h >>> 0;
}

export function recordingFor(callId: string, seconds = 2): Uint8Array<ArrayBuffer> {
  const samples = sampleRate * seconds;
  const bytes = new Uint8Array(44 + samples * 2);
  const view = new DataView(bytes.buffer);
  const text = (at: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(at + i, value.charCodeAt(i));
  };
  text(0, "RIFF");
  view.setUint32(4, 36 + samples * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples * 2, true);

  const h = hash(callId);
  const tones = [220 + (h % 220), 330 + ((h >>> 8) % 220), 440 + ((h >>> 16) % 220)];
  const perTone = Math.floor(samples / tones.length);
  for (let i = 0; i < samples; i++) {
    const tone = tones[Math.min(tones.length - 1, Math.floor(i / perTone))] ?? 440;
    const sample = Math.sin((2 * Math.PI * tone * i) / sampleRate) * 0.3;
    view.setInt16(44 + i * 2, Math.round(sample * 32767), true);
  }
  return bytes;
}
