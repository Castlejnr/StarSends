"""StarSends deal film: original score and sound design, all made in code (so there's nothing to license).

Score: 118 BPM, B-flat major (I-vi-IV-V), a warm afro-pop groove: log-drum bass, marimba, shaker, rim.
Arc (build and release, so the viewer wants to do what they see):
  the deal (light and friendly) -> leaving the chat to pay (the groove drains away, a clock ticks, each step thuds)
  -> the logo (a rise into the full groove) -> paying in the chat (full groove, ducked under taps)
  -> the contract locks (snare build, latch on the downbeat) -> silence -> the seller's phone pings alone
  -> a soft return that builds -> the drop on "Done" -> celebration -> the end chord.
Every sound effect has a cause on screen.
"""
import numpy as np
from scipy import signal
from scipy.io import wavfile
import sfxlib as L
from sfxlib import SR, put, click, thump, whoosh, coin_clink, tap, haptic, blip, bell, latch, note_hz, filt, env_exp, fade_in, rng

BPM = 118
B = 60 / BPM
BAR = 4 * B
O = 0.24                      # bar 0 starts here, so bar 18 lands on "Done" (36.85 s)
def bar(b): return O + b * BAR

# film times (same as film.src.html)
T = dict(d1=.25, d1b=.7, d2=1.25, d3=1.85, d4=2.55, d5=3.3, hardIn=4.6, h=[5.0, 5.55, 6.1, 6.65, 7.2, 7.75], sweep=8.55, logoIn=9.0,
         chatIn=11.7, tapPlus=12.3, attUp=12.45, tapContact=13.1, pickUp=13.25, tapAda=14.0, pickDown=14.15, sent=14.35, ask=14.95,
         kbUp=15.55, k4=15.85, k0=16.1, tapSendK=16.4, amt=16.5, kbDown=16.55, summary=17.05, tapSendNow=19.6, sendNow=19.75,
         approveBub=20.25, tapApprove=21.1, shUp=21.25, tapBtn=22.25, fidIn=22.4, fidOk=23.45, approved=23.65, shDown=24.35,
         sending=24.55, paid=25.0, vaultIn=26.6, latch=28.88, vaultOut=29.4, lockIn=29.5, ping=30.0, tapNtf=31.7, chatBIn=31.9,
         tapGet=32.7, shBUp=32.85, tapBank=33.6, f1=33.85, f2=34.35, f3=34.75, tapCont=35.3, checkIn=35.45, tapSendB=36.35,
         shBDown=36.6, done=36.85, backDeal=38.6, d6=39.1, d7=39.8, end=40.92)
DUR = T['end'] + 2.5 * BAR
N = int(SR * DUR)
music, sfx = L.setup(N)

# ---------------- instruments ----------------
CH = [([58, 62, 65], 46), ([55, 58, 62], 43), ([51, 55, 58], 39), ([53, 57, 60], 41)]   # Bb, Gm, Eb, F


def log_drum(t0, m, g=1.0, dur=0.42):
    """Amapiano-style log drum: a pitched body that bends down, with a woody knock on top."""
    n = int(dur * SR); t = np.arange(n) / SR
    f = note_hz(m) * (1 + 0.6 * np.exp(-t / 0.018))
    ph = 2 * np.pi * np.cumsum(f) / SR
    x = np.tanh(2.2 * np.sin(ph)) * np.exp(-t / 0.16)
    x += np.sin(2 * ph) * 0.25 * np.exp(-t / 0.05)
    k = click(2, 600, 2500) * 0.5; x[:len(k)] += k
    put(music, t0, fade_in(x, 1), 0.34 * g)


def marimba(t0, m, g=1.0):
    n = int(0.6 * SR); t = np.arange(n) / SR; f = note_hz(m)
    x = np.sin(2 * np.pi * f * t) * np.exp(-t / 0.22) + 0.35 * np.sin(2 * np.pi * 4 * f * t) * np.exp(-t / 0.03) + 0.12 * np.sin(2 * np.pi * 10 * f * t) * np.exp(-t / 0.008)
    put(music, t0, fade_in(x, 1), 0.12 * g, pan=rng.uniform(-.35, .35))


def shaker(t0, g=1.0, accent=False):
    n = int(0.07 * SR)
    x = filt(rng.normal(size=n), 'bandpass', [5000, 12000], 2) * np.sin(np.pi * np.linspace(0, 1, n)) ** (1.5 if accent else 3)
    put(music, t0, x, (0.09 if accent else 0.055) * g, pan=0.35)


