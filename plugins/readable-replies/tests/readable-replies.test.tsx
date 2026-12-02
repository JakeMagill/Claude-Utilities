import { expect, test } from 'claude-code/testing'

import { modeOf } from '../hooks/palette'
import { fitWidths, inlineRuns, parseBlocks, splitRow } from '../hooks/parse'
import { applyCommand, settingsFrom, toolSummary } from '../hooks/register'

const REPLY = [
  '# Findings',
  '',
  'Two services are slow.',
  '',
  '| Service | P99 |',
  '| --- | ---: |',
  '| `api` | 420 ms |',
  '| **worker** | 1.2 s |',
  '',
  '> **Warning:** the queue is full.',
  '> Drain it first.',
  '',
  '> An ordinary quote.',
  '',
  '- **Cause:** a slow query',
  '  that runs on each request',
  '- **Fix:** add an index',
  '',
  'Other points:',
  '',
  '- a list with no labels',
  '',
  '```md',
  '# not a heading',
  '| not | a table |',
  '| --- | --- |',
  '```',
].join('\n')

const ON = { isOn: true, palette: 'standard', isToolsQuiet: true } as const

const message = (text: string, extra: Record<string, unknown> = {}) => ({
  plugin: 'readable-replies',
  component: 'AssistantMessage',
  requestId: 'reply',
  props: { text, isFirstOfReply: true, ...extra },
})

const toolRow = (extra: Record<string, unknown> = {}) => ({
  plugin: 'readable-replies',
  component: 'ToolUse',
  requestId: 'call-1',
  props: {
    tool_use_id: 'call-1',
    tool: 'Bash',
    input: { command: 'ls -la', description: 'List files' },
    isRunning: false,
    isErrored: false,
    isInterrupted: false,
    ...extra,
  },
})

const ENGINE = { type: 'Text', props: {}, children: ['engine row'] }

test('a reply is split into the blocks the mod draws and the markdown between them', () => {
  const blocks = parseBlocks(REPLY)

  expect(blocks.map(block => block.kind)).toEqual([
    'heading',
    'markdown',
    'table',
    'callout',
    'markdown',
    'list',
    'markdown',
    'code',
  ])
  expect(blocks[2]).toMatchObject({
    header: ['Service', 'P99'],
    aligns: ['left', 'right'],
    rows: [['`api`', '420 ms'], ['**worker**', '1.2 s']],
  })
  expect(blocks[3]).toMatchObject({ tone: 'warning', label: 'Warning', text: 'the queue is full.\nDrain it first.' })
  expect(blocks[5]).toMatchObject({
    items: [
      { label: 'Cause:', text: 'a slow query that runs on each request' },
      { label: 'Fix:', text: 'add an index' },
    ],
  })
  // The code block keeps its heading-like and table-like lines.
  expect(blocks[7]).toMatchObject({ language: 'md', source: '# not a heading\n| not | a table |\n| --- | --- |' })
})

test('a list with a link or an indented code block is left to the engine', () => {
  expect(parseBlocks('- **Docs:** see [the guide](https://example.com)').map(block => block.kind)).toEqual(['markdown'])
  expect(parseBlocks('- **Run:** this\n  ```sh\n  ls\n  ```\n- **Then:** stop').map(block => block.kind)).toEqual(['markdown'])
})

test('a code block still being written runs to the end of the text', () => {
  expect(parseBlocks('```ts\nconst a = 1')).toEqual([{ kind: 'code', language: 'ts', source: 'const a = 1' }])
})

test('cells keep escaped pipes and lose their inline marks', () => {
  expect(splitRow('| a \\| b | c |')).toEqual(['a | b', 'c'])
  expect(inlineRuns('use `ls` **now**')).toEqual([
    { text: 'use ' },
    { text: 'ls', style: 'code' },
    { text: ' ' },
    { text: 'now', style: 'bold' },
  ])
})

test('wide columns give up width first, and a table that cannot fit is declined', () => {
  const table = { header: ['Name', 'Notes'], rows: [['api', 'a long sentence that will need to wrap onto more lines']] }

  expect(fitWidths(table, 200)).toEqual([4, 54])
  expect(fitWidths(table, 30)).toEqual([4, 26])
  expect(fitWidths(table, 5)).toBeUndefined()
})

test('settings come from the store with defaults, and the command changes them', () => {
  expect(settingsFrom(undefined)).toEqual(ON)
  expect(settingsFrom({ isOn: false, palette: 'neon' })).toEqual({ ...ON, isOn: false })
  expect(applyCommand(ON, 'off')).toEqual({ ...ON, isOn: false })
  expect(applyCommand(ON, 'colours vivid')).toEqual({ ...ON, palette: 'vivid' })
  expect(applyCommand(ON, 'tools normal')).toEqual({ ...ON, isToolsQuiet: false })
  expect(applyCommand(ON, 'colours neon')).toBeUndefined()
  expect(modeOf('dark-daltonized')).toBe('dark')
  expect(modeOf('light')).toBe('light')
})

