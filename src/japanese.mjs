// 日本語の短い命令と、停止・訂正などの言い回しをまとめたファイル。
//
// fromJapanese() は、日本語の命令を既存の文法が受け付ける英語の命令に置き換える。
// 文全体が決まった形に一致したときだけ置き換える。条件・否定・余計な語が残る文は null を返し、
// 短い命令としては実行しない。日本語は動詞と否定が文末に来るので、必ず文末まで照合する。

import { namedKey } from './keys.mjs'

const kana = /[\p{Script=Hiragana}\p{Script=Katakana}]/u

// 漢字だけでは中国語と区別できないので、かなの有無で見分ける。
export const isJapanese = (text) => typeof text === 'string' && kana.test(text)

// かなを含まない日本語の命令。簡体字の中国語とは字形で区別できる。
const kanjiOnly = /^(?:全選択|番号表示)[。.!！]*$/u

// 日本語の「不要なファイル」「取消線」「禁止事項」を、中国語の「不要（するな）」「取消（やめる）」と読まないようにする。
export const maskKanjiWords = (text) =>
  text.replace(/(?:不要|不用|不能|禁止)(?=[ぁ-ん]|事項|物|品|ファイル|メール|データ|タブ|アプリ)|取消(?=[しすはをのが]|線|ボタン|処理)/gu, '')

const halfWidth = (text) => text.normalize('NFKC')
const DO = '(?:する|して)?'
const NUM = '([\\d０-９]{1,4})'
const PAIR = `(?:座標)?\\s*${NUM}\\s*[,，、]\\s*${NUM}\\s*`
const PRESS = `(?:クリック${DO}|タップ${DO}|押す|押して|押し)`
const MARK = '(?:(?:印|しるし|丸|マル|マーク)を(?:付け|つけ)(?:る|て)?|マーク(?:する|して)?)'
const SURROUND = '(?:(?:丸で)?囲(?:む|んで|って)|マーク(?:する|して)?|指(?:す|して|し示(?:す|して))|強調(?:する|して)?)'
const re = (source) => new RegExp('^' + source + '$', 'u')

// 「〜してください」「〜してもらえますか」は依頼。それ以外の疑問文は命令として扱わない。
function request(text) {
  if (!isJapanese(text) && !(typeof text === 'string' && kanjiOnly.test(text.trim()))) return null
  const s = text
    .normalize('NFC')
    .trim()
    .replace(/[。.!！]+$/u, '')
    .replace(/^(?:(?:すみません|すいません)が?|お願い(?:します)?|ねえ|えっと|えーと|あの|では|じゃあ)[、,\s]+/u, '')
    .replace(/(?<=[てで])(?:ください|下さい|ちょうだい|くれ(?:る|ますか|ませんか)?|もらえ(?:る|ますか|ませんか)|いただけ(?:ます|ません)か|(?:ほしい|欲しい)(?:です)?)[?？]?$/u, '')
    .replace(/(?:を)?お願い(?:します|できますか)?[?？]?$/u, '')
    .trim()
  return !s || /[?？\r\n]/.test(s) ? null : s
}

