import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { AudioCoordinator, SpeechTurns } from '../desktop/duplex.mjs'
import { PttSession } from '../desktop/ptt.mjs'
import { SpeechPool } from '../desktop/speech-pool.mjs'
import { getSpeechPack } from '../desktop/speech-packs.mjs'
import { createVoiceReadiness, VoiceOnset } from '../desktop/voice-readiness.mjs'

// Run the host's own microphone code with a recognizer that only answers when told to.
const main = readFileSync(new URL('../desktop/main.mjs', import.meta.url), 'utf8').replaceAll('\r\n', '\n')
const between = (from, to) => {
  const start = main.indexOf(from)
  assert.ok(start >= 0, from)
  const end = main.indexOf(to, start)
  assert.ok(end > start, to)
  return main.slice(start, end)
}
const source = [
  between('function newOnset(', '\nfunction warmSpeech('),
  between('function stopMic(', '\nfunction dispose('),
  between('async function startMic(', '\nfunction permissionHandlers('),
  between("  ipcMain.on('pcm'", "\n  ipcMain.handle('control'"),
  between('function windowControls()', 'function register()'),
  'const host = { cancel(reason) {' + between('\n    lastUndo = null\n    followUpRouter?.cancel?.(reason', '\n  },\n  exit: exitControl') + '} };',
  '({ startMic, stopMic, supersedeSpeech, host, handlers: createControlHandlers(), listening: () => mic })',
].join('\n')

const voice = () => new Float32Array(160).fill(0.05)
const quiet = () => new Float32Array(160)

async function listening({ pack = 'haas', followUpRouter = null } = {}) {
  const sent = []
  const said = []
  const typed = []
  const workers = []
  class Recognizer extends EventEmitter {
    constructor() {
      super()
      workers.push(this)
    }
    postMessage(message) {
      if (message.type === 'start') {
        this.generation = message.generation
        this.emit('message', { generation: message.generation, ready: true })
      }
      if (message.type === 'pcm' && message.onsetId !== undefined) this.onsetId = message.onsetId
      if (message.type === 'close') queueMicrotask(() => this.emit('exit', 0))
    }
    terminate() {}
  }
  const session = {
    task: null,
    controller: null,
    voiceHold: null,
    state: { phase: 'idle' },
    config: { speed: 'normal', mode: 'vision' },
    taken: 0,
    takeOver() {
      this.taken++
      this.controller = null
    },
    resume() {},
    stop() {},
    holdVoiceInput() {
      if (!this.controller) return
      const hold = (this.voiceHold = {})
      const release = () => {
        if (this.voiceHold === hold) this.voiceHold = null
      }
      release.confirm = () => (hold.confirmed = true)
      return release
    },
  }
  let pcm
  const turns = new SpeechTurns({
    takeover: () => session.takeOver(),
    transcript: (text, final) => sent.push(['transcript', { text, final }]),
    submit: (text) => said.push(text),
    stop() {},
    holdInput: () => session.holdVoiceInput(),
  })
  const speech = new SpeechPool(Recognizer)
  const api = runInNewContext(source, {
    mic: false, testingMic: false, openedMicAt: -Infinity, onset: null, offlineOnsetId: undefined, bargeInOnset: null,
    followedLevel: undefined, voiceRun: 0, lastUndo: null, arranging: null, control: null, trayController: null, globalPttController: null,
    yieldController: { cancel: (reason) => sent.push(['yield', reason]) }, followUpRouter, workflowRunner: null, controlNumbers: {}, setup: null,
    win: {}, dialog: {}, systemPreferences: {}, macBundle: {}, process: { platform: 'win32' }, performance, Float32Array,
    createMacPermissionRequest: () => undefined, holdPointedControl() {}, fault: assert.fail, timing() {}, mark() {},
    grid: { clear() {} }, stableFinal: { reset() {} }, activeSpeechConfig: () => ({ ready: true, path: 'fixture', speed: 'normal', pack, language: 'ja' }),
    getSpeechPack, VoiceOnset, session, turns, speech,
    audio: new AudioCoordinator(),
    ptt: new PttSession({ session }),
    voiceReadiness: createVoiceReadiness(),
    send: (...event) => sent.push(event),
    valid: () => true,
    ipcMain: { on: (_, fn) => (pcm = fn) },
    // Changing the mode rebuilds the desktop control, which closes the microphone.
    configure: async (settings) => {
      api.stopMic('dispose')
      session.config = { ...session.config, ...settings }
    },
    layoutCommand: () => null,
    routeFinalUtterance: async (text) => typed.push(text),
  })
  await api.startMic()
  const worker = workers[0]
  return {
    ...api, sent, said, typed, session, speech,
    hear: (packet, count) => {
      for (let i = 0; i < count; i++) pcm({}, packet())
    },
    // Any other message of the recognizer, tagged the same way.
    report: (message) => worker.emit('message', { generation: worker.generation, onsetId: worker.onsetId, ...message }),
    // What the recognizer makes of the audio it was given, tagged as that audio was.
    utterance: () => {
      const { generation, onsetId } = worker
      return (text) => worker.emit('message', { generation, text, final: true, onsetId })
    },
    closed: () => sent.filter(([op]) => op === 'endMic').length,
    end: () => {
      api.stopMic('test')
      speech.close()
    },
  }
}

