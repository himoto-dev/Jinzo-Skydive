// 普通の依頼を、取り消し・窓の配置・別の命令と取り違えないこと。
import test from 'node:test'
import assert from 'node:assert/strict'
import { planLocal } from '../src/local.mjs'
import { quickPlan } from '../src/fast.mjs'
import { classifyFollowUpLocally } from '../src/follow-up.mjs'
import { isCancelUtterance, recordingIntent } from '../desktop/voice-intent.mjs'
import { layoutCommand } from '../desktop/window-layout.mjs'

test('条件として付けた「〜しないで」で、依頼ごと捨てない', () => {
  for (const text of [
    '返信の下書きを作って、送信はしないで',
    'メールを書いて。ただし送らないで',
    '送る文面を整えて、送信はしないで',
    '表を並べ替えて、保存しないで',
  ])
    assert.equal(isCancelUtterance(text) || Boolean(recordingIntent(text)), false, text)
  // 先に打ち消してから別の操作を頼む文も依頼。ただし承認待ちのときは慎重に扱う。
  assert.equal(isCancelUtterance('送信しないで、下書き保存して'), false)
  assert.equal(recordingIntent('押さないで、設定を開いて'), 'uncertain')
  for (const text of [
    '保存をクリック、やっぱりやめて',
    '保存をクリック、違う、やめて',
    '保存をクリック、クリックしないで',
    'メールを送って、やっぱり送らないで',
    '保存をクリックしないで',
    '送るのをやめて',
    '作業をやめて',
    '送信をやめて',
    'もういらない',
    'やめて',
  ])
    assert.equal(isCancelUtterance(text), true, text)
})

test('「定期購読をやめて」は取り消しではなく依頼', () => {
  for (const text of ['定期購読をやめて', 'ミュートをやめて', '広告メールはいらない']) {
    assert.equal(isCancelUtterance(text), false, text)
    assert.notEqual(classifyFollowUpLocally(text, { runningTaskTitle: '一覧' })?.reason, 'withdrawn', text)
  }
  assert.equal(recordingIntent('録音をやめて'), 'discard')
  assert.equal(isCancelUtterance('録音をやめて'), true)
})

test('「右半分の内容を要約して」は窓の配置ではない', () => {
  for (const text of ['元の配置に戻して', '右半分の内容を要約して', '左半分を切り取って保存して', 'アプリを開く方法を教えて', '最大化して'])
    assert.equal(layoutCommand(text), null, text)
  assert.deepEqual(layoutCommand('右半分 メモ帳'), { op: 'right', name: 'メモ帳' })
  assert.deepEqual(layoutCommand('アプリを開く：Chrome'), { op: 'open', name: 'Chrome' })
  assert.deepEqual(layoutCommand('左半屏Safari'), { op: 'left', name: 'Safari' })
})

test('追加の指示は、つなぎの言葉と一緒に意味を削らない', () => {
  const added = (text) => classifyFollowUpLocally(text, { runningTaskTitle: '一覧' })
  assert.equal(added('あと、日付も入れて').revisionText, '日付も入れて')
  assert.equal(added('合わせて5000円以内にして').revisionText, '合わせて5000円以内にして')
  assert.equal(added('あと日付も入れて').choice, 'append')
  for (const text of ['あとで読むに追加して', 'あと5分のタイマーをかけて']) assert.notEqual(added(text)?.choice, 'append', text)
})

test('文字だけのモデルでも、かぎかっこのない説明を画面の文字として探さない', () => {
  const ocr = { desktop: true, mode: 'vision', localOcr: true }
  for (const text of ['一番下の赤いボタンを押して', '右上の歯車をクリックして', 'ホームを押して']) assert.equal(quickPlan(text, ocr) ?? null, null, text)
  assert.equal(quickPlan('「保存」を押して', ocr)[0].label, '保存')
  // キーの名前がはっきりしているものは、画面から探さずに押す。
  assert.equal(quickPlan('F5を押して', ocr)[0].key, 'f5')
})

test('キーの名前と、文字入力ではない「ちゃんと入力して」', () => {
  assert.deepEqual(planLocal('コマンド+Cを押して')[0], { name: 'key', key: 'primary+c' })
  for (const text of ['全部ちゃんと入力して', '残りの金額もきちんと入力して']) assert.throws(() => planLocal(text), undefined, text)
  assert.deepEqual(planLocal('東京と入力して')[0], { name: 'type', text: '東京' })
})
