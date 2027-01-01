# 計測の記録

ここにあるのは、0.7で画面を作り直す前に**本家が測った記録**です。日本語版や、社内のモデルで測った値ではありません。試行ごとの表、設定、失敗、再現の手順は、本家の[v0.6.7の報告](https://github.com/Valen-Team/valen-skydive/blob/v0.6.7/docs/performance.md)に残っています。同じ実験をするときは、そのバージョンのソースを使ってください。

## 30種類の作業での比較

同じMacで、v0.6.2と、[#165](https://github.com/Valen-Team/valen-skydive/pull/165) を入れたあとのソースを動かしました。v0.6.2は14種類の作業に対応していません。内訳は、決まった画面を使うものが10種類、通信を模擬したものが20種類です。どちらも、実際のデスクトップで最後まで成功する割合を表すものではありません。

| 種類 | 作業の数 | v0.6.2で成功 | #165のあとで成功 | 確かめ方 |
| --- | ---: | ---: | ---: | --- |
| PC内で動く短い音声命令 | 5 | 5 | 5 | 決まった画面4、模擬1 |
| 番号表示と、同じ名前の項目 | 5 | 0 | 5 | 模擬5 |
| 1手順の、画像や項目からの位置決め | 5 | 3 | 5 | 決まった画面1、模擬4 |
| 間、言い直し、取り消し | 5 | 5 | 5 | 決まった画面3、模擬2 |
| 複数の手順と、ワークフローの再実行 | 6 | 3 | 6 | 模擬6 |
| 手順の案内と、裏での検索 | 4 | 0 | 4 | 決まった画面2、模擬2 |
| **合計** | **30** | **16** | **30** | **どちらも失敗は0。v0.6.2の残り14は未対応** |

[測定の条件と、応答時間の分布](https://github.com/Valen-Team/valen-skydive/blob/v0.6.7/docs/performance.md#same-machine-macos-measurements)

## 話しながらの操作

<a id="decision-providers"></a>
<a id="decision-benchmark"></a>
<a id="desktop-measurements"></a>

- [ブラウザーでの時間](benchmarks/duplex-streaming.json)と[続けて話したとき](benchmarks/continuous-voice.json)は、最初の操作までの時間と、作業が終わるまでの時間を分けています。
- [判断用モデルの試行](benchmarks/dual-decision.json)には、失敗も入っています。[2つのモデルを使う方式の記録](dual-decision.md) · [本家でのサービスの比較](https://github.com/Valen-Team/valen-skydive/blob/v0.6.7/docs/performance.md#decision-benchmark)
- [ページの移動](benchmarks/streaming-navigation.json)は、目的の画面に着いたことと、結果を確認できたことを分けています。[1手ずつ計画する方式の記録](streaming-planner.md)

## さらに前の計測

<a id="single-model-voice"></a>
<a id="last-voiced-packet-to-first-action"></a>

以前の実験は、時間を測り始める位置がそれぞれ違います。[話し終わってから最初の操作まで](https://github.com/Valen-Team/valen-skydive/blob/v0.6.7/docs/performance.md#last-voiced-packet-to-first-action)と、[画像を渡してからクリックの提案まで](benchmark.md)は、分けて比べてください。X11の時間と音声のデータは、[元の記録](benchmarks/)にあります。
