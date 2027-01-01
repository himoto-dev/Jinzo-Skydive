// 頼まれた作業を、画面に出ている別のAI（Claude、ChatGPTなど）に丸投げしないこと。
import test from 'node:test'
import assert from 'node:assert/strict'
import { Session } from '../src/session.mjs'
import { assistantIn, handsOff } from '../src/other-assistant.mjs'
import { instructions } from '../desktop/vision.mjs'

const goal = '電卓で517 - 238を計算して'
const type = (text) => ({ name: 'type', text })
const enter = { name: 'key', key: 'enter' }
const claude = { app: 'claude', title: '資料の作成 - Claude' }

test('AIのアプリと、ブラウザーで開いたAIを見分ける', () => {
  for (const [app, title] of [
    ['claude', 'Claude'], ['ChatGPT', 'ChatGPT'], ['Copilot', ''], ['DeepSeek Harness', 'PROJECT'], ['Codex', ''], ['Perplexity', ''],
    ['chrome', '旅行の計画 - Claude - Google Chrome'], ['Google Chrome', 'ChatGPT'], ['firefox', 'Google Gemini — Mozilla Firefox'],
    ['msedge', 'Microsoft Copilot - 個人 - Microsoft Edge'],
    // Mac の Safari、ターミナルで動く Claude Code や Codex
    ['Safari', '旅行の計画 - Claude'], ['Terminal', 'work — claude — 80×24'], ['iTerm2', '✳ Claude Code'], ['WindowsTerminal', 'codex'],
  ]) assert.ok(assistantIn({ app, title }), `${app} / ${title}`)
  for (const [app, title] of [
    ['CalculatorApp', '電卓'], ['notepad', 'Claudeへの質問 - メモ帳'], ['chrome', 'Claudeの使い方を調べた - ブログ - Google Chrome'],
    ['Code', 'claude.mjs - Visual Studio Code'], ['explorer', 'ChatGPT'],
    // AIの会社が作ったブラウザーでも、ふつうのページなら打ってよい
    ['ChatGPT Atlas', '天気予報 - ニュース'], ['Comet', '乗換案内'], ['Terminal', 'work — zsh — 80×24'], ['', ''], [undefined, undefined],
  ]) assert.equal(assistantIn({ app, title }), '', `${app} / ${title}`)
})

test('頼まれていないのにAIへ打つ操作だけを止める', () => {
  for (const a of [type(goal), type('517-238'), enter, { name: 'key', key: 'primary+enter' }]) assert.ok(handsOff(goal, a, claude), JSON.stringify(a))
  assert.equal(handsOff(goal, { name: 'click', x: 500, y: 900 }, claude), '')
  assert.equal(handsOff(goal, type('517'), { app: 'CalculatorApp', title: '電卓' }), '')
  // AIの名前を出した依頼、その画面への依頼、打つ文を指定した依頼は通す
  for (const [g, text] of [
    ['Claudeに今日の予定を聞いて', '今日の予定を教えて'], ['クロードに要約を頼んで', '要約して'], ['ChatGPTで旅行の計画を作って', '旅行の計画を作って'],
    ['AIに相談して', '相談があります'], ['ここに「お疲れさま」と入力して', 'お疲れさま'], ['この会話に返信して', 'ありがとう'], ['こんにちはと打って', 'こんにちは'],
    ['ask Claude to fix the bug', 'fix the bug'], ['reply to this chat', 'thanks'],
  ]) assert.equal(handsOff(g, type(text), claude), '', g)
})

