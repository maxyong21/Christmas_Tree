"""Renders AURORA's soundtrack and sound effects from CC0 orchestra samples.

    python scripts/audio/render_score.py <samples-dir> [--only=music|sfx]

Development tool only (needs numpy, scipy and ffmpeg); the app ships the finished files.

The score is an original orchestration built on the four-note ostinato of Mykola Leontovych's
"Shchedryk" (1916, public domain). Harmony, counter-melodies and orchestration were written for
AURORA. It does not use Peter Wilhousky's lyrics or arrangement ("Carol of the Bells", 1936).

  build.mp3  soft strings swelling to 2.2 s (where assembly completes), then a held pulse
  main.mp3   starts ON the climax; 150 bpm, 3/4, G minor, ending in G major
"""
import os
import re
import subprocess
import sys
import tempfile
import warnings
from functools import lru_cache

import numpy as np
from scipy.io import wavfile
from scipy.ndimage import map_coordinates, minimum_filter1d, uniform_filter1d
from scipy.signal import butter, fftconvolve, sosfilt

warnings.filterwarnings('ignore', category=wavfile.WavFileWarning)

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'audio')
SR = 44100
BEAT = 60 / 150
BAR = 3 * BEAT
WIDTH = 0.7  # stereo width; below 1 keeps the mix solid on small speakers
ASSEMBLY = 2.2  # seconds from closing the fist to the assembled tree

PC = {'C': 0, 'C#': 1, 'D': 2, 'D#': 3, 'Eb': 3, 'E': 4, 'F': 5, 'F#': 6, 'G': 7, 'G#': 8, 'A': 9, 'A#': 10, 'Bb': 10, 'B': 11}


def n(name):
    """Note name to MIDI number (C4 = 60)."""
    m = re.fullmatch(r'([A-G][#b]?)(-?\d)', name)
    return PC[m[1]] + 12 * (int(m[2]) + 1)


# ----------------------------- Sampler -----------------------------

VS = 'VSCO-2-CE/'
ID = 'VCSL/Idiophones/Struck Idiophones/'
# name: (folder, octave correction of the file labels, release in seconds)
INSTRUMENTS = {
    'vln_spic': (VS + 'Strings/Violin Section/Spic', 1, 0.12),
    'vln_sus': (VS + 'Strings/Violin Section/susVib', 1, 0.35),
    'vln_trem': (VS + 'Strings/Violin Section/Trem', 1, 0.3),
    'vla_spic': (VS + 'Strings/Viola Section/spic', 1, 0.12),
    'vla_sus': (VS + 'Strings/Viola Section/susvib', 1, 0.35),
    'vla_trem': (VS + 'Strings/Viola Section/trem', 1, 0.3),
    'vc_spic': (VS + 'Strings/Cello Section/spic', 1, 0.14),
    'vc_sus': (VS + 'Strings/Cello Section/susvib', 1, 0.4),
    'vc_trem': (VS + 'Strings/Cello Section/trem', 1, 0.3),
    'cb_spic': (VS + 'Strings/Solo Contrabass/Spic', 1, 0.16),
    'cb_sus': (VS + 'Strings/Solo Contrabass/SusVib', 1, 0.4),
    'harp': (VS + 'Strings/Harp', 0, 1.2),
    'horn': (VS + 'Brass/F Horn/sus', 1, 0.3),
    'tbn': (VS + 'Brass/Tenor Trombone/sus', 1, 0.3),
    'tpt': (VS + 'Brass/Trumpet/sus', 1, 0.25),
    'tpt_stac': (VS + 'Brass/Trumpet/stac', 1, 0.12),
    'tuba': (VS + 'Brass/Tuba/sus', 1, 0.3),
    'glock': (VS + 'Percussion/Glock', 1, 1.5),
    'flute': (VS + 'Woodwinds/Flute/susvib', 1, 0.3),
    'tubular': (ID + 'Tubular Bells 2', 1, 2.0),
}
# Principal tones measured from the recordings (the files are not labelled with pitches).
TIMPANI_HZ = {1: 89.7, 2: 122.0, 3: 142.5, 4: 169.0, 5: 191.5}


