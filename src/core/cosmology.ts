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
    description: 'Planck 2018 base-ΛCDMの代表値。初期条件はGaussian random fieldを1LPTで変位させます。',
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
 * This is used to shape the educational Gaussian-random-field initial conditions.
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

/**
 * Dimensionless linear growth factor D(a), normalized to D(1)=1.
 * The background is integrated with the standard linear-growth ODE in a.
 */
export function linearGrowthFactor(scaleFactor: number, parameters: CosmologyParameters): number {
  const target = Math.max(1e-4, Math.min(1, scaleFactor));

  const integrate = (end: number): number => {
    const start = 1e-4;
    if (end <= start) return end;
    const steps = Math.max(256, Math.ceil(1536 * (end - start)));
    const step = (end - start) / steps;
    let a = start;
    let growth = start;
    let derivative = 1;

    const rhs = (at: number, value: number, slope: number): [number, number] => {
      const safeA = Math.max(at, 1e-8);
      const omegaK = omegaCurvature(parameters);
      const darkExponent = -3 * (1 + parameters.w0);
      const darkEnergy = parameters.omegaLambda * safeA ** darkExponent;
      const e2 =
        parameters.omegaRadiation / safeA ** 4 +
        parameters.omegaM / safeA ** 3 +
        omegaK / safeA ** 2 +
        darkEnergy;
      const derivativeE2 =
        (-4 * parameters.omegaRadiation) / safeA ** 5 +
        (-3 * parameters.omegaM) / safeA ** 4 +
        (-2 * omegaK) / safeA ** 3 +
        (darkExponent * darkEnergy) / safeA;
      const dLogE = 0.5 * derivativeE2 / Math.max(e2, 1e-20);
      const source = (1.5 * parameters.omegaM * value) / (safeA ** 5 * Math.max(e2, 1e-20));
      return [slope, source - (3 / safeA + dLogE) * slope];
    };

    for (let index = 0; index < steps; index += 1) {
      const [k1Growth, k1Slope] = rhs(a, growth, derivative);
      const [k2Growth, k2Slope] = rhs(
        a + 0.5 * step,
        growth + 0.5 * step * k1Growth,
        derivative + 0.5 * step * k1Slope,
      );
      const [k3Growth, k3Slope] = rhs(
        a + 0.5 * step,
        growth + 0.5 * step * k2Growth,
        derivative + 0.5 * step * k2Slope,
      );
      const [k4Growth, k4Slope] = rhs(
        a + step,
        growth + step * k3Growth,
        derivative + step * k3Slope,
      );
      growth += (step / 6) * (k1Growth + 2 * k2Growth + 2 * k3Growth + k4Growth);
      derivative += (step / 6) * (k1Slope + 2 * k2Slope + 2 * k3Slope + k4Slope);
      a += step;
    }
    return growth;
  };

  const normalization = integrate(1);
  return integrate(target) / Math.max(normalization, 1e-20);
}

/** Eisenstein & Hu zero-baryon-style smooth CDM transfer shape. k is in h Mpc^-1. */
export function smoothMatterTransfer(k: number, parameters: CosmologyParameters): number {
  if (!(k > 0)) return 1;
  const h = Math.max(parameters.H0 / 100, 1e-6);
  const q = k / Math.max(parameters.omegaM * h, 1e-8);
  const logarithm = Math.log(2 * Math.E + 1.8 * q);
  const coefficient = 14.2 + 731 / (1 + 62.5 * q);
  const cdm = logarithm / (logarithm + coefficient * q * q);
  return cdm * warmDarkMatterTransfer(k, parameters);
}

/** Mean comoving matter density in code units when H0=1. */
export function meanMatterDensityCode(parameters: CosmologyParameters, gravityConstant: number): number {
  return (3 * parameters.omegaM) / (8 * Math.PI * Math.max(gravityConstant, 1e-20));
}

/** Equal-mass particle mass in the conventional (Msun/h) unit for a box measured in Mpc/h. */
export function cosmologicalParticleMassMsunH(
  boxSizeMpcH: number,
  particleCount: number,
  parameters: CosmologyParameters,
): number {
  const criticalDensity = 2.77536627e11; // (Msun/h) / (Mpc/h)^3
  return (criticalDensity * parameters.omegaM * boxSizeMpcH ** 3) / Math.max(1, particleCount);
}

export function sphericalTopHatWindow(argument: number): number {
  const x = Math.abs(argument);
  if (x < 1e-3) return 1 - x * x / 10;
  return (3 * (Math.sin(x) - x * Math.cos(x))) / (x ** 3);
}
