// Secure Containers Lab: a Dockerfile linter and a container-escape simulation.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;

  // ── Dockerfile linter ──
  const RISKY = `FROM node:latest
WORKDIR /app
COPY . .
ENV STRIPE_KEY=${['sk', 'live', 'EXAMPLEONLY123'].join('_')}
RUN apt-get update && apt-get install -y curl vim
RUN npm install
EXPOSE 3000 22
CMD ["node", "server.js"]`;
  const HARD = `# build stage: has compilers and dev dependencies
FROM node:22.11-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY src ./src
RUN npm run build && npm prune --omit=dev

# runtime stage: only what the app needs
FROM gcr.io/distroless/nodejs22-debian12:nonroot
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY --from=build /app/node_modules ./node_modules
USER nonroot
EXPOSE 3000
CMD ["dist/server.js"]`;
  // [test on the full image reference, label, typical MB, typical CVE count]
  const BASES = [
    [/distroless/, 'distroless', 130, 2],
    [/alpine/, 'alpine', 160, 4],
    [/slim/, 'slim', 230, 18],
    [/(^|\/)(node|python|ruby|openjdk|golang)(:|$)/, 'full Debian', 1100, 160],
    [/(^|\/)(ubuntu|debian)(:|$)/, 'full OS', 200, 40],
    [/^scratch$/, 'scratch', 15, 0],
  ];
  function lint() {
    const src = $('d-src').value;
    const lines = src.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
    const froms = lines.filter((l) => /^FROM\s/i.test(l)).map((l) => l.split(/\s+/)[1] || '');
    const final = froms[froms.length - 1] || '';
    const finalIdx = lines.map((l) => /^FROM\s/i.test(l)).lastIndexOf(true);
    const stage = lines.slice(finalIdx);
    const base = BASES.find(([re]) => re.test(final.toLowerCase())) || ['', 'unknown', 400, 60];
    const checks = [];
    const add = (ok, title, fix) => checks.push({ ok, title, fix });
    const pinned = /:[^:]+$/.test(final) && !/:latest$/.test(final) || /@sha256:/.test(final);
    add(pinned, pinned ? `Base image pinned (${LSN.esc(final)})` : `Base image ${final ? `"${LSN.esc(final)}" ` : ''}is not pinned`, 'Use an exact tag or a digest, so a rebuild cannot silently pull a different image.');
    add(base[3] <= 18, `${base[1]} base image`, 'Start from slim, alpine or distroless: fewer packages, fewer vulnerabilities and no shell for an attacker.');
    const multi = froms.length > 1;
    add(multi, multi ? 'Multi-stage build: build tools stay out of the final image' : 'Single-stage build', 'Compile in one stage and copy only the output into a small runtime stage.');
    const user = stage.filter((l) => /^USER\s/i.test(l)).pop();
    const nonroot = (user && !/^USER\s+(root|0)(\s|$|:)/i.test(user)) || /:nonroot$/.test(final);
    add(nonroot, nonroot ? `Runs as a non-root user${user ? ` (${LSN.esc(user)})` : ''}` : 'Runs as root (no USER line)', 'Add a USER line so a compromised app is not root inside the container.');
    const secretLine = lines.find((l) => /^(ENV|ARG)\s/i.test(l) && /(key|secret|token|password|passwd)\s*=/i.test(l));
    const envFile = lines.find((l) => /^(COPY|ADD)\s.*\.env\b/i.test(l));
    const copyAll = stage.some((l) => /^(COPY|ADD)\s+\.\s/i.test(l));
    const secret = secretLine || envFile;
    add(!secret, secret ? `Secret baked into a layer: ${LSN.esc((secretLine || envFile).slice(0, 48))}` : 'No secrets in ENV or COPY', 'Anyone who can pull the image can read every layer (docker history). Inject secrets at run time instead.');
    add(!copyAll, copyAll ? '<code>COPY . .</code> in the final image' : 'Only needed files copied', 'COPY . . can drag in .env, .git and keys. Copy specific paths and keep a .dockerignore.');
    const tools = stage.find((l) => /apt-get install|apk add|yum install/i.test(l) && /(curl|wget|vim|nano|netcat|nc\b|ssh)/i.test(l));
    add(!tools, tools ? 'Debugging tools installed in the runtime image' : 'No extra tools in the runtime image', 'curl, vim and the like help attackers. Leave them out; use a debug sidecar when you need one.');
    const ssh = lines.some((l) => /^EXPOSE\s.*\b22\b/i.test(l));
    add(!ssh, ssh ? 'Port 22 (SSH) exposed' : 'No SSH port', 'Containers should not run SSH. Use docker exec or kubectl exec for access.');
    const pipe = lines.some((l) => /curl[^|]*\|\s*(ba)?sh/i.test(l));
    if (pipe) add(false, 'curl | sh during the build', 'Download, verify a checksum, then run.');
    const passed = checks.filter((c) => c.ok).length;
    $('d-checks').innerHTML = `<p class="note" style="margin:0 0 6px"><b>${passed} of ${checks.length} checks pass</b></p>${checks.map((c) => `<div class="brow"><span class="tag ${c.ok ? 'good' : 'bad'}">${c.ok ? 'ok' : 'fix'}</span><span><b>${c.title}</b>${c.ok ? '' : `<br><small>${c.fix}</small>`}</span></div>`).join('')}`;
    const size = base[2] + (tools ? 60 : 0) + (multi ? 40 : 220);
    LSN.stat('d-size', `${size >= 1000 ? (size / 1000).toFixed(1) : size} <small>${size >= 1000 ? 'GB' : 'MB'}</small>`, size > 600 ? 'bad' : size > 250 ? 'warn' : 'good');
    LSN.stat('d-cve', base[3] + (tools ? 9 : 0), base[3] > 40 ? 'bad' : base[3] > 5 ? 'warn' : 'good');
    LSN.stat('d-user', nonroot ? 'non-root' : 'root', nonroot ? 'good' : 'bad');
    LSN.stat('d-sec', secret ? 'yes' : 'none', secret ? 'bad' : 'good');
  }
  $('d-src').addEventListener('input', lint);
  $('d-bad').addEventListener('click', () => { $('d-src').value = RISKY; lint(); });
  $('d-good').addEventListener('click', () => { $('d-src').value = HARD; lint(); });
  $('d-src').value = RISKY;
  lint();

  // ── Runtime ──
  const ids = ['r-root', 'r-priv', 'r-sock', 'r-ro', 'r-caps', 'r-nnp', 'r-mem'];
  const opt = () => Object.fromEntries(ids.map((id) => [id.slice(2), $(id).checked]));
  const log = LSN.log($('r-log'), 30);
  function cmd() {
    const o = opt();
    $('r-cmd').innerHTML = `docker run${o.root ? '' : ' <span class="g">--user 10001</span>'}${o.priv ? ' <span class="b">--privileged</span>' : ''}${o.sock ? ' <span class="b">-v /var/run/docker.sock:/var/run/docker.sock</span>' : ''}${o.ro ? ' <span class="g">--read-only --tmpfs /tmp</span>' : ''}${o.caps ? ' <span class="g">--cap-drop=ALL</span>' : ''}${o.nnp ? ' <span class="g">--security-opt no-new-privileges</span>' : ''}${o.mem ? ' <span class="g">--memory 256m --pids-limit 100</span>' : ''} shop/api:2.4`;
  }
  ids.forEach((id) => $(id).addEventListener('change', cmd));
  $('r-harden').addEventListener('click', () => {
    const want = { 'r-root': false, 'r-priv': false, 'r-sock': false, 'r-ro': true, 'r-caps': true, 'r-nnp': true, 'r-mem': true };
    ids.forEach((id) => { $(id).checked = want[id]; });
    cmd();
  });
  const attack = LSN.scenario(async (s) => {
    const o = opt();
    log.clear();
    $('r-res').hidden = true;
    let escaped = false;
    let harm = 0;
    const step = async (html, tone) => { log.add(html, tone); await s.wait(520); };
    await step('$ <b>id</b> (attacker has a shell through an RCE bug)', 'k');
    await step(o.root ? 'uid=0(root): root inside the container' : 'uid=10001(app): an unprivileged user', o.root ? 'bad' : 'good');
    if (o.ro) await step('$ echo evil &gt; /app/server.js → <b>Read-only file system</b>. Cannot plant a backdoor or drop tools.', 'good');
    else { await step('$ curl -o /tmp/miner …; edits /app/server.js: backdoor planted, tools downloaded', 'bad'); harm++; }
    if (o.sock) {
      await step('$ ls /var/run/docker.sock: the Docker API is right there', 'bad');
      await step('$ docker run -v /:/host --privileged alpine chroot /host → <b>root shell on the host</b>', 'bad');
      escaped = true;
    } else if (o.priv) {
      await step('$ mount /dev/sda1 /mnt: --privileged gives access to every host device', 'bad');
      await step('reads /mnt/etc/shadow and writes a cron job on the host → <b>host compromised</b>', 'bad');
      escaped = true;
    } else {
      const canEscalate = !o.nnp && !o.root;
      if (canEscalate) { await step('runs a setuid binary to become root inside the container', 'warn'); harm++; } else if (!o.root) await step('setuid escalation blocked by no-new-privileges', 'good');
      const rootNow = o.root || canEscalate;
      if (rootNow && !o.caps) { await step('root with default capabilities: can change file owners, bind low ports, sniff with raw sockets', 'warn'); harm++; } else await step('no dangerous capabilities left to abuse', 'good');
      await step('tries to reach the host kernel: namespaces and seccomp stop the common escapes', 'good');
    }
    if (o.mem) await step(':(){ :|:&amp; };: fork bomb hits the PID limit; the host and other containers are fine', 'good');
    else { await step(':(){ :|:&amp; };: fork bomb exhausts the host\'s process table: every container on the node stalls', 'bad'); harm++; }
    $('r-res').hidden = false;
    $('r-res').className = `verdict ${escaped ? 'bad' : harm ? 'warn' : 'good'}`;
    $('r-res').innerHTML = escaped
      ? '<b>Container escape.</b> The attacker now controls the host and every container on it. --privileged and a mounted docker.sock are equivalent to giving away root on the machine.'
      : harm ? `<b>Contained, but ${harm} thing${harm > 1 ? 's' : ''} went wrong.</b> The attacker stayed inside the container yet could still do damage. Tick the remaining hardening options.`
        : '<b>Boxed in.</b> Unprivileged, read-only, no capabilities, limited resources: the bug is still a bug, but the attacker is stuck in a very small box.';
  });
  $('r-go').addEventListener('click', () => attack());
  cmd();

  LSN.sorter($('s-sort'), ['Build time (image)', 'Run time (container)'], [
    ['Use a distroless or slim base image', 0, 'Chosen in the Dockerfile; the packages simply are not there.'],
    ['--read-only root filesystem', 1, 'A flag on docker run or readOnlyRootFilesystem in Kubernetes.'],
    ['Multi-stage build', 0, 'It shapes which files end up in the final image.'],
    ['Drop all Linux capabilities', 1, 'Set when the container starts (--cap-drop or securityContext).'],
    ['USER nonroot in the Dockerfile', 0, 'Baked into the image as its default user (runAsNonRoot can enforce it at run time too).'],
    ['Memory and PID limits', 1, 'Resource limits are applied by the runtime or the orchestrator.'],
    ['Scan the image for CVEs in CI', 0, 'It runs on the built image, before it is ever deployed.'],
    ['A seccomp profile', 1, 'The kernel filters system calls for the running container.'],
  ]);

  LSN.quiz($('quiz'), [
    { q: 'Why is <code>--privileged</code> so dangerous?', opts: ['It gives the container nearly all host capabilities and devices, so escaping is trivial', 'It makes the container slower', 'It disables logging', 'It exposes every port'], why: 'A privileged container can mount the host disk and load kernel modules.' },
    { q: 'You removed a secret in a later Dockerfile line with <code>RUN rm .env</code>. Is it gone?', opts: ['No: it still lives in the earlier layer that copied it', 'Yes: rm deletes it from the image', 'Only if you use alpine', 'Yes, if the image is private'], why: 'Layers are additive. Never copy secrets in; use build secrets or inject at run time.' },
    { q: 'What does a multi-stage build mainly achieve?', opts: ['Build tools and sources stay out of the small final image', 'Faster network', 'Automatic CVE patching', 'It runs several apps in one container'], why: 'Only the build output is copied into the runtime stage.' },
    { q: 'Mounting <code>/var/run/docker.sock</code> into a container means…', opts: ['Anything in the container can control Docker on the host, which means root on the host', 'Logs are written faster', 'The container can only read its own logs', 'Nothing special'], why: 'The Docker API can start a privileged container that mounts the host filesystem.' },
  ]);
}