@lru_cache(maxsize=None)
def load(path):
    """Stereo float sample, trimmed to just before its attack, with the RMS of its first 0.6 s."""
    try:
        rate, x = wavfile.read(path)
        x = x.astype(np.float64) / (np.iinfo(x.dtype).max if x.dtype.kind == 'i' else 1)
        if x.ndim == 1:
            x = np.stack([x, x], 1)
    except ValueError:
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'],
                             capture_output=True, check=True).stdout
        rate, x = SR, np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)
    x = x[:, :2]
    env = np.abs(x).max(1)
    onset = max(0, int(np.argmax(env > env.max() * 0.12)) - int(0.004 * rate))
    x = x[onset:]
    rms = float(np.sqrt((x[: int(0.6 * rate)] ** 2).mean())) + 1e-9
    return rate, x, rms


class Sampler:
    def __init__(self, base):
        self.base = base
        self.zones = {}
        self.counter = 0
        for name, (folder, octave, _) in INSTRUMENTS.items():
            zones = []
            for f in sorted(os.listdir(os.path.join(base, folder))):
                m = re.search(r'(?:^|_)([A-G]#?)(\d)(?:_|\.)', f)
                if not f.endswith('.wav') or not m:
                    continue
                v = re.search(r'_v(\d)', f)
                midi = PC[m[1]] + 12 * (int(m[2]) + 1 + octave)
                zones.append((midi, int(v[1]) if v else 1, os.path.join(base, folder, f)))
            if not zones:
                sys.exit(f'No samples found for {name} in {folder}')
            self.zones[name] = zones

    def pick(self, name, midi, vel):
        nearest = min(abs(z[0] - midi) for z in self.zones[name])
        zones = [z for z in self.zones[name] if abs(z[0] - midi) == nearest]
        layers = sorted({z[1] for z in zones})
        layer = layers[min(len(layers) - 1, int(vel * len(layers)))]
        takes = [z for z in zones if z[1] == layer]
        self.counter += 1
        return takes[self.counter % len(takes)]

    @staticmethod
    def voice(path, semitones, dur, release):
        rate, x, rms = load(path)
        step = 2 ** (semitones / 12) * rate / SR
        length = min(int((dur + release) * SR), int((len(x) - 4) / step))
        pos = np.arange(length) * step
        y = np.stack([map_coordinates(x[:, c], [pos], order=3, mode='constant') for c in (0, 1)], 1)
        fade_in = min(length, int(0.002 * SR))
        y[:fade_in] *= np.linspace(0, 1, fade_in)[:, None]
        hold = min(length, int(dur * SR))
        if length > hold:
            y[hold:] *= (np.cos(np.linspace(0, np.pi, length - hold)) * 0.5 + 0.5)[:, None]
        tail = min(length, int(0.02 * SR))
        y[-tail:] *= np.linspace(1, 0, tail)[:, None]
        return y / rms


def pan_gains(pan):
    a = (pan + 1) * np.pi / 4
    return np.array([np.cos(a), np.sin(a)]) * np.sqrt(2)


