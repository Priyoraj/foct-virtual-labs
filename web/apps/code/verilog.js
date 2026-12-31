// Verilog in the code IDE (Digital Design lab): what ide.js asks of a language with a module of its own.
import { EXAMPLES } from "./verilog-examples.js";
import { VerilogRunner, designFiles } from "./runners/verilog.js";
import { WaveView } from "./waves.js";

export { EXAMPLES };
export const isProgram = /\.(v|sv|vh|svh)$/i;
export const makeRunner = () => new VerilogRunner();

export function program(all, active) {
  const at = all.findIndex((f) => f.name === active), sources = (list) => list.filter((f) => /\.(v|sv)$/i.test(f.name));
  const main = sources(all.slice(at, at + 1))[0] || sources(all.slice(0, at)).pop() || sources(all)[0];
  if (!main) return { error: "Open or create a .v file to run." };
  return { files: designFiles(all, main), main: main.name };
}

let lab = null, view = null;
export function setup(ide) {
  lab = ide;
  const tab = document.createElement("button"), pane = document.createElement("div");
  Object.assign(tab, { className: "stab", textContent: "Waves" });
  tab.dataset.pane = "waves";
  tab.setAttribute("role", "tab");
  document.querySelector('.stab[data-pane="output"]').after(tab);
  pane.dataset.pane = "waves";
  pane.hidden = true;
  document.querySelector(".side-body").append(pane);
  view = new WaveView(pane, lab.tabName);
  tab.addEventListener("click", () => setTimeout(() => (view.fitted ? view.size() : view.fit()), 0));
}

/** After a run: its waveforms, and a line in the output that leads to them. */
export function finished(result) {
  const vcd = (result.files || []).filter((f) => /\.vcd$/i.test(f.name)).pop();
  if (!vcd) return;
  view.show(new TextDecoder().decode(vcd.data));
  if (!view.vcd.signals.length) return;
  const b = document.createElement("button");
  Object.assign(b, { type: "button", className: "btn btn-sm", textContent: `Show the waves (${view.vcd.signals.length} signals)`, onclick: () => { lab.showPane("waves"); view.fit(); } });
  b.style.margin = "6px 0";
  lab.con.html(b);
}

export const welcome = `<p>Write modules and a test bench, in one file or in several tabs. <b>Run</b> compiles them with Icarus Verilog and simulates: <code>$display</code> and <code>$monitor</code>
  print here, and the <b>Waves</b> panel shows every signal. The examples in the <b>&middot;&middot;&middot;</b> menu go from gates to state machines, memories and a small processor part.</p>`;

export const help = `<li><b>Run</b> compiles the open file with the modules that it uses from the other tabs (<code>iverilog</code>), and simulates (<code>vvp</code>). A module alone does nothing: a <b>test bench</b>,
    a module with an <code>initial</code> block, gives it inputs. End it with <code>$finish</code>.</li>
  <li><b>Waves:</b> every signal is recorded; with <code>$dumpfile</code> and <code>$dumpvars</code> you choose yourself. Click into the waves for the values at a time, <kbd>&larr;</kbd> <kbd>&rarr;</kbd> go from change
    to change, <kbd>Ctrl</kbd> + mouse wheel zooms. A click on a signal's name keeps the cursor to its changes.</li>
  <li>Verilog-2005 and SystemVerilog as far as Icarus Verilog 12 knows it. <code>$readmemh("data.hex", mem)</code> reads another tab. It simulates; it does not make files for an FPGA board.</li>`;

export function register(monaco) {
  const S = monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet, kind = monaco.languages.CompletionItemKind.Snippet;
  const list = [
    ["module", "module ${1:name}(\n\tinput ${2:a},\n\toutput ${3:y}\n);\n\t$0\nendmodule", "module"],
    ["always", "always @(posedge ${1:clk}) begin\n\t$0\nend", "always at a clock edge"],
    ["alwayscomb", "always @(*) begin\n\t$0\nend", "combinational always"],
    ["case", "case (${1:sel})\n\t${2:2'b00}: $3;\n\tdefault: $0;\nendcase", "case"],
    ["testbench", "module ${1:test};\n\treg ${2:a};\n\twire ${3:y};\n\n\t${4:dut} u1(.a($2), .y($3));\n\n\tinitial begin\n\t\t$monitor(\"%0t  $2=%b $3=%b\", $time, $2, $3);\n\t\t$2 = 0;\n\t\t#10 $2 = 1;\n\t\t#10 $finish;\n\tend\nendmodule", "test bench"],
    ["clock", "initial clk = 0;\nalways #5 clk = ~clk;", "clock of a test bench"],
    ["for", "for (${1:i} = 0; $1 < ${2:8}; $1 = $1 + 1) begin\n\t$0\nend", "for loop"],
  ];
  monaco.languages.registerCompletionItemProvider("systemverilog", {
    provideCompletionItems(model, pos) {
      const w = model.getWordUntilPosition(pos), range = { startLineNumber: pos.lineNumber, endLineNumber: pos.lineNumber, startColumn: w.startColumn, endColumn: w.endColumn };
      return { suggestions: list.map(([label, text, documentation]) => ({ label, insertText: text.replace(/\$(monitor|time|finish)/g, "\\$$$1"), documentation, range, kind, insertTextRules: S })) };
    },
  });
}
