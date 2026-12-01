export type ReplyPalette = 'standard' | 'vivid' | 'muted'

export type ReplySettings = {
  /** False leaves every row to the engine's own drawing. */
  isOn: boolean
  palette: ReplyPalette
  /** True draws each tool call's row as one dim line. */
  isToolsQuiet: boolean
}

/** Whether the terminal theme is a light or a dark one. */
export type ThemeMode = 'light' | 'dark'

declare module 'claude-code' {
  interface PluginState {
    'readable-replies': { settings: Shaped<ReplySettings>; mode: Shaped<ThemeMode> }
  }
}