class Mix:
    """Named stereo buses. Every note is level-matched, so `vel` alone controls dynamics."""

    def __init__(self, sampler, seconds):
        self.s = sampler
        self.n = int(seconds * SR)
        self.buses = {}
        self.rng = np.random.default_rng(1225)

    def add(self, bus, y, t, gain, pan=0.0):
        buf = self.buses.setdefault(bus, np.zeros((self.n, 2)))
        i = int(round(t * SR))
        if i < 0:
            y, i = y[-i:], 0
        m = min(len(y), self.n - i)
        if m > 0:
            buf[i:i + m] += y[:m] * gain * pan_gains(pan)

    def note(self, inst, pitch, t, dur, vel, pan=0.0, bus=None, tight=False):
        midi = n(pitch) if isinstance(pitch, str) else pitch
        zone = self.s.pick(inst, midi, vel)
        if not tight:  # human timing and touch
            t = max(0.0, t + self.rng.normal(0, 0.005))
            vel *= 10 ** (self.rng.normal(0, 0.5) / 20)
        y = self.s.voice(zone[2], midi - zone[0], dur, INSTRUMENTS[inst][2])
        self.add(bus or inst.split('_')[0], y, t, 0.1 * vel ** 1.6, pan)

    def hit(self, path, t, vel, pan=0.0, bus='perc', semitones=0.0, dur=12.0):
        y = self.s.voice(os.path.join(self.s.base, path), semitones, dur, 0.5)
        self.add(bus, y, t, 0.1 * vel ** 1.6, pan)

    def timpani(self, pitch, t, vel):
        hz = 440 * 2 ** ((n(pitch) - 69) / 12)
        drum = min(TIMPANI_HZ, key=lambda d: abs(np.log2(TIMPANI_HZ[d] / hz)))
        layers = [1, 3] if drum == 1 else [1, 3, 4]
        v = layers[min(len(layers) - 1, int(vel * len(layers)))]
        self.s.counter += 1
        path = f'{VS}Percussion/Timpani/Timpani{drum}_Hit_v{v}_rr{1 + self.s.counter % 2}_Sum.wav'
        if not os.path.exists(os.path.join(self.s.base, path)):
            path = path.replace('_rr2_', '_rr1_')
        self.hit(path, t, vel, 0.15, 'timp', 12 * np.log2(hz / TIMPANI_HZ[drum]), 2.5)


def hall(seconds=2.4, seed=7):
    """Synthetic concert-hall impulse response: early reflections and a darkening stereo tail."""
    rng = np.random.default_rng(seed)
    length = int(seconds * 1.3 * SR)
    t = np.arange(length) / SR
    ir = np.zeros((length, 2))
    for lo, hi, decay in ((60, 400, 1.1), (400, 2500, 1.0), (2500, 7000, 0.6), (7000, 14000, 0.32)):
        sos = butter(2, [lo, hi], 'band', fs=SR, output='sos')
        ir += sosfilt(sos, rng.normal(size=(length, 2)), axis=0) * np.exp(-6.9 * t / (seconds * decay))[:, None]
    ir[: int(0.028 * SR)] = 0
    ir /= np.sqrt((ir ** 2).sum(0))
    for ms, g in ((11, 0.3), (17, 0.24), (23, 0.2), (31, 0.15)):
        ir[int(ms * SR / 1000), 0] += g
        ir[int((ms + 3) * SR / 1000), 1] += g
    return ir


# bus: (fader dB, reverb send, high-pass Hz)
DESK = {
    'vln': (0, 0.42, 160), 'vla': (-1, 0.4, 110), 'vc': (0, 0.36, 55), 'cb': (0, 0.25, 35), 'harp': (0, 0.45, 70),
    'horn': (-1, 0.5, 70), 'tbn': (-3, 0.4, 60), 'tpt': (-3.5, 0.42, 150), 'tuba': (-4, 0.3, 35),
    'timp': (1, 0.35, 40), 'perc': (-1, 0.35, 28), 'cym': (-8, 0.3, 250), 'glock': (-9, 0.5, 400),
    'flute': (-2, 0.5, 200), 'bells': (-7, 0.5, 180),
}


def mixdown(mix, fade_out=0.0):
    ir = hall()
    out = np.zeros((mix.n, 2))
    for name, buf in mix.buses.items():
        fader, send, hp = DESK[name]
        buf = sosfilt(butter(2, hp, 'high', fs=SR, output='sos'), buf, axis=0) * 10 ** (fader / 20)
        out += buf
        for c in (0, 1):
            out[:, c] += send * fftconvolve(buf[:, c], ir[:, c])[: mix.n]
    mid, side = out.mean(1), (out[:, 0] - out[:, 1]) / 2 * WIDTH
    out = np.stack([mid + side, mid - side], 1)
    if fade_out:
        k = int(fade_out * SR)
        out[-k:] *= (np.cos(np.linspace(0, np.pi, k)) * 0.5 + 0.5)[:, None]
    return out


def limit(x, ceiling):
    """Look-ahead peak limiter: smooth gain riding, never clips."""
    gain = np.minimum(1, ceiling / np.maximum(np.abs(x).max(1), 1e-9))
    w = int(0.012 * SR)
    return x * uniform_filter1d(minimum_filter1d(gain, 2 * w + 1), w)[:, None]


# ----------------------------- Score -----------------------------

