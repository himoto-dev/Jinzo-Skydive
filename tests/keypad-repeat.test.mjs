// 画面がちゃんと変わっているのに「同じ操作のくり返し」と間違えて止めないこと。
import test from 'node:test'
import assert from 'node:assert/strict'
import { Session } from '../src/session.mjs'

const at = (x, y = 500, extra = {}) => ({ name: 'click', x, y, ...extra })
const key5 = at(200), key1 = at(500), plus = at(800)
const done = { name: 'done', text: '515' }

// 計画のたびに次の操作を1つ返す。画面は、操作するたびに違う絵になる。
function run(steps, { frames = (n) => 'frame' + n, ...config } = {}) {
  const actions = [], rejected = []
  let n = 0, i = 0
  const session = new Session({
    perform: (a) => { actions.push(a); n++ },
    focusToken: () => 1,
    plan: (task) => {
      if (task.validationFeedback) rejected.push(task.validationFeedback.rejectedAction)
      task.observe({ hash: frames(n) })
      return [steps[i++] ?? done]
    },
  }, () => {})
  session.config = { ...session.config, mode: 'vision', desktop: true, askPolicy: 'turbo', quick: false, ...config }
  return { session, actions, rejected }
}

test('間に別のボタンをはさんだ同じボタンは、くり返しではない', async () => {
  const { session, actions, rejected } = run([key5, key1, key5, plus, key5, key1, key5])
  await session.submit('515 + 515 を入力して')
  assert.deepEqual(rejected, [])
  assert.equal(actions.length, 7)
  assert.equal(session.state.phase, 'done')
})

test('画面が変わらない押し直しと、間をあけない押し直しは今までどおり確かめる', async () => {
  const still = run([key5, key1, key5], { frames: () => 'same' })
  await still.session.submit('ボタンを押して')
  assert.ok(still.rejected.length || still.session.state.phase !== 'done')
  const twice = run([key5, key5])
  await twice.session.submit('ボタンを押して')
  assert.equal(twice.rejected.length, 1)
})

test('読み込みを待つ間は、何度か待っても終わらせない', async () => {
  const wait = (ms) => ({ name: 'wait', ms })
  const { session, rejected } = run([key5, wait(50), wait(60), wait(50), wait(60), wait(50), key1])
  await session.submit('開いたら押して')
  assert.deepEqual(rejected, [])
  assert.equal(session.state.phase, 'done')
})

test('待つだけで進まない作業は、いつまでも続けない', async () => {
  const { session, actions } = run(Array.from({ length: 40 }, () => ({ name: 'wait', ms: 50 })), { frames: () => 'same' })
  await session.submit('開いたら押して')
  assert.notEqual(session.state.phase, 'done')
  assert.ok(actions.length < 12)
})
