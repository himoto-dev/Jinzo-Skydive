# 動作の確認

Node.js 22.12以降と、`npm ci` で入れた部品が必要です。ブラウザーとElectronの検査は、画面のある環境で行います。

| 検査 | コマンド | 確かめること |
| --- | --- | --- |
| 単体と結合 | `npm test` | 作業の状態、モデルとの接続、操作、入力、音声、日本語の文言と命令 |
| ブラウザー | `npm run build:demo` のあとに `npm run test:ui` | 単体のプレビュー、各言語の表示、PCとスマートフォンの幅 |
| 初期設定 | `npm run test:setup` | 初期設定の画面、接続の保存、許可、更新（使い捨ての設定を使います） |
| デスクトップ | `npm run test:desktop` | 入力欄と、保存したワークフローの再実行 |

日本語だけを手早く確かめるときは、次のコマンドを使います。

```sh
node --test tests/language-ja.test.mjs tests/japanese.test.mjs
```

ブラウザーの検査にはChromeが必要です。ないときは `npx playwright-core install chromium` で入れるか、`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` にEdgeなどの場所を設定します。

OSごとに必要なものは [CIの設定](../.github/workflows/ci.yml)、インストーラーの検査は[インストーラー用の設定](../.github/workflows/installers.yml)にあります。

**Windowsで `npm test` が失敗するとき。** シンボリックリンクを作る権限がないと、次のテストが失敗します。Windowsの「開発者モード」を有効にするか、CIの結果で確認してください。

- `Qwen3 pack metadata…`
- `modelFiles rejects symlinks…`
- `regression #3 & #4…`
- `resolveVoice enforces strict…`
- `stageApp --with-voice…`

## 配る前の確認

実際のインストーラーを使い、消えてもよいデータで[はじめかた](getting-started.md)の手順をたどります。

- **新しい環境：** マイクを飛ばせること、画像を読めるモデルにつながること、「案内のみ」で印が付くこと、<kbd>Esc</kbd> で止まること。
- **更新した環境：** 保存した接続、ロックの解除、選んでいるモードが引き継がれること。作業を頼む前に確認します。

ブラウザーのプレビューでは、OSの許可と実際のマウス・キーボードの操作は確かめられません。

## Linuxでの実際の入力

Xvfb、xauth、xdotool、libXtst、コンポジターを入れます。必ず専用の空の画面で動かしてください。**人が使っている画面では動かさないでください。** 本物のマウスが動き、テスト用のウィンドウに文字が入り、クリップボードも使われます。

```sh
xvfb-run -a -s "-screen 0 1440x900x24" sh -c 'xcompmgr -n & SKYDIVE_PRIVATE_XVFB=$DISPLAY npm run test:x11'
```

`SKYDIVE_TEST_MODEL=1` を付けると、**仮想画面の全体**か、そこから読み取った文字が、設定したモデルへ送られます。「Save note」に印を付けるよう頼み、実際のボタンの位置と照らし合わせます。画面の画像を残すときは、`SKYDIVE_SCREENSHOTS` にリポジトリの外にあるフォルダーを指定します。

<a id="sharing-a-device-report"></a>

## 端末での結果を報告する

実際の端末で試した結果は、次のひな形にまとめます。実機、模擬の入力、模擬の通信では確かめられることが違うので、方法ごとに分けて書いてください。画面の私的な内容、名前、APIキー、録音は載せず、画面に何が出たかを文で説明します。

```markdown
### 端末での確認結果

- **OSとバージョン：**
- **端末：** <!-- 機種、CPU、メモリー -->
- **アプリのバージョンかコミット：**
- **入れ方：** <!-- インストーラー、またはソース -->
- **試し方：** <!-- 実機、模擬の入力、模擬の通信 -->

**手順**

1.
2.
3.

**期待した動き：**

**実際の動き：**

**確かめなかったことと、その理由：**

<details>
<summary>そのほかの情報（任意）</summary>

- **画面の拡大率：** <!-- 例：メインの画面が150% -->
- **表示のしくみ（Linux）：** <!-- X11、Wayland、XWayland -->
- **音声の言語と入力方法：** <!-- 例：日本語で「押して話す」、文字入力 -->

</details>
```

英語版でも起きる問題は、本家の同じ内容のIssueにコメントすると役に立ちます。[Windows 10と11](https://github.com/Valen-Team/valen-skydive/issues/144)、[X11のLinux](https://github.com/Valen-Team/valen-skydive/issues/195)、[Wayland](https://github.com/Valen-Team/valen-skydive/issues/196)、[作業中の割り込み](https://github.com/Valen-Team/valen-skydive/issues/226)があります。

<a id="replaying-mandarin-on-linux"></a>

## Linuxでの中国語音声の再生テスト

使い捨てのUbuntuに、このソースから `zh-en` パックを同梱して作ったDEBを入れます。Node 24、Xvfb、xauth、SoX、eSpeak NGも必要です。リポジトリの直下で実行します。テスト用の音声合成は、アプリには入りません。

```sh
set -eu
npm ci --ignore-scripts --no-fund --no-audit
work=$(mktemp -d)
model=kokoro-int8-multi-lang-v1_1
curl -fLsS "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/$model.tar.bz2" -o "$work/tts.tar.bz2"
echo "259c9c8bc906d6078e4e0570421885dabb68b539c2f970fcbb890a58eeaf3e9c  $work/tts.tar.bz2" | sha256sum -c -
tar -xjf "$work/tts.tar.bz2" -C "$work"
SKYDIVE_SPEECH_WARMUP=0 SKYDIVE_TEST_KOKORO="$work/$model" xvfb-run -a node tools/check-linux-speech.mjs
```

## DeepSeekの画像入力と文字認識の比較

FFmpeg（drawtext付き）で合成の画像を作ります。**下のコマンドは `DEEPSEEK_API_KEY` を使い、料金がかかります。** 画像をそのまま送る方法と、このPCで読み取った文字を送る方法を、順番を入れ替えながら同じモデルで比べます。`--proxy` を付けると、設定した中継サーバーも別に測ります。中継サーバーに文字が送られるのは、このときだけです。1回ごとに、提案されたクリックが正しい位置かを調べます。実際のクリックはしません。

```sh
mkdir -p out
ffmpeg -f lavfi -i "color=c=0xeff3f9:s=1000x600,drawbox=x=80:y=240:w=390:h=150:c=0x2156bf:t=fill,drawbox=x=530:y=240:w=390:h=150:c=0x2156bf:t=fill,drawtext=text='Morning slot':x=140:y=290:fontsize=42:fontcolor=white,drawtext=text='Evening slot':x=590:y=290:fontsize=42:fontcolor=white" -frames:v 1 -threads 1 -q:v 2 out/slots.jpg
node tools/benchmark-deepseek-input.mjs --env .env --image out/slots.jpg --rounds 4
```

## 以前のバージョン

<a id="single-model-voice-replay"></a>
<a id="live-interruption-and-windows-typing-recovery"></a>
<a id="continuous-voice-on-a-private-x11-desktop"></a>
<a id="voice-control-of-a-separate-chromium-browser"></a>
<a id="streaming-navigation-disturbances-and-spoken-corrections"></a>

以前の音声とブラウザーの再生テストは、本家の [v0.6.7の説明](https://github.com/Valen-Team/valen-skydive/blob/v0.6.7/docs/testing.md)と、同じバージョンのソースを使ってください。