OSTINATO = ((0, 1, 'Bb'), (1, 0.5, 'A'), (1.5, 0.5, 'Bb'), (2, 1, 'G'))  # Leontovych's motif (beat, length, note)
CHORDS = {
    'Gm': ('G', 'Bb', 'D'), 'F': ('F', 'A', 'C'), 'Eb': ('Eb', 'G', 'Bb'), 'D': ('D', 'F#', 'A'),
    'Cm': ('C', 'Eb', 'G'), 'Bb': ('Bb', 'D', 'F'), 'G': ('G', 'B', 'D'),
}


def near(name, low):
    """Lowest MIDI note with this name at or above `low`."""
    return low + (PC[name] - low) % 12


def voicing(chord, low):
    return sorted(near(x, low) for x in CHORDS[chord])


def ostinato(m, inst, octave, t, vel, pan=0.0, major=False, length=None, tight=False):
    for beat, dur, name in OSTINATO:
        pitch = ('B' if major and name == 'Bb' else name) + str(octave)
        accent = 1.0 if beat == 0 else 0.86
        m.note(inst, pitch, t + beat * BEAT, (length or dur * 0.9) * BEAT, vel * accent, pan, tight=tight and beat == 0)


def compose_main(sampler):
    m = Mix(sampler, 60 * BAR + 3.5)
    crash = ID + 'Clash Cymbals 1/cymbal_crash1_%s.wav'
    drum = 'VCSL/Membranophones/Struck Membranophones/Bass Drum 1/BDrumNew_hit_v%d_rr1_Sum.wav'

    def at(bar, beat=0.0):
        return bar * BAR + beat * BEAT

    def pad(bar, chord, vel, upper=True):
        root, t, dur = CHORDS[chord][0], at(bar), BAR * 0.97
        m.note('cb_sus', near(root, 28), t, dur, vel, 0.35)
        m.note('vc_sus', near(root, 40), t, dur, vel, 0.3)
        for i, p in enumerate(voicing(chord, 55)):
            m.note('vla_sus', p, t, dur, vel * 0.8, 0.1 + 0.05 * i)
        if upper:
            for p in voicing(chord, 67)[:2]:
                m.note('vln_sus', p, t, dur, vel * 0.7, -0.35)

    def brass(bar, chord, vel, dur=BAR * 0.95):
        root, t, tight = CHORDS[chord][0], at(bar), bar == 0
        m.note('tuba', near(root, 31), t, dur, vel, 0.25, tight=tight)
        m.note('tbn', near(root, 43), t, dur, vel, 0.3, tight=tight)
        for p in voicing(chord, 50)[1:]:
            m.note('tbn', p, t, dur, vel * 0.85, 0.35, tight=tight)
        for i, p in enumerate(voicing(chord, 58)):
            m.note('horn', p, t, dur, vel * 0.95, -0.25 + 0.06 * i, tight=tight)

    def drive(bar, chord, vel):
        """Low strings pushing the 3/4 pulse."""
        triad = CHORDS[chord]
        for i in range(6):
            accent = 1.0 if i % 2 == 0 else 0.7
            p = near(triad[0] if i in (0, 3, 4) else triad[2], 43)
            m.note('vc_spic', p, at(bar, i / 2), BEAT * 0.4, vel * accent, 0.3, tight=bar == 0 and i == 0)
            if i % 2 == 0:
                m.note('cb_spic', near(triad[0], 28), at(bar, i / 2), BEAT * 0.5, vel * accent, 0.35)

    def melody(bar, line, voices, vel, pan):
        beat = 0.0
        for pitch, dur in line:
            for inst, shift in voices:
                m.note(inst, n(pitch) + shift, at(bar, beat), dur * BEAT * 0.96, vel, pan)
            beat += dur

    def root_drum(bar, chord, vel):
        root = CHORDS[chord][0]
        m.timpani(root + ('2' if root in ('F', 'G', 'Bb') else '3'), at(bar), vel)

    # A: the climax, on the very first sample (bars 0-7)
    m.hit(crash % 'ff2', 0, 0.95, -0.1, 'cym')
    m.hit(drum % 7, 0, 1.0)
    for bar, chord in enumerate(['Gm', 'F', 'Eb', 'D'] * 2):
        first = bar == 0
        ostinato(m, 'vln_spic', 5, at(bar), 0.95, -0.4, tight=first)
        ostinato(m, 'vln_spic', 4, at(bar), 0.85, -0.3, tight=first)
        ostinato(m, 'vla_spic', 4, at(bar), 0.8, 0.1, tight=first)
        ostinato(m, 'tpt_stac', 5, at(bar), 0.8, 0.15, tight=first)
        ostinato(m, 'glock', 6, at(bar), 0.5, -0.2, tight=first)
        brass(bar, chord, 0.95 if bar % 4 == 0 else 0.82)
        drive(bar, chord, 0.85)
        root_drum(bar, chord, 0.9)
        m.timpani('D3', at(bar, 2), 0.65)
        if bar % 2 == 0 and bar:
            m.hit(drum % 5, at(bar), 0.8)
    m.hit(crash % 'mf1', at(4), 0.75, 0.1, 'cym')

    # B: the motif drives on, horns answer (bars 8-15)
    answer = [[('G4', 3)], [('Bb4', 2), ('A4', 1)], [('G4', 3)], [('Eb4', 2), ('F4', 1)],
              [('G4', 2), ('Bb4', 1)], [('A4', 2), ('C5', 1)], [('Bb4', 2), ('A4', 1)], [('A4', 2), ('F#4', 1)]]
    for i, chord in enumerate(['Gm', 'Gm', 'Cm', 'Cm', 'Eb', 'F', 'Gm', 'D']):
        bar, grow = 8 + i, 0.06 * max(0, i - 3)
        ostinato(m, 'vln_spic', 5, at(bar), 0.68 + grow, -0.4)
        ostinato(m, 'vla_spic', 4, at(bar), 0.62 + grow, 0.1)
        drive(bar, chord, 0.64 + grow)
        pad(bar, chord, 0.5 + grow, upper=False)
        melody(bar, answer[i], [('horn', 0), ('horn', -12)], 0.72 + grow, -0.25)
        root_drum(bar, chord, 0.5 + grow)
        if i >= 6:
            for b in (1, 2, 2.5):
                m.timpani('D3', at(bar, b), 0.5 + 0.08 * b)
    m.hit(ID + 'Suspended Cymbal 1/susCymb1_cresc_2s.wav', at(16) - 2.0, 0.65, 0, 'cym')

    # C: the grand statement, trumpets and horns sing over everything (bars 16-27)
    theme = [[('G5', 2), ('A5', 1)], [('Bb5', 3)], [('F5', 2), ('D5', 1)], [('C5', 3)],
             [('D5', 2), ('G5', 1)], [('G5', 2), ('F5', 1)], [('Eb5', 2), ('C5', 1)], [('D5', 3)],
             [('Bb5', 3)], [('G5', 2), ('Bb5', 1)], [('G5', 2), ('Eb5', 1)], [('F#5', 2), ('A5', 1)]]
    for i, chord in enumerate(['Gm', 'Eb', 'Bb', 'F', 'Gm', 'Eb', 'Cm', 'D', 'Gm', 'Eb', 'Cm', 'D']):
        bar = 16 + i
        ostinato(m, 'vln_spic', 5, at(bar), 0.85, -0.45)
        ostinato(m, 'vla_spic', 4, at(bar), 0.8, 0.1)
        ostinato(m, 'glock', 6, at(bar), 0.45, -0.2)
        melody(bar, theme[i], [('tpt', 0)], 0.9, 0.12)
        melody(bar, theme[i], [('vln_sus', 0), ('vln_sus', 12 if i < 4 else 0)], 0.82, -0.35)
        melody(bar, theme[i], [('horn', -12)], 0.85, -0.2)
        brass(bar, chord, 0.84 if i % 4 == 0 else 0.76)
        drive(bar, chord, 0.82)
        root_drum(bar, chord, 0.88)
        m.timpani('D3', at(bar, 2), 0.6)
        if i % 2 == 0:
            m.hit(drum % (7 if i % 4 == 0 else 5), at(bar), 0.92 if i % 4 == 0 else 0.7)
        if i % 4 == 0:
            m.hit(crash % ('ff3' if i == 8 else 'mf2'), at(bar), 0.85, 0.1, 'cym')
            m.note('tubular', 'G5', at(bar), 3, 0.55, 0.3, 'bells')

    # D: the storm passes (bars 28-39)
    calm = [[('D5', 3)], [('C5', 2), ('A4', 1)], [('Bb4', 3)], [('A4', 3)],
            [('G4', 2), ('C5', 1)], [('Bb4', 3)], [('G4', 2), ('Bb4', 1)], [('A4', 3)],
            [('Bb4', 3)], [('Eb5', 2), ('C5', 1)], [('D5', 2), ('A4', 1)], [('G4', 3)]]
    m.hit(crash % 'mp1', at(28), 0.6, 0, 'cym')
    for i, chord in enumerate(['Gm', 'F', 'Eb', 'D', 'Cm', 'Gm', 'Eb', 'D', 'Gm', 'Cm', 'D', 'Gm']):
        bar, v = 28 + i, 0.68 - 0.025 * i
        ostinato(m, 'vln_spic', 5 if i < 6 else 4, at(bar), v, -0.4)
        if i < 8:
            ostinato(m, 'vla_spic', 4, at(bar), v * 0.85, 0.1)
            drive(bar, chord, v * 0.85)
            if i % 2 == 0:
                root_drum(bar, chord, v * 0.75)
        pad(bar, chord, v * 0.85, upper=i >= 4)
        melody(bar, calm[i], [('horn', 0)], v * 0.95, -0.25)

    # E: snow light, with harp, glockenspiel and flute (bars 40-53)
    air = [[('D5', 3)], [('G5', 2), ('F5', 1)], [('Eb5', 3)], [('G5', 3)], [('C5', 2), ('D5', 1)], [('Eb5', 3)],
           [('D5', 3)], [('A5', 2), ('F#5', 1)], [('G5', 3)], [('Bb5', 2), ('G5', 1)], [('Eb5', 2), ('G5', 1)],
           [('F#5', 3)], [('G5', 3)], [('D5', 3)]]
    for i, chord in enumerate(['Gm', 'Gm', 'Eb', 'Eb', 'Cm', 'Cm', 'D', 'D', 'Gm', 'Eb', 'Cm', 'D', 'Gm', 'Gm']):
        bar = 40 + i
        ostinato(m, 'harp', 5, at(bar), 0.46 - 0.006 * i, -0.3, length=2.5)
        if i % 2 == 0 or i > 8:
            ostinato(m, 'glock', 6, at(bar), 0.34, 0.25, length=3)
        root = near(CHORDS[chord][0], 43)
        for k, p in enumerate([root, root + 7, root + 12]):
            m.note('harp', p, at(bar, k), 3 * BEAT, 0.38 - 0.005 * i, -0.2)
        pad(bar, chord, 0.4 - 0.008 * i)
        melody(bar, air[i], [('flute', 0)], 0.46 - 0.006 * i, 0.2)

    # F: home, in G major (bars 54-59); the motif itself turns major and comes to rest
    for bar, chord, line in ((54, 'Eb', [('G4', 3)]), (55, 'Cm', [('Eb4', 2), ('D4', 1)])):
        pad(bar, chord, 0.4)
        ostinato(m, 'harp', 5, at(bar), 0.36, -0.3, length=2.5)
        melody(bar, line, [('horn', 0)], 0.45, -0.25)
    ostinato(m, 'harp', 5, at(56), 0.34, -0.3, major=True, length=3)
    ostinato(m, 'glock', 6, at(56), 0.28, 0.25, major=True, length=3)
    for inst, pitches, v, p in (('cb_sus', ['G1'], 0.34, 0.35), ('vc_sus', ['G2', 'D3'], 0.32, 0.3),
                                ('vla_sus', ['G3', 'B3', 'D4'], 0.28, 0.1), ('vln_sus', ['G4', 'D5', 'B5'], 0.26, -0.35),
                                ('horn', ['G3', 'D4'], 0.28, -0.2)):
        for pitch in pitches:
            m.note(inst, pitch, at(56), 4 * BAR - 0.6, v, p)
    m.note('tubular', 'G5', at(57), 5, 0.26, 0.2, 'bells')
    for k, pitch in enumerate(['G3', 'D4', 'G4', 'B4', 'D5', 'G5', 'B5', 'D6', 'G6']):
        m.note('harp', pitch, at(58) + k * 0.09, 4, 0.24, -0.4 + 0.1 * k)
    m.note('glock', 'G6', at(58) + 0.85, 4, 0.24, 0.25)
    return mixdown(m, fade_out=3.0)


