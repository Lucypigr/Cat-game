"""Cut and normalise short mouse squeaks from the Freesound CC0 recording.

Source: "Mice Squeaks" by berboberbo, https://freesound.org/s/727114/ (CC0 1.0)
Usage:  python3 -I scripts/process_squeaks.py <source.mp3|wav> <out_dir>

Steps: decode with ffmpeg -> mono 44.1 kHz -> high-pass (remove floor rumble)
-> gentle low-pass 14 kHz -> cut each squeak -> fade in/out -> peak -3 dBFS
-> 16-bit PCM WAV.  No pitch shifting, no synthesis.
"""
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np

SR = 44100
# Approximate windows (seconds) of individual squeaks found by spectrogram.
WINDOWS = [(1.40, 1.75), (2.28, 2.66), (4.34, 4.60), (4.60, 4.95), (5.02, 5.45)]


def decode(path: str) -> np.ndarray:
    raw = subprocess.run(
        ["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", path, "-ac", "1", "-ar", str(SR),
         "-af", "highpass=f=1600,highpass=f=1600,lowpass=f=14000", "-f", "f32le", "-"],
        check=True, capture_output=True, timeout=60,
    ).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()


def trim(seg: np.ndarray) -> np.ndarray:
    hop = int(SR * 0.005)
    env = np.array([np.sqrt(np.mean(seg[i:i + hop] ** 2)) for i in range(0, len(seg) - hop, hop)])
    thr = max(np.percentile(env, 15) * 3, env.max() * 0.06)
    on = np.where(env > thr)[0]
    a = max(0, on[0] * hop - int(0.012 * SR))
    b = min(len(seg), (on[-1] + 1) * hop + int(0.045 * SR))
    return seg[a:b]


def finish(seg: np.ndarray) -> np.ndarray:
    seg = seg - seg.mean()
    fi, fo = int(0.006 * SR), int(0.04 * SR)
    seg[:fi] *= np.linspace(0, 1, fi) ** 2
    seg[-fo:] *= np.linspace(1, 0, fo) ** 2
    return seg / np.abs(seg).max() * 10 ** (-3 / 20)


def write(path: Path, seg: np.ndarray) -> None:
    pcm = (np.clip(seg, -1, 1) * 32767).astype("<i2")
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def main() -> None:
    src, out = sys.argv[1], Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    x = decode(src)
    for i, (a, b) in enumerate(WINDOWS, 1):
        seg = finish(trim(x[int(a * SR):int(b * SR)]))
        p = out / f"squeak-{i}.wav"
        write(p, seg)
        print(f"{p.name}: {len(seg) / SR * 1000:.0f} ms")


if __name__ == "__main__":
    main()
