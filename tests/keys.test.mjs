import assert from 'node:assert/strict'
import test from 'node:test'
import { action, describe, parseResult } from '../src/actions.mjs'
import { quickPlan } from '../src/fast.mjs'
import { baseKeys, isKey, keyLabel, movesFocus, normalizeKey, repeatsWell } from '../src/keys.mjs'
import { planLocal } from '../src/local.mjs'
import { isDangerousKey } from '../src/safety-floor.mjs'

const cfg = { desktop: true, mode: 'vision' }
const press = (key, times) => ({ name: 'key', key, ...(times ? { times } : {}) })

test('one key has one name, however a person or a model writes it', () => {
  for (const [key, ...written] of [
    ['enter', 'Enter', 'Return', 'エンター', 'エンターキー', '改行キー', '回车'],
    ['escape', 'Esc', 'ESCAPE', 'エスケープ'],
    ['pagedown', 'PageDown', 'page down', 'Page_Down', 'pgdn', 'ページダウン'],
    ['left', 'ArrowLeft', 'left arrow', 'arrow left', '左矢印', '左矢印キー', '←'],
    ['f5', 'F5', 'Ｆ５', 'f5キー', 'エフ5'],
    ['primary+v', 'Ctrl+V', 'ctrl + v', 'Control-V', 'ctrl v', 'cmd+v', 'コントロール+V', 'コントロールV', 'コントロールブイ', 'コントロールとV', 'CtrlキーとVキー', 'コントロールプラスブイ'],
    ['primary+shift+n', 'Ctrl+Shift+N', 'shift+ctrl+n', 'コントロールシフトエヌ', 'Ctrl + Shift + N'],
    ['alt+tab', 'Alt+Tab', 'オルトタブ', 'オルト+タブ', 'option+tab'],
    ['alt+f4', 'Alt+F4', 'オルトF4'],
    ['win', 'Win', 'Windows', 'Windowsキー', 'ウィンドウズキー', 'super', 'スタートキー'],
    ['win+d', 'Win+D', 'Windows+D', 'ウィンドウズキー+D', 'WindowsキーとD', 'super+d'],
    ['win+shift+s', 'Win+Shift+S', 'shift+win+s', 'ウィンドウズシフトエス'],
    ['primary+plus', 'Ctrl++', 'Ctrl+Plus', 'ctrl+=', 'Ctrl+プラス', 'コントロールプラス'],
    ['primary+-', 'Ctrl+-', 'Ctrl+Minus', 'Ctrl+マイナス'],
    ['shift+right', 'Shift+Right', 'Shift+右矢印', 'シフト右矢印'],
    ['primary+end', 'Ctrl+End', 'コントロールエンド'],
    ['hankaku', '半角/全角', '半角全角キー', 'Zenkaku_Hankaku'],
    ['printscreen', 'PrtSc', 'Print Screen', 'プリントスクリーン'],
    ['a', 'A', 'Aキー'],
    ['plus', '+', '＋', 'プラスキー'],
    ['alt', 'Alt', 'Alt key', 'オルトキー'],
    ['5', '5', '５'],
  ])
    for (const text of [key, ...written]) assert.equal(normalizeKey(text), key, text)
})

test('words that are not keys are refused instead of guessed', () => {
  for (const text of ['', ' ', 'ctrl', 'shift', 'ctrl+shift', 'ctrl+win+bogus', 'not-a-real-key', 'ctrl+c+v', '保存', '保存ボタン', 'f25', 'control panel', 'windows update', 'ctrl+', 'オルトコイン', 'x'.repeat(200), null, 5])
    assert.equal(normalizeKey(text), null, String(text))
})

test('every base key works alone and with modifiers, and the normal form is stable', () => {
  assert.ok(baseKeys.length > 80)
  for (const key of baseKeys) {
    assert.equal(normalizeKey(key), key)
    assert.equal(isKey(key), true, key)
    assert.equal(normalizeKey('shift+alt+ctrl+win+' + key), 'win+primary+alt+shift+' + key)
  }
  assert.equal(isKey('Ctrl+V'), false)
})

