import test from 'node:test'
import assert from 'node:assert/strict'
import { createOpenedWindowFollow } from '../desktop/display-follow.mjs'
import { Control } from '../desktop/control.mjs'
import { Session } from '../src/session.mjs'

const LEFT = { id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, scaleFactor: 1 }
const RIGHT = { id: 2, bounds: { x: 1920, y: 0, width: 1920, height: 1080 }, scaleFactor: 1 }
const EDITOR = '1:10'
const START = '2:20'
const CALCULATOR = '3:30'
const MAIL = '4:40'

// Two displays side by side. `windows` holds the open windows and their position.
function desktop(t) {
  const windows = new Map([
    [EDITOR, { x: 0, y: 0, width: 1920, height: 1032 }],
    [START, { x: 0, y: 0, width: 1920, height: 1032 }],
  ])
  const pc = { windows, front: EDITOR, locked: false }
  const displays = [LEFT, RIGHT]
  const panel = {
    isDestroyed: () => false,
    isVisible: () => true,
    isFocused: () => false,
    getBounds: () => ({ x: 1456, y: 16, width: 448, height: 102 }),
  }
  pc.control = new Control(
    {
      screen: {
        getAllDisplays: () => displays,
        getPrimaryDisplay: () => LEFT,
        getCursorScreenPoint: () => ({ x: 400, y: 300 }),
        getDisplayNearestPoint: () => LEFT,
        getDisplayMatching: () => LEFT,
      },
      powerMonitor: { getSystemIdleState: () => 'active' },
    },
    panel,
    { displayId: 1, user() {}, escape() {}, fault() {} },
    () => ({
      capabilities: { backend: 'native', mode: 'full', focusTracking: true, windowActivation: true },
      sample: () => ({ x: 400, y: 300, esc: false, typing: false, buttons: 0 }),
      foreground: () => pc.front,
      windowBounds: (id) => windows.get(id) ?? null,
      close() {},
    }),
  )
  t.after(() => pc.control.close())
  pc.open = createOpenedWindowFollow({
    getControl: () => pc.control,
    getDisplays: () => displays,
    canFollow: () => !pc.locked,
    switchDisplay: (id) => pc.control.rebindDisplay(id).changed,
  })
  return pc
}

test('a task that opens an app on the other display looks there instead of opening it again', async (t) => {
  const pc = desktop(t)
  const seen = []
  let launches = 0
  const session = new Session(
    {
      focusToken: () => pc.control.focusToken(),
      watchPlanning: () => ({ stop() {}, check() {} }),
      async plan(task) {
        pc.open.follow(session.task)
        const display = pc.control.display.id
        seen.push(display)
        task.watchFrame('frame-' + seen.length, true)
        task.observe({ hash: 'frame-' + seen.length })
        // The planner only knows the display it is shown.
        if (pc.front === CALCULATOR && display === RIGHT.id) return [{ name: 'done', text: '電卓を開きました' }]
        return [pc.front === START ? { name: 'click', x: 400, y: 500 } : { name: 'click', x: 300, y: 980 }]
      },
      async perform() {
        pc.open.acted(session.task, pc.control.focusToken())
        if (pc.front !== START) return void (pc.front = START)
        launches++
        pc.windows.set(CALCULATOR, { x: 2500, y: 250, width: 336, height: 541 })
        pc.front = CALCULATOR
      },
    },
    () => {},
  )
  Object.assign(session.config, { desktop: true, mode: 'vision', quick: false, fastClicks: true, countdown: false })
  await session.submit('電卓を出して使えるようにして')
  assert.equal(launches, 1)
  assert.deepEqual(seen, [LEFT.id, LEFT.id, RIGHT.id])
  assert.equal(session.state.phase, 'done')
})

test('an opened window is followed only when the action really opened it elsewhere', (t) => {
  const task = {}
  const cases = {
    'opened on the other display': [RIGHT.id, () => {}],
    'opened on this display': [LEFT.id, (pc) => pc.windows.set(MAIL, { x: 100, y: 100, width: 800, height: 600 })],
    'only closed the window in front': [LEFT.id, (pc) => pc.windows.delete(START)],
    'locked to a region': [LEFT.id, (pc) => (pc.locked = true)],
    'same window still in front': [LEFT.id, (pc) => (pc.front = START)],
  }
  for (const [name, [expected, change]] of Object.entries(cases)) {
    const pc = desktop(t)
    pc.windows.set(MAIL, { x: 1920, y: 0, width: 1920, height: 1032 })
    pc.front = START
    pc.open.acted(task, pc.control.focusToken())
    pc.front = MAIL
    change(pc)
    assert.equal(pc.open.follow(task), expected === RIGHT.id, name)
    assert.equal(pc.control.display.id, expected, name)
  }
})

test('a window on the other display does not move a new task or a task that did not open it', (t) => {
  const pc = desktop(t)
  pc.windows.set(MAIL, { x: 1920, y: 0, width: 1920, height: 1032 })
  const first = {}
  pc.open.acted(first, EDITOR)
  pc.front = MAIL
  assert.equal(pc.open.follow({}), false)
  pc.open.acted(first, null)
  assert.equal(pc.open.follow(first), false)
  assert.equal(pc.control.display.id, LEFT.id)
})

// Macでは、窓を1つも開いていないFinderが前面にあることが多い。そこから開いたアプリも追いかける。
test('an app opened from one without any window is followed on macOS', (t) => {
  const pc = desktop(t)
  const task = {}
  const running = new Set([EDITOR, CALCULATOR])
  pc.control.driver.running = (id) => running.has(id)
  pc.windows.delete(EDITOR)
  pc.open.acted(task, EDITOR)
  pc.windows.set(CALCULATOR, { x: 2200, y: 200, width: 320, height: 520 })
  pc.front = CALCULATOR
  assert.equal(pc.open.follow(task), true)
  assert.equal(pc.control.display.id, RIGHT.id)
})

test('quitting an app on macOS does not follow the one behind it', (t) => {
  const pc = desktop(t)
  const task = {}
  pc.control.driver.running = (id) => id !== EDITOR
  pc.open.acted(task, EDITOR)
  pc.windows.set(MAIL, { x: 2200, y: 200, width: 900, height: 700 })
  pc.front = MAIL
  assert.equal(pc.open.follow(task), false)
  assert.equal(pc.control.display.id, LEFT.id)
})
