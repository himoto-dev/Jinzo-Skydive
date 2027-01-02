import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import test from 'node:test'
import { SpeakerFocus } from '../desktop/speaker-focus.mjs'
import { HaasSpeech, WhisperSpeech } from '../desktop/speech.mjs'
import { SpeechPool } from '../desktop/speech-pool.mjs'
import { runSpeechWorker } from '../desktop/speech-worker.mjs'

const rate = 16000
const ME = 200
const OTHER = 330

// Something like speech: a tone that swells and fades four times a second and ends softly.
function say(seconds, db, tone = ME) {
  const out = new Float32Array(Math.round(seconds * rate))
  const peak = 10 ** (db / 20) * Math.SQRT2
  for (let i = 0; i < out.length; i++) {
    const t = i / rate
    const tail = Math.min(1, (seconds - t) / 0.15)
    out[i] = peak * (0.35 + 0.65 * Math.sin(Math.PI * 4 * t) ** 2) * tail * Math.sin(2 * Math.PI * tone * t)
  }
  return out
}

function mix(seconds, ...voices) {
  const out = new Float32Array(Math.round(seconds * rate))
  for (const [at, samples] of voices) {
    const from = Math.round(at * rate)
    for (let i = 0; i < samples.length && from + i < out.length; i++) out[from + i] += samples[i]
  }
  return out
}

const packets = (samples, each) => {
  for (let i = 0; i < samples.length; i += 160) each(samples.slice(i, i + 160), i)
}

// How much of a tone is left, as a level.
function level(samples, tone, from = 0, to = samples.length / rate) {
  let re = 0
  let im = 0
  const a = Math.round(from * rate)
  const b = Math.min(samples.length, Math.round(to * rate))
  for (let i = a; i < b; i++) {
    re += samples[i] * Math.cos((2 * Math.PI * tone * i) / rate)
    im += samples[i] * Math.sin((2 * Math.PI * tone * i) / rate)
  }
  return 20 * Math.log10((2 * Math.hypot(re, im)) / Math.max(1, b - a) + 1e-9)
}

function hearAll(focus, samples) {
  const out = new Float32Array(samples.length)
  packets(samples, (packet, at) => out.set(focus.hear(packet), at))
  return out
}

test('everyone is heard until someone has spoken to Skydive', () => {
  const focus = new SpeakerFocus()
  const room = mix(6, [0, say(3, -45, OTHER)], [3, say(3, -25)])
  assert.deepEqual(hearAll(focus, room), room)
  assert.equal(focus.level, null)
})

test('a more distant conversation stops reaching the recognizer, the first person still does', () => {
  const focus = new SpeakerFocus(-25)
  const heard = hearAll(focus, mix(12, [0, say(12, -37, OTHER)], [8, say(1.5, -25)]))
  assert.ok(level(heard, OTHER, 4, 7.5) < -80, 'the conversation alone')
  assert.ok(level(heard, ME, 8, 9.5) > -32, 'the first person')
})

test('in a quiet room a softer command of the same person loses nothing, not even its end', () => {
  const focus = new SpeakerFocus()
  const room = mix(16, [1, say(2, -25)], [5, say(2, -31)], [9, say(2, -31)], [13, say(2, -30)])
  const heard = new Float32Array(room.length)
  packets(room, (packet, at) => {
    heard.set(focus.hear(packet), at)
    for (const start of [1, 5, 9, 13]) {
      if (at !== (start + 2.5) * rate) continue
      assert.equal(focus.judge(start * rate, (start + 2) * rate), 'mine')
      focus.follow(start * rate, (start + 2) * rate)
    }
  })
  assert.deepEqual(heard, room)
})

test('a segment is cut down to what the first person said', () => {
  const focus = new SpeakerFocus(-25)
  const room = mix(12, [0, say(12, -37, OTHER)], [8, say(1.5, -25)])
  hearAll(focus, room)
  const from = 7.5 * rate
  const mine = focus.isolate(room.slice(from, 11 * rate), from)
  assert.ok(level(mine, OTHER, 0, 0.25) < -80, 'before')
  assert.ok(level(mine, OTHER, 2.5, 3.5) < -80, 'after')
  assert.ok(level(mine, ME, 0.5, 2) > -32)
})

