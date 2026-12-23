#!/usr/bin/env python3
"""Upgrade the Backend Hub: content for 64 topics, tests 02-10, projects, interview page, animations."""
import json, re, random, html, importlib.util, subprocess, os
SITE = '/home/claude/site'
W = '/home/claude/work'
def R(f): return open(os.path.join(SITE, f), encoding='utf-8').read()
def Wf(f, s): open(os.path.join(SITE, f), 'w', encoding='utf-8').write(s)

# ---------- load data ----------
hd = R('hub-data.js')
a = hd.index('{'); b = hd.index('};') + 1
D = json.loads(hd[a:b]); tail = hd[b:]
SEC = {s['id']: s for s in D['sections']}
TOP = {t['s']: t for t in D['topics']}
FOCUS = {'rest', 'graphql', 'grpc'}
C = {}; TESTS = {}; PROJ = {}
for n in range(1, 11):
    sp = importlib.util.spec_from_file_location('s%02d' % n, f'{W}/content/s{n:02d}.py'); m = importlib.util.module_from_spec(sp); sp.loader.exec_module(m)
    C.update(m.TOPICS)
    if hasattr(m, 'TEST'): TESTS['%02d' % n] = m.TEST
    if hasattr(m, 'PROJECT'): PROJ['%02d' % n] = m.PROJECT
assert set(C) == set(TOP) - FOCUS, set(TOP) - FOCUS - set(C)
SCENES = json.loads(subprocess.check_output(['node', '-e', f"console.log(JSON.stringify(require('{W}/scenes.cjs')))"]))
assert set(SCENES) == set(TOP), set(TOP) ^ set(SCENES)
for k, sc in SCENES.items():
    ids = {n[0] for n in sc['n']}
    for st in sc['s']:
        for m in st.get('m', []): assert m[0] in ids and m[1] in ids, (k, m)
        for key in ('h', 'x', 'd'): assert all(i in ids for i in st.get(key, [])), (k, key)
        assert all(i in ids for i in st.get('st', {})), (k, 'st')
for sid, T in TESTS.items():
    assert len(T) == 15, sid
    for q in T: assert q[4] in TOP and TOP[q[4]]['sec'] == sid, (sid, q[4])

esc = lambda s: html.escape(s, quote=True)
LVL = {'Basic': 'basic', 'Intermediate': 'intermediate', 'Advanced': 'advanced'}

def iq_html(slug, i, lvl, q, a, title):
    sec = TOP[slug]['sec']
    return (f'<div class="iq" data-iq="{slug}:i{i}" data-topic="{slug}" data-sec="{sec}" data-level="{lvl}"><div class="iq-h"><span class="lvl lvl-{LVL[lvl]}">{lvl}</span><span class="iq-t">{esc(title)}</span><label class="conf"><input type="checkbox" data-conf> I can answer this</label></div>\n'
            f'<p class="iq-q">{q}</p>\n<textarea id="ans-{slug}-{i}" placeholder="Answer out loud or type it here first. Your answer is saved." rows="3" aria-label="Your answer"></textarea>\n'
            f'<div class="iq-b"><button type="button" class="btn-s" data-show>Show model answer</button><button type="button" class="btn-s ai" data-fb hidden>Get feedback from Claude</button></div>\n'
            f'<div class="model" hidden><div class="lab">Model answer</div>{a}</div><div class="fb" hidden></div></div>')