test('a tool call is summarised in one line', () => {
  expect(toolSummary('Bash', { command: 'ls -la', description: 'List files' })).toBe('Bash  List files')
  expect(toolSummary('mcp__slack__send_message', {})).toBe('slack: send_message')
  expect(toolSummary('Read', { file_path: '/a/b.ts' })).toBe('Read  /a/b.ts')
})

test('each kind of block is drawn by the mod on the terminal', async ($, on) => {
  on('ui.render', () => ENGINE as never)
  const ui = await $.ui.mount({ ...message(REPLY), surface: 'terminal' } as never)

  expect(await ui.find({ type: 'Text', text: 'Findings' })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: 'Service' })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: 'Warning' })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /Cause:/ })).toBeTruthy()
  expect(await ui.find({ type: 'Code' })).toBeTruthy()
  expect(await ui.find({ type: 'Markdown', text: /Two services are slow/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: 'engine row' })).toBeFalsy()
  await ui.unmount()
})

test('the Copy button of a code block puts its source on the clipboard', async ($, on) => {
  const copied: string[] = []
  const toasts: string[] = []

  on('ui.render', () => ENGINE as never)
  on('ui.copy', (_, e) => {
    copied.push((e as { text: string }).text)

    return { value: { isCopied: true } } as never
  })
  on('ui.toast', (_, e) => {
    toasts.push((e as { text: string }).text)

    return { value: undefined } as never
  })

  const ui = await $.ui.mount({ ...message('Run this:\n\n```sh\nls -la\ncat a.txt\n```\n\n```\nsecond\n```'), surface: 'terminal' } as never)

  // The fence at block 1 follows the paragraph at block 0.
  expect(await ui.find({ type: 'Button', key: 'copy-code:1' })).toBeTruthy()
  await ui.press({ key: 'copy-code:2' })
  await ui.press({ key: 'copy-code:1' })

  expect(copied).toEqual(['second', 'ls -la\ncat a.txt'])
  expect(toasts).toEqual(['Code block copied', 'Code block copied'])
  await ui.unmount()
})

test('a reply with nothing the mod draws keeps the engine row', async ($, on) => {
  on('ui.render', () => ENGINE as never)
  const ui = await $.ui.mount({ ...message('Plain words and a list:\n\n- one\n- two'), surface: 'terminal' } as never)

  expect(await ui.find({ type: 'Text', text: 'engine row' })).toBeTruthy()
  await ui.unmount()
})

test('other surfaces and summaries keep the engine row', async ($, on) => {
  on('ui.render', () => ENGINE as never)

  const desktop = await $.ui.mount({ ...message(REPLY), surface: 'desktop' } as never)
  expect(await desktop.find({ type: 'Text', text: 'engine row' })).toBeTruthy()
  await desktop.unmount()

  const summary = await $.ui.mount({ ...message(REPLY, { isSummary: true }), surface: 'terminal' } as never)
  expect(await summary.find({ type: 'Text', text: 'engine row' })).toBeTruthy()
  await summary.unmount()
})

test('a finished tool call is one dim line, and a failed or running one keeps the engine row', async ($, on) => {
  on('ui.render', () => ENGINE as never)

  const done = await $.ui.mount({ ...toolRow(), surface: 'terminal' } as never)
  expect(await done.find({ type: 'Text', text: /Bash {2}List files/ })).toBeTruthy()
  await done.unmount()

  for (const extra of [{ isErrored: true }, { isRunning: true }, { isExpanded: true }]) {
    const kept = await $.ui.mount({ ...toolRow(extra), surface: 'terminal' } as never)
    expect(await kept.find({ type: 'Text', text: 'engine row' })).toBeTruthy()
    await kept.unmount()
  }
})

test('the command turns the mod off, and the setting is stored', async ($, on) => {
  const store = new Map<string, unknown>()

  on('ui.render', () => ENGINE as never)
  on('store.set', (_, e) => {
    store.set((e as { key: string }).key, (e as { value: unknown }).value)

    return { value: undefined } as never
  })

  const answer = await $.command.run({ command: 'readable', args: 'off' } as never)
  expect((answer as { text?: string }).text).toMatch(/Readable replies: off/)
  expect(store.get('settings')).toMatchObject({ isOn: false })

  const ui = await $.ui.mount({ ...message(REPLY), surface: 'terminal' } as never)
  expect(await ui.find({ type: 'Text', text: 'engine row' })).toBeTruthy()
  await ui.unmount()
})
