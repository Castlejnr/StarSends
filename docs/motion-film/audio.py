"""StarSends motion film sound design (same method and palette as the LiveBags films): 100 BPM bed + layered, synthesized foley-style SFX.

Hero sounds (zip, haptic buzz, coin, latch) are built as transient + body + tail, put in one shared
room, and sit ~12-15 dB over the bed. The music drops out before the final zip (silence -> hit).
"""
import numpy as np
from scipy import signal
from scipy.io import wavfile

SR = 48000
BAR = 240 / 124
# Holds: the screen stays still for one bar so the words can be read (lock, payout choice, receipt).
# The picture and its sounds pause at HOLDV; the music repeats one whole bar at each HOLDM bar.
HOLDV = [(15.8, BAR), (27.5, BAR), (37.2, BAR)]
HOLDM = [8, 14, 19]
def Wv(t): return t + sum(l for tv, l in HOLDV if t > tv)
def Wm(t): return t + BAR * sum(1 for h in HOLDM if t >= h * BAR - 1e-9)
def starts(b): return [Wm(b * BAR) - BAR, Wm(b * BAR)] if b in HOLDM else [Wm(b * BAR)]
DUR = 46.1 + BAR * len(HOLDM)
N = int(SR * DUR)
rng = np.random.default_rng(7)

music = np.zeros((N, 2))
sfx = np.zeros((N, 2))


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


# ---------------- music bed (100 BPM) ----------------


def note_hz(m):
    return 440 * 2 ** ((m - 69) / 12)


# ================= v2 score: 124 BPM, F major (I-V-vi-IV) =================
B = 60 / 124
BAR = 4 * B
T = dict(hit=BAR, home=2*BAR, buy=3*BAR, live=4*BAR, feel=5*BAR, grow=6*BAR, alert=7*BAR, hold=8*BAR, sign=9*BAR,
         dropout=10*BAR-B, zip0=10*BAR, zip1=10*BAR+3.1*B, drop=11*BAR, mont=13*BAR, end=17*BAR, fin=19.2*BAR)
T.update(tapIcon=T['home']+1*B, appOpen=T['home']+1.2*B, tapChip=T['home']+3.1*B, tapBuy=T['buy']+1.4*B, wbUp=T['buy']+1.6*B,
         tapWB=T['buy']+2.9*B, wbDown=T['buy']+3.15*B, tapNotif=T['alert']+2.6*B, sheetUp=T['alert']+2.8*B, press=T['hold']+1*B,
         full=T['hold']+3.48*B, wsUp=T['sign']+0.1*B, tapWS=T['sign']+2.3*B)

def note_hz(m): return 440 * 2 ** ((m - 69) / 12)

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



# ================= StarSends score: 124 BPM, F major (I-V-vi-IV), the LiveBags palette =================
# Film beats (s), the same numbers as film.html
F = dict(title=0, star=0.6, chatIn=3.2, tapPlus=3.8, attUp=3.95, tapContact=4.75, pickUp=4.9, tapAna=5.9, pickDown=6.05, sent=6.25, reply=6.9, tapFive=8.0, five=8.15, payBub=8.7, tapPay=9.6, payIn=10.0, tapCard=12.9,
         vaultIn=13.4, coinIn=13.6, latch=15.2, paidIn=16.9, paidBub=17.5, drop=20.85, ping=22.0, lockTap=24.2,
         chatBIn=24.6, claimBub=24.8, tapGet=26.5, claimIn=26.9, tapWallet=27.8, fields=28.0, tapAddr=28.4, addr=28.5, tapCont=29.9,
         checkIn=30.05, tapSendW=30.95, claimOut=31.3, doneBub=31.6, tapRcpt=32.5, hit=17 * BAR, proof=36.27, chatDone=38.47,
         end=21 * BAR, fin=21 * BAR + 4.83)
