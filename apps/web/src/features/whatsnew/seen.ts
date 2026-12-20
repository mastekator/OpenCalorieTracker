/** -1, 0 or 1 comparing `major.minor.patch` numerically ('0.10.0' > '0.9.1'); missing parts count as 0. No side effects: the Today card imports it too (ADR-0067). */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return Math.sign(d);
  }
  return 0;
}
