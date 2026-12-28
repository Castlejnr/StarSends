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

out = src
for k, v in dict(CSS=css, ICONS=icons, BACK=BACK, VIDEO=VIDEO, CALL=CALL, TICK=TICK, REPLY=REPLY, OPEN=OPEN, BAR=BAR, BAR_A=BAR_A,
                 ATTACH=ATTACH, LOGO_SMALL=small, LOGO_LOCK=lock, SHIELD=SHIELD, FACE_SM=FACE_SM, FACEID=FACEID, CHECK_W=CHECK_W).items():
    out = out.replace('{{' + k + '}}', v)
assert '{{' not in out, re.findall(r'\{\{\w+\}\}', out)
(here / 'film.html').write_text(out)
print('ok', len(out))