test('the first person may move a little, someone far away is not that person', () => {
  const focus = new SpeakerFocus()
  hearAll(focus, mix(10, [0, say(2, -25)], [4, say(2, -30)], [8, say(2, -40, OTHER)]))
  assert.equal(focus.judge(0, 2 * rate), 'mine')
  focus.follow(0, 2 * rate)
  const first = focus.level
  assert.equal(focus.judge(4 * rate, 6 * rate), 'mine')
  focus.follow(4 * rate, 6 * rate)
  assert.ok(focus.level < first - 1 && focus.level > first - 5)
  assert.equal(focus.judge(8 * rate, 10 * rate), 'other')
})

test('a person further away who spoke first gives way to the nearer one', () => {
  const focus = new SpeakerFocus()
  hearAll(focus, mix(16, [0, say(2, -42, OTHER)], [4, say(2, -25)], [8, say(2, -25)], [12, say(2, -42, OTHER)]))
  for (const at of [0, 4, 8]) {
    assert.equal(focus.judge(at * rate, (at + 2) * rate), 'mine')
    focus.follow(at * rate, (at + 2) * rate)
  }
  assert.equal(focus.judge(12 * rate, 14 * rate), 'other')
})

// A detector that ends a segment after 0.65 s of silence, and a recognizer that writes
// down whoever is the loudest at the time.
const sherpa = {
  Vad: class {
    at = 0
    queue = []
    given = []
    acceptWaveform(samples) {
      for (const value of samples) {
        this.given.push(value)
        if (Math.abs(value) > 0.0005) {
          this.start ??= this.at
          this.last = this.at
        }
        this.at++
        if (this.start != null && this.at - this.last > 0.65 * rate) this.close()
      }
    }
    close() {
      const length = this.last - this.start
      if (length > 0.15 * rate) {
        this.queue.push({ start: this.start, samples: Float32Array.from(this.given.slice(this.start, this.last)) })
      }
      this.start = null
    }
    isDetected() {
      return this.start != null && this.at - this.start > 0.15 * rate
    }
    isEmpty() {
      return !this.queue.length
    }
    front() {
      return this.queue[0]
    }
    pop() {
      this.queue.shift()
    }
    flush() {
      if (this.start != null) this.close()
    }
    clear() {}
    reset() {
      this.at = 0
      this.start = null
      this.given = []
    }
  },
  OfflineRecognizer: class {
    createStream() {
      return { acceptWaveform({ samples }) { this.samples = samples } }
    }
    decode() {}
    getResult({ samples }) {
      const has = (tone) => {
        let heard = 0
        for (let at = 0; at + 0.25 <= samples.length / rate; at += 0.25) {
          const [mine, other] = [ME, OTHER].map((each) => level(samples, each, at, at + 0.25))
          if (Math.max(mine, other) > -55 && (mine > other) === (tone === ME)) heard++
        }
        return heard > 2
      }
      return { text: [has(ME) && sherpa.mine, has(OTHER) && sherpa.other].filter(Boolean).join('、') }
    }
  },
  mine: '下にスクロールして',
  other: '会議は三時から',
}
const files = { vad: 'vad', encoder: 'e', decoder: 'd', joiner: 'j', tokens: 't' }