test('窓の名前がわからなくても、依頼文そのものをメッセージとして送る操作は止める', () => {
  const send = (recipient, text) => ({ name: 'click', x: 900, y: 900, messageReview: { recipient, text } })
  const chrome = { app: 'chrome', title: '新しいチャット - Google Chrome' }
  assert.ok(handsOff(goal, send('新しいチャット', '電卓で517 - 238を計算して。'), chrome))
  assert.ok(handsOff(goal, send('Claude', '517引く238は？'), chrome))
  // メールやチャットのアプリなら、依頼と同じ文でも本人が送りたい文
  assert.equal(handsOff('明日の会議に遅れます', send('田中', '明日の会議に遅れます'), { app: 'Mail', title: '' }), '')
  assert.equal(handsOff('田中さんに「了解です」と送って', send('田中', '了解です'), { app: 'slack', title: '田中' }), '')
  assert.equal(handsOff('ChatGPTに質問して', send('ChatGPT', '質問です'), chrome), '')
})

function run(steps, front, config = {}) {
  const actions = [], feedback = []
  let n = 0, i = 0
  const session = new Session({
    perform: (a) => { actions.push(a); n++ },
    focusToken: () => 1,
    focusName: () => front(n).app,
    windowTitle: () => front(n).title,
    plan: (task) => {
      if (task.validationFeedback) feedback.push(task.validationFeedback)
      task.observe({ hash: 'frame' + n })
      return [steps[i++] ?? { name: 'done', text: '279' }]
    },
  }, () => {})
  session.config = { ...session.config, mode: 'vision', desktop: true, askPolicy: 'turbo', quick: false, ...config }
  return { session, actions, feedback }
}

test('一度だけ理由を伝えて考え直させ、自分で電卓を使えば続ける', async () => {
  const start = { name: 'click', x: 200, y: 980 }
  const { session, actions, feedback } = run([type(goal), start], () => claude)
  await session.submit(goal)
  assert.deepEqual(actions.map((a) => a.name), ['click'])
  assert.equal(feedback.length, 1)
  assert.match(feedback[0].reason, /another AI assistant/)
  assert.doesNotMatch(JSON.stringify(feedback[0]), /資料の作成/, '窓の題名は送らない')
  assert.equal(session.state.phase, 'done')
})

test('それでもAIに打とうとしたら、何も打たずに止める', async () => {
  const click = { name: 'click', x: 500, y: 900 }
  const { session, actions } = run([type(goal), click, type('517-238'), type(goal)], () => claude)
  await session.submit(goal)
  assert.equal(actions.some((a) => a.name === 'type'), false)
  assert.equal(session.state.phase, 'error')
  assert.match(session.state.text, /AI/)
})

test('AIの名前を出して頼んだときは、そのまま打つ', async () => {
  const { session, actions } = run([type('517-238を計算して')], () => claude)
  await session.submit('Claudeに517-238の計算を頼んで')
  assert.deepEqual(actions.map((a) => a.name), ['type'])
})

test('どのモデルにも、自分で作業してほかのAIに渡さないよう伝える', () => {
  assert.match(instructions, /Do the work yourself/)
  assert.match(instructions, /ChatGPT, Claude, Gemini or Copilot/)
})

test('検索欄が開くまでの一瞬だけAIの窓が前に残っても、正しい入力は止めない', async () => {
  const search = { name: 'click', x: 240, y: 980 }
  let opened = Infinity
  const front = (n) => {
    if (n && opened === Infinity) opened = Date.now() + 300
    return Date.now() >= opened ? { app: 'SearchHost', title: '検索' } : claude
  }
  const { session, actions, feedback } = run([search, type('電卓')], front)
  await session.submit(goal)
  assert.deepEqual(feedback, [])
  assert.deepEqual(actions.map((a) => a.name), ['click', 'type'])
})

// MacのSpotlightは、開いても「前に出ているアプリ」が変わらない。
test('Macの検索窓が開いていれば、後ろがAIの窓でも打てる', async () => {
  const { session, actions, feedback } = run([type('電卓'), enter], () => claude)
  session.host.launcherOpen = () => true
  await session.submit(goal)
  assert.deepEqual(feedback, [])
  assert.deepEqual(actions.map((a) => a.name), ['type', 'key'])
})
