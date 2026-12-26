"""StarSends demo v3: the real flow, recorded on the live site (and the refund on the test bot),
phone shown large on the right, one plain caption per step on the left."""
import json, os, subprocess, textwrap, sys
from PIL import Image, ImageDraw
D = '/home/user/demo3'; F = '/usr/share/fonts/opentype/inter/'
BG = '0x0e1426'; W, H = 1920, 1080
os.makedirs(f'{D}/clips', exist_ok=True)
REC = {'live': sys.argv[1], 'refund': sys.argv[2], 'extras': sys.argv[3] if len(sys.argv) > 3 else sys.argv[1]}

def load(name):
    d = REC[name]
    ev = {}
    for e in json.load(open(f'{d}/events.json')):
        ev.setdefault(e['name'], e['t'])
    idx = json.load(open(f'{d}/videos/index.json'))
    return d, ev, idx
def run(a): subprocess.run(a, check=True, capture_output=True)
def txt(name, s, width):
    p = f'{D}/clips/{name}.txt'; open(p, 'w').write('\n'.join(textwrap.wrap(s, width))); return p
def mask(w, h, r):
    p = f'{D}/clips/mask_{w}x{h}.png'
    if not os.path.exists(p):
        m = Image.new('L', (w, h), 0); ImageDraw.Draw(m).rounded_rectangle([0, 0, w - 1, h - 1], r, fill=255); m.save(p)
    return p

def frame(w, h, r):
    p = f'{D}/clips/frame_{w}x{h}.png'
    if not os.path.exists(p):
        from PIL import ImageFilter
        im = Image.new('RGBA', (w + 80, h + 80), (0, 0, 0, 0))
        sh = Image.new('L', im.size, 0); ImageDraw.Draw(sh).rounded_rectangle([40, 52, 40 + w, 52 + h], r, fill=150)
        im.putalpha(sh.filter(ImageFilter.GaussianBlur(18)))
        ImageDraw.Draw(im).rounded_rectangle([37, 37, 43 + w, 43 + h], r + 3, outline=(58, 70, 120, 255), width=3)
        im.save(p)
    return p

def card(name, title, sub, secs):
    t = txt(name + '_t', title, 30); s = txt(name + '_s', sub, 60)
    vf = (f"drawtext=fontfile={F}Inter-Bold.otf:textfile={t}:fontcolor=0xffd65a:fontsize=88:x=(w-text_w)/2:y=h/2-190:line_spacing=14,"
          f"drawtext=fontfile={F}Inter-Regular.otf:textfile={s}:fontcolor=0xd9def2:fontsize=44:x=(w-text_w)/2:y=h/2+30:line_spacing=16,"
          "fade=t=in:st=0:d=0.4,fade=t=out:st=%.2f:d=0.4" % (secs - 0.4))
    run(['ffmpeg', '-y', '-f', 'lavfi', '-i', f'color=c={BG}:s={W}x{H}:r=30:d={secs}', '-vf', vf, '-pix_fmt', 'yuv420p', f'{D}/clips/{name}.mp4'])
    return secs

