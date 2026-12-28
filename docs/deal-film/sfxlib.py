"""Sound building blocks shared with the first StarSends film (synthesized in code, so the film owns every sound)."""
import numpy as np
from scipy import signal
SR = 48000
rng = np.random.default_rng(11)
music = sfx = None
N = 0
def Wv(t): return t
def setup(n):
    global music, sfx, N
    N = n; music = np.zeros((n, 2)); sfx = np.zeros((n, 2))
    return music, sfx
def note_hz(m): return 440 * 2 ** ((m - 69) / 12)
def sos(kind, f, order=4):
    return signal.butter(order, f, btype=kind, fs=SR, output="sos")


def filt(x, kind, f, order=4):
    return signal.sosfilt(sos(kind, f, order), x)


def put(buf, t, x, gain=1.0, pan=0.0, warp=True):
    """Mix mono or stereo x into buf at time t (s). pan -1..1. Sound effects follow the picture's holds."""
    if warp and buf is sfx:
        t = Wv(t)
    i = int(t * SR)
    if x.ndim == 1:
        l = np.cos((pan + 1) * np.pi / 4)
        r = np.sin((pan + 1) * np.pi / 4)
        x = np.stack([x * l, x * r], axis=1) * np.sqrt(2)
    j = min(N, i + len(x))
    if j > i:
        buf[i:j] += x[: j - i] * gain


def env_exp(n, tau):
    return np.exp(-np.arange(n) / (tau * SR))


def fade_in(x, ms):
    k = int(ms * SR / 1000)
    if k > 0:
        x[:k] *= np.linspace(0, 1, k)
    return x


def db(x):
    return 10 ** (x / 20)


# ---------------- SFX building blocks ----------------

def click(ms=2.0, lo=2000, hi=9000):
    n = int(ms * SR / 1000) + 64
    x = rng.normal(size=n) * env_exp(n, ms / 1000 / 2.5)
    return fade_in(filt(x, "bandpass", [lo, hi], 2), 0.3)


def thump(f0=90, f1=50, dur=0.32, tau=0.09):
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = f1 + (f0 - f1) * np.exp(-t / 0.05)
    ph = 2 * np.pi * np.cumsum(f) / SR
    return fade_in(np.sin(ph) * env_exp(n, tau), 1.5)


def whoosh(dur=0.7, f0=300, f1=2600, gain=1.0):
    n = int(dur * SR)
    x = rng.normal(size=n)
    out = np.zeros(n)
    blk = 512
    for s in range(0, n, blk):
        k = s / n
        fc = f0 * (f1 / f0) ** k
        b = filt(x[max(0, s - 2048): s + blk], "bandpass", [fc * 0.6, min(fc * 1.6, 20000)], 2)
        out[s: s + blk] = b[-len(out[s: s + blk]):]
    w = np.sin(np.pi * np.linspace(0, 1, n)) ** 1.6
    return out * w * gain


def coin_clink(bright=1.0):
    dur = 0.9
    n = int(dur * SR)
    t = np.arange(n) / SR
    x = np.zeros(n)
    for f, a, tau in [(2950, 1.0, 0.30), (4620, 0.7, 0.22), (6310, 0.5, 0.16), (8120, 0.35, 0.10), (1480, 0.25, 0.35)]:
        f *= 1 + rng.normal() * 0.01
        x += a * np.sin(2 * np.pi * f * t + rng.random() * 6) * np.exp(-t / tau)
    x = fade_in(x, 0.8) * 0.5
    x[: len(click(1.5, 3000, 12000))] += click(1.5, 3000, 12000) * 1.4 * bright
    return x


def coins_inside(dur=0.6):
    """Coins dropping into the bag: muffled jingles."""
    n = int(dur * SR)
    out = np.zeros(n)
    for k in range(7):
        c = coin_clink(0.5)
        c = filt(c, "lowpass", 3800, 2) * (0.55 - 0.05 * k)
        i = int((0.03 + k * dur / 8 + rng.random() * 0.02) * SR)
        j = min(n, i + len(c))
        out[i:j] += c[: j - i]
    return out


def tap():
    x = click(3, 900, 4000) * 0.9
    b = thump(180, 120, 0.06, 0.012) * 0.5
    y = np.zeros(int(0.08 * SR))
    y[: len(x)] += x
    y[: len(b)] += b
    return y


