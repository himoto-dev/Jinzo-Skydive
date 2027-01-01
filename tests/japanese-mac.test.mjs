import test from 'node:test'
import assert from 'node:assert/strict'
import { matchKnownAppEntry, parseAppCommand } from '../src/fast.mjs'
import { defaultShortcuts } from '../src/shortcuts.mjs'
import { appMenuTemplate } from '../desktop/tray.mjs'

// 日本語のmacOSで表示されるアプリ名。中身のファイル名は英語のまま。
test('日本語のmacOSのアプリ名で、標準のアプリを開ける', () => {
  const apps = ['Calculator', 'Photos', 'Music', 'Mail', 'TextEdit', 'Preview', 'Maps', 'Contacts', 'Messages',
    'Dictionary', 'Activity Monitor', 'Finder', 'App Store', 'Books', 'Weather', 'Clock', 'Voice Memos', 'Shortcuts']
    .map((name) => ({ name, path: '/System/Applications/' + name + '.app' }))
  for (const [spoken, name] of [
    ['計算機', 'Calculator'], ['写真', 'Photos'], ['ミュージック', 'Music'], ['メール', 'Mail'],
    ['テキストエディット', 'TextEdit'], ['プレビュー', 'Preview'], ['マップ', 'Maps'], ['連絡先', 'Contacts'],
    ['メッセージ', 'Messages'], ['辞書', 'Dictionary'], ['アクティビティモニタ', 'Activity Monitor'],
    ['ファインダー', 'Finder'], ['ブック', 'Books'], ['天気', 'Weather'], ['時計', 'Clock'],
    ['ボイスメモ', 'Voice Memos'], ['ショートカット', 'Shortcuts'],
  ]) {
    const command = parseAppCommand(spoken + 'を開いて')
    assert.equal(command?.op, 'open', spoken)
    assert.equal(matchKnownAppEntry(apps, command.query).app?.name, name, spoken)
  }
})

test('macOSの呼び出しキーは、入力ソースの切り替えと重ならない', () => {
  assert.equal(defaultShortcuts('darwin').toggle, 'Control+Shift+Space')
  assert.equal(defaultShortcuts('linux').toggle, 'Control+Space')
})

test('macOSのメニューバーも日本語にする', () => {
  const menus = appMenuTemplate('ja')
  const all = menus.flatMap(({ label, submenu }) => [label, ...submenu.filter((item) => item.role).map((item) => item.label)])
  assert.ok(all.length > 10)
  for (const label of all) assert.match(label, /^Jinzo-Skydive$|[ぁ-んァ-ヶ一-龠]/, String(label))
  const roles = menus.flatMap(({ submenu }) => submenu.map((item) => item.role))
  for (const role of ['quit', 'copy', 'paste', 'cut', 'selectAll', 'undo', 'minimize', 'close']) assert.ok(roles.includes(role), role)
  assert.deepEqual(appMenuTemplate('en').map(({ role }) => role), ['appMenu', 'editMenu', 'windowMenu'])
})
