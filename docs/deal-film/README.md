# StarSends deal film (46 s, 1080×1920, 30 fps)

A vertical film for X: a buyer and a seller agree a deal on WhatsApp, the buyer switches to their own StarSends chat in the same WhatsApp app and pays there (one tap from their balance, approved with face or fingerprint), and the seller gets it right away and sends it to their bank.

- `film.src.html` → `build.py` → `film.html`: the film. `render(t)` draws any moment. The phone is an iPhone with WhatsApp's released Liquid Glass look (transparent header, floating glass chat bar, rounder bubbles, frameless photos). No WhatsApp logo or wallpaper art.
- The logo is drawn live: the Stellar marks travel round the orbit, into each star, and come out in that star's colour.
- `audio.py` (with `sfxlib.py`) + `master.py`: an original 118 BPM score and sound design, all made in code. Build and release: the groove drains away while the buyer "leaves the chat", rises back on the logo, stops dead after the contract locks so the seller's ping lands alone, and drops back in on "Done".

Build:
```
python3 build.py
for w in 0 1 2 3; do node capture.mjs film.html frames frames 0 46 $w 4 & done; wait
python3 audio.py && python3 master.py 14.5
ffmpeg -framerate 30 -i frames/f%05d.jpg -i mix.wav -c:v libx264 -crf 18 -pix_fmt yuv420p -c:a aac -b:a 256k -shortest ../deal-film.mp4
```

The names (Ada Fabrics, @tunde, Sunrise Bank) are illustrations. The amounts, the bot's words, the rate (1 USD = 1,515 NGN, so $40 gives 60,000 NGN after the 1% fee), the payout reference and the receipt code come from a live testnet send on Dec 28, 2026 (receipt KWC8HTP2, paid in one tap from a StarSends balance, collected to a test bank account; the bank payout is simulated on the test network).
