// Skydive が自分のモデルやこのPCのことを答え、権限以外の設定を変えられること。
import test from 'node:test'
import assert from 'node:assert/strict'
import { Session } from '../src/session.mjs'
import { action, describe, parseResult, visibleOnly } from '../src/actions.mjs'
import { plannerInstructions, requestText } from '../desktop/vision.mjs'
import { ACTION_OUTPUT_SCHEMA } from '../desktop/codex-planner.mjs'
import { createSystemInfo } from '../desktop/system-info.mjs'
import { createAfterTask, createAssistantSettings } from '../desktop/assistant-settings.mjs'
import { matchMicrophone } from '../ui/mic-choice.mjs'

const done = (text) => ({ name: 'done', text })
const lookup = (topic) => ({ name: 'lookup', topic })
const setting = (item, value) => ({ name: 'setting', item, value })

// --- 操作の形 ---

test('問い合わせと設定変更は、ほかのアプリに触らない操作として受け付ける', () => {
  assert.deepEqual(parseResult('{"actions":[{"name":"lookup","topic":"computer"}]}'), [lookup('computer')])
  assert.deepEqual(action(setting('language', 'en')), setting('language', 'en'))
  // 真偽値や数で返ってきても、文字にそろえる
  assert.deepEqual(action(setting('openAtLogin', true)), setting('openAtLogin', 'true'))
  assert.deepEqual(parseResult('{"actions":[{"action":"setting","item":"language","value":"en"}]}'), [setting('language', 'en')])
  assert.ok(visibleOnly.has('lookup') && visibleOnly.has('setting'))
  assert.throws(() => action(lookup('passwords')))
  assert.throws(() => action({ name: 'lookup' }))
  assert.throws(() => action({ name: 'setting', value: 'en' }))
  assert.throws(() => action({ name: 'setting', item: 'language' }))
})

test('同じ問い合わせの繰り返しを見分けられるように、説明文に中身が入る', () => {
  assert.notEqual(describe(lookup('computer')), describe(lookup('network')))
  assert.notEqual(describe(setting('language', 'en')), describe(setting('language', 'ja')))
})

// --- モデルに渡す内容 ---

const planned = (extra) => ({ goal: '使っているモデルは?', config: { desktop: true }, history: [], rounds: 1, memory: [], ...extra })

test('自分のことと問い合わせの結果が、モデルへの依頼に入る', () => {
  const assistant = { app: 'Jinzo-Skydive', model: 'example/model-1' }
  const appResults = [{ request: lookup('computer'), result: { memory: { totalGB: 32 } } }]
  const sent = JSON.parse(requestText(planned({ assistant, appResults })))
  assert.deepEqual(sent.skydive, assistant)
  assert.deepEqual(sent.appResults, appResults)
  const plain = JSON.parse(requestText(planned()))
  assert.equal('skydive' in plain, false)
  assert.equal('appResults' in plain, false)
  const prompt = plannerInstructions(planned())
  assert.match(prompt, /"name":"lookup"/)
  assert.match(prompt, /"name":"setting"/)
  // 位置を確かめるだけの役には渡さない
  const reviewer = { ...planned({ assistant, appResults }), reviewing: true }
  assert.equal('skydive' in JSON.parse(requestText(reviewer)), false)
  assert.doesNotMatch(plannerInstructions(reviewer), /lookup/)
})

test('Codex の出力の型でも、新しい操作を返せる', () => {
  const item = ACTION_OUTPUT_SCHEMA.properties.actions.items
  assert.ok(item.properties.name.enum.includes('lookup') && item.properties.name.enum.includes('setting'))
  for (const field of ['topic', 'item', 'value']) assert.ok(item.required.includes(field) && item.properties[field], field)
})

// --- 作業の流れ ---

