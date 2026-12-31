// GNU Octave in the code IDE (MATLAB-style computing): what ide.js asks of a language with a module of its own.
import { escapeHtml } from "/assets/js/foct.js";
import { EXAMPLES } from "./octave-examples.js";
import { OctaveRunner, ENGINES } from "./runners/octave.js";
import { FiguresWindow } from "./figures.js";

export { EXAMPLES };
export const isProgram = /\.m$/i;
const ENGINE = "foct.code.octave.engine", KEEP = "foct.code.octave.keep";
const stored = (k) => { try { return localStorage.getItem(k); } catch { return null; } }, keepIt = (k, v) => { try { localStorage.setItem(k, v); } catch { /* blocked */ } };

let runner = null, lab = null, engine = "full";
export function makeRunner({ params, mode }) {
  engine = ENGINES[params.get("engine")] ? params.get("engine") : ENGINES[stored(ENGINE)] ? stored(ENGINE) : "full";
  runner = new OctaveRunner(engine, mode);
  runner.keep = stored(KEEP) === "1";
  return runner;
}

export function program(all, active, data) {
  const is = (f) => isProgram.test(f.name), main = all.find((f) => f.name === active && is(f)) || all.find(is);
  if (!main) return { error: "Open or create a .m file to run." };
  return { files: [...all, ...data.filter((d) => !all.some((f) => f.name === d.name))], main: main.name };
}

/** The panel Variables (MATLAB's workspace), the figure window, and the choice between the two versions. */
export function setup(ide) {
  lab = ide;
  const figures = document.createElement("div");
  document.getElementById("graphics").after(figures);
  runner.figures = new FiguresWindow(figures, lab.tabName);

  const tab = document.createElement("button"), pane = document.createElement("div");
  Object.assign(tab, { className: "stab", innerHTML: 'Variables <span class="badge" id="varsBadge" hidden></span>' });
  tab.dataset.pane = "vars";
  tab.setAttribute("role", "tab");
  document.querySelector('.stab[data-pane="output"]').after(tab);
  pane.dataset.pane = "vars";
  pane.className = "vars-pane";
  pane.hidden = true;
  pane.innerHTML = `<div class="vars-bar"><label title="Off: every Run starts with no variables"><input type="checkbox" id="varsKeep"> Keep the variables for the next Run</label><span class="spacer"></span>
      <label for="octEngine">Version</label><select id="octEngine">${Object.entries(ENGINES).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></div>
    <div class="vars-list"></div>`;
  document.querySelector(".side-body").append(pane);
  const keep = pane.querySelector("#varsKeep"), choice = pane.querySelector("#octEngine"), badge = tab.querySelector("#varsBadge");
  keep.checked = runner.keep;
  keep.onchange = () => { runner.keep = keep.checked; keepIt(KEEP, keep.checked ? "1" : "0"); };
  choice.value = engine;
  choice.onchange = () => { keepIt(ENGINE, choice.value); const u = new URL(location.href); u.searchParams.delete("engine"); if (choice.value !== "full") u.searchParams.set("engine", choice.value); location.href = u; };
  const show = (list) => {
    badge.hidden = !list.length;
    badge.textContent = list.length;
    pane.querySelector(".vars-list").innerHTML = list.length ? `<table><thead><tr><th>Name</th><th>Value</th><th>Size</th><th>Class</th></tr></thead><tbody>${list.map(([n, s, c, v]) => `<tr tabindex="0" data-var="${escapeHtml(n)}"><td>${escapeHtml(n)}</td><td>${escapeHtml(v || "")}</td><td>${escapeHtml(s)}</td><td>${escapeHtml(c)}</td></tr>`).join("")}</tbody></table>`
      : '<p class="empty">No variables yet. They appear here after a Run, and after every command at the &gt;&gt; prompt.</p>';
  };
  show([]);
  runner.onVars = show;
  pane.querySelector(".vars-list").onclick = (e) => {                                 // a click prints the variable at the prompt
    const name = e.target.closest("[data-var]")?.dataset.var;
    if (!name || !lab.con.waitingForInput || !runner.current?.prompt) return;
    lab.showPane("output");
    lab.con.finishInput(name + "\n");
  };
  document.addEventListener("click", (e) => { if (e.target.closest("[data-octave-prompt]")) lab.run({ promptOnly: true }); });
}