def proj_card(key, p, sec, full):
    s = SEC[sec]
    head = (f'<article class="proj" id="proj-{key}" data-proj="{key}" data-steps="{len(p["steps"])}" style="--sc:{s["color"]};--sc-bg:{s["bg"]}"><div class="proj-h"><div><div class="lab">{esc(s["name"])} · practice project</div><h3>{esc(p["title"])}</h3><p class="stack">{esc(p["stack"])}</p></div>'
            f'<div class="proj-p"><b data-proj-count>0</b>/{len(p["steps"])} steps<div class="st-bar"><i data-proj-bar></i></div></div></div><p>{esc(p["blurb"])}</p>')
    if not full:
        return head + f'<a class="btn-s solid" href="projects.html#proj-{key}">Open the project checklist →</a></article>'
    steps = ''.join(f'<li><label><input type="checkbox" data-step="{key}:{i}"><span><b>{esc(t)}</b>{d}</span></label></li>' for i, (t, d) in enumerate(p['steps']))
    stretch = ''.join(f'<li>{esc(x)}</li>' for x in p['stretch'])
    links = ' · '.join(f'<a href="{l}.html">Read {esc(TOP[l]["t"])}</a>' for l in p['links'])
    return head + f'<ol class="steps">{steps}</ol><div class="lab" style="margin-top:14px">Stretch goals</div><ul class="stretch">{stretch}</ul><p class="proj-links">{links}</p></article>'


EXTRA_LI = '<li><a href="#real-world">In the real world</a></li><li><a href="#interview">Interview questions</a></li><li><a href="#project">Practice project</a></li>'
def fix_ol(ol, extras):
    items = re.findall(r'<li>.*?</li>', ol)
    pat = r'href="#(viz|real-world|interview|project)"' if extras else r'href="#viz"'
    items = [x for x in items if not re.search(pat, x)]
    out = ['<li><a href="#viz">See it in motion</a></li>']
    for x in items:
        if extras and 'href="#quiz"' in x: out.append(EXTRA_LI)
        out.append(x)
    return ''.join(out), len(out) + (2 if extras else 0)
def fix_tocs(s, extras):
    def nav(m):
        ol, _ = fix_ol(m.group(2), extras); return m.group(1) + ol + m.group(3)
    s = re.sub(r'(<nav class="toc"[^>]*><h2>On this page</h2><ol>)(.*?)(</ol>)', nav, s, count=1, flags=re.S)
    def det(m):
        ol, n = fix_ol(m.group(3), extras); n = len(re.findall(r'<li>', ol)); return m.group(1) + str(n) + m.group(2) + ol + m.group(4)
    s = re.sub(r'(<details class="toc-inline"><summary>On this page \()\d+(\)</summary><ol>)(.*?)(</ol>)', det, s, count=1, flags=re.S)
    return s

def viz_html(slug):
    sc = dict(SCENES[slug]); sc['id'] = re.sub(r'[^a-z0-9]', '', slug)[:24]
    data = json.dumps(sc, ensure_ascii=False).replace('</', '<\\/')
    return ('<section class="viz-wrap" id="viz" aria-label="Animated walkthrough"><figure class="viz" data-viz tabindex="0">'
            f'<div class="viz-h"><span class="lab">See it in motion</span><b>{esc(sc["t"])}</b><span class="viz-n"></span></div>'
            '<div class="viz-stage"></div><figcaption class="viz-cap" aria-live="polite"></figcaption>'
            '<div class="viz-ctl"><button type="button" class="vbtn" data-v="restart" aria-label="Restart">↺</button><button type="button" class="vbtn" data-v="prev" aria-label="Previous step">←</button>'
            '<button type="button" class="btn-s solid vplay" data-v="play" aria-pressed="false">Play</button><button type="button" class="vbtn" data-v="next" aria-label="Next step">→</button><div class="viz-dots"></div></div>'
            f'<script type="application/json">{data}</script></figure></section>')

# ---------- cards / data ----------
for slug, c in C.items():
    cards = D['cards'].setdefault(slug, [])
    cards[:] = [x for x in cards if not x[0].startswith(slug + ':c')]
    new = [[f'{slug}:c{i}', f, f'<b>{s}</b><br>{e}'] for i, (f, s, e) in enumerate(c['cards'])]
    D['cards'][slug] = new + cards
