// 音声入力のマイクを選ぶ。画面の試験は、Chromeの模擬マイクを本物の仕組みで開いて確かめる。
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { once } from 'node:events'
import { chromium } from 'playwright-core'
import { micPermissions } from '../desktop/voice-readiness.mjs'
import { start } from '../tools/demo.mjs'
import { listMicrophones } from '../ui/media.mjs'
import { findMicrophone, micOptions, readMicChoice, saveMicChoice } from '../ui/mic-choice.mjs'

const headset = { deviceId: 'a1', label: 'Headset (046d:0a8f)' }
const webcam = { deviceId: 'b2', label: 'Webcam' }

test('名前は録音していないときも読めるが、録音は聞き取り中しか通さない', () => {
  const win = {}
  let capturing = false
  const { check, request } = micPermissions({ isOwn: (wc) => wc === win, capturing: () => capturing })
  const ask = (wc, permission, details) => {
    let answer
    request(wc, permission, (ok) => (answer = ok), details)
    return answer
  }
  assert.equal(check(win, 'media', '', { mediaType: 'audio' }), true)
  assert.equal(ask(win, 'media', { mediaTypes: ['audio'] }), false)
  capturing = true
  assert.equal(ask(win, 'media', { mediaTypes: ['audio'] }), true)
  // カメラ、画面の共有、ほかの窓、ほかの許可は、聞き取り中でも断る。
  for (const mediaTypes of [['video'], ['audio', 'video'], [], undefined]) {
    assert.equal(ask(win, 'media', { mediaTypes }), false, String(mediaTypes))
  }
  assert.equal(ask({}, 'media', { mediaTypes: ['audio'] }), false)
  assert.equal(ask(win, 'geolocation', { mediaTypes: ['audio'] }), false)
  assert.equal(check(win, 'media', '', { mediaType: 'video' }), false)
  assert.equal(check({}, 'media', '', { mediaType: 'audio' }), false)
  assert.equal(check(win, 'notifications', '', {}), false)
})

test('Windowsの「通信」は、同じマイクの別名なので一覧に出さない', async () => {
  const enumerateDevices = async () => [
    { kind: 'audioinput', deviceId: 'default', label: 'Default - Webcam' },
    { kind: 'audioinput', deviceId: 'communications', label: 'Communications - Webcam' },
    { kind: 'audioinput', ...webcam },
  ]
  assert.deepEqual(await listMicrophones({ enumerateDevices }), [webcam])
})

test('番号が変わっても、同じ名前が1つだけなら同じマイクとみなす', () => {
  assert.equal(findMicrophone([headset, webcam], null), null)
  assert.equal(findMicrophone([headset, webcam], { ...webcam }), webcam)
  const moved = { deviceId: 'z9', label: headset.label }
  assert.equal(findMicrophone([moved, webcam], headset), moved)
  // どちらか分からないとき、名前がないときは、勝手に決めない。
  assert.equal(findMicrophone([moved, { ...moved, deviceId: 'y8' }], headset), null)
  assert.equal(findMicrophone([{ deviceId: 'z9', label: '' }], { deviceId: 'a1', label: '' }), null)
  assert.equal(findMicrophone([webcam], headset), null)
})

test('一覧は読みやすい名前で出し、同じ名前になるときだけ番号を残す', () => {
  assert.deepEqual(micOptions([headset, webcam]), [
    { deviceId: 'a1', name: 'Headset' },
    { deviceId: 'b2', name: 'Webcam' },
  ])
  const twin = { deviceId: 'c3', label: 'Headset (046d:0a90)' }
  assert.deepEqual(micOptions([headset, twin]).map((o) => o.name), [headset.label, twin.label])
  assert.deepEqual(micOptions([{ deviceId: 'd4', label: '' }]), [{ deviceId: 'd4', name: '' }])
})

