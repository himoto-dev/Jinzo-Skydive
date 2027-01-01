# 調査の根拠と作り方

本家が、OpenAIのSkydiveを外から調べた記録です。2026年12月14日時点のMac版については、公開されている[発表](https://openai.com/index/meet-skydive/)と[使い方の説明](https://learn.chatgpt.com/codex/features/skydive)をもとに、外から見える動きを決めています。[REA 7.1.0](https://github.com/morluto/rea/releases/tag/rea-agents-7.1.0) では、ファイルの一覧、Appleのバンドル、Mach-Oの情報を調べました。OpenAIの実行ファイル、画像、非公開の通信方式、認証情報、元のソースは、ここには入っていません。

## 調べたもの

[公式のarm64版](https://persistent.oaistatic.com/codex-app-prod/ChatGPT-darwin-arm64-26.1212.21740.zip)を、26.1212.21740のHomebrew caskの値と照らし合わせました。外側のZIPのSHA-256は `ffde48e78773064dd022d03b3e2403a935cad306ffc6437ca4a39e9385e28103` です。中のアプリは Skydive 26.1213.1002518 と名乗り、arm64の実行ファイルのSHA-256は `c6dfa0abf5501b8c53484a120be7c5f487249180c50e381c9316dc7205dcf172` でした。

| 根拠 | 分かったこと | 範囲 |
| --- | --- | --- |
| REAの一覧 `ev_2bfbb87c730949b2acdb9450a45b97d047416f3711b447573589ac46cd0defda` | 中のアプリに、実行ファイル、Info.plist、LiveKitWebRTC.frameworkがある | 通常のファイルとフォルダーだけを取り出して調べた。シンボリックリンクと元の実行権限は再現していない |
| REAのAppleの構成図 `ev_95313247444f162dca568edee2abbedb8618ec3c3e3c20b1fc14a1ad1faec26a` | macOSアプリの中にフレームワークがあり、Contents/MacOSに実行ファイルの候補がある | 分かるのはバンドルの構成だけ |
| REAの関数の開始位置 `ev_cfcccb796610d07ff9013f4ddfa3cbb3a6b7f976601a2393e18967bc8c9181e1` | 実行ファイルに77,221個の関数の開始位置がある | Mach-Oの表の件数で、性能や呼び出しの順番は分からない |
| 別に行った、手元での情報の確認 | ScreenCaptureKitとLiveKitWebRTCの読み込み先が、`0x1e58` と `0x11c0` にある。PhysicalInputMonitor、DesktopDrawingOverlay、HeldInputReleaseなどの名前がある | 名前は、何を試すかの参考にした。動きは公開の説明で確かめた |

本体のアプリのElectronのアーカイブでは、展開済みの付属ファイルについて、整合性の食い違いが7件報告されました。REAには、あとで調べられるように記録を残しています。ここから動きを推測してはいません。調査に使ったLinuxにはApple純正の解析ツールがなく、サインインした状態のSkydiveも観察していません。

## 一覧を作り直す

展開したアプリの外にある、信頼できるフォルダーで作業します。`SKY` に、ChatGPT.app/Contents/Resourcesの中のSkydive.appを設定します。対応するNodeとREAのCLIを入れて、次のコマンドを実行します。場所、権限、取り出し方によって、根拠のIDは変わることがあります。

```sh
rea inspect-artifact "$SKY" --detail summary --evidence_output "$PWD/inventory.json" --json
rea inspect-macho-function-starts "$SKY/Contents/MacOS/Skydive" --json
```

Appleの構成図のコマンドには、`inventory_evidence` の配列を持つJSONと、`--evidence-bundle` で保存済みの一覧を渡します。その中の `inventory_artifact` の記録を指定してください。

<a id="reimplemented-behavior"></a>

## 作り直した動き

当時の作り方は、本家の[設計の記録](https://github.com/Valen-Team/valen-skydive/blob/v0.6.7/docs/observations.md#reimplemented-behavior)にあります。今の動きは[モデルとプライバシー](models-and-privacy.md)をご覧ください。元のモデル、内部の通信方式、安全のための判定、正確な時間は、この調査では分かっていません。
