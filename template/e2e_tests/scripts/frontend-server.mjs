import { mkdir, cp, mkdtemp, readFile, readdir, writeFile, symlink, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve, join, basename } from 'node:path'
import { spawn } from 'node:child_process'

// Serve a disposable copy of the frontend. Its generated public/config.js and its
// Vite cache are its own, so any number of these can run next to each other and
// next to `mise run dev`.
const source = resolve('../frontend')
const temporary = await mkdtemp(join(tmpdir(), 'site-e2e-'))
const excluded = ['node_modules', 'dist', '.git', 'coverage']
await cp(source, temporary, { recursive: true, filter: path => !excluded.includes(basename(path)) })
await mkdir(join(temporary, 'node_modules'))
for (const entry of await readdir(join(source, 'node_modules'))) {
  if (entry !== '.vite') await symlink(join(source, 'node_modules', entry), join(temporary, 'node_modules', entry))
}

const environment = { ...process.env }
// POLICY_STATE selects a synthetic site policy; without it the real one is served.
if (process.env.POLICY_STATE) {
  const policyPath = join(temporary, 'src/data/site-policy.json')
  const policy = JSON.parse(await readFile(policyPath, 'utf8'))
  Object.assign(policy, {
    operatorName: 'Example Operator', operatorAddress: 'Example Street 1, 12345 Example City',
    contactEmail: 'contact@example.test', privacyNotice: 'Test fixture disclosure for local browser verification.',
    reviewed: process.env.POLICY_STATE !== 'draft', analytics: process.env.POLICY_STATE === 'off' ? 'off' : 'consent'
  })
  await writeFile(policyPath, JSON.stringify(policy))
  // These fixtures serve only the frontend, even when a developer's API is running:
  // nothing listens on the discard port.
  environment.BACKEND_SERVICE_URL = environment.OAUTH2_PROXY_URL = 'http://127.0.0.1:9'
  environment.KPIS_SCRIPT_URL = '/test-tracker.js'
  environment.KPIS_WEBSITE_ID = 'test-site'
  // Local substitute only for the external Umami service; application consent code is real.
  await writeFile(join(temporary, 'public/test-tracker.js'), `
window.trackerLoads = (window.trackerLoads || 0) + 1;
setInterval(() => {
  if (!localStorage.getItem('umami.disabled')) fetch('/test-collect', {method:'POST'});
}, 50);
`)
}

// The process group receives SIGTERM or Ctrl+C as a whole; stay alive until the
// server is gone, then remove the copy.
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => child.kill('SIGTERM'))
const child = spawn('./make.sh', ['run_dev'], { cwd: temporary, env: environment, stdio: 'inherit' })
child.on('exit', async code => { await rm(temporary, { recursive: true, force: true, maxRetries: 5 }); process.exit(code || 0) })
