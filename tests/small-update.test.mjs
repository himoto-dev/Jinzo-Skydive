import test from 'node:test'
import assert from 'node:assert/strict'
import { hasSmallUpdate, visualEvidence } from '../desktop/capture.mjs'
import { hasVisibleProgress } from '../desktop/planning-watch.mjs'
import { defaults, Session } from '../src/session.mjs'
import { createTaskProgress } from '../src/task-progress.mjs'

// 電卓は、ボタンどうしが近く、押すと数字だけが少し変わる。大きさは実際のWindowsの電卓を
// 1920×1080の画面で記録した画像に合わせた（「−」の表示が一番小さく、11×4点）。
const width = 768, height = 432
const box = (x, y, w, h) => (px, py) => px >= x && px < x + w && py >= y && py < y + h
const two = box(345, 155, 10, 14), three = box(333, 155, 22, 14), minus = box(343, 138, 11, 4)
const caret = box(300, 200, 1, 14), clock = box(735, 418, 24, 8), spinner = box(500, 300, 12, 12)
const panel = (px, py) => px >= 420 && py >= 30 && px < 600 && py < 90

function screen(...shapes) {
  const bytes = Buffer.alloc(width * height * 4, 255)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4
    const ink = shapes.some((shape) => shape !== panel && shape(x, y))
    bytes.fill(ink ? 24 : 246, i, i + 3)
    if (shapes.includes(panel) && panel(x, y)) bytes.set([239, 233, 228], i)
  }
  const source = { getSize: () => ({ width, height }), toBitmap: () => bytes, isEmpty: () => false }
  return visualEvidence({ createFromDataURL: () => source }, 'screen')
}

test('a digit or a sign that appears away from the click is a small update', () => {
  const click = { name: 'click', x: 370, y: 649 }
  for (const [before, after] of [[[], [two]], [[two], [three]], [[two], [two, minus]]]) {
    assert.equal(hasVisibleProgress(screen(...before), screen(...after), click), false)
    assert.equal(hasSmallUpdate(screen(...before), screen(...after)), true)
  }
})

test('noise is not a small update', () => {
  const still = screen(two)
  assert.equal(hasSmallUpdate(still, screen(two)), false)
  assert.equal(hasSmallUpdate(still, screen(two, caret)), false, 'blinking caret')
  assert.equal(hasSmallUpdate(still, screen(two, clock)), false, 'clock in the taskbar')
  assert.equal(hasSmallUpdate(still, screen(two, panel)), false, 'our own floating panel')
  assert.equal(hasSmallUpdate(null, still), false)
  assert.equal(hasSmallUpdate(still, undefined), false)
})

async function run(clicks, frames) {
  const executed = []
  const session = new Session({
    hasVisibleProgress,
    hasSmallUpdate,
    focusToken: () => 'app:calculator',
    async plan(task) {
      const n = task.history.length
      await task.observeAfterInput(async () => 'frame-' + Math.min(n, frames.length - 1), String)
      task.recordEvidence(screen(...frames[Math.min(n, frames.length - 1)]))
      return [clicks[n] ?? { name: 'done', text: '終わりました' }]
    },
    perform: (a) => void executed.push(a),
  }, () => {})
  session.config = { ...defaults, desktop: true, mode: 'vision', fastClicks: true, countdown: false, quick: false }
  await session.submit('電卓で 517 - 238 を計算して')
  return { executed, state: session.state }
}

test('neighbouring calculator keys are all pressed while the display keeps changing', async () => {
  const keys = [[450, 597], [370, 649], [410, 649], [369, 550], [450, 697]].map(([x, y]) => ({ name: 'click', x, y }))
  const { executed, state } = await run(keys, [[three], [three, minus], [two, minus], [three, minus], [two, three], [two]])
  assert.equal(state.phase, 'done', state.text)
  assert.equal(executed.length, keys.length)
})

test('nudging one dead control still pauses, even beside an animation', async () => {
  const nudges = [[500, 300], [512, 306], [494, 312]].map(([x, y]) => ({ name: 'click', x, y }))
  for (const frames of [[[two]], [[two], [two, spinner], [two]]]) {
    const { executed, state } = await run(nudges, frames)
    assert.equal(state.phase, 'paused', state.text)
    assert.ok(executed.length < nudges.length, String(executed.length))
  }
})