def zipper(dur, r0, r1, loud=1.0):
    """Plastic zipper: teeth clicks whose rate rises r0->r1 teeth/s, a resonant body per tooth,
    and fabric friction under it. Returns stereo, panned left->right with the slider."""
    n = int(dur * SR) + int(0.05 * SR)
    out = np.zeros(n)
    # tooth times (rate eases up then a touch faster at the end)
    t, times = 0.0, []
    while t < dur:
        k = t / dur
        rate = r0 + (r1 - r0) * (k ** 0.8)
        times.append(t)
        t += 1.0 / rate * (1 + rng.normal() * 0.08)
    body_n = int(0.007 * SR)
    bt = np.arange(body_n) / SR
    for i, tt in enumerate(times):
        a = (0.75 + 0.25 * rng.random()) * (0.7 + 0.3 * np.sin(np.pi * min(1, tt / dur)))
        c = click(1.2, 2500, 9000) * a
        f = 1100 * (1 + rng.normal() * 0.06)
        body = np.sin(2 * np.pi * f * bt) * np.exp(-bt / 0.0018) * 0.6 * a
        s = int(tt * SR)
        out[s: s + len(c)] += c[: max(0, min(len(c), n - s))]
        out[s: s + body_n] += body[: max(0, min(body_n, n - s))]
    # friction
    fr = filt(rng.normal(size=n), "bandpass", [1400, 5200], 2)
    speed = np.interp(np.arange(n) / SR, [0, dur * 0.15, dur * 0.85, dur, dur + 0.05], [0.2, 0.8, 1.0, 0.5, 0.0])
    out += fr * speed * 0.5
    out = fade_in(out, 1.0)
    out[-int(0.01 * SR):] *= np.linspace(1, 0, int(0.01 * SR))
    out *= loud
    pan = np.interp(np.arange(n), [0, n], [-0.5, 0.5])
    L = out * np.cos((pan + 1) * np.pi / 4)
    R = out * np.sin((pan + 1) * np.pi / 4)
    return np.stack([L, R], axis=1) * np.sqrt(2)


def haptic(dur=0.42, f=168, pulses=1, gap=0.09):
    """Phone vibration motor: a buzzy tone + case rattle + a little sub."""
    one_n = int(dur * SR)
    t = np.arange(one_n) / SR
    motor = np.tanh(2.5 * np.sin(2 * np.pi * f * t + 0.3 * np.sin(2 * np.pi * 7 * t)))
    rattle = filt(rng.normal(size=one_n), "bandpass", [250, 1400], 2) * (0.5 + 0.5 * np.sin(2 * np.pi * f * t))
    sub = np.sin(2 * np.pi * f / 2 * t) * 0.35
    e = np.minimum(1, t / 0.012) * np.minimum(1, (dur - t) / 0.03)
    one = (motor * 0.55 + rattle * 0.5 + sub) * e
    total = np.zeros(int((dur + gap) * pulses * SR) + 10)
    for p in range(pulses):
        s = int(p * (dur + gap) * SR)
        total[s: s + one_n] += one * (1 - 0.15 * p)
    return total


def blip(f=659.25, dur=0.16, bend=1.06):
    n = int(dur * SR)
    t = np.arange(n) / SR
    ff = f * (1 + (bend - 1) * np.minimum(1, t / 0.025))
    ph = 2 * np.pi * np.cumsum(ff) / SR
    x = (np.sin(ph) + 0.25 * np.sin(2 * ph) + 0.08 * np.sin(3 * ph)) * env_exp(n, 0.045)
    return fade_in(x, 2)


def bell(freqs, dur=1.6, tau=0.55):
    n = int(dur * SR)
    t = np.arange(n) / SR
    x = np.zeros(n)
    for i, f in enumerate(freqs):
        for d in (-0.003, 0.003):
            x += np.sin(2 * np.pi * f * (1 + d) * t) * np.exp(-t / (tau * (1 - i * 0.08)))
    return fade_in(x / (2 * len(freqs)), 3)


def latch(big=False):
    y = np.zeros(int(0.5 * SR))
    c = click(2.5, 1500, 8000) * 1.2
    b = thump(140, 90, 0.18, 0.04) * 0.8
    y[: len(c)] += c
    y[: len(b)] += b
    if big:
        s = thump(70, 42, 0.5, 0.16) * 0.9
        y[: len(s)] += s
    return y


def kick(t0, g=1.0):
    k = thump(120, 46, 0.32, 0.085); k[:len(click(1.5, 2000, 7000))] += click(1.5, 2000, 7000) * 0.5
    put(music, t0, k, g)
