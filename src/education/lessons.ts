import {
  getDefaultMeshConfig,
  getDefaultNBodyConfig,
  getDefaultSphConfig,
} from '../core/config.js';
import type { SimulationConfig, VisualizationConfig } from '../core/types.js';

export interface LabQuestion {
  prompt: string;
  hint: string;
  answer: string;
}

export interface LabVariant {
  id: string;
  label: string;
  description: string;
  apply: (config: SimulationConfig) => SimulationConfig;
}

export interface GuidedLab {
  id: string;
  title: string;
  category: '重力N-body' | '宇宙論' | 'SPH' | 'Moving mesh';
  level: '入門' | '標準' | '発展';
  estimatedMinutes: number;
  objective: string;
  background: string[];
  observationChecklist: string[];
  procedure: string[];
  questions: LabQuestion[];
  createConfig: () => SimulationConfig;
  visualization?: Partial<VisualizationConfig>;
  variants: LabVariant[];
  limitations: string[];
}

function nbodyVariant(
  id: string,
  label: string,
  description: string,
  mutate: (config: ReturnType<typeof getDefaultNBodyConfig>) => void,
): LabVariant {
  return {
    id, label, description,
    apply: (input) => {
      if (input.engine !== 'nbody') return input;
      const copy = structuredClone(input);
      mutate(copy);
      return copy;
    },
  };
}

function sphVariant(
  id: string,
  label: string,
  description: string,
  mutate: (config: ReturnType<typeof getDefaultSphConfig>) => void,
): LabVariant {
  return {
    id, label, description,
    apply: (input) => {
      if (input.engine !== 'sph') return input;
      const copy = structuredClone(input);
      mutate(copy);
      return copy;
    },
  };
}

function meshVariant(
  id: string,
  label: string,
  description: string,
  mutate: (config: ReturnType<typeof getDefaultMeshConfig>) => void,
): LabVariant {
  return {
    id, label, description,
    apply: (input) => {
      if (input.engine !== 'mesh') return input;
      const copy = structuredClone(input);
      mutate(copy);
      return copy;
    },
  };
}

