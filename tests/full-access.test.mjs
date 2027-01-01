// 「フルアクセス」は、どの操作の前にも確認しない。ほかのモードの判定は変えない。
import test from 'node:test'
import assert from 'node:assert/strict'
import { Session } from '../src/session.mjs'
import { evaluateApproval, resolveAskPolicy } from '../src/safety-floor.mjs'
import { executionSettings } from '../desktop/native-route.mjs'
import { applyControlCapabilitiesToSettings } from '../desktop/control.mjs'
import { loadConfig } from '../desktop/config.mjs'
import { preferredSafetyMode, safetyModeIconName, SAFETY_MODES, saveSafetyMode } from '../ui/launch.mjs'

const done = { name: 'done', text: '終わりました' }
const full = { desktop: true, mode: 'vision', brain: 'single', askPolicy: 'full', turboAutoSend: false, countdown: false, quick: false }
const send = { name: 'click', x: 960, y: 950, messageReview: { recipient: '田中', text: '了解です' } }

// 「自動で実行」なら確認が出る操作
const guarded = [
  ['Enter', { name: 'key', key: 'enter' }],
  ['Delete', { name: 'key', key: 'delete' }],
  ['閉じる', { name: 'key', key: 'alt+f4' }],
  ['貼り付け', { name: 'key', key: 'primary+v' }],
  ['改行入りの入力', { name: 'type', text: '1行目\n2行目' }],
  ['送信', send],
  ['モデルが確認を求めた操作', { name: 'click', x: 500, y: 500, review: 'Delete permanently' }],
  ['支払い', { name: 'click', x: 500, y: 500, label: 'Pay now' }],
  ['ターミナルへの入力', { name: 'type', text: 'dir' }, { focusName: 'Terminal' }],
  ['パスワード欄', { name: 'type', text: 'abc' }, { sensitiveFocused: true }],
  ['保護された場所', { name: 'click', x: 10, y: 10 }, { protectedHit: true }],
  ['ワークフローの送信', send, { flow: true, workflow: true }],
  ['入力した命令', { name: 'click', x: 10, y: 10 }, { local: true, external: true }],
]

test('「自動で実行」で確認が出る操作も、フルアクセスなら確認しない', () => {
  for (const [name, a, ctx] of guarded) {
    const context = { focus: 'w1', ...ctx }
    assert.equal(evaluateApproval(a, { ...full, askPolicy: 'turbo' }, context).requiresReview, true, `自動で実行: ${name}`)
    const decision = evaluateApproval(a, full, context)
    assert.equal(decision.requiresReview, false, name)
    assert.equal(decision.autoAllowed, true, name)
    assert.equal(decision.policy, 'full', name)
  }
})

test('フルアクセスは操作できる状態のときだけ有効になり、案内のみと予行では使えない', () => {
  const config = loadConfig('/missing', { OPENAI_API_KEY: 'key-openai', SKYDIVE_MODEL: 'gpt-6.1-terra' })
  const settings = (extra) =>
    executionSettings({ desktop: true, mode: 'vision', modelSlot: 'primary', askPolicy: 'full', ...extra }, config)
  assert.equal(settings().askPolicy, 'full')
  assert.equal(settings().autoOrdinary, true)
  assert.equal(settings({ guide: true }).askPolicy, 'always')
  assert.equal(settings({ dryRun: true }).askPolicy, 'always')
  assert.equal(settings({ desktop: false }).askPolicy, 'always')
  for (const mode of ['guide-only', 'dry-run'])
    assert.equal(applyControlCapabilitiesToSettings(settings(), { mode }).askPolicy, 'always')
  // 何も選んでいないときに、フルアクセスになることはない
  assert.equal(settings({ askPolicy: undefined }).askPolicy, 'turbo')
  assert.equal(resolveAskPolicy({ turbo: true }, { canTurbo: true }), 'turbo')
})

function run(rounds, { host = {}, config = {}, options } = {}) {
  const actions = [], states = []
  const session = new Session({
    perform: (a) => { actions.push(a) },
    focusToken: () => 'w1',
    focusName: () => 'Notes',
    plan(task) {
      task.observe({ hash: 'frame-' + task.rounds })
      return typeof rounds === 'function' ? rounds(task.rounds) : rounds[task.rounds - 1] ?? [done]
    },
    ...host,
  }, (s) => states.push(s), options)
  session.config = { ...session.config, ...full, ...config }
  return { session, actions, asked: () => states.filter((s) => s.phase === 'review').length, states }
}

// 確認が出てしまったときに、テストが止まったままにならないようにする
async function finish(session, work) {
  const timer = setTimeout(() => session.stop(), 4000)
  await work
  clearTimeout(timer)
}