function run(rounds, { host = {}, config = {} } = {}) {
  const calls = [], states = [], seen = []
  const session = new Session({
    perform: (a) => { calls.push(['perform', a.name]) },
    focusToken: () => 'w1',
    focusName: () => 'Notes',
    lookup: async (topic) => { calls.push(['lookup', topic]); return { topic, answer: 42 } },
    changeSetting: async (item, value) => { calls.push(['setting', item, value]); return { ok: true, value } },
    plan(task) {
      // 画面は変わらない
      task.observe({ hash: 'same-frame' })
      seen.push(task.appResults)
      return rounds[task.rounds - 1] ?? [done('おわり')]
    },
    ...host,
  }, (s) => states.push(s))
  session.config = {
    ...session.config, desktop: true, mode: 'vision', brain: 'single', askPolicy: 'turbo', turboAutoSend: false,
    countdown: false, quick: false, ...config,
  }
  return { session, calls, states, seen, last: () => states.at(-1), asked: () => states.filter((s) => s.phase === 'review') }
}

async function finish(session, work) {
  const timer = setTimeout(() => session.stop(), 4000)
  await work
  clearTimeout(timer)
}

test('PCのことを聞くと、画面を操作せずに調べて答える', async () => {
  const t = run([[lookup('computer')], [done('メモリは42GBです')]])
  await finish(t.session, t.session.submit('このPCのメモリは何GB?'))
  assert.deepEqual(t.calls, [['lookup', 'computer']])
  assert.deepEqual(t.seen[1], [{ request: lookup('computer'), result: { topic: 'computer', answer: 42 } }])
  assert.equal(t.last().phase, 'done')
  assert.equal(t.last().text, 'メモリは42GBです')
  assert.equal(t.asked().length, 0)
})

test('案内のみでも、調べることはできる', async () => {
  const t = run([[lookup('settings')], [done('表示言語は日本語です')]], { config: { guide: true, askPolicy: 'always' } })
  await finish(t.session, t.session.submit('今の設定を教えて'))
  assert.deepEqual(t.calls, [['lookup', 'settings']])
  assert.equal(t.last().text, '表示言語は日本語です')
})

test('調べられなかったときは、作業を止めずにモデルへ伝える', async () => {
  const t = run([[lookup('network')], [done('調べられませんでした')]], {
    host: { lookup: async () => { throw Error('no adapter') } },
  })
  await finish(t.session, t.session.submit('IPアドレスは?'))
  assert.deepEqual(t.seen[1], [{ request: lookup('network'), result: { ok: false, reason: 'no adapter' } }])
  assert.equal(t.last().phase, 'done')
})

test('設定を変えると、結果を見てから報告する', async () => {
  // 同じ返事に入っていた「変えました」は、結果を見る前の言葉なので使わない
  const t = run([[setting('language', 'en'), done('先走りの報告')], [done('表示言語を英語に変更しました')]])
  await finish(t.session, t.session.submit('表示言語を英語に変えて'))
  assert.deepEqual(t.calls, [['setting', 'language', 'en']])
  assert.deepEqual(t.seen[1], [{ request: setting('language', 'en'), result: { ok: true, value: 'en' } }])
  assert.equal(t.last().phase, 'done')
  assert.equal(t.last().text, '表示言語を英語に変更しました')
  assert.equal(t.asked().length, 0)
})

test('変えられなかったのに「変更しました」とは報告させない', async () => {
  const t = run([[setting('language', 'fr')], [done('変更しました')]], {
    host: { changeSetting: async () => ({ ok: false, reason: 'unknown language' }) },
  })
  await finish(t.session, t.session.submit('表示言語をフランス語に変えて'))
  assert.notEqual(t.last().text, '変更しました')
})

test('手順ごとに確認なら聞いてから変え、断られたら変えない', async () => {
  const yes = run([[setting('language', 'en')], [done('英語にしました')]], { config: { askPolicy: 'always' } })
  const work = yes.session.submit('表示言語を英語に変えて')
  while (yes.session.state.phase !== 'review') await new Promise((r) => setTimeout(r, 5))
  assert.deepEqual(yes.calls, [])
  yes.session.review(yes.session.state.id, true)
  await finish(yes.session, work)
  assert.deepEqual(yes.calls, [['setting', 'language', 'en']])

  const no = run([[setting('language', 'en')]], { config: { askPolicy: 'always' } })
  const refused = no.session.submit('表示言語を英語に変えて')
  while (no.session.state.phase !== 'review') await new Promise((r) => setTimeout(r, 5))
  no.session.stop()
  await refused
  assert.deepEqual(no.calls, [])
})

