import numpy as np
from scipy.io import wavfile
from scipy import signal
SR, x = wavfile.read("mix_raw.wav"); x = x.astype(np.float64)
gain_db = float(__import__("sys").argv[1])
x *= 10 ** (gain_db / 20)
# look-ahead peak limiter at -1.5 dBFS: 3 ms lookahead, 80 ms release
ceil = 10 ** (-2.2 / 20)
peak = np.max(np.abs(x), axis=1)
need = np.minimum(1.0, ceil / np.maximum(peak, 1e-9))
la = int(0.003 * SR)
from scipy.ndimage import minimum_filter1d
need = minimum_filter1d(need, size=2 * la + 1, origin=0)
g = np.empty_like(need); cur = 1.0; rel = np.exp(-1 / (0.08 * SR))
for i in range(len(need)):
    target = need[i]
    cur = target if target < cur else target - (target - cur) * rel
    g[i] = cur
y = x * g[:, None]
wavfile.write("mix.wav", SR, np.clip(y, -1, 1).astype(np.float32))
def rms_db(a, b): s = y[int(a*SR):int(b*SR)]; return 20*np.log10(np.sqrt(np.mean(s**2))+1e-12)