test('a key action takes any written form, a count, and nothing else', () => {
  assert.deepEqual(action({ name: 'key', key: 'Ctrl+Shift+N' }), press('primary+shift+n'))
  assert.deepEqual(action({ name: 'key', key: 'Backspace', times: 3 }), press('backspace', 3))
  assert.deepEqual(action({ name: 'key', key: 'down', times: 1 }), press('down'))
  assert.deepEqual(action({ name: 'key', key: 'down', times: null }), press('down'))
  // Each press would go to the window that the last one opened.
  assert.throws(() => action({ name: 'key', key: 'alt+tab', times: 2 }), /每次只能按一下/)
  // One approved message is sent once.
  const messageReview = { recipient: 'Alex', text: 'OK' }
  assert.deepEqual(action({ name: 'key', key: 'enter', times: 3, messageReview }), { ...press('enter'), messageReview })
  for (const times of [0, -1, 1.5, 51, '3', true]) assert.throws(() => action({ name: 'key', key: 'down', times }), undefined, String(times))
  assert.throws(() => action({ name: 'key', key: 'ctrl+win+bogus' }), /不支持这个按键组合/)
  assert.deepEqual(parseResult('{"actions":[{"key":"F5"}]}'), [press('f5')])
  assert.equal(describe(press('backspace', 3)), '按下 backspace ×3')
  assert.equal(describe(press('primary+s')), '按下 primary+s')
})

test('keys that no program may press for the person say so', () => {
  for (const key of ['win+l', 'ctrl+alt+delete'])
    assert.throws(() => action({ name: 'key', key }), /系统保留/, key)
})

test('keys that close, delete, paste, reload or send are as guarded as before', () => {
  for (const key of ['delete', 'primary+x', 'primary+v', 'primary+w', 'primary+q', 'primary+r', 'primary+enter', 'alt+f4', 'shift+delete', 'primary+shift+delete',
    // The same effects under another combination.
    'primary+shift+w', 'primary+f4', 'primary+shift+v', 'shift+insert', 'primary+f5', 'f5', 'primary+shift+enter', 'win+r', 'win+x', 'primary+d', 'primary+alt+t', 'alt+enter', 'ctrl+enter', 'meta+enter'])
    assert.equal(isDangerousKey(key), true, key)
  for (const key of ['enter', 'shift+enter', 'backspace', 'tab', 'escape', 'primary+c', 'primary+a', 'primary+z', 'primary+s', 'primary+t', 'primary+n', 'primary+shift+t', 'primary+tab',
    'primary+y', 'primary+p', 'primary+end', 'shift+right', 'f2', 'alt+tab', 'win', 'win+d', 'win+e', 'win+shift+s', 'primary+plus', 'hankaku', 'volumeup'])
    assert.equal(isDangerousKey(key), false, key)
})

test('keys that open or switch windows are known, and so are keys worth repeating', () => {
  for (const key of ['tab', 'escape', 'enter', 'primary+f', 'primary+t', 'alt+tab', 'alt+shift+tab', 'win', 'win+d', 'win+e', 'win+shift+s', 'primary+n', 'primary+shift+n', 'primary+o', 'primary+p', 'alt+f4', 'alt', 'printscreen', 'menu'])
    assert.equal(movesFocus(key), true, key)
  for (const key of ['primary+c', 'backspace', 'left', 'primary+a', 'f2', 'hankaku', 'a']) assert.equal(movesFocus(key), false, key)
  for (const key of ['up', 'pagedown', 'tab', 'shift+tab', 'backspace', 'delete', 'shift+right', 'primary+z', 'primary+plus', 'volumeup']) assert.equal(repeatsWell(key), true, key)
  for (const key of ['enter', 'win', 'alt+tab', 'primary+v', 'primary+s', 'f5']) assert.equal(repeatsWell(key), false, key)
})

test('a spoken or typed key press runs at once, exactly as named', () => {
  for (const [text, key, times] of [
    ['Ctrl+Vを押して', 'primary+v'],
    ['コントロールブイを押して', 'primary+v'],
    ['コントロールキーとCキーを同時に押して', 'primary+c'],
    ['F5を押してください', 'f5'],
    ['F2キーを押して', 'f2'],
    ['Windowsキーを押して', 'win'],
    ['半角/全角キーを押して', 'hankaku'],
    ['エンターを押して', 'enter'],
    ['エンターを2回押して', 'enter', 2],
    ['バックスペースを三回押して', 'backspace', 3],
    ['Shift+右矢印を3回押して', 'shift+right', 3],
    ['3回下矢印を押して', 'down', 3],
    ['Alt+Tabを押して', 'alt+tab'],
    ['Aキーを押して', 'a'],
    ['エンター押して', 'enter'],
    ['もう一度エンターを押して', 'enter'],
    ['下矢印を十二回押して', 'down', 12],
    ['コントロールを押しながらCを押して', 'primary+c'],
    ['ShiftとCtrlを押しながらNを押して', 'primary+shift+n'],
    ['オルトキーを押したままタブを押して', 'alt+tab'],
    ['F5を押してもらえますか？', 'f5'],
    ['Ctrl+V', 'primary+v'],
    ['Alt+Tab', 'alt+tab'],
    ['F11', 'f11'],
    ['コントロールシフトエス', 'primary+shift+s'],
    ['タブキーを押して', 'tab'],
    ['press ctrl+shift+n', 'primary+shift+n'],
    ['press the F5 key', 'f5'],
    ['press backspace 3 times', 'backspace', 3],
    ['press down twice', 'down', 2],
    ['按下 Ctrl+V', 'primary+v'],
    ['貼り付けて', 'primary+v'],
    ['ペーストして', 'primary+v'],
    ['コピーして', 'primary+c'],
    ['切り取って', 'primary+x'],
  ])
    assert.deepEqual(quickPlan(text, cfg)?.[0], press(key, times), text)
})

