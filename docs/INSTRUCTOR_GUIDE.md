# 教員ガイド — Cosmic Web Simulator v1.0.1

## 1. 教材の目的

Cosmic Web Simulatorは、学生に完成済みの数値計算を操作させるだけでなく、次の計算科学的態度を身につけさせるための教材です。

- 数値モデル、初期条件、境界条件、終了条件を区別する
- 物理法則と離散化手法を区別する
- 可視化と診断量を併用する
- 一変数比較を行う
- 保存量と収束性を確認する
- 計算資源を見積もる
- 教育用toy modelと研究用production codeの境界を説明する

## 2. 想定授業

- 大学学部2年生以上
- プログラミング経験は不問
- 1回100分
- 個人、ペア、3–4名グループ
- BYODまたはPC教室
- GitHub Pages版を利用

## 3. 100分授業の基本形

| 時間 | 内容 |
|---:|---|
| 0–10分 | 導入、現象、学習目標、予想 |
| 10–25分 | 数値モデルと主要式のミニ講義 |
| 25–35分 | アプリ操作、物理量、終了条件の確認 |
| 35–60分 | 基準計算 |
| 60–78分 | 比較条件を一つ変更 |
| 78–90分 | 診断CSV・画像・考察 |
| 90–98分 | ペアまたはグループ共有 |
| 98–100分 | exit ticket |

初回50分では、二体問題、resource preflight、保存量、設定JSONの保存までに限定すると安全です。

## 4. 14回構成例

| 回 | 主題 | 使用シナリオ | 成果物 |
|---:|---|---|---|
| 1（50分） | ガイダンス、数値実験とは何か | 二体軌道の一部 | 初期予想とスクリーンショット |
| 2 | Eulerとleapfrog | 数値積分法と二体軌道 | エネルギー誤差比較 |
| 3 | 計算量と近似 | DirectとBarnes–Hut | 時間・誤差表 |
| 4 | 自己重力系 | Cold collapse | R50・virial ratio |
| 5 | 天体力学 | スイングバイまたは微惑星 | 速度変化または合体履歴 |
| 6 | 銀河力学 | 銀河衝突 | 近点前後の画像と説明 |
| 7 | 宇宙論的N-body | cosmic web形成 | z=49 / z=0比較 |
| 8 | 分解能と物理モデル | CDM / WDM | 同位相比較 |
| 9 | 流体粒子法 | SPH shock | density / pressure / Mach |
| 10 | 流体不安定性 | KH / RT | 界面横断率と考察 |
| 11 | 星形成の入口 | Jeans gas cloud | t/tff・R50・vr |
| 12 | 円盤または超新星 | gas disk / SNR | tracerまたはshock radius |
| 13 | 離散化比較 | fixed / moving mesh | contact width・保存量 |
| 14 | グループ発表 | 自由選択 | 5分発表＋再現可能な資料 |

## 5. 受講者数別の運用

### 約10名

- 1人1台で個別条件を担当
- 2人組でseedまたはdtをクロスチェック
- 最終発表は全員5–7分
- 教員は設定JSONを個別確認可能

### 約20名

- 2人ペアを基本単位
- 同一lab内で4種類程度の比較条件を分担
- 5ペアずつposter walkまたは短い口頭共有
- CSVを共有フォルダへ提出

### 約30名

- 3人グループ
- 役割: 操作、記録、批判的検証
- 同じseedをクラスで統一し、条件だけ分担
- 発表は3分＋質疑1分、またはgallery形式

### 30名超

- 教員が配布URLで初期設定を固定
- group IDごとに比較変数を割当
- live実行は低粒子数、事後学習で高粒子数
- 提出は設定JSON、PNG 2枚、短いMarkdownに限定
- representative groupのみ口頭発表、全員はpeer review

## 6. 事前準備

1. 授業前に同じ教室・同じネットワークでGitHub Pagesを開く。
2. 既定条件を最後まで実行する。
3. ブラウザのlogical processorとRAM概算を確認する。
4. 低性能端末向け代替設定を準備する。
5. 共有URLまたは設定JSONをLMSへ掲載する。
6. 科学的限界を授業資料へ明記する。

## 7. 推奨する提出物

### 最小提出

- 初期PNG
- 終了PNG
- 設定JSON
- 問1への回答

### 標準提出

- 上記
- 診断CSV
- 一変数比較
- 数値誤差と限界

### 発展提出

- 二つ以上のsolver比較
- 解像度またはdt収束
- Python / ColabでCSVを解析
- 理論予測または解析解との比較

## 8. 評価rubric例（100点）

| 観点 | 点 | 基準 |
|---|---:|---|
| 再現性 | 15 | version、設定JSON、seed、終了条件がある |
| 物理理解 | 20 | 粒子・cell・物理量を正しく説明 |
| 数値手法 | 20 | solver、dt、mesh、softening等を説明 |
| 比較実験 | 15 | 一変数比較と公平な条件設定 |
| 診断量 | 15 | 保存量・誤差・構造指標を使用 |
| 限界 | 10 | toy modelとproduction codeを区別 |
| 表現 | 5 | 図、カラーバー、文章が明瞭 |

