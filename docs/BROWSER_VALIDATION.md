# ブラウザ検証記録

対象バージョン: **Cosmic Web Simulator 1.0.1**

## 検証範囲

公開用buildを対象に、次の4層を確認しています。

1. Node.js上の決定論的数値試験
2. cleanな`dist/`に対する静的サイト検査
3. headless ChromiumからのWeb Worker実行
4. デスクトップ幅とモバイル幅での描画

## 代表的な計算画面

### 宇宙論的Particle–Mesh計算

- 16³ particles
- 32³ mesh
- Planck 2018教育用preset
- `z=49 → 0`
- `RMS(δ): 0.0323388 → 1.35346`
- final `max(ρ/ρ̄)=29.0791`

画像: [preview-cosmology.png](preview-cosmology.png)

### 超新星残骸SPH

- 900 SPH particles
- 教育用compact-remnant prescription
- 中心天体、速度ベクトル、投影密度
- shock-radius proxy

画像: [preview-supernova.png](preview-supernova.png)

### HLLC-ALE接触不連続

- 128 cells
- 同一の周期初期条件
- fixed meshと流体追随moving meshの比較
- 接触面幅と保存量の診断

画像: [preview-moving-mesh.png](preview-moving-mesh.png)

## Web Worker受入試験

clean buildしたサイトをHTTP配信し、公開UIから各エンジンを初期化して時間発展させました。

| エンジン | 条件 | 操作 | 結果 |
|---|---|---|---|
| 重力多体系計算 | Plummer星団、512 particles | 初期化後に1 batch | step `0 → 2`、有限な診断量 |
| SPH | Sod shock tube | 初期化後に1 batch | step `0 → 1`、有限な診断量 |
| Moving mesh | 移流する接触不連続 | 初期化後に1 batch | step `0 → 2`、有限な診断量 |

受入試験全体:

- Console / page error: **0**
- Failed network request: **0**
- 24シナリオの解説表示: **PASS**
- 公開version表示: **1.0.1**

デスクトップ画面: [preview-ui.png](preview-ui.png)

## 巨大設定の安全確認

宇宙論的重力多体系計算で `n=2048` を入力し、初期条件を確保する前に停止することを確認しました。

- 表示粒子数: `2048³ = 8,589,934,592`
- 入力上限: `2048`
- 判定: `BLOCKED`
- 開始ボタン: 無効
- RAM警告の手動解除: 不可
- ブラウザ配列上限の説明: 表示

この判定ではRAMだけでなく、単一TypedArrayやPM mesh配列の表現上限も確認します。判定前に粒子配列やPM配列は確保しません。

画面: [preview-cosmology-resource-limit.png](preview-cosmology-resource-limit.png)

## レスポンシブ表示

`430 × 932` CSS pixelのviewportで、既定のPlummer星団を初期化して全画面を確認しました。

- 横方向overflow: `0 px`
- Console / page error: `0`
- Failed request: `0`

画面: [preview-mobile.png](preview-mobile.png)

## GitHub Pages公開後の確認項目

実際の公開URLで、ChromeとSafariの現行版から次を確認してください。

1. 重力多体系計算を初期化し、1 batch進める
2. SPHを初期化し、1 batch進める
3. Moving meshを初期化し、1 batch進める
4. JSON、CSV、PNGを保存する
5. 共有URLから設定を復元する
6. デスクトップ幅とモバイル幅を確認する
7. Browser consoleにerrorがないことを確認する

公開サーバーのheader、ブラウザのprivacy設定、extension、GitHub Pagesのdeployment状態は配布archiveだけでは保証できないため、公開URLでの最終確認が必要です。
