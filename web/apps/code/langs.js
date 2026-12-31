// Language definitions and starter templates for the FoCT code IDE (the examples are in examples.js).
import { LEX_LANG } from "./lexyacc-lang.js";

export const C_HELLO = `#include <stdio.h>

int main(void) {
    printf("Hello, World!\\n");
    return 0;
}
`;

export const CPP_HELLO = `#include <iostream>
using namespace std;

int main() {
    cout << "Hello, World!" << endl;
    return 0;
}
`;

export const JAVA_HELLO = `public class Main {
    public static void main(String[] args) {
        System.out.println("Hello, World!");
    }
}
`;

export const PY_HELLO = `print("Hello, World!")
`;

export const R_HELLO = `print("Hello, World!")
`;

export const LANGS = {
  c: {
    id: "c", name: "C", title: "C Programming", monaco: "c", ext: ".c", main: "main.c",
    accept: ".c,.h,.txt,.csv,.dat,.in", runner: "clang", template: C_HELLO,
    newFile: (n) => n.endsWith(".h") ? `#ifndef ${guard(n)}\n#define ${guard(n)}\n\n\n\n#endif\n` : "",
  },
  cpp: {
    id: "cpp", name: "C++", title: "C++ Programming", monaco: "cpp", ext: ".cpp", main: "main.cpp",
    accept: ".cpp,.cc,.cxx,.h,.hpp,.txt,.csv,.dat,.in", runner: "clang", template: CPP_HELLO,
    newFile: (n) => /\.(h|hpp)$/.test(n) ? `#pragma once\n\n` : "",
  },
  java: {
    id: "java", name: "Java", title: "Java Programming", monaco: "java", ext: ".java", main: "Main.java",
    accept: ".java,.txt,.csv", runner: "java", template: JAVA_HELLO,
    newFile: (n) => {
      const cls = n.replace(/\.java$/, "");
      return /^[A-Za-z_$][\w$]*$/.test(cls) ? `public class ${cls} {\n\n}\n` : "";
    },
  },
  python: {
    id: "python", name: "Python", title: "Python IDE", monaco: "python", ext: ".py", main: "main.py",
    accept: ".py,.txt,.csv,.json,.dat,.in,.tsv,.xlsx,.xls,.png,.jpg,.jpeg,.pkl,.npy,.parquet,.db,.zip", runner: "python", template: PY_HELLO,
    readData: (n) => (/\.xlsx?$/i.test(n) ? `pd.read_excel("${n}")` : /\.csv$/i.test(n) ? `pd.read_csv("${n}")` : `open("${n}", "rb")`),
    newFile: () => "",
  },
  r: {
    id: "r", name: "R", title: "R Programming", monaco: "r", ext: ".R", main: "main.R",
    accept: ".R,.r,.txt,.csv,.json,.dat,.in,.tsv,.xlsx,.xls,.rds,.rda,.rdata,.sav,.dta", runner: "r", template: R_HELLO,
    readData: (n) => (/\.xlsx?$/i.test(n) ? `readxl::read_excel("${n}")` : /\.rds$/i.test(n) ? `readRDS("${n}")` : /\.(rda|rdata)$/i.test(n) ? `load("${n}")`
      : /\.sav$/i.test(n) ? `haven::read_sav("${n}")` : /\.dta$/i.test(n) ? `haven::read_dta("${n}")` : `read.csv("${n}")`),
    newFile: () => "",
  },
};

// Languages that bring a module of their own (own: runner, examples, help ...), which loads only with them
const VERILOG_HELLO = `// An AND gate and its test bench. Run simulates; the Waves panel shows the signals.
module and_gate(input a, input b, output y);
  assign y = a & b;
endmodule

module test;
  reg a, b;
  wire y;

  and_gate g1(a, b, y);

  initial begin
    $display(" a b | y");
    $monitor(" %b %b | %b", a, b, y);
    a = 0; b = 0;
    #10 b = 1;
    #10 a = 1; b = 0;
    #10 b = 1;
    #10 $finish;
  end
endmodule
`;
LANGS.verilog = {
  id: "verilog", name: "Verilog", title: "Digital Design (Verilog)", monaco: "systemverilog", ext: ".v", main: "main.v", own: "./verilog.js",
  accept: ".v,.sv,.vh,.svh,.mem,.hex,.txt,.dat", runner: "verilog", template: VERILOG_HELLO, snippet: "always",
  newFile: (n) => (/_?(tb|test)\.s?v$/i.test(n) ? `module ${n.replace(/\.\w+$/, "").replace(/\W/g, "_")};\n\n  initial begin\n\n    #100 $finish;\n  end\nendmodule\n`
    : /\.s?v$/i.test(n) ? `module ${n.replace(/\.\w+$/, "").replace(/\W/g, "_")}();\n\nendmodule\n` : ""),
};

const PROLOG_HELLO = `% A small family. Run loads the program; then type queries at the ?- prompt,
% or click one of these:
%   ?- parent(gita, X).
%   ?- grandparent(X, Z).

parent(gita, ravi).
parent(gita, meena).
parent(ravi, asha).

grandparent(X, Z) :- parent(X, Y), parent(Y, Z).
`;
LANGS.prolog = {
  id: "prolog", name: "Prolog", title: "AI with Prolog", monaco: "prolog", ext: ".pl", main: "main.pl", own: "./prolog.js", interpreted: true, session: true,
  accept: ".pl,.pro,.prolog,.plt,.txt,.csv,.dat", runner: "prolog", template: PROLOG_HELLO, snippet: "findall", newFile: () => "",
};

function guard(n) {
  return n.toUpperCase().replace(/[^A-Z0-9]/g, "_");
}

export function langFromFile(name) {
  const n = name.toLowerCase();
  if (n.endsWith(".py")) return "python";
  if (n.endsWith(".r")) return "r";
  if (n.endsWith(".java")) return "java";
  if (/\.(cpp|cc|cxx|hpp|hh)$/.test(n)) return "cpp";
  if (/\.(c|h)$/.test(n)) return "c";
  return null;
}

export function monacoLanguageFor(name, fallback) {
  const n = name.toLowerCase();
  if (/\.(l|lex)$/.test(n)) return "lex";
  if (/\.(y|yacc)$/.test(n)) return "yacc";
  if (/\.(v|sv|vh|svh)$/.test(n)) return "systemverilog";
  if (/\.(pl|pro|prolog|plt)$/.test(n)) return "prolog";
  if (n.endsWith(".py")) return "python";
  if (n.endsWith(".r")) return "r";
  if (n.endsWith(".java")) return "java";
  if (/\.(cpp|cc|cxx|hpp|hh)$/.test(n)) return "cpp";
  if (/\.(c|h)$/.test(n)) return fallback === "cpp" ? "cpp" : "c";
  if (n.endsWith(".json")) return "json";
  if (n.endsWith(".md")) return "markdown";
  if (n.endsWith(".html") || n.endsWith(".htm")) return "html";
  return "plaintext";
}

LANGS.lex = LEX_LANG;
