import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  HAAS_JA_MODEL_NAME,
  HAAS_SPEECH_PACK,
  QWEN3_ASR_MODEL_NAME,
  SILERO_VAD_FILE,
  SILERO_VAD_SPEC,
  detectVoiceFiles,
  getSpeechPack,
  haasModelFiles,
  installSpeechPack,
  listSpeechPacks,
  packModelFiles,
  parseSpeechPackId,
  prepareHaasModel,
  resolveSpeechSelection,
  resolveVoice,
} from '../desktop/speech-packs.mjs'
import { HaasSpeech, Speech } from '../desktop/speech.mjs'
import { joinUtteranceParts } from '../desktop/ptt.mjs'
import { isCancelUtterance, localControl, unfinished } from '../desktop/voice-intent.mjs'

// decoderのグラフに「mode = 0（言ったとおりに書き起こす）」という既定値を1つ足すprotobufの断片。
const MODE_DEFAULT = '3a122a100801100642046d6f64654a0400000000'

const sha256 = (data) => createHash('sha256').update(data).digest('hex')

function tempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), 'skydive-haas-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

// 配布されている圧縮ファイルの中身と同じ名前のファイル。
function makeArchiveDir(dir) {
  mkdirSync(dir, { recursive: true })
  for (const name of ['encoder.int8.onnx', 'encoder.int8.weights', 'decoder.int8.onnx', 'joiner.int8.onnx', 'tokens.txt', 'bpe.vocab']) {
    writeFileSync(join(dir, name), 'haas ' + name)
  }
  return dir
}

function makeHaasDir(dir) {
  makeArchiveDir(dir)
  writeFileSync(join(dir, SILERO_VAD_FILE), 'vad')
  prepareHaasModel(dir)
  return dir
}

function fakeSherpa(outputs) {
  const calls = { configs: [], options: [] }
  const segments = []
  const sherpa = {
    Vad: class {
      acceptWaveform() {
        segments.push({ samples: new Float32Array(3200).fill(0.2) })
      }
      isEmpty() {
        return segments.length === 0
      }
      front() {
        return segments[0]
      }
      pop() {
        segments.shift()
      }
    },
    OfflineRecognizer: class {
      constructor(config) {
        calls.configs.push(config)
      }
      createStream() {
        return { setOption: (key, value) => calls.options.push([key, value]), acceptWaveform() {} }
      }
      decode() {}
      getResult() {
        return { text: outputs.shift() ?? '' }
      }
    },
  }
  return { sherpa, calls }
}

test('Haas-jaは、日本語だけの音声パックとして一覧に出る', () => {
  for (const alias of ['haas', 'haas-ja', 'Haas-ja-v1.5', HAAS_JA_MODEL_NAME]) {
    assert.equal(parseSpeechPackId(alias), HAAS_SPEECH_PACK)
  }
  const pack = getSpeechPack(HAAS_SPEECH_PACK)
  assert.deepEqual(pack.languages, ['ja'])
  assert.equal(pack.streaming, false)
  assert.equal(pack.default, false)
  assert.equal(pack.license, 'Apache-2.0')
  assert.equal(pack.sha256, 'ff57da953278888ce9da4d619ac1ddd1833126a148a00ab0e8093020caf6e4e7')
  assert.match(pack.url, /\/asr-models\/sherpa-onnx-nemo-haas-ja-v1\.5-int8\.tar\.bz2$/)
  assert.ok(pack.maxArchiveBytes > pack.sizeBytes)
})

test('Haas-jaのフォルダーを、ファイル名が似ているほかのパックと取り違えない', (t) => {
  const root = tempDir(t)
  const dir = makeHaasDir(join(root, HAAS_JA_MODEL_NAME))
  assert.equal(detectVoiceFiles(dir)?.pack, HAAS_SPEECH_PACK)
  assert.equal(packModelFiles('zh-en', dir), undefined)
  assert.equal(packModelFiles('multilingual', dir), undefined)
  const found = resolveVoice({ env: { SKYDIVE_ASR_DIR: dir }, home: root, resourcesPath: '', appRoot: '' })
  assert.equal(found?.pack, HAAS_SPEECH_PACK)
  assert.equal(found?.dir, dir)
  const installed = listSpeechPacks({ env: {}, home: root, resourcesPath: '', appRoot: '' }).filter((p) => p.installed)
  assert.deepEqual(installed.map((p) => p.id), [HAAS_SPEECH_PACK])
})

test('Haas-jaは、ファイルが欠けているか、書き起こし方の既定値がないと使わない', (t) => {
  const root = tempDir(t)
  for (const missing of ['encoder.int8.onnx', 'encoder.int8.weights', 'decoder.int8.onnx', 'joiner.int8.onnx', 'tokens.txt', SILERO_VAD_FILE]) {
    const dir = makeHaasDir(join(root, 'no-' + missing))
    rmSync(join(dir, missing))
    assert.equal(haasModelFiles(dir), undefined, missing)
  }
  const raw = makeArchiveDir(join(root, 'raw'))
  writeFileSync(join(raw, SILERO_VAD_FILE), 'vad')
  assert.equal(haasModelFiles(raw), undefined)

  // 2回行っても、足すのは1回だけ。
  prepareHaasModel(raw)
  prepareHaasModel(raw)
  const decoder = readFileSync(join(raw, 'decoder.int8.onnx'))
  assert.equal(decoder.toString('hex'), Buffer.from('haas decoder.int8.onnx').toString('hex') + MODE_DEFAULT)
  assert.ok(haasModelFiles(raw))
})

