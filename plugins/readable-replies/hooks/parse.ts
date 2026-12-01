// Splits a reply's markdown into the blocks this mod draws itself (headings,
// tables, code blocks, callouts and lists with labels) and the stretches
// between them, which the engine's own markdown renderer keeps drawing.

export type Align = 'left' | 'center' | 'right'

export type Block =
  | { kind: 'markdown'; text: string }
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'table'; source: string; header: string[]; aligns: Align[]; rows: string[][] }
  | { kind: 'code'; language: string; source: string }
  | { kind: 'callout'; tone: Tone; label: string; text: string }
  | { kind: 'list'; items: ListItem[] }

export type Tone = 'note' | 'tip' | 'warning'

// `label` is the bold lead-in of an item such as "**Colours:** ...", without
// its marks; `text` is what follows it.
export type ListItem = { indent: number; marker: string; label?: string; text: string }

export type Run = { text: string; style?: 'bold' | 'italic' | 'code' | 'strike' | 'link' }

const HEADING = /^ {0,3}(#{1,6})[ \t]+(.*?)[ \t]*#*[ \t]*$/
const FENCE = /^ {0,3}(`{3,}|~{3,})/
const LIST_ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/
const LABEL = /^\*\*([^*]+?)\*\*(:?)\s*/
const QUOTE = /^ {0,3}> ?(.*)$/
const CALLOUT = /^(?:\[!(\w+)\]|\*\*(\w+):?\*\*:?|(\w+):)\s*/
const TONES: Record<string, Tone> = {
  note: 'note',
  info: 'note',
  important: 'note',
  tip: 'tip',
  hint: 'tip',
  warning: 'warning',
  caution: 'warning',
  danger: 'warning',
}
const SEPARATOR = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/

// One table row's cells. A pipe written `\|` belongs to its cell.
export const splitRow = (line: string): string[] => {
  let body = line.trim()

  if (body.startsWith('|')) {
    body = body.slice(1)
  }
  if (body.endsWith('|') && !body.endsWith('\\|')) {
    body = body.slice(0, -1)
  }

  const cells: string[] = []
  let cell = ''

  for (let i = 0; i < body.length; i++) {
    const char = body[i]

    if (char === '\\' && body[i + 1] === '|') {
      cell += '|'
      i++
    } else if (char === '|') {
      cells.push(cell.trim())
      cell = ''
    } else {
      cell += char
    }
  }
  cells.push(cell.trim())

  return cells
}

const alignOf = (cell: string): Align => {
  const right = cell.endsWith(':')

  if (cell.startsWith(':') && right) {
    return 'center'
  }

  return right ? 'right' : 'left'
}

const isTableStart = (lines: string[], i: number): boolean => {
  const header = lines[i]
  const separator = lines[i + 1]

  if (header === undefined || separator === undefined) {
    return false
  }
  if (!header.includes('|') || !separator.includes('-') || !SEPARATOR.test(separator)) {
    return false
  }

  return splitRow(header).length === splitRow(separator).length
}

// The list that starts at line `start`: its items when the mod can draw it,
// and the line after it. A list is left to the engine when no item opens with
// a label, or when it holds a link or a code fence, which the engine draws
// better.
const readList = (lines: string[], start: number): { end: number; items?: ListItem[] } => {
  const items: ListItem[] = []
  let isSimple = true
  let end = start

  while (end < lines.length) {
    const line = lines[end] ?? ''
    const item = LIST_ITEM.exec(line)

    if (item !== null) {
      items.push({ indent: (item[1] ?? '').length, marker: item[2] ?? '-', text: item[3] ?? '' })
    } else if (line.trim() === '') {
      const following = lines[end + 1] ?? ''

      // A blank line ends the list unless an item or its continuation follows.
      if (LIST_ITEM.exec(following) === null && !/^\s{2,}\S/.test(following)) {
        break
      }
    } else if (FENCE.test(line.trimStart())) {
      // A fence with no indent ends the list.
      if (!/^\s/.test(line)) {
        break
      }
      // One with an indent is part of an item: the list, through the fence's
      // closing line and any items after it, is left to the engine.
      const mark = FENCE.exec(line.trimStart())?.[1] ?? '```'

      isSimple = false
      end++
      while (end < lines.length && !(lines[end] ?? '').trimStart().startsWith(mark)) {
        end++
      }
    } else if (/^\s{2,}\S/.test(line)) {
      const last = items[items.length - 1]

      if (last !== undefined) {
        last.text = `${last.text} ${line.trim()}`
      }
    } else {
      break
    }
    end++
  }

  for (const item of items) {
    const label = LABEL.exec(item.text)

    if (label !== null && ((label[1] ?? '').endsWith(':') || label[2] === ':')) {
      item.label = `${(label[1] ?? '').replace(/:$/, '')}:`
      item.text = item.text.slice(label[0].length)
    }
  }

  const hasLabel = items.some(item => item.label !== undefined)
  const hasLink = items.some(item => item.text.includes(']('))

  return isSimple && hasLabel && !hasLink ? { end, items } : { end }
}