CH = [([65, 69, 72], 41), ([64, 67, 72], 36), ([62, 65, 69], 38), ([62, 65, 70], 34)]
HOOK = [77, 76, 72, 74, 72, 69, 72, 81]
for b, t0 in [(b, s0) for b in range(1, 21) for s0 in starts(b)]:
    chord, root = CH[b % 4]
    if 10 <= b < 17:   # bars 10.75..17: the drop, then the receiver's build (longer now: they pick where it goes)
        if b >= 11:
            k = (b - 11) * 3 / 5
            pad_chord(t0 + (0.5 * BAR if b == 11 else 0), BAR * (0.5 if b == 11 else 0.98), chord, 0.18 + 0.03 * k)
            for s8 in range(8 if b >= 14 else 4):
                stab(t0 + s8 * (B / 2 if b >= 14 else B), chord, 0.1, 0.04 + 0.03 * k * s8 / 8, 1200 + 300 * k)
        if b == 10:   # the last groove bar plays three beats, then silence before the ping
            for q in range(3):
                kick(t0 + q * B, 0.9); hat(t0 + q * B + B / 2, 0.7)
                for e in range(2): bassnote(t0 + q * B + e * B / 2, root, B / 2 * 0.9, 0.24)
            stab(t0, chord, 0.16, 0.1, 2200)
        continue
    big = b >= 17
    for q in range(4):
        tq = t0 + q * B
        kick(tq, 0.95 if big else 0.85)
        if q in (1, 3): clap(tq, 0.85)
        hat(tq + B / 2, 0.75, open_=(q == 3))
        for e in range(2): bassnote(tq + e * B / 2, root, B / 2 * 0.9, 0.3 if big else 0.24)
    for s4 in ((0, 0.75, 1.5, 2.5, 3, 3.5) if big else (0, 1.5, 3, 3.5)):
        stab(t0 + s4 * B, chord, 0.16, 0.15 if big else 0.1, 3500 if big else 2200)
    if big and b in (17, 19):
        for i, mm in enumerate(HOOK): lead(t0 + i * B / 2, mm, B / 2 * 0.9, 0.15)
        pad_chord(t0, BAR, [c + 12 for c in chord], 0.1)
pad_chord(0.0, BAR * 0.95, [53, 57, 60, 65], 0.09)
pad_chord(Wm(F['end']), 3.8, [53, 60, 65, 69, 72], 0.2); bassnote(Wm(F['end']), 29, 1.6, 0.3)

duck = np.ones(N)
for b, s0 in [(b, s0) for b in list(range(1, 10)) + list(range(17, 21)) for s0 in starts(b)]:
    for q in range(4):
        i = int((s0 + q * B) * SR); n = int(0.22 * SR)
        duck[i:i+n] = np.minimum(duck[i:i+n], 1 - 0.55 * np.exp(-np.arange(n) / (0.07 * SR))[:len(duck[i:i+n])])
music *= duck[:, None]

def pop_in(t0, g=1.0, hi=False):      # a message bubble arriving
    put(sfx, t0, blip(784 if not hi else 988, 0.09, 1.04), 0.22 * g); put(sfx, t0 + 0.07, blip(1175 if not hi else 1480, 0.12, 1.02), 0.18 * g)
def ping(t0, g=1.0):                  # the receiver's notification: bright two-note chime + the phone buzzing twice
    put(sfx, t0, bell([note_hz(84), note_hz(91), note_hz(96)], 1.4, 0.45), 0.85 * g)
    put(sfx, t0 + 0.16, bell([note_hz(89), note_hz(96), note_hz(101)], 1.8, 0.6), 0.75 * g)
    put(sfx, t0 + 0.02, haptic(0.2, 176, 2, 0.08), 0.9 * g)

