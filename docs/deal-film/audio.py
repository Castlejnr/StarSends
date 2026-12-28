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

BPM = 124
B = 60 / BPM
BAR = 4 * B
def bar(b): return b * BAR

# film times (same as film.src.html; the big moments sit on bar lines)
T = dict(d1=.2, d1b=.6, d2=1.0, d3=1.45, d4=bar(1), d5=2.9, hardIn=bar(2), h=[bar(2) + B, bar(2) + 2 * B, bar(2) + 3 * B, bar(3), bar(3) + B, bar(3) + 2 * B],
         sweep=bar(3) + 3 * B, logoIn=bar(4), chatsIn=10.0, tapStar=10.85,
         chatIn=11.2, tapPlus=11.8, attUp=11.95, tapContact=12.6, pickUp=12.75, tapAda=13.5, pickDown=13.65, sent=13.85, ask=14.45,
         kbUp=15.05, k4=15.35, k0=15.6, tapSendK=15.9, amt=16.0, kbDown=16.05, summary=16.55, tapSendNow=18.7, sendNow=18.85,
         approveBub=19.35, tapApprove=20.2, shUp=20.35, tapBtn=21.35, fidIn=21.5, fidOk=22.55, approved=22.75, shDown=23.45,
         sending=23.65, paid=24.1, vaultIn=26.0, latch=bar(15), vaultOut=29.45, lockIn=29.55, ping=29.95, tapNtf=31.3, chatBIn=31.5,
         tapGet=32.2, shBUp=32.35, keepHi=32.9, tapBank=33.55, f1=33.8, f2=34.25, f3=34.6, tapCont=35.05, checkIn=35.2, tapSendB=35.95,
         shBDown=36.2, done=bar(19), backDeal=38.45, d6=38.95, d7=39.65, end=bar(21))
DUR = bar(23.5)
N = int(SR * DUR)
music, sfx = L.setup(N)

# ---------------- v4: smoother sounds, same arrangement and thrill ----------------
# Rounder kick, soft snaps in place of claps, dark brushed hats, an electric piano in place of saw stabs,
# a warm flute-like lead, a gentler pump and a shared plate reverb on the music.
from sfxlib import thump as _thump, env_exp as _env

def _kick(t0, g=1.0):
    k = _thump(105, 44, 0.36, 0.1)
    put(music, t0, fade_in(k, 2), g * 0.9)
def _clap(t0, g=1.0):                       # a soft finger snap + rim, not a hard clap
    n = int(0.16 * SR); x = filt(rng.normal(size=n), "bandpass", [1400, 4200], 2) * _env(n, 0.03)
    t = np.arange(n) / SR; x += np.sin(2 * np.pi * 820 * t) * np.exp(-t / 0.012) * 0.5
    put(music, t0, fade_in(x, 1.5) * 0.4, g, pan=0.08)
def _hat(t0, g=1.0, open_=False):
    n = int((0.12 if open_ else 0.04) * SR)
    x = filt(filt(rng.normal(size=n), "highpass", 6000, 2), "lowpass", 10000, 2) * _env(n, 0.035 if open_ else 0.01)
    put(music, t0, fade_in(x, 1) * 0.22, g, pan=0.28)
def _ep(m, dur):                            # electric piano: FM bell tone with a soft tine
    n = int((dur + 0.6) * SR); t = np.arange(n) / SR; f = note_hz(m)
    idx = 1.6 * np.exp(-t / 0.25)
    x = np.sin(2 * np.pi * f * t + idx * np.sin(2 * np.pi * f * t)) + 0.15 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-t / 0.08)
    x *= (1 + 0.12 * np.sin(2 * np.pi * 4.5 * t))
    return x * np.minimum(1, t / 0.006) * np.exp(-t / max(dur, 0.25))
