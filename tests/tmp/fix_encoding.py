import sys

path = 'src/App.tsx'
s = open(path, encoding='utf-8').read()

MARKERS = set('\u00c4\u00e2\u0139\u0102\u013d\u015f\u2122\u201a\u2026\u203a\u2021\u20ac\u201d\u201c\u201e\u2030\u2014\u00c2\u00b7\u0081\u0098')

# cp1250 leaves 0x81 and 0x98 undefined; decoder produced U+0081 / U+0098 for them.
RAW_BYTES = {'\u0081': 0x81, '\u0098': 0x98}

def to_bytes(run):
    out = bytearray()
    for ch in run:
        if ch in RAW_BYTES:
            out.append(RAW_BYTES[ch])
        else:
            try:
                out.extend(ch.encode('cp1250'))
            except Exception:
                return None
    return bytes(out)

def reverse_run(run):
    b = to_bytes(run)
    if b is None:
        return None
    try:
        return b.decode('utf-8')
    except Exception:
        return None

# Find maximal runs of non-ASCII chars
runs = []
i = 0
while i < len(s):
    if ord(s[i]) > 127:
        j = i
        while j < len(s) and ord(s[j]) > 127:
            j += 1
        runs.append((i, s[i:j]))
        i = j
    else:
        i += 1

# Apply replacements from end to start so positions stay valid
repls = []
for pos, run in runs:
    if not any(c in MARKERS for c in run):
        continue
    out = reverse_run(run)
    if out is not None and out != run:
        repls.append((pos, run, out))

for pos, run, out in reversed(repls):
    s = s[:pos] + out + s[pos + len(run):]

open(path, 'w', encoding='utf-8', newline='').write(s)
print('replacements applied:', len(repls))
for pos, run, out in repls:
    print('%d: %s -> %s' % (pos, repr(run), repr(out)))
