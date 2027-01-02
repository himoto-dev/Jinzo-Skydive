// One name for every key, however a person or a model writes it, and what each
// key does. Drivers, planners and spoken commands all use these names.
//
// A name is optional modifiers in the order win, primary, alt, shift, then one key:
// "primary+shift+n", "win+d", "f5". "primary" is Ctrl, or Command on a Mac.

const letters = [...'abcdefghijklmnopqrstuvwxyz']
const digits = [...'0123456789']
const functionKeys = Array.from({ length: 24 }, (_, i) => 'f' + (i + 1))
export const symbolKeys = [...'-=[]\\;\',./`!@#$%^&*()_{}|:"<>?~']
export const baseKeys = [
  ...letters, ...digits, ...functionKeys,
  'enter', 'tab', 'space', 'escape', 'backspace', 'delete', 'insert',
  'left', 'right', 'up', 'down', 'home', 'end', 'pageup', 'pagedown', 'printscreen', 'menu',
  'hankaku', 'henkan', 'muhenkan', 'kana', 'eisu',
  'volumeup', 'volumedown', 'volumemute', 'playpause', 'nexttrack', 'previoustrack',
  // "+" joins keys in a name, so the key itself has a word.
  'plus', ...symbolKeys,
]

const modifierOrder = ['win', 'primary', 'alt', 'shift']
const latinModifiers = {
  primary: 'primary', ctrl: 'primary', control: 'primary', ctl: 'primary', cmd: 'primary', command: 'primary',
  meta: 'primary', commandorcontrol: 'primary', shift: 'shift', alt: 'alt', option: 'alt', opt: 'alt',
  win: 'win', windows: 'win', super: 'win',
}
const japaneseModifiers = {
  コントロール: 'primary', コマンド: 'primary', シフト: 'shift', オルト: 'alt', アルト: 'alt', オプション: 'alt',
  ウィンドウズ: 'win', ウインドウズ: 'win', ウィン: 'win', '⌘': 'primary', '⌃': 'primary', '⌥': 'alt', '⇧': 'shift',
}
const longestFirst = (names) => Object.keys(names).sort((a, b) => b.length - a.length).join('|')
// A Latin name needs a separator ("alternative" is not Alt). "+" counts only when a key follows it.
const latinModifier = new RegExp(`^(${longestFirst(latinModifiers)})(?:\\s*(?:キー|key))?(?:\\s*(?:[+と-]|プラス)\\s*|\\s+|(?<=キー))(?=\\S)`, 'u')
const japaneseModifier = new RegExp(`^(${longestFirst(japaneseModifiers)})(?:\\s*キー)?\\s*(?:(?:[+と-]|プラス)\\s*)?(?=\\S)`, 'u')

const names = {
  return: 'enter', エンター: 'enter', リターン: 'enter', 改行: 'enter', 回车: 'enter',
  esc: 'escape', エスケープ: 'escape', エスク: 'escape', spacebar: 'space', スペース: 'space', 空白: 'space', 空格: 'space',
  タブ: 'tab', bksp: 'backspace', バックスペース: 'backspace', 退格: 'backspace',
  del: 'delete', デリート: 'delete', 削除: 'delete', ins: 'insert', インサート: 'insert',
  ホーム: 'home', エンド: 'end', pgup: 'pageup', ページアップ: 'pageup', pgdn: 'pagedown', pgdown: 'pagedown', ページダウン: 'pagedown',
  prtsc: 'printscreen', prtscn: 'printscreen', printscr: 'printscreen', プリントスクリーン: 'printscreen',
  apps: 'menu', contextmenu: 'menu', メニュー: 'menu', アプリケーション: 'menu',
  '半角/全角': 'hankaku', 半角全角: 'hankaku', '全角/半角': 'hankaku', 全角半角: 'hankaku', zenkakuhankaku: 'hankaku', hankakuzenkaku: 'hankaku', zenkaku: 'hankaku',
  '半角/全角/漢字': 'hankaku', 変換: 'henkan', 無変換: 'muhenkan', かな: 'kana', カナ: 'kana', ひらがな: 'kana', カタカナひらがな: 'kana', 英数: 'eisu',
  音量アップ: 'volumeup', 音量ダウン: 'volumedown', ミュート: 'volumemute', mute: 'volumemute', audiovolumeup: 'volumeup', audiovolumedown: 'volumedown', audiovolumemute: 'volumemute',
  mediaplaypause: 'playpause', medianexttrack: 'nexttrack', mediaprevioustrack: 'previoustrack',
  '+': 'plus', プラス: 'plus', minus: '-', hyphen: '-', dash: '-', マイナス: '-', ハイフン: '-', equals: '=', equal: '=', イコール: '=',
  slash: '/', スラッシュ: '/', backslash: '\\', バックスラッシュ: '\\', '¥': '\\', period: '.', dot: '.', ピリオド: '.', ドット: '.',
  comma: ',', カンマ: ',', コンマ: ',', semicolon: ';', セミコロン: ';', colon: ':', コロン: ':', quote: "'", apostrophe: "'",
  backquote: '`', backtick: '`', grave: '`', アットマーク: '@', シャープ: '#', アスタリスク: '*',
}
for (const [key, kanji, arrow] of [['left', '左', '←'], ['right', '右', '→'], ['up', '上', '↑'], ['down', '下', '↓']])
  for (const name of ['arrow' + key, key + 'arrow', kanji + '矢印', kanji + '向き矢印', '矢印' + kanji, kanji + 'カーソル', arrow]) names[name] = key