test('フルアクセスは聞かずに変える', async () => {
  const t = run([[setting('openAtLogin', 'true')], [done('設定しました')]], { config: { askPolicy: 'full' } })
  await finish(t.session, t.session.submit('ログイン時に起動するようにして'))
  assert.equal(t.asked().length, 0)
  assert.deepEqual(t.calls, [['setting', 'openAtLogin', 'true']])
})

test('案内のみと予行では、設定を変えない', async () => {
  for (const config of [{ guide: true, askPolicy: 'always' }, { dryRun: true, askPolicy: 'always' }]) {
    const t = run([[setting('language', 'en')], [done('このモードでは変えられません')]], { config })
    await finish(t.session, t.session.submit('英語表示にできる?'))
    assert.deepEqual(t.calls, [], JSON.stringify(config))
    assert.equal(t.seen[1][0].result.ok, false)
  }
})

test('クリックのあとに調べても、「画面が変わらない」と誤って止まらない', async () => {
  let frame = 0
  const rounds = [[{ name: 'click', x: 300, y: 300 }], [lookup('computer')], [done('開いて、調べました')]]
  const t = run(rounds, {
    host: {
      perform() { frame++ },
      plan(task) {
        task.observe({ hash: 'frame-' + frame })
        return rounds[task.rounds - 1]
      },
    },
  })
  await finish(t.session, t.session.submit('メモ帳を開いてから、PCの情報を調べて'))
  assert.equal(t.last().phase, 'done')
  assert.equal(t.last().text, '開いて、調べました')
})

test('同じことを調べ続けたら止まる', async () => {
  const t = run(Array(30).fill([lookup('computer')]))
  await finish(t.session, t.session.submit('PCの情報を調べて'))
  assert.ok(t.calls.length < 8, String(t.calls.length))
  assert.notEqual(t.last().phase, 'done')
})

// --- 設定 ---

function settings(overrides = {}) {
  const log = [], later = []
  const shortcuts = { toggle: 'Control+Alt+J', globalPtt: 'Control+Alt+Space' }
  const api = createAssistantSettings({
    platform: 'win32',
    version: () => '0.7.1',
    language: () => 'ja',
    model: () => ({ model: 'example/model-1', server: 'http://127.0.0.1:8000' }),
    speech: () => ({
      speechPack: 'haas',
      speechPacks: [
        { id: 'zh-en', modelName: 'zip-1', installed: true, sizeLabel: '134 MB' },
        { id: 'haas', modelName: 'haas-file-1', installed: true, sizeLabel: '504 MB' },
        { id: 'qwen3', modelName: 'qwen-1', installed: false, sizeLabel: '838 MB' },
      ],
    }),
    mode: () => 'turbo',
    ui: async (op, value) => {
      log.push([op, value])
      if (op === 'appSettings') return { language: 'ja', microphone: 'default', microphones: ['Jabra', 'Realtek'] }
      return { ok: true }
    },
    shortcuts: () => ({ values: shortcuts }),
    setShortcut: (slot, keys) => {
      log.push(['shortcut', slot, keys])
      if (keys === 'Control+Alt+X') return { ok: false, errors: { [slot]: { reason: 'os-conflict', message: '已被占用' } } }
      shortcuts[slot] = keys
      return { ok: true }
    },
    tray: () => ({ openAtLogin: false, openAtLoginSupported: true, listenAtStart: false }),
    setTray: (patch) => { log.push(['tray', patch]); return patch },
    checkModel: async (id) => { log.push(['check', id]); return { ok: id !== 'missing', reason: 'not found' } },
    useModel: (id) => { log.push(['use', id]) },
    reload: () => { log.push(['reload']) },
    afterTask: (work) => later.push(work),
    ...overrides,
  })
  return { api, log, later }
}

