"""Builds film.html from film.src.html: the phone styles of the first film plus the shared icons."""
import re
from pathlib import Path

here = Path(__file__).parent
src = (here / 'film.src.html').read_text()
css = (here / 'base.css').read_text()
icons = (here / 'sbar-icons.html').read_text()
web = here.parent.parent / 'apps' / 'web' / 'public'


def clean(svg):
    svg = re.sub(r'<metadata>.*?</metadata>', '', svg, flags=re.S)
    return re.sub(r'<\?xml[^>]*>', '', svg)


small = clean((web / 'logo-small.svg').read_text()).replace('<svg ', '<svg width="72" height="72" ', 1)
lock = clean((web / 'logo.svg').read_text()).replace('<svg ', '<svg width="440" height="440" ', 1)
lock = re.sub(r'<rect width="512" height="512" rx="112" fill="#0b1020"/>', '', lock)

BACK = '<svg width="22" height="38" viewBox="0 0 22 38"><path d="M19 3L4 19l15 16" fill="none" stroke="#111" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>'
VIDEO = '<svg width="40" height="28" viewBox="0 0 40 28"><rect x="2" y="3" width="25" height="22" rx="6" fill="none" stroke="#111" stroke-width="3"/><path d="M29 11l9-5v16l-9-5z" fill="none" stroke="#111" stroke-width="3" stroke-linejoin="round"/></svg>'
CALL = '<svg width="32" height="32" viewBox="0 0 32 32"><path d="M8 3l5 6-3 4a17 17 0 0 0 9 9l4-3 6 5-3 5C14 30 2 18 3 6z" fill="none" stroke="#111" stroke-width="3" stroke-linejoin="round"/></svg>'
TICK = '<svg width="30" height="18" viewBox="0 0 30 18"><path d="M2 10l5 5L17 3M12 15l1 1L25 3" fill="none" stroke="#53bdeb" stroke-width="2.6" stroke-linecap="round"/></svg>'
REPLY = '<svg width="26" height="26" viewBox="0 0 26 26"><path d="M11 6L4 13l7 7M4 13h12a6 6 0 0 1 6 6v1" fill="none" stroke="#00796b" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'
OPEN = '<svg width="28" height="28" viewBox="0 0 28 28"><path d="M11 5H5v18h18v-6M15 3h10v10M25 3L12 16" fill="none" stroke="#00796b" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'
PLUS = '<svg width="34" height="34" viewBox="0 0 34 34"><path d="M17 4v26M4 17h26" stroke="#111" stroke-width="3.4" stroke-linecap="round"/></svg>'
STICK = '<svg width="34" height="34" viewBox="0 0 34 34"><path d="M6 6h22v13l-9 9H6z M19 28v-9h9" fill="none" stroke="#54656f" stroke-width="2.6" stroke-linejoin="round"/></svg>'
CAM = '<svg width="38" height="32" viewBox="0 0 38 32"><path d="M4 9h7l3-5h10l3 5h7v19H4z" fill="none" stroke="#111" stroke-width="3" stroke-linejoin="round"/><circle cx="19" cy="17" r="6" fill="none" stroke="#111" stroke-width="3"/></svg>'
MIC = '<svg width="30" height="40" viewBox="0 0 30 40"{id}><rect x="9" y="2" width="12" height="22" rx="6" fill="#fff"/><path d="M3 18a12 12 0 0 0 24 0M15 30v7" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/></svg>'
BAR = (f'<div class="circ glass" style="width:84px">{PLUS}</div><div class="field glass"><span class="ph">&nbsp;</span>{STICK}</div>'
       f'<div class="circ glass">{CAM}</div><div class="mic">{MIC.format(id="")}</div>')
BAR_A = (f'<div class="circ glass" id="plusA" style="width:84px">{PLUS}</div><div class="field glass" id="fieldA"><span class="ph">&nbsp;</span>{STICK}</div>'
         f'<div class="circ glass" id="camA">{CAM}</div><div class="mic" id="micA">{MIC.format(id=" id=\"micI\"")}'
         '<svg width="36" height="36" viewBox="0 0 36 36" id="sendI" style="display:none"><path d="M4 18l28-13-9 28-5-11z" fill="#fff"/></svg></div>')


def row(rid, col, icon, label):
    return f'<div class="srow" id="{rid}"><div class="sic" style="background:{col}">{icon}</div>{label}</div>'