n_cards = sum(len(v) for v in D['cards'].values())
D['iv'] = [{'s': t['s'], 'n': (9 if t['s'] in FOCUS else 4)} for t in D['topics']]
n_iv = sum(x['n'] for x in D['iv'])
for sid in TESTS: D['tests'][sid] = {'n': 15, 'title': SEC[sid]['name'] + ' section test'}
D['projects'] = [{'key': f['s'], 'proj': f['proj'], 'steps': f['steps']} for f in D['focus']] + [{'key': p['key'], 'proj': p['title'], 'steps': len(p['steps'])} for sid, p in sorted(PROJ.items())]
ex = [e for e in D['extra'] if not (e['href'].startswith('test-') and e['href'] != 'test-01.html')]
for e in ex:
    if e['href'] == 'interview.html': e['sub'] = f'{n_iv} interview questions across all 67 topics'
    if e['href'] == 'review.html': e['sub'] = f'Spaced-repetition review of {n_cards} cards'
for sid in sorted(TESTS): ex.append({'href': f'test-{sid}.html', 't': SEC[sid]['name'] + ' section test', 'sub': '15 mixed questions'})
for sid, p in sorted(PROJ.items()): ex.append({'href': f'projects.html#proj-{p["key"]}', 't': p['title'], 'sub': 'Practice project · ' + SEC[sid]['name']})
D['extra'] = ex
Wf('hub-data.js', hd[:a] + json.dumps(D, ensure_ascii=False, separators=(',', ':')) + tail)

# ---------- topic pages ----------
for t in D['topics']:
    slug, f = t['s'], t['s'] + '.html'; s = R(f); sec = t['sec']
    s = re.sub(r'<section class="viz-wrap".*?</figure></section>', '', s, flags=re.S)
    i = s.index('<section class="primer"'); j = s.index('</section>', i) + len('</section>')
    s = s[:j] + viz_html(slug) + s[j:]
    if slug in C:
        c = C[slug]
        for sid in ('real-world', 'interview', 'project'):
            s = re.sub(r'<section class="extra" id="%s">.*?</section>' % sid, '', s, flags=re.S)
        cases = ''.join(f'<div class="case"><div class="lab">{esc(co)}</div><h3>{esc(ti)}</h3><p>{body}</p><p class="takeaway"><b>Takeaway:</b> {esc(tk)}</p></div>' for co, ti, body, tk in c['cases'])
        ivs = ''.join(iq_html(slug, i, lv, q, a_, t['t']) for i, (lv, q, a_) in enumerate(c['iq']))
        pr = PROJ.get(sec)
        proj = proj_card(pr['key'], pr, sec, False) if pr else proj_card('rest', {'title': D['focus'][0]['proj'], 'stack': 'Node.js · Express · PostgreSQL (pg) · Jest + Supertest', 'blurb': 'A production-shaped REST API that puts this section\'s ideas into practice.', 'steps': [None] * 10}, '01', False)
        extra = (f'<section class="extra" id="real-world"><h2>In the real world</h2><div class="cases">{cases}</div></section>'
                 f'<section class="extra" id="interview"><h2>Interview questions</h2><p class="sub">Try answering before revealing the model answer. Tick "I can answer this" once you\'re confident; your answers are saved. <a href="interview.html#t-{slug}">All interview questions →</a></p>{ivs}</section>'
                 f'<section class="extra" id="project"><h2>Practice project</h2>{proj}</section>')
        q = s.index('<section class="quiz" id="quiz"')
        s = s[:q] + extra + s[q:]
        nc = len(D['cards'][slug])
        s = re.sub(r'<b>\d+ cards?</b> for this topic', f'<b>{nc} cards</b> for this topic', s)
        s = re.sub(r'<span><b>\d+</b> flashcards</span>', f'<span><b>{nc}</b> flashcards</span>', s)
        if sec != '01' and 'section test</a>' not in s.split('class="related"')[-1][:600]:
            s = re.sub(r'(<p class="related">.*?)(</p>)', lambda m: m.group(1) + f' Ready to test yourself? <a href="test-{sec}.html">Take the {esc(SEC[sec]["name"])} section test</a>.' + m.group(2), s, count=1, flags=re.S)
    s = fix_tocs(s, slug in C)
    Wf(f, s)

