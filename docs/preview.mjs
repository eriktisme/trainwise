// Runs Mintlify's preview on the one port dev-env gave it, on 127.0.0.1, where dev-env looks for it.
import { spawn } from 'node:child_process'

const port = process.argv[2]
const preview = spawn('mint', ['dev', '--port', port, '--no-open'], {
  stdio: ['inherit', 'pipe', 'inherit'],
  // Mintlify listens on `localhost`, which Node otherwise resolves to IPv6 alone.
  env: {
    ...process.env,
    NODE_OPTIONS: '--dns-result-order=ipv4first',
    MINTLIFY_TELEMETRY_DISABLED: '1',
  },
})
preview.stdout.on('data', (text) => {
  process.stdout.write(text)
  // Mintlify has no exact-port option: it moves to the next free port, which dev-env never checks.
  if (preview.killed || !String(text).includes('is already in use')) return
  process.stderr.write(`Port ${port} is taken, so the docs preview stopped.\n`)
  preview.kill()
  process.exitCode = 1
})
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => preview.kill(signal))
preview.on('exit', (code) => process.exit(process.exitCode ?? code ?? 1))
