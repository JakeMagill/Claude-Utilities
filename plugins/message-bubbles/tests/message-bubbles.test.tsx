import { expect, test } from 'claude-code/testing'

const row = (kind: string, text: string) => ({
  plugin: 'message-bubbles',
  component: 'UserMessage',
  requestId: `msg-${kind}`,
  props: { text, origin: { kind }, isExpanded: true },
}) as const

for (const surface of ['terminal', 'desktop'] as const) {
  test(`a typed prompt is drawn as a labelled bubble on ${surface}`, async ($, on) => {
    on('ui.render', () => ({ type: 'Text', props: {}, children: ['engine row'] }) as never)
    const ui = await $.ui.mount({ ...row('composer', 'Chart the P99 values'), surface } as never)
    expect(await ui.find({ type: 'Text', text: 'You' })).toBeTruthy()
    expect(await ui.find({ type: 'Text', text: /Chart the P99 values/ })).toBeTruthy()
    expect(await ui.find({ type: 'Text', text: 'engine row' })).toBeFalsy()
    await ui.unmount()
  })

  test(`a task notification keeps the engine's row on ${surface}`, async ($, on) => {
    on('ui.render', () => ({ type: 'Text', props: {}, children: ['engine row'] }) as never)
    const ui = await $.ui.mount({ ...row('task-notification', 'Agent finished'), surface } as never)
    expect(await ui.find({ type: 'Text', text: 'engine row' })).toBeTruthy()
    expect(await ui.find({ type: 'Text', text: 'You' })).toBeFalsy()
    await ui.unmount()
  })
}