export const GUIDED_LABS: GuidedLab[] = [
  {
    id: 'orbit-integrators',
    title: '数値積分法と二体軌道',
    category: '重力N-body', level: '入門', estimatedMinutes: 25,
    objective: '同じ運動方程式でも、Euler法とleapfrog法で長時間の軌道・エネルギー誤差が異なることを確認する。',
    background: [
      '二体問題は解析解が知られているため、数値積分法を検証する基準問題になる。',
      'symplecticなleapfrogは位相空間構造を保ちやすく、エネルギー誤差が一方向に漂流しにくい。',
    ],
    observationChecklist: ['軌道が閉じるか', 'ΔE/|E0|の振幅と長期drift', '時間刻みを半分にしたときの変化'],
    procedure: [
      '既定のleapfrogで1周以上実行し、エネルギー誤差の履歴を記録する。',
      'Euler法へ切り替え、同じdtと初期条件で再実行する。',
      'それぞれでdtを1/2にし、誤差がどの程度減るか比較する。',
    ],
    questions: [
      { prompt: 'Euler法では軌道半径と全エネルギーがどのように変化したか。', hint: '誤差が正負に振動するか、一方向に蓄積するかを見る。', answer: '前進Eulerは一般にエネルギー誤差が系統的に蓄積し、軌道が螺旋状にずれやすい。leapfrogは誤差が有界に振動しやすい。' },
      { prompt: 'dtを半分にしたとき、結果がほとんど変わらなければ何を意味するか。', hint: '解像度を上げた解同士の一致を考える。', answer: 'その観測量について時間刻み収束に近づいていることを示す。ただし空間softeningなど他の誤差は別に検証する必要がある。' },
    ],
    createConfig: () => getDefaultNBodyConfig('two-body', 2),
    visualization: { viewMode: 'xy', colorChannel: 'type', backgroundTrail: 0.82 },
    variants: [
      nbodyVariant('leapfrog', 'Leapfrog KDK', '基準となるsymplectic積分。', (c) => { c.integrator = 'leapfrog-kdk'; }),
      nbodyVariant('euler', 'Forward Euler', '一次精度の比較対象。', (c) => { c.integrator = 'euler'; c.adaptiveTimeStep = false; }),
      nbodyVariant('small-dt', 'dtを1/2', '時間分解能を上げる。', (c) => { c.timeStep *= 0.5; }),
    ],
    limitations: ['softeningを含むため厳密な点質量Kepler問題とはわずかに異なる。'],
  },
  {
    id: 'gravity-solvers',
    title: 'Direct法とBarnes–Hut法',
    category: '重力N-body', level: '標準', estimatedMinutes: 30,
    objective: '計算量と近似精度のtrade-offを、星団の計算時間・保存量・構造から比較する。',
    background: ['Direct法は全pairを足し上げるO(N²)法、Barnes–Hut法は遠方粒子群をtree nodeとして近似するO(N log N)法である。'],
    observationChecklist: ['batch計算時間', 'opening angle θ', 'ΔE/|E0|', '大域構造が一致するか'],
    procedure: ['N=512でDirect法を短時間実行する。', '同じseedでBarnes–Hutへ切り替える。', 'θ=0.4, 0.7, 1.1を比較する。'],
    questions: [
      { prompt: 'θを大きくすると計算速度と力の精度はどう変化するか。', hint: 'より多くのnodeを一括近似する。', answer: '一般に高速になる一方、遠方群の多重極近似が粗くなり力誤差が増える。' },
      { prompt: 'Nを増やしたときDirect法が急に重くなる理由を説明せよ。', hint: 'pair数 N(N-1)/2。', answer: '相互作用pair数が約N²/2で増えるため、粒子数2倍で演算量は約4倍になる。' },
    ],
    createConfig: () => ({ ...getDefaultNBodyConfig('plummer', 3), particleCount: 512, endTime: 2 }),
    visualization: { colorChannel: 'speed' },
    variants: [
      nbodyVariant('direct', 'Direct', '全pairを計算。', (c) => { c.solver = 'direct'; c.computeWorkers = 0; }),
      nbodyVariant('bh-accurate', 'BH θ=0.4', '精度寄り。', (c) => { c.solver = 'barnes-hut'; c.openingAngle = 0.4; }),
      nbodyVariant('bh-fast', 'BH θ=1.1', '速度寄り。', (c) => { c.solver = 'barnes-hut'; c.openingAngle = 1.1; }),
    ],
    limitations: ['ブラウザのJIT・端末・Worker schedulingによりwall-clock比較にはばらつきがある。'],
  },
  {
    id: 'cold-collapse',
    title: 'Cold collapseとviolent relaxation',
    category: '重力N-body', level: '標準', estimatedMinutes: 30,
    objective: '重力優勢の粒子系が収縮し、位相混合を経て準平衡へ向かう過程を診断量と投影密度で読む。',
    background: ['virial ratio 2K/|U|が小さい系は圧力・速度分散による支持が弱く、急速に収縮する。'],
    observationChecklist: ['半質量半径', 'virial ratio', '最大密度', '収縮後の再膨張'],
    procedure: ['投影密度+粒子表示にする。', '既定のcold条件を実行する。', '初期virial ratioを0.08から1へ変えて比較する。'],
    questions: [
      { prompt: '最小半質量半径の時刻とvirial ratioの変化にはどのような関係があるか。', hint: '重力ポテンシャルエネルギーが運動エネルギーへ変換される。', answer: '収縮に伴って速度分散とKが増え、最深収縮付近でvirial ratioが大きくなり、その後の再膨張・混合を経て平衡値付近へ向かう。' },
    ],
    createConfig: () => getDefaultNBodyConfig('cold-collapse', 3),
    visualization: { displayMode: 'hybrid', colorChannel: 'speed' },
    variants: [
      nbodyVariant('cold', 'Cold: Q=0.08', '重力優勢。', (c) => { c.targetVirialRatio = 0.08; }),
      nbodyVariant('warm', 'Warm: Q=1.0', 'virial平衡に近い。', (c) => { c.targetVirialRatio = 1; }),
    ],
    limitations: ['collisionless macro-particle modelで、恒星衝突や連星正則化は含まない。'],
  },
  {
    id: 'galaxy-encounter',
    title: '銀河衝突と潮汐相互作用',
    category: '重力N-body', level: '入門', estimatedMinutes: 25,
    objective: '二つの回転円盤が近点を通過し、星粒子が接触せずに潮汐尾を形成することを理解する。',
    background: ['銀河衝突におけるcollisionlessとは、個々の星同士の物理接触が支配的でないという意味である。'],
    observationChecklist: ['中心核間距離', '最小核間距離', '潮汐尾', '成分ラベルの混合'],
    procedure: ['成分ラベルで二銀河を区別して実行する。', '近点前・近点・近点後の画像を保存する。', '速度色へ切り替えて高速化された粒子を探す。'],
    questions: [
      { prompt: '円盤が重なっても星粒子が合体しないのはなぜか。', hint: '粒子は硬い球ではない。', answer: '星粒子は多数の星を表すcollisionless macro-particleで、重力だけで相互作用し、接触判定を行わないためである。' },
      { prompt: '潮汐尾はどのような粒子に生じやすいか。', hint: '銀河中心への束縛が弱い領域。', answer: '一般に外縁の弱く束縛された円盤粒子が相手銀河の潮汐力で引き出されやすい。' },
    ],
    createConfig: () => getDefaultNBodyConfig('galaxy-encounter', 3),
    visualization: { colorChannel: 'type', backgroundTrail: 0.45 },
    variants: [nbodyVariant('standard', '標準近接軌道', '最初の近点と潮汐変形を見る。', () => undefined)],
    limitations: ['live dark-matter halo、gas、star formation、feedbackを含まないため、現実の最終合体時間を予測しない。'],
  },
  {
    id: 'planetesimal-growth',
    title: '微惑星の衝突合体',
    category: '重力N-body', level: '標準', estimatedMinutes: 30,
    objective: '重力散乱と完全非弾性合体により、粒子数が減少し質量分布が広がる過程を追う。',
    background: ['合体時には質量と線形運動量を保存するが、運動エネルギーは散逸する。'],
    observationChecklist: ['粒子数', '最大質量割合', '質量カラーバー', '全運動量とエネルギー'],
    procedure: ['質量色で2基準軌道実行する。', 'collision radiusを半分・2倍にする。', '同じseedで最終粒子数を比較する。'],
    questions: [
      { prompt: 'collision radiusを大きくすると成長速度が上がる理由は何か。', hint: '合体判定の幾何学的断面積。', answer: '接近時に合体と判定される有効断面積が増え、衝突頻度が上がるため。ただし現実の重力集束・破砕を簡略化している。' },
    ],
    createConfig: () => getDefaultNBodyConfig('planetesimal-ring', 2),
    visualization: { viewMode: 'xy', colorChannel: 'mass', backgroundTrail: 0.25 },
    variants: [
      nbodyVariant('small-radius', '半径×0.5', '衝突断面積を小さくする。', (c) => { c.collisionRadius *= 0.5; }),
      nbodyVariant('large-radius', '半径×2', '衝突断面積を大きくする。', (c) => { c.collisionRadius *= 2; }),
    ],
    limitations: ['破砕、材料強度、gas drag、連続的size distributionは含まない。'],
  },
  {
    id: 'cosmic-growth',
    title: '宇宙膨張とcosmic web形成',
    category: '宇宙論', level: '標準', estimatedMinutes: 35,
    objective: 'Gaussian初期密度揺らぎから、周期Particle–Mesh重力でvoid・filament・nodeが形成される様子を追う。',
    background: ['粒子は暗黒物質素粒子そのものではなく、6次元phase-space sheetを離散化するequal-mass macro-particleである。'],
    observationChecklist: ['RMS δ', '最大ρ/ρbar', 'scale factor/redshift', '投影密度のfilament'],
    procedure: ['z=49の初期状態を画像保存する。', 'z=0まで実行し、投影密度と粒子表示を比較する。', 'σ8振幅scaleを0.7と1.3に変える。'],
    questions: [
      { prompt: '高密度部がより高密度になり、低密度部がvoidになる理由を説明せよ。', hint: '重力不安定性と物質流出。', answer: '初期過密部は周囲を引き付けて成長し、物質が流出した低密度部はさらに希薄になるため、密度contrastが非線形に増大する。' },
      { prompt: '投影密度と各粒子のmesh補間密度は同じ量か。', hint: '画面binの積分量と3D局所密度。', answer: '異なる。投影密度は視線方向に重ねた画面上のsurface density、粒子色のρ/ρbarは3D PM mesh密度を粒子位置へ補間した値である。' },
    ],
    createConfig: () => getDefaultNBodyConfig('cosmology', 3),
    visualization: { viewMode: 'xy', displayMode: 'hybrid', colorChannel: 'density', pointSize: 1.2 },
    variants: [
      nbodyVariant('low-sigma8', '振幅×0.7', '構造形成を遅らせる。', (c) => { c.powerSpectrumAmplitudeScale = 0.7; }),
      nbodyVariant('fiducial', 'Planck18基準', 'σ8 scale=1。', (c) => { c.powerSpectrumAmplitudeScale = 1; }),
      nbodyVariant('high-sigma8', '振幅×1.3', '早い非線形成長。', (c) => { c.powerSpectrumAmplitudeScale = 1.3; }),
    ],
    limitations: ['1LPT、smooth transfer approximation、PM-onlyの教育用計算で、精密power spectrum予測には使わない。'],
  },
  {
    id: 'cdm-wdm',
    title: 'CDMとWDMを同じ位相で比較',
    category: '宇宙論', level: '発展', estimatedMinutes: 40,
    objective: '同じseed・box・粒子数を保ち、小スケールpower suppressionだけを変えて差を読む。',
    background: ['異なるseed同士を比較するとcosmic varianceと物理差を区別しにくい。比較実験では制御変数を固定する。'],
    observationChecklist: ['小規模clump', 'filamentの滑らかさ', 'RMS δ', '分解能とWDM cutoffの関係'],
    procedure: ['Planck CDMを実行して画像と診断CSVを保存する。', 'seedを変えずWDM 2 keV presetへ切り替える。', 'n=32とn=48で差の見え方を比べる。'],
    questions: [
      { prompt: '低解像度でCDMとWDMの差が見えない場合、物理差がないと言えるか。', hint: 'Nyquist scaleとforce resolution。', answer: '言えない。cutoff scaleを粒子・mesh分解能が解像していなければ、差は数値的に表現できない。' },
    ],
    createConfig: () => getDefaultNBodyConfig('cosmology', 3),
    visualization: { viewMode: 'xy', displayMode: 'density', colorChannel: 'density' },
    variants: [
      nbodyVariant('cdm', 'CDM / Planck18', '基準CDM。', (c) => { c.cosmology.preset = 'planck18'; c.cosmology.warmDarkMatterMassKeV = null; }),
      nbodyVariant('wdm', 'WDM 2 keV', '小スケール初期powerを抑制。', (c) => { c.cosmology.preset = 'wdm-2kev'; c.cosmology.warmDarkMatterMassKeV = 2; }),
      nbodyVariant('n48', '48³ particles', '任意n³と64³ PM meshの例。', (c) => { c.cosmologyParticlesPerAxis = 48; c.pmGridPolicy = 'resolution'; c.pmGridMode = 'auto'; }),
    ],
    limitations: ['thermal velocity、spurious halo解析、halo finderを含まない。'],
  },
  {
    id: 'sod-sph',
    title: 'SPHで衝撃波を解く',
    category: 'SPH', level: '入門', estimatedMinutes: 25,
    objective: '圧力差から希薄波・接触不連続・shockが生じ、人工粘性がshock捕獲に必要なことを理解する。',
    background: ['SPHは粒子に流体量を持たせ、kernel近傍和で密度と圧力勾配を評価する。'],
    observationChecklist: ['密度・圧力・Mach数', 'shock幅', '人工粘性α', '質量保存'],
    procedure: ['密度色で実行する。', '圧力・Mach数へ切り替える。', '人工粘性α=0と1を比較する。'],
    questions: [
      { prompt: '人工粘性を0にするとshock付近で何が起こるか。', hint: '不連続を粒子法で滑らかに散逸させる機構。', answer: 'shockを正しいentropy生成を伴って捕獲できず、粒子の相互貫入や振動が増えやすい。人工粘性は必要だが、滑らかな流れにも数値散逸を与える。' },
    ],
    createConfig: () => getDefaultSphConfig('sod-shock', 2),
    visualization: { viewMode: 'xy', colorChannel: 'density', showVelocityVectors: true },
    variants: [
      sphVariant('viscous', 'α=1', '標準人工粘性。', (c) => { c.viscosityAlpha = 1; c.viscosityBeta = 2; }),
      sphVariant('no-viscosity', 'α=β=0', '非推奨の比較実験。', (c) => { c.viscosityAlpha = 0; c.viscosityBeta = 0; }),
    ],
    limitations: ['厳密Riemann解との自動L1誤差比較は未実装。'],
  },
  {
    id: 'fluid-instabilities',
    title: '界面不安定性と混合',
    category: 'SPH', level: '標準', estimatedMinutes: 35,
    objective: 'Kelvin–HelmholtzとRayleigh–Taylorの駆動機構を、速度・密度・発散・tracerから区別する。',
    background: ['KHは速度剪断、RTは重力方向に対する密度逆転で成長する。標準SPHは密度不連続面の混合を抑えやすい。'],
    observationChecklist: ['渦/fingerの成長', '初期成分labelの巻き込み', '∇·v', '解像度依存性'],
    procedure: ['KHを成分ラベルと速度ベクトルで実行する。', 'RTへ切り替え、密度と発散を観察する。', '粒子数を増やして構造の再現性を確認する。'],
    questions: [
      { prompt: '速さ|v|だけでは流れの方向を判断できないのはなぜか。', hint: 'scalarとvector。', answer: '|v|は方向情報を捨てたscalarで、内向き・外向きや時計回り・反時計回りを区別できない。速度ベクトルや符号付き成分が必要である。' },
    ],
    createConfig: () => getDefaultSphConfig('kelvin-helmholtz', 2),
    visualization: { viewMode: 'xy', colorChannel: 'type', showVelocityVectors: true },
    variants: [
      sphVariant('kh', 'Kelvin–Helmholtz', '速度剪断。', (c) => Object.assign(c, getDefaultSphConfig('kelvin-helmholtz', 2))),
      sphVariant('rt', 'Rayleigh–Taylor', '重力下の密度逆転。', (c) => Object.assign(c, getDefaultSphConfig('rayleigh-taylor', 2))),
    ],
    limitations: ['surface-tension errorを軽減するmodern SPH formulationやconductivityは未実装。'],
  },
  {
    id: 'jeans-cloud',
    title: 'ガス雲の圧力支持とJeans崩壊',
    category: 'SPH', level: '標準', estimatedMinutes: 35,
    objective: '同じ質量・半径でもvirial parameterにより、振動する雲と中心崩壊する雲が分かれることを観察する。',
    background: ['重力、熱圧力、乱流・回転支持の競合を、自由落下時間と半質量半径で定量化する。'],
    observationChecklist: ['t/tff', 'R50/R50,0', '内向き粒子割合', '最大密度', 'radial velocity'],
    procedure: ['安定雲をradial velocity色で実行する。', 'Jeans不安定雲へ切り替える。', '投影密度+粒子、速度ベクトル、R50を同時に読む。'],
    questions: [
      { prompt: '最大密度だけでなくR50も見る必要があるのはなぜか。', hint: '局所中心集中と大域収縮。', answer: '最大密度は少数粒子・kernel noiseにも敏感だが、R50は全質量の半分を含む大域的なサイズを表す。両者を併用すると局所clumpと全体収縮を区別できる。' },
      { prompt: '発散∇·v<0は何を意味するか。', hint: '流体要素の体積変化。', answer: '局所的な収束流、すなわち圧縮傾向を表す。正なら膨張傾向である。' },
    ],
    createConfig: () => getDefaultSphConfig('jeans-collapse', 3),
    visualization: { viewMode: 'xy', displayMode: 'hybrid', colorChannel: 'radialVelocity', showVelocityVectors: true },
    variants: [
      sphVariant('stable', '支持された雲 αvir=2', '大崩壊を避ける。', (c) => Object.assign(c, getDefaultSphConfig('stable-cloud', 3))),
      sphVariant('unstable', 'Jeans不安定 αvir=0.35', '急速な中心収縮。', (c) => Object.assign(c, getDefaultSphConfig('jeans-collapse', 3))),
      sphVariant('rotating', '回転雲', '角運動量による扁平化。', (c) => Object.assign(c, getDefaultSphConfig('rotating-cloud', 3))),
    ],
    limitations: ['sink particle、adaptive gravitational softening、radiative transferを含まず、protostar形成後までは追わない。'],
  },
  {
    id: 'gas-disks',
    title: 'Keplerian円盤と自己重力円盤',
    category: 'SPH', level: '発展', estimatedMinutes: 40,
    objective: '差動回転をtracer sectorと速度ベクトルで可視化し、自己重力・冷却による非軸対称構造との違いを調べる。',
    background: ['軸対称な点群だけでは回転が見えにくい。初期方位を保存するpassive labelにより、material motionを追跡できる。'],
    observationChecklist: ['基準軌道数', 'tracer sectorのshear', 'radial velocity', 'Q target', 'spiral/clump'],
    procedure: ['Keplerian円盤を成分ラベルで実行する。', 'radial velocityへ切り替えて数値的な内外流を確認する。', '自己重力円盤でQ targetとcooling timeを変える。'],
    questions: [
      { prompt: '内側のtracerが外側より先に進む理由は何か。', hint: 'Keplerian angular frequency。', answer: '点質量重力ではΩ∝r^-3/2で、内側ほど角速度が大きいため差動回転によるshearが生じる。' },
      { prompt: 'clumpが見えたら直ちに星形成と解釈できるか。', hint: 'Jeans分解能、cooling、sink。', answer: 'できない。数値fragmentationでないこと、Jeans質量を十分解像すること、冷却・sink条件などを検証する必要がある。' },
    ],
    createConfig: () => getDefaultSphConfig('keplerian-disk', 2),
    visualization: { viewMode: 'xy', colorChannel: 'type', showVelocityVectors: true },
    variants: [
      sphVariant('kepler', 'Keplerian disk', '中心質量支配。', (c) => Object.assign(c, getDefaultSphConfig('keplerian-disk', 2))),
      sphVariant('selfgrav', 'Self-gravitating Q≈1.15', '自己重力と冷却を有効化。', (c) => Object.assign(c, getDefaultSphConfig('self-gravitating-disk', 2))),
      sphVariant('stable-q', 'Self-grav Q=2', '熱支持を強くする。', (c) => { Object.assign(c, getDefaultSphConfig('self-gravitating-disk', 2)); c.diskQTarget = 2; c.coolingTime = 0; }),
    ],
    limitations: ['磁場、粘性disk理論、放射冷却、central sink accretionは含まない。'],
  },
  {
    id: 'supernova',
    title: '超新星残骸とcompact remnant',
    category: 'SPH', level: '標準', estimatedMinutes: 40,
    objective: '中心天体判定のtoy prescriptionと、ejecta/星間媒質の流体膨張を区別して扱う。',
    background: [
      '初期質量だけから中性子星/ブラックホールを一意に決める研究級計算ではない。選択した教育用処方がejecta・fallback・remnant massを与える。',
      'SPH部分は爆発後の残骸膨張を計算し、core bounce、neutrino transport、核反応、一般相対論を解かない。',
    ],
    observationChecklist: ['remnant type/mass', 'ejecta mass', 'shock半径', '最大Mach数', '密度・圧力・温度'],
    procedure: ['15 Msun, 1 Betheで実行する。', '25 Msunへ変更し二つのremnant prescriptionを比べる。', 'ambient densityを0.1, 1, 10へ変えてshock半径を比較する。'],
    questions: [
      { prompt: '中心天体の種類がSPH計算から自動的に導かれたわけではないのはなぜか。', hint: '解いている物理と初期条件を区別する。', answer: 'このSPHは低密度のejectaと周囲媒質の流体力学を解く一方、高密度核物質・neutrino輸送・GRを含まないため、remnantは外部の教育用処方から与える。' },
      { prompt: '周囲密度を高くするとshockは同時刻でどうなると予想されるか。', hint: '掃き集める質量。', answer: 'より多くの周囲質量を掃き集めるため減速が強くなり、一般に同時刻のshock半径は小さくなる。' },
    ],
    createConfig: () => getDefaultSphConfig('supernova-remnant', 2),
    visualization: { viewMode: 'xy', displayMode: 'hybrid', colorChannel: 'mach', showVelocityVectors: true },
    variants: [
      sphVariant('m15', '15 Msun / islands', '代表的なNS例。', (c) => { c.progenitorMassSolar = 15; c.remnantPrescription = 'illustrative-islands'; }),
      sphVariant('m25-island', '25 Msun / islands', '非単調toy sequence。', (c) => { c.progenitorMassSolar = 25; c.remnantPrescription = 'illustrative-islands'; }),
      sphVariant('m25-rapid', '25 Msun / rapid fallback', '単純化したfallback処方。', (c) => { c.progenitorMassSolar = 25; c.remnantPrescription = 'rapid-fallback-toy'; }),
    ],
    limitations: ['爆発成功/失敗やremnant質量は教育用近似であり、個別恒星の予測に使用しない。'],
  },
  {
    id: 'dam-break',
    title: '液体SPH：ダム崩壊',
    category: 'SPH', level: '入門', estimatedMinutes: 25,
    objective: '天体用ideal-gas SPHと、弱圧縮性液体用Tait EOS・壁境界の違いを理解する。',
    background: ['液体を「低温の理想気体」とするのではなく、基準密度からの小さな圧縮に大きな圧力が応答する状態方程式を使う。'],
    observationChecklist: ['free surface', 'front位置', '最高到達高さ', 'density fluctuation', '壁反射'],
    procedure: ['密度色と速度ベクトルで実行する。', 'liquid sound speedを下げ、圧縮性が増える様子を見る。', '粒子数を変え、front位置の収束性を考える。'],
    questions: [
      { prompt: 'sound speedを高くするほど時間刻みが小さくなる理由は何か。', hint: 'CFL条件。', answer: '情報伝播速度が高いほど、1 step中にsignalがkernel長を越えないようdtを小さくする必要があるため。' },
    ],
    createConfig: () => getDefaultSphConfig('dam-break', 2),
    visualization: { viewMode: 'xy', colorChannel: 'density', showVelocityVectors: true },
    variants: [
      sphVariant('stiff', 'c0=12', '弱圧縮性を保ちやすい。', (c) => { c.liquidSoundSpeed = 12; }),
      sphVariant('soft', 'c0=5', '圧縮性が目立つ比較。', (c) => { c.liquidSoundSpeed = 5; }),
    ],
    limitations: ['定性的free-surface demoで、工学的dam-break benchmarkの精密圧力荷重を保証しない。'],
  },
  {
    id: 'cloud-crushing',
    title: '高速風によるガス雲破壊',
    category: 'SPH', level: '発展', estimatedMinutes: 35,
    objective: 'shock、ram pressure、shear、混合が同時に作用する天体流体問題をtracerと密度で追う。',
    background: ['高密度雲が低密度のsupersonic windにさらされ、圧縮・加速・剥離される。CGMや超新星ejecta clumpに関連する。'],
    observationChecklist: ['dense-cloud survival', 'bow shock', 'tracer混合', 'Mach数', '下流tail'],
    procedure: ['成分ラベルで雲materialを追う。', 'Mach数色へ切り替えてshockを探す。', '粒子数・人工粘性を変え、雲の寿命がどれほど変わるか確認する。'],
    questions: [
      { prompt: '同じ方程式でも数値手法により混合速度が異なり得るのはなぜか。', hint: '界面表現、数値拡散、surface-tension error。', answer: '離散化が接触不連続・剪断・mass fluxを異なる形で表現し、数値拡散や界面誤差が不安定性の成長を変えるため。' },
    ],
    createConfig: () => getDefaultSphConfig('cloud-crushing', 2),
    visualization: { viewMode: 'xy', displayMode: 'hybrid', colorChannel: 'type', showVelocityVectors: true },
    variants: [sphVariant('standard', '標準cloud crushing', '密度contrastを固定した教育用設定。', () => undefined)],
    limitations: ['thermal conduction、radiative cooling、magnetic fieldを含まない。'],
  },
  {
    id: 'ale-contact',
    title: '固定meshとmoving meshの移流誤差',
    category: 'Moving mesh', level: '標準', estimatedMinutes: 30,
    objective: '同じHLLC有限体積fluxを使い、meshを流れに追随させることで接触面の数値拡散がどう変わるか比較する。',
    background: ['これは1次元ALE moving meshであり、2D/3D Voronoi moving-mesh codeそのものではない。保存量とmoving face fluxの概念を明瞭に示す教材である。'],
    observationChecklist: ['cell境界の移動', 'contact numerical width', '質量・エネルギー保存', 'bulk velocityに対する誤差'],
    procedure: ['固定meshでadvected contactを実行し、接触面の幅を記録する。', '同じcell数・初期条件でmoving meshへ切り替える。', 'cell数128と512を比較する。'],
    questions: [
      { prompt: 'moving meshで接触面が鋭く保たれやすい理由は何か。', hint: 'faceを横切る相対流速。', answer: 'mesh faceがbulk flowに追随するとfaceに対する相対流速が小さくなり、cell間を何度も横切る移流に伴う数値拡散が減るため。' },
      { prompt: 'moving meshでもshockを完全に無幅で表現できるか。', hint: '有限体積・Riemann solver・一次精度。', answer: 'できない。shockはentropy条件を満たす数cell幅の数値構造として捕獲され、再構成次数やlimiter、Riemann solverで幅が変わる。' },
    ],
    createConfig: () => getDefaultMeshConfig('advected-contact'),
    visualization: { displayMode: 'cells', colorChannel: 'density', showBox: false, showAxes: false },
    variants: [
      meshVariant('fixed', 'Fixed mesh', 'Eulerian grid。', (c) => { c.meshMotion = 'fixed'; }),
      meshVariant('moving', 'Moving mesh', 'Lagrangian-like ALE。', (c) => { c.meshMotion = 'moving'; }),
      meshVariant('high-res', '512 cells', '空間分解能を2倍。', (c) => { c.cellCount = 512; c.particleCount = 512; }),
    ],
    limitations: ['一次精度HLLC、1D、固定接続のALE meshであり、Voronoi topology changeや高次MUSCLを含まない。'],
  },
  {
    id: 'method-shock',
    title: 'SPHとfinite-volume法のshock比較',
    category: 'Moving mesh', level: '発展', estimatedMinutes: 45,
    objective: 'Sod shock tubeをSPHとALE finite-volumeで解き、表現要素、shock/contact幅、保存則、解像度の意味を比較する。',
    background: ['SPHは移動する粒子とkernel近傍和、finite-volumeはcell平均保存量とface fluxで同じEuler方程式を離散化する。'],
    observationChecklist: ['粒子 vs cell', 'density/pressure profile', 'contact幅', 'mass/energy error', '計算時間'],
    procedure: ['SPH Sodを実行し画像・CSVを保存する。', 'moving-mesh Sodを同程度の要素数で実行する。', '何が物理差で、何が離散化・解像度差か分類する。'],
    questions: [
      { prompt: '二つの結果が異なったとき、どちらかが必ず間違いと言えるか。', hint: '収束解と検証。', answer: '直ちには言えない。解像度を上げ、保存量・解析解・収束率を比較し、両者が同じ連続解へ近づくか検証する必要がある。' },
    ],
    createConfig: () => getDefaultMeshConfig('sod-shock'),
    visualization: { displayMode: 'cells', colorChannel: 'density', showBox: false, showAxes: false },
    variants: [
      meshVariant('fixed', 'Fixed FV', '固定cell。', (c) => { c.meshMotion = 'fixed'; }),
      meshVariant('moving', 'Moving FV', '移動cell。', (c) => { c.meshMotion = 'moving'; }),
      {
        id: 'sph', label: 'SPH版へ切替', description: '同じ名称のSPH検証問題を開く。',
        apply: () => getDefaultSphConfig('sod-shock', 2),
      },
    ],
    limitations: ['直接のprofile重ね描き・解析解L1 errorは次段階の拡張項目。'],
  },
];

export function findGuidedLab(id: string): GuidedLab {
  return GUIDED_LABS.find((lab) => lab.id === id) ?? GUIDED_LABS[0]!;
}
