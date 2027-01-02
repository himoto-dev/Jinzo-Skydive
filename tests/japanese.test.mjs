// 日本語の短い命令。決まった形の命令だけをこのPC内で動かし、少しでも余計な語があればモデルに任せる。
import test from 'node:test'
import assert from 'node:assert/strict'
import { planLocal, shortcut } from '../src/local.mjs'
import { browserAddress, parseAppCommand, quickPlan } from '../src/fast.mjs'
import { asideJapanese } from '../src/japanese.mjs'
import { classifyFollowUpLocally } from '../src/follow-up.mjs'
import { parseWorkflowTrigger } from '../src/workflows.mjs'
import { amendSpeech, awaitingReplacement, isCancelUtterance, localControl, recordingIntent, unfinished } from '../desktop/voice-intent.mjs'
import { parseGrid } from '../desktop/grid.mjs'
import { layoutCommand } from '../desktop/window-layout.mjs'
import { ja } from '../ui/ja.mjs'

const key = (key) => ({ name: 'key', key })
const first = (text) => planLocal(text)[0]
const desktop = { desktop: true, mode: 'vision', localOcr: true }

test('ショートカットとスクロール', () => {
  const cases = [
    [key('primary+t'), '新しいタブを開いて', '新しいタブ'],
    [key('primary+tab'), '次のタブ'],
    [key('primary+a'), '全選択'],
    [key('primary+z'), '元に戻して'],
    [key('primary+shift+z'), 'やり直して'],
    [key('primary+f'), 'ページ内検索'],
    [key('home'), '一番上へ'],
    [key('end'), '一番下までスクロールして'],
    [{ name: 'scroll', dy: 380 }, '下にスクロール', '下にスクロールして', '下にスクロールしてください。'],
    [{ name: 'scroll', dy: -200 }, '画面を上に少しスクロール'],
    [{ name: 'scroll', dx: 200 }, '右に200スクロール'],
  ]
  for (const [expected, ...phrases] of cases) for (const text of phrases) assert.deepEqual(shortcut(text), expected, text)
})

test('クリック・座標・番号・入力・待機・印', () => {
  const cases = [
    [{ name: 'locate', gesture: 'click', label: '保存' }, '保存をクリック', '「保存」をクリックして', '保存ボタンを押して'],
    [{ name: 'locate', gesture: 'rightClick', label: '設定' }, '設定を右クリック'],
    [{ name: 'click', x: 250, y: 400 }, '250,400をクリック'],
    [{ name: 'drag', x: 100, y: 200, x2: 300, y2: 400 }, '100,200から300,400までドラッグ'],
    [{ name: 'controlNumber', gesture: 'click', number: 3 }, '3番をクリック', '3をクリック'],
    [{ name: 'controlNumbers', action: 'show' }, '番号を表示'],
    [{ name: 'controlNumbers', action: 'hide' }, '番号を隠す'],
    [{ name: 'type', text: 'こんにちは' }, '「こんにちは」と入力'],
    [{ name: 'wait', ms: 2000 }, '2秒待って'],
    [key('enter'), 'エンターを押して'],
    [key('primary+c'), 'Ctrl+Cを押して'],
    [{ name: 'clear' }, '印を消して'],
  ]
  for (const [expected, ...phrases] of cases) for (const text of phrases) assert.deepEqual(first(text), expected, text)
  assert.equal(first('500,500に印を付けて').name, 'mark')
  assert.deepEqual(
    planLocal('保存をクリックして、次に下にスクロール').map((a) => a.name),
    ['locate', 'scroll', 'done'],
  )
})

test('取り消し・否定・条件・質問は、その場で実行しない', () => {
  for (const text of [
    '保存をクリックしないで',
    'もし赤なら保存をクリック',
    '保存をクリック、やっぱりやめて',
    '保存をクリックできますか？',
    '検索欄に東京と入力',
    'メモ帳を開かないで',
    'もしあればメモ帳を開いて',
    '下にスクロールして価格を探して',
  ]) {
    assert.throws(() => planLocal(text), undefined, text)
    assert.equal(quickPlan(text, desktop) ?? null, null, text)
  }
  for (const text of ['メモ帳を開かないで', 'もしあればメモ帳を開いて']) assert.equal(parseAppCommand(text), null, text)
})

test('「不要」「取消線」「禁止」が入っていても、取り消しとは読まない', () => {
  for (const text of ['不要なファイルを探して', '取消線を引いて', '禁止事項を一覧にして']) assert.equal(isCancelUtterance(text), false, text)
  for (const text of ['保存をクリック、やっぱりやめて', '保存をクリック、違う、やめて']) assert.equal(isCancelUtterance(text), true, text)
})