def rim(t0, g=1.0):
    n = int(0.12 * SR); t = np.arange(n) / SR
    x = np.sin(2 * np.pi * 1700 * t) * np.exp(-t / 0.012) + filt(rng.normal(size=n), 'bandpass', [1500, 5000], 2) * np.exp(-t / 0.01) * 0.6
    put(music, t0, x, 0.18 * g, pan=-0.2)


def softkick(t0, g=1.0):
    put(music, t0, thump(110, 48, 0.3, 0.08), 0.55 * g)


def pad(t0, dur, notes, g, cutoff=1500):
    n = int((dur + 1.0) * SR); t = np.arange(n) / SR; x = np.zeros(n)
    for m in notes:
        for d in (-0.004, 0, 0.004):
            ph = 2 * np.pi * note_hz(m) * (1 + d) * t
            x += signal.sawtooth(ph) * 0.15 + np.sin(ph) * 0.5
    x = filt(x, 'lowpass', cutoff, 2)
    e = np.minimum(1, t / 0.5) * np.where(t < dur, 1, np.exp(-(t - dur) / 0.4))
    put(music, t0, x * e / len(notes), g)


def snare(t0, g=1.0):
    n = int(0.18 * SR); t = np.arange(n) / SR
    x = filt(rng.normal(size=n), 'bandpass', [1200, 7000], 2) * np.exp(-t / 0.05) + np.sin(2 * np.pi * 200 * t) * np.exp(-t / 0.03) * 0.6
    put(music, t0, x, 0.22 * g, pan=0.1)


def tick(t0, g=1.0, hi=True):
    n = int(0.05 * SR); t = np.arange(n) / SR
    x = np.sin(2 * np.pi * (3200 if hi else 2400) * t) * np.exp(-t / 0.006)
    put(sfx, t0, x, 0.2 * g, pan=0.25)


HOOK = [70, 72, 74, 77, 74, 72, 70, 72]       # the marimba melody in the celebration


def groove(b, level=1.0, kick=True, logs=True, mar=True, hook=False):
    t0 = bar(b); chord, root = CH[b % 4]
    for q in range(4):
        tq = t0 + q * B
        if kick and q in (0, 2): softkick(tq, level)
        if q in (1, 3): rim(tq, level)
        for s in range(4): shaker(tq + s * B / 4, level, accent=(s == 2))
    if logs:
        for pos in (0, 0.75, 1.5, 2.5, 3.0, 3.5):
            log_drum(t0 + pos * B, root + (12 if pos in (1.5, 3.5) else 0), level)
    if mar:
        arp = [chord[0] + 12, chord[1] + 12, chord[2] + 12, chord[1] + 12]
        for e in range(8):
            if e in (0, 3, 4, 6) or hook:
                marimba(t0 + e * B / 2, (HOOK[e] + 12) if hook else arp[e % 4], level * (1.2 if hook else 1))
    pad(t0, BAR * 0.98, chord, 0.08 * level)


# ---------------- the score ----------------
for b in (0, 1):                                  # the deal: light and friendly
    groove(b, 0.9, kick=True, logs=(b == 1))
# leaving the chat: the groove drains away, a clock ticks
pad(bar(2), 2 * BAR, [55, 58, 62], 0.13, 700)     # G minor, dull
pad(bar(2), 2 * BAR, [43], 0.12, 400)
for i in range(16):
    tick(bar(2) + i * B / 2, 0.8, hi=(i % 2 == 0))
# the logo: a rise into the groove
L.riser(T['sweep'], bar(5), 0.5)
for b in range(5, 13):                            # paying, in the chat
    groove(b, 0.95 if b < 12 else 1.0, hook=(b in (8, 11)))
# the contract: a snare build into the latch, then silence
for i in range(16):
    k = i / 16
    snare(bar(13) + i * B / 4, 0.6 + 1.2 * k)
    if i % 4 == 0: softkick(bar(13) + i * B / 4, 0.8)
pad(bar(13), BAR, [58, 62, 65, 70], 0.12, 1200 + 2000 * (1))
L.riser(bar(13), T['latch'], 0.45)
# silence ... the seller's phone. Then a soft return that builds.
for b in (15, 16, 17):
    chord, root = CH[b % 4]
    lv = 0.45 + 0.2 * (b - 15)
    pad(bar(b), BAR * 0.98, chord, 0.1 * lv * 2)
    for e in range(8): marimba(bar(b) + e * B / 2, [chord[0] + 12, chord[1] + 12, chord[2] + 12, chord[1] + 12][e % 4], lv)
    if b == 17:
        for s in range(16): shaker(bar(b) + s * B / 4, 0.8)
L.riser(bar(16.5), bar(18), 0.5)
for b in (18, 19):                                # "Done": the drop and the celebration
    groove(b, 1.15, hook=True)