test('毎回渡す自分の情報に、モデルと音声認識の正式な名前が入る', () => {
  const facts = settings().api.facts()
  assert.equal(facts.model, 'example/model-1')
  assert.equal(facts.version, '0.7.1')
  assert.equal(facts.interfaceLanguage, 'ja')
  assert.match(JSON.stringify(facts.speechRecognition), /Haas-ja v1\.5/)
  assert.match(JSON.stringify(facts.speechRecognition), /haas-file-1/)
})

test('設定の一覧に、今の値と選べる値が入る', async () => {
  const { items, onlyThePerson } = await settings().api.describe()
  assert.deepEqual(Object.keys(items).sort(), [
    'language', 'listenAtStart', 'microphone', 'model', 'openAtLogin', 'speechPack', 'talkShortcut', 'toggleShortcut',
  ])
  assert.deepEqual(items.microphone, { value: 'default', choices: ['default', 'Jabra', 'Realtek'] })
  assert.equal(items.language.value, 'ja')
  assert.equal(items.talkShortcut.value, 'Control+Alt+Space')
  assert.match(JSON.stringify(items.speechPack.choices), /838 MB/)
  assert.match(JSON.stringify(onlyThePerson), /approval mode/i)
})

test('権限のモード、APIキー、OSの許可は変えられない', async () => {
  const { api, log, later } = settings()
  for (const item of ['mode', 'askPolicy', 'approvalMode', 'fullAccess', 'guide', 'apiKey', 'token', 'permissions', 'constructor', '__proto__']) {
    const result = await api.change(item, 'full')
    assert.equal(result.ok, false, item)
    assert.match(result.reason, /only the person/i, item)
  }
  assert.deepEqual(log, [])
  assert.deepEqual(later, [])
})

test('表示言語は画面に伝え、作業が終わってから切り替える', async () => {
  const { api, log, later } = settings()
  assert.equal((await api.change('language', 'en')).ok, true)
  assert.deepEqual(log, [['applySetting', { item: 'language', value: 'en' }]])
  assert.equal(later.length, 1)
  later[0]()
  assert.deepEqual(log.at(-1), ['reload'])
  const wrong = await api.change('language', 'fr')
  assert.equal(wrong.ok, false)
  assert.match(wrong.reason, /ja, en, es, pt, zh/)
  assert.equal(later.length, 1)
})

test('音声パックとマイクを変える。知らない名前は選べる値を返す', async () => {
  const { api, log } = settings()
  assert.equal((await api.change('speechPack', 'Qwen3-ASR')).ok, true)
  assert.deepEqual(log.at(-1), ['applySetting', { item: 'speechPack', value: 'qwen3' }])
  assert.match((await api.change('speechPack', 'nothing')).reason, /zh-en, haas, qwen3, multilingual/)
  assert.equal((await api.change('microphone', 'Jabra')).ok, true)
  assert.deepEqual(log.at(-1), ['applySetting', { item: 'microphone', value: 'Jabra' }])
  const failing = settings({ ui: async () => ({ ok: false, reason: 'Choose one of: default, Jabra' }) })
  assert.deepEqual(await failing.api.change('microphone', 'x'), { ok: false, reason: 'Choose one of: default, Jabra' })
})

test('キーは読み替えてから変え、使えないキーは理由を返す', async () => {
  const { api, log } = settings()
  const changed = await api.change('talkShortcut', 'ctrl + alt + z')
  assert.equal(changed.ok, true)
  assert.equal(log.at(-1)[1], 'globalPtt')
  assert.match(log.at(-1)[2], /Alt\+Z$/)
  // 画面用の中国語の文ではなく、モデルが読める理由を返す
  assert.deepEqual(await api.change('toggleShortcut', 'Ctrl+Alt+X'), { ok: false, reason: 'Another app already uses these keys.' })
  const count = log.length
  assert.equal((await api.change('talkShortcut', 'なにか')).ok, false)
  assert.equal(log.length, count)
})

