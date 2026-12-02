import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { ThemeMode, ReplyPalette, ReplySettings } from '../types'
import { modeOf, PALETTE_NAMES, PALETTES } from './palette'
import { fitWidths, inlineRuns, parseBlocks, plainText } from './parse'
import type { Block, Run } from './parse'

const COMMAND = 'readable'
const STORE_KEY = 'settings'
const DEFAULTS: ReplySettings = { isOn: true, palette: 'standard', isToolsQuiet: true }

// Change a tag when the value's fields change: it declines what an earlier
// version of the mod left in the session, which outlives a reload.
const settingsAtom = atom({ plugin: 'readable-replies', key: 'settings' } as const, DEFAULTS, { shape: 'settings-1' })
const modeAtom = atom({ plugin: 'readable-replies', key: 'mode' } as const, 'light' as ThemeMode, { shape: 'mode-1' })

// The bullet that opens a reply, and the indent of the rows under it.
const GUTTER = 2
const COLUMN_GAP = 2
const FALLBACK_COLUMNS = 80

const JUSTIFY = { left: 'flex-start', center: 'center', right: 'flex-end' } as const

// The fields of a tool call's input that say what the call does, in the order
// they are looked for.
const SUMMARY_FIELDS = ['description', 'command', 'file_path', 'path', 'pattern', 'query', 'url', 'skill', 'prompt']

// What the store holds, with a default for each field it lacks or has wrong.
export const settingsFrom = (stored: unknown): ReplySettings => {
  const fields = typeof stored === 'object' && stored !== null ? (stored as Record<string, unknown>) : {}
  const palette = PALETTE_NAMES.find(name => name === fields.palette)

  return {
    isOn: typeof fields.isOn === 'boolean' ? fields.isOn : DEFAULTS.isOn,
    palette: palette ?? DEFAULTS.palette,
    isToolsQuiet: typeof fields.isToolsQuiet === 'boolean' ? fields.isToolsQuiet : DEFAULTS.isToolsQuiet,
  }
}

const describe = (settings: ReplySettings): string =>
  [
    `Readable replies: ${settings.isOn ? 'on' : 'off'}`,
    `Colours: ${settings.palette} (choices: ${PALETTE_NAMES.join(', ')})`,
    `Tool rows: ${settings.isToolsQuiet ? 'quiet' : 'normal'}`,
    `Usage: /${COMMAND} on | off | colours <name> | tools quiet | tools normal`,
  ].join('\n')

// The settings after a command, or undefined for words the command does not know.
export const applyCommand = (settings: ReplySettings, args: string): ReplySettings | undefined => {
  const [verb = '', value = ''] = args.trim().toLowerCase().split(/\s+/)

  if (verb === 'on' || verb === 'off') {
    return { ...settings, isOn: verb === 'on' }
  }
  if (verb === 'colours' || verb === 'colors') {
    const palette = PALETTE_NAMES.find(name => name === value)

    return palette === undefined ? undefined : { ...settings, palette }
  }
  if (verb === 'tools' && (value === 'quiet' || value === 'normal')) {
    return { ...settings, isToolsQuiet: value === 'quiet' }
  }

  return undefined
}

// One line that says what a tool call did: "Bash  List files".
export const toolSummary = (tool: string, input: unknown): string => {
  const [, server, name] = /^mcp__(.+?)__(.+)$/.exec(tool) ?? []
  const title = server === undefined ? tool : `${server}: ${name}`
  const fields = typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}
  const detail = SUMMARY_FIELDS.map(field => fields[field]).find(value => typeof value === 'string' && value !== '')
  const firstLine = typeof detail === 'string' ? (detail.split('\n')[0] ?? '') : ''

  return firstLine === '' ? title : `${title}  ${firstLine}`
}

