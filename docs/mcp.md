# コーディング用エージェントから使う（MCP）

**MCPサーバーは、ソースから単体で動かします。** デスクトップアプリとはつながりません。

**画面全体を撮影できます。** アプリで選んだ範囲や、プライバシーの設定は効きません。一部だけ見せるときは、先に切り抜いた画像を `image_path`（ファイルの場所）か `image_url`（base64のデータURL）で渡してください。画像と、頼んだときの文字認識の結果は、MCPクライアントに渡ります。

<a id="check-permissions-and-generate-client-config"></a>

## 状態を確認して登録する

Node.js 22.12以降と、[このリポジトリのソース](../README.md#build)が必要です。下の例の `C:/jinzo-skydive` は、ソースを置いたフォルダーに読み替えてください。

まず状態を確認します。このコマンドは、画面の撮影も、画像の送信も、キーの表示もしません。

```powershell
node C:/jinzo-skydive/desktop/mcp.mjs --status
```

`bridge.source` が `none`、`bridge.online` が `false` なら正常です。`permissions.observe` の `standalone-full-screen` は、画面全体を撮影できる状態を表します。

**撮影を禁止するときは、** MCPサーバーの環境変数に `SKYDIVE_MCP_BRIDGE_ONLY=1` を設定します。同じ環境で `--status` を実行し、`permissions.observe` が `blocked-bridge-unavailable` になれば有効です。画像を渡して `skydive_observe` を使うことは、そのままできます。

クライアントごとの設定は、次のコマンドで表示できます。この設定例には、撮影を禁止する指定は入っていません。

```powershell
node C:/jinzo-skydive/desktop/mcp.mjs --print-config codex
```

`codex` のほかに、`claude`、`cursor`、`opencode` を指定できます。

### Codex（`~/.codex/config.toml`）

```toml
[mcp_servers.jinzo-skydive]
command = "node"
args = ["C:/jinzo-skydive/desktop/mcp.mjs"]
```

### Claude Code

```sh
claude mcp add jinzo-skydive -- node C:/jinzo-skydive/desktop/mcp.mjs
```

### Cursor（`.cursor/mcp.json`）

```json
{
  "mcpServers": {
    "jinzo-skydive": {
      "command": "node",
      "args": ["C:/jinzo-skydive/desktop/mcp.mjs"]
    }
  }
}
```

### OpenCode

```sh
opencode mcp add jinzo-skydive -- node C:/jinzo-skydive/desktop/mcp.mjs
```

OpenCode 2では、今のプロジェクトだけに登録されます。すべてのプロジェクトで使うときは、`--` の前に `--global` を入れます。OpenCode 1.19.6では、ユーザー全体の設定に登録されます。登録したら、`opencode mcp list` で `connected` になっているか確認してください。

Linuxでの撮影にはX11と、ImageMagickの `import` か `scrot` が必要です。文字認識を使うときは、Tesseractと使う言語のデータを入れます。

## ツール

`skydive_locate`、`skydive_decide`、`skydive_verify` は、指示と画像を `VALEN_API_URL` へ送ります。**最初の設定では社外のサービスです。** 切り抜いた画像を渡したときも、撮影を禁止したときも送られます。社外に出せない内容を扱う前に、自分のサーバーのアドレスを設定してください。

| ツール | 動き |
| --- | --- |
| `skydive_observe` | 渡された画像を読むか、画面全体を撮影します。`include_ocr: true` で、このPCの中で文字認識をします。[変わった部分だけを受け取る](standalone-frame-delta.md)こともできます |
| `skydive_locate` | 説明に合う項目を探し、位置と確からしさを返します。`annotate: true` にすると印の案も返しますが、画面には描きません |
| `skydive_decide` | 画像か文章について、1〜8個の質問に答えます。文章だけのときは `text` を渡し、画像と `include_screen` は省きます |
| `skydive_verify` | 期待した結果になったかを調べ、`verified`、`failed`、`uncertain` のどれかを返します。文字認識を使うと、最大80個の文字と位置も送ります |
| `skydive_annotate` | 印の案が正しい形かを調べます。画面には描きません |
| `skydive_act` | 操作の予行をします（`live: false`）。文字を探す命令では、予行でも画面を撮影することがあります。単体では `live: true` は失敗します |
| `skydive_stop` | 待っている要求を取り消します |

### 見本の画像で確かめる

1. `skydive_observe` を `{"image_path": "C:/jinzo-skydive/tests/note.jpg"}` で呼びます。`captureScope` が `supplied-image` なら成功です。
2. `skydive_act` を `{"command": "scroll down", "live": false}` で呼びます。`"mode": "dry-run"` が返り、画面は動きません。

## 環境変数

| 変数 | 最初の値 | 用途 |
| --- | --- | --- |
| `VALEN_API_URL` | `https://api.valen-team.workers.dev` | 画像の判定に使うサーバー |
| `VALEN_MODEL` | `valen-2b` | 判定に使うモデル（`valen-0.8b`、`valen-2b`、`valen-4b` か、自分のモデル） |
| `VALEN_API_KEY` | なし | キーが必要なサーバーで使います |
| `SKYDIVE_OCR_LANG` | `eng` | Tesseractの言語。日本語を読むときは `jpn+eng` にします |
| `SKYDIVE_MCP_BRIDGE_ONLY` | なし | `1` にすると、画面の撮影を禁止します |
| `SKYDIVE_MCP_PORT`、`SKYDIVE_MCP_TOKEN` | なし | 別に動かしている中継サーバー（`127.0.0.1`）につなぐときだけ使います |
