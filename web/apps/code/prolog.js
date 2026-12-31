// Prolog in the code IDE (AI lab): what ide.js asks of a language with a module of its own.
import { EXAMPLES } from "./prolog-examples.js";
import { PrologRunner } from "./runners/prolog.js";

export { EXAMPLES };
export const isProgram = /\.(pl|pro|prolog|plt)$/i;
export const makeRunner = () => new PrologRunner();

export function program(all, active, data) {
  const is = (f) => isProgram.test(f.name), main = all.find((f) => f.name === active && is(f)) || all.find(is);
  if (!main) return { error: "Open or create a .pl file to run." };
  return { files: [...all, ...data.filter((d) => !all.some((f) => f.name === d.name))], main: main.name };
}

export const welcome = `<p>Write facts and rules. <b>Run</b> loads them into SWI-Prolog; then type queries at the <code>?-</code> prompt below, such as <code>parent(gita, X).</code>, with a full stop at the end.
  <b>;</b> shows the next answer.</p>`;

export const help = `<li><b>Run</b> loads the open file, as <code>?- [main].</code> does, and shows the <code>?-</code> prompt here. A query ends with a full stop. After an answer, <code>;</code> asks for the next one, <kbd>Enter</kbd> stops.
    <b>Run</b> again loads the changed program; <code>halt.</code> or <b>Stop</b> ends the session.</li>
  <li>Comments such as <code>% ?- grandparent(X, asha).</code> become buttons above the prompt. Queries in the <b>Input</b> tab, one on each line, are asked first.</li>
  <li><code>read(X)</code> waits for a term with a full stop. <code>trace, goal(X).</code> shows every step. <code>[user].</code> takes clauses that you type, until <kbd>Ctrl</kbd>+<kbd>D</kbd>.</li>
  <li>Another tab: <code>:- [facts].</code> or <code>consult('facts.pl')</code>. The libraries of SWI-Prolog are there: lists, <code>:- use_module(library(clpfd)).</code> for constraints, DCGs, strings, assoc &hellip;, but no windows (XPCE), threads or network.</li>`;

export function register(monaco) {
  monaco.languages.register({ id: "prolog", extensions: [".pl"] });
  monaco.languages.setLanguageConfiguration("prolog", {
    comments: { lineComment: "%", blockComment: ["/*", "*/"] }, brackets: [["(", ")"], ["[", "]"], ["{", "}"]],
    autoClosingPairs: [{ open: "(", close: ")" }, { open: "[", close: "]" }, { open: "{", close: "}" }, { open: '"', close: '"', notIn: ["string", "comment"] }],
    wordPattern: /[A-Za-z_]\w*/, onEnterRules: [{ beforeText: /:-\s*$/, action: { indentAction: monaco.languages.IndentAction.Indent } }, { beforeText: /\.\s*(%.*)?$/, action: { indentAction: monaco.languages.IndentAction.Outdent } }],
  });
  monaco.languages.setMonarchTokensProvider("prolog", {
    words: ["is", "mod", "rem", "div", "xor", "dynamic", "discontiguous", "initialization", "module", "use_module", "table", "multifile", "op"],
    builtin: ["write", "writeln", "print", "nl", "tab", "format", "read", "read_term", "assert", "asserta", "assertz", "retract", "retractall", "abolish", "findall", "bagof", "setof", "forall", "aggregate_all", "between", "succ", "length", "append",
      "member", "memberchk", "reverse", "nth0", "nth1", "last", "msort", "sort", "sum_list", "max_list", "min_list", "maplist", "foldl", "include", "exclude", "atom", "number", "integer", "float", "var", "nonvar", "atomic", "compound", "ground", "atom_codes",
      "atom_chars", "atom_length", "atom_concat", "atomic_list_concat", "number_codes", "char_code", "functor", "arg", "copy_term", "call", "not", "once", "ignore", "fail", "false", "true", "repeat", "halt", "consult", "listing", "string_concat", "string_chars", "split_string", "phrase", "nb_setval", "nb_getval", "b_setval", "b_getval", "trace", "notrace"],
    tokenizer: {
      root: [
        [/%.*$/, "comment"], [/\/\*/, "comment", "@comment"], [/0'(\\.|''|.)/, "string"], [/'/, "string", "@quoted"], [/"/, "string", "@text"], [/`[^`]*`/, "string"],
        [/[A-Z_]\w*/, "variable.predefined"], [/\d+\.\d+([eE][+-]?\d+)?|0x[\da-fA-F]+|0b[01]+|\d+/, "number"],
        [/[a-z]\w*(?=\()/, { cases: { "@words": "keyword", "@builtin": "type.identifier", "@default": "identifier.function" } }], [/[a-z]\w*/, { cases: { "@words": "keyword", "@builtin": "type.identifier", "@default": "identifier" } }],
        [/:-|\?-|-->|->|\*->|\\\+|!|;/, "keyword"], [/[{}()[\]|,]/, "delimiter"], [/[+\-*/\\^<>=~:.?@#&$]+/, "operator"],
      ],
      comment: [[/[^*]+/, "comment"], [/\*\//, "comment", "@pop"], [/\*/, "comment"]],
      quoted: [[/[^\\']+/, "string"], [/\\./, "string.escape"], [/''/, "string"], [/'/, "string", "@pop"]],
      text: [[/[^\\"]+/, "string"], [/\\./, "string.escape"], [/"/, "string", "@pop"]],
    },
  });
}