const phrases = [
  ['新しいタブ(?:を(?:開く|開いて|作る|作って|追加(?:する|して)?))?', 'new tab'],
  ['次のタブ(?:[へに](?:移動(?:する|して)?|切り替え(?:る|て)?|移(?:る|って)))?', 'next tab'],
  ['前のタブ(?:[へに](?:移動(?:する|して)?|切り替え(?:る|て)?|移(?:る|って)|戻(?:る|って)))?', 'previous tab'],
  ['閉じたタブを(?:開き直(?:す|して)|もう一度(?:開く|開いて)|復元(?:する|して)?|元に戻(?:す|して))', 'reopen closed tab'],
  ['太字(?:に(?:する|して))?', 'bold'],
  ['斜体(?:に(?:する|して))?', 'italic'],
  ['下線(?:を(?:引く|引いて|付ける|付けて|つける|つけて))?', 'underline'],
  ['(?:すべて|全て|全部)を?選択(?:する|して)?|全選択(?:する|して)?', 'select all'],
  ['元に戻(?:す|して)|アンドゥ', 'undo'],
  ['コピー(?:する|して)?', 'copy'],
  ['(?:貼り付け|はりつけ)(?:る|て)?|ペースト(?:する|して)?', 'paste'],
  ['切り取(?:る|って)|切り取り(?:する|して)?|カット(?:する|して)?', 'cut'],
  ['やり直(?:し|す|して)|リドゥ', 'redo'],
  ['(?:この)?ページ(?:内|の中)?(?:を|で)?検索(?:する|して)?', 'find'],
  ['(?:ページの)?(?:一番上|いちばん上|先頭)(?:(?:まで|へ|に)(?:スクロール(?:する|して)?|移動(?:する|して)?|戻(?:る|って))?)?', 'scroll to top'],
  ['(?:ページの)?(?:一番下|いちばん下|末尾)(?:(?:まで|へ|に)(?:スクロール(?:する|して)?|移動(?:する|して)?))?', 'scroll to bottom'],
  ['ページアップ(?:する|して)?|[1１一]ページ上(?:へ|に)(?:移動(?:する|して)?)?', 'page up'],
  ['ページダウン(?:する|して)?|[1１一]ページ下(?:へ|に)(?:移動(?:する|して)?)?', 'page down'],
  ['(?:印|しるし|マーク)を(?:すべて|全て|全部)?(?:消す|消して|消去(?:する|して)?|クリア(?:する|して)?)', 'clear marks'],
  ['もう(?:少し|ちょっと)(?:スクロール(?:する|して)?)?', 'a little more'],
  ['(?:項目の)?番号(?:表示)?を(?:表示(?:する|して)?|出(?:す|して)|見せて|オンに(?:する|して))|番号表示', 'show numbers'],
  ['(?:項目の)?番号(?:表示)?を(?:隠(?:す|して)|消(?:す|して)|非表示(?:に(?:する|して))?|オフに(?:する|して))', 'hide numbers'],
].map(([source, english]) => [re(`(?:${source})`), english])

const axes = { 上: 'up', 下: 'down', 左: 'left', 右: 'right' }
const LITTLE = '(少し|ちょっと)(?:だけ)?'
const scrolls = [
  re(`(?:(?:ページ|画面)を)?(?:${LITTLE})?(上|下|左|右)(?:に|へ|方向に)?(?:${LITTLE})?(?:${NUM}(?:px|ピクセル)?(?:だけ)?)?スクロール${DO}(?:\\s*${NUM}(?:px|ピクセル)?)?`),
  re(`(?:${LITTLE})?スクロール(アップ|ダウン)${DO}()()()`),
]

// 「3回」「三度」。回数は何かを決まった数だけ押すときに使う。
const KANJI_DIGITS = '一二三四五六七八九'
const TIMES = '([\\d０-９]{1,2}|[一二三四五六七八九十]{1,3})\\s*[回度]'
function countOf(text) {
  if (!text) return 1
  if (/^\d+$/.test(halfWidth(text))) return Number(halfWidth(text))
  const kanji = /^(?:([一二三四五六七八九])?(十))?([一二三四五六七八九])?$/u.exec(text)
  return kanji ? (kanji[2] ? (KANJI_DIGITS.indexOf(kanji[1] ?? '一') + 1) * 10 : 0) + (kanji[3] ? KANJI_DIGITS.indexOf(kanji[3]) + 1 : 0) : 0
}

const HIT = '(?:押す|押して|押下(?:する|して)?|叩く|叩いて|たたく|たたいて)'
const pressing = re(`(?:もう\\s*[一1１][回度]\\s*)?(?:${TIMES}(?:だけ|ほど)?\\s*)?([\\s\\S]+?)\\s*(?:を|[、,])?\\s*(?:${TIMES}(?:だけ|ほど|連続で|続けて)?\\s*)?(?:(?:同時|一緒|いっしょ)に\\s*)?${HIT}`)