# ---------- section tests ----------
t1 = R('test-01.html')
head = t1[:t1.index('</header>') + len('</header>')]
for sid, T in sorted(TESTS.items()):
    sc = SEC[sid]; rnd = random.Random(int(sid) * 97)
    qs = []
    for n, (q, opts, ok, why, slug) in enumerate(T, 1):
        order = list(range(len(opts))); rnd.shuffle(order)
        ans = order.index(ok)
        btns = ''.join(f'<button type="button">{opts[k]}</button>' for k in order)
        qs.append(f'<div class="qq" data-a="{ans}" data-topic="{slug}"><p class="qt">{n}. {q}</p><div class="opts">{btns}</div><div class="why" hidden>{why} <a href="{slug}.html">Review {esc(TOP[slug]["t"])} →</a></div></div>')
    pg = head.replace('<title>API Design section test', f'<title>{esc(sc["name"])} section test')
    pg = re.sub(r'<title>[^<]*</title>', f'<title>{esc(sc["name"])} section test · Backend Hub</title>', pg)
    body = (f'<div class="page wrap"><nav class="crumb" aria-label="Breadcrumb"><a href="index.html">Home</a><span>/</span><a href="index.html#sec-{sid}">{esc(sc["name"])}</a><span>/</span><span>Section test</span></nav>'
            f'<div style="--sc:{sc["color"]};--sc-bg:{sc["bg"]}"><h1>{esc(sc["name"])} section test</h1><p class="desc">15 mixed questions across the {esc(sc["name"])} topics. Aim for 12 or more; the breakdown at the end shows which topics to revisit.</p>'
            f'<section class="quiz" id="quiz" data-quiz="test-{sid}"><h2>Questions</h2><p class="sub">Answer all 15, then see your breakdown. <span class="score" data-score>0 / 15</span> <span data-best></span></p>{"".join(qs)}</section>'
            f'<div class="test-result" data-test-result="{sid}" hidden></div><div class="finish"><p>Want a fresh attempt? Reset the answers and try again.</p><button type="button" class="btn-done" data-retake>Retake test</button></div></div></div>\n'
            '<script src="hub-data.js"></script><script src="hub.js"></script>\n</body></html>')
    Wf(f'test-{sid}.html', pg + body)

# ---------- projects page ----------
pp = R('projects.html')
pp = re.sub(r'<article class="proj" id="proj-sec-\d\d".*?</article>', '', pp, flags=re.S)
newp = ''.join(proj_card(p['key'], p, sid, True) for sid, p in sorted(PROJ.items()))
pp = re.sub(r'<p class="note-box">[^<]*</p>', '<p class="note-box">Every section now has a project. Each one builds on the PERN stack you already use, so finished projects double as portfolio pieces.</p>', pp)
pp = pp.replace('<p class="note-box">', newp + '<p class="note-box">', 1)
pp = pp.replace('<p class="desc">Build it yourself with Node.js, Express and PostgreSQL. Tick steps as you finish them; progress is saved.</p>',
                f'<p class="desc">{3 + len(PROJ)} projects, one or more per section, built with Node.js, Express and PostgreSQL. Tick steps as you finish them; progress is saved.</p><nav class="proj-nav" aria-label="Projects">' +
                ''.join(f'<a href="#proj-{f["s"]}">{esc(TOP[f["s"]]["t"])}</a>' for f in D['focus']) + ''.join(f'<a href="#proj-{p["key"]}">{esc(SEC[sid]["name"])}</a>' for sid, p in sorted(PROJ.items())) + '</nav>')
Wf('projects.html', pp)

# ---------- interview page ----------
iv = R('interview.html')
old_iqs = {}
for m in re.finditer(r'<div class="iq" data-iq="([a-z0-9-]+):i(\d+)".*?<div class="fb" hidden></div></div>', iv, flags=re.S):
    old_iqs.setdefault(m.group(1), []).append(m.group(0))
