# message-bubbles

Draws your own prompts in the Claude Code transcript as right-aligned bubbles with a "You" label, in the way a messaging app shows sent messages.

The bubble is as wide as the longest line of the prompt, up to 70% of the width of the transcript. Longer lines wrap inside the bubble.

Only prompts you typed, or sent from a phone or the web, are drawn as bubbles. Task notifications, messages from other agents and all other rows keep the standard drawing.

## Install

```
/plugin marketplace add JakeMagill/plugin-marketplace
/plugin install message-bubbles@curtis-plugin-marketplace
```

## Development

```
claude plugin validate plugins/message-bubbles
claude plugin test plugins/message-bubbles
```