export const welcome = `<p><b>Run</b> runs the program; figures appear above this output. Then the <code>&gt;&gt;</code> prompt waits for commands, as in MATLAB's command window, with all variables of the program.
  <button type="button" class="btn btn-sm" data-octave-prompt>Type commands without a program</button></p>`;

export const help = `<li><b>Run</b> runs the open file, then the <code>&gt;&gt;</code> prompt here takes commands with the program's variables, as MATLAB's command window does. The <b>Variables</b> panel lists them; a click prints one.
    Every Run starts with no variables, unless you tick <i>Keep the variables for the next Run</i> there.</li>
  <li><b>Figures</b> appear above this output: turn a 3D plot with the mouse, move and zoom a 2D plot (wheel), rest on a curve to read its values, double click for the whole picture. <b>Save picture</b> downloads a PNG;
    <code>print('-dpng', 'plot.png')</code> puts it among the files of the program.</li>
  <li><b>Toolboxes</b> are Octave's packages: signal, control, image, statistics, symbolic (<code>syms x</code>), fuzzy logic, neural networks, communications, optim &hellip; A program that uses their functions loads them by itself;
    <code>pkg load signal</code> does it by hand, <code>pkg list</code> shows them all.</li>
  <li>Your own functions go at the end of the program, or into tabs of their own (<code>area.m</code> with <code>function y = area(x)</code>). Pictures, sounds and data files: <b>Open</b> them, then <code>imread</code>, <code>audioread</code>,
    <code>csvread</code>, <code>load</code>. <code>help plot</code> explains a function.</li>
  <li><b>Two versions</b> (choose in the <b>Variables</b> panel): the full one is Octave 10.3; the small one, Octave 7.2, needs a third of the download and suits older PCs. It has the same plots and packages, but no <code>imread</code>.</li>
  <li>Not here: windows with buttons (GUIDE, <code>uicontrol</code>), Simulink, and installing further packages.</li>`;