def clap(t0, g=1.0):
    n = int(0.25 * SR); x = np.zeros(n)
    for d in (0, 0.009, 0.019):
        i = int(d * SR); m = n - i
        x[i:] += rng.normal(size=m) * env_exp(m, 0.012 if d < 0.019 else 0.07)
    x = filt(x, "bandpass", [900, 6000], 2); bd = thump(220, 180, 0.08, 0.02) * 0.4; x[:len(bd)] += bd
    put(music, t0, fade_in(x, 0.5) * 0.55, g, pan=0.05)
def hat(t0, g=1.0, open_=False):
    n = int((0.22 if open_ else 0.05) * SR)
    x = filt(rng.normal(size=n), "highpass", 7500, 2) * env_exp(n, 0.06 if open_ else 0.012)
    put(music, t0, x * 0.35, g, pan=0.3)
def saw_note(m, dur, cutoff, det=(-0.006, 0, 0.006)):
    n = int(dur * SR); t = np.arange(n) / SR; x = np.zeros(n)
    for d in det: x += signal.sawtooth(2 * np.pi * note_hz(m) * (1 + d) * t)
    return filt(x / len(det), "lowpass", cutoff, 2)
def bassnote(t0, m, dur, g):
    n = int(dur * SR); t = np.arange(n) / SR
    x = np.tanh(1.8 * (np.sin(2*np.pi*note_hz(m)*t) + 0.4*filt(signal.sawtooth(2*np.pi*note_hz(m)*t), "lowpass", 900, 2)))
    e = np.minimum(1, t / 0.004) * np.minimum(1, (dur - t) / 0.02)
    put(music, t0, x * e, g)
def stab(t0, notes, dur, g, cutoff=3000):
    x = sum(saw_note(m, dur, cutoff) for m in notes) / len(notes)
    t = np.arange(len(x)) / SR
    x *= np.minimum(1, t / 0.005) * np.exp(-t / (dur * 0.5))
    put(music, t0, np.stack([x, np.roll(x, 300)], 1), g)
def lead(t0, m, dur, g):
    n = int(dur * SR); t = np.arange(n) / SR
    ph = 2*np.pi*note_hz(m)*t + 0.003*np.sin(2*np.pi*5.5*t)*np.minimum(1, t/0.15)*200
    x = (signal.square(ph, 0.35) * 0.4 + np.sin(ph)) * np.minimum(1, t / 0.01) * np.exp(-t / 0.35)
    x = filt(x, "lowpass", 5000, 2)
    put(music, t0, x, g, pan=-0.15); put(music, t0 + 0.18, x * 0.35, g, pan=0.6)  # echo
def riser(t0, t1, g=1.0, pitch=True):
    t0, t1 = Wv(t0), Wv(t1)
    dur = t1 - t0; n = int(dur * SR); t = np.arange(n) / SR; k = t / dur
    w = whoosh(dur, 400, 9000) * 0.9
    x = w * (k ** 1.6)
    if pitch:
        f = 110 * 2 ** (3 * k ** 1.3)
        x += signal.sawtooth(2*np.pi*np.cumsum(f)/SR) * 0.18 * k ** 2
    x[-int(0.004*SR):] *= np.linspace(1, 0, int(0.004*SR))
    put(sfx, t0, np.stack([x, filt(x, "highpass", 300, 1)], 1), g, warp=False)
def impact(t0, g=1.0, big=True):
    b = thump(85, 34, 1.2, 0.35) * 1.2
    n = int(1.6 * SR); cr = filt(rng.normal(size=n), "highpass", 3000, 2) * env_exp(n, 0.45) * 0.35
    put(sfx, t0, b, g); put(sfx, t0, np.stack([cr, np.roll(cr, 500)], 1), g * (1 if big else 0.5))
def sparkle(t0, g=1.0):
    for i, m in enumerate([84, 88, 91, 96, 100]):
        put(sfx, t0 + i * 0.045, bell([note_hz(m)], 1.0, 0.35), g * 0.5, pan=-0.6 + 0.3 * i)





def pad_chord(t0, dur, notes, gain):
    n = int((dur + 1.2) * SR)
    t = np.arange(n) / SR
    x = np.zeros(n)
    for m in notes:
        for det in (-0.004, 0.0, 0.004):
            ph = 2 * np.pi * note_hz(m) * (1 + det) * t
            x += signal.sawtooth(ph) * 0.18 + np.sin(ph) * 0.5
    x = filt(x, "lowpass", 1400, 2)
    e = np.minimum(1, t / 0.45) * np.where(t < dur, 1, np.exp(-(t - dur) / 0.35))
    put(music, t0, x * e / len(notes), gain)