// A quote whose first words name a tone ("Note:", "**Warning:**", "[!TIP]").
const readCallout = (quoted: string[]): { tone: Tone; label: string; text: string } | undefined => {
  const first = quoted[0] ?? ''
  const match = CALLOUT.exec(first)
  const word = match?.[1] ?? match?.[2] ?? match?.[3]
  const tone = word === undefined ? undefined : TONES[word.toLowerCase()]

  if (match === null || word === undefined || tone === undefined) {
    return undefined
  }

  const label = `${word[0]?.toUpperCase() ?? ''}${word.slice(1).toLowerCase()}`
  const text = [first.slice(match[0].length), ...quoted.slice(1)].join('\n').trim()

  return { tone, label, text }
}

export const parseBlocks = (text: string): Block[] => {
  const lines = text.split('\n')
  const blocks: Block[] = []
  let pending: string[] = []
  let fence: string | undefined

  const flush = () => {
    const body = pending.join('\n').replace(/^(\s*\n)+/, '').trimEnd()

    if (body !== '') {
      blocks.push({ kind: 'markdown', text: body })
    }
    pending = []
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? ''
    const fenceMark = FENCE.exec(line)?.[1]

    if (fence !== undefined) {
      // Inside a code fence nothing is a heading or a table.
      if (fenceMark !== undefined && fenceMark[0] === fence[0] && fenceMark.length >= fence.length) {
        fence = undefined
      }
      pending.push(line)
      continue
    }
    if (fenceMark !== undefined && line.startsWith(fenceMark)) {
      // A fence with no indent is a code block the mod frames. One still
      // being written has no closing line yet and runs to the end.
      const isClose = (candidate: string) => {
        const mark = FENCE.exec(candidate)?.[1]

        return mark !== undefined && mark[0] === fenceMark[0] && mark.length >= fenceMark.length && candidate.trim() === mark
      }
      let end = i + 1

      while (end < lines.length && !isClose(lines[end] ?? '')) {
        end++
      }
      flush()
      blocks.push({
        kind: 'code',
        language: line.slice(fenceMark.length).trim().split(/\s+/)[0] ?? '',
        source: lines.slice(i + 1, end).join('\n'),
      })
      i = end
      continue
    }
    if (fenceMark !== undefined) {
      // An indented fence belongs to a list item: the engine draws it.
      fence = fenceMark
      pending.push(line)
      continue
    }

    if (QUOTE.test(line)) {
      let end = i

      while (end < lines.length && QUOTE.test(lines[end] ?? '')) {
        end++
      }

      const callout = readCallout(lines.slice(i, end).map(quoted => QUOTE.exec(quoted)?.[1] ?? ''))

      if (callout === undefined) {
        pending.push(...lines.slice(i, end))
      } else {
        flush()
        blocks.push({ kind: 'callout', ...callout })
      }
      i = end - 1
      continue
    }

    if (LIST_ITEM.test(line)) {
      const list = readList(lines, i)

      if (list.items === undefined) {
        pending.push(...lines.slice(i, list.end))
      } else {
        flush()
        blocks.push({ kind: 'list', items: list.items })
      }
      i = list.end - 1
      continue
    }

    const heading = HEADING.exec(line)

    if (heading !== null) {
      flush()
      blocks.push({ kind: 'heading', level: (heading[1] ?? '#').length, text: heading[2] ?? '' })
      continue
    }

    if (isTableStart(lines, i)) {
      flush()

      const header = splitRow(line)
      const aligns = splitRow(lines[i + 1] ?? '').map(alignOf)
      const rows: string[][] = []
      let end = i + 2

      while (end < lines.length && (lines[end] ?? '').includes('|') && (lines[end] ?? '').trim() !== '') {
        const cells = splitRow(lines[end] ?? '')

        // Every row has the header's number of cells.
        rows.push(header.map((_, column) => cells[column] ?? ''))
        end++
      }
      blocks.push({ kind: 'table', source: lines.slice(i, end).join('\n'), header, aligns, rows })
      i = end - 1
      continue
    }

    pending.push(line)
  }
  flush()

  return blocks
}

