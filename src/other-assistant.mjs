// The person asked Skydive to do the work. Another AI assistant that happens to be on
// the screen is an ordinary app: the request is never passed on to it unasked.

const assistant =
  '(?:claude|chat ?gpt|codex|(?:ms|m365|microsoft )?copilot|(?:google )?gemini|perplexity|deepseek|grok|opencode|lm studio|ollama)'
const appName = new RegExp(`^${assistant}(?![a-z])`, 'i')
const pageName = new RegExp(`^${assistant}$`, 'i')
const browser = /(?:chrome|chromium|edge|firefox|safari|brave|vivaldi|opera|arc|atlas|comet|dia)(?: developer edition| nightly| beta)?$/i
const terminal = /^(?:terminal|windowsterminal|iterm2?|warp|ghostty|alacritty|kitty|wezterm(?:-gui)?|hyper)$/i
const commandName = /^[^\p{L}]*(?:claude(?: code)?|codex|gemini|copilot|opencode|ollama)(?:\s|$)/iu

const named =
  /claude|クロード|(?:chat|チャット) ?gpt|チャットジーピーティー|codex|コーデックス|copilot|コパイロット|gemini|ジェミニ|perplexity|パープレキシティ|deepseek|ディープシーク|grok|opencode|open ?ai|lm studio|ollama|人工知能|チャットボット|chatbot|人工智能|(?<![a-z])ai(?:に(?!関|つい|よ)|へ|と(?!は)|を使|で|助手)|\b(?:ask|tell|use|using|with|to)\b.{0,20}\b(?:ai|assistant)\b/i
const here =
  /ここ|この(?:アプリ|窓|ウイ?ィ?ンドウ|画面|欄|スレッド|セッション)|入力欄|チャット|会話|返信|返事|プロンプト|\b(?:here|reply|chat|conversation|prompt|composer)\b|\bthis (?:app|window|thread|box|field)\b|这里|对话|聊天|回复|输入框/i
const writes = /入力|打[っちつと]|書[いきくけ]|貼|送|投稿|\b(?:type|write|enter|paste|send)\b|输入|写|粘贴|发/i

const plain = (text) => String(text ?? '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}\p{Cf}]+/gu, '')
const clean = (text) => (typeof text === 'string' ? text.normalize('NFKC').replace(/\p{Cf}/gu, '').trim() : '')

// The name of the assistant that the front window belongs to, or ''.
export function assistantIn({ app, title } = {}) {
  const name = clean(app)
  const parts = clean(title).split(/\s[-–—|]\s/)
  if (terminal.test(name)) return parts.find((part) => commandName.test(part)) ?? ''
  // Some assistants ship a browser of their own, so the page decides there.
  if (!browser.test(name)) return appName.test(name) ? name : ''
  const end = parts.findLastIndex((part) => browser.test(part))
  const page = end < 0 ? parts : parts.slice(0, end)
  // Edge puts the profile name between the page and its own name.
  return page.slice(/edge$/i.test(name) ? -2 : -1).find((part) => pageName.test(part)) ?? ''
}

// The words to write were given in the request itself: "type hello".
function dictated(goal, text) {
  const words = plain(text)
  const request = plain(goal)
  return Boolean(words) && writes.test(goal) && request.includes(words) && words.length < request.length * 0.8
}

// The assistant that this action would hand the request to, or ''.
export function handsOff(goal, a, front = {}, typed = '') {
  const request = clean(goal)
  if (named.test(request)) return ''
  const message = a.messageReview
  if (message) {
    const recipient = clean(message.recipient)
    if (appName.test(recipient)) return recipient
    // A page does not always say in its title that it is a chat with an assistant.
    if (browser.test(clean(front.app)) && plain(request).length > 5 && plain(message.text).includes(plain(request)))
      return recipient || 'chat'
  }
  const sends = Boolean(message) || (a.name === 'key' && /^(?:primary\+)?enter$/.test(a.key))
  if (!sends && a.name !== 'type') return ''
  if (here.test(request) || dictated(request, sends ? message?.text || typed : a.text)) return ''
  return assistantIn(front)
}