test('送信、削除、ターミナルへの入力まで、一度も止まらずに進む', async () => {
  const rounds = [
    [{ name: 'click', x: 520, y: 650 }, { name: 'type', text: '了解です' }],
    [send],
    [{ name: 'key', key: 'delete' }],
    [{ name: 'click', x: 300, y: 300, review: 'Delete permanently' }],
    [{ name: 'key', key: 'enter' }],
    [done],
  ]
  for (const app of ['Notes', 'Terminal']) {
    const { session, actions, asked } = run(rounds, { host: { focusName: () => app } })
    await finish(session, session.submit('返信して、古い下書きを消して'))
    assert.equal(session.state.phase, 'done', app)
    assert.equal(asked(), 0, app)
    assert.deepEqual(actions, rounds.slice(0, -1).flat(), app)
  }
})

test('スクロールの取り消しなど、画面から始めた操作でも確認しない。押す直前の照合は続ける', async () => {
  let checks = 0
  const { session, asked } = run([], { host: { perform: async (a, c, s, f, beforePress) => { await beforePress?.() } } })
  await finish(session, session.submitActions([{ name: 'click', x: 500, y: 500 }], '網目のクリック', { checkClick: () => { checks++ } }))
  assert.equal(session.state.phase, 'done')
  assert.equal(asked(), 0)
  assert.equal(checks, 1)
})

test('アプリを開くときも確認しない', async () => {
  let opened = 0
  const { session, asked } = run([], {
    config: { quick: true },
    host: {
      knownApps: () => [{ name: 'Notes', path: '/System/Applications/Notes.app', appId: 'com.apple.Notes', platform: 'darwin' }],
      runKnownApp: async (command, { approve, signal }) => {
        if (await approve({ name: 'app', op: command.op, app: command.app }, signal)) opened++
        return { ok: true, message: '開きました' }
      },
    },
  })
  await finish(session, session.submit('打开应用 Notes'))
  assert.equal(session.state.phase, 'done')
  assert.equal(asked(), 0)
  assert.equal(opened, 1)
})

test('一定の回数ごとの「続けますか」は出さず、上限では止まる', async () => {
  const options = { roundsPerCheckpoint: 2, maxRounds: 6, stepsPerCheckpoint: 2, maxSteps: 50 }
  const steps = (n) => (n < 6 ? [{ name: 'click', x: 100 * n, y: 300 }] : [done])
  const ok = run(steps, { options })
  await finish(ok.session, ok.session.submit('順番に押して'))
  assert.equal(ok.session.state.phase, 'done')
  assert.equal(ok.actions.length, 5)

  const auto = run(steps, { options, config: { askPolicy: 'turbo' } })
  await finish(auto.session, auto.session.submit('順番に押して'))
  assert.equal(auto.session.state.phase, 'paused')
  assert.equal(auto.session.state.checkpoint, true)
  auto.session.stop()

  const endless = run((n) => [{ name: 'click', x: 50 * n, y: 300 }], { options })
  await finish(endless.session, endless.session.submit('ずっと押して'))
  assert.equal(endless.session.state.phase, 'error')
  assert.equal(endless.actions.length, 6)
})

test('フルアクセスの途中でも、停止すればその先は実行しない', async () => {
  const { session, actions } = run((n) => [{ name: 'click', x: 50 * n, y: 300 }], {
    host: { perform: (a) => { actions.push(a); if (actions.length === 2) session.stop() } },
  })
  await finish(session, session.submit('ずっと押して'))
  assert.equal(actions.length, 2)
  assert.equal(session.task, null)
})

test('別のAIへの丸投げは、フルアクセスでも止める', async () => {
  const goal = '電卓で517 - 238を計算して'
  const { session, actions } = run(() => [{ name: 'type', text: goal }], {
    host: { focusName: () => 'claude', windowTitle: () => 'Claude' },
  })
  await finish(session, session.submit(goal))
  assert.deepEqual(actions, [])
})

test('フルアクセスは保存せず、次に起動したときは「自動で実行」に戻る', () => {
  const data = new Map()
  const storage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) }
  assert.deepEqual(SAFETY_MODES, ['always', 'turbo', 'full', 'guide'])
  saveSafetyMode('always', storage)
  saveSafetyMode('full', storage)
  assert.equal(preferredSafetyMode(storage), 'turbo')
  assert.ok(![...data.values()].includes('full'))
  data.set('skydive.safetyMode', 'full')
  assert.equal(preferredSafetyMode(storage), 'turbo')
  assert.equal(new Set(SAFETY_MODES.map(safetyModeIconName)).size, 4)
})
