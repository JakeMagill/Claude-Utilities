import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { endTime, parseClock, parseDuration, parseLoopFile } from '../hooks/register'

const PANE = {
  plugin: 'loop-runner',
  component: 'Pane',
  requestId: 'loops',
  props: {
    title: 'Loops',
    isFocused: false,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const

const LOOP = `---
name: Fix tests
description: Fixes one failing test a run
every: 1s
times: 3
---
Find one failing test and fix it.
`

/** A project with one loop file, and an engine that records each spawn. */
function project(on: On, spawned: string[]) {
  on('command.register', () => ({ value: { command: 'loops' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.root', () => ({ value: '/proj' }))
  on('fs.exists', () => ({ value: true }))
  on('fs.list', () => ({
    value: [{ name: 'fix-tests.md', kind: 'file', size: 1, mtimeMs: 0, isLink: false }],
  }))
  on('fs.read', () => ({ value: LOOP }))
  on('agent.spawn', (_, e) => {
    spawned.push(e.prompt)
    return { model: 'test' }
  })
}

test('a loop file is listed on every surface, and Start spawns its agent', async ($, on) => {
  const spawned: string[] = []
  mock.clock(on)
  project(on, spawned)
  await $.session.start({ cwd: '/proj', surface: 'terminal', isInteractive: true })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Text', text: /^Fix tests$/ }))?.text).toBe('Fix tests')
    expect(await ui.find({ type: 'Text', text: /every 1s · up to 3 runs/ })).toBeTruthy()
    await ui.unmount()
  }

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'start-fix-tests' })
  expect(spawned.length).toBe(1)
  expect(spawned[0]).toContain('run 1 of at most 3')
  expect(spawned[0]).toContain('Find one failing test and fix it.')
  await ui.unmount()
})

test('a loop file is read: frontmatter, durations and defaults', () => {
  const def = parseLoopFile('fix-tests', '/proj/.claude/loops/fix-tests.md', LOOP)
  expect(def).toEqual({
    id: 'fix-tests',
    file: '/proj/.claude/loops/fix-tests.md',
    scope: 'project',
    name: 'Fix tests',
    description: 'Fixes one failing test a run',
    everyMs: 1_000,
    times: 3,
    until: undefined,
    forMs: undefined,
    agent: undefined,
    model: undefined,
    prompt: 'Find one failing test and fix it.',
  })
  const bare = parseLoopFile('bare', '/b.md', 'Just a prompt.')
  expect(bare.name).toBe('bare')
  expect(bare.times).toBe(5)
  expect(bare.everyMs).toBe(0)
  expect(parseDuration('10m')).toBe(600_000)
  expect(parseDuration('2h')).toBe(7_200_000)
  expect(parseDuration('5')).toBe(300_000)
  expect(parseDuration('soon')).toBe(0)
})

test('your own loops in ~/.claude/loops are listed beside the project ones', async ($, on) => {
  mock.clock(on)
  mock.env(on, { HOME: '/home/me' })
  const files: Record<string, Record<string, string>> = {
    '/proj/.claude/loops': { 'fix-tests.md': LOOP },
    '/home/me/.claude/loops': {
      'fix-tests.md': '---\nname: My fix tests\n---\nShadowed by the project.',
      'review.md': '---\nname: Review\n---\nReview the latest changes.',
    },
  }
  const dirOf = (path: string) => path.slice(0, path.lastIndexOf('/'))
  const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1)
  on('command.register', () => ({ value: { command: 'loops' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.root', () => ({ value: '/proj' }))
  on('fs.exists', (_, e) => ({ value: e.path in files }))
  on('fs.list', (_, e) => ({
    value: Object.keys(files[e.path ?? ''] ?? {}).map(name => ({
      name, kind: 'file', size: 1, mtimeMs: 0, isLink: false,
    })),
  }))
  on('fs.read', (_, e) => ({ value: files[dirOf(e.path)]?.[nameOf(e.path)] ?? '' }))
  await $.session.start({ cwd: '/proj', surface: 'terminal', isInteractive: true })

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /^Review$/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /~\/\.claude\/loops\/review\.md/ })).toBeTruthy()
  // The project's fix-tests.md wins over yours of the same name.
  expect(await ui.find({ type: 'Text', text: /^Fix tests$/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /My fix tests/ })).toBeUndefined()
  await ui.unmount()
})

test('an end time: until a clock time, or for a while after Start', () => {
  expect(parseClock('17:30')).toEqual({ hours: 17, minutes: 30 })
  expect(parseClock('5pm')).toEqual({ hours: 17, minutes: 0 })
  expect(parseClock('12am')).toEqual({ hours: 0, minutes: 0 })
  expect(parseClock('17')).toBeUndefined()
  expect(parseClock('25:00')).toBeUndefined()

  const def = parseLoopFile('t', '/t.md', '---\nuntil: 5:30pm\nfor: 2h\n---\nGo.')
  expect(def.until).toBe('5:30pm')
  expect(def.forMs).toBe(7_200_000)
  expect(parseLoopFile('t', '/t.md', '---\nuntil: whenever\n---\nGo.').until).toBeUndefined()

  const at = (h: number, m: number, day = 6) => new Date(2026, 11, day, h, m).getTime()
  // Started at 9:00: 17:30 is today, and `for: 2h` (11:00) comes sooner.
  expect(endTime({ until: '17:30' }, at(9, 0))).toBe(at(17, 30))
  expect(endTime({ until: '17:30', forMs: 7_200_000 }, at(9, 0))).toBe(at(11, 0))
  // Started at 18:00: 17:30 has passed, so it means tomorrow.
  expect(endTime({ until: '17:30' }, at(18, 0))).toBe(at(17, 30, 7))
  expect(endTime({}, at(9, 0))).toBeUndefined()
})