groove(20, 1.0)                                   # end card
pad(bar(20), 2.4 * BAR, [58, 62, 65, 70, 74], 0.16, 2200)
log_drum(bar(21), 46, 1.2); log_drum(bar(21) + 0.75 * B, 58, 1.0)

# sidechain-style duck on the beats in the groove sections
duck = np.ones(N)
for b in list(range(1, 2)) + list(range(5, 13)) + [18, 19, 20]:
    for q in range(4):
        i = int((bar(b) + q * B) * SR); n = int(0.2 * SR)
        seg = duck[i:i + n]; duck[i:i + n] = np.minimum(seg, 1 - 0.35 * np.exp(-np.arange(len(seg)) / (0.07 * SR)))
music *= duck[:, None]
# the hard silence before the ping, and a gentle dip under the busiest taps
gate = np.ones(N)
s0, s1 = int((T['latch'] + 0.05) * SR), int(bar(15) * SR)
gate[s0:s1] = 0
f = int(0.04 * SR); gate[s0 - f:s0] = np.linspace(1, 0, f)
for a, z in [(T['shUp'], T['shDown'] + .4), (T['shBUp'], T['shBDown'])]:
    i, j = int(a * SR), int(z * SR); gate[i:j] = np.minimum(gate[i:j], 0.7)
music *= gate[:, None]


# ---------------- sound effects ----------------
def pop_in(t0, g=1.0, out=False):           # a message bubble arriving (out: one you sent)
    a, b2 = (988, 1480) if out else (784, 1175)
    a *= 1 + rng.normal() * 0.02; b2 *= 1 + rng.normal() * 0.02
    put(sfx, t0, blip(a, 0.09, 1.04), 0.2 * g); put(sfx, t0 + 0.07, blip(b2, 0.12, 1.02), 0.16 * g)


def ttap(t0, g=1.0, buzz=False):
    put(sfx, t0, tap(), 0.9 * g)
    if buzz: put(sfx, t0 + 0.04, haptic(0.1, 176), 0.5 * g)


def slap(t0, g=1.0):                        # a card landing
    put(sfx, t0, thump(150, 70, 0.22, 0.05), 0.7 * g); put(sfx, t0, click(6, 400, 3000), 0.55 * g)
    put(sfx, t0 + 0.01, filt(rng.normal(size=int(0.12 * SR)), 'bandpass', [600, 3000], 2) * env_exp(int(0.12 * SR), 0.03), 0.3 * g)


def ping(t0, g=1.0):                        # the seller's notification: two-note chime + the phone buzzing twice
    put(sfx, t0, bell([note_hz(82), note_hz(89), note_hz(94)], 1.4, 0.45), 0.85 * g)
    put(sfx, t0 + 0.16, bell([note_hz(87), note_hz(94), note_hz(99)], 1.8, 0.6), 0.75 * g)
    put(sfx, t0 + 0.02, haptic(0.2, 176, 2, 0.08), 0.9 * g)


# the deal
put(sfx, 0.02, whoosh(0.5, 300, 3000), 0.35)
pop_in(T['d1']); pop_in(T['d1b'], 0.8); pop_in(T['d2'], 1, True); pop_in(T['d3'])
pop_in(T['d4'], 1.3, True); put(sfx, T['d4'] + 0.03, bell([note_hz(82), note_hz(86), note_hz(89)], 1.2, 0.4), 0.35); L.sparkle(T['d4'] + 0.05, 0.5)
pop_in(T['d5'])
# leaving the chat: swipe home, the steps pile up, then get swept away
put(sfx, T['hardIn'] - 0.1, whoosh(0.45, 2500, 300), 0.45)
for i, h in enumerate(T['h']):
    slap(h, 0.9 + 0.05 * i)
    put(sfx, h + 0.02, thump(60, 40, 0.4, 0.12), 0.25)      # a low heartbeat under each step
