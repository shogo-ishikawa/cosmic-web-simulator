# AstroSim Lab

ブラウザだけで動作する、計算科学・計算宇宙物理の教育用 **2D/3D重力N-body・SPHシミュレーター**です。計算は利用者の端末内で実行され、GitHub Pagesのような静的ホスティングへ配置できます。

> 現在の版: **v0.1.0**  
> Moving meshは同じ外部インターフェースへ後から追加するロードマップ項目です。

![AstroSim Labの3D N-body画面](docs/preview.png)

## この設計で採用した方針

- **標準は3次元計算**です。表示は回転可能な3D perspective / orthographic表示、またはXY・XZ・YZ射影から選べます。
- 2次元N-bodyでは、通常は **3D Newton重力をz=0平面へ拘束**します。これは3次元化への橋渡しになります。
- **真の2次元Poisson重力**も実験モードとして残しています。点質量のGreen関数は対数ポテンシャルとなり、力の大きさは `1/r` です。3次元宇宙論の安価な代替ではなく、次元依存性を学ぶ教材です。
- N-bodyとSPHは同じWebアプリ、同じWorker通信、同じ描画・保存・診断基盤を共有し、計算エンジン内部は分離しています。
- WDMは「背景宇宙論preset」ではなく、初期モード振幅へ作用する **小スケールtransfer suppression** として実装しています。

## 実装済み機能

### Gravity N-body

- 2D / 3D
- 3D Newton重力、真の2D Poisson対数ポテンシャル
- Direct summation `O(N²)`
- Barnes–Hut tree（3D octree / 2D quadtree相当）
- Kick–Drift–Kick leapfrog
- 最大加速度とsofteningスケールに基づくglobal adaptive timestep（任意）
- gravitational softening
- open / periodic boundary
- collisionless / collisionalの切替（collisionalはDirect法を強制し、adaptive global timestepを既定化）
- 有限粒子半径による完全合体
- 初期条件
  - 二体円軌道
  - 三体8の字軌道
  - Plummer星団
  - 回転円盤銀河
  - 銀河衝突
  - 微惑星リング
  - 宇宙論的周期box（教育用toy model）

### SPH

- 2D / 3D cubic-spline kernel
- 2Dでは面密度、3Dでは体積密度
- cell-linked neighbor search
- symmetric pressure force
- Monaghan型人工粘性
- CFLおよび加速度条件によるadaptive step（入力値は上限）
- ideal gas equation of state
- self-gravity ON/OFF
- pairwise signal velocityに基づくCFL timestep
- 初期条件
  - Sod shock tube
  - Kelvin–Helmholtz instability
  - blast wave
  - self-gravitating gas cloud
  - rotating gas disk

### 可視化・授業利用

- 3D perspective / orthographic、XY / XZ / YZ射影
- mouse dragで回転、wheelでzoom
- 速度・質量・密度・内部エネルギー・粒子種による色分け
- live diagnostics
  - kinetic / potential / internal / total energy
  - relative energy error
  - total momentum / angular momentum
  - virial ratio
  - maximum acceleration / density / Mach number
  - average SPH neighbor count
  - batch compute time
- 診断量履歴グラフ
- JSON設定保存・読込
- CSV診断量出力
- PNG出力
- URLへの設定埋込
- seedによる初期条件再現

## 宇宙論モード

背景膨張は

```text
E(a)^2 = Ωr/a^4 + Ωm/a^3 + Ωk/a^2 + ΩDE a^{-3(1+w0)}
```

から計算します。プリセットは次を含みます。

| preset | 主な値 | 備考 |
|---|---|---|
| Planck 2018 | H0=67.4, Ωm=0.315, σ8=0.811, ns=0.965 | base-ΛCDM代表値 |
| WMAP 7-year | H0=70.4, Ωm=0.272, ΩΛ=0.728, ns=0.967 | WMAP7時代の代表値 |
| Open toy | Ωm=0.3, ΩΛ=0 | 比較教材 |
| Closed toy | Ωm=1.3, ΩΛ=0 | 比較教材 |
| Planck + WDM 2 keV | Planck背景 + WDM suppression | WDMは初期パワー側 |

### 重要な制約

現在の宇宙論モードは、有限個のlongitudinal Fourier modeを格子へ重ねる **Zel’dovich型の教育用toy initial condition** です。以下は未実装です。

- 3D FFT Particle–Mesh
- Ewald summation
- 厳密な一様背景項の差し引き
- CLASS / CAMB transfer function
- 2LPT initial conditions
- 個別時間刻み
- research-grade power spectrum normalization

したがって、宇宙論パラメータの違い、膨張背景、CDM/WDMの考え方を視覚的に比較する教材として利用し、研究用production runには用いないでください。

