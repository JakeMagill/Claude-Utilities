import type { Register } from 'claude-code'

// Rows the person wrote: typed at the terminal, or sent from a phone or the web.
// Notifications, peer messages and the rest keep the engine's own drawing.
const OWN_ORIGINS = new Set(['composer', 'bridge'])

// Border (2) plus horizontal padding (2).
const CHROME = 4
const MIN_WIDTH = 12
const MAX_SHARE = 0.7
const FALLBACK_COLUMNS = 80

export const bubbleWidth = (text: string, columns: number): number => {
  const longest = Math.max(...text.split('\n').map(line => line.length))
  const cap = Math.max(MIN_WIDTH, Math.floor(columns * MAX_SHARE))

  return Math.min(Math.max(longest + CHROME, MIN_WIDTH), cap)
}

export const register: Register = on => {
  on('ui.render', { component: 'UserMessage' }, ($, e, next) => {
    if (!OWN_ORIGINS.has(e.props.origin.kind)) {
      return next(e)
    }

    const { Box, Text } = $.ui.resolve(e)
    const columns = e.viewport?.columns ?? FALLBACK_COLUMNS

    return (
      <Box width="100%" flexDirection="column" alignItems="flex-end" marginY={1}>
        <Text dimColor>You</Text>
        <Box
          width={bubbleWidth(e.props.text, columns)}
          borderStyle="round"
          borderColor="suggestion"
          paddingX={1}
        >
          <Text wrap="wrap">{e.props.text}</Text>
        </Box>
      </Box>
    )
  })
}
