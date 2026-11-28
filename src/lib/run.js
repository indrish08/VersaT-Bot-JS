import { spawn } from 'node:child_process'

const MAX_OUTPUT = 20 * 1024 * 1024 // cap captured output so a chatty process can't exhaust memory

/**
 * Run a program with an argv array. Never uses a shell, so user-supplied
 * arguments can't inject extra commands.
 * Resolves with { code, stdout, stderr } (strings); rejects only if the
 * program can't be started (e.g. not installed).
 */
export function run(command, args = [], { cwd, timeout = 0, env } = {}) {
  return new Promise((resolve, reject) => {
    let child
    try {
      child = spawn(command, args, {
        cwd,
        env: env ? { ...process.env, ...env } : process.env,
        shell: false,
        windowsHide: true,
      })
    } catch (err) {
      reject(err)
      return
    }

    // Own timer instead of spawn's `timeout` option: that one is only cleared on
    // 'exit', which never fires when the program fails to start, leaking the timer.
    const timer = timeout > 0 ? setTimeout(() => child.kill(), timeout) : null
    const cleanup = () => {
      if (timer) clearTimeout(timer)
      child.stdout?.destroy()
      child.stderr?.destroy()
    }

    const out = []
    const err = []
    let outLen = 0
    let errLen = 0
    child.stdout.on('data', (chunk) => {
      if (outLen < MAX_OUTPUT) out.push(chunk)
      outLen += chunk.length
    })
    child.stderr.on('data', (chunk) => {
      if (errLen < MAX_OUTPUT) err.push(chunk)
      errLen += chunk.length
    })

    child.on('error', (e) => {
      cleanup()
      if (e.code === 'ENOENT') {
        reject(new Error(`'${command}' was not found. Install it or set its path in .env.`))
      } else {
        reject(e)
      }
    })
    child.on('close', (code, signal) => {
      cleanup()
      resolve({
        code: code ?? (signal ? 1 : 0),
        signal,
        stdout: Buffer.concat(out).toString(),
        stderr: Buffer.concat(err).toString(),
      })
    })
  })
}

/** Like run(), but rejects with stderr when the exit code is non-zero. */
export async function runOrThrow(command, args, opts) {
  const res = await run(command, args, opts)
  if (res.code !== 0) {
    const detail = (res.stderr || res.stdout).trim().split('\n').slice(-5).join('\n')
    throw new Error(`${command} exited with code ${res.code}${detail ? `:\n${detail}` : ''}`)
  }
  return res
}
