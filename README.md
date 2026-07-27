# Cosmic Web Simulator v1.0.0

**Cosmic Web Simulator** は、大学の計算科学・数値宇宙物理教育向けに設計した、ブラウザ内完結型の数値実験アプリです。重力N-body、周期Particle–Mesh、SPH、1次元ALE moving meshを、可視化・診断量・guided lab・設問・模範解答と一体化しています。

> **対象:** プログラミング初学者を含む大学学部生
> **用途:** 講義内演習、反転学習、数値手法比較、3次元production simulationへの導入
> **計算場所:** 閲覧者のブラウザ。GitHub Pagesは静的ファイルのみ配信
> **位置づけ:** 教育用。研究用production codeではありません
> **License:** MIT

![Cosmic Web Simulator v1.0の統合画面](docs/preview-v1.0-ui.png)

代表的な実計算例:

| 宇宙論PM | 超新星残骸SPH | fixed / moving ALE |
|---|---|---|
| [構造形成の実ブラウザ計算](docs/preview-v1.0-cosmology-actual.png) | [残骸膨張の実ブラウザ計算](docs/preview-v1.0-supernova-actual.png) | [接触不連続の比較](docs/preview-v1.0-ale-contact-actual.png) |

## v1.0の構成

### 1. 重力N-body / Particle–Mesh

- 2次元・3次元のNewton重力
- 平面拘束した3D Newton重力と、教材用の真の2D Poisson対数ポテンシャル
- Direct summation
- Barnes–Hut quadtree / octree
- 周期CIC + radix-2 FFT Particle–Mesh
- Leapfrog KDKとForward Eulerの比較
- 固定dtとglobal adaptive dt
- collisionless / collisionalの区別
- 完全非弾性合体の教育用接触モデル
- open / periodic / reflecting boundary

公開プリセット:

1. 二体Kepler軌道
2. 重力スイングバイ
3. 三体8の字軌道
4. Cold collapse
5. Plummer星団
6. 回転円盤銀河
7. 銀河衝突
8. 微惑星リングと衝突合体
9. 宇宙論的周期box

### 2. 宇宙論モード

- 常に3次元計算
- 任意の整数 `n` に対する `n³` 粒子。公開UIでは `8 ≤ n ≤ 96`
- PM meshはradix-2 FFTに合わせてSpeed / Balanced / Resolutionから自動選択
- Planck 2018、WMAP 7、Open toy、Closed toy、Planck + WDM 2 keV
- seeded Gaussian random field
- smooth matter-transfer approximation
- discrete `σ8` normalization
- 1LPT / Zel'dovich displacement
- comoving periodic PM evolution
- 基本周期box 1個だけを表示し、粒子は境界でwrap
- 粒子表示、投影密度、hybrid表示、peculiar velocity、`ρ/ρ̄`

宇宙論粒子は暗黒物質素粒子ではなく、連続的なphase-space distributionを離散化したequal-mass macro-particleです。画面上の点は個々のsimulation particleであり、複数粒子をまとめたphase-space binではありません。

### 3. SPH hydrodynamics

- 2D surface-density / 3D volume-density cubic-spline kernel
- cell-linked neighbor search
- symmetric pressure force
- Monaghan型人工粘性
- global CFL timestep
- fixedまたはglobal adaptive smoothing length
- 理想気体EOS
- 弱圧縮性液体向けTait EOS
- Barnes–Hut自己重力
- 中心点質量、外力重力、toy cooling

公開プリセット:

1. Sod shock tube
2. Kelvin–Helmholtz instability
3. Rayleigh–Taylor instability
4. Sedov型blast wave
5. Cloud crushing
6. 圧力支持ガス雲
7. Jeans不安定ガス雲
8. 回転分子雲コア
9. Keplerianガス円盤
10. 自己重力ガス円盤
11. 超新星残骸
12. ダム崩壊

ガス雲では半質量半径、`t/t_ff`、内向き粒子率、最大密度、半径方向速度、速度発散を表示します。円盤ではpassive sector label、基準軌道数、半質量半径、設定Q目安を表示します。

### 4. 超新星残骸とcompact remnant explorer

