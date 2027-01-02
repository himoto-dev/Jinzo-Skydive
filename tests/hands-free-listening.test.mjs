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
  between('function resetBargeInOnset()', '\nfunction warmSpeech('),
  between('function stopMic(', '\nfunction dispose('),
  between('async function startMic(', '\nfunction permissionHandlers('),
  between("  ipcMain.on('pcm'", "\n  ipcMain.handle('control'"),
  between('function windowControls()', 'function register()'),
  'const host = { cancel(reason) {' + between('\n    lastUndo = null\n    followUpRouter?.cancel?.(reason', '\n  },\n  exit: exitControl') + '} };',
  '({ startMic, stopMic, supersedeSpeech, host, handlers: createControlHandlers(), listening: () => mic })',
].join('\n')

const voice = () => new Float32Array(160).fill(0.05)
const quiet = () => new Float32Array(160)

async function listening({ pack = 'haas' } = {}) {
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
    holdVoiceInput() {},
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
    voiceRun: 0, lastUndo: null, arranging: null, control: null, trayController: null, globalPttController: null,
    yieldController: { cancel() {} }, followUpRouter: null, workflowRunner: null, controlNumbers: {}, setup: null,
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
