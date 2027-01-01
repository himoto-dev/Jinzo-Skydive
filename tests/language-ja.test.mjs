import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ja, jaMessages } from '../ui/ja.mjs'
import { buildTrayMenuTemplate } from '../desktop/tray.mjs'
import { planLocal } from '../src/local.mjs'
import { describe } from '../src/actions.mjs'

const GLOBALS = ['location', 'localStorage', 'navigator', 'document', 'NodeFilter', 'window']
const kana = /[ぁ-んァ-ヶ]/
// 中国語の簡体字にしかない字。日本語の文に混ざっていたら訳し漏れ。
const simplified = /[这请开关个们为时间话说设输击选显权应连测试错误无语页动暂执继续发删购经过还没让从么]/

async function withLanguage({ search = '', saved = null, navigator = 'en-US' }, run) {
  const previous = GLOBALS.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)])
  const store = new Map(saved ? [['language', saved]] : [])
  const define = (name, value) => Object.defineProperty(globalThis, name, { configurable: true, value })
  define('location', { search, href: 'http://localhost/' + search, reload() {} })
  define('localStorage', { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) })
  define('navigator', { language: navigator })
  define('window', {})
  define('NodeFilter', { SHOW_TEXT: 4 })
  define('document', {
    documentElement: {},
    createTreeWalker: () => ({ nextNode: () => false }),
    querySelectorAll: () => [],
    getElementById: () => ({}),
  })
  try {
    return await run(await import(`../ui/language.mjs?ja-test=${Math.random()}`))
  } finally {
    for (const [name, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor)
      else delete globalThis[name]
    }
  }
}

test('日本語は、URL・保存した選択・システムの言語から選ばれる', async () => {
  for (const options of [{ search: '?lang=ja' }, { search: '?lang=ja-JP' }, { saved: 'ja' }, { navigator: 'ja-JP' }]) {
    await withLanguage(options, ({ lang }) => assert.equal(lang, 'ja', JSON.stringify(options)))
  }
  await withLanguage({ saved: 'en', navigator: 'ja-JP' }, ({ lang }) => assert.equal(lang, 'en'))
  await withLanguage({ navigator: 'zh-CN' }, ({ lang }) => assert.equal(lang, 'zh'))
})

test('画面の文言はすべて日本語訳がある', () => {
  const source = readFileSync(new URL('../ui/language.mjs', import.meta.url), 'utf8')
  const block = source.match(/const translations = \{([\s\S]*?)\r?\n\}/)
  const english = Object.values(new Function('return {' + block[1] + '\n}')())
  assert.deepEqual([...new Set(english)].filter((text) => !Object.hasOwn(ja, text)).sort(), [])
})

test('訳文は差し込み部分をそろえ、中国語を残さない', () => {
  const names = (text) => (text.match(/\{\w+\}/g) ?? []).sort()
  for (const [text, translation] of Object.entries(ja)) {
    assert.deepEqual(names(translation), names(text), text)
    assert.doesNotMatch(translation, simplified, text)
    // 文の途中で半角の句読点を使わない。
    if (kana.test(translation)) assert.doesNotMatch(translation, /[ぁ-んァ-ヶ一-龠][,.!?](?:\s|$)/, text)
  }
})

test('t()・pick()・接続の結果・実行中に作る文を日本語にする', async () => {
  await withLanguage({ search: '?lang=ja' }, ({ t, pick, connectionMessage, probeMessage }) => {
    for (const text of [
      t('正在聆听…'),
      t('点击 100,200'),
      t('预演：点击 100,200'),
      t('DeepSeek 请求失败 (HTTP 401)'),
      t('第 3 步目标控件不能为空'),
      t('选区请求失败 (502)'),
      pick('Step history', '步骤回看', 'Historial de pasos'),
      pick('12 steps', '12 步', '12 pasos'),
      pick('Downloading v0.8.0…', '', ''),
      pick('v0.8.0 available.', '', ''),
      pick('Found 2 local model(s).', '', ''),
      pick('Auto-approving in 3 s — move pointer or press Esc to cancel.', '', ''),
      connectionMessage('Enter a valid API key.'),
      probeMessage('key'),
    ]) {
      assert.match(text, /[ぁ-んァ-ヶ]|手順/, text)
      assert.doesNotMatch(text, simplified, text)
    }
    assert.match(t('点击 100,200'), /100,200/)
    assert.match(pick('v0.8.0 available.', '', ''), /v0\.8\.0/)
    assert.equal(pick('Auto', '自动', 'Auto'), '自動')
    assert.equal(t('API Base'), '接続先URL')
  })
})

