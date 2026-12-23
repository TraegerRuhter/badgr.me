#!/usr/bin/env python3
"""Make every sound in the app from scratch: 21 melodies and the clock tick. No samples, no licences."""
import math
import os
import random
import struct
import subprocess
import wave

SR = 22050
OUT = os.path.join(os.path.dirname(__file__), "..", "assets", "sounds")
os.makedirs(OUT, exist_ok=True)


def note_freq(name: str) -> float:
    semi = {"C": -9, "D": -7, "E": -5, "F": -4, "G": -2, "A": 0, "B": 2}[name[0]]
    idx = 1
    if len(name) > 2 and name[1] == "#":
        semi += 1
        idx = 2
    octave = int(name[idx:])
    return 440.0 * (2.0 ** ((semi + (octave - 4) * 12) / 12.0))


def add_tone(buf, t0, dur, f0, f1=None, kind="sine", gain=0.25, attack=0.008, vibrato=0.0):
    i0 = max(0, int(t0 * SR))
    n = max(1, int(dur * SR))
    if i0 + n > len(buf):
        buf.extend([0.0] * (i0 + n - len(buf)))
    phase = 0.0
    a_samp = max(1, int(attack * SR))
    for k in range(n):
        frac = k / n
        t = k / SR
        f = f0 * ((f1 / f0) ** frac) if f1 else f0
        if vibrato:
            f += vibrato * math.sin(2.0 * math.pi * 6.0 * t)
        phase += 2.0 * math.pi * f / SR
        if kind == "sine":
            s = math.sin(phase)
        elif kind == "square":
            s = 1.0 if math.sin(phase) >= 0 else -1.0
        elif kind == "saw":
            s = 2.0 * ((phase / (2.0 * math.pi)) % 1.0) - 1.0
        else:  # triangle
            p = (phase / (2.0 * math.pi)) % 1.0
            s = 4.0 * p if p < 0.25 else (2.0 - 4.0 * p if p < 0.75 else -4.0 + 4.0 * p)
        env = min(1.0, k / a_samp) * math.exp(-4.5 * frac)
        buf[i0 + k] += s * gain * env


def add_bell(buf, t0, f, dur=1.4, gain=0.24):
    for i, m in enumerate([1.0, 2.76, 5.4, 8.93]):
        add_tone(buf, t0, dur / (i + 1), f * m, gain=gain / (i + 1.5), attack=0.003)


def write_wav(name: str, buf, loud=0.9):
    peak = max((abs(x) for x in buf), default=1.0)
    scale = loud / max(peak, 1e-6)
    pcm = struct.pack("<" + "h" * len(buf), *(max(-32767, min(32767, int(x * scale * 32767))) for x in buf))
    path = os.path.join(OUT, f"{name}.wav")
    with wave.open(path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm)


def longer(name: str):
    """Repeats for the lock screen, where a notification plays its file once. iOS stops at 30 seconds."""
    with wave.open(os.path.join(OUT, f"{name}.wav"), "rb") as wf:
        once = wf.readframes(wf.getnframes()) + b"\0\0" * int(SR * 0.25)
    whole = max(1, int(28 * SR * 2 / len(once)))
    for tag, times in (("2", min(2, whole)), ("4", min(4, whole)), ("long", whole)):
        path = os.path.join(OUT, f"{name}-{tag}.caf")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "s16le", "-ar", str(SR), "-ac", "1", "-i", "-", "-c:a", "adpcm_ima_qt", "-bitexact", path], input=once * times, check=True)


