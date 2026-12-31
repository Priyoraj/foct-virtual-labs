// Examples of the Assembly lab: { title: program }. The word before the first colon is the processor.
export const EXAMPLES = {
  "MIPS: hello, world": `# Prints a text with system call 4
.data
hello:  .asciiz "Hello, World!\\n"

.text
.globl main
main:
    li   $v0, 4          # 4: print the string whose address is in $a0
    la   $a0, hello
    syscall

    li   $v0, 10         # 10: end of the program
    syscall
`,

  "MIPS: add two numbers from the keyboard": `.data
ask1:   .asciiz "First number: "
ask2:   .asciiz "Second number: "
result: .asciiz "Sum: "

.text
.globl main
main:
    li   $v0, 4
    la   $a0, ask1
    syscall
    li   $v0, 5          # 5: read an integer into $v0
    syscall
    move $t0, $v0

    li   $v0, 4
    la   $a0, ask2
    syscall
    li   $v0, 5
    syscall
    add  $t1, $t0, $v0   # $t1 = first + second

    li   $v0, 4
    la   $a0, result
    syscall
    li   $v0, 1          # 1: print the integer in $a0
    move $a0, $t1
    syscall
    li   $v0, 10
    syscall
`,

  "MIPS: sum and largest number of an array": `# lw loads a word from memory. An int has 4 bytes, so the address grows by 4.
.data
array:  .word 12, 7, 31, 5, 18, 26
count:  .word 6
s1:     .asciiz "Sum: "
s2:     .asciiz "\\nLargest: "

.text
.globl main
main:
    la   $s0, array      # address of the next element
    lw   $s1, count      # elements left
    li   $s2, 0          # sum
    lw   $s3, 0($s0)     # largest so far

loop:
    beqz $s1, done
    lw   $t0, 0($s0)
    add  $s2, $s2, $t0
    ble  $t0, $s3, next  # not larger
    move $s3, $t0
next:
    addi $s0, $s0, 4
    addi $s1, $s1, -1
    j    loop

done:
    li   $v0, 4
    la   $a0, s1
    syscall
    li   $v0, 1
    move $a0, $s2
    syscall
    li   $v0, 4
    la   $a0, s2
    syscall
    li   $v0, 1
    move $a0, $s3
    syscall
    li   $v0, 10
    syscall
`,

  "MIPS: factorial with a loop": `.data
text:   .asciiz "7! = "
.text
.globl main
main:
    li   $t0, 7          # n
    li   $t1, 1          # result
loop:
    blez $t0, print
    mul  $t1, $t1, $t0
    addi $t0, $t0, -1
    j    loop
print:
    li   $v0, 4
    la   $a0, text
    syscall
    li   $v0, 1
    move $a0, $t1
    syscall
    li   $v0, 10
    syscall
`,

  "MIPS: factorial with recursion (the stack)": `# Look at the panel Memory, Stack, while you step: each call keeps $ra and n there.
.text
.globl main
main:
    li   $a0, 5
    jal  fact            # $ra = address of the next instruction
    move $a0, $v0
    li   $v0, 1
    syscall
    li   $v0, 10
    syscall

# int fact(int n) { return n < 2 ? 1 : n * fact(n - 1); }
fact:
    addi $sp, $sp, -8    # room for two words
    sw   $ra, 4($sp)
    sw   $a0, 0($sp)
    slti $t0, $a0, 2
    beqz $t0, again
    li   $v0, 1
    addi $sp, $sp, 8
    jr   $ra
again:
    addi $a0, $a0, -1
    jal  fact
    lw   $a0, 0($sp)     # n of this call
    lw   $ra, 4($sp)
    addi $sp, $sp, 8
    mul  $v0, $a0, $v0
    jr   $ra
`,

  "MIPS: Fibonacci series": `.data
ask:    .asciiz "How many numbers? "
space:  .asciiz " "
.text
.globl main
main:
    li   $v0, 4
    la   $a0, ask
    syscall
    li   $v0, 5
    syscall
    move $s0, $v0

    li   $t0, 0
    li   $t1, 1
loop:
    blez $s0, done
    li   $v0, 1
    move $a0, $t0
    syscall
    li   $v0, 4
    la   $a0, space
    syscall
    add  $t2, $t0, $t1   # the next one
    move $t0, $t1
    move $t1, $t2
    addi $s0, $s0, -1
    j    loop
done:
    li   $v0, 10
    syscall
`,

  "MIPS: length of a string, and the string reversed": `# lb and sb move single bytes.
.data
buffer: .space 64
ask:    .asciiz "Type a word: "
len:    .asciiz "Letters: "
rev:    .asciiz "\\nReversed: "
.text
.globl main
main:
    li   $v0, 4
    la   $a0, ask
    syscall
    li   $v0, 8          # 8: read a string
    la   $a0, buffer
    li   $a1, 64
    syscall

    la   $t0, buffer
count:                   # up to the line end or the zero byte
    lb   $t1, 0($t0)
    beq  $t1, 10, counted
    beqz $t1, counted
    addi $t0, $t0, 1
    j    count
counted:
    la   $t2, buffer
    sub  $s0, $t0, $t2
    li   $v0, 4
    la   $a0, len
    syscall
    li   $v0, 1
    move $a0, $s0
    syscall
    li   $v0, 4
    la   $a0, rev
    syscall
back:
    beq  $t0, $t2, end
    addi $t0, $t0, -1
    lb   $a0, 0($t0)
    li   $v0, 11         # 11: print one character
    syscall
    j    back
end:
    li   $v0, 10
    syscall
`,

  "MIPS: bubble sort": `.data
array:  .word 64, 34, 25, 12, 22, 11, 90
n:      .word 7
space:  .asciiz " "
.text
.globl main
main:
    lw   $s0, n
outer:
    addi $s0, $s0, -1
    blez $s0, print
    la   $t0, array
    move $t1, $s0        # comparisons in this round
inner:
    lw   $t2, 0($t0)
    lw   $t3, 4($t0)
    ble  $t2, $t3, right
    sw   $t3, 0($t0)     # change the two
    sw   $t2, 4($t0)
right:
    addi $t0, $t0, 4
    addi $t1, $t1, -1
    bgtz $t1, inner
    j    outer

print:
    la   $t0, array
    lw   $t1, n
next:
    lw   $a0, 0($t0)
    li   $v0, 1
    syscall
    li   $v0, 4
    la   $a0, space
    syscall
    addi $t0, $t0, 4
    addi $t1, $t1, -1
    bgtz $t1, next
    li   $v0, 10
    syscall
`,

  "MIPS: bits: even or odd, count of ones, shifts": `.data
ask:    .asciiz "A number: "
even:   .asciiz "even"
odd:    .asciiz "odd"
ones:   .asciiz "\\nOnes in binary: "
eight:  .asciiz "\\nTimes 8: "
bin:    .asciiz "\\nBinary: "
.text
.globl main
main:
    li   $v0, 4
    la   $a0, ask
    syscall
    li   $v0, 5
    syscall
    move $s0, $v0

    andi $t0, $s0, 1     # the last bit
    la   $a0, even
    beqz $t0, say
    la   $a0, odd
say:
    li   $v0, 4
    syscall

    move $t1, $s0
    li   $t2, 0
bits:
    beqz $t1, shown
    andi $t3, $t1, 1
    add  $t2, $t2, $t3
    srl  $t1, $t1, 1     # the next bit
    j    bits
shown:
    li   $v0, 4
    la   $a0, ones
    syscall
    li   $v0, 1
    move $a0, $t2
    syscall
    li   $v0, 4
    la   $a0, eight
    syscall
    li   $v0, 1
    sll  $a0, $s0, 3     # 3 places to the left: times 8
    syscall
    li   $v0, 4
    la   $a0, bin
    syscall
    li   $v0, 35         # 35: print in binary
    move $a0, $s0
    syscall
    li   $v0, 10
    syscall
`,

  "MIPS: area of a circle (floating point)": `.data
ask:    .asciiz "Radius: "
area:   .asciiz "Area: "
pi:     .float 3.14159265
.text
.globl main
main:
    li    $v0, 4
    la    $a0, ask
    syscall
    li    $v0, 6         # 6: read a float into $f0
    syscall
    mul.s $f1, $f0, $f0
    lwc1  $f2, pi
    mul.s $f12, $f1, $f2
    li    $v0, 4
    la    $a0, area
    syscall
    li    $v0, 2         # 2: print the float in $f12
    syscall
    li    $v0, 10
    syscall
`,

  "MIPS: pipeline: a load and its use": `# Run this and open the panel Pipeline. Then turn Forwarding off and on.
.data
a:      .word 5
b:      .word 7
c:      .word 0
.text
.globl main
main:
    la   $t9, a
    lw   $t0, 0($t9)
    lw   $t1, 4($t9)
    add  $t2, $t0, $t1   # needs $t1, which comes from memory only now: it waits
    sw   $t2, 8($t9)

    lw   $t3, 0($t9)     # the same work in a better order
    lw   $t4, 4($t9)
    addi $t5, $zero, 1   # something useful in between
    add  $t6, $t3, $t4   # no waiting
    sw   $t6, 8($t9)
    li   $v0, 10
    syscall
`,

  "RISC-V: hello, world": `# Prints a text with system call 4
.data
hello:  .asciz "Hello, World!\\n"

.text
.globl main
main:
    li   a7, 4           # 4: print the string whose address is in a0
    la   a0, hello
    ecall

    li   a7, 10          # 10: end of the program
    ecall
`,

  "RISC-V: add two numbers from the keyboard": `.data
ask1:   .asciz "First number: "
ask2:   .asciz "Second number: "
result: .asciz "Sum: "

.text
.globl main
main:
    li   a7, 4
    la   a0, ask1
    ecall
    li   a7, 5           # 5: read an integer into a0
    ecall
    mv   s0, a0

    li   a7, 4
    la   a0, ask2
    ecall
    li   a7, 5
    ecall
    add  s1, s0, a0      # s1 = first + second

    li   a7, 4
    la   a0, result
    ecall
    li   a7, 1           # 1: print the integer in a0
    mv   a0, s1
    ecall
    li   a7, 10
    ecall
`,

  "RISC-V: sum and largest number of an array": `.data
array:  .word 12, 7, 31, 5, 18, 26
count:  .word 6
t_sum:  .asciz "Sum: "
t_max:  .asciz "\\nLargest: "

.text
.globl main
main:
    la   s0, array       # address of the next element
    lw   s1, count       # elements left
    li   s2, 0           # sum
    lw   s3, 0(s0)       # largest so far

loop:
    beqz s1, done
    lw   t0, 0(s0)
    add  s2, s2, t0
    ble  t0, s3, next    # not larger
    mv   s3, t0
next:
    addi s0, s0, 4       # a word has 4 bytes
    addi s1, s1, -1
    j    loop

done:
    li   a7, 4
    la   a0, t_sum
    ecall
    li   a7, 1
    mv   a0, s2
    ecall
    li   a7, 4
    la   a0, t_max
    ecall
    li   a7, 1
    mv   a0, s3
    ecall
    li   a7, 10
    ecall
`,

  "RISC-V: factorial with recursion (the stack)": `# Look at the panel Memory, Stack, while you step: each call keeps ra and n there.
.text
.globl main
main:
    li   a0, 5
    call fact
    li   a7, 1           # the result is in a0 already
    ecall
    li   a7, 10
    ecall

# int fact(int n) { return n < 2 ? 1 : n * fact(n - 1); }
fact:
    li   t0, 2
    bge  a0, t0, again
    li   a0, 1
    ret
again:
    addi sp, sp, -8      # room for two words
    sw   ra, 4(sp)
    sw   a0, 0(sp)
    addi a0, a0, -1
    call fact
    lw   t1, 0(sp)       # n of this call
    lw   ra, 4(sp)
    addi sp, sp, 8
    mul  a0, a0, t1
    ret
`,

  "RISC-V: Fibonacci series": `.data
ask:    .asciz "How many numbers? "
.text
.globl main
main:
    li   a7, 4
    la   a0, ask
    ecall
    li   a7, 5
    ecall
    mv   s0, a0
    li   t0, 0
    li   t1, 1
loop:
    blez s0, done
    li   a7, 1
    mv   a0, t0
    ecall
    li   a7, 11          # 11: print one character
    li   a0, 32          # a blank
    ecall
    add  t2, t0, t1
    mv   t0, t1
    mv   t1, t2
    addi s0, s0, -1
    j    loop
done:
    li   a7, 10
    ecall
`,

  "RISC-V: is it a palindrome?": `.data
buffer: .space 64
ask:    .asciz "Type a word: "
yes:    .asciz "It is a palindrome.\\n"
no:     .asciz "It is not a palindrome.\\n"
.text
.globl main
main:
    li   a7, 4
    la   a0, ask
    ecall
    li   a7, 8           # 8: read a string
    la   a0, buffer
    li   a1, 64
    ecall

    la   t0, buffer      # from the left
    mv   t1, t0
    li   t6, 10          # the line end
find:
    lb   t2, 0(t1)
    beq  t2, t6, found
    beqz t2, found
    addi t1, t1, 1
    j    find
found:
    addi t1, t1, -1      # from the right
compare:
    bge  t0, t1, equal   # they have met
    lb   t2, 0(t0)
    lb   t3, 0(t1)
    bne  t2, t3, differ
    addi t0, t0, 1
    addi t1, t1, -1
    j    compare
equal:
    la   a0, yes
    j    print
differ:
    la   a0, no
print:
    li   a7, 4
    ecall
    li   a7, 10
    ecall
`,

  "RISC-V: bubble sort": `.data
array:  .word 64, 34, 25, 12, 22, 11, 90
n:      .word 7
.text
.globl main
main:
    lw   s0, n
outer:
    addi s0, s0, -1
    blez s0, print
    la   t0, array
    mv   t1, s0          # comparisons in this round
inner:
    lw   t2, 0(t0)
    lw   t3, 4(t0)
    ble  t2, t3, right
    sw   t3, 0(t0)       # change the two
    sw   t2, 4(t0)
right:
    addi t0, t0, 4
    addi t1, t1, -1
    bgtz t1, inner
    j    outer

print:
    la   t0, array
    lw   t1, n
next:
    lw   a0, 0(t0)
    li   a7, 1
    ecall
    li   a0, 32
    li   a7, 11
    ecall
    addi t0, t0, 4
    addi t1, t1, -1
    bgtz t1, next
    li   a7, 10
    ecall
`,

  "RISC-V: greatest common divisor": `# Euclid: gcd(a, b) = gcd(b, a mod b)
.data
ask:    .asciz "Two numbers, one per line:\\n"
answer: .asciz "Greatest common divisor: "
.text
.globl main
main:
    li   a7, 4
    la   a0, ask
    ecall
    li   a7, 5
    ecall
    mv   s0, a0
    li   a7, 5
    ecall
    mv   s1, a0
loop:
    beqz s1, done
    rem  t0, s0, s1
    mv   s0, s1
    mv   s1, t0
    j    loop
done:
    li   a7, 4
    la   a0, answer
    ecall
    li   a7, 1
    mv   a0, s0
    ecall
    li   a7, 10
    ecall
`,

  "RISC-V: Celsius to Fahrenheit (floating point)": `.data
ask:    .asciz "Degrees Celsius: "
f:      .asciz " degrees Fahrenheit\\n"
factor: .float 1.8
.text
.globl main
main:
    li     a7, 4
    la     a0, ask
    ecall
    li     a7, 6         # 6: read a float into fa0
    ecall
    flw    ft0, factor, t0
    fmul.s fa0, fa0, ft0
    li     t1, 32
    fcvt.s.w ft1, t1     # the integer 32 as a float
    fadd.s fa0, fa0, ft1
    li     a7, 2         # 2: print the float in fa0
    ecall
    li     a7, 4
    la     a0, f
    ecall
    li     a7, 10
    ecall
`,

  "RISC-V: pipeline: a loop with branches": `# Run this and open the panel Pipeline: each taken branch loses a cycle, and the load before the add makes it wait.
.data
array:  .word 1, 2, 3, 4
.text
.globl main
main:
    la   s0, array
    addi s1, s0, 16      # the end of the array
    li   a0, 0
loop:
    lw   t0, 0(s0)
    add  a0, a0, t0
    addi s0, s0, 4
    bne  s0, s1, loop
    li   a7, 1
    ecall
    li   a7, 10
    ecall
`,
};