// 1と5を交互に押す「15151」は、画面が変わり続けていても、どこかで止める必要がある。
function alternate(smallUpdate) {
  const progress = createTaskProgress()
  const keys = [{ name: 'click', x: 370, y: 649 }, { name: 'click', x: 410, y: 597 }]
  const focus = 'app:calculator'
  progress.recordObservation({ focus, frameHash: 'start', visibleChanged: false })
  for (let i = 0; i < 12; i++) {
    const next = keys[i % 2]
    if (progress.evaluateProposal([next], { focus, visibleChanged: false }).status !== 'ok') return i
    progress.confirmDispatched(progress.markDispatched(next, { focus }))
    progress.recordObservation({ focus, frameHash: 'frame-' + i, visibleChanged: false, smallUpdate })
  }
  return Infinity
}

test('1, 5, 1 on a calculator is not a loop, but an endless alternation still is', () => {
  assert.equal(alternate(false), 2)
  assert.ok(alternate(true) > 2)
  assert.ok(alternate(true) <= 4)
})

test('a small update never hides a return to an earlier screen', () => {
  const progress = createTaskProgress()
  const focus = 'app:settings'
  const on = { name: 'click', x: 300, y: 300 }, off = { name: 'click', x: 600, y: 300 }
  progress.recordObservation({ focus, frameHash: 'off', visibleChanged: false })
  for (const [step, frameHash] of [[on, 'on'], [off, 'off']]) {
    progress.confirmDispatched(progress.markDispatched(step, { focus }))
    progress.recordObservation({ focus, frameHash, visibleChanged: false, smallUpdate: true })
  }
  assert.equal(progress.evaluateProposal([on], { focus, visibleChanged: false }).kind, 'ab_cycle')
})

test('after one hint, another key that changes the display carries on', () => {
  for (const smallUpdate of [true, false]) {
    const progress = createTaskProgress()
    const focus = 'app:calculator'
    const press = (x, y, frameHash) => {
      const next = { name: 'click', x, y }
      const { status } = progress.evaluateProposal([next], { focus, visibleChanged: false })
      if (status !== 'ok') return status
      progress.confirmDispatched(progress.markDispatched(next, { focus }))
      progress.recordObservation({ focus, frameHash, visibleChanged: false, smallUpdate })
      return status
    }
    progress.recordObservation({ focus, frameHash: 'start', visibleChanged: false })
    assert.equal(press(450, 597, 'a'), 'ok')
    assert.equal(press(452, 599, 'b'), 'suggest')
    assert.equal(press(370, 649, 'c'), 'ok')
    assert.equal(press(450, 697, 'd'), smallUpdate ? 'ok' : 'pause')
  }
})

// 同じ場所の2回目のクリックは、理由（review）を付けさせて人に確認する決まり。表示が変わっているなら、その確認まで進める。
test('a second press of the same key reaches the person instead of stopping', () => {
  const second = (smallUpdate, review) => {
    const progress = createTaskProgress()
    const focus = 'app:calculator', five = { name: 'click', x: 410, y: 597 }
    progress.recordObservation({ focus, frameHash: '0', visibleChanged: false })
    progress.confirmDispatched(progress.markDispatched(five, { focus }))
    progress.recordObservation({ focus, frameHash: '5', visibleChanged: false, smallUpdate })
    return progress.evaluateProposal([{ ...five, ...(review && { review }) }], { focus, visibleChanged: false }).status
  }
  assert.equal(second(true, '55の2つ目の5を入力します'), 'ok')
  assert.equal(second(true), 'suggest')
  assert.equal(second(false, '55の2つ目の5を入力します'), 'suggest')
})

test('after a hint, typing that changes the display carries on', () => {
  const next = (smallUpdate) => {
    const progress = createTaskProgress()
    const focus = 'app:calculator', key = { name: 'click', x: 450, y: 597 }
    progress.recordObservation({ focus, frameHash: 'a', visibleChanged: false })
    progress.confirmDispatched(progress.markDispatched(key, { focus }))
    progress.recordObservation({ focus, frameHash: 'b', visibleChanged: false, smallUpdate })
    assert.equal(progress.evaluateProposal([key], { focus, visibleChanged: false }).status, 'suggest')
    progress.confirmDispatched(progress.markDispatched({ name: 'type', text: '238' }, { focus }))
    progress.recordObservation({ focus, frameHash: 'c', visibleChanged: false, smallUpdate })
    return progress.evaluateProposal([{ name: 'click', x: 600, y: 700 }], { focus, visibleChanged: false }).status
  }
  assert.equal(next(true), 'ok')
  assert.equal(next(false), 'pause')
})
