"""Wire the 5 new lessons into the hub. Run after restoring site from site.orig and running mk.py."""
import re, sys, os, glob
SITE = sys.argv[1]
def rd(f): return open(os.path.join(SITE, f), encoding='utf-8').read()
def wr(f, s): open(os.path.join(SITE, f), 'w', encoding='utf-8').write(s)

LS = [  # file, nav label, card kicker, card title, blurb, topic slugs, svg body, search title
  ('caching-lesson.html', 'Caching', 'Caching · Lesson', 'Caching Lab', 'Run a live cache in front of a database, cause a stampede and fix it, and race LRU against LFU.',
   ['caching-strategies'], '<rect x="12" y="20" width="76" height="22" rx="5"/><rect x="12" y="58" width="76" height="22" rx="5"/><path d="M50 42v16"/>'),
  ('indexes-lesson.html', 'Indexes', 'Databases · Lesson', 'Index Lab', 'Query 100,000 rows, add and drop indexes, read the plan, and walk a B-tree page by page.',
   ['indexes'], '<rect x="38" y="10" width="24" height="16" rx="3"/><rect x="10" y="70" width="24" height="16" rx="3"/><rect x="66" y="70" width="24" height="16" rx="3"/><path d="M50 26 22 70M50 26l28 44"/>'),
  ('load-balancing-lesson.html', 'Load balancing', 'Web Servers · Lesson', 'Load Balancer Lab', 'Route live traffic over four servers, kill one, turn on health checks, and compare mod-N with a hash ring.',
   ['load-balancing'], '<circle cx="20" cy="50" r="9"/><path d="M29 50h14M43 50l30-28M43 50h30M43 50l30 28"/><circle cx="82" cy="22" r="7"/><circle cx="82" cy="50" r="7"/><circle cx="82" cy="78" r="7"/>'),
  ('isolation-levels-lesson.html', 'Isolation levels', 'Databases · Lesson', 'Isolation Level Lab', 'Step two transactions side by side and watch lost updates and write skew happen, or get blocked.',
   ['isolation-levels'], '<path d="M30 12v76M70 12v76"/><rect x="18" y="24" width="24" height="12" rx="3"/><rect x="58" y="44" width="24" height="12" rx="3"/><rect x="18" y="64" width="24" height="12" rx="3"/>'),
  ('tcp-http-lesson.html', 'TCP & HTTP', 'Networking · Lesson', 'TCP & HTTP Lab', 'Watch the handshake, drop packets on TCP and UDP, and load one page over HTTP/1.1, 2 and 3.',
   ['tcp-and-udp', 'http-protocol'], '<path d="M22 10v80M78 10v80M22 22l56 14M78 44 22 58M22 70l56 14"/>'),
]

# 1. home page: cards, chips with stars
s = rd('index.html')
cards = ''.join(f'\n  <a class="lesson" href="{f}"><span class="k">{k}</span><b>{t}</b><p>{b}</p><span class="go">Open lesson →</span><svg viewBox="0 0 100 100" fill="none" stroke="#fff" stroke-width="6">{svg}</svg></a>' for f, _, k, t, b, _s, svg in LS)
i = s.index('<a class="lesson" href="grpc-lesson.html">'); j = s.index('</a>', i) + 4
assert 'caching-lesson.html' not in s
s = s[:j] + cards + s[j:]
for f, *_r in LS:
    for slug in _r[4]:
        s = s.replace(f'<a class="chip" href="{slug}.html"', f'<a class="chip star" href="{slug}.html"')
s = s.replace('Hands-on versions of key topics, with playgrounds and demos you can click.', 'Eight hands-on lessons with playgrounds and simulations you can click.')
wr('index.html', s)

# 2. sidebar star on every page + lesson banner on topic pages
slugs = {slug: f for f, *_r in LS for slug in _r[4]}
n = 0
for path in glob.glob(os.path.join(SITE, '*.html')):
    h = open(path, encoding='utf-8').read(); o = h
    for slug in slugs:
        h = re.sub(r'(data-slug-link="' + slug + r'"><span class="tick"></span>[^<]+)</a>', r'\1<span class="lsn" title="Interactive lesson">★</span></a>', h)
    base = os.path.basename(path)[:-5]
    if base in slugs and 'lesson-banner' not in h:
        f = slugs[base]; title = [x for x in LS if x[0] == f][0][3]
        h = h.replace('<section class="primer"', f'<div class="lesson-banner"><p><b>Interactive lesson: {title}</b>Simulations you can click, then a short quiz.</p><a href="{f}">Open the lesson</a></div><section class="primer"', 1)
        assert 'lesson-banner' in h, base
    if h != o:
        open(path, 'w', encoding='utf-8').write(h); n += 1
print('pages touched', n)

# 3. hub.js: menu list and roadmap checks
s = rd('hub.js')
s = s.replace("['grpc-lesson.html','gRPC']];", "['grpc-lesson.html','gRPC']," + ','.join(f"['{f}','{lab}']" for f, lab, *_ in LS) + "];")
adds = {
  "['rest-lesson.html','REST interactive lesson'],": "['tcp-http-lesson.html','TCP & HTTP interactive lesson'],",
  "['indexes.html#quiz','Indexes quiz'],": "['indexes-lesson.html','Index Lab: query plans and B-trees'],['isolation-levels-lesson.html','Isolation Level Lab'],",
  "['caching-strategies.html#quiz','Caching quiz'],": "['caching-lesson.html','Caching Lab: cache simulator'],",
}
for k, v in adds.items():
    assert k in s, k; s = s.replace(k, k + v, 1)
m = re.search(r"chk:\[\['test-03\.html','Web Servers section[^']*'\]", s)
assert m
s = s[:m.end()] + ",['load-balancing-lesson.html','Load Balancer Lab']" + s[m.end():]
assert s.count('caching-lesson.html') == 2
wr('hub.js', s)

# 4. search entries
s = rd('hub-data.js')
k = '{"href":"rest-lesson.html"'
assert k in s
ent = ','.join('{"href":"%s","t":"%s","sub":"Interactive lesson · simulations · quiz"}' % (f, t) for f, _, _, t, *_ in LS)
s = s.replace(k, ent + ',' + k, 1)
wr('hub-data.js', s)
print('ok')