put(sfx, T['sweep'], whoosh(0.55, 400, 6000), 0.6)
# the logo
L.sparkle(T['logoIn'] + 0.1, 0.8); put(sfx, T['logoIn'] + 0.12, bell([note_hz(70), note_hz(77), note_hz(82)], 1.8, 0.6), 0.45)
# paying in the chat
put(sfx, T['chatIn'] - 0.1, whoosh(0.4, 300, 3000), 0.4)
ttap(T['tapPlus']); put(sfx, T['attUp'], whoosh(0.3, 500, 4000), 0.3)
ttap(T['tapContact']); put(sfx, T['pickUp'], whoosh(0.4, 300, 3000), 0.35)
ttap(T['tapAda'], 1, True); put(sfx, T['pickDown'], whoosh(0.3, 600, 5000), 0.3)
pop_in(T['sent'], 0.9, True); pop_in(T['ask'])
put(sfx, T['kbUp'], whoosh(0.25, 800, 5000), 0.2)
for k in (T['k4'], T['k0']): put(sfx, k, click(3, 1500, 6000), 0.5); put(sfx, k, thump(260, 200, 0.04, 0.01), 0.2)
ttap(T['tapSendK']); pop_in(T['amt'], 0.9, True)
pop_in(T['summary'])
ttap(T['tapSendNow'], 1.1, True); pop_in(T['sendNow'], 0.9, True)
pop_in(T['approveBub'])
ttap(T['tapApprove'], 1, True); put(sfx, T['shUp'], whoosh(0.42, 250, 2200), 0.5)
ttap(T['tapBtn'], 1, True)
put(sfx, T['fidIn'], whoosh(0.25, 1500, 6000), 0.15)
for i in range(6): put(sfx, T['fidIn'] + 0.1 + i * 0.15, blip(1568, 0.04, 1.0), 0.05)    # the scan
put(sfx, T['fidOk'], blip(1318.5, 0.12, 1.0), 0.3); put(sfx, T['fidOk'] + 0.1, blip(1760, 0.2, 1.0), 0.3)   # approved
put(sfx, T['fidOk'] + 0.02, haptic(0.12, 180), 0.7)
put(sfx, T['shDown'], whoosh(0.35, 2200, 300), 0.4)
pop_in(T['sending']); pop_in(T['paid'], 1.1); put(sfx, T['paid'] + 0.05, coin_clink(0.8), 0.3)
# the contract
put(sfx, T['vaultIn'] - 0.1, whoosh(0.6, 200, 2500), 0.5)
put(sfx, T['latch'] - 0.17, coin_clink(1.0), 0.55)
put(sfx, T['latch'], latch(True), 1.1); put(sfx, T['latch'] + 0.02, haptic(0.3, 168), 0.6)
put(sfx, T['latch'], thump(70, 40, 0.5, 0.12), 0.6)
# silence ... then the seller's phone, alone and close
ping(T['ping'], 1.25)
ttap(T['tapNtf']); put(sfx, T['chatBIn'] - 0.05, whoosh(0.35, 400, 4000), 0.4)
ttap(T['tapGet'], 1, True); put(sfx, T['shBUp'], whoosh(0.42, 250, 2200), 0.5)
ttap(T['tapBank'])
for a, n in [(T['f1'], 10), (T['f2'], 12), (T['f3'], 10)]:
    for i in range(n): put(sfx, a + i * (0.4 / n), click(2.5, 1500, 6000), 0.22, pan=rng.uniform(-.2, .2))
ttap(T['tapCont']); put(sfx, T['checkIn'], whoosh(0.3, 600, 5000), 0.3)
ttap(T['tapSendB'], 1.1, True); put(sfx, T['shBDown'], whoosh(0.35, 2200, 300), 0.4)
# DONE: the drop
L.impact(T['done'], 1.1); L.sparkle(T['done'] + 0.05, 0.9)
pop_in(T['done'], 1.2)
for i in range(10): put(sfx, T['done'] + 0.05 + i * 0.05, coin_clink(0.6), 0.1, pan=rng.uniform(-.8, .8))
put(sfx, T['backDeal'] - 0.1, whoosh(0.4, 300, 3000), 0.4)
pop_in(T['d6'], 1.1); pop_in(T['d7'], 1.1, True); L.sparkle(T['d7'] + 0.05, 0.6)
# the end card
L.impact(T['end'], 0.8, big=False); L.sparkle(T['end'] + 0.2, 0.8)
put(sfx, T['end'] + 0.25, bell([note_hz(70), note_hz(74), note_hz(77), note_hz(82)], 2.6, 0.9), 0.4)

# one shared room for the sound effects
ir_n = int(0.5 * SR); ir = rng.normal(size=ir_n) * env_exp(ir_n, 0.12); ir[0] = 6; ir /= np.abs(ir).sum() / 4
wet = np.stack([signal.fftconvolve(sfx[:, c], ir)[:N] for c in (0, 1)], 1)
mix = music * 0.8 + sfx * 0.85 + wet * 0.12
f = int(0.8 * SR); mix[-f:] *= np.linspace(1, 0, f)[:, None]
mix /= np.max(np.abs(mix)) + 1e-9
wavfile.write('mix_raw.wav', SR, (mix * 0.5).astype(np.float32))
print('ok', round(DUR, 2))