test('操作の名前と、組み立てて出す文に中国語を残さない', async () => {
  await withLanguage({ search: '?lang=ja' }, ({ t }) => {
    const actions = [
      { name: 'click', x: 1, y: 2 },
      { name: 'click', x: 1, y: 2, label: '保存' },
      { name: 'doubleClick', x: 1, y: 2 },
      { name: 'rightClick', x: 1, y: 2 },
      { name: 'drag', x: 1, y: 2, x2: 3, y2: 4 },
      { name: 'type', text: 'こんにちは' },
      { name: 'key', key: 'enter' },
      { name: 'wait', ms: 500 },
      { name: 'clear' },
      { name: 'mark', x: 1, y: 2 },
      { name: 'scroll', dy: 380 },
      { name: 'scroll', dx: -380 },
      { name: 'scroll', dx: 380, dy: 380 },
      { name: 'locate', gesture: 'click', label: '保存' },
      { name: 'controlNumber', gesture: 'click', number: 3 },
      { name: 'controlNumbers', action: 'show' },
      { name: 'controlNumbers', action: 'hide' },
      { name: 'movePanel', corner: 'top-left' },
      { name: 'movePanel' },
      { name: 'app', op: 'open', query: 'メモ帳' },
      { name: 'app', op: 'switch', query: 'メモ帳' },
      { name: 'done' },
    ]
    for (const action of actions) {
      const text = describe(action)
      for (const source of [text, '预演：' + text, '仅标注：' + text, '已完成：' + text]) {
        assert.notEqual(t(source), source, source)
        assert.doesNotMatch(t(source), simplified, source)
      }
    }
    for (const source of [
      '已达到 40 步上限，请重新下令',
      '已完成 10 轮操作，请确认进度后点「继续执行」',
      '3/5 calls · 已暂停，请输入 /budget calls N 或提高美元预算 /budget usd N',
      '预算已达 80% · 4/5 calls',
      '工作流已完成：日報',
      '日報 · 第 2/5 步',
      '打开应用：メモ帳',
      '无法打开应用：メモ帳',
      '模型请求失败 (HTTP 404)，请检查模型名称、权限和额度',
      '编号 9 超出有效范围（1–5），请重新确认或说“显示编号”',
      '找到 2 个「保存」控件，已仅标出候选编号。请说「点击编号 1」或「点击编号 2」选择。',
      '页面持续重定向打转（反复回到 同一页面），可能需要登录或人工确认，已暂停。',
      'X11 未接受输入，请检查窗口和权限；输入已核验',
    ]) {
      assert.match(t(source), /[ぁ-んァ-ヶ]|手順/, source)
      assert.doesNotMatch(t(source), simplified, source)
    }
  })
  for (const [source, translation] of Object.entries(jaMessages)) assert.doesNotMatch(translation, simplified, source)
})

