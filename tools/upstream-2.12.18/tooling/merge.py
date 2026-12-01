#!/usr/bin/env python3
"""Descriptor-level 3-way merge for the 2.11.49 -> 2.12.18 jump (round 45).

usage: merge.py <base-tree> <ours-tree> <theirs-tree> <out-tree> <report>

Why descriptor level: 2.12.18 re-partitioned packages across dex files, so a path
diff reports ~900 fake renames (gson / tink / jiguang all moved dex).

Rules
  * classes we ship in smali_classes14 (shim + our drop-in rewrites such as
    ui/common/LiquidGlassNavBar) win verbatim; upstream's inner classes of those
    owners are dropped so no class ends up defined twice
  * a class only upstream has  -> take theirs
  * a class only we have       -> keep ours; if upstream deleted it and *our own*
    kept method bodies still reference it, the reference-closure pass brings it back
  * per method: identical on one side -> that side; both changed -> line-level
    3-way with our line winning a true conflict; if the merged body is structurally
    broken (missing/duplicate label, register frame overrun, non-range invoke above
    v15) the whole method falls back to ours
Output: out-tree (mirrors the decode tree) + a report of every decision.
"""
import os, re, sys, difflib

REG = re.compile(r'\b([vp])\d+\b')
LABEL_DEF = re.compile(r'^\s*(:[A-Za-z0-9_]+)')
LABEL_REF = re.compile(r'(?<![A-Za-z0-9_])(:(?:goto_|cond_|pswitch_|sswitch_|array_|catch_|try_|label)[A-Za-z0-9_]*)')
REG_LOCALS = re.compile(r'^\s*\.locals\s+(\d+)')
REG_ANY = re.compile(r'\b([vp])(\d+)\b')
DEXDIR = re.compile(r'^smali(_classes\d+)?$')
FRAMEWORK = re.compile(r'^L(android|java|dalvik|javax|sun|org/w3c|org/xml|org/xmlpull|org/json|org/apache)/')
DESC_RE = re.compile(r'L[a-zA-Z0-9_$/]+;')


def norm_line(s):
    st = s.strip()
    if not st: return ''
    if st.startswith('#') or st.startswith('.line ') or st == '.prologue': return ''
    if st.startswith(('.local ', '.registers', '.end local', '.restart local', '.param', '.end param')): return ''
    return REG.sub(lambda m: m.group(1), s.rstrip())


def split_smali(text):
    pre, methods, post, cur = [], [], [], None
    for ln in text.split('\n'):
        st = ln.strip()
        if st.startswith('.method'):
            cur = [ln, []]
        elif st.startswith('.end method'):
            cur[1].append(ln); methods.append((cur[0], cur[1])); cur = None
        elif cur is not None:
            cur[1].append(ln)
        elif methods:
            post.append(ln)
        else:
            pre.append(ln)
    return pre, methods, post


def sig_of(m):
    return re.sub(r'\$\d+', '$N', m[0].strip())


def body_key(m):
    return tuple(x for x in (norm_line(l) for l in m[1]) if x)


def param_regs(sig):
    mm = re.search(r'\((.*?)\)', sig)
    if not mm: return 0
    d, n, i = mm.group(1), 0, 0
    while i < len(d):
        c = d[i]
        if c == '[':
            while i < len(d) and d[i] == '[': i += 1
            i += 1; n += 1
        elif c in 'JD':
            i += 1; n += 2
        elif c == 'L':
            i = d.index(';', i) + 1; n += 1
        else:
            i += 1; n += 1
    return n + (0 if ' static ' in sig else 1)


