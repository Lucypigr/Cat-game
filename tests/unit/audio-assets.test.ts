import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SQUEAK_FILES } from '../../src/audio';

/** Minimal WAV parser: checks the shipped squeaks are short, mono PCM and not clipped. */
function parseWav(buf: Buffer) {
  expect(buf.toString('ascii', 0, 4)).toBe('RIFF');
  expect(buf.toString('ascii', 8, 12)).toBe('WAVE');
  let o = 12;
  let fmt: { ch: number; rate: number; bits: number } | null = null;
  let data: Buffer | null = null;
  while (o < buf.length) {
    const id = buf.toString('ascii', o, o + 4);
    const size = buf.readUInt32LE(o + 4);
    if (id === 'fmt ') fmt = { ch: buf.readUInt16LE(o + 10), rate: buf.readUInt32LE(o + 12), bits: buf.readUInt16LE(o + 22) };
    if (id === 'data') data = buf.subarray(o + 8, o + 8 + size);
    o += 8 + size + (size % 2);
  }
  return { fmt: fmt!, data: data! };
}

describe('squeak recordings', () => {
  for (const f of SQUEAK_FILES) {
    it(f, () => {
      const { fmt, data } = parseWav(readFileSync(new URL(`../../public/audio/${f}`, import.meta.url)));
      expect(fmt).toEqual({ ch: 1, rate: 44100, bits: 16 });
      const n = data.length / 2;
      const dur = n / fmt.rate;
      expect(dur).toBeGreaterThan(0.1);
      expect(dur).toBeLessThan(0.4); // short chirps only, nothing continuous
      let peak = 0;
      for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(data.readInt16LE(i * 2)));
      expect(peak / 32768).toBeLessThan(0.9); // headroom, no clipping
      // starts and ends at silence (fades)
      expect(Math.abs(data.readInt16LE(0))).toBeLessThan(200);
      expect(Math.abs(data.readInt16LE((n - 1) * 2))).toBeLessThan(200);
    });
  }
});