for (const [what, act] of [
  ['sending a typed command', (h) => h.handlers.submit('メモ帳を開いて')],
  ['pausing', (h) => h.handlers.pause()],
  ['resuming', (h) => h.handlers.resume()],
  ['a correction that timed out', (h) => {
    h.session.task = { awaitingRevision: true }
    h.host.cancel('timeout')
  }],
]) {
  test(`${what} leaves hands-free listening on`, async () => {
    const h = await listening()
    try {
      await act(h)
      assert.equal(h.listening(), true)
      assert.equal(h.closed(), 0)
      h.hear(voice, 10)
      h.hear(quiet, 40)
      h.utterance()('下にスクロールして')
      assert.deepEqual(h.said, ['下にスクロールして'])
    } finally {
      h.end()
    }
  })
}

test('speech from before a typed command never becomes a command of its own', async () => {
  const h = await listening()
  try {
    h.hear(voice, 10)
    h.hear(quiet, 40)
    const late = h.utterance()
    await h.handlers.submit('メモ帳を開いて')
    late('保存して')
    assert.deepEqual(h.said, [])
    assert.deepEqual(h.typed, ['メモ帳を開いて'])
  } finally {
    h.end()
  }
})

for (const pack of ['haas', 'zh-en']) {
  test(`the rest of a sentence cut off by a typed command is dropped, not the next one (${pack})`, async () => {
    const h = await listening({ pack })
    try {
      h.hear(voice, 10)
      await h.handlers.submit('メモ帳を開いて')
      h.hear(voice, 10)
      h.hear(quiet, 40)
      h.utterance()('して')
      assert.deepEqual(h.said, [])
      h.hear(voice, 10)
      h.hear(quiet, 40)
      h.utterance()('下にスクロールして')
      assert.deepEqual(h.said, ['下にスクロールして'])
    } finally {
      h.end()
    }
  })
}

test('a task that waited for the sentence is paused when a typed command replaces it', async () => {
  const h = await listening()
  try {
    h.session.controller = {}
    h.session.voiceHold = {}
    h.supersedeSpeech()
    assert.equal(h.session.taken, 1)
    assert.equal(h.listening(), true)
  } finally {
    h.end()
  }
})

test('the stop button and Esc still close the microphone', async () => {
  for (const reason of ['stop', 'escape']) {
    const h = await listening()
    try {
      h.stopMic(reason)
      assert.equal(h.listening(), false)
      assert.equal(h.closed(), 1)
    } finally {
      h.end()
    }
  }
})

test('a typed command still ends push-to-talk', async () => {
  const h = await listening()
  try {
    await h.startMic({ ptt: true, pttId: 1 })
    const before = h.closed()
    await h.handlers.submit('メモ帳を開いて')
    assert.equal(h.listening(), false)
    assert.equal(h.closed(), before + 1)
  } finally {
    h.end()
  }
})

test('changing the mode goes back to listening, leaving desktop control does not', async () => {
  const asksToListen = (h) => h.sent.filter(([op]) => op === 'listen').length
  for (const [desktop, listen, expected] of [[true, true, 1], [true, false, 0], [false, true, 0]]) {
    const h = await listening()
    try {
      if (!listen) h.stopMic('stop')
      await h.handlers.configure({ desktop, askPolicy: 'full' })
      assert.equal(asksToListen(h), expected)
      if (expected) assert.ok(h.sent.findIndex(([op]) => op === 'endMic') < h.sent.findIndex(([op]) => op === 'listen'))
    } finally {
      h.end()
    }
  }
})

// A task is running and the microphone stays open in a room that is not silent.
async function working(options) {
  const h = await listening(options)
  h.session.task = { runId: 1 }
  h.session.controller = {}
  h.session.state = { phase: 'running' }
  return h
}

