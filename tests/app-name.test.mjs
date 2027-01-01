// アプリ名は Jinzo-Skydive。古い名前の残りを見つけ、前の名前で使っていた設定を引き継ぐ。
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { adoptPreviousName } from '../desktop/previous-name.mjs'
import { renderHomebrewCask } from '../tools/release-manifest.mjs'

const root = dirname(dirname(fileURLToPath(import.meta.url)))

// 本家が書いた文書と記録は、本家の名前のまま残す。一覧は docs/maintenance.md にもある。
const upstream = [
  /\.zh-CN\.(md|html)$/, /^docs\/(site|releases|benchmarks|licenses|moon-beat|media)\//, /^docs\/field-guide/,
  /^Casks\//, /^tools\/contributors\//, /^tests\/contributors\.test\.mjs$/, /^tests\/fixtures\/setup\/offline-pack\.bin$/,
]
// 前の名前から引き継ぐ部品、本家の配布情報と見比べるテスト、このテスト。
const migration = ['desktop/previous-name.mjs', 'tests/release-and-install.test.mjs', 'tests/app-name.test.mjs']
const old = /valen[ _-]?skydive|open[ _-]?skydive/i
const credit = [
  /\[Valen Skydive\]\(https:\/\/github\.com\/Valen-Team\/Valen-Skydive\)/g,
  /https?:\/\/[^\s)"'`]*valen-team[^\s)"'`]*/gi,
  /Valen-Team\/(valen|open)-skydive/gi,
]
// 前の名前から移る人と、本家を取り込む人への案内。
const guidance = {
  'docs/install.md': [/前の名前（Open Skydive、Valen Skydive）/, /「Open Skydive」フォルダー/, /`%APPDATA%\\Open Skydive`/],
  'docs/maintenance.md': [/本家の `Valen Skydive` と `Open Skydive` が残っていると/],
}

test('古い名前は、本家を指す所にしか残っていない', (t) => {
  let files
  try {
    files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean)
  } catch {
    return t.skip('Gitの一覧がない')
  }
  const left = []
  for (const file of files) {
    if (migration.includes(file) || upstream.some((rule) => rule.test(file)) || !existsSync(join(root, file))) continue
    if (old.test(file) && file !== 'assets/Open-Skydive.pdf') left.push(file + '（ファイル名）')
    const data = readFileSync(join(root, file))
    if (data.includes(0)) continue
    data.toString('utf8').split('\n').forEach((line, i) => {
      if (old.test([...credit, ...(guidance[file] ?? [])].reduce((text, rule) => text.replace(rule, ''), line))) left.push(`${file}:${i + 1} ${line.trim().slice(0, 110)}`)
    })
  }
  assert.deepEqual(left.slice(0, 40), [], `残り ${left.length} か所`)
})

test('READMEとライセンスは、本家が元になっていることを示す', () => {
  const readme = readFileSync(join(root, 'README.md'), 'utf8')
  assert.match(readme, /Jinzo-Skydive/)
  assert.match(readme, /\[Valen Skydive\]\(https:\/\/github\.com\/Valen-Team\/Valen-Skydive\)/)
  assert.match(readme, /Apache License 2\.0/)
})

