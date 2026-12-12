import { afterEach, describe, expect, test } from 'bun:test'
import { type ChildProcess, spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { acquire, defaultLockDir, HELD_ENV, isAlive, runWithLock } from './check-lock.ts'

const script = join(import.meta.dir, 'check-lock.ts')
const bun = process.execPath
const temps: string[] = []

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'snapserve-lock-test-'))
  temps.push(dir)
  return dir
}

/** A clean environment pointing at a private lock, with no bypass set unless asked. */
function lockEnv(lockDir: string, extra: Record<string, string> = {}) {
  const env: Record<string, string | undefined> = { ...process.env, SNAPSERVE_CHECK_LOCK_DIR: lockDir }
  delete env.CI
  delete env.SNAPSERVE_NO_CHECK_LOCK
  delete env[HELD_ENV]
  return { ...env, ...extra }
}

function owner(lockDir: string) {
  return JSON.parse(readFileSync(join(lockDir, 'owner.json'), 'utf8'))
}

function spawnLocked(code: string, env: Record<string, string | undefined>) {
  const child = spawn(bun, [script, '--', bun, '-e', code], { env, stdio: ['ignore', 'pipe', 'pipe'] })
  let stderr = ''
  child.stderr?.on('data', (chunk) => {
    stderr += chunk
  })
  const exited = new Promise<number | null>((resolve) => child.once('exit', (code) => resolve(code)))
  return { child, exited, stderr: () => stderr }
}