def compose_build(sampler):
    """Near silence, then a swell. The bar line falls on ASSEMBLY; afterwards the pulse simply continues."""
    m = Mix(sampler, 12)
    end = 11.0
    for inst, pitch, v, p in (('vln_trem', 'D5', 0.55, -0.4), ('vln_trem', 'Bb4', 0.5, -0.3), ('vla_trem', 'G4', 0.5, 0.1),
                              ('vla_trem', 'D4', 0.5, 0.15), ('vc_trem', 'G3', 0.5, 0.3), ('vc_sus', 'G2', 0.55, 0.3),
                              ('cb_sus', 'G1', 0.5, 0.35)):
        for t in np.arange(0, end, 2.4):  # overlapping bows
            m.note(inst, pitch, t, 2.5, v, p)
    for t in np.arange(ASSEMBLY - BAR, end - BAR, BAR):
        ostinato(m, 'vln_spic', 5, t, 0.62, -0.4)
        ostinato(m, 'vla_spic', 4, t, 0.5, 0.1)
    for k, pitch in enumerate(['G4', 'Bb4', 'D5', 'G5', 'Bb5', 'D6', 'G6']):
        m.note('harp', pitch, 0.25 + 0.11 * k, 2, 0.42, -0.3 + 0.1 * k)
    for k in range(6):
        m.timpani('D3', ASSEMBLY - BEAT * (3 - k / 2), 0.3 + 0.07 * k)
    cymbal = ID + 'Suspended Cymbal 1/susCymb1_cresc_2s.wav'
    rate, x, _ = load(os.path.join(sampler.base, cymbal))
    k = int(0.02 * rate)
    peak = int(np.argmax(np.convolve(np.abs(x).max(1), np.ones(k) / k, 'same'))) / rate
    m.hit(cymbal, ASSEMBLY - peak, 0.7, 0, 'cym')
    out = mixdown(m, fade_out=1.0)
    t = np.arange(len(out)) / SR
    swell = (0.12 + 0.88 * np.clip(t / ASSEMBLY, 0, 1) ** 1.7) * np.clip(t / 0.25, 0, 1)
    after = t > ASSEMBLY
    swell[after] *= 0.75 + 0.25 * np.exp(-(t[after] - ASSEMBLY) * 2)
    return out * swell[:, None]


