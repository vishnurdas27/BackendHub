"""Wrap lesson body fragments in the hub chrome. Usage: python3 mk.py <site_dir>"""
import sys, re, json, subprocess, os
SITE = sys.argv[1]
HERE = os.path.dirname(os.path.abspath(__file__))
data = json.loads(subprocess.check_output(['node', '-e', 'global.window={};require(process.argv[1]);process.stdout.write(JSON.stringify({s:window.HUB.sections,t:window.HUB.topics.map(t=>({s:t.s,t:t.t,sec:t.sec}))}))', os.path.join(SITE, 'hub-data.js')]))
SECS = {s['id']: s for s in data['s']}
TOP = {t['s']: t for t in data['t']}

LESSONS = [
  dict(file='caching-lesson.html', body='caching.html', topic='caching-strategies', name='Caching',
       title='Caching Lab', search='caching lesson cache simulator hit rate TTL cache-aside write-through stampede single-flight jitter LRU LFU eviction',
       desc='Run a live cache in front of a database. Change TTL, traffic and write policy, cause a stampede and fix it, and race LRU against LFU.'),
  dict(file='indexes-lesson.html', body='indexes.html', topic='indexes', name='Indexes',
       title='Index Lab', search='indexes lesson B-tree explain query plan seq scan index scan composite index leftmost prefix partial index selectivity',
       desc='Query a 100,000-row orders table, add and drop indexes, read the query plan, and walk a B-tree one page at a time.'),
  dict(file='load-balancing-lesson.html', body='lb.html', topic='load-balancing', name='Load Balancing',
       title='Load Balancer Lab', search='load balancing lesson round robin least connections weighted ip hash health checks consistent hashing ring',
       desc='Route live traffic across four servers. Switch algorithms, kill or slow a server, turn health checks on, and compare mod-N with consistent hashing.'),
  dict(file='isolation-levels-lesson.html', body='isolation.html', topic='isolation-levels', name='Isolation Levels',
       title='Isolation Level Lab', search='isolation levels lesson dirty read non-repeatable read phantom lost update write skew serializable 40001 retry postgres',
       desc='Step two transactions side by side under each isolation level and watch dirty reads, lost updates and write skew happen, or get blocked.'),
  dict(file='tcp-http-lesson.html', body='net.html', topic='tcp-and-udp', name='TCP & HTTP',
       title='TCP & HTTP Lab', search='tcp http lesson handshake syn ack round trip packet loss retransmission udp head-of-line blocking http/1.1 http/2 http/3 quic waterfall',
       desc='Watch the TCP handshake, drop packets on TCP and UDP, and load the same page over HTTP/1.1, HTTP/2 and HTTP/3.'),
]

def chrome():
    g = open(os.path.join(SITE, 'glossary.html')).read()
    head_end = g.index('<title>')
    head = g[:head_end]
    links = re.search(r'</title>(.*?)</head>', g, re.S).group(1)
    header = g[g.index('<header'):g.index('</header>') + 9].replace(' aria-current="page"', '')
    return head, links, header

def build():
    head, links, header = chrome()
    for i, L in enumerate(LESSONS):
        if not os.path.exists(os.path.join(HERE, L['body'])): continue
        t = TOP[L['topic']]; sec = SECS[t['sec']]
        body = open(os.path.join(HERE, L['body'])).read()
        # contents chips from section headings
        heads = re.findall(r'<section class="ls-sec" id="([^"]+)"[^>]*>\s*<div class="ls-h"><span class="n">([^<]+)</span><h2>(.*?)</h2>', body)
        toc = ''.join(f'<li><a href="#{a}"><i>{n}</i>{re.sub("<[^>]+>", "", h)}</a></li>' for a, n, h in heads)
        nxt = LESSONS[(i + 1) % len(LESSONS)]
        end = (f'<div class="lsn-end"><a class="btn-s pri" href="{L["topic"]}.html">Read the {t["t"]} notes</a>'
               f'<a class="btn-s" href="test-{t["sec"]}.html">{sec["name"]} section test</a>'
               f'<a class="btn-s" href="{nxt["file"]}">Next lesson: {nxt["name"]} →</a></div>')
        html = (head + f'<title>{L["title"]} · Backend Hub</title>\n<meta name="claude:search" content="{L["search"]}">' + links.replace('</head>', '') +
                '<link rel="stylesheet" href="lessons.css"></head>\n'
                f'<body data-slug="" data-page="lesson">\n{header}'
                f'<div class="lsn-page wrap" style="--sc:{sec["color"]};--sc-bg:{sec["bg"]}">'
                f'<nav class="crumb" aria-label="Breadcrumb"><a href="index.html">Home</a><span>/</span><a href="{L["topic"]}.html">{t["t"]}</a><span>/</span><span>Interactive lesson</span></nav>'
                f'<header class="lsn-hero"><p class="eyebrow">{sec["id"]} · {sec["name"]} · Interactive lesson</p><h1>{L["title"]}</h1><p>{L["desc"]}</p>'
                f'<ol class="lsn-toc" aria-label="Lesson contents">{toc}</ol></header>\n'
                f'{body}\n{end}</div>\n'
                '<script src="hub-data.js"></script><script src="hub.js"></script><script src="lessons.js"></script>\n'
                + open(os.path.join(HERE, L['body'].replace('.html', '.js'))).read().join(['<script>\n', '\n</script>\n']) +
                '</body></html>\n')
        open(os.path.join(SITE, L['file']), 'w').write(html)
        print('wrote', L['file'], len(html))
    for f in ('lessons.js',):
        open(os.path.join(SITE, f), 'w').write(open(os.path.join(HERE, f)).read())
    open(os.path.join(SITE, 'lessons.css'), 'w').write(open(os.path.join(HERE, 'lesson.css')).read())

if __name__ == '__main__':
    build()
