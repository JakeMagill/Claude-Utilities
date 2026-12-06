import { atom, read, update } from 'claude-code'
import type { EngineInterface as Engine, Register, Timer } from 'claude-code'

import type { LoopDef, LoopRun, LoopScope } from '../types'

const PANE = 'loops'
const TITLE = 'Loops'
const LOOP_DIR = '.claude/loops'
/** Shown for the folder of loops that are yours in every project. */
const USER_LOOP_DIR = '~/.claude/loops'
/** The line an agent ends its report with when there is nothing left to do. */
const DONE_MARK = 'LOOP DONE'
const DEFAULT_TIMES = 5

// Change a tag when that value's fields change: it declines what an earlier
// version stored, which outlives a reload.
const loops = atom({ plugin: 'loop-runner', key: 'loops' } as const, [], {
  shape: 'loops-2',
})
const runs = atom({ plugin: 'loop-runner', key: 'runs' } as const, {}, {
  shape: 'runs-1',
})

const notice = atom({ plugin: 'loop-runner', key: 'notice' } as const, null)

/** Runs a button's action, and says in the pane what came of it, an error included. */
async function act($: Engine, what: string, fn: () => Promise<string | undefined>) {
  try {
    const text = await fn()
    await update($, notice, () => (text ? { text, isError: false } : null))
  } catch (error) {
    const text = `${what} failed: ${error instanceof Error ? error.message : String(error)}`
    await update($, notice, () => ({ text, isError: true }))
    void $.ui.toast(text)
  }
}

/** The wait before each loop's next run. Module variables start over on a reload. */
const timers = new Map<string, Timer>()

// ---------------------------------------------------------------------------
// Reading loop files
// ---------------------------------------------------------------------------

/** "30s", "10m", "2h" or a bare number of minutes, as milliseconds. */
export function parseDuration(text: string | undefined): number {
  const match = /^\s*(\d+(?:\.\d+)?)\s*(s|m|h)?\s*$/i.exec(text ?? '')
  if (!match) return 0
  const unit = (match[2] ?? 'm').toLowerCase()

  return Number(match[1]) * (unit === 's' ? 1_000 : unit === 'h' ? 3_600_000 : 60_000)
}

/** "17:30", "5pm" or "5:30pm" as hours and minutes on a 24-hour clock. */
export function parseClock(text: string | undefined) {
  const match = /^\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*$/i.exec(text ?? '')
  if (!match) return undefined
  let hours = Number(match[1])
  const minutes = Number(match[2] ?? '0')
  const half = match[3]?.toLowerCase()
  if (!half && match[2] === undefined) return undefined
  if (half) {
    if (hours < 1 || hours > 12) return undefined
    hours = (hours % 12) + (half === 'pm' ? 12 : 0)
  }
  if (hours > 23 || minutes > 59) return undefined

  return { hours, minutes }
}

/**
 * When a loop started at `now` stops starting runs: the sooner of its `until`
 * (today, or tomorrow once that time has passed) and its `for`.
 */
export function endTime(def: Pick<LoopDef, 'until' | 'forMs'>, now: number) {
  const ends: number[] = []
  if (def.forMs) ends.push(now + def.forMs)
  const clock = parseClock(def.until)
  if (clock) {
    const at = new Date(now)
    at.setHours(clock.hours, clock.minutes, 0, 0)
    if (at.getTime() <= now) at.setDate(at.getDate() + 1)
    ends.push(at.getTime())
  }

  return ends.length > 0 ? Math.min(...ends) : undefined
}

const timeOf = (ms: number) =>
  new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

