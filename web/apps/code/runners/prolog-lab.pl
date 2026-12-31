/* FoCT Virtual Labs: what the Prolog lab adds to SWI-Prolog in the browser (prolog-worker.js loads this file first).
   - read/1, get_char/1, read_line_to_string/2 ... get their text from the output panel. The query waits for a line with
     await/2: a browser cannot stop a program in the middle of a C function.
   - solve/4 answers the queries of the ?- prompt, one solution after the other, written as SWI-Prolog's own prompt does. */
:- module(foct, []).
:- use_module(library(wasm)).
:- use_module(library(lists)).
:- use_module(library(readutil)).
:- use_module(library(apply)).

:- dynamic pending/1.
pending([]).                                   % what was typed and not read yet, as codes
take(Codes) :- retract(pending(Codes)), !.
keep(Codes) :- retractall(pending(_)), assertz(pending(Codes)).

%!  more(+Prompt) asks for a line and puts it behind the pending text. Fails at the end of the input (Ctrl+D).
more(Prompt) :-
    flush_output(user_output),
    P := foctLine(#Prompt),
    await(P, Line),
    Line \== false,
    string_codes(Line, New),
    take(Old),
    append(Old, New, All),
    keep(All).

typed(S) :- S == user_input, !.
typed(S) :- stream_property(U, alias(user_input)), S == U.
typed :- current_input(S), typed(S).
prompt_now(P) :-                               % |: only at the start of a line, not after write('Your age: ')
    prompt(P0, P0),
    (   memberchk(P0, ['', '|: ']) -> ( line_position(user_output, 0) -> P = '|: ' ; P = '' ) ; P = P0 ).

% ---- terms: read/1
%!  clause_end(+Codes, -Clause, -Rest) splits at the full stop that ends a term. Fails when there is none yet.
clause_end(Codes, Clause, Rest) :- scan(Codes, Codes, Clause, Rest).
scan([0'%|T], All, C, R) :- !, append(_, [0'\n|T1], T), !, scan(T1, All, C, R).
scan([0'/, 0'*|T], All, C, R) :- !, append(_, [0'*, 0'/|T1], T), !, scan(T1, All, C, R).
scan([0'0, 0'', _|T], All, C, R) :- !, scan(T, All, C, R).
scan([Q|T], All, C, R) :- memberchk(Q, [0'', 0'", 0'`]), !, quoted(T, Q, T1), scan(T1, All, C, R).
scan([X, 0'.|T], All, C, R) :- code_type(X, prolog_symbol), !, symbols([0'.|T], T1), scan(T1, All, C, R).
scan([0'.|T], All, C, R) :- ( T = [] ; T = [W|_], ( code_type(W, space) ; W == 0'% ) ), !, append(C, T, All), length(T, N), length(All, M), length(C, K), K is M - N, !, R = T.
scan([_|T], All, C, R) :- scan(T, All, C, R).
quoted([0'\\, _|T], Q, R) :- !, quoted(T, Q, R).
quoted([Q, Q|T], Q, R) :- !, quoted(T, Q, R).
quoted([Q|T], Q, T) :- !.
quoted([_|T], Q, R) :- quoted(T, Q, R).
symbols([X|T], R) :- code_type(X, prolog_symbol), !, symbols(T, R).
symbols(T, T).

read_clause_text(Prompt, Text) :-
    pending(Codes),
    (   clause_end(Codes, Clause, Rest) -> keep(Rest), string_codes(Text, Clause)
    ;   more(Prompt) -> read_clause_text('|    ', Text)
    ;   keep([]), Text = "end_of_file."
    ).

read_(X) :- typed, !, read_term_(X, []).
read_(X) :- system:read(X).
read_(S, X) :- typed(S), !, read_term_(X, []).
read_(S, X) :- system:read(S, X).
read_term_in(X, O) :- typed, !, read_term_(X, O).
read_term_in(X, O) :- system:read_term(X, O).
read_term_in(S, X, O) :- typed(S), !, read_term_(X, O).
read_term_in(S, X, O) :- system:read_term(S, X, O).
read_term_(X, Options) :-
    prompt_now(P),
    read_clause_text(P, Text),
    setup_call_cleanup(open_string(Text, S), system:read_term(S, X, [module(user)|Options]), close(S)).

% ---- characters and lines
next(Peek, C) :-
    pending(Codes),
    (   Codes = [C0|T] -> C = C0, ( Peek == true -> true ; keep(T) )
    ;   prompt_now(P), more(P) -> next(Peek, C)
    ;   C = -1
    ).
char(-1, end_of_file) :- !.
char(C, A) :- char_code(A, C).
get_code_(C) :- typed, !, next(false, C).
get_code_(C) :- system:get_code(C).
get_code_(S, C) :- typed(S), !, next(false, C).
get_code_(S, C) :- system:get_code(S, C).
get_char_(A) :- typed, !, next(false, C), char(C, A).
get_char_(A) :- system:get_char(A).
get_char_(S, A) :- typed(S), !, next(false, C), char(C, A).
get_char_(S, A) :- system:get_char(S, A).
peek_char_(A) :- typed, !, next(true, C), char(C, A).
peek_char_(A) :- system:peek_char(A).
get_(C) :- get_code_(C0), ( C0 \== -1, code_type(C0, space) -> get_(C) ; C = C0 ).

line_codes(end) :- pending([]), prompt_now(P), \+ more(P), !.
line_codes(Line) :-
    pending(Codes),
    (   append(Line0, [0'\n|Rest], Codes) -> keep(Rest), ( append(Line, [0'\r], Line0) -> true ; Line = Line0 )
    ;   prompt_now(P), more(P) -> line_codes(Line)
    ;   keep([]), Line = Codes
    ).
line_string_(S, X) :- typed(S), !, line_codes(C), ( C == end -> X = end_of_file ; string_codes(X, C) ).
line_string_(S, X) :- readutil:read_line_to_string(S, X).
line_codes_(S, X) :- typed(S), !, line_codes(C), ( C == end -> X = -1 ; X = C ).
line_codes_(S, X) :- readutil:read_line_to_codes(S, X).
get_single_char_(C) :- next(false, C0), ( C0 == 0'\n, pending([_|_]) -> get_single_char_(C) ; C = C0 ), take(_), keep([]).

halt_(N) :- flush_output(user_output), P := foctHalt(N), await(P, _).

:- multifile user:goal_expansion/2.
:- dynamic user:goal_expansion/2.
user:goal_expansion(G, foct:E) :- foct:other(G, E).
other(read(X), read_(X)).
other(read(S, X), read_(S, X)).
other(read_term(X, O), read_term_in(X, O)).
other(read_term(S, X, O), read_term_in(S, X, O)).
other(get_code(C), get_code_(C)).
other(get_code(S, C), get_code_(S, C)).
other(get0(C), get_code_(C)).
other(get(C), get_(C)).
other(get_char(C), get_char_(C)).
other(get_char(S, C), get_char_(S, C)).
other(peek_char(C), peek_char_(C)).
other(get_single_char(C), get_single_char_(C)).
other(read_line_to_string(S, X), line_string_(S, X)).
other(read_line_to_codes(S, X), line_codes_(S, X)).
other(halt, halt_(0)).
other(halt(N), halt_(N)).
other([user], consult_user).
other(consult(user), consult_user).

%!  consult_user: clauses typed after [user]. up to end_of_file or Ctrl+D
consult_user :-
    prompt(Old, '|: '),
    repeat,
    read_term_(T, []),
    (   T == end_of_file -> !, prompt(_, Old)
    ;   expand_term(T, C), add(C), fail
    ).
add([]) :- !.
add([C|T]) :- !, add(C), add(T).
add((:- G)) :- !, ( catch(user:G, E, (print_message(error, E), fail)) -> true ; format(user_error, "Warning: goal (directive) failed~n", []) ).
add(C) :- expand_clause(C, X), assertz(user:X).
expand_clause((H :- B), (H :- X)) :- !, expand_goal(user:B, X0), ( X0 = user:X -> true ; X = X0 ).
expand_clause(C, C).

% ---- the ?- prompt
%!  solve(+Text, -Answer, -More, -Error): More is true when there may be another answer
solve(Text, Answer, More, Error) :-
    catch(solve_(Text, Answer, More), E, true),
    notrace, nodebug,
    flush_output(user_output),
    (   var(E) -> Error = false
    ;   E = foct_empty -> Error = empty, Answer = "", More = false
    ;   without_us(Text, E, E1), print_message(error, E1), flush_output(user_error), Error = true, Answer = "", More = false
    ).
without_us(Text, error(syntax_error(M), stream(_, _, _, At)), error(syntax_error(M), string(Text, At))) :- !.
without_us(_, error(F, context(_:P, M)), error(F, context(_, M))) :- memberchk(P, [call_cleanup/2, setup_call_cleanup/3, catch/3]), !.
without_us(_, E, E).
solve_(Text, Answer, More) :-
    setup_call_cleanup(open_string(Text, S), system:read_term(S, Goal, [variable_names(Names), module(user)]), close(S)),
    ( Goal == end_of_file -> throw(foct_empty) ; true ),
    ( Goal = (?- G1) -> true ; G1 = Goal ),
    expand_goal(user:G1, G2),
    call_cleanup(G2, Done = true),
    answer(Names, Answer),
    ( Done == true -> More = false ; More = true ).

%!  answer(+Names, -Text): the values of the variables, X = 1,\nY = [a, b]
answer(Names0, Text) :-
    exclude(hidden, Names0, Names),
    maplist(arg(2), Names, Values),
    copy_term(Values, Copies, Goals),
    maplist([N = _, C, N = C]>>true, Names, Copies, Pairs),
    group(Pairs, Groups),
    maplist(own_name, Groups),
    term_variables(Groups-Goals, Rest),
    other_names(Rest, Groups-Goals, 0),
    findall(L, (member(G, Groups), line(G, L)), Lines0),
    findall(L, (member(R, Goals), residual(R, L)), Lines1),
    append(Lines0, Lines1, Lines),
    ( Lines == [] -> Text = "true" ; atomic_list_concat(Lines, ',\n', A), atom_string(A, Text) ).
hidden(N = _) :- sub_atom(N, 0, _, _, '_').
hidden(_ = V) :- var(V), fail.

% variables with the same value stand together: X = Y, Y = 1
group([], []).
group([N = V|T], [g([N|Ns], V)|Gs]) :- same(T, V, Ns, Rest), group(Rest, Gs).
same([], _, [], []).
same([N = W|T], V, [N|Ns], R) :- W == V, !, same(T, V, Ns, R).
same([P|T], V, Ns, [P|R]) :- same(T, V, Ns, R).
own_name(g(Ns, V)) :- var(V), !, last(Ns, N), V = '$VAR'(N).
own_name(_).
other_names([], _, _).
other_names([V|T], In, I) :-
    (   occurrences(In, V, 1) -> V = '$VAR'('_'), J = I
    ;   J is I + 1, C is 0'A + I mod 26, ( I < 26 -> format(atom(N), '_~c', [C]) ; K is I // 26, format(atom(N), '_~c~d', [C, K]) ), V = '$VAR'(N)
    ),
    other_names(T, In, J).
occurrences(In, V, N) :- aggregate_all(count, (sub_term_var(In, X), X == V), N).
sub_term_var(T, T) :- var(T), !.
sub_term_var(T, V) :- compound(T), arg(_, T, A), sub_term_var(A, V).

line(g([N], '$VAR'(M)), _) :- N == M, !, fail.
line(g(Ns, V), Line) :-
    atomic_list_concat(Ns, ' = ', Left),
    (   V = '$VAR'(M), last(Ns, M) -> Line = Left
    ;   format(atom(Line), '~w = ~W', [Left, V, [quoted(true), portray(true), numbervars(true), spacing(next_argument), priority(699), max_depth(120)]])
    ).
residual(G, Line) :-
    ( G = clpfd:G1 -> true ; G = _:G1 -> true ; G1 = G ),
    format(atom(Line), '~W', [G1, [quoted(true), portray(true), numbervars(true), spacing(next_argument), priority(999)]]).

% ---- loading the program
%!  load(+File): as [File]. at the prompt, with the messages for the lab
load(File) :-
    set_stream(user_output, buffer(line)),
    set_prolog_flag(stack_limit, 268435456),
    set_prolog_flag(verbose_load, silent),
    catch(load_files(user:File, [silent(true)]), E, print_message(error, E)),
    flush_output(user_output),
    flush_output(user_error).

% trace: every step of the program's own predicates, without asking after each one
:- multifile user:prolog_trace_interception/4.
:- dynamic user:prolog_trace_interception/4.
user:prolog_trace_interception(Port, Frame, _, continue) :- foct:step(Port, Frame).
step(Port, Frame) :-
    port(Port, Name),
    prolog_frame_attribute(Frame, goal, G0),
    ( G0 = user:G -> true ; G = G0 ),
    \+ ours(G),
    prolog_frame_attribute(Frame, level, L),
    !,
    \+ \+ ( term_variables(G, Vs), bind_names(Vs, 0),
            format(user_error, '~w~t~8|(~d) ~W~n', [Name, L, G, [quoted(true), portray(true), numbervars(true), max_depth(30), spacing(next_argument)]]) ).
step(_, _).
port(call, 'Call:').
port(exit, 'Exit:').
port(fail, 'Fail:').
port(redo(_), 'Redo:').
port(exception(_), 'Error:').
ours(foct:_).
ours(system:G) :- functor(G, N, _), memberchk(N, [notrace, nodebug, trace, catch, call_cleanup, setup_call_cleanup, '$sig_atomic']).
ours(notrace).
bind_names([], _).
bind_names([V|T], I) :- C is 0'A + I mod 26, K is I // 26, ( K =:= 0 -> format(atom(N), '_~c', [C]) ; format(atom(N), '_~c~d', [C, K]) ), V = '$VAR'(N), J is I + 1, bind_names(T, J).
:- set_prolog_flag(message_context, []).
