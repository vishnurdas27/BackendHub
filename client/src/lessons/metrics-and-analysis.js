// Metrics Lab: percentiles and fan-out, availability composition, queueing.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;

  // ── Percentiles ──
  const tail = LSN.range('p-tail', (v) => `${v}%`, () => pct());
  const fan = LSN.range('p-fan', (v) => v, () => pct());
  const N = 2000;
  const BIN = 20;
  const BINS = 60; // 0–1200 ms
  function sample(share) {
    const rnd = LSN.rng(9);
    const gauss = () => Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(2 * Math.PI * rnd());
    return Array.from({ length: N }, (_, i) => (i < N * share ? 300 + rnd() * 900 : Math.max(8, Math.exp(Math.log(38) + 0.35 * gauss())))).sort((a, b) => a - b);
  }
  function pct() {
    const xs = sample(tail.get() / 100);
    const q = (p) => xs[Math.min(N - 1, Math.floor(p * N))];
    const avg = xs.reduce((a, b) => a + b, 0) / N;
    const [p50, p95, p99] = [q(0.5), q(0.95), q(0.99)];
    const hist = Array(BINS).fill(0);
    xs.forEach((x) => { hist[Math.min(BINS - 1, Math.floor(x / BIN))]++; });
    const at = (ms) => Math.min(BINS - 1, ms / BIN);
    LSN.chart($('p-chart'), [{ data: hist.map((h) => Math.sqrt(h)), color: LSN.css('--sc') || LSN.css('--accent'), bars: true }], {
      fmt: (v) => Math.round(v * v),
      xlab: ['0 ms', '1,200 ms'],
      n: BINS,
      marks: [{ x: at(p50), label: 'p50', color: LSN.css('--good') }, { x: at(avg), label: 'avg', color: LSN.css('--muted') }, { x: at(p95), label: 'p95', color: LSN.css('--warn') }, { x: at(p99), label: 'p99', color: LSN.css('--bad') }],
    });
    const ms = (v) => `${Math.round(v)} <small>ms</small>`;
    LSN.stat('p-t-avg', ms(avg));
    LSN.stat('p-t-50', ms(p50), 'good');
    LSN.stat('p-t-95', ms(p95), p95 > 200 ? 'bad' : 'good');
    LSN.stat('p-t-99', ms(p99), p99 > 200 ? 'bad' : 'good');
    const n = fan.get();
    const hit = 1 - 0.99 ** n;
    $('p-res').className = `verdict ${p99 > 200 ? 'warn' : 'good'}`;
    $('p-res').innerHTML = `${tail.get() ? `The average (${Math.round(avg)} ms) looks fine, but 1 request in 100 takes over ${Math.round(p99)} ms, and those users notice. ` : 'With no slow tail, average, p50 and p99 sit close together. Add some slow requests. '}${n > 1 ? `<b>A page that makes ${n} backend calls waits for the slowest one: ${Math.round(hit * 100)}% of page loads include at least one call slower than p99.</b> At scale, the tail is what users see.` : 'Now raise "backend calls per page".'}`;
  }
  pct();

  // ── Availability ──
  const PARTS = [['Load balancer', 0.9999], ['API servers', 0.999], ['Database', 0.9995], ['Cache', 0.999], ['Payment provider', 0.995]];
  const dup = PARTS.map(() => false);
  const fmtDown = (min) => (min >= 1440 ? `${(min / 1440).toFixed(1)} days` : min >= 60 ? `${(min / 60).toFixed(1)} h` : `${min.toFixed(min < 10 ? 1 : 0)} min`);
  const nines = (a) => `${(a * 100).toFixed(a > 0.9999 ? 4 : a > 0.999 ? 3 : 2)}%`;
  function avail() {
    const eff = PARTS.map(([, a], i) => (dup[i] ? 1 - (1 - a) ** 2 : a));
    const total = eff.reduce((x, y) => x * y, 1);
    $('n-tbl').innerHTML = `<tr><th>Component</th><th>One instance</th><th>Redundant?</th><th>Effective</th></tr>${PARTS.map(([name, a], i) => `<tr><td>${name}</td><td class="mono">${nines(a)}</td><td>${i === 4 ? '<small>third party</small>' : `<label class="chk"><input type="checkbox" data-i="${i}"${dup[i] ? ' checked' : ''}> add a second</label>`}</td><td class="mono">${nines(eff[i])}</td></tr>`).join('')}`;
    LSN.stat('n-t-av', nines(total), total > 0.999 ? 'good' : total > 0.995 ? 'warn' : 'bad');
    LSN.stat('n-t-yr', fmtDown((1 - total) * 525600), total > 0.999 ? 'good' : 'bad');
    LSN.stat('n-t-mo', fmtDown((1 - total) * 43800));
    const weakest = PARTS[eff.indexOf(Math.min(...eff))][0];
    $('n-res').className = `verdict ${total > 0.995 ? 'good' : 'warn'}`;
    $('n-res').innerHTML = `The chain is less available than any single part: ${nines(total)}. <b>The weakest link is the ${weakest}</b>${weakest === 'Payment provider' ? ', which you cannot duplicate: add a fallback provider, or let checkout queue payments and retry' : ''}. ${dup.some(Boolean) ? 'Redundancy turns 99.9% into 99.9999% (assuming the two fail independently, which shared deploys and shared networks often break).' : 'Tick "add a second" to see what redundancy buys.'}`;
  }
  $('n-tbl').addEventListener('change', (e) => { const i = e.target.dataset.i; if (i != null) { dup[i] = e.target.checked; avail(); } });
  avail();

  // ── Queueing ──
  const rate = LSN.range('q-rate', (v) => `${v} req/s`, () => queue());
  const MU = 50;
  const S = 1000 / MU; // ms
  function queue() {
    const lam = rate.get();
    const rho = lam / MU;
    const W = S / (1 - rho); // M/M/1 mean time in system
    const curve = Array.from({ length: 50 }, (_, i) => S / (1 - Math.min(0.98, (i + 1) / 50)));
    LSN.chart($('q-chart'), [{ data: curve, color: LSN.css('--sc') || LSN.css('--accent'), fill: true }], { max: 1000, n: 50, xlab: ['2% busy', '98% busy'], fmt: (v) => `${Math.round(v)}`, marks: [{ x: Math.round(rho * 50) - 1, label: 'you are here', color: LSN.css('--bad') }] });
    LSN.stat('q-t-u', `${Math.round(rho * 100)}%`, rho > 0.85 ? 'bad' : rho > 0.7 ? 'warn' : 'good');
    LSN.stat('q-t-w', `${Math.round(W)} <small>ms</small>`, W > 100 ? 'bad' : W > 50 ? 'warn' : 'good');
    LSN.stat('q-t-l', `${(lam * W / 1000).toFixed(1)}`);
    $('q-res').className = `verdict ${rho > 0.85 ? 'bad' : rho > 0.7 ? 'warn' : 'good'}`;
    $('q-res').innerHTML = rho > 0.85
      ? `<b>At ${Math.round(rho * 100)}% busy, latency is ${(W / S).toFixed(0)}× the service time.</b> A small traffic spike from here causes a huge latency jump. This is why teams autoscale at 60–70% CPU, not 95%.`
      : `At ${Math.round(rho * 100)}% busy, requests wait ${Math.round(W - S)} ms in the queue on top of the 20 ms of work. Little's law: ${lam} req/s × ${(W / 1000).toFixed(3)} s = ${(lam * W / 1000).toFixed(1)} requests in the system at any moment, which is how many connections or threads you need.`;
  }
  queue();

  LSN.quiz($('quiz'), [
    { q: 'Why report p99 latency instead of the average?', opts: ['The average hides the slow tail that real users hit', 'p99 is easier to compute', 'Averages are always higher', 'Dashboards cannot show averages'], why: 'A few very slow requests barely move the mean.' },
    { q: 'A page calls 50 services, each with a 1% chance of exceeding its p99. How often does a page load hit at least one?', opts: ['About 40%', '1%', '50%', '0.01%'], why: '1 − 0.99^50 ≈ 0.39.' },
    { q: 'Three components in series, each 99.9% available. Overall?', opts: ['About 99.7%', '99.9%', '99.99%', '97%'], why: '0.999³ ≈ 0.997: series availability multiplies.' },
    { q: 'A server is at 95% utilisation. What happens to latency if traffic rises 3%?', opts: ['It rises sharply, because queueing delay grows like 1/(1 − utilisation)', 'It rises by 3%', 'It stays the same', 'It falls'], why: 'Near saturation, small changes in load cause large changes in waiting time.' },
  ]);
}
