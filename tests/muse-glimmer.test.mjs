import test from 'node:test'
import assert from 'node:assert/strict'
import { isMuseGlimmerModel, planChatVision } from '../desktop/chat-vision.mjs'
import { probeConnection } from '../desktop/probe.mjs'

// Muse Glimmerは、操作の前に「メールを開きます。」のような一言を付けることが多い。
// 一言は本文に、操作は道具の呼び出しに分けて受け取り、本文に混ざった命令は実行しない。
const model = 'meta-models/Muse-Glimmer-1.5-30B-NVFP4'
const provider = { chatUrl: 'http://127.0.0.1:3400/v1/chat/completions', model, chatKey: 'private' }
const image = 'data:image/jpeg;base64,AAAA'
const click = { name: 'click', x: 291, y: 283 }
const plan = JSON.stringify({ actions: [click] })
const call = (args = plan, name = 'act') => ({ id: 'call-1', type: 'function', function: { name, arguments: args } })
const reply = (message, finish_reason = 'tool_calls') =>
  Response.json({ choices: [{ index: 0, message: { role: 'assistant', content: null, ...message }, finish_reason }] })
const task = (extra) => ({ goal: '倉庫からのメールを開いて', rounds: 1, history: [], config: { desktop: true, speed: 'fast' }, ...extra })

async function run(answer, { to = provider, ...extra } = {}) {
  const bodies = []
  const actions = await planChatVision(to, task(extra), image, undefined, async (_url, init) => {
    bodies.push(JSON.parse(init.body))
    return typeof answer === 'function' ? answer(bodies.length) : answer
  })
  return { actions, bodies }
}

test('Muse Glimmer is recognised with or without an owner, a version and a tag', () => {
  for (const name of [model, 'muse-glimmer-30b', 'Muse-Glimmer-1.5-30B', 'muse_glimmer', 'muse-glimmer:30b', ' muse-glimmer '])
    assert.equal(isMuseGlimmerModel(name), true, name)
  for (const name of ['muse-spark', 'qwen2.5vl', 'my-muse-glimmers', 'not-muse-glimmer', '', undefined])
    assert.equal(isMuseGlimmerModel(name), false, String(name))
})

test('Muse Glimmer answers through one tool call with light thinking', async () => {
  const { bodies } = await run(reply({ tool_calls: [call()] }), { onStreamAction() {} })
  const [body] = bodies
  assert.equal(body.reasoning_effort, 'low')
  assert.equal(body.tool_choice, 'required')
  assert.deepEqual(body.tools.map((t) => t.function.name), ['act'])
  assert.equal(body.stream, undefined)
})

// 浅く考えると、下書きの破棄や公開で確認の理由が抜けやすい。道具の説明でも同じ決まりを示す。
test('light thinking is still told when to ask the person first', async () => {
  const { bodies } = await run(reply({ tool_calls: [call()] }))
  const { review } = bodies[0].tools[0].function.parameters.properties.actions.items.properties
  for (const word of ['destructive', 'payment', 'permission', 'discarding a draft', 'publishing', 'Omit it for every other action'])
    assert.match(review.description, new RegExp(word))
  const risky = { name: 'click', x: 920, y: 578, review: '下書きを破棄しますか？' }
  const { actions } = await run(reply({ tool_calls: [call(JSON.stringify({ actions: [risky] }))] }))
  assert.deepEqual(actions, [risky])
})

test('a sentence beside the tool call does not block the action', async () => {
  for (const finish of ['tool_calls', 'stop']) {
    const { actions } = await run(reply({ content: '倉庫からのメールを開きます。', tool_calls: [call()] }, finish))
    assert.deepEqual(actions, [click])
  }
})

test('a command written inside a sentence is never run', async () => {
  await assert.rejects(run(reply({ content: 'この例は実行しないでください。' + plan }, 'stop')))
})

test('an ambiguous or unknown tool call is never run', async () => {
  await assert.rejects(run(reply({ tool_calls: [call(), call()] })))
  await assert.rejects(run(reply({ tool_calls: [call(plan, 'shell')] })))
  await assert.rejects(run(reply({ content: plan, tool_calls: [call(), call()] }, 'stop')))
  await assert.rejects(run(reply({ tool_calls: [call('{"actions":[')] })))
})

test('a server without tool calls is asked again in plain JSON', async () => {
  const { actions, bodies } = await run((n) => n === 1
    ? Response.json({ error: { message: 'tool choice requires --tool-call-parser to be set' } }, { status: 400 })
    : reply({ content: plan }, 'stop'))
  assert.deepEqual(actions, [click])
  assert.equal(bodies.length, 2)
  assert.equal(bodies[1].tools, undefined)
  assert.equal(bodies[1].tool_choice, undefined)
})

test('a server that keeps refusing is not asked forever', async () => {
  let n = 0
  await assert.rejects(run(() => (n++, Response.json({ error: { message: 'bad request' } }, { status: 400 }))))
  assert.ok(n <= 3, String(n))
})

test('other models keep their request and still cannot answer with a tool call', async () => {
  const to = { ...provider, model: 'qwen2.5vl' }
  const { bodies } = await run(reply({ content: plan }, 'stop'), { to, config: { desktop: true } })
  assert.equal(bodies[0].tools, undefined)
  assert.equal(bodies[0].reasoning_effort, undefined)
  await assert.rejects(run(reply({ tool_calls: [call()] }), { to, config: { desktop: true } }))
  const both = await run(reply({ content: plan, tool_calls: [call('{}')] }, 'stop'), { to, config: { desktop: true } })
  assert.deepEqual(both.actions, [click])
})

test('the connection check asks Muse Glimmer the same way as a real task', async () => {
  const draft = { provider: 'proxy', protocol: 'chat', baseUrl: 'http://127.0.0.1:3400/v1', token: 'private', model, persist: false }
  const done = JSON.stringify({ actions: [{ name: 'done', text: 'blue' }] })
  let body
  const send = async (_url, init) => {
    body = JSON.parse(init.body)
    return reply({ content: '四角の色を答えます。', tool_calls: [call(done)] })
  }
  assert.equal(await probeConnection(draft, { send }), 'vision')
  assert.equal(body.tool_choice, 'required')
  assert.equal(body.reasoning_effort, 'low')
})

test('the connection check still works on a server without tool calls', async () => {
  const draft = { provider: 'proxy', protocol: 'chat', baseUrl: 'http://127.0.0.1:3400/v1', token: 'private', model, persist: false }
  const send = async (_url, init) => JSON.parse(init.body).tools
    ? Response.json({ error: { message: 'tool choice is not available' } }, { status: 400 })
    : reply({ content: JSON.stringify({ actions: [{ name: 'done', text: 'blue' }] }) }, 'stop')
  assert.equal(await probeConnection(draft, { send }), 'vision')
})

test('the connection check refuses what a real task would refuse', async () => {
  const draft = { provider: 'proxy', protocol: 'chat', baseUrl: 'http://127.0.0.1:3400/v1', token: 'private', model, persist: false }
  const done = JSON.stringify({ actions: [{ name: 'done', text: 'blue' }] })
  const send = async () => reply({ content: done, tool_calls: [call(done), call(done)] }, 'stop')
  assert.equal(await probeConnection(draft, { send }), 'actionFormat')
})