groups = []
for sec in D['sections']:
    ts = [t for t in D['topics'] if t['sec'] == sec['id']]
    groups.append(f'<h2 class="iv-sec" data-iv-secg="{sec["id"]}" style="--sc:{sec["color"]};--sc-bg:{sec["bg"]}"><span class="num">{sec["id"]}</span>{esc(sec["name"])}</h2>')
    for t in ts:
        groups.append(f'<h3 class="grp-h" data-iv-group="{t["s"]}" id="t-{t["s"]}" style="--sc:{sec["color"]};--sc-bg:{sec["bg"]}"><a href="{t["s"]}.html">{esc(t["t"])}</a></h3>')
        if t['s'] in FOCUS:
            groups += [re.sub(r'data-topic="([a-z-]+)" data-level', lambda m: f'data-topic="{m.group(1)}" data-sec="{sec["id"]}" data-level', x) for x in old_iqs[t['s']]]
        else:
            groups += [iq_html(t['s'], i, lv, q, a_, t['t']) for i, (lv, q, a_) in enumerate(C[t['s']]['iq'])]
sec_btns = '<button type="button" data-s="all" aria-selected="true">All sections</button>' + ''.join(f'<button type="button" data-s="{s["id"]}" aria-selected="false">{esc(s["name"])}</button>' for s in D['sections'])
topt = '<option value="all">All topics</option>' + ''.join(f'<option value="{t["s"]}" data-sec="{t["sec"]}">{esc(t["t"])}</option>' for t in D['topics'])
bar = (f'<div class="iv-bar"><div class="tabs iv-secs" role="tablist" data-iv-sec>{sec_btns}</div>'
       f'<div class="iv-row"><label class="iv-sel">Topic <select data-iv-topic>{topt}</select></label><div class="tabs" data-iv-level><button type="button" data-l="all" aria-selected="true">Any level</button><button type="button" data-l="Basic" aria-selected="false">Basic</button><button type="button" data-l="Intermediate" aria-selected="false">Intermediate</button><button type="button" data-l="Advanced" aria-selected="false">Advanced</button></div>'
       f'<label class="iv-todo"><input type="checkbox" data-iv-todo> Only ones I can\'t answer yet</label></div></div>'
       f'<p class="iv-prog">Confident: <b data-conf-count>0</b> of {n_iv} questions. <span data-iv-shown></span></p>')
i0 = iv.index('<div class="iv-bar">'); i1 = iv.index('<p class="note-box">')
i2 = iv.index('</p>', i1) + 4
iv = iv[:i0] + bar + ''.join(groups) + '<p class="iv-empty" data-iv-empty hidden>No questions match these filters.</p>' + iv[i2:]
iv = iv.replace('<p class="desc">Real interview-style questions with model answers.', f'<p class="desc">{n_iv} interview-style questions across all 67 topics, with model answers.')
Wf('interview.html', iv)

# ---------- home page ----------
ix = R('index.html')
ix = ix.replace('<div><b>250</b><span>flashcards</span></div>', f'<div><b>{n_cards}</b><span>flashcards</span></div>')
ix = re.sub(r'<p>\d+ cards with spaced repetition\.', f'<p>{n_cards} cards with spaced repetition.', ix)
ix = re.sub(r'<b><span data-conf-count>0</span><small>/\d+</small></b>', f'<b><span data-conf-count>0</span><small>/{n_iv}</small></b>', ix)
ix = re.sub(r'(<a class="tool" href="interview.html"><b>Interview prep</b><p>)[^<]*', r'\g<1>' + f'{n_iv} questions across every topic, with model answers and feedback from Claude.', ix)
ix = re.sub(r'(<a class="tool" href="projects.html"><b>Practice projects</b><p>)[^<]*', r'\g<1>' + f'{3 + len(PROJ)} projects, one per section, built with Node.js, Express and PostgreSQL.', ix)
for sid in TESTS:
    a0 = ix.index(f'id="sec-{sid}"'); nxt = ix.find('<div class="station"', a0 + 10); end = nxt if nxt > 0 else ix.index('</div>\n', ix.index('class="path"'))
    block = ix[a0:end]
    if 'class="st-test"' in block: continue
    k = block.rindex('</div></div>')
    block = block[:k] + f'<a class="st-test" href="test-{sid}.html">Take the section test →</a> <span class="st-best" data-test-best="{sid}"></span>' + block[k:]
    ix = ix[:a0] + block + ix[end:]
