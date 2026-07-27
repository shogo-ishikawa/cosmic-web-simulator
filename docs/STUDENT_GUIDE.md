# 学生ガイド — Cosmic Web Simulator v1.0.1

## 1. このアプリで学ぶこと

Cosmic Web Simulatorは、天体現象を「きれいな動画」として眺めるだけのアプリではありません。次の問いを、設定・可視化・診断量・保存則から考えるための数値実験環境です。

- 同じ運動方程式でも、数値積分法を変えると結果はどう変わるか。
- 粒子数、mesh数、時間刻みを増減すると、精度と計算時間はどう変わるか。
- collisionless particleとSPH particleとfinite-volume cellは何が違うか。
- 「見た目がそれらしい」結果が、どこまで数値的に信頼できるか。
- 保存量、解像度、境界条件、終了条件をどう確認するか。

## 2. 推奨ブラウザ

最新版のChrome、Edge、Firefox、Safariを想定しています。計算はブラウザ内で行われるため、端末性能、ブラウザ、同時に開いているタブによって速度が変わります。

GitHub Pages版を開いたら、最初にPC資源欄を確認してください。

## 3. 基本操作

### Step 1: 計算エンジンを選ぶ

- **N-body:** 重力で相互作用する数値粒子
- **SPH:** 流体を表すLagrangian particle
- **Moving mesh:** 幅を持つ1次元finite-volume cell

三つは同じ「粒子表示」ではありません。右側の「何を計算しているか」を必ず読みます。

### Step 2: scenarioを選ぶ

物理・数値設定の最上部でscenarioを選びます。初心者はAdvancedをOFFにしたまま、既定値で開始してください。

### Step 3: PC資源を確認する

- **LOW:** 事前推定では比較的軽い
- **MODERATE:** 端末によって待ち時間が生じる
- **HIGH:** 大きな計算負荷が予想される
- **BLOCKED:** RAMまたはJavaScript heapの安全基準を超える

LOWは「計算が瞬時に終わる」という意味ではありません。Memory、CPU、Runtimeを別々に確認します。

### Step 4: 初期条件を生成する

「資源確認して初期条件を生成」を押します。preflight dialogで粒子数、mesh、推定memory、Worker数、終了条件を確認します。

### Step 5: 表示を整える

- **VIEW:** 3Dまたは2D projection
- **DISPLAY:** particle、projected density、hybrid、cell
- **COLOR:** 表示する物理量
- **velocity vectors:** 流れの方向
- **trail:** 軌跡を残す

### Step 6: 実行する

- **実行:** 連続計算
- **1 batch:** `steps per frame`だけ進める
- **リセット:** 現在設定の初期状態へ戻す

設定を変更した場合は再初期化が必要です。

## 4. 色の読み方

### Speed `|v|`

速度ベクトルの大きさです。方向は分かりません。内向きか外向きかを知るにはradial velocityやvelocity vectorを使います。

### Radial velocity `v_r`

中心から外向きを正、内向きを負として表示します。

- 負: 収縮・流入
- 正: 膨張・流出

ガス雲、爆発、円盤のradial flowに有効です。

### Mass

個々のsimulation particleまたはcellの質量です。宇宙論はequal-massなので通常は一色です。

### Density

- 宇宙論: PM meshのconfiguration-space densityを粒子位置へ補間した`ρ/ρ̄`
- SPH: kernel sumで求めた2D面密度または3D体積密度
- Moving mesh: cell mass / cell width

phase-space densityではありません。

### Pressure

SPHまたはfinite-volume cellの圧力です。Direct/Barnes–Hut N-bodyには存在しません。

### Temperature proxy

理想気体では`P/ρ`、液体では`ρ/ρ0`を表示します。物理単位のKelvinではありません。

### Mach number

`|v|/c_s`です。1を超えると局所音速より速い流れです。

### Divergence `∇·v`

- 負: 収束・圧縮
- 正: 発散・膨張

shock付近では大きな負値、爆発後の膨張領域では正値が現れます。

### Component label

初期条件の領域・構成要素を追跡するpassive labelです。化学speciesとは限りません。

## 5. 診断量の読み方

### `ΔE/|E0|`

初期全エネルギーに対する相対変化です。保存系で大きくdriftする場合は、時間刻み、softening、solver近似、境界、合体処理を疑います。

合体やcoolingなど散逸を意図的に入れたscenarioでは、全エネルギーが保存しない場合があります。

### `ΔM/|M0|`

相対質量誤差です。周期boxや閉じたfinite-volume計算では、機械精度に近い値が望まれます。open boundaryでは領域外へ流出すれば変化し得ます。

### Virial ratio

重力系では`2K/|U|`、SPH自己重力系では熱エネルギーを含む近似診断です。1付近がvirial equilibriumの目安ですが、非定常・境界・圧力項の扱いに注意します。

### Maximum density

局所的な最大値で、noiseや一粒子の異常値にも敏感です。半質量半径や投影密度と併用します。

### Average neighbors