const INLINE = /`([^`]+)`|\*\*(.+?)\*\*|__(.+?)__|~~(.+?)~~|\*([^*\s][^*]*?)\*|\[([^\]]+)\]\([^)]*\)/g

// The inline markdown of a heading or a cell, as styled runs without the marks.
export const inlineRuns = (text: string): Run[] => {
  const runs: Run[] = []
  let last = 0

  for (const match of text.matchAll(INLINE)) {
    const start = match.index ?? 0

    if (start > last) {
      runs.push({ text: text.slice(last, start) })
    }
    if (match[1] !== undefined) {
      runs.push({ text: match[1], style: 'code' })
    } else if (match[2] !== undefined || match[3] !== undefined) {
      runs.push({ text: match[2] ?? match[3] ?? '', style: 'bold' })
    } else if (match[4] !== undefined) {
      runs.push({ text: match[4], style: 'strike' })
    } else if (match[5] !== undefined) {
      runs.push({ text: match[5], style: 'italic' })
    } else {
      runs.push({ text: match[6] ?? '', style: 'link' })
    }
    last = start + match[0].length
  }
  if (last < text.length) {
    runs.push({ text: text.slice(last) })
  }

  return runs
}

export const plainText = (text: string): string =>
  inlineRuns(text)
    .map(run => run.text)
    .join('')

const cellsAcross = (text: string): number => [...text].length

const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0)

const MAX_WORD = 16
const MIN_COLUMN = 3

// A width for each column so the table fits `available` cells, or undefined
// when it cannot. Wide columns give up width first, down to their longest word.
export const fitWidths = (table: { header: string[]; rows: string[][] }, available: number): number[] | undefined => {
  const columns = table.header.map((head, column) => [head, ...table.rows.map(row => row[column] ?? '')].map(plainText))
  const natural = columns.map(cells => Math.max(MIN_COLUMN, ...cells.map(cellsAcross)))

  if (sum(natural) <= available) {
    return natural
  }

  const floors = columns.map((cells, column) => {
    const longestWord = Math.max(...cells.flatMap(cell => cell.split(/\s+/).map(cellsAcross)))

    return Math.min(natural[column] ?? MIN_COLUMN, Math.max(MIN_COLUMN, Math.min(longestWord, MAX_WORD)))
  })

  for (let cap = Math.max(...natural); cap >= MIN_COLUMN; cap--) {
    const widths = natural.map((width, column) => Math.max(Math.min(width, cap), floors[column] ?? MIN_COLUMN))

    if (sum(widths) <= available) {
      return widths
    }
  }

  return undefined
}