test('a name that may be a button on the screen is left to the model', () => {
  for (const text of ['5を押して', 'Aを押して', 'ホームを押して', 'タブを押して', 'メニューを押して', 'press home', 'press 5', 'press a', 'press save', '保存を押して', '戻るを押して', 'プラスを押して', 'オプションを押して', 'press option a', 'スタートを押して', 'Ctrlを押しながら保存をクリック', 'Alt+Tabを3回押して', 'shift left',
    // Conditions, wishes and withdrawals are not commands.
    'F5を押さないで', 'もし赤ならF5を押して', 'F5を押して、やっぱりやめて', 'Ctrl+Vを押して保存して', 'Ctrl+Cでコピーする方法を教えて', 'コピーして別のファイルに貼り付けて', '50000回Enterを押して'])
    assert.equal(quickPlan(text, cfg)?.[0]?.name === 'key', false, text)
})

test('the offline commands use the same names', () => {
  assert.deepEqual(planLocal('press ctrl+shift+n')[0], press('primary+shift+n'))
  assert.deepEqual(planLocal('バックスペースを3回押して')[0], press('backspace', 3))
  assert.deepEqual(planLocal('按下 回车')[0], press('enter'))
  assert.throws(() => planLocal('press ctrl+bogus'), /不支持这个按键组合/)
})

test('people see the names printed on their keyboard', () => {
  assert.equal(keyLabel('primary+shift+n', 'win32'), 'Ctrl+Shift+N')
  assert.equal(keyLabel('win+d', 'win32'), 'Win+D')
  assert.equal(keyLabel('primary+plus', 'win32'), 'Ctrl++')
  assert.equal(keyLabel('pagedown', 'win32'), 'PageDown')
  assert.equal(keyLabel('hankaku', 'win32'), '半角/全角')
  assert.equal(keyLabel('primary+c', 'darwin'), '⌘C')
  assert.equal(keyLabel('alt+shift+left', 'darwin'), '⌥⇧←')
  assert.equal(keyLabel('something else', 'win32'), 'something else')
})

// 名前で言われたキーはモデルを通さず押す。そのせいで、確認の回数が増えても減ってもいけない。
test('naming a key asks for approval exactly when the same key from a model would', async () => {
  const { Session } = await import('../src/session.mjs')
  const outcome = async (goal, key, askPolicy, voice, quick) => {
    const pressed = []
    let asked = false, planned = false
    const session = new Session(
      {
        perform: (a) => pressed.push(a.key),
        focusToken: () => 'w1',
        focusName: () => 'メモ帳',
        plan: async (task) => {
          planned = true
          task.observe({ hash: 'h' + pressed.length })
          return [task.history.length ? { name: 'done', text: 'OK' } : { name: 'key', key }]
        },
      },
      (state) => { asked ||= state.phase === 'review' },
    )
    session.config = { ...session.config, desktop: true, mode: 'vision', brain: 'single', askPolicy, guide: false, countdown: false, quick }
    const run = session.submit(goal, { voice }).catch(() => {})
    for (let i = 0; i < 40 && !asked && session.state.phase !== 'done'; i++) await new Promise((r) => setTimeout(r, 2))
    session.stop()
    await run
    assert.equal(planned, !quick, goal)
    return asked ? 'asks' : pressed.join()
  }
  const seen = new Set()
  for (const [goal, key] of Object.entries({
    エンターを押して: 'enter', 'Ctrl+Cを押して': 'primary+c', コピーして: 'primary+c', 貼り付けて: 'primary+v', 切り取って: 'primary+x',
    'Alt+F4を押して': 'alt+f4', 'F5を押して': 'f5', 'F2を押して': 'f2', 下矢印を押して: 'down', 'Alt+Tabを押して': 'alt+tab',
  }))
    for (const policy of ['always', 'smart', 'turbo', 'full'])
      for (const voice of [false, true]) {
        const direct = await outcome(goal, key, policy, voice, true)
        assert.equal(direct, await outcome(goal, key, policy, voice, false), [goal, policy, voice].join())
        seen.add(policy + ':' + direct)
      }
  assert.ok(seen.has('turbo:primary+c') && seen.has('turbo:asks') && seen.has('full:alt+f4') && !seen.has('always:enter'))
})