test('a door or a cough does not pause the task', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const h = await working()
  try {
    h.hear(voice, 10)
    h.hear(quiet, 70)
    assert.ok(h.session.voiceHold)
    h.report({ unrecognized: true, silent: true })
    assert.equal(h.session.voiceHold, null)
    t.mock.timers.tick(60000)
    assert.equal(h.session.taken, 0)
  } finally {
    h.end()
  }
})

test('a murmur the recognizer throws away does not pause the task either', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  for (const text of ['えー', 'あ。', 'ん？', 'うーん', 'えっと、', 'ああ', 'um']) {
    const h = await working()
    try {
      h.hear(voice, 10)
      h.hear(quiet, 70)
      h.utterance()(text)
      assert.equal(h.session.voiceHold, null, text)
      t.mock.timers.tick(60000)
      assert.equal(h.session.taken, 0, text)
      assert.deepEqual(h.said, [], text)
    } finally {
      h.end()
    }
  }
})

test('a short answer is still a word', async () => {
  const h = await listening()
  try {
    for (const text of ['はい', 'いいえ', 'うん', '次へ', '前へ。', '保存して']) {
      h.hear(voice, 10)
      h.hear(quiet, 70)
      h.utterance()(text)
    }
    assert.deepEqual(h.said, ['はい', 'いいえ', 'うん', '次へ', '前へ。', '保存して'])
  } finally {
    h.end()
  }
})

test('a faint tick never leaves the task waiting', async () => {
  for (const pack of ['haas', 'zh-en']) {
    const held = []
    const h = await working({
      pack,
      followUpRouter: { freeze: (owner) => held.push(owner), thaw: (owner) => held.splice(held.indexOf(owner), 1) },
    })
    try {
      h.hear(() => new Float32Array(160).fill(0.0006), 20)
      h.hear(() => new Float32Array(160).fill(0.0135), 10)
      assert.equal(held.length > 0, pack === 'zh-en')
      h.hear(() => new Float32Array(160).fill(0.0006), 200)
      assert.deepEqual(held, [], pack)
      assert.equal(h.session.voiceHold, null)
    } finally {
      h.end()
    }
  }
})

test('the input being sent stops only when the sound is speech', async () => {
  const h = await working()
  const yields = () => h.sent.filter(([op]) => op === 'yield').length
  try {
    h.hear(voice, 10)
    assert.equal(h.session.voiceHold.confirmed, undefined)
    assert.equal(yields(), 0)
    h.report({ speech: true })
    assert.equal(h.session.voiceHold.confirmed, true)
    assert.equal(yields(), 1)
  } finally {
    h.end()
  }
})

test('once someone has spoken, a quieter conversation does not even hold the task', async () => {
  const murmur = () => new Float32Array(160).fill(0.02)
  const h = await working()
  try {
    h.hear(murmur, 10)
    assert.ok(h.session.voiceHold)
    h.report({ unrecognized: true, silent: true })
    h.hear(quiet, 40)
    h.report({ text: 'メモ帳を開いて', final: true, level: -24 })
    h.session.controller = {}
    h.hear(murmur, 200)
    assert.equal(h.session.voiceHold, null)
    h.hear(quiet, 40)
    h.hear(voice, 10)
    assert.ok(h.session.voiceHold)
  } finally {
    h.end()
  }
})

test('a remark from further away is pointed out, not carried out', async () => {
  const h = await working()
  try {
    h.hear(voice, 10)
    h.hear(quiet, 70)
    h.report({ unrecognized: true, silent: true, other: true, level: -24 })
    assert.equal(h.session.voiceHold, null)
    assert.equal(h.session.taken, 0)
    assert.deepEqual(h.said, [])
    const [op, hint] = h.sent.at(-1)
    assert.equal(op, 'transcript')
    assert.deepEqual({ ...hint }, { text: '声音听起来较远，已忽略。请靠近麦克风再说一遍', final: true, hint: true })
  } finally {
    h.end()
  }
})

test('push-to-talk listens to whoever holds the key', async () => {
  const h = await listening()
  try {
    const follows = []
    const start = h.speech.start.bind(h.speech)
    h.speech.start = (options) => {
      follows.push(options.follow)
      return start(options)
    }
    await h.startMic({ ptt: true, pttId: 1 })
    await h.startMic()
    assert.deepEqual(follows, [false, true])
  } finally {
    h.end()
  }
})
