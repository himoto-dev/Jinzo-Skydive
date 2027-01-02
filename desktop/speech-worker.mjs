import { parentPort, workerData } from 'node:worker_threads'
import { Speech } from './speech.mjs'

// After this much without a voice, whatever made the sound was not speaking.
const NOTHING_SAID = 16000 * 0.6

export function runSpeechWorker(port, { path, speed, pack, language, active }, Decoder = Speech) {
  let current = 0
  // Tag results with the latest onset processed here. The main process may
  // already have heard another utterance while Whisper was decoding this one.
  let onsetId
  // The sound that began last, until it is known what it was.
  let sound = null
  const emit = (result) => {
    if (current && current === Atomics.load(active, 0))
      port.postMessage({ generation: current, onsetId, ...result, ...(speech.followed !== undefined && { level: speech.followed }) })
  }
  const settle = (result) => {
    if (result.final || result.unrecognized) sound = null
    emit(result)
  }
  const speech = new Decoder(
    path,
    (text, final) => settle({ text, final }),
    speed,
    { pack, language, onUnrecognized: (other) => settle({ unrecognized: true, ...(other && { silent: true, other }) }) },
  )
  port.on('message', ({ type, generation, samples, onsetId: onset, lookahead, language: nextLanguage, follow }) => {
    // Let native model initialization or inference return before unloading
    // the addon. Forced termination during initialization can abort Node.
    if (type === 'close') {
      current = 0
      port.close()
      return
    }
    // Capture-free model warmup: Decoder is already initialized before port messages run.
    if (type === 'warm') {
      port.postMessage({ warmed: true })
      return
    }
    // Messages from the same port are ordered. A reset must replace the stream
    // even if the next start has already updated the shared generation.
    if (type === 'reset') {
      if (generation === current) {
        current = 0
        speech.reset()
      }
      return
    }
    if (type === 'drain') {
      if (generation && generation === current && generation === Atomics.load(active, 0)) {
        speech.drain?.()
        current = 0
      }
      port.postMessage({ generation, drained: true })
      return
    }
    if (!generation || generation !== Atomics.load(active, 0)) return
    if (type === 'start') {
      current = generation
      onsetId = undefined
      sound = null
      if (nextLanguage !== undefined) speech.setLanguage?.(nextLanguage)
      speech.setLookahead?.(lookahead)
      if (follow !== undefined) speech.follow?.(follow)
      port.postMessage({ generation, ready: true })
    } else if (type === 'pcm' && generation === current) {
      if (onset !== undefined) {
        onsetId = onset
        sound = { silence: 0, speech: false }
      }
      speech.push(samples)
      const hearing = speech.hearing
      if (!sound || hearing === undefined) return
      if (hearing) {
        sound.silence = 0
        if (!sound.speech) emit({ speech: true })
        sound.speech = true
      } else if ((sound.silence += samples.length) >= NOTHING_SAID) {
        settle({ unrecognized: true, silent: true })
      }
    }
  })
}

if (parentPort) runSpeechWorker(parentPort, workerData)