Collisional modeも教育用です。Direct summationとglobal adaptive timestepは用いますが、KS/chain regularization、階層的個別時間刻み、連星専用処理は未実装です。高密度星団の定量計算には用いないでください。

## ブラウザ上での3次元計算について

GitHub PagesはHTML/CSS/JavaScriptを配信するだけで、計算負荷はGitHub側ではなく閲覧者のCPUへかかります。このアプリは計算をWeb Workerへ分離しているため、計算中もUI threadを応答可能に保ちます。3D化で座標成分とtreeの分岐数は増えますが、Direct法の計算量は2D/3Dとも粒子対数に支配される `O(N²)`、Barnes–Hutは概ね `O(N log N)` のままです。

目安は端末と初期条件に大きく依存しますが、授業用の初期値は次の範囲へ抑えています。

| engine | 快適性を優先した初期値 | 重くなりやすい条件 |
|---|---:|---|
| Direct N-body | 2–1,500 | Nが数千を超える `O(N²)` 計算 |
| Barnes–Hut N-body | 500–10,000 | tree構築とCanvas depth sort |
| 2D SPH | 1,000–3,000 | 高近傍数、自己重力、非常に小さいh |
| 3D SPH | 200–1,000 | 粒子数増加とCFL刻みの縮小 |

アプリ内でも設定に応じた性能警告を表示します。これらは保証値ではなく、Mac/Windows/Chromebook、ブラウザ、CPUによって変わります。

## ローカル実行

Node.js 20以降を推奨します。

```bash
npm install
npm run test
npm run build
npm run preview
```

`http://127.0.0.1:4173` をブラウザで開きます。開発時は `npm run dev` だけでもbuildとserver起動を連続して行えます。ES moduleとWeb Workerを使用するため、`index.html`を`file://`で直接開かずHTTP server経由で実行してください。

## GitHub Pagesへの公開

`.github/workflows/deploy-pages.yml` を同梱しています。

1. このディレクトリをGitHub repositoryへpush
2. GitHubの **Settings → Pages** を開く
3. Sourceを **GitHub Actions** に設定
4. `main` branchへpush

workflowはtest、build、Pages deployを順に実行します。

```bash
git init -b main
git add .
git commit -m "Initial AstroSim Lab release"
git remote add origin <repository-url>
git push -u origin main
```

## ディレクトリ構成

```text
src/
├── core/       shared configuration, cosmology, random, math, messages
├── nbody/      initial conditions, direct gravity, Barnes–Hut, engine
├── sph/        kernel, neighbor grid, initial conditions, engine
├── render/     particle renderer and diagnostics history chart
├── workers/    simulation Web Worker
└── main.ts     UI controller

tests/          numerical regression tests
docs/           architecture, validation, lecture ideas
public/         HTML and CSS
```

## 検証

`npm run test` は現在、次を検査します。

- Planck preset値
- WDM transferの低k極限と高k抑制
- 2D/3D cubic-spline kernelの規格化
- Newtonian pair forceの運動量対称性
- 真の2D Poisson forceの `1/r` scaling
- Barnes–Hutとdirect forceのRMS差
- collisional modeのDirect法強制とadaptive timestep
- leapfrog二体問題のenergy drift
- 2D/3D SPHの有限かつ正の密度と診断量

詳細は [`docs/VALIDATION.md`](docs/VALIDATION.md) を参照してください。

## Moving mesh roadmap

Moving meshはSPHの派生としてではなく、同じ `SimulationEngine` 外部契約を実装する独立engineとして追加します。

1. Voronoi geometry visualization
2. passive scalar advection
3. first-order finite-volume + HLL
4. MUSCL reconstruction and slope limiter
5. HLLC / exact Riemann solver
6. mesh regularization
7. N-body gravityとの結合
8. SPH / fixed mesh / moving mesh比較モード

## 参考文献

- Planck Collaboration, *Planck 2018 results. VI. Cosmological parameters*, A&A 641, A6 (2020).
- Komatsu et al., *Seven-Year Wilkinson Microwave Anisotropy Probe Observations: Cosmological Interpretation*, ApJS 192, 18 (2011).
- Barnes & Hut, *A hierarchical O(N log N) force-calculation algorithm*, Nature 324, 446–449 (1986).
- Monaghan, *Smoothed Particle Hydrodynamics*, ARA&A 30, 543–574 (1992).
- Viel et al., *Constraining warm dark matter candidates with WMAP and the Lyman-alpha forest*, Phys. Rev. D 71, 063534 (2005).
- Springel, *E pur si muove: Galilean-invariant cosmological hydrodynamical simulations on a moving mesh*, MNRAS 401, 791–851 (2010).

## License

MIT License. See [`LICENSE`](LICENSE).
