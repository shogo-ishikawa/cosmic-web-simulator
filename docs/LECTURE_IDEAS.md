# 計算科学基礎での演習案

Cosmic Web Simulatorは、粒子が動く様子を見るだけでなく、設定・計算資源・数値解法・物理量・保存量を関連づけるための教材として使う。

## 1. `n³`と計算資源

宇宙論モードで `n=8,16,32,64` を選び、総粒子数、PM cell数、開始前の推定peak RAM、1 batchの計算時間を記録する。

問い：1軸を2倍にすると粒子数とmesh数は何倍になるか。なぜ3Dでは「少し解像度を上げる」だけでも急激に重くなるか。

## 2. 粒子数とPM meshを分ける

同じ `n³` particle loadでmeshを変更する。自動設定 `Nmesh=n` と、手動で粗い／細かいmeshを比較する。

問い：meshを細かくすると何が改善し、何は改善しないか。粒子Nyquist scale、force resolution、memory、FFT costを区別できるか。

## 3. 宇宙論的構造形成

Planck 2018、`32³`、同じseedで `z=49`、中間時刻、`z=0`のPNGと診断CSVを保存する。

観察量：

- `RMS(delta)`
- maximum `rho/rhobar`
- density color bar
- filament、node、voidの形成

問い：各点は1暗黒物質粒子そのものか。密度色はparticle massか、phase-space densityか、PM configuration-space densityか。

## 4. CDMとWDM

同じseed、box、粒子数、meshでPlanck CDMとWDM presetを比較する。

問い：大スケールの位相を揃えたまま小スケールpowerを抑えると、初期場と後期構造はどう変わるか。このtoy implementationで定量的なWDM制限を論じてよいか。

## 5. 周期境界

box端付近の粒子を追い、反対側へwrapすることを確認する。

問い：画面に隣接boxを26個描かなくても周期境界を実装できるのはなぜか。力計算の周期性と表示の複製は別問題だと説明できるか。

## 6. 色・カラーバー・成分凡例

宇宙論で速度、質量、密度を切り替える。銀河衝突で成分ラベルを選ぶ。微惑星リングで質量を選ぶ。

問い：

- equal-mass cosmologyで質量色が一様なのはなぜか。
- galaxy A/Bの成分色は化学speciesか。
- 3–97 percentile clipにはどのような利点と注意点があるか。
- 点の大きさと質量を独立にした理由は何か。

## 7. 銀河の近点通過

銀河衝突を実行し、中心核間距離、最小距離、接近／離反状態、円盤の潮汐変形を記録する。

問い：collisionlessな銀河衝突で、粒子同士が互いにすり抜けるのはなぜか。「中心が接触した瞬間」で自動停止しない理由は何か。live haloやgasがないことは軌道減衰へどう影響しうるか。

## 8. 微惑星リングと完全非弾性合体

同じseedで合体半径や周回数を変え、最終粒子数、最大粒子質量、相対エネルギー変化を比較する。

問い：合体で質量と運動量は保存されるが、運動エネルギーが保存されないのはなぜか。終了条件を「全粒子が合体するまで」にしない利点は何か。

## 9. DirectとBarnes–Hut

同じPlummer星団を用い、粒子数を128, 256, 512, 1024, 2048と変える。開始前の推定peak RAM、推定work/step、実測batch時間、相対エネルギー誤差を記録する。

問い：理論計算量とbrowser上の実測が一致しない範囲があるのはなぜか。Worker起動、tree構築、memory copyの固定costを考えられるか。

## 10. 時間刻みと保存量

二体円軌道で `dt`を変え、軌道、`Delta E/|E0|`、`|P|`、`|L|`を比較する。

問い：アニメーションが円軌道に見えるだけで精度を判断できないのはなぜか。

## 11. 2D Newtonと真の2D Poisson

同じ平面初期条件を、平面拘束3D Newtonと真の2D logarithmic Poissonで比較する。

問い：2D表示と2D物理法則は同じ意味か。forceの距離依存性が違うと外側粒子の運動はどう変わるか。

## 12. SPH kernelと近傍数

Sod shock tubeでsmoothing lengthを変え、平均近傍粒子数、shock幅、振動、計算時間を比較する。

問い：smoothing lengthを大きくすることは単純に「精度を上げる」ことか。空間分解能とnoise低減のtrade-offを説明できるか。

## 13. 人工粘性

Sodまたはblast waveで人工粘性係数を変える。

問い：人工粘性が小さすぎる場合と大きすぎる場合に何が起きるか。物理粘性との違いは何か。

## 14. Kelvin–Helmholtz不安定性

seed、粒子数、smoothing length、Worker数を変え、渦の成長と計算時間を比較する。

問い：物理的不安定性と粒子配置由来のnoiseをどう区別するか。古典的density–entropy SPHで接触不連続が難しい理由は何か。

## 15. 2D SPHと3D SPH

同じ名称の初期条件を2Dと3Dで実行する。

問い：2Dの「密度」は何か。kernel規格化、近傍数、同等の線形分解能に必要な粒子数はどう変わるか。

## 提出形式の例

- 設定JSON
- 診断CSV
- 初期・中間・最終PNG
- 資源preflightのスクリーンショット
- カラーバーまたは成分凡例を含む図
- 300–500字の考察

共有URLを使えば、教員が同じseed・物理設定・Worker希望数を再現できる。搭載RAMの手入力値は端末固有なので共有されない。