def validate(lines, sig):
    defined, refs = set(), set()
    locals_n = None
    maxv = maxp = -1
    block = None
    for ln in lines:
        st = ln.strip()
        if st.startswith(('.packed-switch', '.sparse-switch', '.array-data')):
            block = 'data'; continue
        if block:
            if st.startswith(('.end packed-switch', '.end sparse-switch', '.end array-data')):
                block = None; continue
            for r in LABEL_REF.findall(st): refs.add(r)
            continue
        if st.startswith(':'):
            m = LABEL_DEF.match(st)
            if m:
                if m.group(1) in defined: return ['duplicate label ' + m.group(1)]
                defined.add(m.group(1))
            continue
        for r in LABEL_REF.findall(st): refs.add(r)
        m = REG_LOCALS.match(st)
        if m: locals_n = int(m.group(1))
        if 'invoke-' in st and '/range' not in st:
            m = re.match(r'\s*invoke-[\w/]+ \{([^}]*)\}', st)
            if m:
                for kind, num in re.findall(r'\b([vp])(\d+)\b', m.group(1)):
                    if kind == 'v' and int(num) > 15:
                        return ['non-range invoke uses v' + num]
        for kind, num in REG_ANY.findall(st):
            if kind == 'v': maxv = max(maxv, int(num))
            else: maxp = max(maxp, int(num))
    missing = [x for x in sorted(refs - defined) if not x.startswith(':catch')]
    if missing: return ['missing label ' + missing[0]]
    if locals_n is not None:
        pr = param_regs(sig)
        if maxv >= locals_n + pr: return ['v%d beyond frame' % maxv]
    return []


def line3(base, ours, theirs):
    nb, no, nt = ([norm_line(x) for x in s] for s in (base, ours, theirs))
    out, conf = [], 0
    for tag, i1, i2, j1, j2 in difflib.SequenceMatcher(a=no, b=nt, autojunk=False).get_opcodes():
        if tag == 'equal': out += ours[i1:i2]
        elif tag == 'replace':
            if no[i1:i2] == nb[i1:i2]: out += theirs[j1:j2]
            elif nt[j1:j2] == nb[i1:i2]: out += ours[i1:i2]
            else: conf += 1; out += ours[i1:i2]
        elif tag == 'delete':
            if no[i1:i2] != nb[i1:i2]: conf += 1; out += ours[i1:i2]
        elif tag == 'insert':
            t = nt[j1:j2]
            if any(x and x in nb for x in t): conf += 1
            else: out += theirs[j1:j2]
    return out, conf


def scan(root):
    idx = {}
    for dp, _dn, fn in os.walk(root):
        rel = os.path.relpath(dp, root)
        parts = [] if rel == '.' else rel.split('/')
        if not parts or not DEXDIR.match(parts[0]): continue
        for name in fn:
            if not name.endswith('.smali'): continue
            desc = 'L' + '/'.join(parts[1:] + [name[:-len('.smali')]]) + ';'
            idx[desc] = os.path.join(rel, name)
    return idx


def read(root, rel):
    with open(os.path.join(root, rel), encoding='utf-8', errors='replace') as f:
        return f.read()


def write(root, rel, txt):
    p = os.path.join(root, rel)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'w', encoding='utf-8') as f:
        f.write(txt if txt.endswith('\n') else txt + '\n')


def defined_set(root):
    return set(scan(root))


def missing_refs(root):
    idx = defined_set(root)
    miss = set()
    for desc, rel in scan(root).items():
        txt = read(root, rel)
        kept, in_ann = [], False
        for ln in txt.split('\n'):
            st = ln.strip()
            if st.startswith('.annotation'): in_ann = True; continue
            if st.startswith('.end annotation'): in_ann = False; continue
            if in_ann or st.startswith('"'): continue
            kept.append(ln)
        for d in DESC_RE.findall('\n'.join(kept)):
            if not FRAMEWORK.match(d) and d not in idx:
                miss.add(d)
    return miss


