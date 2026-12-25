"""A quiet bed for the demo: F major I-V-vi-IV pads and a soft pluck, 96 BPM, fades in and out."""
import sys, numpy as np
from scipy import signal
from scipy.io import wavfile
SR = 48000; DUR = float(sys.argv[1]); N = int(SR * (DUR + 1))
B = 60 / 96; BAR = 4 * B
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
out = np.zeros((N, 2)); rng = np.random.default_rng(3)
def put(t, x, g, pan=0):
    i = int(t * SR); j = min(N, i + len(x))
    if j > i:
        out[i:j, 0] += x[:j - i] * g * np.cos((pan + 1) * np.pi / 4) * 1.414
        out[i:j, 1] += x[:j - i] * g * np.sin((pan + 1) * np.pi / 4) * 1.414
lp = lambda x, f: signal.sosfilt(signal.butter(2, f, 'lowpass', fs=SR, output='sos'), x)
CH = [[53, 57, 60, 65], [48, 55, 60, 64], [50, 57, 62, 65], [46, 53, 58, 62]]
ARP = [[65, 69, 72, 77], [64, 67, 72, 76], [62, 65, 69, 74], [62, 65, 70, 74]]
bar = 0; t0 = 0.0
while t0 < DUR:
    ch = CH[bar % 4]
    n = int((BAR + 1.5) * SR); t = np.arange(n) / SR; x = np.zeros(n)
    for m in ch:
        for d in (-0.003, 0, 0.003):
            ph = 2 * np.pi * hz(m) * (1 + d) * t
            x += np.sin(ph) + 0.15 * signal.sawtooth(ph)
    x = lp(x, 900) * np.minimum(1, t / 0.8) * np.where(t < BAR, 1, np.exp(-(t - BAR) / 0.5)) / len(ch)
    put(t0, x, 0.10)
    put(t0, lp(np.sin(2 * np.pi * hz(ch[0] - 12) * t) * np.exp(-t / 1.2), 300), 0.10)
    for k in range(8):
        m = ARP[bar % 4][(k * 3) % 4] + (12 if k % 4 == 3 else 0)
        nn = int(0.6 * SR); tt = np.arange(nn) / SR
        p = (np.sin(2 * np.pi * hz(m) * tt) + 0.3 * np.sin(4 * np.pi * hz(m) * tt)) * np.exp(-tt / 0.18) * np.minimum(1, tt / 0.004)
        put(t0 + k * B / 2, lp(p, 3500), 0.045, pan=-0.4 + 0.8 * (k % 2))
    bar += 1; t0 += BAR
out = out[:int(SR * DUR)]
fi = int(2 * SR); fo = int(3 * SR)
out[:fi] *= np.linspace(0, 1, fi)[:, None]; out[-fo:] *= np.linspace(1, 0, fo)[:, None]
out /= np.max(np.abs(out)) + 1e-9
wavfile.write('music.wav', SR, (out * 0.5).astype(np.float32))
