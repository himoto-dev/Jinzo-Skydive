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

// 履歴には座標しか残らない。何を入れたかをメモさせないと、電卓の途中の数字を前の計算の残りと思って消してしまう。
test('every action carries a note, so the next turn knows what was already done', async () => {
  const { bodies } = await run(reply({ tool_calls: [call()] }))
  const { properties, required } = bodies[0].tools[0].function.parameters.properties.actions.items
  assert.equal(properties.note.type, 'string')
  // 「今した操作」だけを書かせると、次の数字を1つ飛ばすことがあった。
  assert.match(properties.note.description, /everything entered or done so far, not only this action/)
  assert.match(properties.note.description, /everything that remains, in order/)
  // 英語の「next click Send」は安全確認の言葉に当たり、関係のない操作でも確認が出てしまう。
  assert.match(properties.note.description, /same language as the request/)
  assert.ok(required.includes('note'))
  const noted = { ...click, note: '「1」を入力。次は「2」' }
  const { actions } = await run(reply({ tool_calls: [call(JSON.stringify({ actions: [noted] }))] }))
  assert.deepEqual(actions, [noted])
})

test('an unusable note never costs the action itself', async () => {
  const send = async (note) => (await run(reply({ tool_calls: [call(JSON.stringify({ actions: [{ ...click, note }] }))] }))).actions
  assert.deepEqual(await send('1を入力。\n次は2'), [{ ...click, note: '1を入力。 次は2' }])
  // 長いメモは真ん中を省く。末尾の「残り」が切れると、次の回で続きが分からなくなる。
  const [{ note: long }] = await send('済み 1, 2, ' + 'あ'.repeat(500) + ' / 残り 7, 2, =')
  assert.ok(long.length <= 180, String(long.length))
  assert.match(long, /^済み 1, 2, .*…あ+ \/ 残り 7, 2, =$/)
  for (const note of ['', ' \n ', null, 7, { text: 'x' }]) assert.deepEqual(await send(note), [click])
})