/** Splits `---` frontmatter of `key: value` lines from the body. */
export function parseLoopFile(
  id: string,
  file: string,
  text: string,
  scope: LoopScope = 'project',
): LoopDef {
  const fields: Record<string, string> = {}
  let body = text
  const front = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text)
  if (front) {
    body = text.slice(front[0].length)
    for (const line of (front[1] ?? '').split(/\r?\n/)) {
      const pair = /^\s*([A-Za-z_-]+)\s*:\s*(.*?)\s*$/.exec(line)
      if (pair?.[1] && pair[2] !== undefined) fields[pair[1].toLowerCase()] = pair[2].replace(/^["']|["']$/g, '')
    }
  }
  const times = Number.parseInt(fields.times ?? '', 10)

  return {
    id,
    file,
    scope,
    name: fields.name || id,
    description: fields.description ?? '',
    everyMs: parseDuration(fields.every),
    times: Number.isFinite(times) && times > 0 ? times : DEFAULT_TIMES,
    until: parseClock(fields.until) ? fields.until : undefined,
    forMs: parseDuration(fields.for) || undefined,
    agent: fields.agent || undefined,
    model: fields.model || undefined,
    prompt: body.trim(),
  }
}

/** Your own loops folder, `~/.claude/loops`, or none where no home folder is known. */
async function userLoopDir($: Engine): Promise<string | undefined> {
  const home = await Promise.all([$.env.get('HOME'), $.env.get('USERPROFILE')])
    .then(([unix, windows]) => unix ?? windows)
    .catch(() => undefined)

  return home ? `${home.replace(/[\\/]+$/, '')}/.claude/loops` : undefined
}

async function scanDir($: Engine, dir: string, scope: LoopScope): Promise<LoopDef[]> {
  if (!(await $.fs.exists(dir))) return []
  const found: LoopDef[] = []
  for (const entry of await $.fs.list(dir)) {
    if (entry.kind !== 'file' || !entry.name.endsWith('.md')) continue
    const file = `${dir}/${entry.name}`
    found.push(parseLoopFile(entry.name.slice(0, -3), file, await $.fs.read(file), scope))
  }

  return found
}

/**
 * The project's loops and your own. A project loop with the same file name as
 * one of yours is the one used, so a project can override a loop of yours.
 */
async function scanLoops($: Engine): Promise<LoopDef[]> {
  const projectDir = `${await $.session.root()}/${LOOP_DIR}`
  const userDir = await userLoopDir($)
  const project = await scanDir($, projectDir, 'project')
  const user =
    userDir && userDir !== projectDir ? await scanDir($, userDir, 'user') : []
  const ids = new Set(project.map(one => one.id))
  const found = [...project, ...user.filter(one => !ids.has(one.id))]

  return found.sort((a, b) => a.name.localeCompare(b.name))
}

async function refresh($: Engine): Promise<LoopDef[]> {
  const found = await scanLoops($)
  await update($, loops, () => found)

  return found
}

const EXAMPLE = `---
name: Tidy TODOs
description: Finds one TODO comment and resolves it, a run at a time
every: 1m
times: 3
---
Look through this project for one TODO or FIXME comment that you can
resolve safely without changing behaviour. Resolve it, run the tests if
there are any, and report in two or three lines what you changed.

If no such comment is left, say so.
`

// ---------------------------------------------------------------------------
// Running loops
// ---------------------------------------------------------------------------

async function setRun($: Engine, loopId: string, change: (run: LoopRun) => LoopRun) {
  await update($, runs, all => {
    const run = all[loopId]

    return run ? { ...all, [loopId]: change(run) } : all
  })
}

function promptFor(def: LoopDef, run: LoopRun): string {
  const lines = [
    `You are run ${run.iteration} of at most ${run.times} of the loop "${def.name}".`,
    run.lastReport
      ? `The previous run reported:\n<previous-report>\n${run.lastReport}\n</previous-report>`
      : 'This is the first run.',
    '',
    def.prompt,
    '',
    `End with a short report of what you did. If there is nothing left to do, ` +
      `make the last line of your report exactly: ${DONE_MARK}`,
  ]

  return lines.join('\n')
}

/** Starts the run `run.iteration` as a background agent. */
async function spawnRun($: Engine, def: LoopDef, run: LoopRun) {
  const started = await $.agent.spawn({
    prompt: promptFor(def, run),
    description: `Loop ${def.name} (${run.iteration}/${run.times})`,
    subagentType: def.agent,
    model: def.model,
  })
  if (started.deny !== undefined || !started.agentId) {
    await setRun($, def.id, r => ({
      ...r,
      status: 'failed',
      agentId: undefined,
      note: started.deny ?? 'the agent did not start',
    }))
    return
  }
  await setRun($, def.id, r => ({
    ...r,
    status: 'running',
    agentId: started.agentId,
    nextAt: undefined,
    note: undefined,
  }))
}

async function startLoop($: Engine, loopId: string): Promise<string> {
  const def = (await refresh($)).find(one => one.id === loopId)
  if (!def) return `No loop named "${loopId}" in ${LOOP_DIR} or ${USER_LOOP_DIR}.`
  if (!def.prompt) return `${def.file} has no prompt under its frontmatter.`
  const current = (await read($, runs))[loopId]
  if (current && (current.status === 'running' || current.status === 'waiting')) {
    return `${def.name} is already going.`
  }
  timers.get(loopId)?.cancel()
  const endsAt = endTime(def, await $.clock.now())
  const run: LoopRun = { loopId, status: 'running', iteration: 1, times: def.times, endsAt }
  await update($, runs, all => ({ ...all, [loopId]: run }))
  await spawnRun($, def, run)

  return `Started ${def.name}.`
}

async function stopLoop($: Engine, loopId: string): Promise<string> {
  timers.get(loopId)?.cancel()
  timers.delete(loopId)
  const run = (await read($, runs))[loopId]
  if (!run || (run.status !== 'running' && run.status !== 'waiting')) {
    return `${loopId} is not going.`
  }
  await setRun($, loopId, r => ({
    ...r,
    status: 'stopped',
    nextAt: undefined,
    note:
      r.status === 'running'
        ? 'stopped: the current run finishes, no more start'
        : 'stopped by you',
  }))

  return `Stopped ${loopId}.`
}

/** Arms the wait before a waiting loop's next run. */
function arm($: Engine, loopId: string, nextAt: number, now: number) {
  timers.get(loopId)?.cancel()
  timers.set(
    loopId,
    $.clock.after(Math.max(0, nextAt - now), () => {
      timers.delete(loopId)
      void runNext($, loopId)
    }),
  )
}

async function runNext($: Engine, loopId: string) {
  const run = (await read($, runs))[loopId]
  if (!run || run.status !== 'waiting') return
  // Read the file again, so an edit between runs is picked up.
  const def = (await refresh($)).find(one => one.id === loopId)
  if (!def) {
    await setRun($, loopId, r => ({ ...r, status: 'failed', note: 'its file is gone' }))
    return
  }
  if (run.endsAt !== undefined && (await $.clock.now()) >= run.endsAt) {
    await setRun($, loopId, r => ({ ...r, status: 'done', nextAt: undefined, note: 'reached its end time' }))
    return
  }
  const next: LoopRun = { ...run, iteration: run.iteration + 1, status: 'running' }
  await update($, runs, all => ({ ...all, [loopId]: next }))
  await spawnRun($, def, next)
}

// ---------------------------------------------------------------------------
// Hooks
// ---------------------------------------------------------------------------

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'loops',
      description: 'Open the Loops pane, or: /loops start <name> | stop <name>',
    })
    await refresh($).catch(() => undefined)
    // A reload loses the timers: arm again the loops that were waiting.
    const now = await $.clock.now()
    for (const run of Object.values(await read($, runs))) {
      if (run.status === 'waiting') arm($, run.loopId, run.nextAt ?? now, now)
    }

    return next(e)
  })

  on('command.run', { command: 'loops' }, async ($, e) => {
    const [verb, name] = e.args.trim().split(/\s+/)
    if (verb === 'start' && name) return { text: await startLoop($, name) }
    if (verb === 'stop' && name) return { text: await stopLoop($, name) }
    await refresh($)
    await $.ui.open({ id: PANE, title: TITLE })

    return { text: 'Loops pane opened.' }
  })

  // Each run is one background agent; its turn's end is the run's end.
  on('turn.complete', async ($, e, next) => {
    const agentId = e.agentId
    if (agentId) {
      const run = Object.values(await read($, runs)).find(
        one => one.agentId === agentId && one.status === 'running',
      )
      const stopped = Object.values(await read($, runs)).find(
        one => one.agentId === agentId && one.status === 'stopped',
      )
      if (stopped) {
        await setRun($, stopped.loopId, r => ({
          ...r,
          agentId: undefined,
          lastReport: e.answer,
          note: 'stopped by you',
        }))
      }
      if (run) {
        const report = e.answer.trim()
        const lastLine = report.split(/\r?\n/).pop()?.trim() ?? ''
        let change: Partial<LoopRun>
        if (e.reason === 'aborted') {
          change = { status: 'stopped', note: 'its agent was stopped' }
        } else if (e.reason !== 'answer') {
          change = { status: 'failed', note: `its agent ended with: ${e.reason}` }
        } else if (lastLine === DONE_MARK) {
          change = { status: 'done', note: 'the agent said nothing is left to do' }
        } else if (run.iteration >= run.times) {
          change = { status: 'done', note: `ran all ${run.times} times` }
        } else {
          const def = (await read($, loops)).find(one => one.id === run.loopId)
          const now = await $.clock.now()
          const nextAt = now + (def?.everyMs ?? 0)
          if (run.endsAt !== undefined && nextAt >= run.endsAt) {
            change = { status: 'done', note: 'reached its end time' }
          } else {
            change = { status: 'waiting', nextAt }
            arm($, run.loopId, nextAt, now)
          }
        }
        await setRun($, run.loopId, r => ({
          ...r,
          ...change,
          agentId: undefined,
          lastReport: report,
        }))
      }
    }

    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    const list = await read($, loops)
    const state = await read($, runs)
    const width = Math.max(20, e.props.bodyColumns - 2)
    const cut = (text: string) =>
      text.length > width ? `${text.slice(0, width - 1)}…` : text

    const said = await read($, notice)
    const createExample = () =>
      act($, 'Creating the example', async () => {
        const file = `${await $.session.root()}/${LOOP_DIR}/tidy-todos.md`
        await $.fs.write(file, EXAMPLE)
        await refresh($)
        return `Wrote ${file}`
      })
    const rescan = () =>
      act($, 'Refreshing', async () => {
        const found = await refresh($)
        const mine = found.filter(one => one.scope === 'user').length
        return `Found ${found.length - mine} project loop(s) and ${mine} of yours`
      })

    return (
      <Box flexDirection="column">
        <Box flexDirection="row">
          <Text dimColor>{cut(`From ${LOOP_DIR} and ${USER_LOOP_DIR}  `)}</Text>
          <Button key="refresh" onPress={rescan}>
            Refresh
          </Button>
        </Box>
        {said && <Text color={said.isError ? 'red' : 'green'}>{said.text}</Text>}
        {list.length === 0 && (
          <Box flexDirection="column" marginTop={1}>
            <Text>No loops yet.</Text>
            <Text dimColor>
              Add a markdown file to {LOOP_DIR}/ (this project) or {USER_LOOP_DIR}/ (every
              project) to define one.
            </Text>
            <Button key="example" onPress={createExample}>
              Create an example loop
            </Button>
          </Box>
        )}
        {list.map(def => {
          const run = state[def.id]
          const isGoing = run?.status === 'running' || run?.status === 'waiting'
          const every = def.everyMs > 0 ? `every ${formatMs(def.everyMs)}` : 'back to back'

          return (
            <Box key={def.id} flexDirection="column" marginTop={1}>
              <Text bold>{cut(def.name)}</Text>
              {def.description !== '' && <Text dimColor>{cut(def.description)}</Text>}
              <Text dimColor>
                {cut(
                  `${every} · up to ${def.times} runs${limitOf(def)} · ${def.scope === 'user' ? '~/.claude/loops/' : ''}${def.id}.md`,
                )}
              </Text>
              {run && <Text color={colorOf(run)}>{cut(statusLine(run))}</Text>}
              {run?.lastReport && !isGoing && (
                <Text dimColor>{cut(`last: ${run.lastReport.replace(/\s+/g, ' ')}`)}</Text>
              )}
              <Box flexDirection="row">
                {isGoing ? (
                  <Button key={`stop-${def.id}`} onPress={() => act($, 'Stopping', () => stopLoop($, def.id))}>
                    Stop
                  </Button>
                ) : (
                  <Button key={`start-${def.id}`} onPress={() => act($, 'Starting', () => startLoop($, def.id))}>
                    Start
                  </Button>
                )}
                {run?.agentId && (
                  <Button
                    key={`view-${def.id}`}
                    onPress={() => $.ui.view({ agentId: run.agentId })}>
                    View agent
                  </Button>
                )}
              </Box>
            </Box>
          )
        })}
      </Box>
    )
  })
}

