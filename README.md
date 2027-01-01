<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/media/ja/wordmark-dark.svg">
    <img src="docs/media/ja/wordmark.svg" width="288" alt="Jinzo-Skydive">
  </picture>
</p>

<h3 align="center">いつでも止められる、オープンソースのAIデスクトップアシスタント（日本語版）</h3>

<p align="center">
  画面に浮かぶ入力欄に、やりたいことを話すか入力します。<br>
  場所を教えてもらうだけでも、1手順ずつ承認しても使えます。<kbd>Esc</kbd> を押せば、いつでも自分の操作に戻れます。
</p>

<p align="center">
  <a href="docs/install.md"><strong>インストール</strong></a> ·
  <a href="docs/getting-started.md"><strong>はじめかた</strong></a> ·
  <a href="docs/models-and-privacy.md">モデルとプライバシー</a> ·
  <a href="docs/maintenance.md">リポジトリの管理</a> ·
  <a href="https://github.com/Valen-Team/Valen-Skydive">本家（英語・中国語）</a>
</p>

<p align="center"><img src="docs/media/ja/review.png" width="640" alt="「送信」をクリックする前に、承認かキャンセルかを選ぶ画面"></p>

Jinzo-Skydiveは、[Valen Team](https://github.com/Valen-Team) の [Valen Skydive](https://github.com/Valen-Team/Valen-Skydive) v0.7.1 をもとにした日本語版です。画面、トレイのメニュー、エラーの説明、音声と文字の短い命令、Windows用インストーラーを日本語にしています。

<a id="first-run"></a>

## 使いはじめる

画面を見て操作するには、**画像を読めるモデル**が必要です。次のどれかを用意してください。

| 用意するもの | 画面の画像が送られる先 |
| --- | --- |
| 自分のPCのOllamaまたはLM Studio | 自分のPC |
| 社内のモデルサーバー（vLLMなど） | 社内のサーバー |
| CodexやClaude CodeなどのCLIのアカウント | そのサービス |
| OpenAI、Anthropic、GoogleなどのAPIキー | そのサービス |

マイクがなくても、文字の入力だけで使えます。日本語の音声認識はPCの中で動きます（198 MBの音声パックが別に必要です）。

| やりたいこと | 言い方の例 |
| --- | --- |
| 新しいソフトの使い方を知りたい | このグラフをSVGで書き出すボタンに印を付けて。クリックは自分でします |
| 2つの画面を見比べたい | 左の見積もり2通を比べて、納期と税込価格を右の表に入力して |
| 途中で変えたい | <kbd>Esc</kbd> を押してから「納期だけ残して、下書きとして保存して」 |

最初の1回は、[再読み込みボタンを見つける練習](docs/getting-started.md#first-task)がおすすめです。

## 使う前に確認すること

- **今のモードを確認してください。** 新しくインストールした直後は「自動で実行」です。
- **日本語のボタンでは、自動の確認が出ないことがあります。** 「自動で実行」で操作の前に確認が入るのは、主に英語と中国語のボタン名です。送信・削除・支払いなどを含む作業では、「手順ごとに確認」を選んでください。
- **「案内のみ」でも画面の画像は送られます。** 外部のサービスに接続しているときは、見せたくないウィンドウを閉じるか、[見せる範囲を選んで](docs/models-and-privacy.md#privacy-policy)ください。

<p align="center"><img src="docs/media/ja/modes.png" width="640" alt="モードの一覧。手順ごとに確認、自動で実行、案内のみ"></p>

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

[動作の確認](docs/testing.md) · [インストーラーの作成](docs/packaging.md) · [変更を送る](CONTRIBUTING.md) · [リポジトリの管理](docs/maintenance.md) · [計測の記録](docs/performance.md)

<a id="mcp"></a>

Codexなどのコーディング用エージェントから使うときは、[単体のMCPサーバー](docs/mcp.md)を登録します。こちらは画面全体を撮影でき、デスクトップアプリで選んだ範囲は効きません。

## 問い合わせ

- 日本語の表示、日本語の命令、このリポジトリのインストーラーの問題は、[変更を送る](CONTRIBUTING.md)をご覧ください。
- 英語版でも起きる問題や新機能の提案は、[本家のIssue](https://github.com/Valen-Team/Valen-Skydive/issues)へ英語か中国語で送ってください。
- 安全やプライバシーに関わる問題は、[公開せずに報告](SECURITY.md)してください。

## ライセンス

[Apache License 2.0](LICENSE) です。著作権は本家の [Valen Team](https://github.com/Valen-Team) と[貢献者の皆さん](https://github.com/Valen-Team/Valen-Skydive/graphs/contributors)にあります。本家は [OpenAI Skydive](https://openai.com/index/meet-skydive/) に代わる独立したオープンソースのソフトで、OpenAIとは関係ありません。この日本語版は、Valen Teamが公式に提供するものではありません。