ATTACH = ''.join([
    row('attPhotos', '#007aff', '<svg width="40" height="40" viewBox="0 0 40 40"><rect x="6" y="8" width="28" height="24" rx="5" fill="none" stroke="#fff" stroke-width="3"/><circle cx="14" cy="16" r="3" fill="#fff"/><path d="M8 30l9-9 6 6 4-4 7 7" fill="none" stroke="#fff" stroke-width="3"/></svg>', 'Photos'),
    row('attCamera', '#8e8e93', '<svg width="40" height="40" viewBox="0 0 40 40"><path d="M6 13h6l3-5h10l3 5h6v19H6z" fill="none" stroke="#fff" stroke-width="3" stroke-linejoin="round"/><circle cx="20" cy="21" r="5" fill="none" stroke="#fff" stroke-width="3"/></svg>', 'Camera'),
    row('attLocation', '#34c759', '<svg width="40" height="40" viewBox="0 0 40 40"><path d="M20 34s-10-10-10-17a10 10 0 0 1 20 0c0 7-10 17-10 17z" fill="none" stroke="#fff" stroke-width="3"/><circle cx="20" cy="17" r="3.5" fill="#fff"/></svg>', 'Location'),
    row('attContact', '#8e8e93', '<svg width="40" height="40" viewBox="0 0 40 40"><circle cx="20" cy="14" r="6" fill="none" stroke="#fff" stroke-width="3"/><path d="M8 33c1-7 6-10 12-10s11 3 12 10" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/></svg>', 'Contact'),
    row('attDocument', '#007aff', '<svg width="40" height="40" viewBox="0 0 40 40"><path d="M11 5h13l7 7v23H11z M24 5v7h7" fill="none" stroke="#fff" stroke-width="3" stroke-linejoin="round"/></svg>', 'Document'),
    row('attPoll', '#ffcc00', '<svg width="40" height="40" viewBox="0 0 40 40"><path d="M10 30V18M18 30V10M26 30V22M33 30H7" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round"/></svg>', 'Poll'),
    row('attEvent', '#ff3b30', '<svg width="40" height="40" viewBox="0 0 40 40"><rect x="7" y="9" width="26" height="24" rx="5" fill="none" stroke="#fff" stroke-width="3"/><path d="M7 16h26M14 5v7M26 5v7" stroke="#fff" stroke-width="3" stroke-linecap="round"/></svg>', 'Event'),
])
SHIELD = '<svg width="44" height="44" viewBox="0 0 24 24" style="flex:none"><path d="M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z" fill="#15803d"/><path d="M8 12l3 3 5-6" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
# A face-recognition glyph in iOS's style (drawn here, not Apple's artwork)
FACE = lambda s, c: (f'<svg width="{s}" height="{s}" viewBox="0 0 60 60"><path d="M4 18V10a6 6 0 0 1 6-6h8M42 4h8a6 6 0 0 1 6 6v8M56 42v8a6 6 0 0 1-6 6h-8M18 56h-8a6 6 0 0 1-6-6v-8" fill="none" stroke="{c}" stroke-width="3.6" stroke-linecap="round"/>'
                     f'<path d="M21 22v5M39 22v5M30 22v12h-3M22 41c5 4 11 4 16 0" fill="none" stroke="{c}" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></svg>')
FACE_SM = FACE(44, '#fff')
FACEID = (f'<div id="fidScan">{FACE(150, "#fff")}</div>'
          '<div id="fidCheck" style="display:none"><svg width="150" height="150" viewBox="0 0 60 60"><path d="M12 31l12 12 24-26" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="60" stroke-dashoffset="60"/></svg></div>')
CHECK_W = '<svg width="40" height="40" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>'

