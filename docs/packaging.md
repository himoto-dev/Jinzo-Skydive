# インストーラーの作成

使う人向けの手順は[インストールと権限](install.md)、公開の手順は[リポジトリの管理](maintenance.md#release)にあります。

<a id="build-from-source"></a>

## 準備

Node.js 22.12以降で `npm ci` と `npm test` を済ませ、対象のOSに合う [Electron 45.7.0のZIP](https://github.com/electron/electron/releases/tag/v45.7.0) を `out/` に置きます。ZIPは展開しません。

[作成用のスクリプト](../tools/build-installers.mjs)は、必要なツール、アプリのファイル、部品のバージョン、ZIPのチェックサムを確かめてから作ります。末尾に `--check` を付けると、確認だけで終わります。できたファイルと `.sha256` も `out/` に入ります。

<a id="windows"></a>

## Windows用のEXE

作成にはLinuxが必要です。Windowsでは、Docker Desktopを使うのが簡単です。

**1. 作成用の環境を用意します（最初の1回だけ）。**

```powershell
docker build -t skydive-winbuild tools/windows-build
```

**2. EXEを作ります。**

```powershell
docker run --rm -v "${PWD}:/work" -w /work skydive-winbuild node tools/build-installers.mjs win32-x64 out/electron-v45.7.0-win32-x64.zip
```

`out/Jinzo-Skydive-<バージョン>-windows-x64.exe` ができます。Windowsで `npm ci` を済ませた `node_modules` をそのまま使うので、ほかのOSで入れた `node_modules` では失敗します。

Linuxで直接作るときは、`unzip` と NSIS（`makensis`）を入れ、Windows用の部品を別のフォルダーに用意します。

```sh
win_build=$(mktemp -d)
cp package.json package-lock.json "$win_build/"
npm ci --prefix "$win_build" --ignore-scripts --include=optional --os=win32 --cpu=x64
SKYDIVE_NATIVE_MODULES="$win_build/node_modules" npm run package:installer -- win32-x64 out/electron-v45.7.0-win32-x64.zip
```

作ったEXEは、Windowsでインストール、起動、入力、音声、アンインストールを確かめてから配ってください。インストールしたアプリは、次のように検査できます。

```powershell
$env:SKYDIVE_TEST_EXECUTABLE = "$env:LOCALAPPDATA\Programs\Jinzo-Skydive\Jinzo-Skydive.exe"
npm run test:desktop
```

インストーラーの画面の文は [`tools/windows.nsi`](../tools/windows.nsi) にあります。日本語、英語、中国語から、Windowsの表示言語に合うものが選ばれます。

## Linux

glibcの環境と `unzip`、`dpkg-deb` が必要です。

```sh
npm run package:installer -- linux-x64 out/electron-v45.7.0-linux-x64.zip
npx install-electron
npm run package:linux
```

1行目で `.deb`、3行目で展開して使う `.tar.gz` ができます。

## macOS

Apple SiliconのMacで、`ditto`、`plutil`、`codesign`、`pkgbuild` を使います。

```sh
npm run package:installer -- darwin-arm64 out/electron-v45.7.0-darwin-arm64.zip
```

PKGを先に作り、続けてDMGを作ります。DMGが失敗しても、PKGは残ります。`SKYDIVE_SKIP_DMG=1` を設定すると、DMGを作りません。

できるアプリは、その場かぎりの署名（ad hoc）です。ほかの人に配るには、Apple Developer IDでの署名と公証が必要です。Macの自動更新は、今は働きません。自分の署名で配るときは、`desktop/updater.mjs` の `MAC_REQUIREMENT` にあるチーム番号を自分のものに変えます。署名と公証の手順は、[本家の説明](https://github.com/Valen-Team/Valen-Skydive/blob/v0.7.1/docs/packaging.md#developer-id-signing-and-notarization)をご覧ください。

<a id="optional-speech-pack"></a>

## 音声パックと取得元

日本語を聞き取れるのは、`haas`（Haas-ja v1.5、504 MB、日本語専用）、`qwen3`（Qwen3-ASR、838 MB）、`multilingual`（Whisper Base、198 MB）です。標準の `zh-en`（134 MB）は、中国語と英語だけです。

アプリの設定から入れるほかに、コマンドでも入れられます。終わったら、アプリを起動し直してください。

```powershell
& "$env:LOCALAPPDATA\Programs\Jinzo-Skydive\install-voice.cmd" --pack haas
```

ソースから動かしているときは、次のコマンドを使います。

```powershell
node tools/voice-install.mjs --pack haas
```

モデルは、ホームフォルダーの `.cache/jinzo-skydive` に入ります。**インターネットにつながらないPCで使うときは、** つながるPCで音声パックを入れ、このフォルダーを同じ場所にコピーします。

**GitHubからのダウンロードが遅いときは、** アプリを起動する前に次の環境変数を設定します。どの方法でも、展開する前にSHA-256を照合します。

| 変数 | 動き |
| --- | --- |
| `SKYDIVE_GITHUB_MIRRORS=auto` | GitHubと[登録済みの取得元](../tools/voice-download.mjs)の速さを比べて選びます。取得元には、あなたのIPアドレスが伝わります |
| `SKYDIVE_GITHUB_MIRRORS=<URL>,<URL>` | 自分で信頼する取得元を指定します |
| `SKYDIVE_MULTILINGUAL_VOICE_URL` | 多言語パックの圧縮ファイルのURLを指定します |
| `SKYDIVE_QWEN3_VOICE_URL` | Qwen3-ASRの圧縮ファイルのURLを指定します |
| `SKYDIVE_HAAS_VOICE_URL` | Haas-jaの圧縮ファイルのURLを指定します |
| `SKYDIVE_VOICE_URL` | 中国語・英語パックの圧縮ファイルのURLを指定します |
| `SKYDIVE_ASR_DIR` | 展開済みのモデルのフォルダーを使います |

Haas-jaは、入れるときに `decoder.int8.onnx` の末尾へ20バイトを書き足します。今の音声認識の部品（sherpa-onnx 2.0.4）が渡せない「書き起こし方」の既定値です。このため、圧縮ファイルを自分で展開しただけのフォルダーは使えません。上のコマンドで入れてください。

`--with-voice <圧縮ファイルかフォルダー>` を付けてインストーラーを作ると、中国語・英語パックを同梱できます。ほかのパックは同梱できません。同梱するときは、[ライセンスの表示](licenses/x-asr-notice.txt)も一緒に配ってください。

## 同梱されるもの

どのインストーラーも[同じ一覧](../tools/stage-app.mjs)からファイルを集めます。アプリが使うファイルを足したら、この一覧にも加えてください。`.env`、個人の設定、録音、テスト、音声モデルは入りません。[Apache License](../tools/licenses/Apache-2.0.txt) と [ONNX Runtimeの表示](licenses/onnxruntime.txt)は入ります。