test('中国語の命令の読み方は変わらない', () => {
  assert.deepEqual(first('点击保存'), { name: 'locate', gesture: 'click', label: '保存' })
  assert.deepEqual(shortcut('向下滚动'), { name: 'scroll', dy: 380 })
  assert.equal(isCancelUtterance('不要点击保存'), true)
})

test('アプリとサイトを開く・切り替える', () => {
  assert.deepEqual(parseAppCommand('メモ帳を開いて'), { op: 'open', query: 'メモ帳' })
  assert.deepEqual(parseAppCommand('電卓を起動'), { op: 'open', query: '電卓' })
  assert.deepEqual(parseAppCommand('Chromeに切り替えて'), { op: 'switch', query: 'Chrome' })
  assert.equal(browserAddress('https://example.com を開いて').url, 'https://example.com/')
  assert.equal(browserAddress('YouTubeを開いて').url, 'https://www.youtube.com/')
})

test('作業中の追加の発言', () => {
  const cases = {
    interrupt: ['止めて', '停止', '中止'],
    wait: ['待って', 'ちょっと待って', '違う', '保存しないで'],
    resume: ['続けて', '再開', '続行'],
    revise: ['やっぱり、進行中をクリックして', '進行中に変えて', '修正：青にして'],
    append: ['あと、日付も入れて'],
    switch: ['新しい作業：メモ帳を開いて'],
    progress: ['今どこまで進んだ？', 'なぜ止まったの？', '画面に何が見えますか'],
  }
  for (const [choice, phrases] of Object.entries(cases))
    for (const text of phrases) assert.equal(classifyFollowUpLocally(text, { runningTaskTitle: '一覧を絞り込む' })?.choice, choice, text)
  // ボタン名や画面の文字として出てきた「停止」では止めない。
  assert.notEqual(classifyFollowUpLocally('停止ボタンをクリック', { runningTaskTitle: '一覧' })?.choice, 'interrupt')
  assert.notEqual(classifyFollowUpLocally('画面に「停止」と表示されています', { runningTaskTitle: '一覧' })?.choice, 'interrupt')
})

test('音声：停止・待機・破棄・途切れ・言い直し', () => {
  assert.equal(localControl('止めて'), 'stop')
  assert.equal(localControl('待って'), 'pause')
  assert.equal(localControl('停止をクリック') ?? null, null)
  assert.equal(recordingIntent('今のなし'), 'discard')
  assert.equal(unfinished('保存を'), true)
  assert.equal(unfinished('保存をクリックして'), false)
  for (const text of ['保存をクリック、違う、設定をクリック', '保存じゃなくて設定をクリック'])
    assert.deepEqual(amendSpeech(text), { text: '設定をクリック', revised: true }, text)
  assert.equal(awaitingReplacement('保存をクリック、違う'), true)
})

test('マス目・ウィンドウの配置・ワークフロー', () => {
  assert.equal(parseGrid('マス目を表示', true), 'show')
  assert.equal(parseGrid('マス目5', true), '5')
  assert.equal(parseGrid('マス目を隠す', true), 'hide')
  assert.deepEqual(layoutCommand('左半分 メモ帳'), { op: 'left', name: 'メモ帳' })
  assert.deepEqual(layoutCommand('最大化 メモ帳'), { op: 'maximize', name: 'メモ帳' })
  assert.equal(parseWorkflowTrigger('ワークフロー「日報」を実行').name, '日報')
})

test('画面で案内している命令は、書いてあるとおりに言えば動く', () => {
  const copy = Object.values(ja).join('\n')
  for (const [text, name] of [
    ['番号を表示', 'controlNumbers'],
    ['1をクリック', 'controlNumber'],
    ['250,400をクリック', 'click'],
    ['500,500に印を付けて', 'mark'],
    ['下にスクロール', 'scroll'],
  ]) {
    assert.ok(copy.includes(text), '画面に案内がない: ' + text)
    assert.equal(first(text).name, name, text)
  }
})

test('相づちだけの言葉は聞き流し、依頼や答えの続きは聞き流さない', () => {
  for (const text of ['はい', 'はい。', 'うん', 'うんうん、', 'ええ。', '了解です', 'なるほど。']) assert.match(text, asideJapanese)
  for (const text of ['いいえ', '次へ', '待って', '止めて', 'はい、メモ帳を開いて', 'うん、やめて', '続けて']) {
    assert.doesNotMatch(text, asideJapanese)
  }
})