test('選んだマイクを覚え、壊れた記録は既定として扱う', () => {
  const store = new Map()
  const storage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => void store.set(k, v),
    removeItem: (k) => void store.delete(k),
  }
  assert.equal(readMicChoice(storage), null)
  saveMicChoice(headset, storage)
  assert.deepEqual(readMicChoice(storage), headset)
  saveMicChoice(null, storage)
  assert.equal(store.size, 0)
  for (const broken of ['{', 'null', '[]', '{"deviceId":3}', '{"deviceId":""}']) {
    store.set('microphone', broken)
    assert.equal(readMicChoice(storage), null, broken)
  }
  const locked = { getItem() { throw new Error('locked') }, setItem() { throw new Error('locked') }, removeItem() { throw new Error('locked') } }
  assert.equal(readMicChoice(locked), null)
  assert.doesNotThrow(() => saveMicChoice(headset, locked))
  assert.doesNotThrow(() => saveMicChoice(null, locked))
})

const chrome = [
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
].filter(Boolean).find(existsSync)

async function open(t, { saved, desktop = true } = {}) {
  const server = start(0)
  await once(server, 'listening')
  t.after(() => server.close())
  const browser = await chromium.launch({
    executablePath: chrome,
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
  })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 760, height: 760 }, locale: 'ja', bypassCSP: true })
  page.setDefaultTimeout(5000)
  // 見本用のサーバーは録音の部品を配らないので、ここで渡す。
  await page.addInitScript((source) => {
    const add = AudioWorklet.prototype.addModule
    AudioWorklet.prototype.addModule = function () {
      return add.call(this, URL.createObjectURL(new Blob([source], { type: 'text/javascript' })))
    }
  }, readFileSync(new URL('../ui/audio-worklet.js', import.meta.url), 'utf8'))
  await page.addInitScript(({ saved, desktop }) => {
    if (saved && !sessionStorage.seeded) {
      sessionStorage.seeded = '1'
      localStorage.setItem('microphone', JSON.stringify(saved))
    }
    window.calls = []
    window.sky = {
      listen: (fn) => ((window.emit = fn), () => {}),
      audio() {},
      reply() {},
      call: async (op, data) => {
        window.calls.push([op, data])
        if (op === 'mic') return data === true || data?.ptt ? 16000 : undefined
        if (op === 'testMic') return data === true
        if (op !== 'boot') return {}
        return {
          platform: 'win32', voice: true, speechPack: 'zh-en', speechPacks: [{ id: 'zh-en', installed: true, active: true }],
          defaultVisionSlot: 'chat', displays: [{ id: '1', primary: true, bounds: { x: 0, y: 0, width: 1440, height: 900 }, scaleFactor: 1 }],
          connection: { canPersist: true, source: 'saved', unreadable: false, hasSaved: true },
          settings: { mode: desktop ? 'vision' : 'local', desktop, guide: false, speed: 'fast', askPolicy: 'turbo' },
          shortcuts: { supported: true, globalPttSupported: true, globalPttEnabled: true,
            active: { toggle: 'Control+Shift+Space', globalPtt: 'CommandOrControl+Alt+Space' },
            defaults: { toggle: 'Control+Shift+Space', globalPtt: 'CommandOrControl+Alt+Space' }, status: {} },
          capsule: { mode: 'panel', popoverDirection: 'down' }, updater: { version: '0.7.1', phase: 'idle' },
        }
      },
    }
  }, { saved, desktop })
  await page.goto(`http://127.0.0.1:${server.address().port}/ui/index.html?lang=ja`)
  await page.waitForSelector('body[data-ready=yes]')
  const opened = async () => {
    await page.waitForFunction(() => window.calls.some(([op, d]) => op === 'micState' && d.event === 'opened'))
    return page.evaluate(() => {
      const last = window.calls.filter(([op, d]) => op === 'micState' && d.event === 'opened').at(-1)[1]
      window.calls.length = 0
      return last.label
    })
  }
  return { page, opened, send: (op, data) => page.evaluate(([op, data]) => window.emit(op, data), [op, data]) }
}
const names = (page, id) => page.locator(`${id} option`).allTextContents()

