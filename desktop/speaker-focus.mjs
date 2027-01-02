// Keeps listening to the first person who spoke while others talk in the same room.
// Nobody is recognized here: with the microphone's automatic gain off, a voice from
// further away is simply quieter. Two people equally close to it are not told apart.

const FRAME = 160 // 10 ms
const HISTORY = 2500 // as long as the audio kept for recognition
const SILENCE = -120

// Levels in dB, compared with the person being followed.
const NEAR = 5 // what reaches this is that person, no matter who else talks
const ABOVE_OTHERS = 3
const FURTHER_AWAY = 8 // a whole remark this much quieter is somebody else's
const UNHEARD = 30

const HOLD = 25 // frames passed on after the last loud one
const BEFORE = 20
const AFTER = 25
const APART = 30 // closer than this to the person's own voice says nothing about others
const WINDOW = 2000
const SHARE = 0.05 // others count as loud as they are for this share of the time
// One soft command of the same person is shorter. A conversation goes on.
const CONVERSATION = 250

const MINE = 1
const OTHER = 2

const db = (power) => 10 * Math.log10(power + 1e-12)

export class SpeakerFocus {
  constructor(level = null) {
    this.level = level
    this.reset()
  }

  // The audio starts again at its first sample. Who is being followed does not change.
  reset() {
    this.loudness = new Float32Array(HISTORY)
    this.speaker = new Uint8Array(HISTORY)
    this.frames = 0
    this.smooth = 0
    this.energy = 0
    this.counted = 0
    this.hold = HOLD
    this.others = SILENCE
  }

  // Passes on what may be that person. The rest becomes silence, so that somebody else's
  // conversation neither starts a sentence nor keeps the detector from ending one.
  hear(samples) {
    let out = samples
    for (let from = 0; from < samples.length; from += FRAME) {
      const to = Math.min(samples.length, from + FRAME)
      for (let i = from; i < to; i++) this.energy += samples[i] * samples[i]
      this.counted += to - from
      if (this.counted >= FRAME) this.#frame()
      if (this.level == null || this.hold > 0) continue
      if (out === samples) out = samples.slice()
      out.fill(0, from, to)
    }
    return out
  }

  #frame() {
    this.smooth += (this.energy / this.counted - this.smooth) / 5
    this.energy = this.counted = 0
    const slot = this.frames++ % HISTORY
    this.loudness[slot] = db(this.smooth)
    this.speaker[slot] = 0
    if (this.level == null) return
    if (this.frames % 10 === 0) this.others = this.#othersLevel()
    this.hold = this.loudness[slot] >= this.#threshold() ? HOLD : this.hold - 1
  }

  #at(frame) {
    return frame < 0 || frame >= this.frames || frame < this.frames - HISTORY ? SILENCE : this.loudness[frame % HISTORY]
  }

  // In a quiet room this is low enough to keep every sound the person makes.
  #threshold() {
    return Math.min(this.level - NEAR, this.others + ABOVE_OTHERS)
  }

  #othersLevel() {
    const others = []
    const unknown = []
    let pending = []
    let near = -Infinity
    for (let i = Math.max(0, this.frames - WINDOW); i < this.frames; i++) {
      const level = this.#at(i)
      const speaker = this.speaker[i % HISTORY]
      if (speaker === OTHER) others.push(level)
      else if (speaker !== MINE && level >= this.level - NEAR) {
        near = i
        pending = []
      } else if (speaker !== MINE && i - near > APART && level >= this.level - UNHEARD) {
        pending.push(level)
        if (pending.length > APART) unknown.push(pending.shift())
      }
    }
    unknown.push(...pending)
    const heard = unknown.length >= CONVERSATION ? others.concat(unknown) : others
    if (heard.length < 20) return SILENCE
    return heard.sort((a, b) => b - a)[Math.floor(heard.length * SHARE)]
  }

  #span(from, to) {
    return [Math.max(0, this.frames - HISTORY, Math.floor(from / FRAME)), Math.min(this.frames, Math.ceil(to / FRAME))]
  }

  // How loud a remark is at its louder moments.
  #measure(from, to) {
    const [start, end] = this.#span(from, to)
    let peak = SILENCE
    for (let i = start; i < end; i++) peak = Math.max(peak, this.#at(i))
    let sum = 0
    let count = 0
    for (let i = start; i < end; i++) {
      if (this.#at(i) < peak - 10) continue
      sum += 10 ** (this.#at(i) / 10)
      count++
    }
    return count ? db(sum / count) : SILENCE
  }

  #mark(from, to, speaker) {
    const [start, end] = this.#span(from, to)
    for (let i = start; i < end; i++) this.speaker[i % HISTORY] = speaker
  }

  // Positions count the samples given to hear() since the last reset.
  judge(from, to) {
    if (this.level == null) return 'mine'
    const level = this.#measure(from, to)
    if (level >= this.level - FURTHER_AWAY && level >= Math.min(this.level - NEAR, this.others + 2)) return 'mine'
    this.#mark(from, to, OTHER)
    return 'other'
  }

  follow(from, to) {
    const level = this.#measure(from, to)
    this.level = this.level == null ? level : (this.level + level) / 2
    this.#mark(from, to, MINE)
  }

  // The detector notices a voice a little late and lets go of it a little late. Looking
  // back, a remark keeps its first consonant and its ending, and nothing around it.
  isolate(samples, from) {
    if (this.level == null) return samples
    const first = Math.floor(from / FRAME)
    const count = Math.ceil(samples.length / FRAME) + 1
    const keep = new Uint8Array(count)
    const threshold = this.#threshold()
    for (let i = -AFTER; i < count + BEFORE; i++) {
      if (this.#at(first + i) >= threshold) keep.fill(1, Math.max(0, i - BEFORE), Math.max(0, i + AFTER + 1))
    }
    if (keep.every(Boolean)) return samples
    return samples.map((value, i) => (keep[Math.floor((from + i) / FRAME) - first] ? value : 0))
  }
}
