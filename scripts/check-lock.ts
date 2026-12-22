/**
 * Runs a command under a per-user, machine-wide lock, so heavy local checks started from several
 * worktrees take turns instead of running together.
 *
 *   bun scripts/check-lock.ts -- <command> [args...]
 *
 * - The lock is a directory holding the owner's pid; creating it is atomic.
 * - A second caller prints one line and waits.
 * - A lock whose owner has died is taken over.
 * - The lock is released when the command exits, fails, or is interrupted.
 * - Nested calls (a locked script running another one) pass straight through.
 * - CI, or SNAPSERVE_NO_CHECK_LOCK=1, skips the lock entirely.
 */
import { type ChildProcess, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir, userInfo } from 'node:os'
import { join, resolve } from 'node:path'

/** Set for the wrapped command, so nested calls know the lock is already held. */
export const HELD_ENV = 'SNAPSERVE_CHECK_LOCK_HELD'
const POLL_MS = 1000
/** A takeover in progress never takes this long; an older marker was left by a killed process. */
const TAKEOVER_STALE_MS = 10_000

type Env = Record<string, string | undefined>

interface Owner {
  pid: number
  /** Process start time from /proc, so a recycled pid is not mistaken for the owner. */
  start?: string
  cwd?: string
}

export function isTruthy(value: string | undefined): boolean {
  return Boolean(value && value !== '0' && value.toLowerCase() !== 'false')
}

export function shouldBypass(env: Env): boolean {
  return isTruthy(env.CI) || isTruthy(env.SNAPSERVE_NO_CHECK_LOCK) || isTruthy(env[HELD_ENV])
}

/**
 * One fixed place per user for the whole machine. TMPDIR is deliberately ignored: a shell or tool
 * that sets its own (agents often do) would otherwise get a lock of its own and skip the queue.
 */
export function defaultLockDir(env: Env = process.env, platform = process.platform): string {
  if (env.SNAPSERVE_CHECK_LOCK_DIR) return resolve(env.SNAPSERVE_CHECK_LOCK_DIR)
  const uid = process.getuid?.()
  if (platform === 'win32' || uid === undefined) {
    return join(tmpdir(), `snapserve-check-lock-${userInfo().username.replace(/[^\w.-]/g, '_')}`)
  }
  const runtimeDir = `/run/user/${uid}`
  if (existsSync(runtimeDir)) return join(runtimeDir, 'snapserve-check-lock')
  return `/tmp/snapserve-check-lock-${uid}`
}

function processStart(pid: number): string | undefined {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, 'utf8')
    // Field 22 (starttime); fields after the parenthesised command name are space-separated.
    return stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19]
  } catch {
    return undefined
  }
}

export function isAlive(owner: Owner): boolean {
  try {
    process.kill(owner.pid, 0)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EPERM') return false
  }
  const start = processStart(owner.pid)
  return owner.start === undefined || start === undefined || start === owner.start
}

function readOwner(lockDir: string): Owner | undefined {
  try {
    const owner = JSON.parse(readFileSync(join(lockDir, 'owner.json'), 'utf8')) as Owner
    return Number.isSafeInteger(owner.pid) && owner.pid > 0 ? owner : undefined
  } catch {
    return undefined
  }
}

/** Move the lock aside in one atomic step, then delete it; the lock path is never half-removed. */
function remove(lockDir: string) {
  const doomed = `${lockDir}.${process.pid}.${Date.now()}.old`
  try {
    renameSync(lockDir, doomed)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
    throw error
  }
  rmSync(doomed, { recursive: true, force: true })
}

/** Create the lock with its owner file in one atomic step: build it aside, then rename it in. */
function tryCreate(lockDir: string): boolean {
  const staging = `${lockDir}.${process.pid}.${Date.now()}.new`
  mkdirSync(staging, { recursive: true })
  const owner: Owner = { pid: process.pid, start: processStart(process.pid), cwd: process.cwd() }
  writeFileSync(join(staging, 'owner.json'), JSON.stringify(owner))
  try {
    renameSync(staging, lockDir)
    return true
  } catch (error) {
    rmSync(staging, { recursive: true, force: true })
    const code = (error as NodeJS.ErrnoException).code
    if (code === 'ENOTEMPTY' || code === 'EEXIST') return false
    throw error
  }
}

/**
 * Remove the lock if its owner is dead. A marker directory makes the check-and-remove exclusive,
 * so two waiters cannot both decide the lock is stale and one remove the other's fresh lock.
 */