test('一時停止などの文に埋め込んだ操作の名前も日本語になる', async () => {
  const source = readFileSync(new URL('../src/task-progress.mjs', import.meta.url), 'utf8')
  const copies = [...source.matchAll(/`([^`]*\$\{describe\(a\)\}[^`]*)`/g)].map((m) => m[1]).filter((copy) => /[\u4e00-\u9fff]/.test(copy))
  assert.equal(copies.length, 4)
  const actions = [
    { name: 'click', x: 450, y: 697 },
    { name: 'doubleClick', x: 10, y: 20 },
    { name: 'type', text: '38' },
    { name: 'key', key: 'enter' },
    { name: 'scroll', x: 5, y: 5, dx: 0, dy: 300 },
  ]
  await withLanguage({ search: '?lang=ja' }, ({ t }) => {
    for (const copy of copies) for (const action of actions) {
      const message = t(copy.replace('${describe(a)}', describe(action)))
      assert.ok(message.includes(t(describe(action))), message)
      assert.doesNotMatch(message, simplified, message)
      assert.doesNotMatch(message, /[点按]/, message)
    }
  })
})

test('訳がない文は英語で出し、中国語は出さない', async () => {
  await withLanguage({ search: '?lang=ja' }, ({ t, pick }) => {
    assert.equal(pick('Not translated yet', '尚未翻译', 'Sin traducir'), 'Not translated yet')
    assert.equal(pick('constructor', '构造', 'constructor'), 'constructor')
    // モデルが書いた文は書き換えない。
    assert.equal(t('Full speed ahead'), 'Full speed ahead')
  })
})

test('練習用の画面の例は、日本語のまま3手順とも動く', async () => {
  await withLanguage({ search: '?lang=ja' }, ({ t, pick }) => {
    const prompt = [t('把配色换成日落'), t('把标题改成 Golden Hour'), t('圈出收藏按钮')].join(pick(' then ', '，然后', ' y luego '))
    const anchors = { dusk: { x: 120, y: 120 }, title: { x: 300, y: 200 }, star: { x: 420, y: 120 } }
    assert.match(prompt, kana)
    assert.deepEqual(
      planLocal(prompt, anchors).map((action) => action.name),
      ['click', 'click', 'key', 'type', 'mark', 'done'],
      prompt,
    )
  })
})

test('トレイのメニューは4行とも日本語', () => {
  assert.deepEqual(
    buildTrayMenuTemplate({ language: 'ja' }).map((item) => item.label),
    ['Valen Skydiveを表示／隠す', '範囲を選択…', '設定…', '終了'],
  )
})

// 画面に出る文を機械で洗い出し、訳し忘れを見つける。
test('画面、処理、本体のどの文も、中国語のまま出ない', async () => {
  const { readdirSync } = await import('node:fs')
  await withLanguage({ search: '?lang=ja' }, ({ t }) => {
    const left = []
    for (const dir of ['ui', 'src', 'desktop']) {
      for (const file of readdirSync(new URL(`../${dir}/`, import.meta.url)).filter((name) => name.endsWith('.mjs'))) {
        if (['language.mjs', 'ja.mjs', 'pt-br.mjs'].includes(file)) continue
        const source = readFileSync(new URL(`../${dir}/${file}`, import.meta.url), 'utf8')
        // 文の全体が1つの文字列になっているものだけ。数字などをつなぐ文は下で確かめる。
        for (const [, , text] of source.matchAll(/(?:\bt|Error|[rR]eport|fault)\(\s*(['"`])((?:(?!\1)[^\\\n])*[\u4e00-\u9fff](?:(?!\1)[^\\\n])*)\1\s*[,)]/g))
          if (!text.includes('${') && simplified.test(t(text))) left.push(`${dir}/${file}: ${text}`)
      }
    }
    assert.deepEqual([...new Set(left)], [])
    for (const text of [
      'Anthropic 请求失败 (HTTP 401)，请检查密钥、权限和额度',
      'DeepSeek 请求失败 (HTTP 401)，请检查密钥、权限和额度',
      'Gemini 请求失败 (HTTP 401)，请检查密钥、权限和额度',
      '模型请求失败 (HTTP 401)，请检查模型名称、权限和额度',
      '无法打开应用：Notepad',
      '当前会话不支持全局按键物理状态检测：x11',
      '目标实时复检未通过 (moved)',
      '无法估算 · /budget calls N / $1 · 3 calls',
    ]) assert.doesNotMatch(t(text), simplified, text)
  })
})