def seg(name, rec, tag, a, b, speed, step, cap, sub, badge=None, foot='Recorded live on starsends.vercel.app · Stellar test network', yoff=0):
    d, ev, idx = load(rec)
    t0 = (ev[a[0]] if isinstance(a[0], str) else idx[tag]['start'] + a[0]) + a[1]
    t1 = (ev[b[0]] if isinstance(b[0], str) else idx[tag]['start'] + b[0]) + b[1]
    ss = max(0, t0 - idx[tag]['start']); dur = t1 - t0; out = dur / speed
    src = f'{d}/videos/{tag}.mp4'
    sw, sh = map(int, subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', src], capture_output=True, text=True).stdout.strip().split(',')[:2])
    crop = '' if tag in 'SR' else f'crop={sw}:1400:0:{yoff},'
    if tag not in 'SR': sh = 1400
    ph = 980; pw = round(sw * ph / sh / 2) * 2
    m = mask(pw, ph, 44 if tag in 'SR' else 56)
    cx = 1000 + (W - 1000 - pw) // 2; cy = (H - ph) // 2
    c = txt(name + '_c', cap, 22); s = txt(name + '_s', sub, 38) if sub else None
    fr = frame(pw, ph, 44 if tag in 'SR' else 56)
    fc = (f"[1:v]trim=start={ss:.3f}:duration={dur:.3f},setpts=(PTS-STARTPTS)/{speed},fps=30,{crop}scale={pw}:{ph}:flags=lanczos,format=rgba[v];"
          f"[2:v]format=gray,scale={pw}:{ph}[m];[v][m]alphamerge[vm];"
          f"[0:v][3:v]overlay={cx-40}:{cy-40}[bg];[bg][vm]overlay={cx}:{cy},"
          + (f"drawtext=fontfile={F}Inter-SemiBold.otf:text='{step}':fontcolor=0xffd65a:fontsize=34:x=120:y=330," if step else '')
          + f"drawtext=fontfile={F}Inter-Bold.otf:textfile={c}:fontcolor=0xffffff:fontsize=62:x=120:y=390:line_spacing=18,"
          + (f"drawtext=fontfile={F}Inter-Regular.otf:textfile={s}:fontcolor=0xc3cae4:fontsize=36:x=120:y=%d:line_spacing=14," % (390 + 80 * len(open(c).read().split('\n')) + 30) if s else '')
          + (f"drawbox=x=120:y=820:w=250:h=60:color=0xffd65a@0.16:t=fill,drawtext=fontfile={F}Inter-SemiBold.otf:text='{badge}':fontcolor=0xffd65a:fontsize=30:x=140:y=836," if badge else '')
          + f"drawtext=fontfile={F}Inter-Regular.otf:text='{foot}':fontcolor=0x8e97b8:fontsize=26:x=120:y=980,"
          + "format=yuv420p,fade=t=in:st=0:d=0.25,fade=t=out:st=%.2f:d=0.25[o]" % (out - 0.25))
    run(['ffmpeg', '-y', '-f', 'lavfi', '-i', f'color=c={BG}:s={W}x{H}:r=30:d={out:.3f}', '-i', src, '-loop', '1', '-i', m, '-loop', '1', '-i', fr,
         '-filter_complex', fc, '-map', '[o]', '-t', f'{out:.3f}', '-r', '30', '-c:v', 'libx264', '-crf', '18', f'{D}/clips/{name}.mp4'])
    return out


TEST = 'Recorded on the StarSends test bot · Stellar test network'
LIVE = 'Recorded live on starsends.vercel.app · Stellar test network'
def idxend(rec, tag): return load(rec)[2][tag]['end']
if __name__ == '__main__':
    L, E, R = 'live', 'extras', 'refund'
    A1, A2, A3 = 'THE SEND', 'MORE IT DOES', 'THE GUARANTEE'
    plan = [
        (A1, 'S', L, ('S:plus', -1.2), ('S:contact', 2.0), 1, 'Tap + and share a contact', 'No typing to start a send.', None),
        (A1, 'S', L, ('S:contact', 2.0), ('code', 2.5), 2.5, 'Tap an amount', "StarSends says what they get, and holds the money until it's delivered.", '2.5× speed'),
        (A1, 'P', L, (0, 0.3), ('P:tapCard', 0.6), 1, 'Every number up front', "No card fee on sends under $20: StarSends pays the card partner's fee.", None),
        (A1, 'P', L, ('P:retry', 0.2), ('A:done', 3.0), 2, 'Card or bank through a Stellar anchor', "Stellar's SEP-24 test partner, with test details.", '2× speed'),
        (A1, 'S', L, ('A:done', 1.0), ('S:paid', 3.5), 4, 'Paid, and locked in the guarantee contract', 'StarSends paid the card fee.', '4× faster'),
        (A1, 'R', L, ('R:told', -1.0), ('R:tapGet', 0.6), 1, 'StarSends tells the receiver itself', 'Nothing to forward.', None),
        (A1, 'C', L, (0, 0.3), ('C:continue', 1.5), 1.5, 'They choose where it goes: here, their bank', 'Or mobile money, their own Stellar wallet, keep it as dollars, or send it back.', '1.5× speed'),
        (A1, 'C', L, ('C:continue', 1.5), ('C:sent', 2.5), 1.5, 'Checked first, then sent', '28 reais to their own account. The bank payout is simulated on testnet.', '1.5× speed'),
        (A1, 'R', L, ('END', -3.0), ('END', 0), 1, 'Done, in their own money', None, None),
        (A1, 'S', L, ('END', -3.0), ('END', 0), 1, 'Delivered', 'The contract paid out only once delivery was confirmed.', None),
        (A1, 'X', L, ('X:open', 0.3), ('X:proof', 0.2), 1.5, 'Every step is a Stellar transaction', None, '1.5× speed'),
        (A1, 'X', L, ('X:proof', 0.2), ('X:end', 0), 1.5, 'Anyone can check each one', None, '1.5× speed', 300),
        (A2, 'S', E, ('S:username', -0.5), ('code1', 1.5), 2.5, 'Send by WhatsApp username', 'Like Telegram Wallet: send 1 to @username.', '2.5× speed'),
        (A2, 'C', E, ('C:notForMe', -1.2), ('C:sentBack', 0.3), 1.5, 'Not for them? Send it back', 'The contract returns it to the sender at once.', '1.5× speed'),
        (A2, 'S', E, ('S:declined', -0.3), ('S:declined', 2.5), 1, 'The sender has it back right away', None, None),
        (A2, 'C2', E, ('C2:wallet', -0.8), ('C2:sent', 0.3), 2, 'Or collect to their own Stellar wallet', 'LOBSTR, xBull or any Stellar address. Saving it as their usual place is optional.', '2× speed'),
        (A2, 'S', E, ('S:username3', -0.5), ('S:paid3', 2.5), 3, 'Next time, it goes straight there', 'No collect step once they pick a usual place.', '3× faster'),
        (A2, 'R', E, ('R:auto3', -0.5), ('R:auto3', 3.5), 1, 'And the receiver is told where it went', None, None),
        (A2, 'R', E, ('R:address', -0.3), ('S:username', -0.6), 1.5, 'Any Stellar wallet can pay them', "Type my address: an address made from their number or username.", '1.5× speed'),
        (A2, 'A', E, ('A:open', 0.2), ('A:reveal', 0.3), 1, "Their money isn't locked in", 'Their account is a normal Stellar account, with a Stellar address.', None),
        (A2, 'A', E, ('A:reveal', 0.3), ('A:end', 0), 1.5, 'Export the recovery phrase to use any Stellar wallet', 'Blurred in this video.', '1.5× speed', 400),
        'CARD',
        (A3, 'S', R, ('S:amount', -0.5), ('S:paid', 3.0), 3, 'Send $1, paid from a test Stellar wallet', None, '3× faster'),
        (A3, 'S', R, ('R:told', 3.0), ('S:refunded', 3.5), 20, "Nobody collects it, so it comes back", 'This test bot waits 90 seconds. StarSends waits 3 days.', '20× faster'),
        (A3, 'X', R, ('X:proof', 0.2), ('X:end', 0), 1.5, 'Deadline passed, refunded in full', 'Anyone can check it on Stellar.', '1.5× speed', 300),
    ]
    names = []; total = card('00', '★ StarSends', 'Send money on WhatsApp. It arrives as promised, or it comes back to you. Built on Stellar.', 3.5); names.append('00')
    i = 0
    for p in plan:
        if p == 'CARD':
            total += card('50', 'What if nobody collects it?', 'The money comes back. Here is a real refund on the test bot.', 2.8); names.append('50'); continue
        label, tag, rec, a, b, sp, cap, sub, badge, *rest = p; i += 1
        if a[0] == 'END': a = (idxend(rec, tag) - load(rec)[2][tag]['start'] + a[1], 0); b = (idxend(rec, tag) - load(rec)[2][tag]['start'], 0)
        nm = f's{i:02d}'
        total += seg(nm, rec, tag, a, b, sp, label, cap, sub, badge, foot=TEST if rec == R else LIVE, yoff=rest[0] if rest else 0)
        names.append(nm); print(nm, round(total, 1), flush=True)
    total += card('99', 'Pays out in 7 countries', 'Nigeria, Mexico, Colombia, Argentina, Brazil, Ecuador, El Salvador. Works with LOBSTR, Vesseo, Beans, Varial, xBull and any Stellar wallet. Open source on GitHub.', 4.5); names.append('99')
    open(f'{D}/clips/list.txt', 'w').write(''.join(f"file '{D}/clips/{x}.mp4'\n" for x in names))
    run(['ffmpeg', '-y', '-f', 'concat', '-safe', '0', '-i', f'{D}/clips/list.txt', '-c', 'copy', f'{D}/video.mp4'])
    print('total', total)