// 「Ctrl+Vを押して」「コントロールを押しながらCを押して」「バックスペースを3回押して」。
// 画面のボタンの名前かもしれないもの（「5を押して」「メニューを押して」）は、キーとして扱わない。
function keyPress(s) {
  const m = pressing.exec(s.replace(/\s*を?\s*(?:押しながら|押したまま(?:で)?)[、,\s]*/u, '+'))
  const named = m && namedKey(m[2])
  const times = m && (m[1] && m[3] ? 0 : countOf(m[1] ?? m[3]))
  if (!named || named.button || !times) return null
  return `press ${named.key}${named.sure ? ' key' : ''}${times > 1 ? ` ${times} times` : ''}`
}

// 名前に条件や別の動作が混ざっているときは、項目名とみなさない。
const notAName = /[をてで、。,，;；\r\n]$|[、。,，;；\r\n「」『』"“”]|を|(?:たら|れば|なら|もし|とき|場合|まで|から|ながら|または|あるいは|ないで|なくて|ずに|してから|それ以外|以外)/u
const quoted = /^[「『“"]([^「」『』“”"\r\n]{1,90})[」』”"]$/u

function controlName(text) {
  const name = text.trim()
  const literal = quoted.exec(name.replace(/(?:の)?(?:ボタン|アイコン|リンク|タブ|項目)$/u, ''))
  if (literal) return literal[1].trim() || null
  const bare = name.replace(/(?<=.)(?:の)?ボタン$/u, '').trim()
  return bare && bare.length <= 60 && !notAName.test(bare) ? bare : null
}

const actions = [
  [re(`${PAIR}を\\s*ダブルクリック${DO}`), (m) => `double click ${m[1]},${m[2]}`],
  [re(`${PAIR}を\\s*右クリック${DO}`), (m) => `right click ${m[1]},${m[2]}`],
  [re(`${PAIR}を\\s*${PRESS}`), (m) => `click ${m[1]},${m[2]}`],
  [re(`${PAIR}[にへ]\\s*(?:(?:カーソル|ポインター|マウス)を)?移動${DO}`), (m) => `move ${m[1]},${m[2]}`],
  [re(`${PAIR}(?:に\\s*${MARK}|を\\s*${SURROUND})`), (m) => `mark ${m[1]},${m[2]}`],
  [re(`${PAIR}から\\s*${PAIR}(?:まで|へ|に)\\s*ドラッグ${DO}`), (m) => `drag from ${m[1]},${m[2]} to ${m[3]},${m[4]}`],
  [re(`${PAIR}から\\s*${PAIR}(?:まで|へ|に)\\s*矢印(?:を(?:引く|引いて|描く|描いて))?`), (m) => `arrow from ${m[1]},${m[2]} to ${m[3]},${m[4]}`],
]

const numbered = re(`(番号)?\\s*${NUM}\\s*(番目?)?(?:を\\s*(ダブルクリック|右クリック)${DO}|(を)\\s*${PRESS}|(?:に\\s*${MARK}|を\\s*${SURROUND}))`)
const named = re(`([\\s\\S]+?)(?:を\\s*(ダブルクリック|右クリック)${DO}|(を)\\s*${PRESS}|(?:に\\s*${MARK}|を\\s*${SURROUND}))`)
const gestureOf = (special, press) =>
  special === 'ダブルクリック' ? 'double click' : special === '右クリック' ? 'right click' : press ? 'click' : 'mark'

export function fromJapanese(text) {
  const s = request(text)
  if (!s || s.length > 400) return null
  for (const [pattern, english] of phrases) if (pattern.test(s)) return english

  for (const pattern of scrolls) {
    const m = pattern.exec(s)
    if (!m) continue
    const axis = axes[m[2]] ?? (m[2] === 'アップ' ? 'up' : 'down')
    const little = m[1] || m[3]
    const distance = m[4] || m[5]
    if ((little && distance) || (m[1] && m[3]) || (m[4] && m[5])) return null
    return `scroll ${axis}` + (distance ? ` ${halfWidth(distance)}` : little ? ' a little' : '')
  }

  for (const [pattern, english] of actions) {
    const m = pattern.exec(s)
    if (m) return halfWidth(english(m))
  }

  const number = numbered.exec(s)
  if (number) {
    const explicit = number[1] || number[3] ? 'number ' : ''
    return `${gestureOf(number[4], number[5])} ${explicit}${halfWidth(number[2])}`
  }

  const find = /^(?:ページ内を?)?検索して[、,]?\s*「([^「」\r\n]{1,120})」と入力(?:する|して)?$/u.exec(s)
  if (find && !/["“”]/.test(find[1])) return `find then type "${find[1]}"`

  const typed = /^([\s\S]+?)と\s*(?:入力(?:する|して)?|タイプ(?:する|して)?|打(?:つ|って))$/u.exec(s)
  if (typed) {
    const literal = quoted.exec(typed[1].trim())
    if (literal) return `type 「${literal[1]}」`
    // 「検索欄に東京と入力」の入力先まで文字として打たないよう、助詞を含む文は見送る。
    // 「ちゃんと入力して」は文字の指定ではない。
    return /[をにへ「」『』“”"\r\n]|(?:ちゃん|きちん|さっさ|もっ)$/u.test(typed[1]) ? null : 'type ' + typed[1].trim()
  }

  const wait = /^([\d０-９]+(?:[.．][\d０-９]+)?)\s*(ミリ秒|秒)(?:間)?(?:待つ|待って|待機(?:する|して)?)$/u.exec(s)
  if (wait) return `wait ${Math.round(Number(halfWidth(wait[1])) * (wait[2] === '秒' ? 1000 : 1))}`

  const press = keyPress(s)
  if (press) return press

  const title = /^(?:ポスターの)?タイトルを\s*(?:「([^「」\r\n]{1,90})」|([^「」をに、。\r\n]{1,90}))に(?:変更(?:する|して)?|変え(?:る|て)|する|して)$/u.exec(s)
  if (title) return `Change title to ${title[1] ?? title[2].trim()}`

  const control = named.exec(s)
  if (!control) return null
  const name = controlName(control[1])
  return name && `${gestureOf(control[2], control[3])} 「${name}」`
}

// アプリや URL を開く命令。項目の操作とは分けて、開く処理だけが使う。
export function fromJapaneseOpen(text) {
  const s = request(text)
  if (!s || s.length > 2100) return null
  const edge = /^(?:(?:Microsoft\s*)?Edge|エッジ)で\s*/iu.exec(s)
  const rest = edge ? s.slice(edge[0].length) : s
  const open = /^(\S[\s\S]*?)\s*を\s*(?:開く|開いて|起動(?:する|して)?|立ち上げ(?:る|て))$/u.exec(rest)
  if (open) return notAName.test(open[1]) ? null : `open ${open[1]}${edge ? ' in Edge' : ''}`
  const change = /^(\S[\s\S]*?)\s*に\s*切り替え(?:る|て)?$/u.exec(s)
  return change && !notAName.test(change[1]) ? `switch to ${change[1]}` : null
}

export function fromJapaneseWorkflow(text) {
  const s = request(text)
  if (!s) return null
  const run = '(?:実行|開始|起動)(?:する|して)?'
  const before = new RegExp(`^ワークフロー(?:を${run}|実行)\\s*[:：]\\s*([\\s\\S]+)$`, 'u').exec(s)
  const after = new RegExp(`^ワークフロー\\s*(「[^「」]+」|[^「」を]+?)\\s*を\\s*${run}$`, 'u').exec(s)
  const name = (before ?? after)?.[1]?.trim().replace(/^「([^「」]+)」$/u, '$1')
  return name ? `run workflow ${name}` : null
}

// 複数の命令をつなぐ言葉。引用符の中は planLocal() 側で除外する。
export const japaneseSeparator =
  '(?<=[てで])[、,]?\\s*(?:それから|次に|つぎに|そのあと|その後)[、,]?\\s*|[、。]\\s*(?:それから|次に|つぎに|そのあと|その後|続けて)[、,]?\\s*|(?<=して)から[、,]?\\s*'

const unquoted = (text) => text.replace(/「[^」]*」|『[^』]*』|“[^”]*”|"[^"]*"/gu, '「」')
const TAIL = '(?:ください|下さい|くれ|おいて|ね|よ|な|です)*'
// 「動画を止めて」「予約をキャンセルして」は普通の依頼。作業そのものを指すときだけ停止とみなす。
const SELF = '(?:(?:それ|これ|今の|いまの|作業|操作|処理|タスク|全部|すべて|依頼|指示)(?:を|は|も)?|いったん|一旦|一度|もう|やっぱり|やはり|ちょっと|少し|すぐ(?:に)?)'
const HALT = '(?:止めて|とめて|止まって|停止(?:して)?|一時停止(?:して)?|中止(?:して)?|中断(?:して)?|ストップ(?:して)?|キャンセル(?:して)?|取り消(?:し|して)|取消(?:し|して)?|待って|まって|待った)'
const halt = new RegExp(`(?:^|[、。,，.!！?？\\s]|${SELF})\\s*${HALT}${TAIL}$`, 'u')
// 「定期購読をやめて」「広告メールはいらない」も普通の依頼。作業や今の操作を指すときだけ取り消しとみなす。
const OWN = `(?:${SELF}|(?:クリック|タップ|スクロール|ドラッグ|入力|送信|検索|録音)(?:を|は)?|の(?:を|は))`
const abandon = new RegExp(`(?:^|[、。,，.!！?？\\s]|${OWN})\\s*(?:やめ(?:て|る|ろ|よう|とく|ておく|ます)|(?:やっぱり|やはり|もう)?なし|(?:やっぱり|やはり|もう)いい|なしで|なしに(?:する|して)|いりません|いらない|不要|忘れて)${TAIL}$`, 'u')
const negated = new RegExp(`(?:(?:し|さ|わ|か|が|た|ば|ま|ら|れ|け|え|め|て|べ)ないで|なくて(?:いい|よい|大丈夫)|(?:し|す)るな)${TAIL}$`, 'u')

const clausesOf = (text) =>
  unquoted(String(text ?? '').normalize('NFC'))
    .split(/[、。,，;；!！…]+/u)
    .map((part) => part.trim().replace(/[.?？\s]+$/u, ''))
    .filter(Boolean)

export function withdrawnJapanese(text) {
  return isJapanese(text) && clausesOf(text).some(vetoJapanese)
}

export function vetoJapanese(part) {
  return isJapanese(part) && (halt.test(part) || abandon.test(part) || negated.test(part))
}

// 最後の一言で、依頼そのものを取り消しているかどうか。
// 「下書きを作って、送信はしないで」は条件なので取り消しではない。頼んだ操作を打ち消す「押して、押さないで」は取り消し。
export function endsWithdrawn(text) {
  if (!isJapanese(text)) return false
  const parts = clausesOf(text)
  const last = parts.at(-1) ?? ''
  if (halt.test(last) || abandon.test(last)) return true
  const found = negated.exec(last)
  if (!found) return false
  const said = last.slice(0, found.index + 1)
  if (parts.length === 1 || /^(?:やっぱり?|やはり|いや|違う|ちがう)/u.test(last)) return true
  if (/^(?:ただし?|でも|けど|だけど|なお)/u.test(last) || /[はも][^はもをにが]{0,8}$/u.test(said)) return false
  // 打ち消した動作を前に頼んでいれば取り消し。
  const verb = /([\p{Script=Han}\p{Script=Katakana}ー]+)\p{Script=Hiragana}*$/u.exec(said)?.[1]
  return verb ? parts.slice(0, -1).some((part) => part.includes(verb)) : said.length <= 2
}

// 途中の「押さないで」も含めて、何かを打ち消しているかどうか。最後に付けた条件だけなら含めない。
export function rejectsJapanese(text) {
  return isJapanese(text) && (endsWithdrawn(text) || clausesOf(text).slice(0, -1).some(vetoJapanese))
}

export const splitJapanese = (text) => (isJapanese(text) ? text.replace(/、/g, '，') : text)

export const conditionalJapanese = (text) =>
  isJapanese(text) && /もし|(?:たら|だら|れば|なら|ときだけ|とき(?:に|は)|場合(?:は|だけ|に)?|限り|ない限り)(?=$|[、。,\s]|[^ぁ-ん])/u.test(unquoted(text))

const plain = (text) =>
  unquoted(String(text ?? '').normalize('NFC')).trim().replace(/[。.!！…\s]+$/u, '').replace(/(?:ください|下さい)$/u, '')

// 文全体が停止・一時停止・再開の合図のときだけ値を返す。「停止をクリック」は対象にしない。
// 漢字だけの「停止」は中国語側の判定が受け持つ。
export function controlJapanese(text) {
  const s = plain(text)
  if (/^(?:(?:ちょっと|少し|すこし)?(?:待って|まって|待った)(?:ね|て)?|一時停止(?:して)?|(?:いったん|一旦)(?:止めて|停止(?:して)?|ストップ|待って)|まだ(?:押さ|送ら|クリックし|送信し|動かさ)ないで|(?:押さ|送ら|クリックし|送信し|触ら|スクロールし)ないで)$/u.test(s)) return 'pause'
  if (/^(?:(?:作業|操作|タスク|処理)を)?(?:もう|すぐに?)?(?:止めて|とめて|止まって|停止(?:して)?|ストップ(?:して)?|中止(?:して)?|やめて|キャンセル(?:して)?|取り消して)$/u.test(s)) return 'stop'
  if (/^(?:続けて|つづけて|続行(?:して)?|再開(?:して)?|そのまま続けて|続き(?:を)?(?:お願い(?:します)?|やって))$/u.test(s)) return 'resume'
}

export const discardsRecording = (text) =>
  /^(?:(?:今|いま)の(?:は|録音は)?(?:なし|取り消し|取り消して|忘れて)|録音を(?:取り消して|破棄して|やめて))$/u.test(plain(text))

// 助詞などで文が途切れているときは、続きを待つ。
export const unfinishedJapanese = (text) => {
  if (!isJapanese(text)) return false
  const s = text.trim().replace(/[。.!！]$/u, '')
  // 「次へ」は、それだけで完結した指示。
  if (/^(?:次|つぎ|前|まえ|上|下|右|左|先)へ$/u.test(s)) return false
  return /(?:を|へ|が|(?<!な|どこ)に|それから|次に|そのあと|その後|えっと|えーと|じゃなくて|ではなくて?)$/u.test(s)
}

const lead = '(?:(?:ちょっと)?待って[、。,.!！\\s]*)?'
const correction = new RegExp(`^${lead}(?:違う|ちがう|違います|そうじゃなくて|そうではなくて?|それじゃなくて|間違えた|まちがえた|やっぱり|やはり|訂正|修正|変更)(?:[、。,，.:：…—\\s]+([\\s\\S]*)|$)`, 'u')
const replacement = new RegExp(`^${lead}((?:[^、。,，\\r\\n]+?)に(?:変更(?:して)?|変えて|直して|切り替えて|して)(?:ください)?)$`, 'u')

export function correctionJapanese(text) {
  return correction.exec(text.trim())
}

// 「進行中に変えて」のように、置き換え先だけを言い直した文。
export function replacementJapanese(text) {
  return isJapanese(text) ? (replacement.exec(text.trim().replace(/[。.!！]+$/u, ''))?.[1] ?? null) : null
}

export function replacementTarget(text) {
  return /^(?:[^、。]*?を)?(.+?)に(?:変更(?:して)?|変えて|直して|切り替えて|して)(?:ください)?$/u.exec(text)?.[1]?.trim() ?? null
}

export const newTaskJapanese = /^(?:新しい|次の|別の)(?:作業|依頼|タスク|仕事)\s*[:：]\s*(.+)$/su
export const switchJapanese =
  /^(?:(?:新しい|次の|別の)(?:作業|依頼|タスク|仕事)(?:に切り替えて)?\s*[:：、,]\s*|(?:それ|これ|今の作業)は(?:もう)?(?:いい|やめて|中止して)(?:から)?[、,。]\s*|代わりに[、,]?\s*)([\s\S]+)$/u
// 区切りがないときは、つなぎの言葉も残す。「合わせて5000円以内」から「合わせて」を削ると意味が変わる。
const ALSO = '(?:それと|あわせて|合わせて|さらに|ついでに|加えて|追加で|もう(?:1|１|一)つ|あと(?!で|から|[\\d０-９一二三四五六七八九十何数半]|どの|少し|ちょっと))'
export const appendJapanese = new RegExp(`^(?:${ALSO}[、,:：\\s]\\s*([\\s\\S]+)|(${ALSO}[\\s\\S]+))$`, 'u')
// 作業中の相づち。依頼ではないので、作業は止めない。
export const asideJapanese = /^(?:はい(?:はい)?|うん(?:うん)?|ええ|了解(?:です)?|分かった|わかった|なるほど|そうです(?:ね)?|そうだね|オッケー|いいね)[。.!！、…]*$/u
export const acknowledgeJapanese = /^(?:はい|うん|ええ|了解(?:です)?|分かった|わかった|オッケー|えっと|えーと|うーん|いいえ|いや)[。.!！…]*$/u
export const reportedJapanese = /^(?:画面|ボタン|メッセージ|ページ|ダイアログ|ウィンドウ|モデル)(?:には?|は|が)[\s\S]*(?:と|って)(?:表示|書いて|書かれて|出て|言って|答え)[\s\S]*$/u

// 「〜してもらえますか」は依頼なので、質問には含めない。
const asksPolitely = /(?:もらえ|くれ|いただけ|もらい|いただき)(?:る|ます|ません)か?$/u
const questionEnd = /(?:です|でした|ます|ました|ません|でしょう|だろう|の|た)か$|かな$|だっけ$|でしょう$|(?:何|なに|どこ|どれ|いつ|誰|だれ|なぜ|どう)$/u

export function questionEndingJapanese(text) {
  if (!isJapanese(text)) return false
  const s = plain(text).replace(/[?？]+$/u, '')
  return !asksPolitely.test(s) && questionEnd.test(s)
}

export function questionKindJapanese(text) {
  if (!isJapanese(text)) return
  const s = plain(text)
  const asks = /[?？]$/.test(s) || questionEndingJapanese(s) || /教えて$/u.test(s)
  if (asksPolitely.test(s.replace(/[?？]+$/u, ''))) return
  if (!asks) return acknowledgeJapanese.test(s) ? 'clarify' : undefined
  if (/なぜ|なんで|どうして|理由/u.test(s)) return 'why'
  if (/画面|見え/u.test(s)) return 'screen'
  if (/進捗|進み具合|進んで|どこまで|状況|何を(?:し|やっ)|今(?:は)?どう|終わっ|終わり|残り|あと(?:何|どの)|次は/u.test(s)) return 'status'
  return 'clarify'
}

const didIt = /(?:クリック|タップ|入力|選択|保存|変更|ドラッグ|移動|削除|送信)しました|(?:押し|開き|閉じ|選び|変え|切り替え|消し)ました|^(?:完了(?:しました|です)?|できました|終わりました)$/u
const asked = /(?:クリック|タップ|入力|選択|保存|変更|ドラッグ|移動|削除|送信)(?:する|して)?$|(?:押|開|閉|選|変え|切り替え|消)(?:す|く|じる|ぶ|る|して|いて|じて|んで|て)$/u

// 操作していないのに「保存しました」と答える返答を見分ける。
export function claimedJapanese(goal, answer) {
  const s = request(goal)
  return Boolean(s && asked.test(s) && didIt.test(answer.trim().replace(/[。.!！]+$/u, '')))
}
