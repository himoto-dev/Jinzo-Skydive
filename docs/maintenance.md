# リポジトリの管理

Jinzo-Skydiveは、本家 [Valen-Team/Valen-Skydive](https://github.com/Valen-Team/Valen-Skydive) v0.7.1（`8a68862`）から分かれた日本語版です。本家の改良を取り込みながら、日本語の部分だけを自分たちで管理します。

| やりたいこと | 読むところ |
| --- | --- |
| 本家の新しい版を取り込む | [本家の変更を取り込む](#sync) |
| 訳や日本語の命令を直す | [日本語を直す](#japanese) |
| 新しいEXEを配る | [新しい版を配る](#release) |
| 本家と何が違うかを知る | [本家との違い](#differences) |

**このリポジトリは、だれでも見られます。** APIキー、社内サーバーのアドレス、社内の資料、ほかのウィンドウが写った画像を入れないでください。個人の設定は `.env` に書きます。`.env` と `out/` は、Gitに入らない設定です。

<a id="sync"></a>

## 本家の変更を取り込む

**最初の1回だけ、** 本家を `upstream` という名前で登録します。2行目は、本家のタグが日本語版のタグと混ざらないようにする設定です。

```sh
git remote add upstream https://github.com/Valen-Team/Valen-Skydive.git
git config remote.upstream.tagOpt --no-tags
```

取り込むときは、専用のブランチで進めます。

```sh
git fetch upstream
git log --oneline main..upstream/main
git switch main
git switch -c sync/upstream
git merge upstream/main
```

2行目で、まだ取り込んでいない変更を一覧にします。何も出なければ、作業は要りません。

**ぶつかったときの決め方**

| ファイル | 残すほう |
| --- | --- |
| `README.md`、`docs/` の日本語の文書、`.github/` のひな形 | 日本語版。本家で変わった内容は、訳して書き足します |
| `desktop/updater.mjs`、`scripts/`、`tools/install-update.py` の取得元 | 日本語版（`himoto-dev/Jinzo-Skydive`） |
| アプリの名前 | 日本語版（`Jinzo-Skydive`）。本家の `Valen Skydive` と `Open Skydive` が残っていると、`tests/app-name.test.mjs` が場所を表示します |
| `package-lock.json` | 本家。そのあと `npm install --package-lock-only` を実行します |
| そのほかのプログラム | 両方。本家の変更を入れたうえで、日本語の行を残します |

取り込んだら、`npm ci` と[テスト](testing.md)を実行します。本家で増えた文に日本語訳がないと、`tests/language-ja.test.mjs` が失敗し、足りない文を表示します。

<a id="japanese"></a>

## 日本語を直す

| 直すもの | 場所 |
| --- | --- |
| 画面、トレイ、エラーの文 | [`ui/ja.mjs`](../ui/ja.mjs) の `ja`（英語 → 日本語） |
| 数字や名前が入る文、英語訳のない文 | [`ui/ja.mjs`](../ui/ja.mjs) の `jaMessages`（中国語 → 日本語） |
| 日本語の短い命令、「止めて」などの言葉 | [`src/japanese.mjs`](../src/japanese.mjs) |
| 書体と幅 | [`ui/style.css`](../ui/style.css)、[`ui/ink.css`](../ui/ink.css) |
| インストーラーの画面 | [`tools/windows.nsi`](../tools/windows.nsi) |

- `{name}` のような差し込みの部分は、元の文と同じものを残します。
- 文は「です・ます」、ボタンは「保存」「承認」のような短い言葉にします。
- 訳がない文は英語で表示されます。中国語は出ません。

**同じものは、いつも同じ言葉で呼びます。**

| 英語 | 日本語 |
| --- | --- |
| Guide only | 案内のみ |
| Confirm each step | 手順ごとに確認 |
| Auto-run | 自動で実行 |
| Full Access | フルアクセス |
| Mark | 印を付ける |
| Control numbers / Grid | 番号表示 / マス目 |
| Select area | 範囲を選択 |
| Workflow | ワークフロー |
| Speech pack | 音声パック |
| Vision model | 画像対応モデル |
| Push to talk | 押して話す |

直したら、日本語のテストを実行し、画面でも幅と改行を確かめます。

```sh
node --test tests/language-ja.test.mjs tests/japanese.test.mjs
npm run build:demo
npm run test:ui
```

<a id="release"></a>

## 新しい版を配る

**番号の付け方。** アプリが受け付けるのは `数字.数字.数字` だけです。本家の最後の数字に、2桁の通し番号を足します。本家の番号と重ならず、いつも前より大きくなります。

| 元になる本家の版 | 日本語版 |
| --- | --- |
| 0.7.1 | 0.7.101、0.7.102、… |
| 0.7.2 | 0.7.201、0.7.202、… |

**1. 番号を変えて、テストします。**

```sh
npm version 0.7.101 --no-git-tag-version
npm test
```

**2. [EXEを作り](packaging.md#windows)、Windowsでインストール、起動、アンインストールを確かめます。**

**3. 変更を `main` に入れてから、リリースを作ります。** `--repo` は省かないでください。省くと、本家が対象になることがあります。

```sh
gh release create v0.7.101 out/Jinzo-Skydive-0.7.101-windows-x64.exe out/Jinzo-Skydive-0.7.101-windows-x64.exe.sha256 --repo himoto-dev/Jinzo-Skydive --target main --title "日本語版 0.7.101" --notes "変更点を書く"
```

EXEと `.sha256` の**両方**を載せてください。インストール済みのアプリは、最新のリリースからこの2つを探して更新します。下書きとプレリリースは対象になりません。

**公開したあとに問題が見つかったら、** 直した版を、より大きい番号で出します。アプリは、小さい番号へは戻りません。

<a id="differences"></a>

## 本家との違い

| 項目 | 日本語版 |
| --- | --- |
| 名前 | アプリ、インストーラー、設定の場所、コマンド、リポジトリを `Jinzo-Skydive` にそろえました。前の名前の設定は、初めて起動したときに `desktop/previous-name.mjs` が引き継ぎます |
| 表示 | システムの言語が日本語なら、日本語で表示します。ほかの言語も残しています |
| 命令 | 日本語の短い命令と、「止めて」「待って」などを、モデルを使わずに処理します |
| 音声認識 | 日本語専用の音声パック（Haas-ja v1.5）を選べるようにしました。Qwen3-ASRには、画面の言語が日本語のときに日本語だと伝えます |
| 書体 | 日本語では、Yu Gothic UIなどの日本語の書体を使います |
| 更新と取得元 | このリポジトリのリリースだけを見ます |
| Windowsのインストーラー | 日本語の画面を足し、スタートメニューの名前を日本語にしました。音声パックは入れていません |
| 部品の取得元 | `package-lock.json` の取得元を、npmの公式（`registry.npmjs.org`）にそろえました |
| 自動の検査 | 本家の証明書が必要な署名と公開の処理を、動かさないようにしました |

承認の判定（`src/safety-floor.mjs`）は、本家のままです。日本語のボタン名は、[確認の対象になりません](models-and-privacy.md#approval)。

**本家のまま残したもの。** `README.zh-CN.md` などの中国語の文書、`docs/site/`（本家のサイトの原稿）、`docs/releases/`（本家の更新履歴）、`docs/field-guide*.html` と `docs/moon-beat/`（見本）、`Casks/`（本家のmacOS版の配布情報）です。ここには、本家の名前がそのまま出てきます。`skills/`（AI向けの説明）は、名前だけを変えました。変えないことで、次の取り込みがぶつかりにくくなります。

## GitHubの設定

- **自動の検査（Actions）。** フォークしたリポジトリでは、最初は止まっていることがあります。GitHubの「Actions」を開き、表示されたボタンで有効にします。
- **タグを付けたとき。** `v0.7.101` のようなタグで、Linux版とWindows版の作成と検査が動きます。リリースへの掲載と、macOS版の作成は動きません。Actionsで作ったWindows版には、中国語・英語の音声パックが入ります。
- **問い合わせ。** Issueは今は使えません。受け付けるときは、「Settings」→「General」→「Issues」を有効にします。日本語のひな形は用意してあります。
- **非公開の報告。** 「Settings」の「Private vulnerability reporting」を有効にすると、[安全に関わる問題](../SECURITY.md)をGitHubで受け取れます。有効にしたら、`SECURITY.md` の報告先も変えてください。