def main(base_dir, ours_dir, theirs_dir, out_dir, report):
    B, O, T = scan(base_dir), scan(ours_dir), scan(theirs_dir)
    OWNED = {d for d, p in O.items() if p.startswith('smali_classes14/')}
    OWNED_OUTER = {d.split('$')[0] + ';' for d in OWNED}
    stats = dict(ours=0, theirs=0, merged=0, added=0, theirs_removed=0, ours_only=0, fallback=0)
    rep = []
    for desc in sorted(set(B) | set(O) | set(T)):
        if desc in OWNED:
            write(out_dir, O[desc], read(ours_dir, O[desc])); stats['ours'] += 1; continue
        if desc not in O and desc.split('$')[0] + ';' in OWNED_OUTER:
            stats['theirs_removed'] += 1; rep.append('drop(inner of ours) ' + desc); continue
        if desc not in O:
            if desc in B:
                stats['theirs_removed'] += 1; rep.append('drop(upstream deleted) ' + desc); continue
            write(out_dir, T[desc] if desc in T else O[desc],
                  read(theirs_dir, T[desc]) if desc in T else read(ours_dir, O[desc]))
            stats['added'] += 1; continue
        if desc not in T:
            write(out_dir, O[desc], read(ours_dir, O[desc])); stats['ours_only'] += 1; continue
        if desc not in B:
            write(out_dir, O[desc], read(ours_dir, O[desc])); stats['ours'] += 1; continue
        otxt = read(ours_dir, O[desc]); ttxt = read(theirs_dir, T[desc]); btxt = read(base_dir, B[desc])
        out_rel = T[desc]
        if otxt == btxt:
            write(out_dir, out_rel, ttxt); stats['theirs'] += 1; continue
        if ttxt == btxt or otxt == ttxt:
            write(out_dir, O[desc], otxt); stats['ours'] += 1; continue
        bp, bm, _ = split_smali(btxt)
        op, om, opost = split_smali(otxt)
        tp, tm, tpost = split_smali(ttxt)
        bmap = {sig_of(m): m for m in bm}
        omap = {sig_of(m): m for m in om}
        out_methods, notes = [], []
        for sig, m in {sig_of(x): x for x in tm}.items():
            if sig not in omap:
                if sig in bmap: notes.append('keep-deleted ' + sig[:90]); continue
                out_methods += [m[0]] + m[1]; continue
            o = omap[sig]
            if sig not in bmap:
                out_methods += [o[0]] + o[1]; continue
            if body_key(o) == body_key(bmap[sig]):
                out_methods += [m[0]] + m[1]
            elif body_key(m) == body_key(bmap[sig]) or body_key(o) == body_key(m):
                out_methods += [o[0]] + o[1]
            else:
                merged, conf = line3(bmap[sig][1], o[1], m[1])
                if validate(merged, o[0]):
                    merged = o[1]; stats['fallback'] += 1; notes.append('fallback-to-ours ' + sig[:90])
                elif conf: notes.append('conflict(%d) %s' % (conf, sig[:90]))
                out_methods += [o[0]] + merged
        for sig, m in omap.items():
            if sig in {sig_of(x) for x in tm}: continue
            if sig in bmap and body_key(m) != body_key(bmap[sig]):
                notes.append('drop-stale ' + sig[:90]); continue
            out_methods += [m[0]] + m[1]; notes.append('ours-only ' + sig[:90])
        text = '\n'.join(tp + out_methods + (tpost or opost))
        write(out_dir, out_rel, text)
        stats['merged'] += 1
        if notes: rep.append('## ' + desc); rep += ['   ' + n for n in notes]

    # reference closure: our kept bodies may still need classes upstream dropped
    for _ in range(8):
        todo = [d for d in missing_refs(out_dir) if d not in defined_set(out_dir) and (d in O or d in B)]
        if not todo: break
        for d in todo:
            src, rel = (ours_dir, O[d]) if d in O else (base_dir, B[d])
            write(out_dir, rel, read(src, rel))
        stats['restored'] = stats.get('restored', 0) + len(todo)
    left = sorted(d for d in missing_refs(out_dir) if d not in defined_set(out_dir))
    rep.append('== unresolved refs: %d' % len(left)); rep += ['  ' + d for d in left]

    with open(report, 'w') as f:
        f.write('\n'.join(rep) + '\n')
    print(stats)


if __name__ == '__main__':
    main(*sys.argv[1:6])