def build_all():
    def render(fn):
        b = []
        fn(b)
        return b

    # Alarmed
    def alarmed(b):
        for i in range(4):
            add_tone(b, i * 0.36, 0.16, 880, kind="square", gain=0.14)
            add_tone(b, i * 0.36 + 0.18, 0.16, 660, kind="square", gain=0.14)

    def beeper(b):
        for g in range(2):
            for i in range(4):
                add_tone(b, g * 0.8 + i * 0.1, 0.06, 2093, kind="square", gain=0.12)

    def classic_bell(b):
        for i in range(10):
            add_bell(b, i * 0.09, 1250, 0.25, 0.16)

    def chime(b):
        add_bell(b, 0.0, note_freq("E5"), 1.3, 0.26)
        add_bell(b, 0.35, note_freq("C5"), 1.5, 0.26)

    # Electric SFX
    def laser(b):
        for i in range(3):
            add_tone(b, i * 0.22, 0.2, 1800, 200, kind="saw", gain=0.16)

    def zap(b):
        add_tone(b, 0.0, 0.5, 90, 1400, kind="saw", gain=0.18)
        add_tone(b, 0.5, 0.3, 1400, 60, kind="square", gain=0.14)

    def robot(b):
        for i, f in enumerate([523, 659, 784, 1047, 784, 659]):
            add_tone(b, i * 0.11, 0.09, f, kind="square", gain=0.13)

    def warp(b):
        add_tone(b, 0.0, 1.2, 120, 2400, kind="triangle", gain=0.22, vibrato=30.0)

    def sonar(b):
        add_tone(b, 0.0, 1.4, 1320, gain=0.3, attack=0.002)
        add_tone(b, 0.7, 0.7, 1320, gain=0.1, attack=0.002)

    def arcade(b):
        add_tone(b, 0.0, 0.08, note_freq("B5"), kind="square", gain=0.14)
        add_tone(b, 0.08, 0.4, note_freq("E6"), kind="square", gain=0.14)

    # Animals
    def cricket(b):
        for g in range(3):
            for i in range(6):
                add_tone(b, g * 0.45 + i * 0.035, 0.025, 4600, gain=0.14, attack=0.002)

    def bird(b):
        for i, (a, c) in enumerate([(2600, 3800), (3000, 2200), (2800, 4200), (3600, 2400), (3200, 4400)]):
            add_tone(b, i * 0.13, 0.1, a, c, gain=0.18, attack=0.004)

    def cuckoo(b):
        for i in range(2):
            add_tone(b, i * 0.8, 0.25, note_freq("E5"), gain=0.26, attack=0.02)
            add_tone(b, i * 0.8 + 0.3, 0.35, note_freq("C#5"), gain=0.26, attack=0.02)

    def frog(b):
        for i in range(3):
            for k in range(4):
                add_tone(b, i * 0.45 + k * 0.035, 0.03, 160, 110, kind="square", gain=0.2)

    def owl(b):
        add_tone(b, 0.0, 0.35, 420, 380, gain=0.3, attack=0.05)
        add_tone(b, 0.5, 0.25, 440, gain=0.25, attack=0.04)
        add_tone(b, 0.8, 0.55, 430, 360, gain=0.3, attack=0.05)

    # Chimes & Bells
    def doorbell(b):
        add_bell(b, 0.0, note_freq("E5"), 1.2)
        add_bell(b, 0.55, note_freq("C5"), 1.6)

    def marimba(b):
        for i, n in enumerate(["C5", "E5", "G5", "C6", "G5", "E5"]):
            f = note_freq(n)
            add_tone(b, i * 0.13, 0.35, f, gain=0.3, attack=0.002)
            add_tone(b, i * 0.13, 0.08, f * 4, gain=0.06, attack=0.001)

    def triangle(b):
        for i in range(3):
            add_bell(b, i * 0.5, 2400, 0.9, 0.16)

    def harp(b):
        for i, n in enumerate(["C4", "E4", "G4", "B4", "D5", "F5", "A5", "C6"]):
            add_tone(b, i * 0.06, 1.2, note_freq(n), kind="triangle", gain=0.16, attack=0.003)

    # The loud one. Two horns a semitone apart, so they grind against each other.
    def klaxon(b):
        for i in range(3):
            for f in (311, 330, 622):
                add_tone(b, i * 0.62, 0.5, f, f * 1.03, kind="saw", gain=0.2, attack=0.01)

    # A cross badger: a rough growl, then three chitters.
    def badger(b):
        rnd = random.Random(7)
        n = int(0.75 * SR)
        phase = low = 0.0
        for k in range(n):
            t = k / SR
            phase += (92 + 26 * math.sin(2 * math.pi * 2.1 * t) + rnd.uniform(-14, 14)) / SR
            low += 0.22 * (rnd.uniform(-1, 1) - low)
            rattle = 0.55 + 0.45 * math.sin(2 * math.pi * 31 * t)
            env = min(1.0, k / (0.05 * SR)) * min(1.0, (n - k) / (0.18 * SR))
            b.append((0.6 * (2 * (phase % 1.0) - 1) + 0.9 * low) * rattle * env * 0.4)
        for i in range(3):
            for j in range(4):
                add_tone(b, 0.85 + i * 0.24 + j * 0.03, 0.028, 780 - 60 * j, 420, kind="saw", gain=0.24, attack=0.002)

    def tick(b):
        add_tone(b, 0.0, 0.018, 2300, 900, kind="triangle", gain=0.3, attack=0.001)

    melodies = {
        "tick": tick,
        "klaxon": klaxon,
        "badger": badger,
        "alarmed": alarmed,
        "beeper": beeper,
        "classic-bell": classic_bell,
        "chime": chime,
        "laser": laser,
        "zap": zap,
        "robot": robot,
        "warp": warp,
        "sonar": sonar,
        "arcade": arcade,
        "cricket": cricket,
        "bird": bird,
        "cuckoo": cuckoo,
        "frog": frog,
        "owl": owl,
        "doorbell": doorbell,
        "marimba": marimba,
        "triangle": triangle,
        "harp": harp,
    }
    for name, fn in melodies.items():
        write_wav(name, render(fn), 0.35 if name == "tick" else 0.9)
        if name != "tick":
            longer(name)
    print(f"Generated {len(melodies)} WAV sounds in {OUT}")


if __name__ == "__main__":
    build_all()