test('設定でマイクを選ぶと、次の聞き取りから、再起動したあとも、そのマイクを使う', { skip: !chrome }, async (t) => {
  const { page, opened } = await open(t)
  await page.click('#config')
  await page.waitForFunction(() => document.querySelectorAll('#micDevice option').length > 2)
  const list = await names(page, '#micDevice')
  assert.equal(list[0], 'システムの既定')
  assert.equal(await page.locator('#micDevice').inputValue(), '')
  assert.equal(await page.locator('#micNote').isVisible(), false)
  await page.selectOption('#micDevice', { label: 'Fake Audio Input 2' })
  await page.click('#closeSettings')
  await page.click('#mic')
  assert.equal(await opened(), 'Fake Audio Input 2')

  await page.reload()
  await page.waitForSelector('body[data-ready=yes]')
  await page.click('#mic')
  assert.equal(await opened(), 'Fake Audio Input 2')
})

test('押しながら話すときも、選んだマイクを使う', { skip: !chrome }, async (t) => {
  const { page, send } = await open(t)
  await page.click('#config')
  await page.selectOption('#micDevice', { label: 'Fake Audio Input 1' })
  await page.click('#closeSettings')
  // ほかのアプリの上で使うキーは、本体からの合図で開く。
  await page.evaluate(() => {
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    window.asked = []
    navigator.mediaDevices.getUserMedia = (c) => (window.asked.push(c.audio.deviceId?.exact ?? ''), real(c))
  })
  const chosen = await page.evaluate(() => JSON.parse(localStorage.microphone).deviceId)
  await send('globalPttStart', { pttId: 'p1', sampleRate: 16000 })
  await page.waitForFunction(() => window.asked.length > 0)
  assert.deepEqual(await page.evaluate(() => window.asked), [chosen])
})

test('つながっていないマイクは、そう出したうえで既定のマイクに切り替える', { skip: !chrome }, async (t) => {
  const { page, opened } = await open(t, { saved: { deviceId: 'gone', label: '会議用マイク (1234:abcd)' } })
  await page.click('#config')
  await page.waitForFunction(() => document.querySelectorAll('#micDevice option').length > 2)
  const shown = await page.locator('#micDevice option:checked').textContent()
  assert.match(shown, /会議用マイク/)
  assert.match(shown, /未接続/)
  assert.match(await page.locator('#micNote').textContent(), /つながっていない.*既定/)
  await page.click('#closeSettings')
  await page.click('#mic')
  assert.match(await opened(), /Default/)
  assert.match(await page.locator('#voiceTranscript').textContent(), /つながっていない.*既定/)
  // 選び直せば、つながっていないものは一覧から消える。
  await page.click('#mic')
  await page.evaluate(() => window.emit('endMic'))
  await page.click('#config')
  await page.selectOption('#micDevice', '')
  assert.doesNotMatch((await names(page, '#micDevice')).join(), /会議用/)
  assert.equal(await page.locator('#micNote').isVisible(), false)
  assert.equal(await page.evaluate(() => localStorage.getItem('microphone')), null)
})

test('設定を開いている間に抜き差ししても、一覧がすぐ変わる', { skip: !chrome }, async (t) => {
  const { page } = await open(t)
  await page.click('#config')
  await page.waitForFunction(() => document.querySelectorAll('#micDevice option').length > 2)
  await page.selectOption('#micDevice', { label: 'Fake Audio Input 2' })
  await page.evaluate(() => {
    const real = navigator.mediaDevices.enumerateDevices.bind(navigator.mediaDevices)
    navigator.mediaDevices.enumerateDevices = async () => (await real()).filter((d) => d.label !== 'Fake Audio Input 2')
    navigator.mediaDevices.dispatchEvent(new Event('devicechange'))
  })
  await page.waitForFunction(() => /未接続/.test(document.querySelector('#micDevice').selectedOptions[0].textContent))
  assert.equal(await page.locator('#micNote').isVisible(), true)
})

