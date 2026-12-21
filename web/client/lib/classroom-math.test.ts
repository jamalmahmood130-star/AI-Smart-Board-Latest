import { linearSolution, reduceFraction } from "./classroom-math";

test("reduces fractions and keeps a positive denominator", () => {
  expect(reduceFraction(6, -8)).toEqual({ n: -3, d: 4 });
  expect(reduceFraction(0, -8)).toEqual({ n: 0, d: 1 });
  expect(reduceFraction(1, 0)).toBeNull();
  expect(reduceFraction(1.5, 2)).toBeNull();
});

test("solves linear equations and distinguishes degenerate equations", () => {
  expect(linearSolution(2, 3, 11)).toBe(4);
  expect(linearSolution(0, 3, 3)).toBe("all");
  expect(linearSolution(0, 3, 2)).toBe("none");
});