超新星機能は、次の二つを明確に分けています。

- **中心天体の分類:** 教育用compact-remnant prescription
- **爆発後の流体運動:** SPHによるejectaと周囲媒質の膨張

入力にはprogenitor mass、explosion energy、ambient density、remnant prescriptionがあります。出力にはneutron star / black hole、remnant mass、ejecta mass、fallback fraction、shock-radius proxyを表示します。

これは恒星進化、neutrino transport、general relativity、nuclear reaction networkを解いたcore-collapse simulationではありません。初期質量だけで結末が単調に決まらないことを学ぶtoy modelとして、常に警告を表示します。

### 5. 1D ALE moving mesh laboratory

v1.0では、moving meshを単なる未完成タブではなく、保存則を追跡できる独立エンジンとして実装しました。

- 1次元finite-volume法
- extensive conserved mass / momentum / energy
- fixed mesh / moving mesh切替
- face velocityを用いるALE flux `F - wU`
- 一次精度HLLC Riemann solver
- CFL timestep
- periodic contact advection
- reflecting-wall shock problems
- cell幅とmesh歪みの可視化

公開プリセット:

1. Sod shock tube
2. 移流する接触不連続
3. 1D blast wave

これは2D/3D dynamic Voronoi tessellationやAREPO相当の実装ではありません。moving face、control volume、contact advection、Galilean motionを理解するための1D数値実験です。

## 教育機能

アプリには16本のguided labが組み込まれています。

- 到達目標
- 背景説明
- 観察チェックリスト
- 手順
- 比較条件ボタン
- 練習問題
- ヒント
- 模範解答
- 適用範囲・限界
- 設定JSON、診断CSV、PNG、実験記録Markdown

教材一覧は [docs/LAB_WORKSHEETS.md](docs/LAB_WORKSHEETS.md)、教員用解答は [docs/ANSWER_KEY.md](docs/ANSWER_KEY.md) に自動生成されます。

主な実験:

- Eulerとleapfrog
- DirectとBarnes–Hut
- Cold collapse
- 銀河衝突
- 微惑星合体
- cosmic web形成
- CDM / WDM同位相比較
- SPH shock
- KH / RT instability
- Jeans collapse
- gas disk
- supernova remnant
- dam break
- cloud crushing
- fixed / moving mesh contact advection
- SPH / finite-volume shock比較

## 可視化と物理量

- 3D perspective / orthographic
- XY / XZ / YZ projection
- particle / projected density / hybrid / cell表示
- velocity vector
- camera rotation / zoom
- continuous color bar
- categorical legend
- 3–97 percentileによるrobust color range
- speed、signed radial velocity、mass、density、pressure、temperature proxy、Mach number、divergence、specific internal energy、component label

連続量と離散ラベルは混同しません。密度を計算していないDirect/Barnes–Hut N-bodyではdensity channelを無効化します。宇宙論のmass channelが一色になるのはequal-mass particleの仕様です。

詳しくは [docs/PHYSICAL_QUANTITIES.md](docs/PHYSICAL_QUANTITIES.md) を参照してください。

## PC資源preflight

開始前に次を表示します。

- 推定peak memory [MiB / GiB]
- browser概算RAMまたは手入力RAMに対する割合
- JavaScript heap比
- state、solver workspace、Worker copy、render buffer、history、safety marginの内訳
- browserが公開するlogical processor数
- requested / effective compute Worker数
- work estimate / step
- predicted ms / step
- estimated total steps / runtime
- Memory / CPU / Runtime / Overall risk
- LOW / MODERATE / HIGH / BLOCKED

開始後には実測batch時間と、対応ブラウザで取得可能な現在memoryを表示します。Worker数はOSレベルのCPU予約ではなく、ブラウザに許可する並列度です。

## 再現性

- deterministic seed
- 全設定JSON
- 診断履歴CSV
- canvas PNG
- URL埋込み設定
- guided-lab report Markdown
- scenario-specific stopping condition
- version、license、citation、validation document

## ローカル実行

Node.js 20以上が必要です。

```bash
npm ci
npm run verify
npm run dev
```

