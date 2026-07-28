# Cosmic Web Simulator

**Cosmic Web Simulator** は、重力多体系計算、宇宙論的Particle–Mesh法、SPH、1次元ALE moving meshをブラウザ上で体験できる、大学教育向けの数値実験アプリです。

- **対象:** 大学学部生、数値計算・天文学・流体力学の初学者
- **動作:** 計算は利用者のブラウザ内で実行
- **利用形態:** GitHub Pages、PC教室、BYOD、講義内演習、事前・事後学習
- **位置づけ:** 数値手法と物理現象を学ぶための教育用モデル
- **Version:** 1.0.1
- **License:** MIT

> 本アプリは研究用途の高精度計算コードではありません。結果を解釈するときは、各シナリオに表示される適用限界と [科学的適用範囲](docs/SCIENTIFIC_SCOPE.md) を確認してください。

![Cosmic Web Simulator](docs/preview-ui.png)

## すぐに試す

GitHub Pagesで公開した場合のURL:

```text
https://shogo-ishikawa.github.io/cosmic-web-simulator/
```

ローカルで起動する場合はNode.js 20以上を用意し、次を実行します。

```bash
npm ci
npm run dev
```

ブラウザで次を開きます。

```text
http://127.0.0.1:4173
```

## できること

| 計算エンジン | 主な数値手法 | 代表的なテーマ |
|---|---|---|
| 重力多体系計算 | Direct法、Barnes–Hut法、周期Particle–Mesh法、Leapfrog法、Euler法 | 二体・三体問題、星団、銀河衝突、微惑星、宇宙の大規模構造 |
| SPH | cubic-spline kernel、人工粘性、自己重力、理想気体・Tait状態方程式 | 衝撃波、流体不安定性、ガス雲、ガス円盤、超新星残骸、ダム崩壊 |
| Moving mesh | 1次元有限体積法、HLLC Riemann solver、ALE flux | shock tube、接触不連続の移流、blast wave |

各シナリオでは、物理的背景、使用する数値手法、観察すべき量、結果の読み方、適用限界を画面下部に表示します。

## 基本的な使い方

1. **計算エンジン**と**シナリオ**を選ぶ。
2. 粒子数、時間刻み、境界条件などを設定する。
3. **PC資源と実行予測**でメモリ・CPU・実行時間を確認する。
4. **資源確認して初期条件を生成**を押す。
5. 表示方法、色で示す物理量、速度ベクトルを選ぶ。
6. 実行し、画像だけでなく保存量・密度・誤差・計算時間を確認する。
7. 設定JSON、診断CSV、PNG、共有URLを保存する。

初めて使う場合は [学生ガイド](docs/STUDENT_GUIDE.md) を参照してください。

## 収録シナリオ

### 重力多体系計算

1. 二体Kepler軌道
2. 重力スイングバイ
3. 三体8の字軌道
4. Cold collapse
5. Plummer星団
6. 回転円盤銀河
7. 銀河衝突
8. 微惑星リング
9. 宇宙論的重力多体系計算

### SPH

1. Sod shock tube
2. Kelvin–Helmholtz不安定性
3. Rayleigh–Taylor不安定性
4. Sedov型blast wave
5. Cloud crushing
6. 圧力支持ガス雲
7. Jeans不安定ガス雲
8. 回転分子雲コア
9. Keplerianガス円盤
10. 自己重力ガス円盤
11. 超新星残骸
12. ダム崩壊

### Moving mesh

1. Sod shock tube
2. 移流する接触不連続
3. 1次元blast wave

24シナリオの解説は [シナリオ解説](docs/SCENARIO_GUIDE.md) にまとめています。

## 宇宙論的重力多体系計算

宇宙論モードは3次元周期境界のParticle–Mesh計算です。1軸あたりの粒子数 `n` を入力し、総粒子数を `N = n³` として生成します。

```text
32³  =       32,768 particles
64³  =      262,144 particles
96³  =      884,736 particles
128³ =    2,097,152 particles
```

入力範囲は `8 ≤ n ≤ 2048` です。ただし、**入力できる値と、その端末で実行できる値は同じではありません**。たとえば `2048³` は約85.9億粒子であり、一般的なブラウザでは配列を確保できません。このような条件は初期化前に `BLOCKED` と判定されます。

PM meshはradix-2 FFTに合わせ、次の方針で選択できます。

- **Speed:** `n`以下で最大の2のべき乗
- **Balanced:** `n`に最も近い2のべき乗
- **Resolution:** `n`以上で最小の2のべき乗
- **Manual:** 手動指定

