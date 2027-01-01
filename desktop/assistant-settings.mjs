// What Skydive knows about itself, and the settings it may change when the person asks.
// Anything that decides what Skydive is allowed to do stays with the person.
import { normalizeAccelerator } from '../src/shortcuts.mjs'
import { parseSpeechPackId } from './speech-packs.mjs'

const languages = ['ja', 'en', 'es', 'pt', 'zh']
const packNames = {
  'zh-en': 'Zipformer (Chinese and English)',
  haas: 'Haas-ja v1.5 (Japanese)',
  qwen3: 'Qwen3-ASR 0.6B (multilingual)',
  multilingual: 'Whisper Base (multilingual)',
}
const packIds = Object.keys(packNames)
const shortcutSlots = { toggleShortcut: 'toggle', talkShortcut: 'globalPtt' }
const modeNames = {
  always: 'ask before every step',
  turbo: 'automatic, asks before risky steps',
  full: 'full access, never asks',
  guide: 'guide only',
}
const shortcutProblems = {
  'os-conflict': 'Another app already uses these keys.',
  'system-reserved': 'The system uses these keys.',
  'bare-key': 'Add Ctrl, Alt or Cmd to this key.',
  'shift-only': 'Add Ctrl, Alt or Cmd. Shift alone would get in the way of typing.',
  'internal-conflict': 'The other Skydive shortcut already uses these keys.',
}
const afterThisTask = 'It takes effect when this task ends. The bar restarts briefly.'

const refuse = (reason) => ({ ok: false, reason })
const choose = (choices) => refuse('Choose one of: ' + choices.join(', '))

// A change that restarts the bar waits until the task is over and its answer was on screen for a moment.
export function createAfterTask({ busy, onError, delay = 2500 }) {
  const waiting = new Set()
  let timer = null
  function settle() {
    clearTimeout(timer)
    if (!waiting.size) return
    timer = setTimeout(async () => {
      if (busy()) return settle()
      const work = [...waiting]
      waiting.clear()
      for (const run of work) {
        try {
          await run()
        } catch (error) {
          onError(error)
        }
      }
    }, delay)
  }
  return {
    add(work) {
      waiting.add(work)
      settle()
    },
    settle,
  }
}

export function createAssistantSettings(host) {
  const talkingWith = () => {
    const { model, server } = host.model()
    return { model: model || 'unknown', ...(server && { modelServer: server }) }
  }
  const describePack = ({ id, modelName }) => ({ id, name: packNames[id] ?? id, modelFile: modelName })

  function facts() {
    const { speechPack, speechPacks } = host.speech()
    const pack = speechPacks.find((item) => item.id === speechPack)
    return {
      app: 'Jinzo-Skydive',
      version: host.version(),
      ...talkingWith(),
      speechRecognition: pack ? { ...describePack(pack), installed: pack.installed } : 'none',
      interfaceLanguage: host.language(),
      approvalMode: modeNames[host.mode()] ?? host.mode(),
    }
  }

  async function describe(signal) {
    const shown = await host.ui('appSettings', null, signal)
    const { speechPack, speechPacks } = host.speech()
    const { values } = host.shortcuts()
    const { openAtLogin, openAtLoginSupported, listenAtStart } = host.tray()
    return {
      ...facts(),
      items: {
        language: { value: shown.language, choices: languages },
        speechPack: {
          value: speechPack,
          choices: speechPacks.map((pack) => ({
            ...describePack(pack),
            ...(pack.installed ? { installed: true } : { installed: false, download: pack.sizeLabel }),
          })),
        },
        microphone: { value: shown.microphone, choices: ['default', ...shown.microphones] },
        toggleShortcut: { value: values.toggle },
        talkShortcut: { value: values.globalPtt },
        listenAtStart: { value: listenAtStart, choices: [true, false] },
        openAtLogin: openAtLoginSupported ? { value: openAtLogin, choices: [true, false] } : { value: false, supported: false },
        model: { value: talkingWith().model },
      },
      onlyThePerson: ['approval mode (including full access and guide only)', 'API keys', 'model provider and server', 'system permissions'],
    }
  }

  const changes = {
    async language(value, signal) {
      if (!languages.includes(value)) return choose(languages)
      const saved = await host.ui('applySetting', { item: 'language', value }, signal)
      if (!saved.ok) return saved
      host.afterTask(host.reload)
      return { ok: true, value, note: afterThisTask }
    },
    async speechPack(value, signal) {
      const id = parseSpeechPackId(value)
      return id ? host.ui('applySetting', { item: 'speechPack', value: id }, signal) : choose(packIds)
    },
    microphone: (value, signal) => host.ui('applySetting', { item: 'microphone', value }, signal),
    async model(value, signal) {
      const checked = await host.checkModel(value, signal)
      if (!checked.ok) return refuse(checked.reason)
      host.afterTask(() => host.useModel(value))
      return { ok: true, value, note: afterThisTask }
    },
  }
  for (const item of ['openAtLogin', 'listenAtStart']) {
    changes[item] = (value) => {
      if (!['true', 'false'].includes(value)) return choose(['true', 'false'])
      const on = value === 'true'
      return host.setTray({ [item]: on })[item] === on
        ? { ok: true, value: on }
        : refuse('The system did not accept this change.')
    }
  }
  for (const [item, slot] of Object.entries(shortcutSlots)) {
    changes[item] = (value) => {
      const keys = normalizeAccelerator(value)
      if (!keys) return refuse('Use keys such as Ctrl+Alt+Z or F9.')
      const saved = host.setShortcut(slot, keys)
      if (saved.ok) return { ok: true, value: keys }
      return refuse(shortcutProblems[saved.errors?.[slot]?.reason] ?? 'These keys cannot be used.')
    }
  }

  async function change(item, value, signal) {
    if (!Object.hasOwn(changes, item))
      return refuse(
        `Skydive cannot change "${item}". Only the person can change the approval mode, API keys, the model provider and ` +
          `system permissions. Skydive can change: ${Object.keys(changes).join(', ')}.`,
      )
    return changes[item](value, signal)
  }

  return { facts, describe, change }
}
