// XML Lab: well-formedness with the browser's parser, tree view, XPath.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;
  const parse = (text) => new DOMParser().parseFromString(text, 'application/xml');
  const parseError = (doc) => {
    const err = doc.getElementsByTagName('parsererror')[0];
    if (!err) return null;
    const detail = err.querySelector('div') || err;
    return (detail.textContent || 'Parse error').replace(/\s+/g, ' ').trim();
  };

  // ── Well-formed ──
  const GOOD = `<order id="1042" status="paid">
  <customer>Ana Silva</customer>
  <items>
    <item sku="MUG-01" qty="2">Mug</item>
    <item sku="LMP-07" qty="1">Lamp &amp; shade</item>
  </items>
  <total currency="GBP">61.00</total>
</order>`;
  const BAD = {
    ok: GOOD,
    close: GOOD.replace('<customer>Ana Silva</customer>', '<customer>Ana Silva'),
    case: GOOD.replace('</customer>', '</Customer>'),
    nest: GOOD.replace('<total currency="GBP">61.00</total>', '<total currency="GBP"><b>61.00</total></b>'),
    amp: GOOD.replace('Lamp &amp; shade', 'Lamp & shade'),
    quote: GOOD.replace('qty="2"', 'qty=2'),
    roots: `${GOOD}\n<order id="1043"/>`,
  };
  const tree = (node, depth) => {
    const pad = '  '.repeat(depth);
    if (node.nodeType === 3) {
      const t = node.textContent.trim();
      return t ? `${pad}<span class="g">"${LSN.esc(t)}"</span>\n` : '';
    }
    if (node.nodeType !== 1) return '';
    const attrs = [...node.attributes].map((a) => ` <span class="w">@${a.name}</span>=${LSN.esc(a.value)}`).join('');
    return `${pad}<span class="k">${node.nodeName}</span>${attrs}\n${[...node.childNodes].map((c) => tree(c, depth + 1)).join('')}`;
  };
  function check() {
    const doc = parse($('x-src').value);
    const err = parseError(doc);
    const v = $('x-verdict');
    if (err) {
      v.className = 'verdict bad';
      v.innerHTML = `<b>Not well-formed.</b> ${LSN.esc(err).slice(0, 220)}`;
      $('x-tree').textContent = 'No tree: an XML parser must stop at the first error.';
    } else {
      v.className = 'verdict good';
      v.innerHTML = '<b>Well-formed.</b> The parser built this tree of elements, attributes and text:';
      $('x-tree').innerHTML = tree(doc.documentElement, 0);
    }
  }
  $('x-src').value = GOOD;
  $('x-src').addEventListener('input', check);
  LSN.$$('#x-bad button').forEach((b) => b.addEventListener('click', () => { $('x-src').value = BAD[b.dataset.k]; check(); }));
  check();

  // ── XPath ──
  const CATALOG = `<catalog>
  <book id="b1" lang="en">
    <title>Designing Data-Intensive Applications</title>
    <author>Martin Kleppmann</author>
    <price currency="GBP">38.99</price>
  </book>
  <book id="b2" lang="en">
    <title>Release It!</title>
    <author>Michael Nygard</author>
    <price currency="GBP">19.50</price>
  </book>
  <book id="b3" lang="fr">
    <title>Le Petit Prince</title>
    <author>Antoine de Saint-Exupéry</author>
    <price currency="EUR">7.90</price>
  </book>
</catalog>`;
  const cat = parse(CATALOG);
  $('p-doc').textContent = CATALOG;
  function run() {
    const expr = $('p-expr').value.trim();
    const out = $('p-out');
    if (!expr) { out.innerHTML = ''; return; }
    let res;
    try {
      res = cat.evaluate(expr, cat, null, XPathResult.ANY_TYPE, null);
    } catch (e) {
      out.innerHTML = `<div class="verdict bad" style="margin:0"><b>Invalid expression.</b> ${LSN.esc(e.message.split('\n')[0]).slice(0, 160)}</div>`;
      return;
    }
    if (res.resultType === XPathResult.NUMBER_TYPE) { out.innerHTML = `<div class="tile2"><span>number</span><b>${Math.round(res.numberValue * 100) / 100}</b></div>`; return; }
    if (res.resultType === XPathResult.STRING_TYPE) { out.innerHTML = `<div class="tile2"><span>string</span><b>${LSN.esc(res.stringValue)}</b></div>`; return; }
    if (res.resultType === XPathResult.BOOLEAN_TYPE) { out.innerHTML = `<div class="tile2"><span>boolean</span><b>${res.booleanValue}</b></div>`; return; }
    const nodes = [];
    for (let n = res.iterateNext(); n; n = res.iterateNext()) nodes.push(n);
    if (!nodes.length) { out.innerHTML = '<p class="note" style="margin:0">No nodes matched.</p>'; return; }
    out.innerHTML = `<p class="note" style="margin:0 0 6px">${nodes.length} node${nodes.length > 1 ? 's' : ''}</p>${nodes.map((n) => {
      const label = n.nodeType === 2 ? `@${n.name}` : n.nodeType === 1 ? `&lt;${n.nodeName}&gt;` : 'text';
      return `<div class="brow"><span class="tag">${label}</span><span>${LSN.esc(n.textContent.trim().replace(/\s+/g, ' ')).slice(0, 90)}</span></div>`;
    }).join('')}`;
  }
  $('p-expr').addEventListener('input', run);
  LSN.$$('#p-quick button').forEach((b) => b.addEventListener('click', () => { $('p-expr').value = b.textContent; run(); }));
  run();

  LSN.sorter($('s-sort'), ['Not well-formed', 'Well-formed, but invalid'], [
    ['<code>&lt;b&gt;&lt;i&gt;text&lt;/b&gt;&lt;/i&gt;</code>', 0, 'Tags must close in reverse order of opening. Any parser rejects this.'],
    ['An <code>&lt;order&gt;</code> without the <code>&lt;customer&gt;</code> element the schema requires', 1, 'The syntax is fine, so it parses. Only a schema check notices what is missing.'],
    ['<code>&lt;price&gt;cheap&lt;/price&gt;</code> where the XSD says price is a decimal', 1, 'It is just text to the parser; the type rule comes from the schema.'],
    ['Text containing <code>AT&amp;T</code> with a bare ampersand', 0, 'A raw &amp; starts an entity reference. Write <code>&amp;amp;</code>.'],
    ['Two <code>&lt;catalog&gt;</code> elements at the top level', 0, 'A document has exactly one root element.'],
    ['An unknown element <code>&lt;colour&gt;</code> that the DTD does not declare', 1, 'Well-formed, but not allowed by the DTD.'],
  ]);

  LSN.quiz($('quiz'), [
    { q: 'What is the difference between well-formed and valid XML?', opts: ['Well-formed follows XML syntax; valid also matches a schema (XSD or DTD)', 'They mean the same thing', 'Valid documents may break syntax rules', 'Well-formed documents need a schema'], why: 'Every valid document is well-formed, but not every well-formed document is valid.' },
    { q: 'Which XPath finds every <code>title</code> anywhere in the document?', opts: ['//title', '/title', 'title()', '@title'], why: '<code>//</code> searches descendants at any depth.' },
    { q: 'How do you write a literal ampersand in XML text?', opts: ['&amp;amp;', '&amp;', '\\&', '&amp;and;'], why: 'Entity references escape the characters that have special meaning: &amp;amp; &amp;lt; &amp;gt; &amp;quot; &amp;apos;.' },
    { q: 'What problem do namespaces solve?', opts: ['Two vocabularies using the same element name, such as two kinds of <code>&lt;title&gt;</code>', 'Making documents smaller', 'Encrypting elements', 'Ordering attributes'], why: 'A namespace URI (with a prefix) tells a book title apart from an HTML title.' },
  ]);
}
