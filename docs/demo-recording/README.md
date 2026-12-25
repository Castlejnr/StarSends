# How the demo video is made

The demo is a recording of the real product, not slides.

- `record.mjs` drives a real browser through the flow: on the live site, a sender shares a contact on the `/try` page, taps $5 and pays by card through Stellar's SEP-24 test anchor (test details only); the receiver, told by StarSends, collects to a test bank account; then the receipt with every Stellar transaction. A second take runs a $1 send that nobody collects against the test bot, set to a 90-second deadline (StarSends uses 3 days), so the contract's refund can be shown.
- Frames are 2x screenshots with their times, plus an event log. Taps show as a soft green ring.
- `pack.py` turns the frames into one video per page with real timing.
- The edit (captions left, phone right, speed marked wherever it's faster than real time) is built with ffmpeg from those videos and the event log.

Run it with GitHub Actions by pushing a branch named `record-demo/live-<n>` or `record-demo/refund-<n>` (see `.github/workflows/record-demo.yml`).
