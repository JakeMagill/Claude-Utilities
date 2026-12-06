/** Where a loop file lives: this project's `.claude/loops`, or your own `~/.claude/loops`. */
export type LoopScope = 'project' | 'user'

/** One loop, read from a `.claude/loops/<id>.md` file. */
export type LoopDef = {
  id: string
  file: string
  scope: LoopScope
  name: string
  description: string
  /** Milliseconds to wait between one run ending and the next starting. */
  everyMs: number
  /** The most runs before the loop stops by itself. */
  times: number
  /** A clock time to stop at, as written: `17:30`, `5pm`, `5:30pm`. */
  until?: string
  /** How long after Start to stop, in milliseconds. */
  forMs?: number
  /** In plain words, what a run should flag to you: "a pull request is waiting for my review". */
  attention?: string
  agent?: string
  model?: string
  prompt: string
}

export type LoopStatus = 'running' | 'waiting' | 'done' | 'stopped' | 'failed'

/** Where one started loop stands. */
export type LoopRun = {
  loopId: string
  status: LoopStatus
  /** The run in progress, or the last one, counted from 1. */
  iteration: number
  times: number
  agentId?: string
  /** When the loop stops starting runs, from `until` or `for`; absent: no end time. */
  endsAt?: number
  /** When the next run starts, while `waiting`. */
  nextAt?: number
  lastReport?: string
  /** What a run flagged for you, until you dismiss it. */
  attention?: string
  note?: string
}

declare module 'claude-code' {
  interface PluginState {
    'loop-runner': {
      loops: Shaped<LoopDef[]>
      runs: Shaped<Record<string, LoopRun>>
      /** The last thing a button did, or why it failed, shown at the top of the pane. */
      notice: { text: string; isError: boolean } | null
    }
  }
}