test('ログイン時の起動と、起動時の聞き取りは、はい・いいえだけを受け付ける', async () => {
  const { api, log } = settings()
  assert.deepEqual(await api.change('openAtLogin', 'true'), { ok: true, value: true })
  assert.deepEqual(log.at(-1), ['tray', { openAtLogin: true }])
  assert.deepEqual(await api.change('listenAtStart', 'false'), { ok: true, value: false })
  assert.deepEqual(log.at(-1), ['tray', { listenAtStart: false }])
  assert.equal((await api.change('openAtLogin', 'たぶん')).ok, false)
  // OSに断られたときは、変わっていないと伝える
  const refused = settings({ setTray: () => ({ openAtLogin: false, loginSyncError: '未生效' }) })
  assert.deepEqual(await refused.api.change('openAtLogin', 'true'), { ok: false, reason: 'The system did not accept this change.' })
})

test('モデルは使えると確かめたあと、作業が終わってから切り替える', async () => {
  const { api, log, later } = settings()
  const missing = await api.change('model', 'missing')
  assert.deepEqual(missing, { ok: false, reason: 'not found' })
  assert.equal(later.length, 0)
  assert.equal((await api.change('model', 'example/model-2')).ok, true)
  assert.deepEqual(log, [['check', 'missing'], ['check', 'example/model-2']])
  later[0]()
  assert.deepEqual(log.at(-1), ['use', 'example/model-2'])
})

test('画面を作り直す変更は、作業が終わって少ししてから1回だけ行う', async () => {
  let busy = true
  const log = [], errors = []
  const later = createAfterTask({ busy: () => busy, delay: 15, onError: (e) => errors.push(e.message) })
  const reload = () => { log.push('reload') }
  later.add(reload)
  later.add(async () => { throw Error('offline') })
  later.add(reload)
  await new Promise((r) => setTimeout(r, 60))
  assert.deepEqual(log, [])
  busy = false
  later.settle()
  assert.deepEqual(log, [])
  await new Promise((r) => setTimeout(r, 60))
  assert.deepEqual(log, ['reload'])
  assert.deepEqual(errors, ['offline'])
})

test('マイクは、名前の一部でも1つに決まれば選ぶ', () => {
  const rows = [
    { deviceId: 'a', name: 'マイク (Jabra Evolve2 65)' },
    { deviceId: 'b', name: 'マイク配列 (Realtek Audio)' },
    { deviceId: 'c', name: 'Jabra' },
  ]
  assert.equal(matchMicrophone(rows, 'default').deviceId, '')
  assert.equal(matchMicrophone(rows, 'realtek').deviceId, 'b')
  assert.equal(matchMicrophone(rows, 'jabra').deviceId, 'c')
  assert.equal(matchMicrophone(rows, 'Evolve2').deviceId, 'a')
  assert.equal(matchMicrophone(rows, 'マイク'), null)
  assert.equal(matchMicrophone(rows, 'Yeti'), null)
})

// --- このPCの情報 ---

