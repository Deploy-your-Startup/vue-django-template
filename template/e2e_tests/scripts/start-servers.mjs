import { spawn } from 'node:child_process'

// Playwright starts its webServer entries one after another. This starts them all
// at once, reports when every URL answers, and fails as soon as one server exits.
// support/servers.ts passes the list; the servers share this process group, so
// Playwright's shutdown signal reaches each of them.
const servers = JSON.parse(process.env.E2E_SERVERS)
delete process.env.E2E_SERVERS

// The HTTP status, 'busy' for a listener too slow to answer, or undefined for a free port.
// "localhost" may be served on either loopback address, and fetch does not always try both.
const probe = async url => {
  const results = await Promise.all(['127.0.0.1', '[::1]'].map(async host => {
    try {
      const address = url.replace('//localhost:', `//${host}:`)
      return (await fetch(address, { redirect: 'manual', signal: AbortSignal.timeout(5000) })).status
    } catch (error) {
      return error.name === 'TimeoutError' ? 'busy' : undefined
    }
  }))
  return results.find(status => status < 400) ?? results.find(status => status !== undefined)
}

// Never adopt a server somebody else started: these tests empty its database.
for (const { url } of servers) {
  if (await probe(url) !== undefined) {
    console.error(`${url} is already in use. Stop that server or choose other E2E_*_PORT values.`)
    process.exit(1)
  }
}

let isStopping = false
const pending = new Set(servers.map(({ url }) => url))
const children = servers.map(({ command, env }) => {
  const child = spawn(command, { shell: true, stdio: 'inherit', env: { ...process.env, ...env } })
  child.on('exit', async code => {
    // At a normal end the servers may exit before this process handles the same signal.
    await new Promise(done => setTimeout(done, 200))
    if (isStopping) return
    console.error(`"${command}" stopped unexpectedly with exit code ${code}.`)
    stop(1)
  })
  return child
})

async function stop(code) {
  if (isStopping) return
  isStopping = true
  if (pending.size) console.error(`Not ready yet: ${[...pending].join(', ')}`)
  const running = children.filter(child => child.exitCode === null && child.signalCode === null)
  const stopped = Promise.all(running.map(child => new Promise(done => child.on('exit', done))))
  // Playwright makes this process a group leader. Signal the group: a shell does not
  // pass SIGTERM on to the server it started.
  process.kill(-process.pid, 'SIGTERM')
  await stopped
  process.exit(code)
}
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => stop(0))

await Promise.all(servers.map(async ({ url }) => {
  while (!isStopping && !(await probe(url) < 400)) await new Promise(done => setTimeout(done, 200))
  if (!isStopping) pending.delete(url)
}))
if (!isStopping) console.log('All E2E servers are ready')
