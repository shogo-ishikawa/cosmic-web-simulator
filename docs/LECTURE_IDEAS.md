# 計算科学基礎での演習案

## 1. 計算量と実メモリを測る

同じPlummer星団を用い、粒子数を128, 256, 512, 1024, 2048と変える。DirectとBarnes–Hutについて、開始前の推定ピークRAM、推定work/step、実測batch時間、現在メモリを記録する。

問い：Directのlog-log傾きは2へ近づくか。Barnes–Hutの方が速くなる粒子数は端末やWorker数で変わるか。理論計算量だけで実行時間を説明できるか。

## 2. Worker数とspeed-up

同一seed・同一粒子数でcompute Workerを1, 2, 4と変える。Direct、Barnes–Hut、SPHでbatch時間と推定ピークRAMを比較する。

問い：Worker数を2倍にしても必ず2倍速くならないのはなぜか。配列複製、tree構築、同期、メモリ帯域はどのように効くか。PMが現在1 Worker固定なのはなぜか。

## 3. 時間刻みと保存量

二体円軌道でtime stepを段階的に変え、相対エネルギー誤差、運動量、重心drift、軌道の閉じ方を比較する。

問い：見た目がほぼ同じでも保存量にはどの程度の差が出るか。誤差が単調に増える場合と振動する場合の違いは何か。

## 4. Softeningの役割

Plummer星団または銀河衝突でsofteningを変える。

問い：小さすぎるsofteningは時間刻みと二体緩和へ何をもたらすか。大きすぎるsofteningは中心構造をどう変えるか。collisionless粒子が実在の星そのものではないとき、softeningは何を表すか。

## 5. 2Dの二つの意味

同じ平面初期条件を、`3D Newton重力を平面拘束`と`真の2D Poisson`で計算する。

問い：距離に対する力の減衰が違うと、軌道・崩壊・外側粒子の振る舞いはどう変わるか。なぜ真の2D Poissonを3D宇宙論の高速版とは呼べないか。

## 6. Barnes–Hut opening angle

θを0.3, 0.5, 0.8, 1.2と変え、計算時間とDirect解との差を比較する。

問い：速度と精度のtrade-offをどのように決めるべきか。粒子分布が一様な場合と強くclusterした場合で誤差は変わるか。

## 7. Particle–Meshのmesh依存性

宇宙論的周期boxでPM meshを16³, 32³, 64³へ変更し、推定メモリ、batch時間、最大密度、RMS密度contrastを比較する。

問い：粒子数を固定してmeshだけ細かくすると何が改善し、何が改善しないか。PMメモリが3Dでmesh sizeの3乗に増えることを実測値から確認できるか。

## 8. 平均密度差し引き

一様格子を初期条件としてPMを実行し、力がほぼゼロになることを確認する。その後、一方向へ小さなsin波変位を与える設定と比較する。

問い：周期宇宙で一様密度そのものに重力をかけず、密度contrastをsourceとする必要があるのはなぜか。

## 9. 宇宙論presetとWDM

Planck 2018、WMAP7、Open、Closed、WDMを同じseedで比較する。

問い：背景膨張を変えることと初期power spectrumを変えることは同じか。低解像度boxで2 keV WDM差が見えにくい場合、どのscale・粒子数・meshが不足しているか。

注意：現在のICは有限Fourier modeの教材版であり、σ8規格化や2LPTを含まない。結果を観測量の定量比較へ使わない。

## 10. SPH kernelと近傍数

Sod shock tubeでhを変え、平均近傍粒子数、shock幅、振動、計算時間を比較する。

問い：hを大きくすることは単純に「精度を上げる」ことか。空間分解能とnoise低減のtrade-offを説明できるか。

## 11. 人工粘性

Sodまたはblast waveでα, βを変える。

問い：人工粘性が小さすぎる場合と大きすぎる場合に何が起きるか。物理粘性との違いは何か。

## 12. Kelvin–Helmholtz不安定性

seed、粒子数、h、Worker数を変え、渦の成長と計算時間を比較する。

問い：物理的不安定性と粒子配置由来のnoiseをどう区別するか。古典的density–entropy SPHで接触不連続が難しい理由は何か。

## 13. 2D SPHと3D SPH

同じ名称の初期条件を2Dと3Dで実行する。

問い：2Dの「密度」は何か。kernel規格化、近傍数、同等の線形分解能に必要な粒子数はどう変わるか。

## 14. Collisionlessとcollisional

同じPlummer星団をcollisionless/Barnes–Hutとcollisional/Directで比較し、softeningとadaptive timestepを変える。

問い：ここでいうcollisionalは「粒子が硬い球として接触する」という意味か。近接遭遇の定量計算にregularization、個別時間刻み、連星処理が必要なのはなぜか。

## 提出形式の例

- 設定JSON
- 診断CSV
- 代表時刻のPNG
- 資源preflightのスクリーンショット
- 300–500字の考察

共有URLを使えば、教員が同じseed・物理設定・Worker希望数を再現できます。搭載RAMの手入力値は端末固有なので共有されません。