for (const Engine of [HaasSpeech, WhisperSpeech]) {
  test(`${Engine.name} writes down only the first person while others keep talking`, () => {
    const texts = []
    const speech = new Engine('', (text) => texts.push(text), 'normal', { files, sherpa, language: 'ja' })
    speech.follow(true)
    packets(mix(20, [0.5, say(2, -25)], [4, say(14, -38, OTHER)], [10, say(1.5, -25)]), (packet) => speech.push(packet))
    speech.drain()
    assert.deepEqual(texts, ['下にスクロールして', '下にスクロールして'])
    assert.ok(speech.followed > -32 && speech.followed < -20)
  })

  test(`${Engine.name} leaves out a remark from further away, but a stop from there counts`, (t) => {
    t.after(() => (sherpa.other = '会議は三時から'))
    const texts = []
    const ignored = []
    const speech = new Engine('', (text) => texts.push(text), 'normal', {
      files, sherpa, language: 'ja', onUnrecognized: (other) => ignored.push(other),
    })
    speech.follow(true)
    packets(mix(9, [0.5, say(2, -25)], [5, say(1, -38, OTHER)]), (packet) => speech.push(packet))
    assert.deepEqual(texts, ['下にスクロールして'])
    assert.deepEqual(ignored, [true])
    sherpa.other = '止めて'
    speech.reset()
    speech.follow(-25)
    packets(mix(4, [0.5, say(1, -38, OTHER)]), (packet) => speech.push(packet))
    assert.deepEqual(texts, ['下にスクロールして', '止めて'])
  })

  test(`${Engine.name} knows a murmur from further away even without words`, (t) => {
    t.after(() => (sherpa.other = '会議は三時から'))
    const ignored = []
    const speech = new Engine('', () => {}, 'normal', {
      files, sherpa, language: 'ja', onUnrecognized: (other) => ignored.push(other),
    })
    speech.follow(-25)
    sherpa.other = ''
    packets(mix(4, [0.5, say(1, -38, OTHER)]), (packet) => speech.push(packet))
    assert.deepEqual(ignored, [true])
  })

  test(`${Engine.name} hears everyone when it follows nobody`, () => {
    const texts = []
    const speech = new Engine('', (text) => texts.push(text), 'normal', { files, sherpa, language: 'ja' })
    packets(mix(9, [0.5, say(2, -25)], [5, say(1, -45, OTHER)]), (packet) => speech.push(packet))
    assert.deepEqual(texts, ['下にスクロールして', '会議は三時から'])
    assert.equal(speech.followed, undefined)
  })
}

function connect(make) {
  let port
  class Thread extends EventEmitter {
    constructor(_url, { workerData }) {
      super()
      port = new EventEmitter()
      port.postMessage = (message) => this.emit('message', message)
      port.close = () => this.emit('exit', 0)
      runSpeechWorker(port, workerData, make)
    }
    postMessage(message) {
      port.emit('message', message)
    }
  }
  return new SpeechPool(Thread)
}

test('the worker says when a sound turned out to be speech, and when it was nothing', () => {
  let hearing = false
  class Decoder {
    push() {}
    reset() {}
    get hearing() {
      return hearing
    }
  }
  const pool = connect(Decoder)
  const heard = []
  pool.start({
    path: 'fixture', pack: 'haas', language: 'ja', onText() {},
    onSpeech: (id) => heard.push(['speech', id]),
    onUnrecognized: (id, info) => heard.push(['nothing', id, info]),
  })
  const push = (count, id) => {
    for (let i = 0; i < count; i++) pool.push(new Float32Array(160), i ? undefined : id)
  }
  push(55, 1)
  assert.deepEqual(heard, [])
  push(10)
  assert.deepEqual(heard, [['nothing', 1, { silent: true, other: false }]])
  push(200)
  assert.equal(heard.length, 1, 'once')
  hearing = true
  push(300, 2)
  assert.deepEqual(heard.slice(1), [['speech', 2]])
  hearing = false
  push(70)
  assert.deepEqual(heard.slice(2), [['nothing', 2, { silent: true, other: false }]])
  pool.close()
})

test('the person being followed stays the same when a typed command clears the audio, and only then', () => {
  const followed = []
  class Decoder {
    constructor(_path, onText) {
      this.onText = onText
    }
    follow(value) {
      followed.push(value)
      this.followed = typeof value === 'number' ? value : undefined
    }
    push() {
      this.followed = -27
      this.onText('下にスクロールして', true)
    }
    reset() {}
  }
  const pool = connect(Decoder)
  const levels = []
  const start = () => pool.start({
    path: 'fixture', pack: 'haas', language: 'ja', follow: true, onText() {}, onFollow: (value) => levels.push(value),
  })
  start()
  pool.push(new Float32Array(160).fill(0.1))
  assert.deepEqual(levels, [-27])
  pool.flush()
  assert.deepEqual(followed, [true, -27])
  start()
  assert.deepEqual(followed, [true, -27, true])
  pool.close()
})
