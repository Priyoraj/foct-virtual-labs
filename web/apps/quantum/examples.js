// Example circuits of the Quantum lab: title -> OpenQASM
export const EXAMPLES = {
  "Superposition: a fair coin": `OPENQASM 3.0;
include "stdgates.inc";
qubit[1] q;
bit[1] c;

// Hadamard puts the qubit into an equal superposition of |0⟩ and |1⟩.
h q[0];

// The measurement decides: 0 or 1, each half of the time.
c[0] = measure q[0];
`,

  "Turning a qubit: RY sets the chance": `OPENQASM 3.0;
include "stdgates.inc";
qubit[3] q;
bit[3] c;

// A turn by θ about the y axis gives 1 with the chance sin²(θ/2).
ry(pi/3) q[0];      // 25 %
ry(pi/2) q[1];      // 50 %
ry(2*pi/3) q[2];    // 75 %

// Look at "Bloch spheres", and click the gates to change their angles.
barrier q;
c = measure q;
`,

  "Bell state: two qubits that agree": `OPENQASM 3.0;
include "stdgates.inc";
qubit[2] q;
bit[2] c;

h q[0];             // superposition
cx q[0], q[1];      // the second qubit follows the first one

// Only 00 and 11 come out: the qubits are entangled.
// Neither has a state of its own; see the arrows in "Bloch spheres".
c = measure q;
`,

  "GHZ state: many qubits entangled": `OPENQASM 3.0;
include "stdgates.inc";
const int n = 5;
qubit[n] q;
bit[n] c;

h q[0];
for int i in [1:n-1] {
  cx q[i-1], q[i];
}

// All zeros or all ones
c = measure q;
`,

  "W state: exactly one qubit is 1": `OPENQASM 3.0;
include "stdgates.inc";
qubit[3] q;
bit[3] c;

ry(2*arccos(1/sqrt(3))) q[0];
ch q[0], q[1];
cx q[1], q[2];
cx q[0], q[1];
x q[0];

// 001, 010 and 100, a third each
c = measure q;
`,

  "Phase: invisible, but it counts": `OPENQASM 3.0;
include "stdgates.inc";
qubit[2] q;
bit[2] c;

// Both qubits get the same superposition. A phase on the second one
// changes no chance at all...
h q[0];
h q[1];
z q[1];
barrier q;          // (set the yellow line here and look at "State")

// ...until the second Hadamard: interference turns |1⟩ up for certain.
h q[0];
h q[1];
c = measure q;
`,

  "Phase kickback: the control changes": `OPENQASM 3.0;
include "stdgates.inc";
qubit[2] q;
bit[1] c;

h q[0];             // control in superposition
x q[1];
h q[1];             // target in the state |−⟩

// CX leaves the target as it is, but the control gets a minus sign.
cx q[0], q[1];

h q[0];
c[0] = measure q[0]; // always 1
`,

  "Superdense coding: two bits in one qubit": `OPENQASM 3.0;
include "stdgates.inc";
qubit[2] q;         // q[0] belongs to Asha, q[1] to Ravi
bit[2] c;

// They share a Bell state.
h q[0];
cx q[0], q[1];
barrier q;

// Asha wants to send 1 0. She works on her own qubit only:
// x for the first bit, z for the second one.
x q[0];
// z q[0];
barrier q;

// She sends q[0] to Ravi, who undoes the Bell state and measures both.
cx q[0], q[1];
h q[0];
c[0] = measure q[0];
c[1] = measure q[1];
`,

  "Teleportation of a qubit": `OPENQASM 3.0;
include "stdgates.inc";
qubit[3] q;
bit[2] c;
bit[1] result;

// The state to send: 1 with a chance of 25 %
ry(pi/3) q[0];
barrier q;

// q[1] (here) and q[2] (far away) share a Bell state.
h q[1];
cx q[1], q[2];
barrier q;

// Measure q[0] and q[1] together. This destroys the state here.
cx q[0], q[1];
h q[0];
c[0] = measure q[0];
c[1] = measure q[1];

// Two ordinary bits are sent; with them q[2] is put right.
if (c[1] == 1) x q[2];
if (c[0] == 1) z q[2];

// q[2] has the state now: undo the turn, and it is 0 every time.
ry(-pi/3) q[2];
result[0] = measure q[2];
`,

  "Deutsch: one question instead of two": `OPENQASM 3.0;
include "stdgates.inc";
qubit[2] q;
bit[1] c;

// Is f(0) = f(1)? A classical computer has to ask twice.
// The function is hidden in this gate: y becomes y XOR f(x).
gate oracle x, y {
  cx x, y;          // f(x) = x, which is balanced
  // x y;           // f(x) = 1, which is constant: try it instead
}

x q[1];
h q[0];
h q[1];
oracle q[0], q[1];
h q[0];
c[0] = measure q[0]; // 1: balanced, 0: constant
`,

  "Deutsch-Jozsa with three inputs": `OPENQASM 3.0;
include "stdgates.inc";
qubit[4] q;         // q[0] to q[2]: the input, q[3]: the answer
bit[3] c;

// f is constant, or balanced: 1 for exactly half of the inputs.
gate oracle a, b, c, y {
  cx a, y;
  cx b, y;
  cx c, y;          // f = a XOR b XOR c, which is balanced
}

x q[3];
h q;
oracle q[0], q[1], q[2], q[3];
h q[0:2];

// 000 only when f is constant
c = measure q[0:2];
`,

  "Bernstein-Vazirani: a secret number at once": `OPENQASM 3.0;
include "stdgates.inc";
const int n = 5;
qubit[n] q;
qubit y;
bit[n] c;

// The secret 10110: f(x) is the sum of the bits of x where it has a 1.
gate secret a, b, c, d, e, y {
  cx b, y;
  cx c, y;
  cx e, y;
}

x y;
h y;
h q;
secret q[0], q[1], q[2], q[3], q[4], y;
h q;

// One question is enough; a classical computer needs five.
c = measure q;
`,

  "Simon: a hidden period": `OPENQASM 3.0;
include "stdgates.inc";
qubit[3] x;
qubit[3] f;
bit[3] c;

// f(x) = f(x XOR 110): the period 110 is hidden in here.
h x;
barrier x, f;
cx x[0], f[0];
cx x[1], f[1];
cx x[2], f[2];
cx x[1], f[1];
cx x[1], f[2];
barrier x, f;
h x;

// Every result y has y·110 = 0 (mod 2): 000, 001, 110 or 111.
// Two different ones that are not 0 give the period.
c = measure x;
`,

  "Grover: search among four": `OPENQASM 3.0;
include "stdgates.inc";
qubit[2] q;
bit[2] c;

h q;
barrier q;

// The oracle marks the number that is looked for: 11 gets a minus sign.
cz q[0], q[1];
barrier q;

// The diffusion turns the marked state up and the others down.
h q;
x q;
cz q[0], q[1];
x q;
h q;

// One round finds it for certain.
c = measure q;
`,

  "Grover: search among eight, two rounds": `OPENQASM 3.0;
include "stdgates.inc";
qubit[3] q;
bit[3] c;

gate oracle a, b, c {     // marks 101
  x b;
  ccz a, b, c;
  x b;
}
gate diffusion a, b, c {
  h a; h b; h c;
  x a; x b; x c;
  ccz a, b, c;
  x a; x b; x c;
  h a; h b; h c;
}

h q;
for int round in [1:2] {
  oracle q[0], q[1], q[2];
  diffusion q[0], q[1], q[2];
}

// About 94.5 %. Try one round or three: too many make it worse again.
c = measure q;
`,

  "Quantum Fourier transform": `OPENQASM 3.0;
include "stdgates.inc";
const int n = 4;
qubit[n] q;

// The number 5 = 0101 as input
x q[0];
x q[2];
barrier q;

for int j in [n-1:-1:0] {
  h q[j];
  for int k in [j-1:-1:0] {
    cp(pi/2^(j-k)) q[k], q[j];
  }
}
swap q[0], q[3];
swap q[1], q[2];

// All 16 results are equally likely; the number is in the phases:
// see "State", where they turn by 5 sixteenths from row to row.
`,

  "Phase estimation": `OPENQASM 3.0;
include "stdgates.inc";
const int n = 4;
qubit[n] q;
qubit target;
bit[n] c;

// P(2π·5/16) turns |1⟩ by an unknown phase. Which one?
const float phase = 2*pi*5/16;
x target;
h q;
for int k in [0:n-1] {
  cp(phase * 2^k) q[k], target;
}
barrier q;

// The inverse Fourier transform reads it.
swap q[0], q[3];
swap q[1], q[2];
for int j in [0:n-1] {
  for int k in [0:j-1] {
    cp(-pi/2^(j-k)) q[k], q[j];
  }
  h q[j];
}

// 0101 = 5, so the phase is 5/16 of a full turn.
c = measure q;
`,

  "Adding: a full adder": `OPENQASM 3.0;
include "stdgates.inc";
qubit a;
qubit b;
qubit carry;
qubit out;
bit[2] sum;

// 1 + 1 + 0: change the inputs, or use h to add all numbers at once.
x a;
x b;
barrier a, b, carry, out;

ccx a, b, out;
cx a, b;
ccx b, carry, out;
cx b, carry;        // carry has a + b + carry now
cx a, b;

sum[0] = measure carry;
sum[1] = measure out;
`,

  "A secret key (BB84), with an eavesdropper": `OPENQASM 3.0;
include "stdgates.inc";
qubit[1] q;
bit[1] eve;
bit[1] ravi;

// Asha sends the bit 1 in the diagonal basis: |−⟩
x q[0];
h q[0];
barrier q;

// Eve listens in the wrong basis. Take this line out (//) and
// Ravi always gets 1. With it, he is wrong half of the time:
// so Asha and Ravi notice that somebody listens.
eve[0] = measure q[0];
barrier q;

// Ravi measures in Asha's basis.
h q[0];
ravi[0] = measure q[0];
`,

  "Error correction: the bit-flip code": `OPENQASM 3.0;
include "stdgates.inc";
qubit[3] q;         // one qubit of information in three
qubit[2] help;
bit[2] syndrome;
bit[1] result;

ry(pi/3) q[0];      // the state to protect
cx q[0], q[1];
cx q[0], q[2];
barrier q, help;

x q[1];             // an error: try another qubit
barrier q, help;

// Which qubit differs? The helpers tell, without looking at the state.
cx q[0], help[0];
cx q[1], help[0];
cx q[1], help[1];
cx q[2], help[1];
syndrome = measure help;

if (syndrome == 1) x q[0];
if (syndrome == 3) x q[1];
if (syndrome == 2) x q[2];

// Take the code apart again: the state is as it was, so this gives 0.
cx q[0], q[2];
cx q[0], q[1];
ry(-pi/3) q[0];
result[0] = measure q[0];
`,

  "Random numbers: a die with 8 sides": `OPENQASM 3.0;
include "stdgates.inc";
qubit[3] q;
bit[3] c;

// Real chance, not calculated: every number from 000 to 111 is equally
// likely. Choose "1 shot" to throw it once.
h q;
c = measure q;
`,

  "OpenQASM 2: the same Bell state": `OPENQASM 2.0;
include "qelib1.inc";
qreg q[2];
creg c[2];

// The older version of the language, as in many books
h q[0];
cx q[0], q[1];
measure q[0] -> c[0];
measure q[1] -> c[1];
`,
};
