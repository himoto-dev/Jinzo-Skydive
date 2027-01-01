// Skydiveの入力欄に打っている間は、次の操作を待つこと。待たないと、選択が裏のアプリへ移り、
// 残りの文字とEnterがそのアプリ（Claudeなど）に入ってしまう。
import test from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { Session } from '../src/session.mjs'

const at = (x) => ({ name: 'click', x, y: 500 })
function run(steps, perform = () => {}) {
  const actions = [], phases = []
  let n = 0, i = 0
  const session = new Session({
    perform: async (a, _cfg, signal) => { actions.push(a.x ?? a.name); await perform(session, a, signal); n++ },
    focusToken: () => 1,
    plan: (task) => { task.observe({ hash: 'frame' + n }); return [steps[i++] ?? { name: 'done', text: 'おわり' }] },
  }, (s) => phases.push(s.phase))
  session.config = { ...session.config, mode: 'vision', desktop: true, askPolicy: 'turbo', quick: false }
  return { session, actions, phases }
}

test('打っている間は次の操作をせず、打ち終わったら続ける', { timeout: 8000 }, async () => {
  const { session, actions, phases } = run([at(100), at(400), at(700)], (s, a) => { if (a.x === 100) s.holdTyping(true) })
  const task = session.submit('3つのボタンを押して')
  await sleep(900)
  assert.deepEqual(actions, [100])
  assert.equal(phases.includes('paused'), false, '一時停止にはしない')
  session.holdTyping(false)
  await task
  assert.deepEqual(actions, [100, 400, 700])
  assert.equal(session.state.phase, 'done')
})

test('打ち始めたとき、もう始まっている操作は途中で切らない', { timeout: 8000 }, async () => {
  let cut = null
  const { session, actions } = run([at(100), at(400)], async (s, a, signal) => {
    if (a.x !== 100) return
    s.holdTyping(true)
    await sleep(60)
    cut = signal.aborted
    setTimeout(() => s.holdTyping(false), 50)
  })
  await session.submit('2つのボタンを押して')
  assert.equal(cut, false)
  assert.deepEqual(actions, [100, 400])
})

test('待っている間も、停止と新しい指示はすぐ効く', { timeout: 8000 }, async () => {
  const held = (s, a) => { if (a.x === 100) s.holdTyping(true) }
  const first = run([at(100), at(400)], held)
  const stopped = first.session.submit('ボタンを押して')
  await sleep(500)
  first.session.stop()
  await stopped
  assert.deepEqual(first.actions, [100])
  assert.equal(first.session.state.phase, 'idle')

  const next = run([at(100), at(400), at(700)], held)
  const old = next.session.submit('ボタンを押して')
  await sleep(500)
  // 打ち終わって送ると、画面が「待つ」を解く
  const sent = next.session.submit('やっぱり右のボタンを押して')
  next.session.holdTyping(false)
  await sent
  await old.catch(() => {})
  assert.ok(next.actions.length > 1)
  assert.equal(next.session.state.phase, 'done')
})

test('打っている途中で声の指示に入れ替わっても、打ち終わるまで待つ', { timeout: 8000 }, async () => {
  const { session, actions } = run([at(100), at(400), at(700)], (s, a) => { if (a.x === 100) s.holdTyping(true) })
  const old = session.submit('ボタンを押して')
  await sleep(500)
  session.stop()
  await old
  const spoken = session.submit('右のボタンを押して')
  await sleep(600)
  assert.deepEqual(actions, [100])
  session.holdTyping(false)
  await spoken
  // 2つ目の操作は、止めた作業のものなので実行しない
  assert.deepEqual(actions, [100, 700])
})