表示するのは基本周期box 1個です。粒子が境界を越えると反対側へ戻り、重力場は周期境界条件を満たします。

![宇宙論的構造形成](docs/preview-cosmology.png)

## 表示と診断量

- 3D perspective / orthographic
- XY / XZ / YZ射影
- 粒子、投影密度、粒子＋密度、有限体積cell
- 速度、半径方向速度、質量、密度、圧力、温度指標、Mach数、速度発散、成分ラベル
- 速度ベクトル、軌跡、カラーバー、離散凡例
- エネルギー、質量、運動量、角運動量、virial ratio
- 密度contrast、半質量半径、自由落下時間、shock半径、接触面幅
- 計算時間、使用Worker数、推定メモリ

画面上の点や色が何を表すかは [物理量の読み方](docs/PHYSICAL_QUANTITIES.md) で確認できます。

## PC資源の事前確認

初期条件を生成する前に、次を見積もります。

- 推定ピークメモリ
- PC RAM比とJavaScript heap比
- 計算Worker数と論理CPU枠
- 推定step数、ms/step、総実行時間
- Memory / CPU / Runtime / Overall risk
- ブラウザ配列の表現上限

判定は `LOW`、`MODERATE`、`HIGH`、`BLOCKED` の4段階です。`LOW`はメモリだけでなく、CPUと実行時間を含む各欄と合わせて判断してください。

![巨大設定の開始前確認](docs/preview-cosmology-resource-limit.png)

## 再現性と出力

- 乱数seedを固定した再実行
- 全設定のJSON保存・読込
- 診断履歴CSV
- 表示画像PNG
- 設定を含む共有URL
- シナリオ固有の終了条件

比較実験では、変更する変数以外のseed、初期条件、解像度、表示条件を揃えてください。

## 教育利用

講義への組み込み方、人数別の運用、評価例は次を参照してください。

- [教員ガイド](docs/INSTRUCTOR_GUIDE.md)
- [講義・演習設計例](docs/LECTURE_IDEAS.md)
- [シナリオ解説](docs/SCENARIO_GUIDE.md)

## 科学的な適用範囲

本アプリは、数値手法、保存量、分解能依存性、境界条件、計算資源を学ぶための教材です。次の用途には適しません。

- precision cosmologyや研究用halo統計
- 現実的な星形成率・銀河合体時刻の予測
- core-collapse supernovaの第一原理計算
- 工学設計に用いる液体流動解析
- 安全性に関わる計算

主な近似と未実装項目は [科学的適用範囲](docs/SCIENTIFIC_SCOPE.md) に記載しています。

## 開発と検証

主要コマンド:

```bash
npm run check             # TypeScript strict check
npm test                  # 数値回帰試験
npm run build             # production buildとシナリオ解説生成
npm run validate:static   # DOM、リンク、ES module、文書構成の検査
npm run verify            # 上記を一括実行
npm run preview           # build済みサイトを配信
```

現在の自動試験は38件です。FFT、CIC、重力、SPH、宇宙論的成長、銀河近接、ALE保存則、資源判定、全公開シナリオの初期化と短時間安定性を検査します。詳細は [検証資料](docs/VALIDATION.md) を参照してください。

## 文書案内

### 利用者向け

- [文書案内](docs/INDEX.md)
- [学生ガイド](docs/STUDENT_GUIDE.md)
- [シナリオ解説](docs/SCENARIO_GUIDE.md)
- [物理量の読み方](docs/PHYSICAL_QUANTITIES.md)

### 教員向け

- [教員ガイド](docs/INSTRUCTOR_GUIDE.md)
- [講義・演習設計例](docs/LECTURE_IDEAS.md)

### 技術・開発者向け

- [数値手法](docs/NUMERICAL_METHODS.md)
- [科学的適用範囲](docs/SCIENTIFIC_SCOPE.md)
- [Architecture](docs/ARCHITECTURE.md)
- [検証資料](docs/VALIDATION.md)
- [ブラウザ検証](docs/BROWSER_VALIDATION.md)
- [参考文献](docs/REFERENCES.md)
- [Release checklist](docs/RELEASE_CHECKLIST.md)

## Citation

引用情報は `CITATION.cff` に収録しています。論文・教材・発表資料では、software title、version、repository URLに加え、使用したシナリオ、ソルバー、設定JSONを記録してください。

## License

MIT License。教育利用、改変、再配布が可能です。