SPH kernel内の平均近傍粒子数です。少なすぎればnoise、多すぎれば過剰平滑化になります。

### Compute time

1 batchの実測時間です。端末・ブラウザ・Worker schedulingに依存するため、比較時は同じ端末、同じブラウザ、同じ描画条件を使います。

## 6. 終了条件

各scenarioの終了条件は右側に表示されます。

- Cosmology: final redshiftまたはmaximum steps
- Galaxy encounter: `t_end`またはmaximum steps。最初の近点では停止しない
- Planetesimal ring: 指定した基準軌道数またはmaximum steps
- Gas cloud: `t_end`。sink生成で自動停止しない
- Gas disk: `t_end`。基準軌道数を表示
- Supernova remnant: `t_end`。shockのbox端到達では自動停止しない
- Dam break: `t_end`。壁衝突後も反射境界で継続
- Moving mesh: `t_end`またはmaximum steps

終了したからといって、物理現象が最終状態へ到達したとは限りません。

## 7. シミュレーション解説の使い方

シナリオを選ぶと、画面下部の「このシミュレーションの基礎」が自動的に切り替わります。

1. **概要**で、何をmodel化しているか確認する。
2. **基礎知識**で、現象を読むために必要な概念を確認する。
3. **数値計算**で、どの離散化・solver・境界条件を使うか確認する。
4. **何を見るか**に挙げられた色、vector、保存量、scenario metricを表示する。
5. **結果の読み方**を参考に、見た目と診断量を対応させる。
6. **適用限界**を読み、実天体・実験・研究計算へ直接外挿しない。
7. 設定JSON、診断CSV、PNGを保存し、自分の授業課題に回答する。

固定された設問や模範解答はありません。授業で指定された問い、または自分で立てた仮説に対して、比較条件を一つずつ変更してください。全24シナリオの解説は [SCENARIO_GUIDE.md](SCENARIO_GUIDE.md) にも収録されています。

## 8. 公平な比較実験

比較するときは、変更する変数以外を固定します。

例: CDMとWDM

- 同じseed
- 同じbox size
- 同じ`n³`
- 同じPM mesh
- 同じredshift range
- cosmology presetのWDM suppressionだけを変更

例: DirectとBarnes–Hut

- 同じ初期状態
- 同じdt
- 同じsoftening
- solverとopening angleだけを変更

## 9. 解像度・収束

一つの計算だけで結果を確定しないでください。

最低限、次を試します。

- dtを1/2
- particle / cell countを増やす
- PM meshを変える
- SPH smoothing lengthまたはtarget neighborを変える
- Barnes–Hut opening angleを小さくする

結果が同じ方向へ収束するかを確認します。

## 10. 保存と提出

### 設定JSON

再現に必要な設定を保存します。

### 診断CSV

時系列の保存量・密度・計算時間を表計算ソフトで解析できます。

### PNG

表示中のcanvasを保存します。カラーバーと時刻が読める状態にしてください。

### 共有URL

設定をURLへ埋め込みます。長いURLになる場合があります。


## 11. よくある誤解

### 「点が多いほど必ず正確」

粒子数だけでなく、dt、softening、mesh、neighbor count、境界条件が必要です。

### 「きれいな渦ができたので正しい」

数値不安定性や初期noiseでも構造が生じます。保存量・解像度依存性・別手法との比較が必要です。

### 「宇宙論の粒子が銀河」

宇宙論macro-particleは暗黒物質分布をsamplingする数値要素です。一粒子が銀河ではありません。

### 「超新星SPHが中心核の種類を予測した」

中心天体は教育用prescriptionで先に決まり、SPHは主に爆発後の流体膨張を解きます。

### 「Moving meshはAREPOそのもの」

v1.0.1は1D HLLC-ALE教材です。2D/3D Voronoi topology changeはありません。

## 12. トラブルシューティング

### 初期化できない

宇宙論では `8 <= n <= 2048` を入力できますが、入力可能であることと実行可能であることは別です。2048³のように単一TypedArrayの要素数上限を超える条件は、RAM量に関係なく解除不能なBLOCKEDになります。

BLOCKED判定ならparticle / mesh / Worker数を下げます。RAM手入力が誤っていないか確認します。

### 画面が固まる

別タブを閉じ、描画上限とdensity gridを下げ、steps per frameを減らします。

### SPH粒子が飛散する

- dtを小さくする
- artificial viscosityを戻す
- smoothing lengthとneighbor countを確認する
- 強いshockでopen boundaryに到達していないか確認する

### 構造が見えない

- color channelを変更する
- projected densityまたはhybridへ切り替える
- velocity vectorを表示する
- scenario metricを確認する
- 終了時刻が短すぎないか確認する

### URLを直接開いても動かない

ローカルでは`file://`でなくHTTP serverから開きます。

```bash
npm run dev
```

## 13. レポートに必ず書く項目

- アプリversion
- scenario
- solver / integrator
- particle / cell / mesh count
- dt、softening、smoothing length
- boundary condition
- seed
- stopping condition
- 比較で変更した変数
- 保存量または誤差
- 数値的限界