def _stab(t0, notes, dur, g, cutoff=3000):
    x = sum(_ep(m, dur * 1.6) for m in notes) / len(notes)
    put(music, t0, np.stack([x, np.roll(x, 220)], 1), g * 1.25)
def _lead(t0, m, dur, g):                   # a breathy flute-like lead with a long soft echo
    n = int((dur + 0.1) * SR); t = np.arange(n) / SR
    ph = 2 * np.pi * note_hz(m) * t + 0.6 * np.sin(2 * np.pi * 5.2 * t) * np.minimum(1, t / 0.2)
    x = np.sin(ph) + 0.18 * np.sin(2 * ph) + 0.05 * filt(rng.normal(size=n), "bandpass", [note_hz(m), note_hz(m) * 3], 1)
    x *= np.minimum(1, t / 0.035) * np.minimum(1, (dur + 0.1 - t) / 0.08)
    put(music, t0, x, g * 0.9, pan=-0.12)
    put(music, t0 + 0.24, x * 0.3, g * 0.9, pan=0.5); put(music, t0 + 0.48, x * 0.12, g * 0.9, pan=-0.5)
def _bass(t0, m, dur, g):
    n = int(dur * SR); t = np.arange(n) / SR
    x = np.sin(2 * np.pi * note_hz(m) * t) + 0.25 * np.sin(4 * np.pi * note_hz(m) * t)
    put(music, t0, np.tanh(1.2 * x) * np.minimum(1, t / 0.008) * np.minimum(1, (dur - t) / 0.03), g * 1.05)
L.kick, L.clap, L.hat, L.stab, L.lead, L.bassnote = _kick, _clap, _hat, _stab, _lead, _bass

# ---------------- instruments (the LiveBags recipe: four on the floor, claps, open hats, pumping bass,
# bright stabs and a hooky lead with an echo; plus a shaker and log drum for a West African lift) ----------------
CH = [([67, 71, 74], 43), ([66, 69, 74], 38), ([64, 67, 71], 40), ([64, 67, 72], 36)]   # G, D, Em, C
HOOK_A = [74, 76, 79, 78, 76, 74, 71, 74]
HOOK_B = [74, 76, 79, 83, 81, 79, 78, 79]


def log_drum(t0, m, g=1.0, dur=0.38):
    n = int(dur * SR); t = np.arange(n) / SR
    f = note_hz(m) * (1 + 0.6 * np.exp(-t / 0.018))
    ph = 2 * np.pi * np.cumsum(f) / SR
    x = np.tanh(1.3 * np.sin(ph)) * np.exp(-t / 0.16)
    put(music, t0, fade_in(x, 2), 0.15 * g)


def shaker(t0, g=1.0, accent=False):
    n = int(0.07 * SR)
    x = filt(rng.normal(size=n), 'bandpass', [5000, 12000], 2) * np.sin(np.pi * np.linspace(0, 1, n)) ** (1.5 if accent else 3)
    put(music, t0, filt(x, 'lowpass', 9000, 2), (0.055 if accent else 0.032) * g, pan=0.35)


def snare(t0, g=1.0):
    n = int(0.18 * SR); t = np.arange(n) / SR
    x = filt(rng.normal(size=n), 'bandpass', [900, 4500], 2) * np.exp(-t / 0.045) + np.sin(2 * np.pi * 190 * t) * np.exp(-t / 0.03) * 0.5
    put(music, t0, fade_in(x, 1.5), 0.17 * g, pan=0.1)


def tick(t0, g=1.0, hi=True):
    n = int(0.05 * SR); t = np.arange(n) / SR
    x = np.sin(2 * np.pi * (3200 if hi else 2400) * t) * np.exp(-t / 0.006)
    put(sfx, t0, x, 0.2 * g, pan=0.25)


