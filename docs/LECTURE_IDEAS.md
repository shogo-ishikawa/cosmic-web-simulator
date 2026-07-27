# 「計算科学基礎」での講義・演習設計例

Cosmic Web Simulator v1.0.0は、Python文法を先に網羅する教材ではなく、**現象を見る→数値モデルを疑う→parameterを制御する→診断量で検証する→限界を書く**という計算科学の流れを体験する教材として設計しています。

アプリ内にはguided labがあり、学生用worksheetは [LAB_WORKSHEETS.md](LAB_WORKSHEETS.md)、教員用解答は [ANSWER_KEY.md](ANSWER_KEY.md) にまとめられます。

## 1. 100分授業の基本形

```text
0–10分    今日の現象と問い
10–25分   最小限の数値手法
25–35分   教員demoと物理量の読み方
35–65分   個人またはpair実験
65–80分   parameterを1つ変えた比較
80–92分   小groupで結果共有
92–100分  exit ticket／設定JSON提出
```

初学者にはAdvanced欄を閉じ、guided labの推奨設定から開始させます。得意な学生には解像度、time step、solver、resource costを追加課題にします。

## 2. 14回講義への組み込み例

第1回は50分、その他は100分を想定します。

| 回 | 主題 | 使用する実験 | 到達目標 |
|---:|---|---|---|
| 1 | ガイダンス | 二体軌道demo | simulationは現実そのものではなくmodelである |
| 2 | 変数・時間発展 | 二体軌道 | state、step、time seriesを理解する |
| 3 | 誤差と積分法 | Euler vs leapfrog | 見た目と保存量を区別する |
| 4 | 計算量 | Direct vs Barnes–Hut | `N²`と`N log N`、Worker、実測時間 |
| 5 | 自己重力系 | cold collapse | virial ratio、投影密度、violent relaxation |
| 6 | 衝突と非衝突 | 銀河衝突／微惑星 | collisionlessとphysical mergerの違い |
| 7 | 周期mesh | cosmological PM | CIC、FFT、periodic boundary |
| 8 | 宇宙の構造形成 | cosmic growth | void、filament、node、density contrast |
| 9 | controlled comparison | CDM vs WDM | seedと制御変数、分解能限界 |
| 10 | 粒子流体 | SPH shock tube | kernel、neighbor、artificial viscosity |
| 11 | 不安定性・混合 | KH／RT／cloud crushing | 数値手法で混合が変わること |
| 12 | 天体ガス | cloud／disk／SNR | free-fall、orbit、shock radius |
| 13 | finite-volumeとALE | moving contact | cell、Riemann flux、mesh motion |
| 14 | 発表 | method comparison | 設定・図・診断・限界を説明する |

## 3. 単発で使いやすいguided lab

### 25分：数値積分法と二体軌道

- 同じinitial conditionでEulerとleapfrog
- trajectoryだけでなく`Delta E/|E0|`
- `dt`を半分にする

核心質問：**円に見えることと正しいことは同じか。**

### 30分：Direct法とBarnes–Hut法

- Nを変える
- opening angleを変える
- preflightとmeasured batchを記録

核心質問：**理論計算量、固定overhead、memory copyをどう分けるか。**

### 35分：cosmic web形成

- `z=49`と`z=0`
- particle、projected density、hybrid
- `RMS(delta)`とmaximum density

核心質問：**点の色はparticle massか、configuration-space densityか。**

### 40分：CDMとWDM

- 同じseedと位相
- nとmesh policyを固定
- 小scale差とresolutionを考察

核心質問：**差が見えないことは差がない証拠か。**

### 30分：Jeans collapse

- stable cloudとcollapse cloud
- radial velocity、divergence、R50、`t/t_ff`
- density projection

核心質問：**zoomではなく、どの診断量で収縮を示すか。**

### 30分：超新星残骸

- progenitor/remnant prescriptionを選ぶ
- ejecta energyまたはambient densityを変える
- shock radiusとtemperatureを追う