function tryTakeOver(lockDir: string): boolean {
  const marker = `${lockDir}.takeover`
  try {
    mkdirSync(marker)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    try {
      if (Date.now() - statSync(marker).mtimeMs > TAKEOVER_STALE_MS) rmSync(marker, { recursive: true, force: true })
    } catch {}
    return false
  }
  try {
    const owner = readOwner(lockDir)
    if (owner && isAlive(owner)) return false
    remove(lockDir)
    return true
  } finally {
    rmSync(marker, { recursive: true, force: true })
  }
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolveSleep) => {
    const timer = setTimeout(done, ms)
    signal?.addEventListener('abort', done, { once: true })
    function done() {
      clearTimeout(timer)
      signal?.removeEventListener('abort', done)
      resolveSleep()
    }
  })
}

export interface AcquireOptions {
  lockDir?: string
  pollMs?: number
  log?: (line: string) => void
  signal?: AbortSignal
}

/** Wait for the lock and return its release function. Rejects with an AbortError if aborted. */
export async function acquire({
  lockDir = defaultLockDir(),
  pollMs = POLL_MS,
  log = (line) => process.stderr.write(`${line}\n`),
  signal,
}: AcquireOptions = {}): Promise<() => void> {
  let announced = false
  while (!signal?.aborted) {
    if (tryCreate(lockDir)) {
      let released = false
      return () => {
        if (released) return
        released = true
        if (readOwner(lockDir)?.pid === process.pid) remove(lockDir)
      }
    }
    const owner = readOwner(lockDir)
    // The lock and its owner file appear together, so a lock without a readable owner is debris.
    if ((!owner || !isAlive(owner)) && tryTakeOver(lockDir)) continue
    if (!announced && owner) {
      announced = true
      log(`Waiting for the local check lock, held by pid ${owner.pid}${owner.cwd ? ` in ${owner.cwd}` : ''}...`)
    }
    await sleep(pollMs, signal)
  }
  throw Object.assign(new Error('Interrupted while waiting for the local check lock'), { name: 'AbortError' })
}

const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const
const SIGNAL_CODES: Record<string, number> = { SIGHUP: 129, SIGINT: 130, SIGTERM: 143 }

function runChild(command: string, args: string[], env: Env): Promise<number> {
  return new Promise((resolveRun) => {
    const child: ChildProcess = spawn(command, args, { stdio: 'inherit', env })
    // A terminal Ctrl+C reaches the child too; forwarding covers a signal sent to this process alone.
    const forward = (sig: NodeJS.Signals) => {
      if (child.exitCode === null && child.signalCode === null) child.kill(sig)
    }
    for (const sig of SIGNALS) process.on(sig, forward)
    const finish = (code: number) => {
      for (const sig of SIGNALS) process.off(sig, forward)
      resolveRun(code)
    }
    child.once('error', (error) => {
      process.stderr.write(`${error.message}\n`)
      finish(127)
    })
    child.once('exit', (code, sig) => finish(code ?? SIGNAL_CODES[sig ?? ''] ?? 1))
  })
}

export interface RunOptions extends AcquireOptions {
  env?: Env
}

/** Run the command under the lock (or straight through when bypassed) and return its exit code. */
export async function runWithLock(command: string, args: string[], options: RunOptions = {}): Promise<number> {
  const env = options.env ?? process.env
  if (shouldBypass(env)) return runChild(command, args, env)

  const controller = new AbortController()
  let interruptedBy: string | undefined
  const onSignal = (sig: NodeJS.Signals) => {
    interruptedBy = sig
    controller.abort()
  }
  for (const sig of SIGNALS) process.on(sig, onSignal)
  let release: () => void
  try {
    release = await acquire({ lockDir: defaultLockDir(env), ...options, signal: controller.signal })
  } catch (error) {
    if ((error as Error).name === 'AbortError') return SIGNAL_CODES[interruptedBy ?? ''] ?? 1
    throw error
  } finally {
    for (const sig of SIGNALS) process.off(sig, onSignal)
  }

  process.on('exit', release)
  try {
    return await runChild(command, args, { ...env, [HELD_ENV]: '1' })
  } finally {
    release()
    process.off('exit', release)
  }
}

if (import.meta.main) {
  const argv = process.argv.slice(2)
  const [command, ...args] = argv[0] === '--' ? argv.slice(1) : argv
  if (!command) {
    process.stderr.write('Usage: bun scripts/check-lock.ts -- <command> [args...]\n')
    process.exit(2)
  }
  process.exit(await runWithLock(command, args))
}
