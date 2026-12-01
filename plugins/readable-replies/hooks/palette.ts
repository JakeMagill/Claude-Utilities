import type { Color } from 'claude-code'

import type { ThemeMode, ReplyPalette } from '../types'
import type { Tone } from './parse'

export type Palette = {
  // Level 1, level 2, and level 3 and lower.
  headings: readonly [Color, Color, Color]
  tableHeader: Color
  tableHeaderBackground: Color
  tableHeaderRule: Color
  tableRule: Color
  code: Color
  codeFrame: Color
  listLabel: Color
  callouts: Record<Tone, Color>
}

// A name such as 'claude' is a theme key and follows the terminal theme. A hex
// value is fixed, so each set gives one for light themes and one for dark.
export const PALETTES: Record<ReplyPalette, Record<ThemeMode, Palette>> = {
  standard: {
    light: {
      headings: ['claude', 'suggestion', 'merged'],
      tableHeader: 'suggestion',
      tableHeaderBackground: '#e3eefb',
      tableHeaderRule: '#8fb8e8',
      tableRule: 'subtle',
      code: 'permission',
      codeFrame: 'subtle',
      listLabel: '#0b6e99',
      callouts: { note: 'suggestion', tip: 'success', warning: 'warning' },
    },
    dark: {
      headings: ['claude', 'suggestion', 'merged'],
      tableHeader: 'suggestion',
      tableHeaderBackground: '#1b2c44',
      tableHeaderRule: '#3d6699',
      tableRule: 'subtle',
      code: 'permission',
      codeFrame: 'subtle',
      listLabel: '#6cc4e8',
      callouts: { note: 'suggestion', tip: 'success', warning: 'warning' },
    },
  },
  vivid: {
    light: {
      headings: ['#c2410c', '#1d4ed8', '#7e22ce'],
      tableHeader: '#1d4ed8',
      tableHeaderBackground: '#dbeafe',
      tableHeaderRule: '#60a5fa',
      tableRule: '#cbd5e1',
      code: '#be185d',
      codeFrame: '#94a3b8',
      listLabel: '#0f766e',
      callouts: { note: '#1d4ed8', tip: '#15803d', warning: '#b45309' },
    },
    dark: {
      headings: ['#fb923c', '#60a5fa', '#c084fc'],
      tableHeader: '#93c5fd',
      tableHeaderBackground: '#1e3a5f',
      tableHeaderRule: '#3b82f6',
      tableRule: '#475569',
      code: '#f9a8d4',
      codeFrame: '#64748b',
      listLabel: '#5eead4',
      callouts: { note: '#60a5fa', tip: '#4ade80', warning: '#fbbf24' },
    },
  },
  muted: {
    light: {
      headings: ['#7c4a2d', '#3b5b7c', '#5f5273'],
      tableHeader: '#3b5b7c',
      tableHeaderBackground: '#eef1f4',
      tableHeaderRule: '#b4c2d0',
      tableRule: 'subtle',
      code: '#5f5273',
      codeFrame: 'subtle',
      listLabel: '#3f6b63',
      callouts: { note: '#3b5b7c', tip: '#4a6b3f', warning: '#8a6420' },
    },
    dark: {
      headings: ['#d9a98a', '#9db8d4', '#b9aed0'],
      tableHeader: '#9db8d4',
      tableHeaderBackground: '#232a33',
      tableHeaderRule: '#4d6278',
      tableRule: 'subtle',
      code: '#b9aed0',
      codeFrame: 'subtle',
      listLabel: '#9cc7bd',
      callouts: { note: '#9db8d4', tip: '#a3c495', warning: '#d6b36a' },
    },
  },
}

export const PALETTE_NAMES = Object.keys(PALETTES) as ReplyPalette[]

// The `theme` setting's value names its kind: `dark`, `light-daltonized`,
// `dark-ansi`. Any value that does not say dark is read as light.
export const modeOf = (theme: unknown): ThemeMode => (typeof theme === 'string' && theme.includes('dark') ? 'dark' : 'light')