def groove(b, big=False, hook=None, kick=True, bass=True, lvl=1.0):
    t0 = bar(b); chord, root = CH[b % 4]
    for q in range(4):
        tq = t0 + q * B
        if kick: L.kick(tq, (0.95 if big else 0.85) * lvl)
        if q in (1, 3): L.clap(tq, 0.85 * lvl)
        L.hat(tq + B / 2, 0.75 * lvl, open_=(q == 3))
        for s in range(4): shaker(tq + s * B / 4, lvl, accent=(s == 2))
        if bass:
            for e in range(2): L.bassnote(tq + e * B / 2, root, B / 2 * 0.9, (0.3 if big else 0.25) * lvl)
    for s4 in ((0, 0.75, 1.5, 2.5, 3, 3.5) if big else (0, 1.5, 3, 3.5)):
        L.stab(t0 + s4 * B, chord, 0.16, (0.15 if big else 0.1) * lvl, 3500 if big else 2400)
    for pos in (0.75, 2.75):
        log_drum(t0 + pos * B, root + 12, lvl)
    if hook:
        for i, m in enumerate(hook): L.lead(t0 + i * B / 2, m, B / 2 * 0.9, 0.15 * lvl)
        L.pad_chord(t0, BAR, [c + 12 for c in chord], 0.08 * lvl)


# intro bar: bright stabs and shaker, a pickup into the "Deal" hit
for s4 in (0, 0.75, 1.5, 2.5, 3, 3.5):
    L.stab(bar(0) + s4 * B, CH[0][0], 0.14, 0.14, 3000)
for q in range(4):
    L.kick(bar(0) + q * B, 0.6); L.hat(bar(0) + q * B + B / 2, 0.6)
for i in range(4): L.clap(bar(0) + 3 * B + i * B / 4, 0.3 + 0.15 * i)
for s in range(16): shaker(bar(0) + s * B / 4, 0.8, accent=(s % 4 == 2))
L.pad_chord(0.0, BAR * 0.95, [55, 59, 62, 67], 0.08)
L.riser(1.0, bar(1), 0.3, pitch=False)
groove(1, big=False, hook=HOOK_A)               # the deal is done
# leaving the chat: a breakdown in E minor, a clock ticks, a heartbeat on each step
L.pad_chord(bar(2), 2 * BAR, [52, 55, 59], 0.2)
for i in range(16): tick(bar(2) + i * B / 2, 0.8, hi=(i % 2 == 0))
L.kick(bar(2), 0.7); L.kick(bar(3), 0.7)
L.riser(bar(3) + B, bar(4), 0.5)
for i in range(4): snare(bar(3) + 2 * B + i * B / 2, 0.5 + 0.25 * i)
# the logo: THE DROP
groove(4, big=True, hook=HOOK_A); groove(5, big=True, hook=HOOK_B)
# paying in WhatsApp: the groove keeps going, the hook comes back every few bars
for b in range(6, 13):
    groove(b, big=False, hook=(HOOK_A if b in (8, 10) else HOOK_B if b in (9, 11) else None), lvl=0.9)
# the contract: build, then the latch on the bar line, then silence
for q in range(4): L.kick(bar(13) + q * B, 0.85); L.hat(bar(13) + q * B + B / 2, 0.6)
L.pad_chord(bar(13), 2 * BAR, [67, 71, 74, 79], 0.14)
for i in range(16): snare(bar(14) + i * B / 4, 0.5 + 1.1 * i / 16)
for q in range(8): L.kick(bar(14) + q * B / 2, 0.6 + 0.3 * q / 8)
L.riser(bar(13), bar(15), 0.5)
# the seller: a soft return that builds into "Done"
for b in (16, 17, 18):
    chord, root = CH[b % 4]
    L.pad_chord(bar(b), BAR * 0.98, chord, 0.12 + 0.03 * (b - 16))
    for s in range(8): L.stab(bar(b) + s * B / 2, chord, 0.1, 0.05 + 0.02 * (b - 16), 1400 + 500 * (b - 16))
    for s in range(16): shaker(bar(b) + s * B / 4, 0.6 + 0.15 * (b - 16), accent=(s % 4 == 2))
    if b >= 17:
        for q in range(4): L.kick(bar(b) + q * B, 0.7)