export function register(monaco) {
  monaco.languages.register({ id: "octave", extensions: [".m"] });
  monaco.languages.setLanguageConfiguration("octave", {
    comments: { lineComment: "%", blockComment: ["%{", "%}"] }, brackets: [["(", ")"], ["[", "]"], ["{", "}"]],
    autoClosingPairs: [{ open: "(", close: ")" }, { open: "[", close: "]" }, { open: "{", close: "}" }, { open: '"', close: '"', notIn: ["string", "comment"] }],
    wordPattern: /[A-Za-z_]\w*/,
    indentationRules: { increaseIndentPattern: /^\s*(if|for|parfor|while|switch|case|otherwise|else|elseif|try|catch|do|function|unwind_protect|unwind_protect_cleanup|classdef|properties|methods)\b(?!.*\bend\w*\s*;?\s*([%#].*)?$).*$/, decreaseIndentPattern: /^\s*(end\w*|else|elseif|case|otherwise|catch|until|unwind_protect_cleanup)\b/ },
  });
  monaco.languages.setMonarchTokensProvider("octave", {
    keywords: ["if", "else", "elseif", "end", "endif", "for", "endfor", "parfor", "while", "endwhile", "do", "until", "switch", "case", "otherwise", "endswitch", "function", "endfunction", "return", "break", "continue", "try", "catch", "end_try_catch",
      "unwind_protect", "unwind_protect_cleanup", "end_unwind_protect", "global", "persistent", "classdef", "endclassdef", "properties", "endproperties", "methods", "endmethods", "events", "enumeration"],
    constants: ["pi", "e", "Inf", "inf", "NaN", "nan", "NA", "eps", "i", "j", "true", "false", "ans", "realmax", "realmin", "varargin", "varargout", "nargin", "nargout"],
    builtin: BUILTIN,
    tokenizer: {
      root: [
        [/^\s*[%#]\{\s*$/, "comment", "@block"], [/[%#].*$/, "comment"], [/\.\.\..*$/, "comment"],
        [/"/, "string", "@double"], [/(?<=^|[\s=(,;[{+\-*/\\^<>&|~!:])'/, "string", "@single"],
        [/@\s*[A-Za-z_]\w*|@/, "keyword"], [/\d+(\.\d*)?([eEdD][+-]?\d+)?[ij]?|\.\d+([eEdD][+-]?\d+)?[ij]?|0[xX][\da-fA-F]+/, "number"],
        [/\.[A-Za-z_]\w*/, "identifier"], [/[A-Za-z_]\w*/, { cases: { "@keywords": "keyword", "@constants": "constant", "@builtin": "type.identifier", "@default": "identifier" } }],
        [/[)\]}]'*/, "delimiter"], [/[([{,;]/, "delimiter"], [/\.?[*/\\^]'?|\.'|'|[+\-<>=~!&|:]+/, "operator"],
      ],
      block: [[/^\s*[%#]\}\s*$/, "comment", "@pop"], [/.*$/, "comment"]],
      double: [[/[^\\"]+/, "string"], [/\\./, "string.escape"], [/""/, "string"], [/"/, "string", "@pop"], [/$/, "string", "@pop"]],
      single: [[/[^']+/, "string"], [/''/, "string"], [/'/, "string", "@pop"], [/$/, "string", "@pop"]],
    },
  });
  const S = monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet, K = monaco.languages.CompletionItemKind;
  const snippets = [
    ["for", "for ${1:k} = ${2:1:10}\n\t$0\nend", "for loop"], ["while", "while ${1:condition}\n\t$0\nend", "while loop"], ["if", "if ${1:condition}\n\t$0\nend", "if"], ["ifelse", "if ${1:condition}\n\t$2\nelse\n\t$0\nend", "if ... else"],
    ["switch", "switch ${1:x}\n\tcase ${2:1}\n\t\t$3\n\totherwise\n\t\t$0\nend", "switch"], ["function", "function ${1:y} = ${2:name}(${3:x})\n\t${1:y} = $0;\nend", "function"],
    ["plot", "plot(${1:x}, ${2:y});\ntitle('${3:title}');\nxlabel('${4:x}');\nylabel('${5:y}');\ngrid on;\n$0", "plot with title and labels"], ["try", "try\n\t$1\ncatch err\n\tdisp(err.message);\nend", "try ... catch"],
  ];
  monaco.languages.registerCompletionItemProvider("octave", {
    provideCompletionItems(model, pos) {
      const w = model.getWordUntilPosition(pos), range = { startLineNumber: pos.lineNumber, endLineNumber: pos.lineNumber, startColumn: w.startColumn, endColumn: w.endColumn };
      return { suggestions: [...snippets.map(([label, insertText, detail]) => ({ label, insertText, detail, kind: K.Snippet, insertTextRules: S, range })), ...BUILTIN.map((label) => ({ label, insertText: label, kind: K.Function, range }))] };
    },
  });
}

const BUILTIN = `abs acos addpath all angle any area arrayfun asin atan atan2 audioread audiowrite axis bar barh bode boxplot butter ceil cell cellfun char clc clear close colorbar colormap conv cos cosh cross csvread cumsum deconv det diag diff disp dot double eig
  erf error errorbar exp eye factorial fclose feedback fft fgetl fieldnames figure fill filter find fix fliplr flipud floor fopen fplot fprintf freqz fscanf fsolve fzero gamma gca gcf get grid hist hold histc ifft imag image imagesc imread imresize imshow
  imwrite ind2sub input int2str integral interp1 inv ishold isempty isfield isnan isnumeric isprime legend length line linspace load log log10 log2 logical loglog logspace lsode lu magic mat2str max mean median mesh meshgrid min mod norm num2str numel nyquist
  ode45 ones patch pause pie plot plot3 polar polyfit polyval primes print printf prod qr quad quiver rand randi randn randperm rank real regexp regexprep rem repmat reshape rgb2gray rlocus roots round save scatter semilogx semilogy set shading sign sin sinh size
  solve sort sound spline sprintf sqrt stairs std stem step strcat strcmp strcmpi strfind strjoin strrep strsplit strtrim struct subplot subs sum surf svd syms tan tanh text textscan tf tic title toc trace trapz triu tril uint8 unique var vertcat view who whos
  xlabel xlim ylabel ylim zeros zlabel`.split(/\s+/);