test('初期設定のマイクのテストでも選べ、選んだマイクを試す', { skip: !chrome }, async (t) => {
  const { page } = await open(t, { desktop: false })
  await page.evaluate(() => {
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    window.asked = []
    navigator.mediaDevices.getUserMedia = (c) => (window.asked.push(c.audio.deviceId?.exact ?? ''), real(c))
  })
  await page.waitForFunction(() => document.querySelectorAll('#wizMicDevice option').length > 2)
  const pickMic = (label) => page.evaluate((label) => {
    const select = document.querySelector('#wizMicDevice')
    select.value = [...select.options].find((o) => o.textContent === label).value
    select.dispatchEvent(new Event('change'))
    return select.value
  }, label)
  const chosen = await pickMic('Fake Audio Input 2')
  assert.equal(await page.locator('#micDevice').inputValue(), chosen)
  await page.evaluate(() => document.querySelector('#wizTestMic').click())
  await page.waitForFunction(() => window.asked.length > 0)
  assert.deepEqual(await page.evaluate(() => window.asked), [chosen])
  // テスト中に選び直したら、前のマイクのテストは止める。
  await page.waitForFunction(() => !document.querySelector('#wizMicLevel').hidden)
  await pickMic('Fake Audio Input 1')
  assert.equal(await page.locator('#wizMicLevel').getAttribute('hidden'), '')
})

test('聞き取り中に抜いたら、既定のマイクで続け、切り替えたことを出す', { skip: !chrome }, async (t) => {
  const { page, opened } = await open(t)
  await page.click('#config')
  await page.selectOption('#micDevice', { label: 'Fake Audio Input 2' })
  await page.click('#closeSettings')
  await page.evaluate(() => {
    const media = navigator.mediaDevices
    const ask = media.getUserMedia.bind(media)
    const list = media.enumerateDevices.bind(media)
    media.getUserMedia = async (c) => (window.stream = await ask(c))
    window.unplug = () => {
      media.enumerateDevices = async () => (await list()).filter((d) => d.label !== 'Fake Audio Input 2')
      const [track] = window.stream.getAudioTracks()
      track.onended()
      media.dispatchEvent(new Event('devicechange'))
    }
  })
  await page.click('#mic')
  assert.equal(await opened(), 'Fake Audio Input 2')
  await page.evaluate(() => window.unplug())
  await page.waitForFunction(() => window.calls.some(([op, d]) => op === 'micState' && d.event === 'reconnected'))
  assert.match(await page.locator('#voiceTranscript').textContent(), /つながっていない.*既定/)
  assert.equal(await page.locator('#mic').getAttribute('aria-pressed'), 'true')
  // つなぎ直せば、次からまた選んだマイクに戻る。
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.microphone).label), 'Fake Audio Input 2')
})

test('つながっていないマイクのテストは、別のマイクで「使えます」と言わない', { skip: !chrome }, async (t) => {
  const { page } = await open(t, { desktop: false, saved: { deviceId: 'gone', label: '会議用マイク' } })
  await page.evaluate(() => {
    const ask = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia = async (c) => (window.stream = await ask(c))
    document.querySelector('#wizTestMic').click()
  })
  await page.waitForFunction(() => /つながっていません/.test(document.querySelector('#wizVoiceNote').textContent))
  // 代わりに開いたマイクも、開いたままにしない。
  assert.equal(await page.evaluate(() => window.stream.getAudioTracks()[0].readyState), 'ended')
  assert.deepEqual(await page.evaluate(() => window.calls.filter(([op]) => op === 'testMic').at(-1)), ['testMic', false])
})
