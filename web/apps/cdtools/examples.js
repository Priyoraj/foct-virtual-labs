// FoCT Compiler Design Tools: the examples of each tool (the Example lists). During an exam the lab server sends this file empty (server/exam_mode.py, EXAMPLE_STUBS).
// [title, text, input] for grammars and programs; [title, regex, + means or, input] for regular expressions.
export const GRAMMARS = [
  ["Expressions (left recursive)", "E -> E + T | T\nT -> T * F | F\nF -> ( E ) | id", "id + id * id"],
  ["Expressions in LL(1) form", "E -> T E'\nE' -> + T E' | ε\nT -> F T'\nT' -> * F T' | ε\nF -> ( E ) | id", "id + id * id"],
  ["Lab-manual notation (E'->+TE'|#)", "E->TE'\nE'->+TE'|#\nT->FT'\nT'->*FT'|#\nF->(E)|id", "id+id*id"],
  ["Needs left factoring (if-then-else)", "S -> i E t S | i E t S e S | a\nE -> b", "i b t a e a"],
  ["Dangling else: not LL(1)", "S -> i E t S S' | a\nS' -> e S | ε\nE -> b", "i b t i b t a e a"],
  ["Indirect left recursion", "S -> A a | b\nA -> A c | S d | ε", "b d a"],
  ["Balanced parentheses", "S -> ( S ) S | ε", "( ( ) ) ( )"],
  ["a^n b^n", "S -> a S b | a b", "a a b b"],
  ["SLR(1) but not LR(0)", "E -> T + E | T\nT -> id", "id + id + id"],
  ["LALR(1) but not SLR(1)", "S -> L = R | R\nL -> * R | id\nR -> L", "* id = id"],
  ["LR(1) but not LALR(1)", "S -> a A d | b B d | a B e | b A e\nA -> c\nB -> c", "a c e"],
  ["Ambiguous expressions", "E -> E + E | E * E | ( E ) | id", "id + id * id"],
];
export const OP_GRAMMARS = [
  ["Expressions (E + T, T * F)", "E -> E + T | T\nT -> T * F | F\nF -> ( E ) | id", "id + id * id"],
  ["Four operators and ^ (right associative)", "E -> E + T | E - T | T\nT -> T * F | T / F | F\nF -> P ^ F | P\nP -> ( E ) | id", "id - id / id ^ id ^ id"],
  ["Boolean expressions", "B -> B or T | T\nT -> T and F | F\nF -> not F | ( B ) | true | false", "not true or false and true"],
  ["Not an operator grammar: E -> E A E", "E -> E A E | ( E ) | - E | id\nA -> + | - | * | / | ^", "id + id * id"],
  ["Ambiguous: E -> E + E | E * E", "E -> E + E | E * E | ( E ) | id", "id + id * id"],
  ["Assignment and comparison", "S -> id = E\nE -> E < T | T\nT -> T + F | F\nF -> ( E ) | id | num", "id = id + num < id"],
];
export const REGEXES = [
  ["(a|b)*abb", "(a|b)*abb", false, "aababb"],
  ["(a+b)*abb  (textbook +)", "(a+b)*abb", true, "babb"],
  ["(a|b)*a(a|b)", "(a|b)*a(a|b)", false, "abab"],
  ["Identifiers: l(l|d)*", "l(l|d)*", false, "lldl"],
  ["a*b*", "a*b*", false, "aabbb"],
  ["(0|1)*01", "(0|1)*01", false, "11001"],
  ["ab*|ba*", "ab*|ba*", false, "baa"],
  ["Even number of a's", "b*(ab*ab*)*", false, "abba"],
];
export const PROGRAMS = [
  ["a = b * -c + b * -c", "a = b * -c + b * -c"],
  ["Basic block: common subexpressions", "a = b + c\nb = a - d\nc = b + c\nd = a - d"],
  ["x = (a + b) * (a + b) - c / d", "x = (a + b) * (a + b) - c / d"],
  ["Constant folding", "x = 2 * 3 + y\nz = x * (8 - 4) + 10"],
  ["Precedence and powers", "y = a + b * c ^ 2 - (d - e) / f"],
];
