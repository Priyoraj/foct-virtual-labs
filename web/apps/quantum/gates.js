// The gates of the Quantum lab: their matrices, as lists of rows of [real, imaginary]
const c = (re, im = 0) => [re, im], R = Math.SQRT1_2, e = (t) => [Math.cos(t), Math.sin(t)], O = c(0), I = c(1);
const mul = ([a, b], [x, y]) => [a * x - b * y, a * y + b * x];
export const times = (A, B) => A.map((r) => B[0].map((_, j) => r.reduce((s, v, k) => { const m = mul(v, B[k][j]); return [s[0] + m[0], s[1] + m[1]]; }, [0, 0])));
export const dagger = (A) => A[0].map((_, j) => A.map((r) => [r[j][0], -r[j][1]]));

const X = [[O, I], [I, O]], Y = [[O, c(0, -1)], [c(0, 1), O]], Z = [[I, O], [O, c(-1)]], H = [[c(R), c(R)], [c(R), c(-R)]];
const P = (t) => [[I, O], [O, e(t)]], RX = (t) => [[c(Math.cos(t / 2)), c(0, -Math.sin(t / 2))], [c(0, -Math.sin(t / 2)), c(Math.cos(t / 2))]], RY = (t) => [[c(Math.cos(t / 2)), c(-Math.sin(t / 2))], [c(Math.sin(t / 2)), c(Math.cos(t / 2))]], RZ = (t) => [[e(-t / 2), O], [O, e(t / 2)]];
const U = (t, f, l) => [[c(Math.cos(t / 2)), e(l).map((v) => -v * Math.sin(t / 2))], [e(f).map((v) => v * Math.sin(t / 2)), e(f + l).map((v) => v * Math.cos(t / 2))]];
const SX = [[c(.5, .5), c(.5, -.5)], [c(.5, -.5), c(.5, .5)]];
// two qubits: the first one named is the lower bit, as in Qiskit
const both = (t, A, B) => { const cos = Math.cos(t / 2), sin = Math.sin(t / 2); return [0, 1, 2, 3].map((i) => [0, 1, 2, 3].map((j) => { const m = mul(B[i >> 1][j >> 1], A[i & 1][j & 1]), v = mul([0, -sin], m); return [v[0] + (i === j ? cos : 0), v[1]]; })); };
const SWAP = [[I, O, O, O], [O, O, I, O], [O, I, O, O], [O, O, O, I]], ISWAP = [[I, O, O, O], [O, O, c(0, 1), O], [O, c(0, 1), O, O], [O, O, O, I]], DCX = [[I, O, O, O], [O, O, O, I], [O, I, O, O], [O, O, I, O]];
const ECR = [[O, c(R), O, c(0, R)], [c(R), O, c(0, -R), O], [O, c(0, R), O, c(R)], [c(0, -R), O, c(R), O]];

