# loop-runner

Adds a **Loops** pane beside the chat. A loop is a prompt kept in a markdown file in your project. Press **Start** and the plugin runs the prompt as a background agent. When the agent finishes, the plugin waits, then starts a fresh agent with the last report. It stops when the agent says there is nothing left to do, when it has run the set number of times, or when you press **Stop**.

Each run is an ordinary background agent, so it shows in the agent list under the prompt and you can open or stop it there.

## Defining a loop

Put one markdown file per loop in either folder:

| Folder | Use it for |
| --- | --- |
| `.claude/loops/` in your project | Loops for that project only |
| `~/.claude/loops/` in your home folder | Your own loops, listed in every project |

Whichever folder it comes from, a loop always runs against the project you have open. When both folders hold a file with the same name, the project's one is used.

```markdown
---
name: Fix failing tests
description: Fixes one failing test per run
every: 5m        # wait between runs: 30s, 5m, 2h (a bare number means minutes). Default: none
times: 10        # most runs before it stops by itself. Default: 5
until: 17:30     # optional: stop at this time of day (17:30 or 5:30pm); tomorrow if already past
for: 2h          # optional: stop this long after you press Start
attention: a test is still failing after the fix   # optional: when to flag it to you
agent: general-purpose   # optional: which agent type runs it
model: sonnet            # optional: which model
---
Run the test suite. Pick one failing test, find the cause and fix it.
```

Everything below the frontmatter is the prompt. Each run is also told which run it is, gets the previous run's report, and is asked to end with the line `LOOP DONE` when nothing is left to do.

A loop stops at whichever comes first: its `times`, its `until` or `for`, or `LOOP DONE`. At the end time a run that is already going finishes normally, and no new run starts after it.

## Getting flagged

Give a loop an `attention` line saying, in plain words, what you want to hear about. Each run is told to add a line `LOOP ATTENTION: <what it found>` to its report when it finds that. The loop then:

- shows `!` in the strip and a toast with what was found,
- keeps running on its schedule,
- keeps the `!` until you press **Got it** in the pane (or start the loop again).

For example, `~/.claude/loops/pr-reviews.md`:

```markdown
---
name: PR reviews
every: 15m
times: 40
until: 18:00
attention: a pull request is waiting for my review
---
Use `gh search prs --review-requested=@me --state=open` to list pull requests waiting for my review.
Report each one's number, title and repository. Say which ones are new since the previous report.
```

## Using it

Once a loop has started, a small strip above the prompt shows one symbol per loop, so you can close the pane and still keep an eye on them:

| Symbol | Meaning |
| --- | --- |
| `●` | Running |
| `◌` | Waiting for its next run |
| `✓` | Done |
| `!` | Needs attention: a run found what its `attention` line describes |
| `✗` | A run failed |
| `■` | Stopped |

Hover a symbol to see the loop's name and status, and click it (or `Loops`) to open the pane again. On the desktop app, a minimized Loops pane shows the same symbols.


| | |
| --- | --- |
| `/loops` | Open the Loops pane |
| `/loops start <name>` | Start the loop in `<name>.md`, from either folder |
| `/loops stop <name>` | Stop it. A run already in progress finishes, and no new run starts |

In the pane: **Start** / **Stop** for each loop, **View agent** to open the transcript of the run in progress, and **Refresh** after you add or edit a file. A file is read again before each run, so you can change it while the loop runs.

If you have no loops yet, the pane offers to create an example.
