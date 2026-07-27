# Cosmic Web Simulator v1.0.1

v1.0.1は、v1.0.0の数値エンジンを維持しつつ、教材UI、用語、宇宙論粒子数入力、巨大設定の安全性を整理した保守releaseです。

## 主要変更

### Guided Labの廃止とシナリオ解説への統合

独立したGuided Lab、固定設問、ヒント、模範解答を削除しました。シナリオ選択とLab選択が二重になり、実際の講義目的に合わない設問を利用者へ強制する構造だったためです。

代わりに、全24公開シナリオへ次を用意しました。

- 概要
- 基礎知識
- 使用する数値計算法
- 観察すべき画面・診断量
- 結果の読み方
- 適用限界
- キーワード

選択中のシミュレーションに合わせて画面下部へ自動表示し、同内容を `docs/SCENARIO_GUIDE.md` にbuild時生成します。

### 用語整理

- 公開シナリオ名を「宇宙論的重力多体系計算」へ変更しました。
- 分野や機能を指す日本語では「重力多体系計算」を使用します。
- 数値手法を指す文脈では「N-bodyシミュレーション」を使用します。
- 旧称「宇宙論的周期box」と不自然な「重力N-body」を現行UI・現行文書から除去しました。

### 宇宙論粒子格子

- 1軸あたりの粒子数を任意整数 `8 <= n <= 2048` で入力できます。
- 総粒子数は常に `N = n³` として表示・保存します。
- PM meshのSpeed / Balanced / Resolution / Manual選択は最大2048³ meshまで設定model上で扱います。
- 通常の端末で実行できることを保証する上限ではありません。開始前の資源評価が実行可能性を判定します。

`2048³`では位置配列の `3N` 要素とPM mesh配列が一般的な単一TypedArrayの32-bit index上限を超えるため、v1.0.1では入力と見積りを許可しつつ、初期条件生成前に解除不能なBLOCKEDとします。RAM警告を利用者が上書きしても、このbrowser representation limitは上書きできません。

## 数値エンジン

v1.0.0と同じ公開範囲を維持します。

- 9件の重力多体系計算 / Particle–Meshシナリオ
- 12件のSPH気体・弱圧縮性液体シナリオ
- 3件の1D HLLC-ALE fixed / moving meshシナリオ

宇宙論PM、SPH、ALE、Worker coordinatorの数値kernelに意図しない変更がないことを回帰試験で確認しています。

## 検証

- TypeScript application strict check: PASS
- TypeScript test strict check: PASS
- deterministic tests: 38 / 38 PASS
- clean production build: PASS
- scenario-guide generation: 24 / 24 scenarios
- static DOM / binding / ESM / Markdown-link contract: PASS
- obsolete Guided Lab UI absence: PASS
- `8 <= n <= 2048` sanitization: PASS
- `2048³` browser hard-block before allocation: PASS
- browser Worker initialization and one-batch execution for N-body / SPH / ALE: PASS
- desktop and 430 px responsive rendering: PASS
- browser console/page errors and failed requests in acceptance run: 0 / 0
- runtime dependency audit (`npm audit --omit=dev`): 0 vulnerabilities
- full development-dependency audit: registry endpoint returned HTTP 503; no zero-vulnerability claim made

## 科学的適用範囲

本releaseは大学教育、定性的比較、controlled numerical experiment向けです。precision cosmology、研究用halo statistics、恒星形成予測、core-collapse supernova予測、工学的流体設計には使用しないでください。