初心者には、厳密な天体物理の正誤だけでなく、観察、比較、検証の筋道を重視してください。

## 9. Exit ticket例

- 今日変更した数値パラメータは何か。
- 結果の違いは物理差か数値差か。
- 最も信頼できない部分はどこか。
- 次に行う収束試験は何か。
- 同じ現象を3次元production codeで調べるなら何が必要か。

## 10. AI利用を認める場合

AIは次の補助に利用できます。

- 設定JSONの意味を質問する
- CSVをColabで読むコードを作る
- グラフの軸・単位を整える
- 仮説を複数挙げる
- エラーの原因候補を挙げる

ただし、学生には次を求めます。

- AI出力をアプリの診断量と照合する
- 参照した設定・数値を明示する
- AIが生成した説明を自分の観察に置き換える
- 存在しない物理機能を主張していないか確認する

## 11. シナリオ解説の使い方

v1.0.1では独立したGuided Labと固定設問を置いていません。教員はシナリオを指定し、画面下部に自動表示される次の情報を共通知識として利用してください。

- 現象の概要と前提知識
- 実装されている数値計算法
- 観察すべき色・vector・保存量・scenario metric
- 結果の妥当な解釈
- production simulationとの差

課題は、授業の到達目標に合わせて次の三段階にすると扱いやすくなります。

### 入門

- 指定シナリオを既定条件で実行する
- 解説に挙げられた物理量を一つ表示する
- 初期状態と終了状態の差を自分の言葉で説明する

### 標準

- seedと初期条件を固定する
- parameterを一つだけ変える
- PNGに加えて診断CSVから数値を一つ引用する
- 適用限界を一つ記述する

### 発展

- resolutionまたはdtを変えた収束確認
- 異なるsolver・離散化の比較
- analytic scalingまたは既知の極限との比較
- resource costと誤差のtrade-offを議論する

印刷用の共通知識資料には [SCENARIO_GUIDE.md](SCENARIO_GUIDE.md) を使用できます。

## 12. 超新星の教え方

中心天体判定と流体膨張を分けて説明してください。

- remnant explorerは教育用prescription
- SPHは爆発後のejecta / ambient medium
- neutron star / black holeはSPHが自己無撞着に発見した結果ではない
- progenitor massだけで単調な閾値を作らない
- explosion energyとfallbackのmodel依存性を議論する

## 13. Moving meshの教え方

v1.0.1のmoving meshは、2D Voronoiの見栄えを目的にしていません。次を観察します。

- cellが幅を持つcontrol volumeである
- face velocity `w`
- ALE flux `F-wU`
- fixed meshで接触面がcellを横切る
- moving meshでbulk flowに追随する
- HLLCがcontact waveを保持する
- 質量・運動量・エネルギー保存

「moving meshなら常に正確」ではなく、mesh歪み、高次再構成、Riemann solver、regularizationが必要であることも扱います。

## 14. 低性能端末向け設定

- Cosmology: `16³`, PM `16³`
- N-body tree: 300–500 particles
- SPH 2D: 400–900 particles
- SPH 3D: 125–343 particles
- Moving mesh: 128 cells
- density display: 64–96 grid
- render limit: 10,000
- Worker: Autoまたは1–2

## 15. 高性能端末向け設定

- Cosmology: `32³`、必要に応じて`48³`
- PM: BalancedまたはResolution
- N-body tree: 2,000–10,000
- SPH 2D: 1,600–4,000
- SPH 3D: 729–2,000

高設定はpreflightの実測batchを確認し、講義時間内に終了するかを事前確認してください。

## 16. 安全な科学的表現

学生には次の表現を推奨します。

- 「この教育用modelでは…」
- 「この解像度とseedでは…」
- 「診断量Xは増加した…」
- 「dtを半分にしても傾向は維持された…」
- 「現実の天体へ適用するにはYが不足する…」

避ける表現:

- 「宇宙は必ずこの形になる」
- 「20太陽質量なら必ずneutron starになる」
- 「粒子が星になった」
- 「見た目が同じなのでsolverは同じ精度」
- 「LOWなので計算は速い」

## 17. カスタマイズ

- `src/education/scenarioGuides.ts`: シナリオ別の基礎知識・観察点・適用限界
- `src/core/config.ts`: scenario defaults
- `src/*/initialConditions.ts`: initial conditions
- `docs/SCENARIO_GUIDE.md`: build時に生成されるシナリオ解説
- `docs/`: 学生・教員・科学的適用範囲の文書
- `public/index.html`: UI

変更後は必ず実行します。

```bash
npm run verify
```
