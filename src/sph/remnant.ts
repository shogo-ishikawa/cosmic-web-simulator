import type { CompactRemnantPrescription, FrameAnnotation } from '../core/types.js';

export interface CompactRemnantEstimate {
  kind: 'neutron-star' | 'black-hole';
  label: string;
  remnantMassSolar: number;
  ejectaMassSolar: number;
  fallbackFraction: number;
  outcomeExplanation: string;
  warning: string;
}

interface IslandPoint {
  mass: number;
  kind: CompactRemnantEstimate['kind'];
  remnant: number;
  fallback: number;
}

// This deliberately non-monotonic table is an educational illustration of
// "islands of explodability". It is not a fit to one particular stellar grid.
const ILLUSTRATIVE_ISLANDS: IslandPoint[] = [
  { mass: 9, kind: 'neutron-star', remnant: 1.25, fallback: 0.01 },
  { mass: 12, kind: 'neutron-star', remnant: 1.34, fallback: 0.02 },
  { mass: 15, kind: 'neutron-star', remnant: 1.46, fallback: 0.04 },
  { mass: 18, kind: 'black-hole', remnant: 3.8, fallback: 0.28 },
  { mass: 20, kind: 'neutron-star', remnant: 1.62, fallback: 0.08 },
  { mass: 22, kind: 'black-hole', remnant: 5.3, fallback: 0.38 },
  { mass: 25, kind: 'black-hole', remnant: 7.1, fallback: 0.50 },
  { mass: 28, kind: 'neutron-star', remnant: 1.86, fallback: 0.12 },
  { mass: 32, kind: 'black-hole', remnant: 9.5, fallback: 0.58 },
  { mass: 40, kind: 'black-hole', remnant: 14.2, fallback: 0.72 },
  { mass: 60, kind: 'black-hole', remnant: 24, fallback: 0.82 },
];

function nearestIslandPoint(mass: number): IslandPoint {
  return ILLUSTRATIVE_ISLANDS.reduce((best, candidate) =>
    Math.abs(candidate.mass - mass) < Math.abs(best.mass - mass) ? candidate : best,
  ILLUSTRATIVE_ISLANDS[0]!);
}

export function estimateCompactRemnant(
  progenitorMassSolar: number,
  explosionEnergyBethe: number,
  prescription: CompactRemnantPrescription,
): CompactRemnantEstimate {
  const mass = Math.max(8, Math.min(60, progenitorMassSolar));
  const energy = Math.max(0.05, explosionEnergyBethe);
  let kind: CompactRemnantEstimate['kind'];
  let remnantMassSolar: number;
  let fallbackFraction: number;
  let explanation: string;

  if (prescription === 'illustrative-islands') {
    const point = nearestIslandPoint(mass);
    // More energetic explosions reduce fallback, but do not erase the table's
    // deliberately non-monotonic outcome map.
    fallbackFraction = Math.max(0, Math.min(0.95, point.fallback * Math.sqrt(1 / energy)));
    remnantMassSolar = point.kind === 'neutron-star'
      ? Math.min(2.25, point.remnant + 0.25 * fallbackFraction)
      : Math.max(2.6, point.remnant * (0.82 + 0.36 * fallbackFraction));
    kind = remnantMassSolar > 2.3 || point.kind === 'black-hole' ? 'black-hole' : 'neutron-star';
    explanation = `最も近い離散progenitor model（${point.mass} M☉）を使用。初期質量だけで結末が単調に決まらないことを示す教材用modelです。`;
  } else {
    const coreMass = 1.25 + 0.045 * Math.max(0, mass - 8);
    fallbackFraction = Math.max(0, Math.min(0.95, (mass - 17) / 35 + 0.24 / energy));
    remnantMassSolar = coreMass + fallbackFraction * Math.max(0, 0.72 * mass - coreMass);
    kind = remnantMassSolar > 2.3 ? 'black-hole' : 'neutron-star';
    explanation = '初期質量と爆発エネルギーからfallbackを連続的に増やすpopulation-synthesis風の簡略modelです。';
  }

  const preSupernovaMass = Math.max(remnantMassSolar + 0.2, 0.78 * mass);
  const ejectaMassSolar = Math.max(0.05, preSupernovaMass - remnantMassSolar);
  return {
    kind,
    label: kind === 'neutron-star' ? 'Neutron star' : 'Black hole',
    remnantMassSolar,
    ejectaMassSolar,
    fallbackFraction,
    outcomeExplanation: explanation,
    warning: 'これは教育用compact-remnant prescriptionであり、恒星進化・neutrino輸送・一般相対論を解いた予測ではありません。',
  };
}

export function remnantAnnotation(estimate: CompactRemnantEstimate): FrameAnnotation {
  return {
    x: 0,
    y: 0,
    z: 0,
    label: `${estimate.label} ${estimate.remnantMassSolar.toFixed(2)} M☉`,
    kind: estimate.kind,
    radius: estimate.kind === 'black-hole' ? 0.055 : 0.04,
  };
}