# ----------------------------- Sound effects -----------------------------

def effects(sampler):
    """name -> (audio, peak level in dBFS)"""
    out = {}

    # Sparkle: a bell-tree stroke with a rising glockenspiel shimmer, in the score's key.
    m = Mix(sampler, 3.4)
    m.hit(ID + 'Bell Tree/Stroke/BellTree_Stroke_3_Mid.wav', 0.0, 0.6, 0.1, 'bells', 0, 2.2)
    for k, pitch in enumerate(['D6', 'G6', 'Bb6', 'D7', 'G7', 'Bb7']):
        m.note('glock', pitch, 0.12 + 0.17 * k, 1.5, 0.34, -0.5 + 0.2 * k)
    out['sparkle'] = (mixdown(m, 0.8), -9)

    # Chime: a warm tubular bell with its fifth and octave, consonant with G minor.
    m = Mix(sampler, 5.0)
    m.note('tubular', 'G5', 0, 4.0, 0.62, 0, 'bells', tight=True)
    m.note('tubular', 'D6', 0.02, 4.0, 0.4, 0.2, 'bells', tight=True)
    for k, pitch in enumerate(['G6', 'D7', 'G7']):
        m.note('glock', pitch, 0.01 + 0.09 * k, 3, 0.4, -0.2 + 0.2 * k)
    out['chime'] = (mixdown(m, 1.5), -7)

    rng = np.random.default_rng(99)
    ir = hall(1.8, 21)

    def band(x, lo, hi):
        return sosfilt(butter(2, [lo, hi], 'band', fs=SR, output='sos'), x, axis=0)

    def room(x, wet, seconds):
        size = int(seconds * SR)
        x = np.pad(x, ((0, max(0, size - len(x))), (0, 0)))[:size]
        y = x + wet * np.stack([fftconvolve(x[:, c], ir[:, c])[:size] for c in (0, 1)], 1)
        k = int(0.4 * SR)
        y[-k:] *= np.linspace(1, 0, k)[:, None] ** 2
        return y

    # Launch: an airy, distant rise (fully synthesized).
    t = np.arange(SR) / SR
    shape = np.clip(t / 0.12, 0, 1) * np.exp(-2.6 * t)
    air = band(rng.normal(size=(len(t), 2)), 700, 5000) * 0.5
    sweep = np.sin(2 * np.pi * np.cumsum(620 + 900 * t ** 0.8 + 12 * np.sin(2 * np.pi * 17 * t)) / SR) * 0.1
    out['launch'] = (room((air + sweep[:, None]) * shape[:, None], 0.5, 1.6), -16)

    # Explosions: soft low thump, air burst and falling crackle (fully synthesized).
    for i, (f0, crackle) in enumerate(((92, 60), (78, 130), (108, 25)), 1):
        t = np.arange(int(2.4 * SR)) / SR
        thump = np.sin(2 * np.pi * np.cumsum(34 + (f0 - 34) * np.exp(-t * 9)) / SR) * np.exp(-t * 5.5)
        noise = rng.normal(size=(len(t), 2))
        burst = (band(noise, 90, 900) * np.exp(-t * 7)[:, None] * 1.5
                 + band(noise, 900, 6000) * np.exp(-t * 16)[:, None] * 0.5)
        x = thump[:, None] * 0.9 + burst
        for _ in range(crackle):
            when, k = 0.25 + rng.beta(1.4, 2.6) * 1.5, int(rng.uniform(0.002, 0.006) * SR)
            s = int(when * SR)
            pop = rng.normal(size=(k, 1)) * np.exp(-np.arange(k) / (k / 4))[:, None]
            x[s:s + k] += pop * pan_gains(rng.uniform(-0.7, 0.7)) * rng.uniform(0.04, 0.16) * np.exp(-when * 0.9)
        edge = int(0.002 * SR)
        x[:edge] *= np.linspace(0, 1, edge)[:, None]
        out[f'explosion-{i}'] = (room(x, 0.6, 2.8), -8)
    return out


