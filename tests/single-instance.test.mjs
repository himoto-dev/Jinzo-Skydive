import test from 'node:test'
import assert from 'node:assert/strict'
import { claimSingleInstance, revealWindow } from '../desktop/single-instance.mjs'
import { createCapsuleShellController } from '../desktop/capsule-layout.mjs'

function fakeApp(locked) {
  const listeners = new Map()
  return {
    requestSingleInstanceLock: () => locked,
    on: (event, handler) => listeners.set(event, handler),
    listeners,
    emit: (event) => listeners.get(event)?.(),
  }
}

test('a second launch asks the primary instance to reveal its hidden window', () => {
  const app = fakeApp(true)
  let revealed = 0
  assert.equal(claimSingleInstance(app, () => revealed++), true)
  assert.equal(app.listeners.has('second-instance'), true)
  app.emit('second-instance')
  assert.equal(revealed, 1)

  const denied = fakeApp(false)
  let called = 0
  assert.equal(claimSingleInstance(denied, () => called++), false)
  assert.equal(denied.listeners.has('second-instance'), false)
  denied.emit('second-instance')
  assert.equal(called, 0)
})

test('revealWindow restores, shows and focuses the existing window', () => {
  const calls = []
  const hidden = {
    isDestroyed: () => false,
    isMinimized: () => true,
    restore: () => calls.push('restore'),
    isVisible: () => false,
    show: () => calls.push('show'),
    focus: () => calls.push('focus'),
  }
  assert.equal(revealWindow(hidden), true)
  assert.deepEqual(calls, ['restore', 'show', 'focus'])

  const visible = {
    isDestroyed: () => false,
    isMinimized: () => false,
    isVisible: () => true,
    focus: () => calls.push('focus-again'),
  }
  assert.equal(revealWindow(visible), true)
  assert.deepEqual(calls, ['restore', 'show', 'focus', 'focus-again'])

  assert.equal(revealWindow(undefined), false)
  assert.equal(revealWindow({ isDestroyed: () => true }), false)
})

// Macでは、窓を前に出しても、ほかのアプリが選ばれたままだとキー入力はそちらへ行く。
test('Macでは、入力欄を呼び出したらアプリごと選び直す', () => {
  const calls = []
  const win = { isDestroyed: () => false, isVisible: () => true, focus: () => calls.push('window') }
  const app = { focus: (options) => calls.push(options) }
  revealWindow(win, { app, platform: 'darwin' })
  assert.deepEqual(calls, [{ steal: true }, 'window'])
  calls.length = 0
  revealWindow(win, { app, platform: 'win32' })
  assert.deepEqual(calls, ['window'])
})

test('Macの入力バーは、利用者が呼んだときだけアプリごと選び直す', () => {
  const calls = []
  const win = { isDestroyed: () => false, isMinimized: () => false, show() {}, focus: () => calls.push('window') }
  const shell = createCapsuleShellController({
    layoutManager: { computeBounds: () => null, getPreferences: () => ({}), setPreferences() {} },
    getWindow: () => win,
    activateApp: () => calls.push('app'),
    platform: 'darwin',
  })
  shell.wake({ expand: true })
  assert.deepEqual(calls, ['app', 'window'])
  calls.length = 0
  // 画面のロックが解けて自動で戻るときは、打っている途中のアプリから選択を奪わない
  shell.wake({ expand: false })
  assert.equal(calls.includes('app'), false)
})
