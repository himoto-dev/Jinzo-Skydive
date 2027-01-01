// 本物の画面をブラウザーで開き、作業中に別のエラーが出たときの見え方を確かめる。
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { once } from 'node:events'
import { chromium } from 'playwright-core'
import { start } from '../tools/demo.mjs'

const chrome = [
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
].filter(Boolean).find(existsSync)

async function open(t, settings = {}, { focused = true } = {}) {
  const server = start(0)
  await once(server, 'listening')
  t.after(() => server.close())
  const browser = await chromium.launch({ executablePath: chrome })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 760, height: 620 }, locale: 'ja' })
  page.setDefaultTimeout(5000)
  if (!focused) await page.addInitScript(() => { document.hasFocus = () => false })
  await page.addInitScript((settings) => {
    window.calls = []
    window.sky = {
      listen: (fn) => ((window.emit = fn), () => {}),
      audio() {},
      reply() {},
      call: async (op, data) => {
        window.calls.push([op, data])
        if (op === 'mic' && data) throw Object.assign(new Error(''), { name: 'NotFoundError', message: 'Requested device not found' })
        if (op === 'workflowPrepareSave' || op === 'workflowDraft') return { name: '週報', steps: [{ action: { name: 'click', x: 1, y: 1 } }] }
        if (op !== 'boot') return {}
        return {
          platform: 'win32', voice: true, speechPack: 'zh-en', speechPacks: [{ id: 'zh-en', installed: true, active: true }],
          defaultVisionSlot: 'chat', displays: [{ id: '1', primary: true, bounds: { x: 0, y: 0, width: 1440, height: 900 }, scaleFactor: 1 }],
          connection: { canPersist: true, source: 'saved', unreadable: false, hasSaved: true },
          settings: { mode: 'vision', desktop: true, guide: false, speed: 'fast', askPolicy: 'turbo', ...settings },
          shortcuts: { supported: true, globalPttSupported: true, globalPttEnabled: true,
            active: { toggle: 'Control+Shift+Space', globalPtt: 'CommandOrControl+Alt+Space' },
            defaults: { toggle: 'Control+Shift+Space', globalPtt: 'CommandOrControl+Alt+Space' }, status: {} },
          capsule: { mode: 'panel', popoverDirection: 'down' }, updater: { version: '0.7.1', phase: 'idle' },
        }
      },
    }
  }, settings)
  await page.goto(`http://127.0.0.1:${server.address().port}/ui/index.html?lang=ja`)
  await page.waitForSelector('body[data-ready=yes]')
  const send = (op, data) => page.evaluate(([op, data]) => window.emit(op, data), [op, data])
  return { page, send }
}

test('作業中に話しかけキーが失敗しても、停止ボタンは残り、理由が日本語で出る', { skip: !chrome }, async (t) => {
  const { page, send } = await open(t)
  const status = () => page.locator('#status').textContent()
  await send('state', { phase: 'running', text: '', goal: '電卓', id: 1 })
  assert.equal(await page.locator('#stop').isVisible(), true)
  await send('globalPttState', { state: 'starting' })
  await send('globalPttState', { state: 'idle', reason: 'start-error', error: { message: '请先开启桌面控制' } })
  assert.equal(await page.locator('#stop').isVisible(), true)
  assert.match(await status(), /[ぁ-ん]/)
  assert.doesNotMatch(await status(), /请先/)
  // 作業していないときは、これまでどおりエラーとして出す。
  await send('state', { phase: 'idle' })
  await send('globalPttState', { state: 'starting' })
  await send('globalPttState', { state: 'idle', reason: 'start-error', error: { message: '请先开启桌面控制' } })
  assert.equal(await page.locator('#panel').getAttribute('data-phase'), 'error')
})

// 変換を確定するEnterで、名前を付けている途中のワークフローが保存されていた。
test('日本語の変換を確定するEnterでは、ワークフローを保存しない', { skip: !chrome }, async (t) => {
  const { page } = await open(t)
  const enter = (isComposing) => page.evaluate((isComposing) => {
    let clicks = 0
    const count = (e) => (clicks++, e.stopImmediatePropagation())
    const button = document.getElementById('wfSaveConfirm')
    button.addEventListener('click', count, { capture: true, once: true })
    document.getElementById('wfName').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing, cancelable: true }))
    button.removeEventListener('click', count, { capture: true })
    return clicks
  }, isComposing)
  assert.equal(await enter(true), 0)
  assert.equal(await enter(false), 1)
})

