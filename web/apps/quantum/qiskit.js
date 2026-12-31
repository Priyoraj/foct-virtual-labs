// The circuit as a Python program for Qiskit, to run on another computer or on IBM's machines
import { angle } from "./edits.js";
const CLASS = { x: "XGate", y: "YGate", z: "ZGate", h: "HGate", s: "SGate", sdg: "SdgGate", t: "TGate", tdg: "TdgGate", sx: "SXGate", sxdg: "SXdgGate", id: "IGate", rx: "RXGate", ry: "RYGate", rz: "RZGate", p: "PhaseGate", u: "UGate", u2: "U2Gate", swap: "SwapGate", iswap: "iSwapGate", dcx: "DCXGate", ecr: "ECRGate", rxx: "RXXGate", ryy: "RYYGate", rzz: "RZZGate", rzx: "RZXGate", cx: "CXGate", cy: "CYGate", cz: "CZGate", ch: "CHGate", cs: "CSGate", csdg: "CSdgGate", csx: "CSXGate", crx: "CRXGate", cry: "CRYGate", crz: "CRZGate", cp: "CPhaseGate", cu3: "CU3Gate", cu: "CUGate", ccx: "CCXGate", ccz: "CCZGate", c3x: "C3XGate", c4x: "C4XGate", cswap: "CSwapGate" };
const LIB = new Set(["u2", "cu3", "c3x", "c4x"]);                                      // not methods of QuantumCircuit

export function qiskit(c) {
  const lib = new Set(), subs = new Map(), defs = [];
  let phase = false;
  const nums = (o) => o.params.map((p) => angle(p)).join(", ");
  const args = (o) => [nums(o), ...o.qubits].filter((x) => x !== "").join(", ");
  function gate(o) {
    let base;
    if (o.parts) {
      const key = `${o.name}(${nums(o)})${(o.mods || []).map((m) => m.kind + m.n).join()}`;
      if (!subs.has(key)) {
        const name = `${o.name}${[...subs.values()].filter((v) => v.startsWith(o.name)).length + 1}`.replace(/1$/, "") || o.name, n = o.qubits.length - o.controls, at = new Map((o.wires || o.qubits).slice(o.controls).map((q, k) => [q, k]));
        subs.set(key, name);
        const lines = o.parts.flatMap((p) => one({ ...p, qubits: p.qubits.map((q) => at.get(q)), wires: p.qubits }, name));
        defs.push(`${name} = QuantumCircuit(${n}, name="${o.name}")`, ...lines, "");
      }
      base = `${subs.get(key)}.to_gate()`;
    } else if (o.name === "mcx") { lib.add("MCXGate"); base = `MCXGate(${o.controls})`; return base; } else {
      if (!CLASS[o.name]) return null;
      lib.add(CLASS[o.name]);
      base = `${CLASS[o.name]}(${nums(o)})`;
    }
    for (const m of [...(o.mods || [])].reverse()) if (m.kind === "pow" && !Number.isInteger(m.n)) { lib.add("UnitaryGate"); base = `UnitaryGate(${base}).power(${m.n})`; } else base += m.kind === "inv" ? ".inverse()" : m.kind === "pow" ? `.power(${m.n})` : `.control(${m.n}${m.kind === "negctrl" ? ", ctrl_state=0" : ""})`;
    return base;
  }
  function one(o, qc = "qc") {
    if (o.type === "barrier") return [`${qc}.barrier(${o.qubits.join(", ")})`];
    if (o.type === "reset") return [`${qc}.reset(${o.qubits[0]})`];
    if (o.type === "measure") return [`${qc}.measure(${o.qubits[0]}, ${o.bit})`];
    if (o.type === "phase" && !o.qubits.length) return [`${qc}.global_phase += ${nums(o)}`];
    if (o.type === "phase") { phase = true; lib.add("PhaseGate"); return [`${qc}.append(PhaseGate(${nums(o)})${o.qubits.length > 1 ? `.control(${o.qubits.length - 1})` : ""}, [${o.qubits.join(", ")}])`]; }
    if (!o.parts && !o.mods?.length && !LIB.has(o.name) && o.name !== "mcx") return [`${qc}.${o.name}(${args(o)})`];
    return [`${qc}.append(${gate(o)}, [${o.qubits.join(", ")}])`];
  }
  const body = [];
  for (let k = 0; k < c.ops.length; k++) {
    const o = c.ops[k];
    if (o.type === "measure" && !o.cond) {                                              // neighbours in one line
      const run = [o];
      while (c.ops[k + 1]?.type === "measure" && !c.ops[k + 1].cond) run.push(c.ops[++k]);
      body.push(run.length > 1 ? `qc.measure([${run.map((m) => m.qubits[0]).join(", ")}], [${run.map((m) => m.bit).join(", ")}])` : one(o)[0]);
    } else if (o.cond) {
      const lines = one({ ...o, cond: null }), pad = (n) => "    ".repeat(n);
      o.cond.forEach(([b, v], n) => body.push(`${pad(n)}with qc.if_test((${b}, ${v})):`));
      body.push(...lines.map((l) => pad(o.cond.length) + l));
    } else body.push(...one(o));
  }
  const measured = c.ops.some((o) => o.type === "measure");
  return [`from qiskit import QuantumCircuit${measured ? ", transpile" : ""}`, ...(lib.size ? [`from qiskit.circuit.library import ${[...lib].sort().join(", ")}`] : []), measured ? "from qiskit_aer import AerSimulator" : "from qiskit.quantum_info import Statevector", "from math import pi", "", ...defs,
    `qc = QuantumCircuit(${c.qubits.length}${c.bits.length ? `, ${c.bits.length}` : ""})`, ...body, "", "print(qc)", ...(measured ? ["simulator = AerSimulator()", "result = simulator.run(transpile(qc, simulator), shots=1024).result()", "print(result.get_counts())"] : ["print(Statevector.from_instruction(qc))"]), ""].join("\n");
}