/** The loop's end-time settings as the pane shows them. */
function limitOf(def: LoopDef): string {
  const parts = [def.until && `until ${def.until}`, def.forMs && `for ${formatMs(def.forMs)}`]

  return parts.filter(Boolean).map(part => ` · ${part}`).join('')
}

function formatMs(ms: number): string {
  if (ms % 3_600_000 === 0) return `${ms / 3_600_000}h`
  if (ms % 60_000 === 0) return `${ms / 60_000}m`

  return `${Math.round(ms / 1000)}s`
}

function statusLine(run: LoopRun): string {
  const count = `${run.iteration}/${run.times}`
  const ends = run.endsAt !== undefined ? ` · ends at ${timeOf(run.endsAt)}` : ''
  switch (run.status) {
    case 'running':
      return `● running run ${count}${ends}`
    case 'waiting': {
      const at = run.nextAt ? timeOf(run.nextAt) : 'soon'
      return `◌ run ${count} finished, next at ${at}${ends}`
    }
    case 'done':
      return `✓ done after ${run.iteration} run(s): ${run.note ?? ''}`
    case 'stopped':
      return `■ ${run.note ?? 'stopped'} (run ${count})`
    case 'failed':
      return `✗ failed: ${run.note ?? 'unknown'}`
  }
}

function colorOf(run: LoopRun): string {
  switch (run.status) {
    case 'running':
      return 'cyan'
    case 'waiting':
      return 'yellow'
    case 'done':
      return 'green'
    case 'stopped':
      return 'gray'
    case 'failed':
      return 'red'
  }
}