ブラウザで開きます。

```text
http://127.0.0.1:4173
```

主要コマンド:

```bash
npm run check             # application / test TypeScript strict check
npm test                  # deterministic numerical regression suite
npm run build             # clean production build + lab documents
npm run validate:static   # DOM, link, module graph, version contract
npm run verify            # 上記をすべて実行
npm run preview           # built static siteを配信
```

## GitHub Pages

`.github/workflows/deploy-pages.yml` は、`main`へのpush時に型検査、数値試験、clean build、static contract validation、Pages deploymentを実行します。

1. GitHubに空のrepositoryを作成する。
2. このrepositoryを`main`へpushする。
3. Settings → Pages → Sourceで **GitHub Actions** を選ぶ。
4. Actionsのbuild / deploy完了を確認する。

## 検証

v1.0の自動試験は38件です。主な範囲:

- cosmology presets / WDM transfer
- 2D / 3D SPH kernel normalization
- pair-force momentum symmetry
- true-2D `1/r` force
- FFT round trip / CIC mass conservation
- periodic PM uniform-field and perturbed-field tests
- arbitrary `n³` and automatic PM policies
- cosmological mass normalization and nonlinear growth
- galaxy close passage
- Direct / Barnes–Hut agreement
- serial / Worker-range agreement
- all public initial conditions
- all N-body、SPH、moving-mesh scenariosのmulti-step stability sweep
- all guided-lab base / variant configurationsの初期化・1 step smoke test
- Tait liquid pressure
- compact remnant toy behavior
- HLLC-ALE co-moving flux
- fixed / moving periodic conservation
- resource LOW / HIGH / BLOCKED paths
- Euler / leapfrog error comparison
- guided-lab completeness
- coordinator Worker protocol for N-body / SPH / ALE

さらに、static contract validatorがHTML id、JavaScript binding、documentation link、compiled ES-module graph、version表記を検査します。

詳細は [docs/VALIDATION.md](docs/VALIDATION.md) を参照してください。

## 科学的な適用範囲

このアプリは、数値手法の概念・保存量・分解能依存性・可視化を学ぶための教材です。以下には使用しないでください。

- precision cosmology
- publication-grade power spectrum / halo mass function
- realistic star formation prediction
- core-collapse supernova outcome prediction
- engineering water-flow design
- quantitative galaxy-merger timescale
- safety-critical calculation

主要な未実装項目:

- CLASS / CAMB transfer table
- 2LPT / higher-order IC
- TreePM / adaptive mesh refinement
- individual timestep
- modern pressure-entropy SPH、MHD、chemistry、radiative transfer
- sink particles and Jeans-resolution enforcement
- 2D/3D Voronoi topology changes
- high-order MUSCL reconstruction and slope limiter
- convergence-calibrated physical-unit models

[docs/SCIENTIFIC_SCOPE.md](docs/SCIENTIFIC_SCOPE.md) にscenarioごとの解釈可能範囲をまとめています。

## 文書

- [学生ガイド](docs/STUDENT_GUIDE.md)
- [教員ガイド](docs/INSTRUCTOR_GUIDE.md)
- [数値手法](docs/NUMERICAL_METHODS.md)
- [物理量の読み方](docs/PHYSICAL_QUANTITIES.md)
- [科学的適用範囲](docs/SCIENTIFIC_SCOPE.md)
- [guided lab worksheets](docs/LAB_WORKSHEETS.md)
- [教員用解答](docs/ANSWER_KEY.md)
- [講義設計例](docs/LECTURE_IDEAS.md)
- [architecture](docs/ARCHITECTURE.md)
- [validation](docs/VALIDATION.md)
- [browser validation](docs/BROWSER_VALIDATION.md)
- [references](docs/REFERENCES.md)
- [release checklist](docs/RELEASE_CHECKLIST.md)
- [release notes](RELEASE_NOTES.md)

## Citation

`CITATION.cff` を利用できます。引用時には、software title、version、repository URL、利用したscenario・solver・設定JSONを併記してください。

## License

MIT License。教育利用、改変、再配布が可能です。科学的妥当性の判断は利用者の責任で行ってください。