/** name: { params, qubits, controls: how many of the qubits (the first ones) are controls, matrix(...params) of the others, about } */
export const GATES = {};
const add = (names, params, qubits, controls, matrix, about, label) => { for (const n of names.split(" ")) GATES[n] = { name: n, params, qubits, controls, matrix, about, label: label ?? n.toUpperCase(), alias: n !== names.split(" ")[0] ? names.split(" ")[0] : null }; };
add("x", 0, 1, 0, () => X, "NOT: turns |0⟩ into |1⟩ and back; half a turn about the x axis");
add("y", 0, 1, 0, () => Y, "Half a turn about the y axis");
add("z", 0, 1, 0, () => Z, "Changes the sign of |1⟩; half a turn about the z axis");
add("h", 0, 1, 0, () => H, "Hadamard: makes an equal superposition of |0⟩ and |1⟩, and undoes it");
add("s", 0, 1, 0, () => P(Math.PI / 2), "A quarter turn about the z axis: |1⟩ gets the factor i");
add("sdg", 0, 1, 0, () => P(-Math.PI / 2), "Undoes S", "S†");
add("t", 0, 1, 0, () => P(Math.PI / 4), "An eighth of a turn about the z axis");
add("tdg", 0, 1, 0, () => P(-Math.PI / 4), "Undoes T", "T†");
add("sx", 0, 1, 0, () => SX, "Half of a NOT: two of them make an X", "√X");
add("sxdg", 0, 1, 0, () => dagger(SX), "Undoes √X", "√X†");
add("id", 0, 1, 0, () => [[I, O], [O, I]], "Does nothing", "I");
add("rx", 1, 1, 0, RX, "Turns about the x axis by an angle");
add("ry", 1, 1, 0, RY, "Turns about the y axis by an angle: sets how likely |1⟩ is");
add("rz", 1, 1, 0, RZ, "Turns about the z axis by an angle");
add("p phase u1", 1, 1, 0, P, "Phase: |1⟩ gets the factor e^(iθ)", "P");
add("u2", 2, 1, 0, (f, l) => U(Math.PI / 2, f, l), "A general gate with θ = π/2", "U2");
add("u u3 U", 3, 1, 0, U, "Any gate on one qubit: U(θ, φ, λ)", "U");
add("cx cnot CX", 0, 2, 1, () => X, "Controlled NOT: turns the target over when the control is |1⟩", "X");
add("cy", 0, 2, 1, () => Y, "Controlled Y", "Y");
add("cz", 0, 2, 1, () => Z, "Controlled Z: |11⟩ changes its sign", "Z");
add("ch", 0, 2, 1, () => H, "Controlled Hadamard", "H");
add("cs", 0, 2, 1, () => P(Math.PI / 2), "Controlled S", "S");
add("csdg", 0, 2, 1, () => P(-Math.PI / 2), "Controlled S†", "S†");
add("csx", 0, 2, 1, () => SX, "Controlled √X", "√X");
add("crx", 1, 2, 1, RX, "Controlled turn about the x axis", "RX");
add("cry", 1, 2, 1, RY, "Controlled turn about the y axis", "RY");
add("crz", 1, 2, 1, RZ, "Controlled turn about the z axis", "RZ");
add("cp cphase cu1", 1, 2, 1, P, "Controlled phase: |11⟩ gets the factor e^(iθ)", "P");
add("cu3", 3, 2, 1, U, "Controlled U", "U");
add("cu", 4, 2, 1, (t, f, l, g) => U(t, f, l).map((r) => r.map((v) => mul(e(g), v))), "Controlled U with a phase of its own", "U");
add("ccx", 0, 3, 2, () => X, "Toffoli: turns the target over when both controls are |1⟩", "X");
add("ccz", 0, 3, 2, () => Z, "|111⟩ changes its sign", "Z");
add("c3x mcx", 0, 4, 3, () => X, "NOT with three controls", "X");
add("c4x", 0, 5, 4, () => X, "NOT with four controls", "X");
add("swap", 0, 2, 0, () => SWAP, "Exchanges two qubits", "SWAP");
add("cswap", 0, 3, 1, () => SWAP, "Fredkin: exchanges two qubits when the control is |1⟩", "SWAP");
add("iswap", 0, 2, 0, () => ISWAP, "Exchanges two qubits, with the factor i", "iSWAP");
add("dcx", 0, 2, 0, () => DCX, "Two CNOTs, one each way", "DCX");
add("ecr", 0, 2, 0, () => ECR, "Echoed cross resonance: the two-qubit gate of many IBM machines", "ECR");
add("rxx", 1, 2, 0, (t) => both(t, X, X), "Turns two qubits together about xx", "RXX");
add("ryy", 1, 2, 0, (t) => both(t, Y, Y), "Turns two qubits together about yy", "RYY");
add("rzz", 1, 2, 0, (t) => both(t, Z, Z), "Turns two qubits together about zz", "RZZ");
add("rzx", 1, 2, 0, (t) => both(t, Z, X), "Turns two qubits together about zx", "RZX");
export const matrixOf = (name, params) => GATES[name].matrix(...params);

/** A power of a matrix: whole numbers by multiplying, fractions for one qubit by its angle */
export function power(A, k) {
  const one = A.map((r, i) => r.map((_, j) => (i === j ? I : O)));
  if (Number.isInteger(k)) { const B = k < 0 ? dagger(A) : A; let out = one; for (let i = 0; i < Math.abs(k); i++) out = times(out, B); return out; }
  if (A.length !== 2) throw new Error("only gates on one qubit can have a power that is not a whole number");
  // A = e^(ig) (cos a - i sin a N): its eigenvalues are e^(i(g ∓ a)), and each one gets the power with its angle between -π and π
  const det = (() => { const p = mul(A[0][0], A[1][1]), q = mul(A[0][1], A[1][0]); return [p[0] - q[0], p[1] - q[1]]; })(), g = Math.atan2(det[1], det[0]) / 2, S = A.map((r) => r.map((v) => mul(e(-g), v)));
  const cos = Math.max(-1, Math.min(1, (S[0][0][0] + S[1][1][0]) / 2)), a = Math.acos(cos), s = Math.sin(a), turn = (t) => { const x = Math.atan2(Math.sin(t), Math.cos(t)); return e(k * (x < -Math.PI + 1e-9 ? x + 2 * Math.PI : x)); };
  if (Math.abs(s) < 1e-9) { const f = turn(Math.atan2(A[0][0][1], A[0][0][0])); return [[f, O], [O, f]]; }
  const plus = turn(g - a), minus = turn(g + a);
  return S.map((r, i) => r.map((v, j) => { const N = [-v[1] / s, (v[0] - (i === j ? cos : 0)) / s], one = i === j ? 1 : 0, p = mul(plus, [(one + N[0]) / 2, N[1] / 2]), q = mul(minus, [(one - N[0]) / 2, -N[1] / 2]); return [p[0] + q[0], p[1] + q[1]]; }));
}
