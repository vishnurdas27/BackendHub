// Terraform Plan Lab: config vs state vs real, plans, drift; idempotency.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;

  // ── Terraform ──
  const count = LSN.range('t-count', (v) => v, () => plan());
  const type = LSN.seg($('t-type'), () => plan());
  const ami = LSN.seg($('t-ami'), () => plan());
  const bucket = LSN.seg($('t-bucket'), () => plan());
  $('t-protect').addEventListener('change', () => plan());
  // Real cloud resources, keyed by Terraform address. State mirrors it after apply.
  let real = {
    'aws_instance.web[0]': { kind: 'instance', ami: 'ubuntu-22.04', instance_type: 't3.small', id: 'i-0a1' },
    'aws_instance.web[1]': { kind: 'instance', ami: 'ubuntu-22.04', instance_type: 't3.small', id: 'i-0b2' },
    'aws_s3_bucket.assets': { kind: 'bucket', bucket: 'shop-assets', id: 'shop-assets', objects: 1240 },
  };
  let nextId = 3;
  const desired = () => {
    const d = {};
    for (let i = 0; i < count.get(); i++) d[`aws_instance.web[${i}]`] = { kind: 'instance', ami: ami.get(), instance_type: type.get() };
    d['aws_s3_bucket.assets'] = { kind: 'bucket', bucket: bucket.get() };
    return d;
  };
  // Changing these attributes cannot be done in place.
  const FORCES_NEW = { instance: ['ami'], bucket: ['bucket'] };
  function diff() {
    const want = desired();
    const steps = [];
    Object.entries(want).forEach(([addr, w]) => {
      const r = real[addr];
      if (!r) { steps.push({ op: 'create', addr, w }); return; }
      const changed = Object.keys(w).filter((k) => k !== 'kind' && w[k] !== r[k]);
      if (!changed.length) return;
      const replace = changed.some((k) => FORCES_NEW[w.kind].includes(k));
      steps.push({ op: replace ? 'replace' : 'update', addr, w, r, changed });
    });
    Object.keys(real).filter((a) => !want[a]).forEach((addr) => steps.push({ op: 'destroy', addr, r: real[addr] }));
    return steps;
  }
  const SYM = { create: ['+', 'g', 'will be created'], update: ['~', 'w', 'will be updated in-place'], replace: ['-/+', 'b', 'must be replaced'], destroy: ['-', 'b', 'will be destroyed'] };
  function hcl() {
    $('t-hcl').innerHTML = `<span class="k">resource</span> "aws_instance" "web" {
  count         = <span class="w">${count.get()}</span>
  ami           = "<span class="w">${ami.get()}</span>"
  instance_type = "<span class="w">${type.get()}</span>"
}

<span class="k">resource</span> "aws_s3_bucket" "assets" {
  bucket = "<span class="w">${bucket.get()}</span>"${$('t-protect').checked ? `
  lifecycle {
    prevent_destroy = <span class="w">true</span>
  }` : ''}
}`;
  }
  function blocked(steps) {
    return $('t-protect').checked && steps.some((x) => x.addr === 'aws_s3_bucket.assets' && (x.op === 'replace' || x.op === 'destroy'));
  }
  function plan() {
    hcl();
    const steps = diff();
    const lines = ['<span class="g">$ terraform plan</span>', ''];
    if (blocked(steps)) {
      lines.push('<span class="b">│ Error: Instance cannot be destroyed</span>', '<span class="b">│ aws_s3_bucket.assets has lifecycle.prevent_destroy set,</span>', '<span class="b">│ but the plan calls for this resource to be destroyed.</span>');
    } else if (!steps.length) lines.push('No changes. Your infrastructure matches the configuration.');
    else {
      steps.forEach((x) => {
        const [sym, cls, text] = SYM[x.op];
        lines.push(`<span class="${cls}">${sym} ${x.addr} ${text}</span>`);
        if (x.op === 'update' || x.op === 'replace') x.changed.forEach((k) => lines.push(`    ${k} = "${x.r[k]}" → "${x.w[k]}"${FORCES_NEW[x.w.kind].includes(k) ? ' <span class="b"># forces replacement</span>' : ''}`));
        if (x.op === 'replace' && x.w.kind === 'bucket') lines.push(`    <span class="b"># ${LSN.fmt(x.r.objects, 0)} objects in the old bucket are deleted with it</span>`);
      });
      const n = (op) => steps.filter((x) => x.op === op).length;
      lines.push('', `Plan: <b>${n('create') + n('replace')}</b> to add, <b>${n('update')}</b> to change, <b>${n('destroy') + n('replace')}</b> to destroy.`);
    }
    $('t-out').innerHTML = lines.join('\n');
    drawReal();
    return steps;
  }
  function drawReal(flash = {}) {
    $('t-real').innerHTML = Object.entries(real).map(([addr, r]) => `<span class="cell ${flash[addr] || ''}" style="height:auto;padding:5px 8px;text-align:left;line-height:1.3">${addr.replace('aws_instance.', '').replace('aws_s3_bucket.', 'bucket ')}<br><small style="font-weight:400">${r.kind === 'instance' ? `${r.id} · ${r.instance_type} · ${r.ami}` : `${r.bucket} · ${LSN.fmt(r.objects, 0)} objects`}</small></span>`).join('') || '<small>nothing</small>';
  }
  const res = (cls, html) => { $('t-res').hidden = false; $('t-res').className = `verdict ${cls}`; $('t-res').innerHTML = html; };
  const apply = LSN.scenario(async (s) => {
    const steps = plan();
    if (blocked(steps)) { res('good', '<b>Apply refused.</b> prevent_destroy stopped a rename that would have deleted the bucket and every file in it. Renaming a bucket means creating a new one and migrating the data.'); return; }
    if (!steps.length) { res('good', '<b>Nothing to do.</b> Applying the same configuration twice is safe: Terraform only acts on differences.'); return; }
    $('t-res').hidden = true;
    const flash = {};
    for (const x of steps) {
      if (x.op === 'destroy') { flash[x.addr] = 'bad'; drawReal(flash); await s.wait(500); delete real[x.addr]; delete flash[x.addr]; }
      if (x.op === 'replace') { flash[x.addr] = 'bad'; drawReal(flash); await s.wait(500); }
      if (x.op === 'create' || x.op === 'replace') {
        real[x.addr] = { ...x.w, id: x.w.kind === 'bucket' ? x.w.bucket : `i-0${(nextId++).toString(16)}f`, objects: 0 };
        flash[x.addr] = 'good';
      }
      if (x.op === 'update') { real[x.addr] = { ...x.r, ...x.w }; flash[x.addr] = 'warn'; }
      drawReal(flash);
      await s.wait(450);
    }
    plan();
    const replaced = steps.filter((x) => x.op === 'replace');
    res(replaced.length ? 'warn' : 'good', `<b>Applied ${steps.length} change${steps.length > 1 ? 's' : ''}.</b> ${replaced.length ? 'Replacements destroy and recreate resources: new IDs, new IPs, and lost data for anything stateful. Always read the plan for <code>-/+</code>.' : 'The state now matches the real cloud, so the next plan is empty.'}`);
  });
  $('t-apply').addEventListener('click', () => apply());
  $('t-drift').addEventListener('click', () => {
    const r = real['aws_instance.web[0]'];
    if (!r) { res('warn', 'There is no web[0] right now. Set web servers to at least 1 and apply.'); return; }
    r.instance_type = r.instance_type === 't3.xlarge' ? 't3.small' : 't3.xlarge';
    plan();
    drawReal({ 'aws_instance.web[0]': 'warn' });
    res('warn', '<b>Drift.</b> Someone changed the server by hand. The plan (which refreshes state from the cloud first) now wants to change it back. Manual changes do not survive the next apply, so make them in code.');
  });
  plan();

  // ── Idempotency ──
  const ilog = LSN.log($('i-log'), 30);
  let srv = { conf: ['# app config'], users: new Set(['root']), pkgs: new Set() };
  const file = () => { $('i-file').textContent = srv.conf.join('\n'); };
  $('i-reset').addEventListener('click', () => { srv = { conf: ['# app config'], users: new Set(['root']), pkgs: new Set() }; ilog.clear(); file(); });
  $('i-sh').addEventListener('click', () => {
    ilog.add('$ ./setup.sh', 'k');
    srv.conf.push('max_conn=200');
    if (srv.users.has('deploy')) ilog.add("useradd: user 'deploy' already exists (exit 9): script stops here", 'bad');
    else {
      srv.users.add('deploy');
      srv.pkgs.add('nginx');
      ilog.add('appended a line, created user, installed nginx', 'good');
    }
    if (srv.conf.filter((l) => l === 'max_conn=200').length > 1) ilog.add('/etc/app.conf now has the setting twice', 'bad');
    file();
  });
  $('i-yml').addEventListener('click', () => {
    let changed = 0;
    if (!srv.conf.includes('max_conn=200')) { srv.conf.push('max_conn=200'); changed++; }
    if (!srv.users.has('deploy')) { srv.users.add('deploy'); changed++; }
    if (!srv.pkgs.has('nginx')) { srv.pkgs.add('nginx'); changed++; }
    ilog.add(`$ ansible-playbook playbook.yml → <b>ok=3 changed=${changed} failed=0</b>`, changed ? 'warn' : 'good');
    if (!changed) ilog.add('Every task found the server already in the desired state.', 'good');
    file();
  });
  file();

  LSN.sorter($('s-sort'), ['Terraform', 'Ansible'], [
    ['Create a VPC, subnets and a load balancer on AWS', 0, 'Provisioning cloud resources is Terraform\'s home ground.'],
    ['Install nginx and template its config on 40 existing servers', 1, 'Configuring what runs inside machines is Ansible\'s.'],
    ['Track everything it created in a state file', 0, 'Terraform keeps state; Ansible checks the servers each run.'],
    ['Connect over SSH with no agent installed', 1, 'Ansible pushes tasks over SSH.'],
    ['Tear down a whole staging environment when you are done', 0, 'terraform destroy removes everything in the state.'],
    ['Rotate a setting in the config file of running servers', 1, 'A task like lineinfile or template, applied to an inventory.'],
  ]);

  LSN.quiz($('quiz'), [
    { q: 'In a Terraform plan, what does <code>-/+</code> mean?', opts: ['The resource will be destroyed and recreated', 'It will be updated in place', 'It is unchanged', 'It will be imported'], why: 'Some attributes cannot change in place. For databases and buckets that can mean data loss.' },
    { q: 'Someone changed a server in the cloud console. What will the next terraform apply do?', opts: ['Change it back to match the code', 'Keep the manual change', 'Fail with an error', 'Delete the server'], why: 'Terraform makes reality match the configuration; drift is reverted.' },
    { q: 'What does it mean that an Ansible task is idempotent?', opts: ['Running it again changes nothing if the server is already right', 'It runs in parallel', 'It never fails', 'It only runs once ever'], why: 'Tasks describe state, so repeated runs are safe.' },
    { q: 'Why keep Terraform state in a shared remote backend with locking?', opts: ['So two people cannot apply at once and corrupt it, and everyone sees the same state', 'It makes plans faster', 'It is needed to write HCL', 'It encrypts the cloud'], why: 'A local state file on one laptop breaks team workflows.' },
  ]);
}