async function waitFor(check: () => boolean, what: string) {
  const deadline = Date.now() + 10_000
  while (!check()) {
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`)
    await Bun.sleep(25)
  }
}

async function deadPid(): Promise<number> {
  const child: ChildProcess = spawn(bun, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' })
  const pid = child.pid as number
  child.kill('SIGKILL')
  await new Promise((resolve) => child.once('exit', resolve))
  return pid
}

describe('check lock', () => {
  test('holds the lock while the command runs and releases it on success and failure', async () => {
    const lockDir = join(tempDir(), 'lock')
    const seen = join(tempDir(), 'seen')
    const ok = await runWithLock(
      bun,
      ['-e', `require('node:fs').writeFileSync(${JSON.stringify(seen)}, require('node:fs').readFileSync(${JSON.stringify(join(lockDir, 'owner.json'))}, 'utf8') + '|' + process.env.${HELD_ENV})`],
      { env: lockEnv(lockDir) },
    )
    expect(ok).toBe(0)
    const [held, flag] = readFileSync(seen, 'utf8').split('|')
    expect(JSON.parse(held).pid).toBe(process.pid)
    expect(flag).toBe('1')
    expect(existsSync(lockDir)).toBe(false)

    expect(await runWithLock(bun, ['-e', 'process.exit(7)'], { env: lockEnv(lockDir) })).toBe(7)
    expect(existsSync(lockDir)).toBe(false)
  })

  test('a second run prints one line, waits its turn, and nested calls pass through', async () => {
    const dir = tempDir()
    const lockDir = join(dir, 'lock')
    const order = join(dir, 'order')
    const first = spawnLocked(
      `require('node:fs').writeFileSync(${JSON.stringify(order)}, 'first'); setTimeout(() => {}, 1500)`,
      lockEnv(lockDir),
    )
    await waitFor(() => existsSync(order), 'the first run to start')

    const lines: string[] = []
    const second = runWithLock(
      bun,
      [script, '--', bun, '-e', `require('node:fs').appendFileSync(${JSON.stringify(order)}, ',second')`],
      { env: lockEnv(lockDir), pollMs: 100, log: (line) => lines.push(line) },
    )
    await Bun.sleep(500)
    expect(readFileSync(order, 'utf8')).toBe('first')
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatch(/^Waiting for the local check lock, held by pid \d+ in /)

    expect(await first.exited).toBe(0)
    // The second run's command is itself a locked call: it must not wait for its own parent.
    expect(await second).toBe(0)
    expect(readFileSync(order, 'utf8')).toBe('first,second')
    expect(lines).toHaveLength(1)
    expect(existsSync(lockDir)).toBe(false)
  })

  test('takes over a lock left by a killed run', async () => {
    const lockDir = join(tempDir(), 'lock')
    mkdirSync(lockDir)
    writeFileSync(join(lockDir, 'owner.json'), JSON.stringify({ pid: await deadPid() }))
    const lines: string[] = []
    expect(await runWithLock(bun, ['-e', '0'], { env: lockEnv(lockDir), log: (l) => lines.push(l) })).toBe(0)
    expect(lines).toEqual([])
    expect(existsSync(lockDir)).toBe(false)
  })

  test('takes over a lock with no readable owner', async () => {
    const lockDir = join(tempDir(), 'lock')
    mkdirSync(lockDir)
    expect(await runWithLock(bun, ['-e', '0'], { env: lockEnv(lockDir) })).toBe(0)
    expect(existsSync(lockDir)).toBe(false)
  })

  test('a live pid with another start time is a recycled pid, not the owner', () => {
    expect(isAlive({ pid: process.pid })).toBe(true)
    expect(isAlive({ pid: process.pid, start: 'not-this-process' })).toBe(false)
  })

  test('CI and SNAPSERVE_NO_CHECK_LOCK skip the lock', async () => {
    const lockDir = join(tempDir(), 'lock')
    const release = await acquire({ lockDir })
    try {
      for (const bypass of [{ CI: 'true' }, { SNAPSERVE_NO_CHECK_LOCK: '1' }]) {
        const started = Date.now()
        const run = spawnLocked(`process.exit(process.env.${HELD_ENV} ? 3 : 0)`, lockEnv(lockDir, bypass))
        expect(await run.exited).toBe(0)
        expect(run.stderr()).toBe('')
        expect(Date.now() - started).toBeLessThan(5000)
      }
      expect(owner(lockDir).pid).toBe(process.pid)
    } finally {
      release()
    }
    expect(existsSync(lockDir)).toBe(false)
  })

  for (const [signal, code] of [
    ['SIGINT', 130],
    ['SIGTERM', 143],
  ] as const) {
    test(`${signal} stops the command and releases the lock`, async () => {
      const dir = tempDir()
      const lockDir = join(dir, 'lock')
      const ready = join(dir, 'ready')
      const run = spawnLocked(
        `require('node:fs').writeFileSync(${JSON.stringify(ready)}, ''); setInterval(() => {}, 1000)`,
        lockEnv(lockDir),
      )
      await waitFor(() => existsSync(ready), 'the command to start')
      run.child.kill(signal)
      expect(await run.exited).toBe(code)
      expect(existsSync(lockDir)).toBe(false)
    })
  }

  test('interrupting a waiting run leaves the holder its lock', async () => {
    const lockDir = join(tempDir(), 'lock')
    const release = await acquire({ lockDir })
    try {
      const waiter = spawnLocked('0', lockEnv(lockDir))
      await waitFor(() => waiter.stderr().includes('Waiting for the local check lock'), 'the waiting line')
      waiter.child.kill('SIGTERM')
      expect(await waiter.exited).toBe(143)
      expect(owner(lockDir).pid).toBe(process.pid)
    } finally {
      release()
    }
  })

  test('the default lock is one fixed, per-user place, whatever TMPDIR says', () => {
    const uid = process.getuid?.()
    const expected = existsSync(`/run/user/${uid}`)
      ? `/run/user/${uid}/snapserve-check-lock`
      : `/tmp/snapserve-check-lock-${uid}`
    expect(defaultLockDir({ TMPDIR: '/somewhere/else' }, 'linux')).toBe(expected)
    expect(defaultLockDir({ SNAPSERVE_CHECK_LOCK_DIR: '/x/y' })).toBe('/x/y')
    expect(defaultLockDir({}, 'win32')).toStartWith(tmpdir())
  })
})