for i in range(16): snare(bar(18) + 2 * B + i * B / 8, 0.4 + 0.9 * i / 16)
L.riser(bar(17), bar(19), 0.55)
# "Done": the biggest drop, the hook twice, then the end card
groove(19, big=True, hook=HOOK_A); groove(20, big=True, hook=HOOK_B)
groove(21, big=True, hook=HOOK_A, lvl=0.95)
L.pad_chord(bar(22), 3.0, [55, 62, 67, 71, 74], 0.2); L.bassnote(bar(22), 31, 1.6, 0.3)
L.stab(bar(22), [67, 71, 74, 79], 0.5, 0.16, 3500)

# sidechain pump on every kick in the groove sections
duck = np.ones(N)
for b in [1, 4, 5] + list(range(6, 13)) + [19, 20, 21]:
    for q in range(4):
        i = int((bar(b) + q * B) * SR); n = int(0.22 * SR)
        seg = duck[i:i + n]; duck[i:i + n] = np.minimum(seg, 1 - 0.3 * np.exp(-np.arange(len(seg)) / (0.1 * SR)))
music *= duck[:, None]
# silence after the latch until the soft return, and a gentle dip while the approval and collect sheets are up
gate = np.ones(N)
s0, s1 = int((T['latch'] + 0.06) * SR), int(bar(16) * SR)
gate[s0:s1] = 0
f = int(0.04 * SR); gate[s0 - f:s0] = np.linspace(1, 0, f)
for a2, z in [(T['shUp'], T['shDown'] + .3), (T['shBUp'], T['shBDown'])]:
    i, j = int(a2 * SR), int(z * SR); gate[i:j] = np.minimum(gate[i:j], 0.75)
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
L.sparkle(T['logoIn'] + 0.1, 0.8); put(sfx, T['logoIn'] + 0.12, bell([note_hz(79), note_hz(83), note_hz(86)], 1.8, 0.6), 0.45)
# back to the chat list, then the StarSends chat: same app
put(sfx, T['chatsIn'] - 0.05, whoosh(0.35, 3000, 400), 0.35)
ttap(T['tapStar'])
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
put(sfx, T['keepHi'], blip(1046.5, 0.1, 1.0), 0.15)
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
put(sfx, T['end'] + 0.25, bell([note_hz(79), note_hz(83), note_hz(86), note_hz(91)], 2.6, 0.9), 0.4)

# one shared room for the sound effects
ir_n = int(0.5 * SR); ir = rng.normal(size=ir_n) * env_exp(ir_n, 0.12); ir[0] = 6; ir /= np.abs(ir).sum() / 4
wet = np.stack([signal.fftconvolve(sfx[:, c], ir)[:N] for c in (0, 1)], 1)
ir2_n = int(1.6 * SR); ir2 = rng.normal(size=(ir2_n, 2)) * env_exp(ir2_n, 0.38)[:, None]
ir2 = np.stack([filt(ir2[:, c], 'lowpass', 6000, 2) for c in (0, 1)], 1); ir2 /= np.abs(ir2).sum(0) / 3
mwet = np.stack([signal.fftconvolve(music[:, c], ir2[:, c])[:N] for c in (0, 1)], 1)
music = np.stack([filt(music[:, c], 'lowpass', 12000, 2) for c in (0, 1)], 1) + mwet * 0.22
mix = music * 0.8 + sfx * 0.8 + wet * 0.12
f = int(0.8 * SR); mix[-f:] *= np.linspace(1, 0, f)[:, None]
mix /= np.max(np.abs(mix)) + 1e-9
wavfile.write('mix_raw.wav', SR, (mix * 0.5).astype(np.float32))
print('ok', round(DUR, 2))
