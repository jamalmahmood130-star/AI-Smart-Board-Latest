export function reduceFraction(numerator: number, denominator: number) {
  if (!Number.isSafeInteger(numerator) || !Number.isSafeInteger(denominator) || denominator === 0) return null;
  let a = Math.abs(numerator);
  let b = Math.abs(denominator);
  while (b) [a, b] = [b, a % b];
  const sign = denominator < 0 ? -1 : 1;
  return { n: sign * numerator / a || 0, d: Math.abs(denominator) / a };
}

export function linearSolution(a: number, b: number, c: number) {
  if (![a, b, c].every(Number.isFinite)) return null;
  if (a === 0) return b === c ? "all" : "none";
  return (c - b) / a;
}
