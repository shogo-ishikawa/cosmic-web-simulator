# 計算科学基礎での演習案

## 1. 計算量を実測する

同じPlummer星団を用い、Nを128, 256, 512, 1024, 2048と変える。DirectとBarnes–Hutのbatch計算時間をCSVへ出力し、log-logグラフを作る。

問い：Directの傾きは2へ近づくか。Barnes–Hutはどの粒子数から有利になるか。描画時間が律速となる領域はあるか。

## 2. 時間刻みと保存量

二体円軌道でtime stepを段階的に変え、相対エネルギー誤差と軌道の閉じ方を比較する。

問い：見た目がほぼ同じでも、保存量にはどの程度の差が出るか。

## 3. Softeningの役割

Plummer星団または銀河衝突でsofteningを変える。

問い：小さすぎるsofteningは何を引き起こすか。大きすぎるsofteningは中心構造をどう変えるか。collisionless粒子が実在の星そのものではない場合、softeningを入れる意味は何か。

## 4. 2Dの二つの意味

同じ平面初期条件を、`3D Newton重力を平面拘束`と`真の2D Poisson`で計算する。

問い：距離に対する力の減衰が違うと、軌道・崩壊・外側粒子の振る舞いはどう変わるか。なぜ真の2D Poissonを3D宇宙論の高速版と呼べないか。

## 5. Barnes–Hut opening angle

θを0.3, 0.5, 0.8, 1.2と変え、計算時間とDirect解との差を比較する。

問い：速度と精度のtrade-offをどのように決めるべきか。

## 6. SPH kernelと近傍数

Sod shock tubeでhを変え、平均近傍粒子数、shock幅、振動、計算時間を比較する。

問い：hを大きくすることは単純に「精度を上げる」ことか。

## 7. 人工粘性

Sodまたはblast waveでα, βを変える。

問い：人工粘性が小さすぎる場合と大きすぎる場合に何が起きるか。

## 8. Kelvin–Helmholtz不安定性

seed、粒子数、hを変え、渦の成長を比較する。

問い：物理的不安定性と粒子配置由来のnoiseをどのように区別できるか。

## 9. 2D SPHと3D SPH

同じ名称の初期条件を2Dと3Dで実行する。

問い：2Dの「密度」は何か。kernel規格化、近傍数、必要粒子数はどう変わるか。

## 10. 宇宙論presetとWDM

Planck 2018、WMAP7、Open、Closed、WDMを比較する。

問い：背景膨張を変えることと、初期power spectrumを変えることは同じか。低解像度boxで2 keV WDM差が見えにくい理由は何か。

## 11. Collisionlessとcollisional

同じPlummer星団をcollisionless/Barnes–Hutとcollisional/Directで比較し、softeningとadaptive timestepを変える。

問い：ここでいうcollisionalは「粒子が硬い球として接触する」という意味か。近接遭遇の定量計算にregularizationや個別時間刻みが必要なのはなぜか。

## 提出形式の例

- 設定JSON
- 診断CSV
- 代表時刻のPNG
- 300–500字の考察

URL共有機能を用いれば、教員が同じseedと設定を再現できます。