# ================= SFX: every sound has a visible cause =================
put(sfx, 0.05, whoosh(0.7, 300, 3000), 0.35); sparkle(F['star'] + 0.1, 0.8)
put(sfx, F['star'] + 0.12, bell([note_hz(77), note_hz(84), note_hz(89)], 1.6, 0.5), 0.5)
riser(0.6, BAR, 0.45); impact(BAR, 0.8)
put(sfx, F['chatIn'] - 0.1, whoosh(0.4, 300, 3000), 0.4)
# tap +, the attach sheet rises, tap Contact, the picker slides up, tap Ana, it's shared
put(sfx, F['tapPlus'], tap(), 0.9); put(sfx, F['attUp'], whoosh(0.3, 500, 4000), 0.3)
put(sfx, F['tapContact'], tap(), 0.9); put(sfx, F['pickUp'], whoosh(0.4, 300, 3000), 0.35)
put(sfx, F['tapAna'], tap(), 1.0); put(sfx, F['tapAna'] + 0.04, haptic(0.1, 176), 0.5); put(sfx, F['pickDown'], whoosh(0.3, 600, 5000), 0.3)
put(sfx, F['sent'], whoosh(0.22, 800, 6000), 0.35); pop_in(F['sent'] + 0.02, 0.8, True)
pop_in(F['reply'])
# tap $5: the amount goes, the pay message comes
put(sfx, F['tapFive'], tap(), 1.0); put(sfx, F['tapFive'] + 0.04, haptic(0.1, 176), 0.5); pop_in(F['five'], 0.7, True)
pop_in(F['payBub'])
put(sfx, F['tapPay'], tap(), 1.0); put(sfx, F['payIn'], whoosh(0.42, 250, 2200), 0.5)
put(sfx, F['tapCard'], tap(), 1.0); put(sfx, F['tapCard'] + 0.05, haptic(0.12, 176), 0.6)
put(sfx, F['vaultIn'], whoosh(0.6, 200, 2500), 0.5)
put(sfx, F['latch'] - 0.17, coin_clink(1.0), 0.6)
put(sfx, F['latch'], latch(True), 1.1); put(sfx, F['latch'] + 0.02, haptic(0.3, 168), 0.8)
put(sfx, F['latch'] + 0.08, bell([note_hz(81), note_hz(88)], 1.0, 0.35), 0.45)
put(sfx, F['paidIn'] - 0.1, whoosh(0.4, 300, 3000), 0.4); pop_in(F['paidBub']); put(sfx, F['paidBub'] + 0.05, coin_clink(0.7), 0.25)
riser(18.4, F['drop'], 0.55)
# ...silence, then the hero: the receiver's phone lights up, alone and close
ping(F['ping'], 1.25)
put(sfx, F['ping'] + 0.6, whoosh(1.0, 200, 900), 0.12)
put(sfx, F['lockTap'], tap(), 1.0); put(sfx, F['chatBIn'], whoosh(0.35, 400, 4000), 0.4); pop_in(F['claimBub'])
# their own message and button: tap Get my money, the collect page slides up
put(sfx, F['tapGet'], tap(), 1.0); put(sfx, F['tapGet'] + 0.04, haptic(0.1, 176), 0.5); put(sfx, F['claimIn'], whoosh(0.42, 250, 2200), 0.5)
put(sfx, F['tapWallet'], tap(), 0.9); put(sfx, F['fields'], whoosh(0.3, 500, 4000), 0.25)
put(sfx, F['tapAddr'], tap(), 0.8)
for i in range(14): put(sfx, F['addr'] + i * 0.085, click(2.5, 1500, 6000), 0.25, pan=rng.uniform(-.2, .2))   # typing the account details
put(sfx, F['tapCont'], tap(), 1.0); put(sfx, F['checkIn'], whoosh(0.3, 600, 5000), 0.3)
put(sfx, F['tapSendW'], tap(), 1.0); put(sfx, F['tapSendW'] + 0.05, haptic(0.12, 176), 0.6)
put(sfx, F['claimOut'] - 0.1, whoosh(0.4, 300, 3000), 0.4)
pop_in(F['doneBub'], 1.0, True); put(sfx, F['doneBub'] + 0.05, coin_clink(0.8), 0.28)
put(sfx, F['tapRcpt'], tap(), 1.1); put(sfx, F['tapRcpt'] + 0.05, haptic(0.14, 180), 0.7)
riser(27.0, F['hit'], 0.6)
# DELIVERED: the drop
impact(F['hit'], 1.2); sparkle(F['hit'] + 0.05, 0.9); put(sfx, F['hit'] + 0.2, bell([note_hz(84), note_hz(88), note_hz(91)], 1.4, 0.5), 0.55)
for i in range(12): put(sfx, F['hit'] + 0.03 + i * 0.045, coin_clink(0.6), 0.11, pan=rng.uniform(-.8, .8))
for i in range(4): put(sfx, F['hit'] + 0.7 + i * 0.35, blip(880 * 2 ** (i * 4 / 12), 0.09, 1.0), 0.18)
put(sfx, F['proof'] - 0.3, whoosh(0.5, 300, 4000), 0.4)
for i in range(2): put(sfx, F['proof'] + i * 0.4, blip(1174.7, 0.1, 1.02), 0.2)
put(sfx, F['chatDone'] - 0.1, whoosh(0.4, 300, 3000), 0.4); pop_in(F['chatDone'] + 0.35); put(sfx, F['chatDone'] + 0.4, coin_clink(0.8), 0.3)
impact(F['end'] + 0.05, 0.7, big=False); sparkle(F['end'] + 0.2, 0.7)

ir_n = int(0.5 * SR); ir = rng.normal(size=ir_n) * env_exp(ir_n, 0.12); ir[0] = 6; ir /= np.abs(ir).sum() / 4
wet = np.stack([signal.fftconvolve(sfx[:, c], ir)[:N] for c in (0, 1)], 1)
mix = music * 0.8 + sfx * 0.85 + wet * 0.12
end = int(Wv(F['fin']) * SR)
mix[end:] *= 0
f = int(0.6 * SR); mix[end - f:end] *= np.linspace(1, 0, f)[:, None]
mix /= np.max(np.abs(mix)) + 1e-9
wavfile.write("mix_raw.wav", SR, (mix * 0.5).astype(np.float32))
print("ok")
