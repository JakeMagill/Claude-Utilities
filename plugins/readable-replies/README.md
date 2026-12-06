# readable-replies

Draws parts of Claude's replies with colour, weight and aligned columns in the Claude Code terminal. The desktop and mobile apps are unchanged.

## What it draws

| Element | Drawing |
| --- | --- |
| Level 1 heading | Bold and coloured, with a rule under it |
| Level 2 heading | Bold, coloured and underlined |
| Level 3 and lower headings | Bold and coloured |
| Table | A tinted header row with a rule under it, aligned columns and wrapped cells |
| Code block | A border, with the language name and a Copy button at the top right |
| Callout | A quote that starts with Note, Tip, Warning or a similar word gets a coloured frame and label |
| List label | A bold label ending in a colon at the start of a list item is coloured |
| Tool call | A finished call is one dim line |

Paragraphs, plain lists, ordinary quotes and replies with none of these elements keep the standard drawing. So do lists that contain links or code blocks, and tables too wide for the terminal.

## Copying a code block

Each code block has a Copy button at its top right. A click on it puts the block's source on the clipboard, without the border or the language name. A notice says whether the copy worked.

## Install

```
/plugin marketplace add JakeMagill/plugin-marketplace
/plugin install readable-replies@curtis-plugin-marketplace
```

## Settings

The `/readable` command shows and changes the settings. They are kept between sessions.

```
/readable                  show the current settings
/readable off              return to the standard drawing
/readable on
/readable colours vivid    choices: standard, vivid, muted
/readable tools normal     standard tool rows
/readable tools quiet      one dim line for each finished tool call
```

## Colours

Each colour set has values for light and dark terminal themes. A theme name that contains "dark" selects the dark values. Any other theme selects the light values.

The colour sets are in `hooks/palette.ts`. A value is a theme key such as `suggestion`, which follows the terminal theme, or a fixed hex colour.

## Development

```
claude plugin validate plugins/readable-replies
claude plugin test plugins/readable-replies
```
