# StarSends motion design film (51 s, 1080×1920, 30 fps)

A vertical film for X and phones, made the same way as the LiveBags films: one idea per beat, big readable phone screens in StarSends' own look, and sound made in code, where every sound has a cause on screen.

- `film.html`: the film. `render(t)` draws any moment. The screens use the live product's wording, rates and flow (start a send by sharing a contact and tapping $5, no card fee on small sends, locked in the guarantee contract, the bot tells the receiver itself, the receiver taps Get my money and picks their bank, with the optional usual-place box left unticked, and gets 28 reais, delivered, proof on Stellar). The phone is drawn as an iPhone on iOS 26 with the current WhatsApp design: glass header, floating glass chat bar, rounder bubbles, link buttons inside the bubble. It uses no WhatsApp logo or wallpaper art.
- `capture.mjs`: steps the clock and saves frames with headless Chromium (Playwright). The lock, the payout choice and the receipt each hold still for one bar (about 2 seconds) so the words can be read; `audio.py` uses the same holds.
- `audio.py` + `master.py`: the score and sound design (124 BPM, F major, the LiveBags palette). The music drops out before the receiver's notification so the ping lands alone, then the full track comes back on "Delivered". Mastered to about -14 LUFS for social feeds.

Build:
```
node capture.mjs film.html frames frames 0 51.28
python3 audio.py && python3 master.py 13
ffmpeg -framerate 30 -i frames/f%05d.jpg -i mix.wav -c:v libx264 -crf 18 -pix_fmt yuv420p -c:a aac -b:a 256k -shortest ../motion-film.mp4
```

The names (@tom, Ana Souza and the other contacts, Banco Azul) are illustrations. The rate, fees, receipt code, payout reference and the two proof hashes come from a live testnet send on Dec 25, 2026 (receipt 8583YZJX, collected to a test bank account; StarSends paid the card partner's fee). The film is labelled as shown on the Stellar test network.

The rendered frames and the sound mix aren't kept in the repo: `python3 audio.py && python3 master.py 13.7` rebuilds `mix.wav`, and `capture.mjs` rebuilds the frames.
