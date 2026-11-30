// Lex & Yacc lab: the language entry and its starter programs (the examples are in lexyacc-examples.js).
// Written with String.raw so that backslashes in patterns (\n, \t, \.) stay exactly as typed.

export const WORDCOUNT_L = String.raw`%{
/* Count lines, words and characters.
   Type some text, then press Ctrl+D to end the input. */
#include <stdio.h>
int chars = 0, words = 0, lines = 0;
%}

%%
[a-zA-Z0-9]+    { words++; chars += yyleng; }
\n              { lines++; chars++; }
.               { chars++; }
%%

int yywrap(void) { return 1; }

int main(void)
{
    yylex();
    printf("Lines: %d  Words: %d  Characters: %d\n", lines, words, chars);
    return 0;
}
`;

const NEW_L = String.raw`%{
#include <stdio.h>
%}

%%
.|\n    { ECHO; }
%%

int yywrap(void) { return 1; }

int main(void)
{
    yylex();
    return 0;
}
`;
const NEW_Y = String.raw`%{
#include <stdio.h>
int yylex(void);
void yyerror(const char *s);
%}

%token NUMBER

%%
start : NUMBER
      ;
%%

void yyerror(const char *s) { fprintf(stderr, "error: %s\n", s); }

int main(void)
{
    return yyparse();
}
`;

export const LEX_LANG = {
  id: "lex", name: "Lex & Yacc", title: "Lex & Yacc", monaco: "lex", ext: ".l", main: "wordcount.l",
  accept: ".l,.lex,.y,.yacc,.c,.h,.txt,.in,.dat", runner: "clang", template: WORDCOUNT_L,
  // During an exam, or when the teacher hides the word-count example (the usual first program), start from the skeleton
  exam: { main: "scanner.l", template: NEW_L, hides: "Count lines, words and characters (lex)" },
  newFile: (n) => (/\.(l|lex)$/i.test(n) ? NEW_L : /\.(y|yacc)$/i.test(n) ? NEW_Y : /\.h$/i.test(n) ? "#pragma once\n\n" : ""),
};

/** Syntax colouring for .l and .y files (C plus the lex/yacc sections, %directives and $$/$1). */
export function registerLexYacc(monaco) {
  const ckeywords = ["auto", "break", "case", "char", "const", "continue", "default", "do", "double", "else", "enum", "extern",
    "float", "for", "goto", "if", "int", "long", "register", "return", "short", "signed", "sizeof", "static", "struct",
    "switch", "typedef", "union", "unsigned", "void", "volatile", "while", "ECHO", "BEGIN", "REJECT", "yytext", "yyleng",
    "yylval", "yyin", "yyout", "yyerrok", "yyclearin", "YYACCEPT", "YYABORT", "YYERROR"];
  const head = [
    [/\/\*/, "comment", "@comment"],
    [/\/\/.*$/, "comment"],
    [/^%%/, "keyword"],
    [/^%[{}]/, "keyword"],
    [/^%[a-zA-Z_]+/, "keyword"],
    [/%prec\b/, "keyword"],
    [/\$(\$|-?\d+|<\w+>(\$|-?\d+))/, "variable.predefined"],
    [/"([^"\\\n]|\\.)*"/, "string"],
    [/'([^'\\\n]|\\.)'/, "string"],
    [/^\s*#\s*\w+/, "keyword"],
  ];
  const tail = [
    [/\b\d+(\.\d+)?\b/, "number"],
    [/[A-Za-z_]\w*/, { cases: { "@ckeywords": "keyword", "@default": "identifier" } }],
  ];
  const comment = [[/[^*]+/, "comment"], [/\*\//, "comment", "@pop"], [/\*/, "comment"]];
  monaco.languages.register({ id: "lex", extensions: [".l", ".lex"] });
  monaco.languages.register({ id: "yacc", extensions: [".y", ".yacc"] });
  monaco.languages.setMonarchTokensProvider("lex", { ckeywords, tokenizer: {
    root: [...head, [/\{[A-Za-z_]\w*\}/, "type"], [/\[(\\.|[^\]\\\n])*\]/, "regexp"], [/<[A-Z_a-z]\w*>/, "type"], ...tail], comment } });
  monaco.languages.setMonarchTokensProvider("yacc", { ckeywords, tokenizer: { root: [...head, [/<\w+>/, "type"], ...tail], comment } });
  for (const id of ["lex", "yacc"]) {
    monaco.languages.setLanguageConfiguration(id, {
      comments: { lineComment: "//", blockComment: ["/*", "*/"] },
      brackets: [["{", "}"], ["[", "]"], ["(", ")"]],
      autoClosingPairs: [{ open: "{", close: "}" }, { open: "[", close: "]" }, { open: "(", close: ")" }, { open: '"', close: '"', notIn: ["string"] }],
    });
  }
}
