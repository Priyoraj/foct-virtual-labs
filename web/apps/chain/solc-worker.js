// The Solidity compiler (solc, WebAssembly) in a worker: { id, input } (standard JSON) -> { id, output }.
let compile = null, starting = null;
function start() {
  return (starting ||= (async () => {
    const r = await fetch(new URL("/runtimes/solidity/soljson.js", self.location.href));
    if (!r.ok) throw new Error(`the Solidity compiler: HTTP ${r.status}`);
    const code = await r.text(), M = await new Promise((resolve, reject) => {
      const Module = { onRuntimeInitialized: () => resolve(Module), onAbort: reject, print() {}, printErr() {} };
      const made = new Function("Module", `${code}\n;return Module;`)(Module);
      if (made.calledRun) resolve(made);
    });
    compile = M.cwrap("solidity_compile", "string", ["string", "number", "number"]);
    return M.cwrap("solidity_version", "string", [])();
  })());
}
onmessage = async ({ data: m }) => {
  try {
    const version = await start();
    if (m.type === "init") postMessage({ type: "ready", version }); else postMessage({ type: "done", id: m.id, output: JSON.parse(compile(JSON.stringify(m.input), 0, 0)) });
  } catch (e) { postMessage({ type: "failed", id: m.id, message: String((e && e.message) || e) }); }
};