const spokenLetters = {
  エー: 'a', ビー: 'b', シー: 'c', ディー: 'd', デー: 'd', イー: 'e', エフ: 'f', ジー: 'g', エイチ: 'h', エッチ: 'h', アイ: 'i', ジェー: 'j', ジェイ: 'j',
  ケー: 'k', ケイ: 'k', エル: 'l', エム: 'm', エヌ: 'n', オー: 'o', ピー: 'p', キュー: 'q', アール: 'r', エス: 's', ティー: 't', ユー: 'u',
  ブイ: 'v', ヴィー: 'v', ダブリュー: 'w', エックス: 'x', ワイ: 'y', ゼット: 'z', ズィー: 'z',
}
Object.assign(names, spokenLetters, { スタート: 'win', start: 'win' })
const known = new Set(baseKeys)

const withoutKeyWord = (text) => text.replace(/(?<=.)\s*(?:キー|key|键)$/u, '')

function keyOf(text) {
  const bare = withoutKeyWord(text)
  const joined = bare.length > 1 ? bare.replace(/[\s_-]+/g, '') : bare
  if (known.has(joined)) return joined
  if (Object.hasOwn(names, joined)) return names[joined]
  const spoken = /^エフ(\d{1,2})$/u.exec(joined)
  return spoken && known.has('f' + spoken[1]) ? 'f' + spoken[1] : null
}

function parse(text) {
  if (typeof text !== 'string' || text.length > 80) return null
  let rest = text.normalize('NFKC').trim().toLowerCase()
  const modifiers = new Set()
  // Windows and Alt do something by themselves. Ctrl and Shift do not.
  const alone = withoutKeyWord(rest)
  const own = Object.hasOwn(latinModifiers, alone) ? latinModifiers[alone] : japaneseModifiers[alone]
  if (own) return ['win', 'alt'].includes(own) ? { key: own, modifiers, rest: alone } : null
  for (;;) {
    const latin = latinModifier.exec(rest)
    const found = latin ?? japaneseModifier.exec(rest)
    if (!found) break
    modifiers.add((latin ? latinModifiers : japaneseModifiers)[found[1]])
    rest = rest.slice(found[0].length)
  }
  let key = keyOf(rest)
  if (!key || (key === 'win' && modifiers.size)) return null
  // Zoom in is Ctrl and the key with "+" on it, which also has "=" on many keyboards.
  if (key === '=' && modifiers.has('primary') && !modifiers.has('alt') && !modifiers.has('win')) key = 'plus'
  return { key, modifiers, rest }
}

const join = ({ key, modifiers }) => [...modifierOrder.filter((name) => modifiers.has(name)), key].join('+')

export function normalizeKey(text) {
  const parsed = parse(text)
  return parsed && join(parsed)
}

export const isKey = (key) => typeof key === 'string' && normalizeKey(key) === key

// Windows and Linux never deliver these from a program. Win+L would also lock the person out.
const reserved = new Set(['win+l', 'primary+alt+delete'])
export const isReservedKey = (key) => reserved.has(key)

// A name that a person said or typed after "press". Without the word "key", some names are
// more likely a button on the screen ("press 5"), so only `sure` ones may skip the model.
const buttonNames = new Set(['win', 'menu', 'plus', 'henkan', 'muhenkan', 'kana', 'eisu', 'volumeup', 'volumedown', 'volumemute', 'playpause', 'nexttrack', 'previoustrack'])
export function namedKey(text) {
  const parsed = parse(text)
  if (!parsed) return null
  const named = { key: join(parsed), sure: true, button: false }
  const spelled = text.normalize('NFKC').trim().toLowerCase()
  if (/(?:キー|key|键)$/u.test(spelled) || /^(?:f|エフ)\d/u.test(parsed.rest)) return named
  // "Option A" is an answer in a form, "Option+A" is a shortcut.
  if (parsed.modifiers.size) return /^(?:option|windows|win|super)\s+[^\s+-]/u.test(spelled) ? { ...named, sure: false, button: true } : named
  if (parsed.key.length === 1 || buttonNames.has(parsed.key) || ['削除', '改行', '空白', 'option', 'オプション'].includes(spelled)) return { ...named, sure: false, button: true }
  return ['tab', 'home', 'end'].includes(parsed.key) ? { ...named, sure: false } : named
}

