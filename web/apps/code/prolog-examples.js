// Examples of Prolog: { title: program }. Comments such as  % ?- likes(X, tea).  become buttons above the ?- prompt.
export const EXAMPLES = {
  "Facts and queries": `% Facts and simple queries. Press Run, then click a query or type your own.
%   ?- likes(ram, tea).
%   ?- likes(X, tea).
%   ?- likes(sita, What).
%   ?- likes(X, Y), \\+ X = ram.
%   ?- friends(ram, F).

likes(ram, tea).
likes(ram, cricket).
likes(sita, music).
likes(sita, tea).
likes(gopal, cricket).

% Two people are friends when they like the same thing.
friends(X, Y) :-
    likes(X, Thing),
    likes(Y, Thing),
    X \\= Y.
`,

  "Family tree": `% Family relations from three kinds of facts
%   ?- father(X, ravi).
%   ?- grandparent(G, asha).
%   ?- brother(B, meena).
%   ?- ancestor(A, asha).
%   ?- findall(C, parent(gopal, C), Children).

male(gopal).   male(ravi).   male(arun).
female(gita).  female(meena). female(sunita). female(asha).

parent(gopal, ravi).   parent(gita, ravi).
parent(gopal, meena).  parent(gita, meena).
parent(ravi, asha).    parent(sunita, asha).
parent(ravi, arun).    parent(sunita, arun).

father(F, C) :- parent(F, C), male(F).
mother(M, C) :- parent(M, C), female(M).
grandparent(G, C) :- parent(G, P), parent(P, C).
sibling(X, Y) :- father(F, X), father(F, Y), X \\= Y.
brother(B, X) :- sibling(B, X), male(B).
sister(S, X)  :- sibling(S, X), female(S).
aunt(A, C)    :- parent(P, C), sister(A, P).

% recursion: a parent is an ancestor, and so is an ancestor of a parent
ancestor(A, X) :- parent(A, X).
ancestor(A, X) :- parent(A, P), ancestor(P, X).
`,

  "Factorial, Fibonacci, GCD, primes": `% Arithmetic: "is" calculates what stands on its right side.
%   ?- factorial(5, F).
%   ?- fib(20, F).
%   ?- gcd(48, 36, G).
%   ?- prime(97).
%   ?- findall(P, (between(1, 50, P), prime(P)), List).
%   ?- trace, factorial(3, F).

factorial(0, 1) :- !.                  % the cut: no other rule for 0
factorial(N, F) :-
    N > 0,
    M is N - 1,
    factorial(M, G),
    F is N * G.

fib(0, 0) :- !.
fib(1, 1) :- !.
fib(N, F) :-
    A is N - 1, B is N - 2,
    fib(A, X), fib(B, Y),
    F is X + Y.

gcd(A, 0, A) :- !.
gcd(A, B, G) :- R is A mod B, gcd(B, R, G).

prime(2).
prime(N) :- N > 2, N mod 2 =\\= 0, \\+ divisor(N, 3).

divisor(N, D) :- N mod D =:= 0, D < N.
divisor(N, D) :- D * D < N, E is D + 2, divisor(N, E).
`,

  "Lists: member, append, reverse, length": `% Lists written by hand. SWI-Prolog has these predicates too, without the "my_".
%   ?- my_member(X, [a, b, c]).
%   ?- my_append([1, 2], [3, 4], L).
%   ?- my_append(X, Y, [1, 2, 3]).
%   ?- my_reverse([1, 2, 3, 4], R).
%   ?- my_length([a, b, c], N).
%   ?- delete_one(b, [a, b, c, b], L).
%   ?- palindrome([m, a, d, a, m]).

my_member(X, [X | _]).                 % X is the first element
my_member(X, [_ | T]) :- my_member(X, T).

my_append([], L, L).
my_append([H | T], L, [H | R]) :- my_append(T, L, R).

my_length([], 0).
my_length([_ | T], N) :- my_length(T, M), N is M + 1.

my_reverse(L, R) :- turn(L, [], R).    % with a second list that collects
turn([], R, R).
turn([H | T], Done, R) :- turn(T, [H | Done], R).

delete_one(X, [X | T], T).
delete_one(X, [H | T], [H | R]) :- delete_one(X, T, R).

palindrome(L) :- my_reverse(L, L).
`,

  "Lists: sum, maximum, sorting": `%   ?- sum([3, 1, 4, 1, 5], S).
%   ?- maximum([3, 9, 4], M).
%   ?- bubble_sort([5, 2, 8, 1, 9, 3], S).
%   ?- insertion_sort([5, 2, 8, 1, 9, 3], S).
%   ?- quick_sort([5, 2, 8, 1, 9, 3], S).

sum([], 0).
sum([H | T], S) :- sum(T, R), S is H + R.

maximum([X], X) :- !.
maximum([H | T], M) :- maximum(T, N), ( H > N -> M = H ; M = N ).

% change two neighbours in the wrong order, until there are none
bubble_sort(L, S) :- append(X, [A, B | Y], L), A > B, !, append(X, [B, A | Y], M), bubble_sort(M, S).
bubble_sort(L, L).

insertion_sort([], []).
insertion_sort([H | T], S) :- insertion_sort(T, R), insert(H, R, S).
insert(X, [Y | T], [Y | R]) :- X > Y, !, insert(X, T, R).
insert(X, L, [X | L]).

quick_sort([], []).
quick_sort([P | T], S) :-
    split(P, T, Small, Large),
    quick_sort(Small, A),
    quick_sort(Large, B),
    append(A, [P | B], S).
split(_, [], [], []).
split(P, [X | T], [X | S], L) :- X =< P, !, split(P, T, S, L).
split(P, [X | T], S, [X | L]) :- split(P, T, S, L).
`,

  "Tower of Hanoi": `%   ?- hanoi(3).
%   ?- moves(10, N).

hanoi(N) :- move(N, left, right, middle).

move(0, _, _, _) :- !.
move(N, From, To, Spare) :-
    M is N - 1,
    move(M, From, Spare, To),
    format("Disk ~w: ~w -> ~w~n", [N, From, To]),
    move(M, Spare, To, From).

moves(0, 0) :- !.
moves(N, X) :- M is N - 1, moves(M, Y), X is 2 * Y + 1.
`,

  "N queens": `% Queens on a board: no two in one row, column or diagonal. The list has the row of the queen in each column.
%   ?- queens(6, Q).
%   ?- queens(8, Q), board(Q).
%   ?- findall(Q, queens(6, Q), All), length(All, N).

queens(N, Queens) :-
    numlist(1, N, Rows),
    permutation(Rows, Queens),           % a permutation: rows and columns are all different
    safe(Queens).

safe([]).
safe([Q | Rest]) :- no_attack(Q, Rest, 1), safe(Rest).

no_attack(_, [], _).
no_attack(Q, [Q1 | Rest], D) :-
    abs(Q - Q1) =\\= D,                   % not on a diagonal
    D1 is D + 1,
    no_attack(Q, Rest, D1).

board(Queens) :-
    length(Queens, N),
    forall(between(1, N, Row),
           ( forall(member(Q, Queens), ( Q =:= Row -> write(' Q') ; write(' .') )), nl )).
`,

  "Water jug problem (breadth-first search)": `% Two jugs of 4 and 3 litres, no marks on them. How to get 2 litres into the first one?
%   ?- solve(Path), show(Path).

capacity(4, 3).

start(jugs(0, 0)).
goal(jugs(2, _)).

step(jugs(_, B), jugs(4, B), 'fill the first jug').
step(jugs(A, _), jugs(A, 3), 'fill the second jug').
step(jugs(_, B), jugs(0, B), 'empty the first jug').
step(jugs(A, _), jugs(A, 0), 'empty the second jug').
step(jugs(A, B), jugs(C, D), 'pour the second into the first') :- B > 0, C is min(4, A + B), D is B - (C - A), C > A.
step(jugs(A, B), jugs(C, D), 'pour the first into the second') :- A > 0, D is min(3, A + B), C is A - (D - B), D > B.

% breadth-first: a queue of paths, so the first path that arrives is a shortest one
solve(Path) :- start(S), bfs([[S - start]], [S], P), reverse(P, Path).

bfs([[S - How | T] | _], _, [S - How | T]) :- goal(S), !.
bfs([[S - How | T] | Queue], Seen, Path) :-
    findall(N - Action, ( step(S, N, Action), \\+ member(N, Seen) ), Next),
    findall([X, S - How | T], member(X, Next), New),
    findall(N, member(N - _, Next), States),
    append(Queue, New, Queue1),
    append(Seen, States, Seen1),
    bfs(Queue1, Seen1, Path).

show(Path) :- forall(member(jugs(A, B) - How, Path), format("~w and ~w litres   (~w)~n", [A, B, How])).
`,

  "Monkey and banana": `% A monkey at the door, a box at the window, a banana in the middle of the ceiling
%   ?- plan(Actions).
%   ?- plan(Actions), print_plan(Actions).

% state(where the monkey is, floor or box, where the box is, has the banana or not)
move(state(middle, box, middle, no), grasp, state(middle, box, middle, yes)).
move(state(P, floor, P, H), climb, state(P, box, P, H)).
move(state(P, floor, P, H), push(P, Q), state(Q, floor, Q, H)) :- member(Q, [middle, door]), P \\= Q.
move(state(P, floor, B, H), walk(P, B), state(B, floor, B, H)) :- P \\= B.

can_get(state(_, _, _, yes), []).
can_get(S1, [Action | Rest]) :- move(S1, Action, S2), can_get(S2, Rest).

plan(Actions) :-
    length(Actions, _),                       % tries plans of 0, 1, 2 ... actions
    can_get(state(door, floor, window, no), Actions), !.

print_plan(Actions) :- forall(nth1(I, Actions, A), format("~w. ~w~n", [I, A])).
`,

  "Map colouring": `% Neighbouring states of North-East India get different colours. Three are enough.
%   ?- colouring(Colours).
%   ?- colouring(C), forall(member(S - Col, C), format("~w: ~w~n", [S, Col])).

colour(red).
colour(green).
colour(blue).

different(X, Y) :- colour(X), colour(Y), X \\= Y.

colouring([assam - AS, arunachal - AR, nagaland - NL, manipur - MN, mizoram - MZ, tripura - TR, meghalaya - ML]) :-
    different(AS, AR), different(AS, NL), different(AS, MN), different(AS, MZ),
    different(AS, TR), different(AS, ML),
    different(AR, NL), different(NL, MN), different(MN, MZ), different(MZ, TR).
`,

  "Graph search: all paths and shortest path": `% A road map with distances
%   ?- path(guwahati, imphal, Path, Km).
%   ?- shortest(guwahati, imphal, Path, Km).
%   ?- reachable(shillong, X).

road(guwahati, shillong, 100).
road(guwahati, tezpur, 180).
road(guwahati, dimapur, 280).
road(tezpur, jorhat, 170).
road(jorhat, dimapur, 130).
road(dimapur, kohima, 75).
road(kohima, imphal, 140).
road(shillong, silchar, 210).
road(silchar, imphal, 260).

connected(A, B, D) :- road(A, B, D) ; road(B, A, D).      % both directions

path(A, B, Path, Km) :- walk(A, B, [A], P, Km), reverse(P, Path).

walk(B, B, Seen, Seen, 0).
walk(A, B, Seen, Path, Km) :-
    connected(A, C, D),
    \\+ member(C, Seen),                                   % not in a circle
    walk(C, B, [C | Seen], Path, Rest),
    Km is D + Rest.

shortest(A, B, Path, Km) :-
    findall(K - P, path(A, B, P, K), All),
    keysort(All, [Km - Path | _]).

reachable(A, X) :- setof(Y, P^K^( path(A, Y, P, K), Y \\= A ), L), member(X, L).
`,

  "Expert system: which animal is it?": `% Asks questions and draws conclusions. Answer with  yes.  or  no.  (with the full stop).
%   ?- identify.

:- dynamic known/2.

identify :-
    retractall(known(_, _)),
    (   animal(A) -> format("I think it is a ~w.~n", [A])
    ;   writeln("I do not know this animal.")
    ).

animal(tiger)    :- mammal, carnivore, ask("Does it have black stripes").
animal(leopard)  :- mammal, carnivore, ask("Does it have dark spots").
animal(elephant) :- mammal, ask("Does it have a trunk").
animal(rhino)    :- mammal, ask("Does it have a horn on its nose").
animal(peacock)  :- bird, ask("Does it have a long colourful tail").
animal(penguin)  :- bird, \\+ ask("Can it fly").
animal(snake)    :- \\+ mammal, \\+ bird, \\+ ask("Does it have legs").

mammal    :- ask("Does it give milk").
bird      :- \\+ mammal, ask("Does it have feathers").
carnivore :- ask("Does it eat meat").

% each question only once: the answer is remembered
ask(Question) :- known(Question, Answer), !, Answer == yes.
ask(Question) :-
    format("~s? ", [Question]),
    read(Answer),
    assertz(known(Question, Answer)),
    Answer == yes.
`,

  "Grammar: sentences and a calculator (DCG)": `% -->  writes grammar rules (definite clause grammars)
%   ?- phrase(sentence(Tree), [the, cat, sees, a, mouse]).
%   ?- phrase(sentence(_), S).
%   ?- calculate("2 + 3 * (4 - 1)", X).

sentence(s(NP, VP)) --> noun_phrase(NP), verb_phrase(VP).
noun_phrase(np(D, N)) --> determiner(D), noun(N).
verb_phrase(vp(V, NP)) --> verb(V), noun_phrase(NP).
determiner(d(X)) --> [X], { member(X, [the, a]) }.
noun(n(X)) --> [X], { member(X, [cat, mouse, dog]) }.
verb(v(X)) --> [X], { member(X, [sees, likes]) }.

% ---- arithmetic: * and / bind stronger than + and -
:- use_module(library(dcg/basics)).

calculate(Text, X) :- string_codes(Text, Codes), phrase(expression(X), Codes).

expression(X) --> term(A), more_terms(A, X).
more_terms(A, X) --> blanks, "+", !, term(B), { C is A + B }, more_terms(C, X).
more_terms(A, X) --> blanks, "-", !, term(B), { C is A - B }, more_terms(C, X).
more_terms(X, X) --> blanks.
term(X) --> factor(A), more_factors(A, X).
more_factors(A, X) --> blanks, "*", !, factor(B), { C is A * B }, more_factors(C, X).
more_factors(A, X) --> blanks, "/", !, factor(B), { C is A / B }, more_factors(C, X).
more_factors(X, X) --> [].
factor(X) --> blanks, number(X), !.
factor(X) --> blanks, "(", expression(X), blanks, ")".
`,

  "Constraints: SEND + MORE = MONEY, Sudoku": `% With library(clpfd) we say what must hold, and Prolog finds the numbers.
%   ?- send_more(S, E, N, D, M, O, R, Y).
%   ?- X #> 3, X #< 7, X #\\= 5, label([X]).
%   ?- puzzle(P), sudoku(P), maplist(show_row, P).

:- use_module(library(clpfd)).

send_more(S, E, N, D, M, O, R, Y) :-
    Vars = [S, E, N, D, M, O, R, Y],
    Vars ins 0..9,
    all_different(Vars),
              1000*S + 100*E + 10*N + D
            + 1000*M + 100*O + 10*R + E
    #= 10000*M + 1000*O + 100*N + 10*E + Y,
    S #\\= 0, M #\\= 0,
    label(Vars).

sudoku(Rows) :-
    append(Rows, Vars), Vars ins 1..9,
    maplist(all_distinct, Rows),
    transpose(Rows, Columns),
    maplist(all_distinct, Columns),
    Rows = [A, B, C, D, E, F, G, H, I],
    blocks(A, B, C), blocks(D, E, F), blocks(G, H, I),
    maplist(label, Rows).

blocks([], [], []).
blocks([A, B, C | T1], [D, E, F | T2], [G, H, I | T3]) :-
    all_distinct([A, B, C, D, E, F, G, H, I]),
    blocks(T1, T2, T3).

puzzle([[5, 3, _, _, 7, _, _, _, _],
        [6, _, _, 1, 9, 5, _, _, _],
        [_, 9, 8, _, _, _, _, 6, _],
        [8, _, _, _, 6, _, _, _, 3],
        [4, _, _, 8, _, 3, _, _, 1],
        [7, _, _, _, 2, _, _, _, 6],
        [_, 6, _, _, _, _, 2, 8, _],
        [_, _, _, 4, 1, 9, _, _, 5],
        [_, _, _, _, 8, _, _, 7, 9]]).

show_row(Row) :- atomic_list_concat(Row, ' ', A), writeln(A).
`,

  "Tic-tac-toe against the computer (minimax)": `% You are x, the computer is o and never loses. Type the number of a field and a full stop.
%   ?- play.

play :- writeln("Fields: 1 2 3 / 4 5 6 / 7 8 9"), turn([1, 2, 3, 4, 5, 6, 7, 8, 9], x).

turn(B, _) :- wins(B, W), !, show(B), format("~w wins.~n", [W]).
turn(B, _) :- \\+ free(B, _), !, show(B), writeln("A draw.").
turn(B, x) :- show(B), write("Your move: "), read(F),
    (   F == stop -> writeln("Bye.")
    ;   free(B, F) -> set(B, F, x, B1), turn(B1, o)
    ;   writeln("That field is not free (stop. ends the game)."), turn(B, x)
    ).
turn(B, o) :- best(B, o, F, _), format("I take ~w.~n", [F]), set(B, F, o, B1), turn(B1, x).

free(B, F) :- member(F, B), integer(F).
set(B, F, P, B1) :- maplist([X, Y]>>( X == F -> Y = P ; Y = X ), B, B1).

wins(B, P) :- member(P, [x, o]), member([I, J, K], [[1, 2, 3], [4, 5, 6], [7, 8, 9], [1, 4, 7], [2, 5, 8], [3, 6, 9], [1, 5, 9], [3, 5, 7]]),
    nth1(I, B, P), nth1(J, B, P), nth1(K, B, P), !.

% minimax: the value of a position is 1 when o wins, -1 when x wins, 0 for a draw
value(B, _, V) :- wins(B, W), !, ( W == o -> V = 1 ; V = -1 ).
value(B, _, 0) :- \\+ free(B, _), !.
value(B, P, V) :- best(B, P, _, V).

best(B, P, F, V) :-
    other(P, Q),
    findall(V1 - F1, ( free(B, F1), set(B, F1, P, B1), value(B1, Q, V1) ), Moves),
    keysort(Moves, Sorted),
    ( P == o -> last(Sorted, V - F) ; Sorted = [V - F | _] ).
other(x, o).
other(o, x).

show([A, B, C, D, E, F, G, H, I]) :-
    format("~n ~w ~w ~w~n ~w ~w ~w~n ~w ~w ~w~n~n", [A, B, C, D, E, F, G, H, I]).
`,
};