test('コマンドの名前、インストーラー、配布元に、同じ名前の重なりや前の発行元がない', () => {
  const read = (file) => readFileSync(join(root, file), 'utf8')
  for (const file of ['package.json', 'package-lock.json']) {
    assert.equal(read(file).split('"jinzo-skydive-mcp"').length - 1, 1, file)
  }
  const removals = read('tools/windows.nsi').split('\n').filter((line) => /^  Delete "\$SMPROGRAMS/.test(line))
  assert.equal(new Set(removals).size, removals.length)
  assert.doesNotMatch(read('tools/windows.nsi'), /Valen/)
  assert.doesNotMatch(read('tools/build-installers.mjs'), /Valen/)
  assert.match(renderHomebrewCask({ version: '0.7.101', sha256: 'a'.repeat(64) }), /homepage "https:\/\/github\.com\/himoto-dev\/Jinzo-Skydive"/)
})

test('起動の部品は、引き継ぎに使う場所を読み込んでいる', () => {
  const main = readFileSync(join(root, 'desktop/main.mjs'), 'utf8')
  const imports = main.slice(0, main.indexOf('const { app,'))
  for (const name of ['voiceHome', 'APP_NAME', 'adoptPreviousName']) assert.match(imports, new RegExp(`\\b${name}\\b`))
})

function home(t) {
  const dir = mkdtempSync(join(tmpdir(), 'jinzo-name-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const put = (path, text) => {
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    writeFileSync(join(dir, path), text)
  }
  const paths = { appData: join(dir, 'AppData'), voiceRoot: join(dir, '.cache'), platform: 'win32' }
  return { dir, put, paths, at: (path) => join(dir, path) }
}

test('初めて起動したとき、接続、画面の設定、音声パックを引き継ぐ', (t) => {
  const { put, paths, at } = home(t)
  put('AppData/Open Skydive/connection.json', 'sealed')
  put('AppData/Open Skydive/Local State', 'key')
  put('AppData/Open Skydive/Local Storage/leveldb/000003.log', 'language')
  put('AppData/Open Skydive/Local Storage/leveldb/LOCK', '')
  put('AppData/Open Skydive/workflows/a.json', 'flow')
  put('AppData/Open Skydive/GPUCache/data_1', 'big')
  put('AppData/Open Skydive/Code Cache/js/index', 'big')
  put('AppData/Open Skydive/lockfile', '')
  put('AppData/Open Skydive/pending-upgrade.json', '{}')
  put('AppData/Open Skydive/updates/old.exe', 'big')
  put('.cache/open-skydive/whisper/model.onnx', 'voice')
  assert.equal(adoptPreviousName(paths), true)
  const read = (path) => readFileSync(at(path), 'utf8')
  assert.equal(read('AppData/Jinzo-Skydive/connection.json'), 'sealed')
  assert.equal(read('AppData/Jinzo-Skydive/Local State'), 'key')
  assert.equal(read('AppData/Jinzo-Skydive/Local Storage/leveldb/000003.log'), 'language')
  assert.equal(read('AppData/Jinzo-Skydive/workflows/a.json'), 'flow')
  // 作り直せるもの、起動中のアプリが使う鍵、前のアプリの更新の途中のものは写さない。
  for (const path of ['GPUCache', 'Code Cache', 'lockfile', 'Local Storage/leveldb/LOCK', 'pending-upgrade.json', 'updates']) {
    assert.equal(existsSync(at('AppData/Jinzo-Skydive/' + path)), false, path)
  }
  // 音声パックは大きいので、場所を取らない形（同じファイルへの別名）にする。
  assert.equal(read('.cache/jinzo-skydive/whisper/model.onnx'), 'voice')
  assert.equal(statSync(at('.cache/jinzo-skydive/whisper/model.onnx')).ino, statSync(at('.cache/open-skydive/whisper/model.onnx')).ino)
  // 元の設定には触らない。
  assert.equal(read('AppData/Open Skydive/connection.json'), 'sealed')
  assert.equal(existsSync(at('AppData/Open Skydive/GPUCache/data_1')), true)
  assert.deepEqual(readdirSync(at('AppData')).sort(), ['Jinzo-Skydive', 'Open Skydive'])
})

test('Electronが先に作る空のフォルダーやキャッシュは、2回目の起動とみなさない', (t) => {
  for (const early of [[], ['GPUPersistentCache/x', 'ShaderCache/y']]) {
    const { put, paths, at } = home(t)
    put('AppData/Open Skydive/connection.json', 'sealed')
    mkdirSync(at('AppData/Jinzo-Skydive'), { recursive: true })
    for (const path of early) put('AppData/Jinzo-Skydive/' + path, '')
    assert.equal(adoptPreviousName(paths), true)
    assert.equal(readFileSync(at('AppData/Jinzo-Skydive/connection.json'), 'utf8'), 'sealed')
  }
})

test('MacとLinuxでは、暗号の鍵が前の名前に結び付いて開けないので、接続だけは引き継がない', (t) => {
  for (const platform of ['darwin', 'linux']) {
    const { put, paths, at } = home(t)
    put('AppData/Open Skydive/connection.json', 'sealed')
    put('AppData/Open Skydive/workflows/a.json', 'flow')
    assert.equal(adoptPreviousName({ ...paths, platform }), true)
    assert.deepEqual(readdirSync(at('AppData/Jinzo-Skydive')), ['workflows'], platform)
    assert.equal(existsSync(at('AppData/Open Skydive/connection.json')), true)
  }
})

test('2回目からは何もしない。新しい設定を古い設定で上書きしない', (t) => {
  const { put, paths, at } = home(t)
  put('AppData/Open Skydive/connection.json', 'old')
  put('AppData/Jinzo-Skydive/connection.json', 'new')
  put('.cache/open-skydive/whisper/model.onnx', 'voice')
  assert.equal(adoptPreviousName(paths), false)
  assert.equal(readFileSync(at('AppData/Jinzo-Skydive/connection.json'), 'utf8'), 'new')
  assert.equal(existsSync(at('.cache/jinzo-skydive')), false)
})

test('前の名前で使っていなければ、何も作らない', (t) => {
  const { paths, dir } = home(t)
  assert.equal(adoptPreviousName(paths), false)
  assert.deepEqual(readdirSync(dir), [])
})

test('先に入れた音声パックは残し、足りないものだけを引き継ぐ', (t) => {
  const { put, paths, at } = home(t)
  put('.cache/open-skydive/whisper/model.onnx', 'old')
  put('.cache/open-skydive/silero_vad.onnx', 'vad')
  put('.cache/jinzo-skydive/whisper/model.onnx', 'new')
  assert.equal(adoptPreviousName(paths), true)
  assert.equal(readFileSync(at('.cache/jinzo-skydive/whisper/model.onnx'), 'utf8'), 'new')
  assert.equal(readFileSync(at('.cache/jinzo-skydive/silero_vad.onnx'), 'utf8'), 'vad')
})

test('途中で失敗しても、起動は止めず、半端な設定を残さない', (t) => {
  const { put, paths, at } = home(t)
  put('AppData/Open Skydive/connection.json', 'sealed')
  const copy = (from, to) => {
    mkdirSync(to, { recursive: true })
    writeFileSync(join(to, 'connection.json'), 'half')
    throw new Error('disk full')
  }
  assert.equal(adoptPreviousName({ ...paths, copy }), false)
  assert.deepEqual(readdirSync(at('AppData')), ['Open Skydive'])
})