const GB = 1024 ** 3
const fakeOs = {
  version: () => 'Windows 11 Pro', release: () => '10.0.22631', arch: () => 'x64', hostname: () => 'PC-1',
  cpus: () => Array(16).fill({ model: 'Example CPU 9000  ' }), totalmem: () => 64 * GB, freemem: () => 20 * GB,
  uptime: () => 7200,
  networkInterfaces: () => ({
    Ethernet: [
      { address: '192.0.2.10', family: 'IPv4', internal: false, mac: '00:11:22:33:44:55' },
      { address: 'fe80::1', family: 'IPv6', internal: false, mac: '00:11:22:33:44:55' },
    ],
    Loopback: [{ address: '127.0.0.1', family: 'IPv4', internal: true, mac: '00:00:00:00:00:00' }],
  }),
}
const info = (overrides = {}) => createSystemInfo({
  platform: 'win32',
  os: fakeOs,
  systemVersion: () => '10.0.22631',
  drives: async () => ['C:\\', 'D:\\'],
  statfs: async (path) => ({ bsize: 4096, blocks: (path[0] === 'C' ? 1000 : 2000) * GB / 4096, bavail: 250 * GB / 4096 }),
  graphics: async () => 'ANGLE (NVIDIA, NVIDIA GeForce RTX 5090 (0x00002B85) Direct3D11 vs_5_0 ps_5_0, D3D11)',
  battery: async () => null,
  displays: () => [{ width: 2560, height: 1440, scalePercent: 125, primary: true }],
  run: async () => '"chrome.exe","10","Console","1","200,000 K"\r\n"chrome.exe","11","Console","1","100,000 K"\r\n"System","4","Services","0","144 K"\r\n',
  ...overrides,
})

test('PCの情報に、OS・CPU・メモリ・GPU・ディスクが入る', async () => {
  const c = await info().read('computer')
  assert.match(c.system, /Windows 11 Pro/)
  assert.deepEqual(c.processor, { name: 'Example CPU 9000', threads: 16, architecture: 'x64' })
  assert.deepEqual(c.memory, { totalGB: 64, availableGB: 20 })
  assert.equal(c.graphics, 'NVIDIA GeForce RTX 5090')
  assert.deepEqual(c.disks, [{ drive: 'C:\\', totalGB: 1000, freeGB: 250 }, { drive: 'D:\\', totalGB: 2000, freeGB: 250 }])
  assert.equal(c.battery, 'none')
  assert.equal(c.displays.length, 1)
})

test('一部が調べられなくても、残りは返す', async () => {
  const c = await info({
    graphics: async () => { throw Error('gpu') },
    statfs: () => new Promise(() => {}),
    timeout: 30,
  }).read('computer')
  assert.equal(c.graphics, 'unavailable')
  assert.deepEqual(c.disks, [])
  assert.equal(c.memory.totalGB, 64)
})

test('ネットワークは、外に出ているアドレスだけを返す', async () => {
  const n = await info().read('network')
  assert.deepEqual(n, { computerName: 'PC-1', adapters: [{ name: 'Ethernet', addresses: ['192.0.2.10'] }] })
})

test('メモリを多く使うアプリを、名前ごとにまとめて返す', async () => {
  const p = await info().read('processes')
  assert.deepEqual(p.byMemory[0], { name: 'chrome.exe', processes: 2, memoryMB: 293 })
  const mac = await info({ platform: 'darwin', run: async () => ' 2048 /Applications/Safari.app/Contents/MacOS/Safari\n 1024 /usr/sbin/a b\n' }).read('processes')
  assert.deepEqual(mac.byMemory, [{ name: 'Safari', processes: 1, memoryMB: 2 }, { name: 'a b', processes: 1, memoryMB: 1 }])
})

test('電池の残りを読む。電池のないPCでは「なし」と返す', async () => {
  const mac = (text) => info({ platform: 'darwin', battery: undefined, run: async () => text }).read('computer')
  assert.deepEqual(
    (await mac("Now drawing from 'Battery Power'\n -InternalBattery-0 (id=1)\t85%; discharging; 3:10 remaining present: true\n")).battery,
    { percent: 85, pluggedIn: false },
  )
  assert.equal((await mac("Now drawing from 'AC Power'\n")).battery, 'none')
})

test('このPCで実際に調べても、管理者権限なしで最後まで動く', async () => {
  const real = createSystemInfo({ graphics: async () => '', displays: () => [] })
  const c = await real.read('computer')
  assert.ok(c.memory.totalGB > 0 && c.processor.threads > 0 && c.disks.length > 0, JSON.stringify(c))
  assert.notEqual(c.battery, 'unavailable')
  assert.ok((await real.read('processes')).byMemory.length > 0)
  assert.ok(Array.isArray((await real.read('network')).adapters))
  await assert.rejects(real.read('passwords'))
})