# ----------------------------- Output -----------------------------

def db(v):
    return 10 ** (v / 20)


def encode(x, path, kbps):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        wav = os.path.join(tmp, 'x.wav')
        wavfile.write(wav, SR, x.astype(np.float32))
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-map_metadata', '-1', '-c:a', 'libmp3lame',
                        '-b:a', f'{kbps}k', path], check=True)
    print(f'{os.path.relpath(path, ROOT)}  {len(x) / SR:.2f} s  {os.path.getsize(path) / 1e6:.2f} MB')


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    only = next((a.split('=')[1] for a in sys.argv if a.startswith('--only=')), None)
    if len(args) != 1:
        sys.exit(__doc__)
    sampler = Sampler(args[0])
    if only != 'sfx':
        score, build = compose_main(sampler), compose_build(sampler)
        loud = np.sqrt((score[: int(9.6 * SR)] ** 2).mean())
        encode(limit(score * db(-14.5) / loud, db(-2.2)), os.path.join(OUT, 'music', 'main.mp3'), 192)
        # The end of the swell sits below the climax it leads into.
        i = int(ASSEMBLY * SR)
        swell = np.sqrt((build[i - int(0.4 * SR): i] ** 2).mean())
        encode(limit(build * db(-19) / swell, db(-2.2)), os.path.join(OUT, 'music', 'build.mp3'), 192)
    if only != 'music':
        for name, (x, peak) in effects(sampler).items():
            encode(x * db(peak) / np.abs(x).max(), os.path.join(OUT, 'sfx', name + '.mp3'), 128)


if __name__ == '__main__':
    main()