# The chat wallpaper's doodle pattern: our own line drawings in the style of WhatsApp's default (not its artwork).
import random, base64
random.seed(4)
ICONS_D = [
    'M0 6a6 6 0 0 1 12 0c0 7-12 12-12 12S-12 13-12 6a6 6 0 0 1 12 0z',                 # heart
    'M0-14l4 9 10 1-7 7 2 10-9-5-9 5 2-10-7-7 10-1z',                                     # star
    'M-10-8h18v14a6 6 0 0 1-6 6h-6a6 6 0 0 1-6-6zM8-4h4a4 4 0 0 1 0 8h-4M-6-16v4M0-16v4', # cup
    'M-4 8a4 4 0 1 1-4-4h4V-12l12-4v12a4 4 0 1 1-4-4h4',                                 # music note
    'M-14-6h7l3-5h8l3 5h7v16h-28zM0 2a4 4 0 1 0 0 .1',                                   # camera
    'M-12 6a8 8 0 0 1 2-14 10 10 0 0 1 19 2 7 7 0 0 1 3 12z',                             # cloud
    'M0-6a6 6 0 1 0 0 12 6 6 0 1 0 0-12M0-16v4M0 12v4M-16 0h4M12 0h4M-11-11l3 3M8 8l3 3M11-11l-3 3M-8 8l-3 3',  # sun
    'M-14 0l28-12-8 26-6-10z',                                                            # paper plane
    'M-12-10h24v16h-14l-8 6v-6h-2z',                                                      # chat bubble
    'M-12-4h24v16h-24zM-14-10h28v6h-28zM0-10v22M0-10c-6-8-12 0-6 0M0-10c6-8 12 0 6 0',   # gift
    'M0-12a12 12 0 1 0 0 24 12 12 0 1 0 0-24M0-6v7l5 4',                                 # clock
    'M-12 12C-12-4 0-12 12-12C12 4 4 12-12 12zM-12 12l12-12',                             # leaf
    'M-9-9a3 3 0 1 0 0 .1M9-9a3 3 0 1 0 0 .1M-9 4c4 6 14 6 18 0',                         # smile
    'M-7-14h14a3 3 0 0 1 3 3v22a3 3 0 0 1-3 3h-14a3 3 0 0 1-3-3v-22a3 3 0 0 1 3-3zM-3 9h6',  # phone
]
parts = []
cells = 5
for gy in range(cells):
    for gx in range(cells):
        x = (gx + .5 + random.uniform(-.25, .25)) * 400 / cells
        y = (gy + .5 + random.uniform(-.25, .25)) * 400 / cells
        d = random.choice(ICONS_D)
        parts.append(f'<path d="{d}" transform="translate({x:.0f} {y:.0f}) rotate({random.uniform(-25, 25):.0f}) scale({random.uniform(.9, 1.25):.2f})"/>')
tile = ('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400"><g fill="none" stroke="#c9b9a3" stroke-opacity=".55" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">'
        + ''.join(parts) + '</g></svg>')
DOODLE = 'data:image/svg+xml;base64,' + base64.b64encode(tile.encode()).decode()
row_logo = clean((web / 'logo-small.svg').read_text()).replace('<svg ', '<svg width="96" height="96" ', 1)
CAMSM = '<svg width="38" height="32" viewBox="0 0 38 32"><path d="M4 9h7l3-5h10l3 5h7v19H4z" fill="none" stroke="#111" stroke-width="3" stroke-linejoin="round"/><circle cx="19" cy="17" r="6" fill="none" stroke="#111" stroke-width="3"/></svg>'
TI = lambda d, c='#111': f'<svg width="40" height="40" viewBox="0 0 40 40"><path d="{d}" fill="none" stroke="{c}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>'
T_UPD = TI('M20 6a14 14 0 1 0 0.1 0M20 12a8 8 0 1 0 0.1 0')
T_CALL = TI('M12 6l5 6-3 4a17 17 0 0 0 9 9l4-3 6 5-3 5C18 33 6 21 7 9z')
T_COMM = TI('M14 16a5 5 0 1 0 0.1 0M27 16a5 5 0 1 0 0.1 0M5 32c1-6 5-9 9-9s8 3 9 9M18 32c1-6 5-9 9-9s8 3 9 9')
T_CHAT = TI('M8 8h24v18H18l-8 6v-6H8z', '#15803d')
T_YOU = TI('M20 8a6 6 0 1 0 0.1 0M8 34c1-8 6-12 12-12s11 4 12 12')
LOCKI = '<svg width="44" height="44" viewBox="0 0 24 24" style="flex:none"><rect x="4" y="10" width="16" height="12" rx="3" fill="#b98500"/><path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="#b98500" stroke-width="2.4"/></svg>'

out = src
for k, v in dict(CSS=css, ICONS=icons, BACK=BACK, VIDEO=VIDEO, CALL=CALL, TICK=TICK, REPLY=REPLY, OPEN=OPEN, BAR=BAR, BAR_A=BAR_A,
                 ATTACH=ATTACH, DOODLE=DOODLE, LOGO_ROW=row_logo, CAMSM=CAMSM, T_UPD=T_UPD, T_CALL=T_CALL, T_COMM=T_COMM, T_CHAT=T_CHAT, T_YOU=T_YOU, LOCKI=LOCKI, LOGO_SMALL=small, LOGO_LOCK=lock, SHIELD=SHIELD, FACE_SM=FACE_SM, FACEID=FACEID, CHECK_W=CHECK_W).items():
    out = out.replace('{{' + k + '}}', v)
assert '{{' not in out, re.findall(r'\{\{\w+\}\}', out)
(here / 'film.html').write_text(out)
print('ok', len(out))