function installer(home, requested = []) {
  const archive = Buffer.from('mock-haas-archive')
  return () =>
    installSpeechPack({
      pack: HAAS_SPEECH_PACK,
      home,
      expectedSha256: sha256(archive),
      envFile: join(home, '.env'),
      env: { SKYDIVE_HAAS_VOICE_URL: 'https://mirror.example/haas.tar.bz2' },
      fetchImpl: async (url) => {
        requested.push(String(url))
        return new Response(String(url).includes(SILERO_VAD_FILE) ? 'not-real-vad' : archive)
      },
      exec: (_command, args) => makeArchiveDir(join(args[args.indexOf('-C') + 1], HAAS_JA_MODEL_NAME)),
      log: () => {},
    })
}

test('Haas-jaのインストールは、指定した配布元を使い、途中で失敗したら何も残さない', async (t) => {
  const home = tempDir(t)
  const requested = []
  await assert.rejects(installer(home, requested)(), /校验失败/)
  assert.ok(requested.includes('https://mirror.example/haas.tar.bz2'))
  assert.equal(existsSync(join(home, HAAS_JA_MODEL_NAME)), false)
})

// VADはハッシュ値が固定なので、本物のファイルがあるときだけ最後まで試す。
const realVad = process.env.SKYDIVE_TEST_SILERO_VAD
test('Haas-jaのインストールが終わると、既定値を足したモデルとVADがそろう', { skip: !realVad && 'SKYDIVE_TEST_SILERO_VADに本物のsilero_vad.onnxを指定したときだけ' }, async (t) => {
  const home = tempDir(t)
  writeFileSync(join(home, SILERO_VAD_FILE), readFileSync(realVad))
  const install = installer(home)
  assert.equal((await install()).installed, true)
  const files = haasModelFiles(join(home, HAAS_JA_MODEL_NAME))
  assert.ok(readFileSync(files.decoder).toString('hex').endsWith(MODE_DEFAULT))
  assert.equal(sha256(readFileSync(files.vad)), SILERO_VAD_SPEC.sha256)
  assert.equal((await install()).installed, false)
})

test('Haas-jaを選んだまま日本語以外に切り替えたら、その言語が分かるパックを使う', () => {
  const choose = (language, ...installed) =>
    resolveSpeechSelection({
      pack: HAAS_SPEECH_PACK,
      language,
      packs: Object.fromEntries(installed.map((id) => [id, { installed: true }])),
    })
  assert.equal(choose('ja', 'haas', 'qwen3').effectivePack, 'haas')
  assert.equal(choose('ja', 'haas', 'qwen3').ready, true)
  assert.equal(choose('ja').effectivePack, 'haas')
  assert.equal(choose('en', 'haas', 'qwen3').effectivePack, 'qwen3')
  assert.equal(choose('en', 'haas', 'qwen3', 'zh-en').effectivePack, 'zh-en')
  assert.equal(choose('en', 'haas').effectivePack, 'zh-en')
  assert.equal(choose('en', 'haas').ready, false)
  assert.equal(choose('auto', 'haas', 'qwen3').effectivePack, 'qwen3')
  assert.equal(choose('bn', 'haas', 'qwen3').effectivePack, 'multilingual')
  assert.equal(choose('en', 'haas', 'qwen3').pack, 'haas', '日本語に戻したときのために、選んだパックは覚えておく')
})

test('HaasSpeechは、NeMoのトランスデューサーとして読み込み、言語は指定しない', (t) => {
  const dir = makeHaasDir(join(tempDir(t), HAAS_JA_MODEL_NAME))
  const { sherpa, calls } = fakeSherpa(['はい。'])
  const heard = []
  const speech = new Speech(dir, (text, final) => heard.push([text, final]), 'normal', { pack: HAAS_SPEECH_PACK, language: 'ja', sherpa })
  assert.equal(speech.engine, 'haas')
  assert.ok(speech.impl instanceof HaasSpeech)
  const { modelConfig } = calls.configs[0]
  assert.equal(modelConfig.modelType, 'nemo_transducer')
  assert.equal(modelConfig.transducer.encoder, join(dir, 'encoder.int8.onnx'))
  assert.equal(modelConfig.transducer.decoder, join(dir, 'decoder.int8.onnx'))
  assert.equal(modelConfig.transducer.joiner, join(dir, 'joiner.int8.onnx'))
  assert.equal(modelConfig.tokens, join(dir, 'tokens.txt'))
  assert.equal(modelConfig.qwen3Asr, undefined)
  speech.push(new Float32Array([0.8]))
  assert.deepEqual(heard, [['はい。', true]])
  assert.deepEqual(calls.options, [])
  // パックを指定しなくても、フォルダーの中身から選べる。
  assert.equal(new Speech(dir, () => {}, 'normal', { sherpa: fakeSherpa([]).sherpa }).engine, 'haas')
})