ix = re.sub(r'<p class="h-sub">Hands-on versions of key topics,[^<]*</p>', '<p class="h-sub">Hands-on versions of key topics, with playgrounds and demos you can click. Every topic page also opens with an animated walkthrough.</p>', ix)
if 'name="claude:search"' not in ix:
    ix = ix.replace('<title>Backend Hub</title>', '<title>Backend Hub</title><meta name="claude:search" content="A personal backend engineering learning hub covering 67 topics in ten sections, from REST, GraphQL and gRPC to databases, caching, security, deployment and distributed systems. Each topic has notes, an animated walkthrough, quizzes, flashcards with spaced repetition, interview questions and practice projects, plus an in-browser API Lab for writing Express and PostgreSQL APIs. Light, notebook-style study site with a roadmap and progress dashboard.">', 1)
Wf('index.html', ix)

# ---------- hub.js ----------
js = R('hub.js')
viz = open(f'{W}/viz.js').read()
js = re.sub(r'\n  /\* ================= topic animations.*?\n  \}\)\(\);\n', '\n', js, flags=re.S)
mark = '  /* ================= global navigation'
assert mark in js
js = js.replace(mark, viz.strip('\n') + '\n' + mark, 1)
js = js.replace("var ivTot=D.focus.reduce(function(a,f){return a+f.n},0);", "var ivTot=(D.iv||D.focus).reduce(function(a,f){return a+f.n},0);")
old_ivr = js[js.index("$('[data-ivr]').innerHTML=D.focus.map("):js.index("var ld=$('[data-labdash]')")]
new_ivr = ("$('[data-ivr]').innerHTML=D.sections.map(function(s){var k=0,n=0;(D.iv||D.focus).forEach(function(f){var t=TOP[f.s];if(!t||t.sec!==s.id)return;n+=f.n;for(var i=0;i<f.n;i++)if(S.p.conf[f.s+':i'+i])k++});\n"
           "      return '<div class=\"sr\" style=\"--sc:'+s.color+';--sc-bg:'+s.bg+'\"><div class=\"sr-n\"><span class=\"num\">'+s.id+'</span><a href=\"interview.html\">'+esc(s.name)+'</a></div><div class=\"sr-bar\"><i style=\"width:'+(n?k/n*100:0)+'%;background:var(--good)\"></i></div><div class=\"sr-v\">'+k+'/'+n+'</div></div>'}).join('');\n"
           "    $('[data-projs]').innerHTML=(D.projects||[]).map(function(f){var k=0;for(var i=0;i<f.steps;i++)if(S.p.proj[f.key+':'+i])k++;\n"
           "      return '<div class=\"sr\"><div class=\"sr-n\"><a href=\"projects.html#proj-'+f.key+'\">'+esc(f.proj)+'</a></div><div class=\"sr-bar\"><i style=\"width:'+(k/f.steps*100)+'%;background:var(--accent)\"></i></div><div class=\"sr-v\">'+k+'/'+f.steps+'</div></div>'}).join('');\n    ")
