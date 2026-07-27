import type { CosmologyParameters, CosmologyPresetKey } from './types.js';

export interface NamedCosmologyPreset {
  key: CosmologyPresetKey;
  name: string;
  description: string;
  parameters: CosmologyParameters;
}

const PRESETS: Record<CosmologyPresetKey, NamedCosmologyPreset> = {
  planck18: {
    key: 'planck18',
    name: 'Planck 2018 ΛCDM',
    description: 'Planck 2018 base-ΛCDMの代表値。初期条件生成は教育用の有限モード近似です。',
    parameters: {
      preset: 'planck18',
      H0: 67.4,
      omegaM: 0.315,
      omegaB: 0.0493,
      omegaLambda: 0.685,
      omegaRadiation: 0,
      sigma8: 0.811,
      ns: 0.965,
      w0: -1,
      warmDarkMatterMassKeV: null,
    },
  },
  wmap7: {
    key: 'wmap7',
    name: 'WMAP 7-year ΛCDM',
    description: 'WMAP7時代の代表的な平坦ΛCDMパラメータ。',
    parameters: {
      preset: 'wmap7',
      H0: 70.4,
      omegaM: 0.272,
      omegaB: 0.0455,
      omegaLambda: 0.728,
      omegaRadiation: 0,
      sigma8: 0.81,
      ns: 0.967,
      w0: -1,
      warmDarkMatterMassKeV: null,
    },
  },
  'open-toy': {
    key: 'open-toy',
    name: 'Open universe（教材用）',
    description: 'Ωm=0.3, ΩΛ=0の開いた物質宇宙。観測ベストフィットではなく比較教材です。',
    parameters: {
      preset: 'open-toy',
      H0: 70,
      omegaM: 0.3,
      omegaB: 0.05,
      omegaLambda: 0,
      omegaRadiation: 0,
      sigma8: 0.8,
      ns: 0.96,
      w0: -1,
      warmDarkMatterMassKeV: null,
    },
  },
  'closed-toy': {
    key: 'closed-toy',
    name: 'Closed universe（教材用）',
    description: 'Ωm=1.3, ΩΛ=0の閉じた物質宇宙。観測ベストフィットではなく比較教材です。',
    parameters: {
      preset: 'closed-toy',
      H0: 70,
      omegaM: 1.3,
      omegaB: 0.05,
      omegaLambda: 0,
      omegaRadiation: 0,
      sigma8: 0.8,
      ns: 0.96,
      w0: -1,
      warmDarkMatterMassKeV: null,
    },
  },
  'wdm-2kev': {
    key: 'wdm-2kev',
    name: 'Planck 2018 + WDM 2 keV（教材用）',
    description: '背景膨張はPlanck 2018。WDMは初期パワーの小スケール抑制として入ります。',
    parameters: {
      preset: 'wdm-2kev',
      H0: 67.4,
      omegaM: 0.315,
      omegaB: 0.0493,
      omegaLambda: 0.685,
      omegaRadiation: 0,
      sigma8: 0.811,
      ns: 0.965,
      w0: -1,
      warmDarkMatterMassKeV: 2,
    },
  },
};

export function getCosmologyPreset(key: CosmologyPresetKey): NamedCosmologyPreset {
  const preset = PRESETS[key];
  return {
    ...preset,
    parameters: { ...preset.parameters },
  };
}

export function listCosmologyPresets(): NamedCosmologyPreset[] {
  return (Object.keys(PRESETS) as CosmologyPresetKey[]).map(getCosmologyPreset);
}

export function omegaCurvature(parameters: CosmologyParameters): number {
  return 1 - parameters.omegaM - parameters.omegaLambda - parameters.omegaRadiation;
}

export function expansionE(scaleFactor: number, parameters: CosmologyParameters): number {
  const a = Math.max(scaleFactor, 1e-6);
  const omegaK = omegaCurvature(parameters);
  const darkEnergy = parameters.omegaLambda * a ** (-3 * (1 + parameters.w0));
  const e2 =
    parameters.omegaRadiation / a ** 4 +
    parameters.omegaM / a ** 3 +
    omegaK / a ** 2 +
    darkEnergy;
  return Math.sqrt(Math.max(e2, 1e-12));
}

export function matterFractionAtScaleFactor(scaleFactor: number, parameters: CosmologyParameters): number {
  const e = expansionE(scaleFactor, parameters);
  return (parameters.omegaM / scaleFactor ** 3) / (e * e);
}

export function approximateGrowthRate(scaleFactor: number, parameters: CosmologyParameters): number {
  return matterFractionAtScaleFactor(scaleFactor, parameters) ** 0.55;
}

/**
 * Viel et al.-style thermal relic transfer suppression. k is in h Mpc^-1.
 * This is used only to shape the educational finite-mode initial conditions.
 */
export function warmDarkMatterTransfer(k: number, parameters: CosmologyParameters): number {
  const mass = parameters.warmDarkMatterMassKeV;
  if (mass === null || mass <= 0 || k <= 0) return 1;
  const h = parameters.H0 / 100;
  const omegaWdm = Math.max(parameters.omegaM - parameters.omegaB, 1e-6);
  const nu = 1.12;
  const alpha =
    0.049 *
    mass ** -1.11 *
    (omegaWdm / 0.25) ** 0.11 *
    (h / 0.7) ** 1.22;
  return (1 + (alpha * k) ** (2 * nu)) ** (-5 / nu);
}