const readMode = async ($: EngineInterface): Promise<ThemeMode> => {
  const theme = (await $.config.list()).find(row => row.key === 'theme')

  return modeOf(theme?.value)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const stored = settingsFrom(await $.store.get(STORE_KEY))
    const mode = await readMode($)

    await update($, settingsAtom, () => stored)
    await update($, modeAtom, () => mode)
    await $.command.register({
      name: COMMAND,
      description: 'Show or change how replies are drawn: on, off, colours, tool rows',
      argumentHint: 'on | off | colours <name> | tools quiet | tools normal',
    })

    return next(e)
  })

  // The colour sets differ for light and dark themes, so follow a change of theme.
  on('config.set', { key: 'theme' }, async ($, e, next) => {
    const result = await next(e)
    const mode = await readMode($)

    await update($, modeAtom, () => mode)

    return result
    // This hook only reads the new theme, so a failure here never blocks the change.
  }).catch(($, e, next) => next(e))

  on('command.run', { command: COMMAND }, async ($, e) => {
    const current = await read($, settingsAtom)

    if (e.args.trim() === '') {
      return { text: describe(current), isTextDisplayOnly: true }
    }

    const changed = applyCommand(current, e.args)

    if (changed === undefined) {
      return { text: `Not a setting: "${e.args.trim()}".\n${describe(current)}`, isTextDisplayOnly: true }
    }
    await update($, settingsAtom, () => changed)
    await $.store.set(STORE_KEY, changed)

    return { text: describe(changed), isTextDisplayOnly: true }
  }).catch(() => ({ text: `/${COMMAND} failed, and the settings are unchanged.`, isTextDisplayOnly: true as const }))

  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    const call = e.props

    // A call that runs, failed or is shown in full keeps the engine's row.
    if (e.surface !== 'terminal' || call.isRunning || call.isErrored || call.isInterrupted || call.isExpanded === true) {
      return next(e)
    }

    const settings = await read($, settingsAtom)

    if (!settings.isOn || !settings.isToolsQuiet) {
      return next(e)
    }

    const { Box, Text } = $.ui.resolve(e)

    return (
      <Box marginTop={1}>
        <Text dimColor wrap="truncate-end">
          {`⏺ ${toolSummary(call.tool, call.input)}`}
        </Text>
      </Box>
    )
  })

  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    // Other surfaces already draw these elements with their own styles.
    if (e.surface !== 'terminal' || e.props.isSummary === true) {
      return next(e)
    }

    const settings = await read($, settingsAtom)
    const blocks = settings.isOn ? parseBlocks(e.props.text) : []

    if (blocks.every(block => block.kind === 'markdown')) {
      return next(e)
    }

    const mode = await read($, modeAtom)
    const colors = PALETTES[settings.palette as ReplyPalette][mode]
    const { Box, Text, Markdown, Code, Button } = $.ui.resolve(e)
    const available = Math.max(20, (e.viewport?.columns ?? FALLBACK_COLUMNS) - GUTTER)

    const styled = (runs: Run[]) =>
      runs.map(run => {
        switch (run.style) {
          case 'code':
            return <Text color={colors.code}>{run.text}</Text>
          case 'bold':
            return <Text weight="bold">{run.text}</Text>
          case 'italic':
            return <Text italic>{run.text}</Text>
          case 'strike':
            return <Text strikethrough>{run.text}</Text>
          case 'link':
            return <Text underline>{run.text}</Text>
          default:
            return run.text
        }
      })

    const heading = (block: Extract<Block, { kind: 'heading' }>) => {
      const color = colors.headings[Math.min(block.level, colors.headings.length) - 1]
      const title = (
        <Text color={color} weight="bold" underline={block.level === 2}>
          {styled(inlineRuns(block.text))}
        </Text>
      )

      if (block.level > 1) {
        return title
      }

      // A level 1 heading gets a rule under it, as wide as its words.
      const width = Math.min([...plainText(block.text)].length, available)

      return (
        <Box flexDirection="column">
          {title}
          <Text color={color}>{'━'.repeat(Math.max(width, 1))}</Text>
        </Box>
      )
    }

    const table = (block: Extract<Block, { kind: 'table' }>) => {
      const gaps = COLUMN_GAP * (block.header.length - 1)
      const widths = fitWidths(block, available - gaps)

      // Too many columns for this width: the engine's renderer handles it.
      if (widths === undefined) {
        return <Markdown text={block.source} />
      }

      const natural = fitWidths(block, Number.MAX_SAFE_INTEGER) ?? widths
      const isSqueezed = widths.some((width, column) => width < (natural[column] ?? 0))
      const total = widths.reduce((sum, width) => sum + width, 0) + gaps
      const rule = '─'.repeat(total)

      const row = (cells: string[], isHeader: boolean) => (
        <Box
          flexDirection="row"
          columnGap={COLUMN_GAP}
          width={total}
          backgroundColor={isHeader ? colors.tableHeaderBackground : undefined}
        >
          {cells.map((cell, column) => (
            <Box width={widths[column] ?? 0} flexShrink={0} justifyContent={JUSTIFY[block.aligns[column] ?? 'left']}>
              {isHeader ? (
                <Text color={colors.tableHeader} weight="bold" wrap="wrap">
                  {styled(inlineRuns(cell))}
                </Text>
              ) : (
                <Text wrap="wrap">{styled(inlineRuns(cell))}</Text>
              )}
            </Box>
          ))}
        </Box>
      )

      return (
        <Box flexDirection="column">
          {row(block.header, true)}
          <Text color={colors.tableHeaderRule}>{rule}</Text>
          {block.rows.flatMap((cells, index) =>
            // Rows that wrap onto several lines are told apart by a rule.
            isSqueezed && index > 0 ? [<Text color={colors.tableRule}>{rule}</Text>, row(cells, false)] : [row(cells, false)],
          )}
        </Box>
      )
    }

    // `index` is the block's place in the reply: it gives each code block's
    // Copy button its own key, which is how a press finds the button again.
    const code = (block: Extract<Block, { kind: 'code' }>, index: number) => (
      <Box flexDirection="column" borderStyle="round" borderColor={colors.codeFrame} paddingX={1}>
        <Box justifyContent="flex-end" columnGap={COLUMN_GAP}>
          {block.language !== '' && <Text color={colors.codeFrame}>{block.language}</Text>}
          <Button
            key={`copy-code:${index}`}
            label="Copy"
            plain
            dimColor
            onPress={async press => {
              const { isCopied } = await $.ui.copy({ text: block.source, surface: press.surface })

              $.ui.toast(isCopied ? 'Code block copied' : 'The code block was not copied')
            }}
          />
        </Box>
        <Code source={block.source === '' ? ' ' : block.source} language={block.language === '' ? undefined : block.language} />
      </Box>
    )

    const callout = (block: Extract<Block, { kind: 'callout' }>) => {
      const color = colors.callouts[block.tone]

      return (
        <Box flexDirection="column" borderStyle="round" borderColor={color} paddingX={1}>
          <Text color={color} weight="bold">
            {block.label}
          </Text>
          {block.text !== '' && <Markdown text={block.text} />}
        </Box>
      )
    }

    const list = (block: Extract<Block, { kind: 'list' }>) => (
      <Box flexDirection="column">
        {block.items.map(item => {
          const marker = /^\d/.test(item.marker) ? item.marker : '•'

          return (
            <Box flexDirection="row">
              <Box width={item.indent + marker.length + 1} flexShrink={0}>
                <Text>{`${' '.repeat(item.indent)}${marker}`}</Text>
              </Box>
              <Box flexGrow={1} flexShrink={1}>
                <Text wrap="wrap">
                  {item.label !== undefined && (
                    <Text color={colors.listLabel} weight="bold">
                      {`${item.label} `}
                    </Text>
                  )}
                  {styled(inlineRuns(item.text))}
                </Text>
              </Box>
            </Box>
          )
        })}
      </Box>
    )

    return (
      <Box flexDirection="row" marginTop={1}>
        <Box width={GUTTER} flexShrink={0}>
          <Text>{e.props.isFirstOfReply ? '⏺' : ' '}</Text>
        </Box>
        <Box flexDirection="column" rowGap={1} flexGrow={1} flexShrink={1}>
          {blocks.map((block, index) => {
            switch (block.kind) {
              case 'heading':
                return heading(block)
              case 'table':
                return table(block)
              case 'code':
                return code(block, index)
              case 'callout':
                return callout(block)
              case 'list':
                return list(block)
              default:
                return <Markdown text={block.text} />
            }
          })}
        </Box>
      </Box>
    )
  })
}
