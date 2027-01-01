// 途中で止めたり指示を足したりしても、作業が行き止まりにならないこと。
import test from 'node:test'
import assert from 'node:assert/strict'
import { Session } from '../src/session.mjs'
import { createTaskProgress } from '../src/task-progress.mjs'

const click = (x) => ({ name: 'click', x, y: 500 })
const done = { name: 'done', text: 'できました' }
const until = async (check) => {
  for (let i = 0; i < 200 && !check(); i++) await new Promise((r) => setTimeout(r, 5))
  assert.ok(check(), '時間切れ')
}

// perform は本物と同じく、操作を送ったあと画面が落ち着くまで少し待つ。
function setup(steps, { settle = true, ...config } = {}) {
  const actions = []
  let i = 0
  const session = new Session({
    focusToken: () => 'app',
    async perform(a, _cfg, signal, _focus, _press, _ax, _progress, landed) {
      actions.push(a)
      if (!settle) return
      landed?.()
      await new Promise((resolve, reject) => {
        if (actions.length > 1) return resolve()
        signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      })
    },
    plan(task) {
      task.observe({ hash: 'f' + actions.length })
      return [steps[i++] ?? done]
    },
  }, () => {}, { revisionWaitMs: 200 })
  session.config = { ...session.config, mode: 'vision', desktop: true, askPolicy: 'turbo', quick: false, reviseGoal: true, ...config }
  return { session, actions }
}

test('押したあとの待ち時間に一時停止しても、そのまま再開できる', async () => {
  const { session, actions } = setup([click(200), click(500)])
  const work = session.submit('順に押して')
  await until(() => actions.length === 1)
  session.takeOver()
  await work
  assert.equal(session.state.phase, 'paused')
  assert.deepEqual(session.task.history.map((a) => a.x), [200])
  await session.resume()
  assert.equal(session.state.phase, 'done')
  assert.deepEqual(actions.map((a) => a.x), [200, 500])
})

test('押したあとの待ち時間に指示を足しても、続きから進む', async () => {
  const { session, actions } = setup([click(200), click(500)])
  const work = session.submit('順に押して')
  await until(() => actions.length === 1)
  await session.submit('訂正：最後に保存も押して')
  await work
  assert.equal(session.state.phase, 'done')
  assert.deepEqual(actions.map((a) => a.x), [200, 500])
})

test('送り終えたか分からない操作は、今までどおり確かめずに再開しない', async () => {
  const { session, actions } = setup([click(200), click(500)])
  session.host.perform = async (a, _cfg, signal) => {
    actions.push(a)
    await new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }))
  }
  const work = session.submit('順に押して')
  await until(() => actions.length === 1)
  session.takeOver()
  await work
  await session.resume()
  assert.equal(session.state.phase, 'paused')
  assert.equal(actions.length, 1)
})

test('行き詰まって止まったあとに再開したら、数え直す', () => {
  const progress = createTaskProgress({ readOnlyLimit: 3 })
  progress.recordObservation({ focus: 'app', frameHash: 'f', visibleChanged: false })
  const look = { name: 'move', x: 1, y: 1 }
  const states = Array.from({ length: 4 }, () => progress.evaluateProposal([look], { focus: 'app' }).status)
  assert.deepEqual(states, ['ok', 'ok', 'suggest', 'pause'])
  progress.resumed()
  assert.equal(progress.evaluateProposal([look], { focus: 'app' }).status, 'ok')
})

test('指示を足しても、機密の下書きを送る前の確認は消えない', async () => {
  const { session } = setup([], { settle: false })
  let draft
  session.host.plan = (task) => {
    task.observe({ hash: 'f' + task.history.length })
    if (!task.history.length) return [{ name: 'type', text: 'password: hunter2-XYZ' }]
    draft = { sensitive: session.task.sensitiveDraft, multiline: session.task.multilineDraft }
    return new Promise(() => {})
  }
  session.publish = (state) => {
    if (state.phase === 'review') queueMicrotask(() => session.review(state.id, true))
  }
  void session.submit('入力して')
  await until(() => draft)
  assert.equal(draft.sensitive, true)
  draft = null
  void session.submit('訂正：件名も入れて')
  await until(() => draft)
  assert.equal(draft.sensitive, true)
  session.stop()
})
