// A short made-up recording: a few seconds of soft tones as a WAV file, the
// same every time for the same call.

import { createRandom, hashString } from './random.ts'

const sampleRate = 8000

export function recordingFor(callId: string): Buffer {
  const random = createRandom(hashString(callId))
  const seconds = random.int(2, 4)
  const samples = seconds * sampleRate
  const data = Buffer.alloc(samples)
  // Two alternating tones, like two voices taking turns.
  const tones = [random.int(180, 260), random.int(280, 380)]
  const turn = sampleRate / 2
  for (let i = 0; i < samples; i++) {
    const tone = tones[Math.floor(i / turn) % tones.length] ?? 220
    const fade = Math.min(1, (i % turn) / 400, (turn - (i % turn)) / 400)
    const value = Math.sin((2 * Math.PI * tone * i) / sampleRate) * 0.4 * fade
    data[i] = Math.round(128 + value * 127)
  }
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + data.length, 4)
  header.write('WAVE', 8)
  header.write('fmt ', 12)
  header.writeUInt32LE(16, 16) // fmt chunk size
  header.writeUInt16LE(1, 20) // PCM
  header.writeUInt16LE(1, 22) // mono
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(sampleRate, 28) // bytes per second
  header.writeUInt16LE(1, 32) // block align
  header.writeUInt16LE(8, 34) // bits per sample
  header.write('data', 36)
  header.writeUInt32LE(data.length, 40)
  return Buffer.concat([header, data])
}
