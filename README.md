<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/media/ja/wordmark-dark.svg">
    <img src="docs/media/ja/wordmark.svg" width="288" alt="Jinzo-Skydive">
  </picture>
</p>

<h3 align="center">話すか入力するだけで、PCの操作を手伝うAIアシスタント</h3>

<p align="center">
  <a href="#first-run"><strong>使いはじめる</strong></a> ·
  <a href="docs/getting-started.md">初期設定と最初の練習</a> ·
  <a href="docs/models-and-privacy.md">モデルとプライバシー</a> ·
  <a href="#build">開発する人へ</a>
</p>

<p align="center"><img src="docs/media/ja/review.png" width="640" alt="「送信」をクリックする前に、承認かキャンセルかを選ぶ画面"></p>

Jinzo-Skydiveは、画面を見て、代わりにマウスとキーボードを操作するデスクトップアプリです。場所を教えてもらうだけでも、操作まで任せても使えます。<kbd>Esc</kbd> を押せば、いつでも止まります。

オープンソースの [Valen Skydive](https://github.com/Valen-Team/Valen-Skydive) v0.7.1 をもとに、日本語で使えるように作り直しています。

## できること

- **声でも文字でも頼めます。** 日本語の音声認識はPCの中で動きます。使うマイクも選べます。
- **任せる範囲を選べます。** 場所に印を付けるだけの「案内のみ」、1手順ずつ承認する「手順ごとに確認」、「自動で実行」、確認を一切しない「フルアクセス」の4つです。
- **自分のPCや社内のモデルで動きます。** Ollama、LM Studio、社内のvLLMサーバーにつなげば、画面の画像を社外のサービスに送らずに使えます。
- **短い命令はすぐに動きます。** 「下にスクロール」「メモ帳を開いて」などは、[モデルを使わずに実行](docs/getting-started.md#local-commands)します。
- **自分のこととPCのことに答えます。** 使っているモデル、音声認識モデル、PCのメモリやディスクの空きを聞けます。表示言語やマイクなどの[設定も、頼めば変えます](docs/models-and-privacy.md#ask-skydive)。
- **同じ作業を繰り返せます。** 終わった作業をワークフローとして保存し、入力欄の <kbd>/</kbd> から呼び出せます。

| やりたいこと | 言い方の例 |
| --- | --- |
| 新しいソフトの使い方を知りたい | このグラフをSVGで書き出すボタンに印を付けて。クリックは自分でします |
| 2つの画面を見比べたい | 左の見積もり2通を比べて、納期と税込価格を右の表に入力して |
| PCのことを知りたい | 使っているモデルの正式名称と、Cドライブの空きを教えて |
| 途中で変えたい | <kbd>Esc</kbd> を押してから「納期だけ残して、下書きとして保存して」 |

<a id="first-run"></a>

## 使いはじめる

**1. アプリを用意します。** GitHubのリリースでは、まだ配っていません。Windows用のEXEを受け取ったか、自分で作った場合は、実行するとインストールできます。

| OS | 用意のしかた | 確認の状況 |
| --- | --- | --- |
| Windows（64ビット） | [EXEを作って](docs/packaging.md#windows)、[インストールする](docs/install.md#windows) | 実機で確認済み |
| macOS（Appleシリコン） | [ソースから動かす](#build)か、[アプリを作る](docs/packaging.md#build-from-source) | 自動テストだけ。実機では未確認 |
| Linux | [ソースから動かす](#build)。操作にはX11が必要 | 自動テストだけ。実機では未確認 |

**2. モデルをつなぎます。** 画面を見て操作するには、**画像を読めるモデル**が必要です。次のどれかを用意してください。

| 用意するもの | 画面の画像が送られる先 |
| --- | --- |
| 自分のPCのOllamaまたはLM Studio | 自分のPC |
| [社内のモデルサーバー](docs/getting-started.md#internal-server)（vLLMなど） | 社内のサーバー |
| CodexやClaude CodeなどのCLIのアカウント | サインインしたサービス |
| OpenAI、Anthropic、GoogleなどのAPIキー | 選んだサービス |

**3. 入力欄を呼び出して頼みます。** WindowsとMacでは、<kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>Space</kbd> を押します。最初は、ページが動かない[再読み込みボタンを見つける練習](docs/getting-started.md#first-task)がおすすめです。

声で使うときは、[日本語の音声パック](docs/install.md#optional-speech-pack)（504 MB）を足します。

## 使う前に確認すること

- **今のモードを確認してください。** 新しくインストールした直後は「自動で実行」です。
- **日本語のボタンでは、自動の確認が出ないことがあります。** 「自動で実行」で操作の前に確認が入るのは、主に英語と中国語のボタン名です。送信・削除・支払いなどを含む作業では、「手順ごとに確認」を選んでください。
- **「フルアクセス」は、何も確認しません。** メッセージの送信、ファイルの削除、支払いも、そのまま実行します。アプリを起動し直すと「自動で実行」に戻ります。
- **「案内のみ」でも画面の画像は送られます。** 外部のサービスに接続しているときは、見せたくないウィンドウを閉じるか、[見せる範囲を選んで](docs/models-and-privacy.md#privacy-policy)ください。
- **<kbd>Esc</kbd> で止めても、終わった操作は元に戻りません。** 止まるのは、次の操作からです。

<p align="center"><img src="docs/media/ja/modes.png" width="640" alt="モードの一覧。手順ごとに確認、自動で実行、フルアクセス、案内のみ"></p>

<a id="build"></a>

## 開発する人へ

Node.js 22.12以降とnpmが必要です。

```sh
git clone https://github.com/himoto-dev/Jinzo-Skydive.git
cd Jinzo-Skydive
npm ci
npx install-electron
npm start
```

| 知りたいこと | 読むところ |
| --- | --- |
| テストの動かし方 | [動作の確認](docs/testing.md) |
| EXEやMac用アプリの作り方 | [インストーラーの作成](docs/packaging.md) |
| 変更の送り方 | [変更を送る](CONTRIBUTING.md) |
| 本家の取り込み、訳の直し方、リリース | [リポジトリの管理](docs/maintenance.md) |
| 速さと成功率の記録 | [計測の記録](docs/performance.md) |

<a id="mcp"></a>

Codexなどのコーディング用エージェントから使うときは、[単体のMCPサーバー](docs/mcp.md)を登録します。こちらは画面全体を撮影でき、デスクトップアプリで選んだ範囲は効きません。

## 問い合わせ

- 日本語の表示、日本語の命令、このリポジトリのインストーラーの問題は、[変更を送る](CONTRIBUTING.md)をご覧ください。
- 英語版でも起きる問題や新機能の提案は、[本家のIssue](https://github.com/Valen-Team/Valen-Skydive/issues)へ英語か中国語で送ってください。
- 安全やプライバシーに関わる問題は、[公開せずに報告](SECURITY.md)してください。

## ライセンス

[Apache License 2.0](LICENSE) です。もとになったソフトの著作権は、[Valen Team](https://github.com/Valen-Team) と[貢献者の皆さん](https://github.com/Valen-Team/Valen-Skydive/graphs/contributors)にあります。Jinzo-Skydiveは、Valen Teamや、[Skydive](https://openai.com/index/meet-skydive/)を作ったOpenAIが公式に提供するものではありません。
