function xmur3(input: string): () => number {
  let h = 1779033703 ^ input.length;
  for (let i = 0; i < input.length; i += 1) {
    h = Math.imul(h ^ input.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  };
}

function sfc32(a: number, b: number, c: number, d: number): () => number {
  return () => {
    a >>>= 0;
    b >>>= 0;
    c >>>= 0;
    d >>>= 0;
    const t = (a + b + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
}

export class Random {
  private readonly uniformGenerator: () => number;
  private spareGaussian: number | null = null;

  public constructor(seed: number | string) {
    const seedFn = xmur3(String(seed));
    this.uniformGenerator = sfc32(seedFn(), seedFn(), seedFn(), seedFn());
    for (let i = 0; i < 12; i += 1) this.uniformGenerator();
  }

  public uniform(): number {
    return this.uniformGenerator();
  }

  public range(minimum: number, maximum: number): number {
    return minimum + (maximum - minimum) * this.uniform();
  }

  public integer(minimum: number, maximumExclusive: number): number {
    return Math.floor(this.range(minimum, maximumExclusive));
  }

  public gaussian(mean = 0, standardDeviation = 1): number {
    if (this.spareGaussian !== null) {
      const value = this.spareGaussian;
      this.spareGaussian = null;
      return mean + standardDeviation * value;
    }

    let u = 0;
    let v = 0;
    while (u <= Number.EPSILON) u = this.uniform();
    while (v <= Number.EPSILON) v = this.uniform();
    const magnitude = Math.sqrt(-2 * Math.log(u));
    const angle = 2 * Math.PI * v;
    this.spareGaussian = magnitude * Math.sin(angle);
    return mean + standardDeviation * magnitude * Math.cos(angle);
  }

  public unitVector(dimension: 2 | 3): [number, number, number] {
    if (dimension === 2) {
      const angle = this.range(0, 2 * Math.PI);
      return [Math.cos(angle), Math.sin(angle), 0];
    }

    const z = this.range(-1, 1);
    const angle = this.range(0, 2 * Math.PI);
    const radius = Math.sqrt(Math.max(0, 1 - z * z));
    return [radius * Math.cos(angle), radius * Math.sin(angle), z];
  }
}