js = js.replace(old_ivr, new_ivr)
old_f = js[js.index('  /* interview page filters */'):js.index('  /* ================= projects ================= */')]
new_f = r'''  /* interview page filters: section, topic, level, not-yet-confident */
  var ivs=$('[data-iv-sec]'),ivl=$('[data-iv-level]'),ivt=$('[data-iv-topic]'),ivd=$('[data-iv-todo]');
  if(ivs){var fS='all',fT='all',fL='all',fD=false;
    function applyIv(){var shown=0,vis={},secVis={};
      $$('[data-iq]').forEach(function(q){var t=q.getAttribute('data-topic'),ok=(fS==='all'||q.getAttribute('data-sec')===fS)&&(fT==='all'||t===fT)&&(fL==='all'||q.getAttribute('data-level')===fL)&&(!fD||!S.p.conf[q.getAttribute('data-iq')]);q.hidden=!ok;if(ok){shown++;vis[t]=1;secVis[q.getAttribute('data-sec')]=1}});
      $$('[data-iv-group]').forEach(function(h){h.hidden=!vis[h.getAttribute('data-iv-group')]});
      $$('[data-iv-secg]').forEach(function(h){h.hidden=!secVis[h.getAttribute('data-iv-secg')]});
      var e=$('[data-iv-empty]');if(e)e.hidden=shown>0;var sh=$('[data-iv-shown]');if(sh)sh.textContent='Showing '+shown+'.'}
    function topicOpts(){$$('option',ivt).forEach(function(o){var s=o.getAttribute('data-sec');o.hidden=!!s&&fS!=='all'&&s!==fS});if(fT!=='all'&&TOP[fT]&&fS!=='all'&&TOP[fT].sec!==fS){fT='all';ivt.value='all'}}
    function setSec(v){fS=v;$$('button',ivs).forEach(function(x){x.setAttribute('aria-selected',x.getAttribute('data-s')===v)});topicOpts()}
    $$('button',ivs).forEach(function(b){b.onclick=function(){setSec(b.getAttribute('data-s'));applyIv()}});
    $$('button',ivl).forEach(function(b){b.onclick=function(){fL=b.getAttribute('data-l');$$('button',ivl).forEach(function(x){x.setAttribute('aria-selected',x===b)});applyIv()}});
    ivt.addEventListener('change',function(){fT=ivt.value;if(fT!=='all'&&TOP[fT])setSec(TOP[fT].sec);applyIv()});
    if(ivd)ivd.addEventListener('change',function(){fD=ivd.checked;applyIv()});
    var hm=/^#t-([a-z0-9-]+)$/.exec(location.hash);if(hm&&TOP[hm[1]]){fT=hm[1];ivt.value=fT;setSec(TOP[fT].sec)}
    applyIv();onState(function(){if(fD)applyIv()});
  }

'''
js = js.replace(old_f, new_f)

RM_ADD = [
 ("chk:[['rest-lesson.html','REST interactive lesson']", "['test-02.html','Network Communications section test'],"),
 ("chk:[['transactions.html#quiz','Transactions quiz']", "['test-04.html','Databases section test'],"),
 ("chk:[['auth.html#quiz','Auth quiz']", "['test-08.html','Security section test'],"),
 ("chk:[['graphql-lesson.html','GraphQL interactive lesson']", "['test-07.html','Data Formats section test'],"),
 ("chk:[['caching-strategies.html#quiz','Caching quiz']", "['test-05.html','Caching section test'],"),
 ("chk:[['load-balancing.html#quiz','Load balancing quiz']", "['test-03.html','Web Servers section test'],['test-06.html','Data Processing section test'],"),
 ("chk:[['docker.html#quiz','Docker quiz']", "['test-09.html','Deployment section test'],"),
 ("chk:[['lab.html#bank','Interview question bank']", "['test-10.html','Distributed Systems section test'],"),
]
for key, extra in RM_ADD:
    assert key in js, key
    js = js.replace(key, 'chk:[' + extra + key[5:], 1)
Wf('hub.js', js)

# ---------- css ----------
css = R('hub.css')
css = re.sub(r'\n/\* ---------- topic animations ---------- \*/.*?/\* ---------- end topic animations ---------- \*/\n', '\n', css, flags=re.S)
css += open(f'{W}/viz.css').read()
Wf('hub.css', css)
print('cards', n_cards, 'iv', n_iv, 'tests', len(TESTS), 'projects', len(PROJ))