核心質問：**中心天体の種類はSPHが計算したのか、処方が与えたのか。**

### 25分：dam break

- Tait liquidとideal gasの違い
- front position、maximum height、density fluctuation
- free surfaceとwall

核心質問：**「SPHだから水も同じ式で解ける」わけではないのはなぜか。**

### 30分：fixed meshとmoving mesh

- advected contactを同じcell数で比較
- contact width、mass error、cell width
- fixed／moving variant

核心質問：**同じEuler方程式でも離散化で数値拡散が変わるのはなぜか。**

## 4. 学生数別の運用

### 10名程度

- 1–2名ずつ異なるvariantを担当
- 全員が口頭で1分説明
- Advanced設定を一部開放
- 最終回は個別またはpair発表

### 20名程度

- 2名pairを基本
- 同じlabでparameterを分担
- 10組の結果を共有表に集約
- 教員は保存量・単位・color barを巡回確認

### 30名程度

- 3名group
- 役割を「操作」「記録」「説明」に分けて途中交代
- 3–4種類のlabへ分散
- 代表groupだけ口頭、全員Markdown report提出

### 40名以上

- guided lab URLまたは設定JSONを事前配布
- 端末性能差を考慮してlow／standard設定を用意
- groupごとに異なるseedではなく、比較課題では同じseedを使用
- Google FormにPNG、CSVの要約値、考察を提出
- 教員demo用に高解像度結果を用意し、学生端末では軽量設定を使う

## 5. 評価rubric例（100点）

| 観点 | 点 |
|---|---:|
| 目的と仮説が明確 | 15 |
| 制御変数を保った比較 | 15 |
| 設定・seed・versionを記録 | 10 |
| color bar／legend／単位を含む図 | 10 |
| 保存量またはscenario診断を使用 | 15 |
| 結果を自分の言葉で説明 | 15 |
| 数値誤差・未実装物理を指摘 | 15 |
| 再現可能な提出 | 5 |

初学者には結果の派手さではなく、**比較設計と解釈の誠実さ**を重く評価します。

## 6. 提出物の標準

- experiment record Markdown
- configuration JSON
- diagnostic CSV
- initial／comparison／final PNG
- figure caption
- 300–600字の考察
- 使ったversionまたはrelease tag

figure captionには最低限、scenario、solver、N、mesh、time/redshift、color quantity、seedを含めます。

## 7. AI利用を認める場合

AIへ質問すること自体ではなく、次を評価対象にします。

- AIが提案したparameterの物理的意味を説明できる
- 生成された説明をdiagnosticsで検証した
- アプリのscientific scopeと矛盾しない
- AIの回答をそのまま貼らず、自分の観察と区別した
- 設定変更を一度に1個へ戻せる

課題例：

> AIに「最も派手な構造が出る設定」を作らせ、その設定が数値的・物理的に妥当かをresource preflight、保存量、resolution test、scientific scopeから批判せよ。

## 8. よくある誤解への対応

- **粒子が多いほど必ず正しい**：time step、mesh、softening、neighbor数も必要
- **滑らかな画像ほど高精度**：過度なsmoothingの可能性
- **密度色は粒子質量**：宇宙論ではPM configuration-space density
- **銀河が重なれば星が衝突**：collisionless macro-particle
- **超新星でBHができた**：remnant prescriptionとSNR hydroは別
- **moving meshは常にSPHより正しい**：問題、次数、resolution、diagnosticによる
- **LOWならすぐ終わる**：Memory LOWでもRuntime HIGHがあり得る

## 9. 発展課題

- convergence tableを作る
- analytic solutionまたはscaling lawと比較する
- 同じ問題をN-body、SPH、ALEのどこまで共通化できるか論じる
- method-specific errorを分類する
- browser implementationとHPC production codeの違いを調べる
- 新しいguided labを設計し、目的・診断量・limitation・answer keyを作る