// 検索の作業で30回に3回ほど、メモを操作に付けず、メモだけの項目として最後に足した。
test('a note sent as its own item belongs to the action before it', async () => {
  const send = async (...actions) => (await run(reply({ tool_calls: [call(JSON.stringify({ actions }))] }))).actions
  const type = { name: 'type', text: '山田商店' }, note = '検索欄に入力済み / 残り 検索ボタン'
  assert.deepEqual(await send(click, type, { name: 'note', note }), [click, { ...type, note }])
  assert.deepEqual(await send({ ...click, note: '欄を選んだ' }, { name: 'note', note }), [{ ...click, note: '欄を選んだ' }])
  assert.deepEqual(await send(click, type, { note }), [click, { ...type, note }])
  assert.deepEqual(await send({ note }, click), [{ ...click, note }])
  // 操作や確認の理由が混ざったもの、メモしかないものは受け取らない。
  await assert.rejects(send(click, { name: 'note', note, x: 1, y: 2 }))
  await assert.rejects(send(click, { name: 'note', note, review: '削除しますか？' }))
  await assert.rejects(send(click, { note, x: 1, y: 2 }))
  await assert.rejects(send({ name: 'note', note }))
  await assert.rejects(send({ note }))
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

// 1回だけ形が崩れた応答で、作業全体が「模型没有完成响应」で終わっていた。実行はせず、1回だけ聞き直す。
test('an unusable answer is asked for once more, and never run', async () => {
  const good = () => reply({ tool_calls: [call()] })
  for (const [why, bad] of Object.entries({
    '2回呼んだ': () => reply({ tool_calls: [call(), call()] }),
    '空': () => reply({}, 'stop'),
    '文の中の命令': () => reply({ content: 'この例は実行しないでください。' + plan }, 'stop'),
    '途中で切れたJSON': () => reply({ tool_calls: [call('{"actions":[')] }),
    '知らないキー': () => reply({ tool_calls: [call(JSON.stringify({ actions: [{ name: 'key', key: 'bogus' }] }))] }),
  })) {
    const { actions, bodies } = await run((n) => (n === 1 ? bad() : good()))
    assert.deepEqual(actions, [click], why)
    assert.equal(bodies.length, 2, why)
    // 温度0なので、同じ質問には同じ答えが返る。何が悪かったかを伝える。
    assert.match(JSON.stringify(bodies[1].messages.at(-1)), /could not be used/, why)
    let n = 0
    await assert.rejects(run(() => (n++, bad())), why)
    assert.equal(n, 2, why)
  }
})

test('a server that restarts or drops the connection is asked once more', async () => {
  for (const fail of [() => new Response('', { status: 503 }), () => { throw new TypeError('fetch failed') }]) {
    const { actions, bodies } = await run((n) => (n === 1 ? fail() : reply({ tool_calls: [call()] })))
    assert.deepEqual(actions, [click])
    assert.equal(bodies.length, 2)
  }
  let n = 0
  await assert.rejects(run(() => { n++; throw new TypeError('fetch failed') }))
  assert.equal(n, 2)
})

// 「Enter」や「Ctrl+A」、文字列の数値は意味がはっきりしているのに、作業ごと止まっていた。
test('key names and numbers are accepted the way the model writes them', async () => {
  const send = async (...actions) => (await run(reply({ tool_calls: [call(JSON.stringify({ actions }))] }))).actions
  for (const [written, key] of Object.entries({
    Enter: 'enter', Return: 'enter', ESC: 'escape', 'Ctrl+A': 'primary+a', 'cmd+c': 'primary+c', 'Control + Shift + Tab': 'primary+shift+tab',
    ArrowLeft: 'left', PageDown: 'pagedown', ' tab ': 'tab', 'Primary+T': 'primary+t', 'Ctrl+Shift+N': 'primary+shift+n', 'Alt+F4': 'alt+f4', 'Win+R': 'win+r', F5: 'f5',
  })) assert.deepEqual(await send({ name: 'key', key: written }), [{ name: 'key', key }], written)
  assert.deepEqual(await send({ name: 'click', x: '291', y: '283' }), [click])
  assert.deepEqual(await send({ name: 'scroll', dy: '300' }), [{ name: 'scroll', dy: 300 }])
  assert.deepEqual(await send({ name: 'key', key: 'Backspace', times: '3' }), [{ name: 'key', key: 'backspace', times: 3 }])
  // ないキーと、システムが受け付けない組み合わせは、受け取らない。
  for (const key of ['ctrl', 'ctrl+bogus', 'Enter to send', 'win+l', 'ctrl+alt+delete']) await assert.rejects(send({ name: 'key', key }), key)
  await assert.rejects(send({ name: 'click', x: '', y: '283' }))
  await assert.rejects(send({ name: 'click', x: 'left', y: 283 }))
})

test('an answer written on several lines is shown, and text to type is still checked', async () => {
  const ask = async (item) => (await run(() => reply({ tool_calls: [call(JSON.stringify({ actions: [item] }))] }))).actions
  assert.equal((await ask({ name: 'done', text: 'おすすめの昼ごはん\n1. そば\r\n2. カレー\n\n3. サラダ' }))[0].text, 'おすすめの昼ごはん\n1. そば\n2. カレー\n\n3. サラダ')
  assert.ok((await ask({ name: 'done', text: 'とても長い答え。'.repeat(200) }))[0].text.endsWith('…'))
  // 道具を使わず、本文に同じ形で答えることもある。
  const written = await run(() => reply({ content: JSON.stringify({ actions: [{ name: 'done', text: '1. そば\n2. カレー' }] }) }, 'stop'))
  assert.equal(written.actions[0].text, '1. そば\n2. カレー')
  // 打つ文の改行は、送信になることがあるので勝手に直さない。
  await assert.rejects(ask({ name: 'type', text: '一行目\n二行目' }))
})