// "Ctrl+V", "F5" or "コントロールシフトエヌ" alone is a request to press it.
export function bareShortcut(text) {
  const parsed = parse(text)
  if (!parsed) return null
  const spelled = text.normalize('NFKC').trim().toLowerCase()
  const shortcut = parsed.modifiers.size ? /[+⌘⌃⌥⇧]|^[ァ-ヴー]+/u.test(spelled) : /^f\d/.test(parsed.key)
  return shortcut ? join(parsed) : null
}

const split = (key) => {
  const parts = String(key).split('+')
  return { base: parts.at(-1), modifiers: parts.slice(0, -1) }
}

// Keys after which the keyboard may point somewhere else, inside the window or in another one.
const focusKeys = new Set([
  'tab', 'escape', 'enter', 'alt', 'menu', 'shift+f10', 'f6', 'primary+f', 'primary+h', 'primary+g', 'primary+k', 'primary+l', 'primary+e',
  'primary+t', 'primary+shift+t', 'primary+w', 'primary+shift+w', 'primary+shift+f', 'primary+shift+p', 'primary+tab', 'primary+pageup', 'primary+pagedown', 'alt+d',
])
const windowKeys = new Set([
  'win', 'printscreen', 'enter', 'f1', 'f12', 'primary+escape', 'primary+shift+escape', 'primary+n', 'primary+shift+n', 'primary+o', 'primary+p',
  'primary+shift+s', 'primary+q', 'primary+w', 'primary+shift+w', 'primary+f4', 'primary+shift+i',
])

// Another window may come to the front, so the next step waits for it.
export function opensWindow(key) {
  const { base, modifiers } = split(key)
  return windowKeys.has(key) || modifiers.includes('win') || (modifiers.includes('alt') && ['tab', 'escape', 'f4', 'space'].includes(base))
}

export function movesFocus(key) {
  const { base, modifiers } = split(key)
  return focusKeys.has(key) || opensWindow(key) || (base === 'tab' && modifiers.length > 0) || (modifiers.includes('alt') && /^[a-z0-9]$/.test(base))
}

// Pressing these again makes progress. Repeating any other key is a sign of being stuck.
const cursorKeys = new Set(['left', 'right', 'up', 'down', 'pageup', 'pagedown', 'tab', 'backspace', 'delete', 'volumeup', 'volumedown'])
const repeatKeys = new Set(['primary+z', 'primary+y', 'primary+shift+z', 'primary+plus', 'primary+-', 'primary+tab', 'primary+shift+tab'])
export function repeatsWell(key) {
  const { base, modifiers } = split(key)
  return repeatKeys.has(key) || (cursorKeys.has(base) && !modifiers.includes('alt') && !modifiers.includes('win') && (base !== 'tab' || !modifiers.includes('primary')))
}

// These work without changing what is on the screen: copying, saving, switching the input method, the volume.
const unseenKeys = new Set(['primary+c', 'primary+insert', 'primary+s', 'hankaku', 'henkan', 'muhenkan', 'kana', 'eisu', 'volumeup', 'volumedown', 'volumemute', 'playpause', 'nexttrack', 'previoustrack'])
export function worksUnseen(key) {
  return unseenKeys.has(key) || split(key).base === 'printscreen'
}

const labels = {
  enter: 'Enter', tab: 'Tab', space: 'Space', escape: 'Esc', backspace: 'Backspace', delete: 'Delete', insert: 'Insert', home: 'Home', end: 'End',
  pageup: 'PageUp', pagedown: 'PageDown', printscreen: 'PrintScreen', menu: 'Menu', left: '←', right: '→', up: '↑', down: '↓', plus: '+',
  win: 'Win', alt: 'Alt', hankaku: '半角/全角', henkan: '変換', muhenkan: '無変換', kana: 'かな', eisu: '英数',
  volumeup: 'Volume Up', volumedown: 'Volume Down', volumemute: 'Mute', playpause: 'Play/Pause', nexttrack: 'Next Track', previoustrack: 'Previous Track',
}

// The name printed on the person's own keyboard.
export function keyLabel(key, platform) {
  if (!isKey(key)) return key
  const { base, modifiers } = split(key)
  const label = labels[base] ?? base.toUpperCase()
  if (platform === 'darwin') {
    const marks = { alt: '⌥', shift: '⇧', win: '⌘', primary: '⌘' }
    return ['alt', 'shift', 'win', 'primary'].filter((name) => modifiers.includes(name)).map((name) => marks[name]).join('') + label
  }
  return [...modifiers.map((name) => ({ primary: 'Ctrl', alt: 'Alt', shift: 'Shift', win: 'Win' })[name]), label].join('+')
}
