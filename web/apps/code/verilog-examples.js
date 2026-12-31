// Examples of Verilog: { title: { file: text } }, each a design and its test bench.
export const EXAMPLES = {
  "Logic gates and their truth tables": {
    "gates.v": `// All basic gates: built-in gates (gate level) and assign (dataflow)
module gates(input a, b, output y_and, y_or, y_not, y_nand, y_nor, y_xor, y_xnor);
  and  g1(y_and, a, b);          // the output comes first
  or   g2(y_or,  a, b);
  not  g3(y_not, a);
  nand g4(y_nand, a, b);
  assign y_nor  = ~(a | b);
  assign y_xor  = a ^ b;
  assign y_xnor = ~(a ^ b);
endmodule
`,
    "gates_tb.v": `module gates_tb;
  reg a, b;                      // inputs of the design: reg, for they are set here
  wire y_and, y_or, y_not, y_nand, y_nor, y_xor, y_xnor;
  integer i;

  gates dut(a, b, y_and, y_or, y_not, y_nand, y_nor, y_xor, y_xnor);

  initial begin
    $display("a b | and or not nand nor xor xnor");
    for (i = 0; i < 4; i = i + 1) begin
      {a, b} = i;                // 00, 01, 10, 11
      #10 $display("%b %b |  %b   %b   %b    %b    %b   %b   %b", a, b, y_and, y_or, y_not, y_nand, y_nor, y_xor, y_xnor);
    end
    $finish;
  end
endmodule
`,
  },

  "Half adder and full adder": {
    "full_adder.v": `module half_adder(input a, b, output sum, carry);
  assign sum   = a ^ b;
  assign carry = a & b;
endmodule

// two half adders and an OR gate (structural)
module full_adder(input a, b, cin, output sum, cout);
  wire s1, c1, c2;
  half_adder h1(.a(a),  .b(b),   .sum(s1),  .carry(c1));
  half_adder h2(.a(s1), .b(cin), .sum(sum), .carry(c2));
  or o1(cout, c1, c2);
endmodule
`,
    "full_adder_tb.v": `module full_adder_tb;
  reg a, b, cin;
  wire sum, cout;
  integer i, errors = 0;

  full_adder dut(a, b, cin, sum, cout);

  initial begin
    $display("a b cin | cout sum");
    for (i = 0; i < 8; i = i + 1) begin
      {a, b, cin} = i;
      #10 $display("%b %b  %b  |  %b    %b", a, b, cin, cout, sum);
      if ({cout, sum} !== a + b + cin) errors = errors + 1;      // the test bench checks by itself
    end
    if (errors == 0) $display("All 8 cases are right."); else $display("%0d cases are wrong.", errors);
    $finish;
  end
endmodule
`,
  },

  "4-bit ripple-carry adder and subtractor": {
    "adder4.v": `module full_adder(input a, b, cin, output sum, cout);
  assign {cout, sum} = a + b + cin;
endmodule

// sub = 0: a + b, sub = 1: a - b (the two's complement of b)
module add_sub4(input [3:0] a, b, input sub, output [3:0] s, output cout, overflow);
  wire [4:0] c;
  assign c[0] = sub;
  genvar i;
  generate                                   // four full adders, the carry runs through them
    for (i = 0; i < 4; i = i + 1) begin : stage
      full_adder fa(a[i], b[i] ^ sub, c[i], s[i], c[i + 1]);
    end
  endgenerate
  assign cout = c[4];
  assign overflow = c[4] ^ c[3];             // for signed numbers
endmodule
`,
    "adder4_tb.v": `module adder4_tb;
  reg  signed [3:0] a, b;
  reg  sub;
  wire signed [3:0] s;
  wire cout, overflow;

  add_sub4 dut(a, b, sub, s, cout, overflow);

  task check(input signed [3:0] x, y, input op);
    begin
      a = x; b = y; sub = op;
      #10 $display("%d %s %d = %d   carry %b  overflow %b", a, sub ? "-" : "+", b, s, cout, overflow);
    end
  endtask

  initial begin
    check(3, 4, 0);
    check(7, 1, 0);                          // 8 does not fit into 4 signed bits
    check(-3, 2, 0);
    check(5, 3, 1);
    check(-8, 1, 1);
    $finish;
  end
endmodule
`,
  },

  "Multiplexer and demultiplexer": {
    "mux.v": `// three ways to write a multiplexer
module mux2(input d0, d1, sel, output y);
  assign y = sel ? d1 : d0;                          // dataflow
endmodule

module mux4(input [3:0] d, input [1:0] sel, output reg y);
  always @(*)                                        // behaviour: * means all inputs
    case (sel)
      2'b00: y = d[0];
      2'b01: y = d[1];
      2'b10: y = d[2];
      default: y = d[3];
    endcase
endmodule

module demux4(input d, input [1:0] sel, output [3:0] y);
  assign y = d << sel;
endmodule
`,
    "mux_tb.v": `module mux_tb;
  reg [3:0] d;
  reg [1:0] sel;
  wire y4;
  wire [3:0] back;

  mux4   m(d, sel, y4);
  demux4 x(y4, sel, back);                           // sends the chosen bit back to its place

  integer i;
  initial begin
    d = 4'b1010;
    $display("d = %b", d);
    for (i = 0; i < 4; i = i + 1) begin
      sel = i;
      #10 $display("sel = %b  y = %b  demux = %b", sel, y4, back);
    end
    $finish;
  end
endmodule
`,
  },

  "Decoder, encoder and 7-segment display": {
    "decoder.v": `module decoder3to8(input [2:0] a, input enable, output [7:0] y);
  assign y = enable ? 8'b1 << a : 8'b0;
endmodule

// the highest input that is 1 wins
module priority_encoder(input [7:0] d, output reg [2:0] a, output reg valid);
  integer i;
  always @(*) begin
    a = 0;
    valid = 0;
    for (i = 0; i < 8; i = i + 1)
      if (d[i]) begin a = i; valid = 1; end
  end
endmodule

// segments a b c d e f g, 1 is on
module bcd_to_7seg(input [3:0] digit, output reg [6:0] seg);
  always @(*)
    case (digit)
      0: seg = 7'b1111110;  1: seg = 7'b0110000;  2: seg = 7'b1101101;  3: seg = 7'b1111001;  4: seg = 7'b0110011;
      5: seg = 7'b1011011;  6: seg = 7'b1011111;  7: seg = 7'b1110000;  8: seg = 7'b1111111;  9: seg = 7'b1111011;
      default: seg = 7'b0000000;
    endcase
endmodule
`,
    "decoder_tb.v": `module decoder_tb;
  reg [2:0] a;
  reg enable;
  wire [7:0] y;
  wire [2:0] back;
  wire valid;
  reg [3:0] digit;
  wire [6:0] s;

  decoder3to8 d(a, enable, y);
  priority_encoder e(y, back, valid);
  bcd_to_7seg b(digit, s);

  integer i;
  initial begin
    enable = 1;
    for (i = 0; i < 8; i = i + 1) begin
      a = i;
      #5 $display("a = %d  y = %b  encoded again = %d", a, y, back);
    end
    enable = 0;
    #5 $display("enable = 0: y = %b, valid = %b\\n", y, valid);

    for (i = 0; i < 10; i = i + 1) begin            // draws the digits
      digit = i;
      #5 $display(" %s\\n%s %s\\n %s\\n%s %s\\n %s", s[6] ? "_" : " ", s[1] ? "|" : " ", s[5] ? "|" : " ", s[0] ? "_" : " ", s[2] ? "|" : " ", s[4] ? "|" : " ", s[3] ? "_" : " ");
    end
    $finish;
  end
endmodule
`,
  },

  "Magnitude comparator and parity": {
    "compare.v": `module comparator #(parameter N = 4) (input [N-1:0] a, b, output gt, eq, lt);
  assign gt = a > b;
  assign eq = a == b;
  assign lt = a < b;
endmodule

module parity(input [7:0] data, output even, odd);
  assign odd  = ^data;                 // XOR of all bits: 1 for an odd number of ones
  assign even = ~odd;
endmodule
`,
    "compare_tb.v": `module compare_tb;
  reg [7:0] a, b;
  wire gt, eq, lt, even, odd;

  comparator #(.N(8)) c(a, b, gt, eq, lt);
  parity p(a, even, odd);

  initial begin
    $monitor("%0t: a=%3d b=%3d  gt=%b eq=%b lt=%b   odd number of ones in a: %b", $time, a, b, gt, eq, lt, odd);
    a = 12; b = 200;
    repeat (5) begin
      #10 a = $random; b = $random;
    end
    #10 b = a;
    #10 $finish;
  end
endmodule
`,
  },

  "ALU with 8 operations": {
    "alu.v": `module alu(input [7:0] a, b, input [2:0] op, output reg [7:0] y, output zero, output reg carry);
  localparam ADD = 0, SUB = 1, AND = 2, OR = 3, XOR = 4, NOT = 5, SHL = 6, SHR = 7;

  always @(*) begin
    carry = 0;
    case (op)
      ADD: {carry, y} = a + b;
      SUB: {carry, y} = a - b;          // carry is the borrow here
      AND: y = a & b;
      OR:  y = a | b;
      XOR: y = a ^ b;
      NOT: y = ~a;
      SHL: {carry, y} = a << 1;
      SHR: begin y = a >> 1; carry = a[0]; end
    endcase
  end
  assign zero = (y == 0);
endmodule
`,
    "alu_tb.v": `module alu_tb;
  reg [7:0] a, b;
  reg [2:0] op;
  wire [7:0] y;
  wire zero, carry;
  reg [8*3-1:0] name [0:7];             // three letters for each operation

  alu dut(a, b, op, y, zero, carry);

  integer i;
  initial begin
    name[0] = "ADD"; name[1] = "SUB"; name[2] = "AND"; name[3] = " OR";
    name[4] = "XOR"; name[5] = "NOT"; name[6] = "SHL"; name[7] = "SHR";
    a = 8'hC8; b = 8'h64;
    $display("a = %h, b = %h", a, b);
    for (i = 0; i < 8; i = i + 1) begin
      op = i;
      #10 $display("%s  y = %h  carry = %b  zero = %b", name[i], y, carry, zero);
    end
    a = 5; b = 5; op = 1;
    #10 $display("5 - 5: y = %0d, zero = %b", y, zero);
    $finish;
  end
endmodule
`,
  },

  "Flip-flops: D, JK, T and SR": {
    "flipflops.v": `module d_ff(input clk, reset, d, output reg q);
  always @(posedge clk or posedge reset)       // reset works at once, not only at the clock
    if (reset) q <= 0;
    else       q <= d;
endmodule

module jk_ff(input clk, reset, j, k, output reg q);
  always @(posedge clk or posedge reset)
    if (reset) q <= 0;
    else case ({j, k})
      2'b00: q <= q;                           // keep
      2'b01: q <= 0;                           // reset
      2'b10: q <= 1;                           // set
      2'b11: q <= ~q;                          // toggle
    endcase
endmodule

module t_ff(input clk, reset, t, output reg q);
  always @(posedge clk or posedge reset)
    if (reset) q <= 0;
    else if (t) q <= ~q;
endmodule

module sr_ff(input clk, reset, s, r, output reg q);
  always @(posedge clk or posedge reset)
    if (reset) q <= 0;
    else case ({s, r})
      2'b01: q <= 0;
      2'b10: q <= 1;
      2'b11: q <= 1'bx;                        // not allowed
      default: ;
    endcase
endmodule
`,
    "flipflops_tb.v": `module flipflops_tb;
  reg clk = 0, reset = 1, a = 0, b = 0;
  wire qd, qjk, qt, qsr;

  d_ff  f1(clk, reset, a, qd);
  jk_ff f2(clk, reset, a, b, qjk);
  t_ff  f3(clk, reset, a, qt);
  sr_ff f4(clk, reset, a, b, qsr);

  always #5 clk = ~clk;                        // a period of 10

  initial begin
    $display("after the edge at | a b |  D  JK  T  SR");
    #12 reset = 0;
    {a, b} = 2'b10; next;
    {a, b} = 2'b00; next;
    {a, b} = 2'b11; next;
    {a, b} = 2'b01; next;
    {a, b} = 2'b11; next;
    $finish;
  end

  task next;
    begin
      @(posedge clk); #1;                      // a little after the edge
      $display("%17t | %b %b |  %b  %b   %b  %b", $time, a, b, qd, qjk, qt, qsr);
    end
  endtask
endmodule
`,
  },

  "Counters: up/down, mod-10, two digits": {
    "counters.v": `module up_down_counter(input clk, reset, up, output reg [3:0] q);
  always @(posedge clk)
    if (reset)   q <= 0;
    else if (up) q <= q + 1;
    else         q <= q - 1;
endmodule

module mod10_counter(input clk, reset, enable, output reg [3:0] q, output carry);
  assign carry = enable && q == 9;
  always @(posedge clk)
    if (reset)       q <= 0;
    else if (carry)  q <= 0;
    else if (enable) q <= q + 1;
endmodule

// 00 to 99: the tens count when the units go from 9 to 0
module two_digits(input clk, reset, output [3:0] tens, units);
  wire carry;
  mod10_counter u(clk, reset, 1'b1, units, carry);
  mod10_counter t(clk, reset, carry, tens, );
endmodule
`,
    "counters_tb.v": `module counters_tb;
  reg clk = 0, reset = 1, up = 1;
  wire [3:0] q, tens, units;

  up_down_counter c1(clk, reset, up, q);
  two_digits      c2(clk, reset, tens, units);

  always #5 clk = ~clk;

  initial begin
    @(negedge clk) reset = 0;
    repeat (12) @(negedge clk) $display("%0t: up/down %2d   decimal %d%d", $time, q, tens, units);
    up = 0;
    repeat (6) @(negedge clk) $display("%0t: up/down %2d   decimal %d%d", $time, q, tens, units);
    $finish;
  end
endmodule
`,
  },

  "Shift registers, ring and Johnson counter": {
    "shift.v": `// mode 00 keep, 01 shift right, 10 shift left, 11 load
module universal_shift(input clk, reset, input [1:0] mode, input left_in, right_in, input [3:0] d, output reg [3:0] q);
  always @(posedge clk)
    if (reset) q <= 0;
    else case (mode)
      2'b01: q <= {left_in, q[3:1]};
      2'b10: q <= {q[2:0], right_in};
      2'b11: q <= d;
      default: q <= q;
    endcase
endmodule

module ring_counter(input clk, reset, output reg [3:0] q);
  always @(posedge clk) if (reset) q <= 4'b0001; else q <= {q[2:0], q[3]};
endmodule

module johnson_counter(input clk, reset, output reg [3:0] q);
  always @(posedge clk) if (reset) q <= 0; else q <= {q[2:0], ~q[3]};      // the last bit comes back inverted
endmodule
`,
    "shift_tb.v": `module shift_tb;
  reg clk = 0, reset = 1;
  reg [1:0] mode = 0;
  reg [3:0] d = 4'b1011;
  wire [3:0] q, ring, johnson;

  universal_shift s(clk, reset, mode, 1'b0, 1'b1, d, q);
  ring_counter    r(clk, reset, ring);
  johnson_counter j(clk, reset, johnson);

  always #5 clk = ~clk;
  always @(negedge clk) $display("%3t  mode %b  shift %b   ring %b   johnson %b", $time, mode, q, ring, johnson);

  initial begin
    #12 reset = 0; mode = 2'b11;       // load 1011
    #10 mode = 2'b01;                  // two times to the right
    #20 mode = 2'b10;                  // three times to the left
    #30 mode = 2'b00;
    #20 $finish;
  end
endmodule
`,
  },

  "Sequence detector 1011 (Mealy and Moore)": {
    "detector.v": `// Finds 1011 in a stream of bits, also when two overlap.
module mealy_1011(input clk, reset, x, output found);
  localparam S0 = 0, S1 = 1, S10 = 2, S101 = 3;            // what has been seen so far
  reg [1:0] state;
  always @(posedge clk)
    if (reset) state <= S0;
    else case (state)
      S0:   state <= x ? S1   : S0;
      S1:   state <= x ? S1   : S10;
      S10:  state <= x ? S101 : S0;
      S101: state <= x ? S1   : S10;
    endcase
  assign found = (state == S101) && x;                     // Mealy: state and input
endmodule

module moore_1011(input clk, reset, x, output found);
  localparam S0 = 0, S1 = 1, S10 = 2, S101 = 3, S1011 = 4;
  reg [2:0] state;
  always @(posedge clk)
    if (reset) state <= S0;
    else case (state)
      S0:    state <= x ? S1    : S0;
      S1:    state <= x ? S1    : S10;
      S10:   state <= x ? S101  : S0;
      S101:  state <= x ? S1011 : S10;
      S1011: state <= x ? S1    : S10;
    endcase
  assign found = (state == S1011);                         // Moore: only the state, so one clock later
endmodule
`,
    "detector_tb.v": `module detector_tb;
  reg clk = 0, reset = 1, x = 0;
  wire mealy, moore;
  reg [0:15] stream = 16'b1101_1011_0010_1100;
  integer i;

  mealy_1011 a(clk, reset, x, mealy);
  moore_1011 b(clk, reset, x, moore);
  always #5 clk = ~clk;

  initial begin
    @(negedge clk) reset = 0;
    $display("bit | Mealy Moore");
    for (i = 0; i < 16; i = i + 1) begin
      x = stream[i];
      #1 $display(" %b  |   %b     %b", x, mealy, moore);
      @(negedge clk);
    end
    $finish;
  end
endmodule
`,
  },

  "Traffic light controller (state machine)": {
    "traffic.v": `// A main road and a side road. The side road gets green only when a car waits there.
module traffic(input clk, reset, car, output reg [2:0] main, side);
  localparam RED = 3'b100, YELLOW = 3'b010, GREEN = 3'b001;
  localparam MAIN_GO = 0, MAIN_STOP = 1, SIDE_GO = 2, SIDE_STOP = 3;
  reg [1:0] state;
  reg [3:0] left;                                    // clocks left in this state

  always @(posedge clk)
    if (reset) begin
      state <= MAIN_GO;
      left  <= 5;
    end else if (left > 1)
      left <= left - 1;
    else case (state)
      MAIN_GO:   if (car) begin state <= MAIN_STOP; left <= 2; end
      MAIN_STOP: begin state <= SIDE_GO;   left <= 4; end
      SIDE_GO:   begin state <= SIDE_STOP; left <= 2; end
      SIDE_STOP: begin state <= MAIN_GO;   left <= 5; end
    endcase

  always @(*) begin
    main = RED;
    side = RED;
    case (state)
      MAIN_GO:   main = GREEN;
      MAIN_STOP: main = YELLOW;
      SIDE_GO:   side = GREEN;
      SIDE_STOP: side = YELLOW;
    endcase
  end
endmodule
`,
    "traffic_tb.v": `module traffic_tb;
  reg clk = 0, reset = 1, car = 0;
  wire [2:0] main, side;

  traffic dut(clk, reset, car, main, side);
  always #5 clk = ~clk;

  function [8*6-1:0] colour(input [2:0] c);
    colour = c[2] ? "red   " : c[1] ? "yellow" : "green ";
  endfunction

  initial begin
    #12 reset = 0;
    #80 car = 1;                                     // a car comes to the side road
    #60 car = 0;
    #120 $finish;
  end
  always @(main, side) $display("%4t  main %s  side %s", $time, colour(main), colour(side));
endmodule
`,
  },

  "RAM and ROM (memories)": {
    "memory.v": `module ram #(parameter WIDTH = 8, DEPTH = 16) (input clk, write, input [$clog2(DEPTH)-1:0] address, input [WIDTH-1:0] data_in, output reg [WIDTH-1:0] data_out);
  reg [WIDTH-1:0] cells [0:DEPTH-1];
  always @(posedge clk) begin
    if (write) cells[address] <= data_in;
    data_out <= cells[address];                      // the old value while writing
  end
endmodule

module rom(input [2:0] address, output [7:0] data);
  reg [7:0] cells [0:7];
  initial $readmemh("rom.hex", cells);               // from the tab rom.hex
  assign data = cells[address];
endmodule
`,
    "memory_tb.v": `module memory_tb;
  reg clk = 0, write = 0;
  reg [3:0] address = 0;
  reg [7:0] data_in = 0;
  wire [7:0] from_ram, from_rom;

  ram r(clk, write, address, data_in, from_ram);
  rom o(address[2:0], from_rom);
  always #5 clk = ~clk;

  integer i;
  initial begin
    write = 1;
    for (i = 0; i < 8; i = i + 1) begin              // copies the ROM into the RAM, doubled
      address = i;
      #1 data_in = from_rom * 2;
      @(negedge clk);
    end
    write = 0;
    for (i = 0; i < 8; i = i + 1) begin
      address = i;
      @(negedge clk) $display("address %0d: ROM %h, RAM %h", i, from_rom, from_ram);
    end
    $finish;
  end
endmodule
`,
    "rom.hex": `01 02 04 08 10 20 40 55
`,
  },

  "Sequential multiplier (shift and add)": {
    "multiplier.v": `// Eight clocks for 8 x 8 bits: one adder is enough.
module multiplier(input clk, start, input [7:0] a, b, output reg [15:0] product, output reg done);
  reg [15:0] multiplicand;
  reg [7:0]  multiplier;
  reg [3:0]  count;
  reg        busy = 0;

  always @(posedge clk) begin
    done <= 0;
    if (start && !busy) begin
      multiplicand <= a;
      multiplier   <= b;
      product      <= 0;
      count        <= 8;
      busy         <= 1;
    end else if (busy) begin
      if (multiplier[0]) product <= product + multiplicand;
      multiplicand <= multiplicand << 1;
      multiplier   <= multiplier >> 1;
      count        <= count - 1;
      if (count == 1) begin busy <= 0; done <= 1; end
    end
  end
endmodule
`,
    "multiplier_tb.v": `module multiplier_tb;
  reg clk = 0, start = 0;
  reg [7:0] a, b;
  wire [15:0] product;
  wire done;

  multiplier dut(clk, start, a, b, product, done);
  always #5 clk = ~clk;

  task multiply(input [7:0] x, y);
    begin
      @(negedge clk) a = x; b = y; start = 1;
      @(negedge clk) start = 0;
      wait (done);
      #1 $display("%3d x %3d = %5d  %s", x, y, product, product == x * y ? "right" : "WRONG");
    end
  endtask

  initial begin
    multiply(12, 11);
    multiply(255, 255);
    multiply(0, 99);
    repeat (3) multiply($random, $random);
    $finish;
  end
endmodule
`,
  },
};