test('Haas-jaが文末に付ける読点と、アプリ名のつづりの癖を直す', (t) => {
  const dir = makeHaasDir(join(tempDir(t), HAAS_JA_MODEL_NAME))
  const cases = [
    ['止めて、', '止めて。'],
    ['ウィンドウを閉じて、', 'ウィンドウを閉じて。'],
    ['はい、', 'はい。'],
    ['それを押さないで、', 'それを押さないで。'],
    ['crome で新しいタブを開いて。', 'Chromeで新しいタブを開いて。'],
    ['cromeで新しいタブを開いて、', 'Chromeで新しいタブを開いて。'],
    ['githのプルリクエストを確認して。', 'GitHubのプルリクエストを確認して。'],
    ['githハブのプルリクエストを確認して。', 'GitHubのプルリクエストを確認して。'],
    ['設定を開いて bluetooth をオフにして。', '設定を開いてbluetoothをオフにして。'],
    // 「返信」と「変身」は同じ音。PCへの指示で「〜に変身して」と言うことはまずない。
    ['スラックで田中さんに変身して。', 'スラックで田中さんに返信して。'],
    ['変身して。', '返信して。'],
    // 直してはいけないもの。
    ['変身シーンの動画を検索して。', '変身シーンの動画を検索して。'],
    ['主人公が変身する動画を開いて。', '主人公が変身する動画を開いて。'],
    ['メモ帳を開いて、電卓も開いて。', 'メモ帳を開いて、電卓も開いて。'],
    ['New York Times を開いて。', 'New York Timesを開いて。'],
    ['monochrome の写真を開いて。', 'monochromeの写真を開いて。'],
    ['GitHubを開いて。', 'GitHubを開いて。'],
    // 文の途中で切れたときの読点は、続きを待つ合図なので残す。
    ['このファイルを、', 'このファイルを、'],
    ['画面が重いので、', '画面が重いので、'],
    ['そして、', 'そして、'],
  ]
  const { sherpa } = fakeSherpa(cases.map(([raw]) => raw))
  const heard = []
  const speech = new HaasSpeech(dir, (text) => heard.push(text), 'normal', { language: 'ja', sherpa })
  for (const _ of cases) speech.push(new Float32Array([0.8]))
  assert.deepEqual(heard, cases.map(([, clean]) => clean))
  // 読点が残ると「止めて」が停止にならない。
  assert.equal(localControl(heard[0]), 'stop')
  assert.equal(unfinished(heard[0]), false)
  assert.equal(unfinished(heard.at(-3)), true)
})

test('間を空けて「やめて」と言い足したら、取り消しになる', (t) => {
  const dir = makeHaasDir(join(tempDir(t), HAAS_JA_MODEL_NAME))
  const heard = []
  const speech = new HaasSpeech(dir, (text) => heard.push(text), 'normal', { language: 'ja', sherpa: fakeSherpa(['保存をクリックして、', 'やめて。']).sherpa })
  speech.push(new Float32Array([0.8]))
  speech.push(new Float32Array([0.8]))
  assert.equal(isCancelUtterance(joinUtteranceParts(heard)), true)
})

test('既定のパックとQwen3-ASRの判定は変わらない', (t) => {
  const root = tempDir(t)
  const zipformer = join(root, 'zipformer')
  mkdirSync(zipformer)
  for (const name of ['encoder.int8.onnx', 'decoder.onnx', 'joiner.int8.onnx', 'tokens.txt']) writeFileSync(join(zipformer, name), name)
  assert.equal(detectVoiceFiles(zipformer)?.pack, 'zh-en')
  const qwen = join(root, QWEN3_ASR_MODEL_NAME)
  mkdirSync(join(qwen, 'tokenizer'), { recursive: true })
  for (const name of ['conv_frontend.onnx', 'encoder.int8.onnx', 'decoder.int8.onnx', SILERO_VAD_FILE]) writeFileSync(join(qwen, name), name)
  for (const name of ['vocab.json', 'merges.txt', 'tokenizer_config.json']) writeFileSync(join(qwen, 'tokenizer', name), '{}')
  assert.equal(detectVoiceFiles(qwen)?.pack, 'qwen3')
})

test('設定画面では、日本語で使っているときだけHaas-jaを選べる', () => {
  const html = readFileSync(new URL('../ui/index.html', import.meta.url), 'utf8')
  for (const id of ['speechPack', 'wizSpeechPack']) {
    const select = new RegExp(`<select id="${id}"[\\s\\S]*?</select>`).exec(html)[0]
    assert.match(select, /<option value="haas" hidden disabled>/)
  }
  const app = readFileSync(new URL('../ui/app.mjs', import.meta.url), 'utf8')
  assert.match(app, /\['zh-en', 'multilingual', 'qwen3', 'haas'\]\.includes\(savedSpeechPack\)/)
  assert.match(app, /option\[value="haas"\]/)
})