test('マイクがないときの英語のエラーを、そのまま出さない', { skip: !chrome }, async (t) => {
  const { page } = await open(t)
  await page.locator('#mic').click()
  await page.waitForFunction(() => document.getElementById('panel').dataset.phase === 'error')
  const text = await page.locator('#status').textContent()
  assert.match(text, /マイクの接続を確認/)
})

test('作業中に打ち始めたら操作を待たせ、送るか消すか離れたら続けさせる', { skip: !chrome }, async (t) => {
  const { page, send } = await open(t)
  const typing = () => page.evaluate(() => window.calls.filter(([op]) => op === 'typing').map(([, on]) => on))
  await page.locator('#prompt').fill('電卓で計算して')
  assert.deepEqual(await typing(), [], '作業していないときは知らせない')
  await page.locator('#prompt').fill('')
  await send('state', { phase: 'running', text: '電卓を開いています', goal: '電卓', id: 1 })
  await page.locator('#prompt').click()
  assert.deepEqual(await typing(), [true], '1文字目を打つ前から待つ')
  await page.keyboard.type('や')
  assert.deepEqual(await typing(), [true])
  assert.match(await page.locator('#status').textContent(), /待っています/)
  await send('state', { phase: 'thinking', text: '', goal: '電卓', id: 1 })
  assert.match(await page.locator('#status').textContent(), /待っています/, '状態が変わっても、待っていることがわかる')
  // 消してすぐは、打ち直すかもしれないので少し待つ
  await page.keyboard.press('Backspace')
  assert.deepEqual(await typing(), [true])
  await page.waitForFunction(() => window.calls.some(([op, on]) => op === 'typing' && on === false))
  assert.deepEqual(await typing(), [true, false])
  assert.doesNotMatch(await page.locator('#status').textContent(), /待っています/)
  await page.keyboard.type('やめて')
  await send('windowFocus', false)
  assert.deepEqual(await typing(), [true, false, true, false])
  await send('windowFocus', true)
  await page.keyboard.press('Enter')
  const last = await page.evaluate(() => window.calls.filter(([op]) => ['typing', 'submit'].includes(op)).slice(-2))
  assert.deepEqual(last, [['submit', 'やめて'], ['typing', false]], '先に送ってから、作業を進めさせる')
})

test('入力欄が選ばれていないときは、先にクリックするよう案内する', { skip: !chrome }, async (t) => {
  const { page, send } = await open(t)
  const hint = () => page.locator('#prompt').getAttribute('placeholder')
  await send('windowFocus', false)
  assert.match(await hint(), /クリック/)
  await send('windowFocus', true)
  assert.doesNotMatch(await hint(), /クリック/)
  // 呼び出したら、クリックしなくてもそのまま打てる
  await page.evaluate(() => document.activeElement?.blur())
  await send('windowFocus', false)
  await send('windowFocus', true)
  await page.keyboard.type('電卓')
  assert.equal(await page.locator('#prompt').inputValue(), '電卓')
})

test('起動したとき選ばれていなければ、最初からクリックするよう案内する', { skip: !chrome }, async (t) => {
  const { page } = await open(t, {}, { focused: false })
  assert.match(await page.locator('#prompt').getAttribute('placeholder'), /クリック/)
})

test('打っている途中で作業が入れ替わっても、自動の確認が進んでも、待ち続ける', { skip: !chrome }, async (t) => {
  const { page, send } = await open(t)
  const typing = () => page.evaluate(() => window.calls.filter(([op]) => op === 'typing').map(([, on]) => on))
  await send('state', { phase: 'running', text: '', goal: '電卓', id: 1 })
  await page.locator('#prompt').click()
  await page.keyboard.type('やっぱり')
  assert.deepEqual(await typing(), [true])
  await send('state', { phase: 'thinking', text: '', goal: 'メモ帳', id: 2 })
  assert.deepEqual(await typing(), [true])
  await send('state', { phase: 'review', text: '「保存」をクリックしますか？', goal: 'メモ帳', id: 2, review: '「保存」を押します' })
  assert.deepEqual(await typing(), [true], '確認を待つ間も続ける')
  assert.match(await page.locator('#status').textContent(), /保存/, '確認の文は隠さない')
})
