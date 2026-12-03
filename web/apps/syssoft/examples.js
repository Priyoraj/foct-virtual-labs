// FoCT Virtual Labs - System Software Lab: worked examples, the practicals' solutions first. Each opens its files in
// the editor's tabs (and so in Linux's home folder). During an exam the lab server sends this file empty
// (server/exam_mode.py, EXAMPLE_STUBS); a teacher can hide any of these on the examples page (the title is the key).
export const EXAMPLES = [
  { title: "Practical 1: a symbol table", about: "Insert, search, modify, delete and display, from commands.", files: { "symtab.c": String.raw`/* Practical 1: a symbol table. Commands, one per line, until quit:
     insert NAME ADDRESS   modify NAME ADDRESS   search NAME   delete NAME   display
   Try it: ./symtab < commands.txt */
#include <stdio.h>
#include <string.h>
#include <strings.h>

#define MAX 100

struct symbol { char name[32]; int address; };
static struct symbol table[MAX];
static int count = 0;

static int find(const char *name) {             /* the symbol's place in the table, or -1 */
    for (int i = 0; i < count; i++)
        if (strcmp(table[i].name, name) == 0) return i;
    return -1;
}

int main(void) {
    char line[128], cmd[16], name[32];
    int address;
    while (fgets(line, sizeof line, stdin)) {
        int n = sscanf(line, "%15s %31s %d", cmd, name, &address);
        if (n < 1) continue;
        if (strcasecmp(cmd, "quit") == 0) break;
        if (strcasecmp(cmd, "insert") == 0 && n == 3) {
            if (find(name) >= 0) printf("%s is already in the table\n", name);
            else if (count == MAX) printf("the table is full\n");
            else {
                strcpy(table[count].name, name);
                table[count].address = address;
                count++;
                printf("inserted %s %d\n", name, address);
            }
        } else if (strcasecmp(cmd, "search") == 0 && n >= 2) {
            int i = find(name);
            if (i < 0) printf("%s not found\n", name);
            else printf("%s %d\n", table[i].name, table[i].address);
        } else if (strcasecmp(cmd, "modify") == 0 && n == 3) {
            int i = find(name);
            if (i < 0) printf("%s not found\n", name);
            else { table[i].address = address; printf("modified %s %d\n", name, address); }
        } else if (strcasecmp(cmd, "delete") == 0 && n >= 2) {
            int i = find(name);
            if (i < 0) printf("%s not found\n", name);
            else { table[i] = table[--count]; printf("deleted %s\n", name); }   /* the last one fills the gap */
        } else if (strcasecmp(cmd, "display") == 0) {
            printf("SYMBOL   ADDRESS\n");
            for (int i = 0; i < count; i++) printf("%-8s %d\n", table[i].name, table[i].address);
        } else printf("unknown command: %s", line);
    }
    return 0;
}
` } },
  { title: "Practical 2: Pass I of a two-pass assembler", about: "SYMTAB, LITTAB, POOLTAB and the intermediate code for the hypothetical machine.", files: { "pass1.c": String.raw`/* Practical 2: Pass I of a two-pass assembler for Dhamdhere's hypothetical machine.
   ./pass1 input.asm  prints the intermediate code and the tables, and writes them for Pass II:
   ic.txt, symtab.txt, littab.txt and pooltab.txt. */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <ctype.h>

struct mnemonic { const char *name, *cls; int code; };
static const struct mnemonic OPTAB[] = {
    {"STOP", "IS", 0}, {"ADD", "IS", 1}, {"SUB", "IS", 2}, {"MULT", "IS", 3}, {"MOVER", "IS", 4}, {"MOVEM", "IS", 5},
    {"COMP", "IS", 6}, {"BC", "IS", 7}, {"DIV", "IS", 8}, {"READ", "IS", 9}, {"PRINT", "IS", 10},
    {"START", "AD", 1}, {"END", "AD", 2}, {"ORIGIN", "AD", 3}, {"EQU", "AD", 4}, {"LTORG", "AD", 5},
    {"DC", "DL", 1}, {"DS", "DL", 2}};
static const char *REGS[] = {"AREG", "BREG", "CREG", "DREG"};
static const char *CONDS[] = {"LT", "LE", "EQ", "GT", "GE", "ANY"};

struct sym { char name[32]; int address; };     /* address -1: not defined yet */
struct lit { char value[32]; int address; };
static struct sym symtab[100];
static struct lit littab[100];
static int nsym, nlit, pooltab[50], npool = 1;  /* pooltab: where each pool begins in LITTAB (from 0) */
static int lc = 0;
static FILE *ic;

static const struct mnemonic *lookup(const char *w) {
    for (size_t i = 0; i < sizeof OPTAB / sizeof *OPTAB; i++)
        if (strcmp(OPTAB[i].name, w) == 0) return &OPTAB[i];
    return NULL;
}
static int find_in(const char **list, int n, const char *w) {
    for (int i = 0; i < n; i++) if (strcmp(list[i], w) == 0) return i + 1;
    return 0;
}
static int symbol(const char *name) {           /* its index in SYMTAB (added if new) */
    for (int i = 0; i < nsym; i++) if (strcmp(symtab[i].name, name) == 0) return i;
    strcpy(symtab[nsym].name, name);
    symtab[nsym].address = -1;
    return nsym++;
}
static int literal(const char *text) {          /* ='5' -> "5", in the current pool */
    char v[32];
    int k = 0;
    for (const char *p = text; *p && k < 31; p++) if (*p != '=' && *p != '\'' && *p != '"') v[k++] = *p;
    v[k] = 0;
    for (int i = pooltab[npool - 1]; i < nlit; i++) if (strcmp(littab[i].value, v) == 0) return i;
    strcpy(littab[nlit].value, v);
    littab[nlit].address = -1;
    return nlit++;
}
static void place_literals(void) {               /* LTORG and END: the pool's literals get addresses */
    for (int i = pooltab[npool - 1]; i < nlit; i++) {
        littab[i].address = lc;
        fprintf(ic, "%d (DL,01) (C,%s)\n", lc, littab[i].value);
        lc++;
    }
    if (nlit > pooltab[npool - 1]) pooltab[npool++] = nlit;
}
static int value(const char *expr) {             /* SYMBOL, SYMBOL+n, SYMBOL-n or a number */
    char name[32];
    int k = 0;
    if (isdigit((unsigned char)*expr)) return atoi(expr);
    while (*expr && (isalnum((unsigned char)*expr) || *expr == '_') && k < 31) name[k++] = *expr++;
    name[k] = 0;
    int s = symbol(name);
    if (symtab[s].address < 0) { printf("error: %s is not defined yet\n", name); return 0; }
    return symtab[s].address + atoi(expr);       /* atoi("+2") is 2, atoi("") is 0 */
}
static void operand(char *out, const char *op) { /* (S,nn), (L,nn) or (C,n) */
    if (op[0] == '=') sprintf(out, "(L,%02d)", literal(op) + 1);
    else if (isdigit((unsigned char)op[0])) sprintf(out, "(C,%d)", atoi(op));
    else {
        char name[32];
        int k = 0;
        while (op[k] && op[k] != '+' && op[k] != '-' && k < 31) { name[k] = op[k]; k++; }
        name[k] = 0;
        sprintf(out, "(S,%02d)%s", symbol(name) + 1, op + k);
    }
}

int main(int argc, char *argv[]) {
    const char *file = argc > 1 ? argv[1] : "input.asm";
    FILE *in = fopen(file, "r");
    if (!in) { perror(file); return 1; }
    ic = fopen("ic.txt", "w");
    char line[256];
    while (fgets(line, sizeof line, in)) {
        char *tok[8];
        int n = 0;
        for (char *p = strtok(line, " \t\r\n,"); p && n < 8; p = strtok(NULL, " \t\r\n,")) tok[n++] = p;
        if (n == 0 || tok[0][0] == ';') continue;
        for (int i = 0; i < n; i++)
            if (tok[i][0] != '=' && tok[i][0] != '\'')
                for (char *c = tok[i]; *c; c++) *c = toupper((unsigned char)*c);
        char *label = NULL;
        if (!lookup(tok[0])) {                    /* the first word is a label */
            label = tok[0];
            for (int i = 1; i < n; i++) tok[i - 1] = tok[i];
            n--;
        }
        const struct mnemonic *m = n ? lookup(tok[0]) : NULL;
        if (!m) { printf("error: unknown mnemonic %s\n", n ? tok[0] : "(none)"); continue; }
        char op[40] = "";
        if (strcmp(m->cls, "AD") == 0) {          /* directives: no address of their own */
            if (strcmp(m->name, "START") == 0) { lc = n > 1 ? atoi(tok[1]) : 0; fprintf(ic, "    (AD,01) (C,%d)\n", lc); }
            else if (strcmp(m->name, "END") == 0) { fprintf(ic, "    (AD,02)\n"); place_literals(); break; }
            else if (strcmp(m->name, "LTORG") == 0) { fprintf(ic, "    (AD,05)\n"); place_literals(); }
            else if (strcmp(m->name, "ORIGIN") == 0) { operand(op, tok[1]); fprintf(ic, "    (AD,03) %s\n", op); lc = value(tok[1]); }
            else if (strcmp(m->name, "EQU") == 0) {
                operand(op, tok[1]);
                fprintf(ic, "    (AD,04) %s\n", op);
                if (label) symtab[symbol(label)].address = value(tok[1]);
            }
            continue;
        }
        if (label) {
            int s = symbol(label);
            if (symtab[s].address >= 0) printf("error: %s is defined twice\n", label);
            symtab[s].address = lc;
        }
        if (strcmp(m->cls, "DL") == 0) {          /* DC n: one word; DS n: n words */
            int v = n > 1 ? atoi(tok[1][0] == '\'' ? tok[1] + 1 : tok[1]) : 0;
            fprintf(ic, "%d (DL,%02d) (C,%d)\n", lc, m->code, v);
            lc += strcmp(m->name, "DS") == 0 ? v : 1;
            continue;
        }
        if (strcmp(m->name, "STOP") == 0) fprintf(ic, "%d (IS,00)\n", lc);
        else if (strcmp(m->name, "READ") == 0 || strcmp(m->name, "PRINT") == 0) {
            operand(op, tok[1]);
            fprintf(ic, "%d (IS,%02d) %s\n", lc, m->code, op);
        } else {
            int is_bc = strcmp(m->name, "BC") == 0;
            int r = n > 1 ? (is_bc ? find_in(CONDS, 6, tok[1]) : find_in(REGS, 4, tok[1])) : 0;
            if (!r) printf("error: %s is not a %s\n", n > 1 ? tok[1] : "(none)", is_bc ? "condition code" : "register");
            operand(op, n > 2 ? tok[2] : "0");
            fprintf(ic, "%d (IS,%02d) (%d) %s\n", lc, m->code, r, op);
        }
        lc++;
    }
    fclose(in);
    fclose(ic);

    FILE *f = fopen("symtab.txt", "w");
    for (int i = 0; i < nsym; i++) {
        if (symtab[i].address < 0) printf("error: %s is used but never defined\n", symtab[i].name);
        fprintf(f, "%d %s %d\n", i + 1, symtab[i].name, symtab[i].address);
    }
    fclose(f);
    f = fopen("littab.txt", "w");
    for (int i = 0; i < nlit; i++) fprintf(f, "%d ='%s' %d\n", i + 1, littab[i].value, littab[i].address);
    fclose(f);
    f = fopen("pooltab.txt", "w");
    for (int i = 0; i < npool - 1 || i == 0; i++) fprintf(f, "%d #%d\n", i + 1, pooltab[i] + 1);
    fclose(f);

    const char *names[] = {"ic.txt", "symtab.txt", "littab.txt", "pooltab.txt"};
    const char *titles[] = {"INTERMEDIATE CODE", "SYMTAB (index symbol address)", "LITTAB (index literal address)", "POOLTAB"};
    for (int k = 0; k < 4; k++) {
        printf("\n%s\n", titles[k]);
        f = fopen(names[k], "r");
        while (fgets(line, sizeof line, f)) fputs(line, stdout);
        fclose(f);
    }
    return 0;
}
` } },
  { title: "Practical 3: Pass II of a two-pass assembler", about: "The machine code, from Pass I's intermediate code and tables.", files: { "pass2.c": String.raw`/* Practical 3: Pass II. Reads ic.txt, symtab.txt and littab.txt (written by pass1) and prints the machine code:
   address + opcode register memory-address. It also writes target.txt.
   Run: ./pass1 input.asm && ./pass2 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static int symaddr[200], litaddr[200];

int main(void) {
    int i, a;
    char name[64], line[256];
    FILE *f = fopen("symtab.txt", "r");
    if (!f) { perror("symtab.txt (run pass1 first)"); return 1; }
    while (fscanf(f, "%d %63s %d", &i, name, &a) == 3) if (i > 0 && i < 200) symaddr[i] = a;
    fclose(f);
    if ((f = fopen("littab.txt", "r"))) {
        while (fscanf(f, "%d %63s %d", &i, name, &a) == 3) if (i > 0 && i < 200) litaddr[i] = a;
        fclose(f);
    }
    FILE *ic = fopen("ic.txt", "r"), *out = fopen("target.txt", "w");
    if (!ic) { perror("ic.txt"); return 1; }
    printf("ADDRESS  MACHINE CODE\n");
    while (fgets(line, sizeof line, ic)) {
        int lc = -1, code = 0, reg = 0, n = 0, idx = 0, address = 0;
        char cls[3] = "", kind = 0, *p = line;
        if (sscanf(p, "%d%n", &lc, &n) == 1) p += n;
        if (sscanf(p, " (%2[A-Z],%d)%n", cls, &code, &n) != 2) continue;
        p += n;
        if (strcmp(cls, "AD") == 0 || (strcmp(cls, "DL") == 0 && code == 2)) continue;   /* no code */
        if (strcmp(cls, "DL") == 0) {            /* DC, and the literals: the constant itself */
            int v = 0;
            sscanf(p, " (C,%d)", &v);
            fprintf(out, "%d + 00 0 %03d\n", lc, v);
            printf("%d     + 00 0 %03d\n", lc, v);
            continue;
        }
        if (sscanf(p, " (%d)%n", &reg, &n) == 1) p += n;                                  /* register or condition */
        if (sscanf(p, " (%c,%d)%n", &kind, &idx, &n) == 2) {                             /* (S,n) (L,n) or (C,v) */
            p += n;
            address = kind == 'S' ? symaddr[idx] : kind == 'L' ? litaddr[idx] : idx;
            if (*p == '+' || *p == '-') address += atoi(p);
        }
        fprintf(out, "%d + %02d %d %03d\n", lc, code, reg, address);
        printf("%d     + %02d %d %03d\n", lc, code, reg, address);
    }
    fclose(ic);
    fclose(out);
    return 0;
}
` } },
  { title: "Practical 4: Pass I of a two-pass macro processor", about: "MNT, MDT, PNTAB, KPDTAB and the program without definitions.", files: { "macro1.c": String.raw`/* Practical 4: Pass I of a two-pass macro processor. ./macro1 macro.asm
   Writes mnt.txt, mdt.txt, pntab.txt, kpdtab.txt and ic.txt (the program without the definitions), and prints them.
   A definition: MACRO, then the prototype (NAME &A, &B, &KEY=default), the body, MEND. */
#include <stdio.h>
#include <string.h>
#include <strings.h>
#include <ctype.h>

struct mntent { char name[32]; int pp, kp, mdtp, kpdtp; };
static struct mntent mnt[50];
static char mdt[500][128], pntab[50][20][32], kpname[100][32], kpdef[100][32];
static int nmnt, nmdt, nkp, npn[50];

int main(int argc, char *argv[]) {
    const char *file = argc > 1 ? argv[1] : "macro.asm";
    FILE *in = fopen(file, "r"), *ic = fopen("ic.txt", "w");
    if (!in) { perror(file); return 1; }
    char line[256], word[64];
    while (fgets(line, sizeof line, in)) {
        word[0] = 0;
        sscanf(line, "%63s", word);
        if (strcasecmp(word, "MACRO") != 0) { fputs(line, ic); continue; }
        if (!fgets(line, sizeof line, in)) break;                     /* the prototype */
        struct mntent *m = &mnt[nmnt];
        char *p = strtok(line, " \t\r\n,");
        strcpy(m->name, p);
        m->pp = m->kp = m->kpdtp = 0;
        m->mdtp = nmdt + 1;
        while ((p = strtok(NULL, " \t\r\n,"))) {
            if (*p == '&') p++;
            char *eq = strchr(p, '=');
            if (eq) {                                                 /* a keyword parameter: NAME=default */
                *eq = 0;
                if (!m->kp) m->kpdtp = nkp + 1;
                strcpy(kpname[nkp], p);
                strcpy(kpdef[nkp], eq + 1);
                nkp++;
                m->kp++;
            } else m->pp++;
            strcpy(pntab[nmnt][npn[nmnt]++], p);
        }
        while (fgets(line, sizeof line, in)) {                        /* the body, until MEND */
            word[0] = 0;
            sscanf(line, "%63s", word);
            if (strcasecmp(word, "MEND") == 0) { strcpy(mdt[nmdt++], "MEND"); break; }
            char out[128] = "", *s = line;
            while (*s == ' ' || *s == '\t') s++;
            for (; *s && *s != '\n' && *s != '\r'; s++) {
                size_t len = strlen(out);
                if (*s == '&') {                                      /* &NAME becomes (P,n) */
                    char name[32];
                    int k = 0, idx = 0;
                    for (s++; (isalnum((unsigned char)*s) || *s == '_') && k < 31; s++) name[k++] = *s;
                    name[k] = 0;
                    s--;
                    for (int i = 0; i < npn[nmnt]; i++) if (strcasecmp(pntab[nmnt][i], name) == 0) idx = i + 1;
                    sprintf(out + len, "(P,%d)", idx);
                } else if (*s == ' ' || *s == '\t') {
                    if (len && out[len - 1] != ' ') strcat(out, " ");
                } else { out[len] = *s; out[len + 1] = 0; }
            }
            strcpy(mdt[nmdt++], out);
        }
        nmnt++;
    }
    fclose(in);
    fclose(ic);

    FILE *f = fopen("mnt.txt", "w");
    printf("MNT (index name #PP #KP MDTP KPDTP)\n");
    for (int i = 0; i < nmnt; i++) {
        fprintf(f, "%d %s %d %d %d %d\n", i + 1, mnt[i].name, mnt[i].pp, mnt[i].kp, mnt[i].mdtp, mnt[i].kpdtp);
        printf("%d %s %d %d %d %d\n", i + 1, mnt[i].name, mnt[i].pp, mnt[i].kp, mnt[i].mdtp, mnt[i].kpdtp);
    }
    fclose(f);
    f = fopen("mdt.txt", "w");
    printf("\nMDT\n");
    for (int i = 0; i < nmdt; i++) { fprintf(f, "%d %s\n", i + 1, mdt[i]); printf("%d %s\n", i + 1, mdt[i]); }
    fclose(f);
    f = fopen("pntab.txt", "w");
    printf("\nPNTAB\n");
    for (int i = 0; i < nmnt; i++) {
        fprintf(f, "%s", mnt[i].name);
        printf("%s:", mnt[i].name);
        for (int k = 0; k < npn[i]; k++) { fprintf(f, " %s", pntab[i][k]); printf(" %d=%s", k + 1, pntab[i][k]); }
        fprintf(f, "\n");
        printf("\n");
    }
    fclose(f);
    f = fopen("kpdtab.txt", "w");
    printf("\nKPDTAB\n");
    for (int i = 0; i < nkp; i++) { fprintf(f, "%d %s %s\n", i + 1, kpname[i], kpdef[i]); printf("%d %s %s\n", i + 1, kpname[i], kpdef[i]); }
    fclose(f);
    printf("\nINTERMEDIATE CODE\n");
    f = fopen("ic.txt", "r");
    while (fgets(line, sizeof line, f)) fputs(line, stdout);
    fclose(f);
    return 0;
}
` } },
  { title: "Practical 5: Pass II of a two-pass macro processor", about: "APTAB and the expansion of each call.", files: { "macro2.c": String.raw`/* Practical 5: Pass II of a two-pass macro processor. Reads mnt.txt, mdt.txt, kpdtab.txt and ic.txt (written by
   macro1) and prints the program with every call expanded; expanded lines start with +. Also writes expanded.txt.
   Run: ./macro1 macro.asm && ./macro2 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>

struct mntent { char name[32]; int pp, kp, mdtp, kpdtp; };
static struct mntent mnt[50];
static char mdt[500][128], kpname[100][32], kpdef[100][32];
static int nmnt, nmdt, nkp;

static int find(const char *w) { for (int i = 0; i < nmnt; i++) if (strcasecmp(mnt[i].name, w) == 0) return i; return -1; }

int main(void) {
    char line[256];
    int idx;
    FILE *f = fopen("mnt.txt", "r");
    if (!f) { perror("mnt.txt (run macro1 first)"); return 1; }
    while (nmnt < 50 && fscanf(f, "%d %31s %d %d %d %d", &idx, mnt[nmnt].name, &mnt[nmnt].pp, &mnt[nmnt].kp, &mnt[nmnt].mdtp, &mnt[nmnt].kpdtp) == 6) nmnt++;
    fclose(f);
    f = fopen("mdt.txt", "r");
    while (f && fgets(line, sizeof line, f)) {                       /* "index text" */
        char *p = strchr(line, ' ');
        p = p ? p + 1 : line;
        p[strcspn(p, "\r\n")] = 0;
        strcpy(mdt[nmdt++], p);
    }
    if (f) fclose(f);
    f = fopen("kpdtab.txt", "r");
    while (f && fgets(line, sizeof line, f)) {
        kpdef[nkp][0] = 0;
        if (sscanf(line, "%d %31s %31s", &idx, kpname[nkp], kpdef[nkp]) >= 2) nkp++;
    }
    if (f) fclose(f);

    FILE *ic = fopen("ic.txt", "r"), *out = fopen("expanded.txt", "w");
    if (!ic) { perror("ic.txt"); return 1; }
    while (fgets(line, sizeof line, ic)) {
        char copy[256], *tok[20];
        int n = 0;
        strcpy(copy, line);
        for (char *p = strtok(copy, " \t\r\n,"); p && n < 20; p = strtok(NULL, " \t\r\n,")) tok[n++] = p;
        int m = n ? find(tok[0]) : -1, first = 1;
        if (m < 0) { fputs(line, stdout); fputs(line, out); continue; }   /* not a call */
        /* APTAB: positional arguments in order, keyword ones by name, defaults from KPDTAB */
        char aptab[20][32];
        for (int k = 0; k < mnt[m].pp + mnt[m].kp; k++) aptab[k][0] = 0;
        int pos = 0;
        for (int k = 1; k < n; k++) {
            char *eq = strchr(tok[k], '=');
            if (eq && tok[k][0] != '=') {
                *eq = 0;
                for (int j = 0; j < mnt[m].kp; j++)
                    if (strcasecmp(kpname[mnt[m].kpdtp - 1 + j], tok[k][0] == '&' ? tok[k] + 1 : tok[k]) == 0) strcpy(aptab[mnt[m].pp + j], eq + 1);
            } else if (pos < mnt[m].pp) strcpy(aptab[pos++], tok[k]);
        }
        for (int j = 0; j < mnt[m].kp; j++)
            if (!aptab[mnt[m].pp + j][0]) strcpy(aptab[mnt[m].pp + j], kpdef[mnt[m].kpdtp - 1 + j]);
        printf("; APTAB of %s:", mnt[m].name);
        for (int k = 0; k < mnt[m].pp + mnt[m].kp; k++) printf(" %d=%s", k + 1, aptab[k]);
        printf("\n");
        for (int k = mnt[m].mdtp - 1; k < nmdt && strcmp(mdt[k], "MEND") != 0; k++) {
            char result[256] = "";
            for (char *s = mdt[k]; *s; s++) {                         /* (P,n) becomes the n-th entry of APTAB */
                int p, len;
                if (sscanf(s, "(P,%d)%n", &p, &len) == 1 && p >= 1 && p <= 20) { strcat(result, aptab[p - 1]); s += len - 1; }
                else { size_t L = strlen(result); result[L] = *s; result[L + 1] = 0; }
            }
            printf("+ %s\n", result);
            fprintf(out, "+ %s\n", result);
            first = 0;
        }
        (void)first;
    }
    fclose(ic);
    fclose(out);
    return 0;
}
` } },
  { title: "Practical 6: pass one of a SIC assembler", about: "LOCCTR, SYMTAB, the intermediate file and the program length.", files: { "sicpass1.c": String.raw`/* Practical 6: pass one of a two-pass SIC assembler (Beck, System Software).
   ./sicpass1 copy.asm  reads OPTAB from optab.txt; writes intermediate.txt, symtab.txt and length.txt; prints them. */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

struct entry { char name[16]; char value[8]; };
static struct entry optab[100];
static struct { char name[16]; int address; } symtab[300];
static int nop, nsym;

static int in_optab(const char *w) { for (int i = 0; i < nop; i++) if (strcmp(optab[i].name, w) == 0) return 1; return 0; }
static int in_symtab(const char *w) { for (int i = 0; i < nsym; i++) if (strcmp(symtab[i].name, w) == 0) return 1; return 0; }

int main(int argc, char *argv[]) {
    FILE *op = fopen("optab.txt", "r");
    if (!op) { perror("optab.txt"); return 1; }
    while (nop < 100 && fscanf(op, "%15s %7s", optab[nop].name, optab[nop].value) == 2) nop++;
    fclose(op);
    const char *file = argc > 1 ? argv[1] : "copy.asm";
    FILE *in = fopen(file, "r"), *im = fopen("intermediate.txt", "w");
    if (!in) { perror(file); return 1; }
    char line[256], label[32], opcode[32], operand[64];
    int locctr = 0, start = 0, first = 1;
    while (fgets(line, sizeof line, in)) {
        if (line[0] == '.' || line[strspn(line, " \t\r\n")] == 0) continue;     /* a comment, or empty */
        label[0] = opcode[0] = operand[0] = 0;
        if (line[0] == ' ' || line[0] == '\t') sscanf(line, "%31s %63s", opcode, operand);
        else sscanf(line, "%31s %31s %63s", label, opcode, operand);
        if (first) {
            first = 0;
            if (strcmp(opcode, "START") == 0) {
                start = locctr = (int)strtol(operand, NULL, 16);
                fprintf(im, "%04X %s %s %s\n", locctr, label[0] ? label : "-", opcode, operand);
                continue;
            }
        }
        if (strcmp(opcode, "END") == 0) { fprintf(im, "---- %s %s %s\n", label[0] ? label : "-", opcode, operand); break; }
        fprintf(im, "%04X %s %s %s\n", locctr, label[0] ? label : "-", opcode, operand[0] ? operand : "-");
        if (label[0]) {
            if (in_symtab(label)) printf("error: duplicate symbol %s\n", label);
            else { strcpy(symtab[nsym].name, label); symtab[nsym].address = locctr; nsym++; }
        }
        if (in_optab(opcode) || strcmp(opcode, "WORD") == 0) locctr += 3;
        else if (strcmp(opcode, "RESW") == 0) locctr += 3 * atoi(operand);
        else if (strcmp(opcode, "RESB") == 0) locctr += atoi(operand);
        else if (strcmp(opcode, "BYTE") == 0) {
            int len = (int)strlen(operand) - 3;                       /* C'EOF' or X'F1' */
            locctr += operand[0] == 'C' ? len : (len + 1) / 2;
        } else printf("error: invalid operation code %s\n", opcode);
    }
    fclose(in);
    fclose(im);
    FILE *f = fopen("symtab.txt", "w");
    printf("SYMTAB\n");
    for (int i = 0; i < nsym; i++) { fprintf(f, "%s %04X\n", symtab[i].name, symtab[i].address); printf("%-8s %04X\n", symtab[i].name, symtab[i].address); }
    fclose(f);
    f = fopen("length.txt", "w");
    fprintf(f, "%04X\n", locctr - start);
    fclose(f);
    printf("\nProgram length: %04X\n\nINTERMEDIATE FILE\n", locctr - start);
    f = fopen("intermediate.txt", "r");
    while (fgets(line, sizeof line, f)) fputs(line, stdout);
    fclose(f);
    return 0;
}
` } },
  { title: "Practical 7: pass two of a SIC assembler", about: "Object codes, and the object program with H, T and E records.", files: { "sicpass2.c": String.raw`/* Practical 7: pass two of a two-pass SIC assembler. Reads intermediate.txt, symtab.txt and length.txt (written by
   sicpass1) and optab.txt; prints the listing with object codes and the object program (also objectprogram.txt).
   Run: ./sicpass1 copy.asm && ./sicpass2 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static struct { char name[16]; int code; } optab[100];
static struct { char name[16]; int address; } symtab[300];
static int nop, nsym;
static FILE *obj;
static char text[70];                            /* the Text record being filled, in hex */
static int text_start = -1;

static int opcode_of(const char *w) { for (int i = 0; i < nop; i++) if (strcmp(optab[i].name, w) == 0) return optab[i].code; return -1; }
static int address_of(const char *w) {
    for (int i = 0; i < nsym; i++) if (strcmp(symtab[i].name, w) == 0) return symtab[i].address;
    printf("error: undefined symbol %s\n", w);
    return 0;
}
static void flush(void) {
    if (text_start >= 0 && text[0]) {
        fprintf(obj, "T^%06X^%02X^%s\n", text_start, (int)strlen(text) / 2, text);
        printf("T^%06X^%02X^%s\n", text_start, (int)strlen(text) / 2, text);
    }
    text[0] = 0;
    text_start = -1;
}
static void add(int loc, const char *code) {
    if (text_start >= 0 && strlen(text) + strlen(code) > 60) flush();    /* at most 30 bytes a record */
    if (text_start < 0) text_start = loc;
    strcat(text, code);
}

int main(void) {
    char name[32], line[256], loc[16], label[32], op[32], operand[64], code[70];
    int value, length = 0, start = 0, first_exec = -1;
    FILE *f = fopen("optab.txt", "r");
    if (!f) { perror("optab.txt"); return 1; }
    while (nop < 100 && fscanf(f, "%15s %x", optab[nop].name, &optab[nop].code) == 2) nop++;
    fclose(f);
    f = fopen("symtab.txt", "r");
    if (!f) { perror("symtab.txt (run sicpass1 first)"); return 1; }
    while (nsym < 300 && fscanf(f, "%15s %x", name, &value) == 2) { strcpy(symtab[nsym].name, name); symtab[nsym].address = value; nsym++; }
    fclose(f);
    if ((f = fopen("length.txt", "r"))) { fscanf(f, "%x", &length); fclose(f); }
    FILE *im = fopen("intermediate.txt", "r");
    obj = fopen("objectprogram.txt", "w");
    if (!im) { perror("intermediate.txt"); return 1; }
    char header[80] = "";
    printf("LOC  LABEL    OP     OPERAND    OBJECT CODE\n");
    while (fgets(line, sizeof line, im)) {
        operand[0] = 0;
        if (sscanf(line, "%15s %31s %31s %63s", loc, label, op, operand) < 3) continue;
        int at = (int)strtol(loc, NULL, 16);
        code[0] = 0;
        if (strcmp(op, "START") == 0) {
            start = at;
            sprintf(header, "H^%-6s^%06X^%06X", strcmp(label, "-") ? label : "", start, length);
            fprintf(obj, "%s\n", header);
        } else if (strcmp(op, "END") == 0) {
            flush();
            first_exec = strcmp(operand, "") && strcmp(operand, "-") ? address_of(operand) : start;
        } else if (strcmp(op, "BYTE") == 0) {
            if (operand[0] == 'C') for (char *c = operand + 2; *c && *c != '\''; c++) sprintf(code + strlen(code), "%02X", (unsigned char)*c);
            else { strncpy(code, operand + 2, strlen(operand) - 3); code[strlen(operand) - 3] = 0; }
        } else if (strcmp(op, "WORD") == 0) sprintf(code, "%06X", atoi(operand) & 0xFFFFFF);
        else if (strcmp(op, "RESW") == 0 || strcmp(op, "RESB") == 0) flush();                /* a gap: a new record */
        else {
            int oc = opcode_of(op), address = 0;
            if (oc < 0) printf("error: invalid operation code %s\n", op);
            else {
                if (strcmp(operand, "-") && operand[0]) {
                    char *x = strstr(operand, ",X");
                    if (x) *x = 0;
                    address = address_of(operand) | (x ? 0x8000 : 0);                       /* the index bit */
                }
                sprintf(code, "%02X%04X", oc, address);
            }
        }
        if (strcmp(op, "START") && strcmp(op, "END")) printf("%-4s %-8s %-6s %-10s %s\n", loc, strcmp(label, "-") ? label : "", op, strcmp(operand, "-") ? operand : "", code);
        if (code[0]) add(at, code);
    }
    fprintf(obj, "E^%06X\n", first_exec >= 0 ? first_exec : start);
    fclose(im);
    fclose(obj);
    printf("\nOBJECT PROGRAM\n");
    f = fopen("objectprogram.txt", "r");
    while (fgets(line, sizeof line, f)) if (line[0] != 'T') fputs(line, stdout);
    fclose(f);
    return 0;
}
` } },
  { title: "Practical 8: a single-pass assembler", about: "Forward references completed with extra Text records.", files: { "onepass.c": String.raw`/* Practical 8: a single-pass (load-and-go style) assembler for SIC. ./onepass copy.asm
   A symbol used before it is defined gets a list of the places to complete; when the symbol is defined, a Text record
   of 2 bytes is written for each of them. Prints the object program (also objectprogram.txt). */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define MAXREF 50
struct sym { char name[16]; int address; int nref; int ref[MAXREF]; int xbit[MAXREF]; };   /* address -1: not yet */
static struct sym symtab[300];
static struct { char name[16]; int code; } optab[100];
static int nsym, nop;
static char records[2000][80];                  /* the object program, kept until the length is known */
static int nrec;
static char text[70];
static int text_start = -1;

static int opcode_of(const char *w) { for (int i = 0; i < nop; i++) if (strcmp(optab[i].name, w) == 0) return optab[i].code; return -1; }
static struct sym *symbol(const char *w) {
    for (int i = 0; i < nsym; i++) if (strcmp(symtab[i].name, w) == 0) return &symtab[i];
    strcpy(symtab[nsym].name, w);
    symtab[nsym].address = -1;
    symtab[nsym].nref = 0;
    return &symtab[nsym++];
}
static void flush(void) {
    if (text_start >= 0 && text[0]) sprintf(records[nrec++], "T^%06X^%02X^%s", text_start, (int)strlen(text) / 2, text);
    text[0] = 0;
    text_start = -1;
}
static void add(int loc, const char *code) {
    if (text_start >= 0 && (strlen(text) + strlen(code) > 60 || loc != text_start + (int)strlen(text) / 2)) flush();
    if (text_start < 0) text_start = loc;
    strcat(text, code);
}

int main(int argc, char *argv[]) {
    FILE *f = fopen("optab.txt", "r");
    if (!f) { perror("optab.txt"); return 1; }
    while (nop < 100 && fscanf(f, "%15s %x", optab[nop].name, &optab[nop].code) == 2) nop++;
    fclose(f);
    const char *file = argc > 1 ? argv[1] : "copy.asm";
    FILE *in = fopen(file, "r");
    if (!in) { perror(file); return 1; }
    char line[256], label[32], op[32], operand[64], code[70], name[32] = "";
    int locctr = 0, start = 0, first = 1, first_exec = -1;
    while (fgets(line, sizeof line, in)) {
        if (line[0] == '.' || line[strspn(line, " \t\r\n")] == 0) continue;
        label[0] = op[0] = operand[0] = code[0] = 0;
        if (line[0] == ' ' || line[0] == '\t') sscanf(line, "%31s %63s", op, operand);
        else sscanf(line, "%31s %31s %63s", label, op, operand);
        if (first) {
            first = 0;
            if (strcmp(op, "START") == 0) { start = locctr = (int)strtol(operand, NULL, 16); strcpy(name, label); continue; }
        }
        if (strcmp(op, "END") == 0) {
            if (operand[0]) first_exec = symbol(operand)->address;
            break;
        }
        if (label[0]) {                          /* a definition: complete the forward references */
            struct sym *s = symbol(label);
            if (s->address >= 0) printf("error: duplicate symbol %s\n", label);
            s->address = locctr;
            if (s->nref) {
                flush();
                for (int k = 0; k < s->nref; k++) sprintf(records[nrec++], "T^%06X^02^%04X", s->ref[k], locctr | (s->xbit[k] ? 0x8000 : 0));
                s->nref = 0;
            }
        }
        int oc = opcode_of(op);
        if (oc >= 0) {
            int address = 0;
            if (operand[0]) {
                char *x = strstr(operand, ",X");
                if (x) *x = 0;
                struct sym *s = symbol(operand);
                if (s->address >= 0) address = s->address;
                else if (s->nref < MAXREF) { s->xbit[s->nref] = x != NULL; s->ref[s->nref++] = locctr + 1; }   /* complete later */
                if (x) address |= 0x8000;
            }
            sprintf(code, "%02X%04X", oc, address);
            add(locctr, code);
            locctr += 3;
        } else if (strcmp(op, "WORD") == 0) { sprintf(code, "%06X", atoi(operand) & 0xFFFFFF); add(locctr, code); locctr += 3; }
        else if (strcmp(op, "BYTE") == 0) {
            if (operand[0] == 'C') for (char *c = operand + 2; *c && *c != '\''; c++) sprintf(code + strlen(code), "%02X", (unsigned char)*c);
            else { strncpy(code, operand + 2, strlen(operand) - 3); code[strlen(operand) - 3] = 0; }
            add(locctr, code);
            locctr += (int)strlen(code) / 2;
        } else if (strcmp(op, "RESW") == 0) { flush(); locctr += 3 * atoi(operand); }
        else if (strcmp(op, "RESB") == 0) { flush(); locctr += atoi(operand); }
        else printf("error: invalid operation code %s\n", op);
    }
    fclose(in);
    flush();
    for (int i = 0; i < nsym; i++) if (symtab[i].address < 0) printf("error: undefined symbol %s\n", symtab[i].name);
    FILE *out = fopen("objectprogram.txt", "w");
    printf("H^%-6s^%06X^%06X\n", name, start, locctr - start);
    fprintf(out, "H^%-6s^%06X^%06X\n", name, start, locctr - start);
    for (int i = 0; i < nrec; i++) { printf("%s\n", records[i]); fprintf(out, "%s\n", records[i]); }
    printf("E^%06X\n", first_exec >= 0 ? first_exec : start);
    fprintf(out, "E^%06X\n", first_exec >= 0 ? first_exec : start);
    fclose(out);
    return 0;
}
` } },
  { title: "Practical 9: an absolute loader", about: "Text records into memory, then the memory printed.", files: { "absloader.c": String.raw`/* Practical 9: an absolute loader. ./absloader abs.obj
   Puts each Text record's bytes into memory at its address and prints the memory that was loaded. */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static unsigned char memory[1 << 20];
static unsigned char loaded[1 << 20];

int main(int argc, char *argv[]) {
    const char *file = argc > 1 ? argv[1] : "abs.obj";
    FILE *in = fopen(file, "r");
    if (!in) { perror(file); return 1; }
    char line[512], name[16] = "";
    int start = 0, length = 0, exec = -1, lo = 1 << 20, hi = -1;
    while (fgets(line, sizeof line, in)) {
        line[strcspn(line, "\r\n")] = 0;
        char *field[80];
        int n = 0;
        for (char *p = strtok(line, "^"); p && n < 80; p = strtok(NULL, "^")) field[n++] = p;
        if (n == 0) continue;
        if (field[0][0] == 'H' && n >= 4) {
            sscanf(field[1], "%15s", name);
            start = (int)strtol(field[2], NULL, 16);
            length = (int)strtol(field[3], NULL, 16);
        } else if (field[0][0] == 'T' && n >= 3) {
            int at = (int)strtol(field[1], NULL, 16);
            for (int k = 3; k < n; k++)                                /* the object codes (one field or many) */
                for (char *h = field[k]; h[0] && h[1]; h += 2) {
                    char byte[3] = {h[0], h[1], 0};
                    memory[at] = (unsigned char)strtol(byte, NULL, 16);
                    loaded[at] = 1;
                    if (at < lo) lo = at;
                    if (at > hi) hi = at;
                    at++;
                }
        } else if (field[0][0] == 'E') exec = n > 1 ? (int)strtol(field[1], NULL, 16) : start;
    }
    fclose(in);
    printf("Program %s: loaded at %06X, length %06X\n", name, start, length);
    for (int row = lo & ~15; row <= hi; row += 16) {                    /* 16 bytes a row, as Beck prints memory */
        printf("%06X ", row);
        for (int k = 0; k < 16; k++) {
            if (k % 4 == 0) printf(" ");
            if (loaded[row + k]) printf("%02X", memory[row + k]); else printf("xx");
        }
        printf("\n");
    }
    if (exec >= 0) printf("Execution begins at %06X\n", exec);
    return 0;
}
` } },
  { title: "Practical 10: a relocating loader", about: "The program moved to a new address, with its Modification records applied.", files: { "relocloader.c": String.raw`/* Practical 10: a relocating loader. ./relocloader reloc.obj 4000
   Loads the program at the address given (hex): Text records move by (that address - the Header's start), and each
   Modification record adds the same amount to the field it names (5 or 6 half-bytes). */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static unsigned char memory[1 << 20], loaded[1 << 20];

int main(int argc, char *argv[]) {
    const char *file = argc > 1 ? argv[1] : "reloc.obj";
    int load = argc > 2 ? (int)strtol(argv[2], NULL, 16) : 0;
    if (argc <= 2) { printf("Load address (hex): "); if (scanf("%x", &load) != 1) load = 0; }
    FILE *in = fopen(file, "r");
    if (!in) { perror(file); return 1; }
    char line[512];
    int start = 0, delta = 0, exec = -1, lo = 1 << 20, hi = -1;
    while (fgets(line, sizeof line, in)) {
        line[strcspn(line, "\r\n")] = 0;
        char *field[80];
        int n = 0;
        for (char *p = strtok(line, "^"); p && n < 80; p = strtok(NULL, "^")) field[n++] = p;
        if (n == 0) continue;
        switch (field[0][0]) {
        case 'H':
            start = (int)strtol(field[2], NULL, 16);
            delta = load - start;
            break;
        case 'T': {
            int at = (int)strtol(field[1], NULL, 16) + delta;
            for (int k = 3; k < n; k++)
                for (char *h = field[k]; h[0] && h[1]; h += 2) {
                    char byte[3] = {h[0], h[1], 0};
                    memory[at] = (unsigned char)strtol(byte, NULL, 16);
                    loaded[at] = 1;
                    if (at < lo) lo = at;
                    if (at > hi) hi = at;
                    at++;
                }
            break;
        }
        case 'M': {                               /* add delta to the field's half-bytes */
            int at = (int)strtol(field[1], NULL, 16) + delta, halves = (int)strtol(field[2], NULL, 16);
            long word = ((long)memory[at] << 16) | (memory[at + 1] << 8) | memory[at + 2];
            long mask = halves >= 6 ? 0xFFFFFF : 0xFFFFF;
            long fieldv = ((word & mask) + delta) & mask;
            word = (word & ~mask) | fieldv;
            memory[at] = (word >> 16) & 255; memory[at + 1] = (word >> 8) & 255; memory[at + 2] = word & 255;
            break;
        }
        case 'E':
            exec = (n > 1 ? (int)strtol(field[1], NULL, 16) : start) + delta;
            break;
        }
    }
    fclose(in);
    printf("Loaded at %06X (relocated by %06X)\n", load, delta & 0xFFFFFF);
    for (int row = lo & ~15; row <= hi; row += 16) {
        printf("%06X ", row);
        for (int k = 0; k < 16; k++) {
            if (k % 4 == 0) printf(" ");
            if (loaded[row + k]) printf("%02X", memory[row + k]); else printf("xx");
        }
        printf("\n");
    }
    if (exec >= 0) printf("Execution begins at %06X\n", exec);
    return 0;
}
` } },
  { title: "Practical 11: a linking loader", about: "Two passes: ESTAB, then loading and linking the control sections.", files: { "linkloader.c": String.raw`/* Practical 11: a two-pass linking loader. ./linkloader link.obj 4000
   Pass 1 gives every control section its address (from the one given, in hex) and builds ESTAB from the H and D records;
   pass 2 loads the T records and applies each M record with the address of the symbol it names. */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static unsigned char memory[1 << 20], loaded[1 << 20];
static struct { char section[16], name[16]; int address, length; } estab[200];
static int nest;

static void trim(char *s) { char *e = s + strlen(s); while (e > s && (e[-1] == ' ' || e[-1] == '\t')) *--e = 0; }
static int lookup(const char *name) {
    for (int i = 0; i < nest; i++) if (strcmp(estab[i].name, name) == 0) return estab[i].address;
    printf("error: %s is not defined in any control section\n", name);
    return 0;
}
static int split(char *line, char **field) {
    int n = 0;
    line[strcspn(line, "\r\n")] = 0;
    for (char *p = strtok(line, "^"); p && n < 80; p = strtok(NULL, "^")) { trim(p); field[n++] = p; }
    return n;
}

int main(int argc, char *argv[]) {
    const char *file = argc > 1 ? argv[1] : "link.obj";
    int progaddr = argc > 2 ? (int)strtol(argv[2], NULL, 16) : 0;
    if (argc <= 2) { printf("Load address (hex): "); if (scanf("%x", &progaddr) != 1) progaddr = 0; }
    FILE *in = fopen(file, "r");
    if (!in) { perror(file); return 1; }
    char line[512], *field[80], section[16] = "";
    int csaddr = progaddr, cslth = 0, n, exec = progaddr, lo = 1 << 20, hi = -1;
    /* pass 1: ESTAB */
    while (fgets(line, sizeof line, in)) {
        if ((n = split(line, field)) == 0) continue;
        if (field[0][0] == 'H') {
            csaddr += cslth;                      /* the next section begins where this one ends */
            strcpy(section, field[1]);
            cslth = (int)strtol(field[3], NULL, 16);
            strcpy(estab[nest].section, section); strcpy(estab[nest].name, section);
            estab[nest].address = csaddr; estab[nest].length = cslth; nest++;
        } else if (field[0][0] == 'D')
            for (int k = 1; k + 1 < n; k += 2) {
                strcpy(estab[nest].section, section); strcpy(estab[nest].name, field[k]);
                estab[nest].address = csaddr + (int)strtol(field[k + 1], NULL, 16); estab[nest].length = 0; nest++;
            }
    }
    printf("ESTAB\nSECTION  SYMBOL   ADDRESS  LENGTH\n");
    for (int i = 0; i < nest; i++)
        if (estab[i].length || strcmp(estab[i].section, estab[i].name) == 0) printf("%-8s %-8s %06X   %06X\n", estab[i].name, "", estab[i].address, estab[i].length);
        else printf("%-8s %-8s %06X\n", "", estab[i].name, estab[i].address);
    /* pass 2: load and link */
    rewind(in);
    csaddr = progaddr;
    cslth = 0;
    while (fgets(line, sizeof line, in)) {
        if ((n = split(line, field)) == 0) continue;
        if (field[0][0] == 'H') { csaddr += cslth; cslth = (int)strtol(field[3], NULL, 16); }
        else if (field[0][0] == 'T') {
            int at = csaddr + (int)strtol(field[1], NULL, 16);
            for (int k = 3; k < n; k++)
                for (char *h = field[k]; h[0] && h[1]; h += 2) {
                    char byte[3] = {h[0], h[1], 0};
                    memory[at] = (unsigned char)strtol(byte, NULL, 16);
                    loaded[at] = 1;
                    if (at < lo) lo = at;
                    if (at > hi) hi = at;
                    at++;
                }
        } else if (field[0][0] == 'M' && n >= 4) {
            int at = csaddr + (int)strtol(field[1], NULL, 16), halves = (int)strtol(field[2], NULL, 16);
            int value = lookup(field[3] + 1) * (field[3][0] == '-' ? -1 : 1);
            long word = ((long)memory[at] << 16) | (memory[at + 1] << 8) | memory[at + 2];
            long mask = halves >= 6 ? 0xFFFFFF : 0xFFFFF;
            word = (word & ~mask) | (((word & mask) + value) & mask);
            memory[at] = (word >> 16) & 255; memory[at + 1] = (word >> 8) & 255; memory[at + 2] = word & 255;
        } else if (field[0][0] == 'E' && n > 1) exec = csaddr + (int)strtol(field[1], NULL, 16);
    }
    fclose(in);
    printf("\nMEMORY\n");
    for (int row = lo & ~15; row <= hi; row += 16) {
        printf("%06X ", row);
        for (int k = 0; k < 16; k++) {
            if (k % 4 == 0) printf(" ");
            if (loaded[row + k]) printf("%02X", memory[row + k]); else printf("xx");
        }
        printf("\n");
    }
    printf("Execution begins at %06X\n", exec);
    return 0;
}
` } },
  { title: "Practical 12: a lexical analyser", about: "Keywords, identifiers, constants, strings, operators and special symbols.", files: { "lexer.c": String.raw`/* Practical 12: a lexical analyser for C. ./lexer test.c
   Prints each token with its class; skips spaces, comments and preprocessor lines. */
#include <stdio.h>
#include <string.h>
#include <ctype.h>

static const char *KEYWORDS[] = {"auto", "break", "case", "char", "const", "continue", "default", "do", "double", "else",
    "enum", "extern", "float", "for", "goto", "if", "int", "long", "register", "return", "short", "signed", "sizeof",
    "static", "struct", "switch", "typedef", "union", "unsigned", "void", "volatile", "while"};

static int is_keyword(const char *w) {
    for (size_t i = 0; i < sizeof KEYWORDS / sizeof *KEYWORDS; i++) if (strcmp(KEYWORDS[i], w) == 0) return 1;
    return 0;
}

int main(int argc, char *argv[]) {
    const char *file = argc > 1 ? argv[1] : "test.c";
    FILE *f = fopen(file, "r");
    if (!f) { perror(file); return 1; }
    int c, line_start = 1;
    char tok[256];
    while ((c = fgetc(f)) != EOF) {
        if (c == '\n') { line_start = 1; continue; }
        if (isspace(c)) continue;
        if (c == '#' && line_start) { while ((c = fgetc(f)) != EOF && c != '\n'); line_start = 1; continue; }
        line_start = 0;
        int k = 0;
        if (c == '/') {                            /* a comment, or the operator / */
            int d = fgetc(f);
            if (d == '/') { while ((c = fgetc(f)) != EOF && c != '\n'); line_start = 1; continue; }
            if (d == '*') { int prev = 0; while ((c = fgetc(f)) != EOF && !(prev == '*' && c == '/')) prev = c; continue; }
            ungetc(d, f);
            printf("/\toperator\n");
        } else if (isalpha(c) || c == '_') {       /* a keyword or an identifier */
            do tok[k++] = (char)c; while ((c = fgetc(f)) != EOF && (isalnum(c) || c == '_') && k < 255);
            tok[k] = 0;
            ungetc(c, f);
            printf("%s\t%s\n", tok, is_keyword(tok) ? "keyword" : "identifier");
        } else if (isdigit(c)) {                   /* a number: integer or real */
            do tok[k++] = (char)c; while ((c = fgetc(f)) != EOF && (isdigit(c) || c == '.') && k < 255);
            tok[k] = 0;
            ungetc(c, f);
            printf("%s\tconstant\n", tok);
        } else if (c == '"' || c == '\'') {        /* a string, or a character constant */
            int quote = c;
            tok[k++] = (char)c;
            while ((c = fgetc(f)) != EOF && k < 254) {
                tok[k++] = (char)c;
                if (c == '\\') { c = fgetc(f); tok[k++] = (char)c; continue; }
                if (c == quote) break;
            }
            tok[k] = 0;
            printf("%s\t%s\n", tok, quote == '"' ? "string" : "constant");
        } else if (strchr("(){}[];,", c)) printf("%c\tspecial symbol\n", c);
        else {                                     /* an operator: one or two characters */
            int d = fgetc(f);
            char two[3] = {(char)c, (char)d, 0};
            const char *pairs[] = {"==", "!=", "<=", ">=", "&&", "||", "++", "--", "+=", "-=", "*=", "/=", "->"};
            int found = 0;
            for (size_t i = 0; i < sizeof pairs / sizeof *pairs; i++) if (strcmp(two, pairs[i]) == 0) found = 1;
            if (found) printf("%s\toperator\n", two);
            else { ungetc(d, f); printf("%c\toperator\n", c); }
        }
    }
    fclose(f);
    return 0;
}
` } },
  { title: "Practical 13: a calculator with lex and yacc", about: "flex and bison: tokens, a grammar with precedence, and actions.", files: {
    "calc.y": String.raw`%{
/* Practical 13: a calculator. Build:  bison -d calc.y && flex calc.l && gcc calc.tab.c lex.yy.c -o calc */
#include <stdio.h>
int yylex(void);
void yyerror(const char *s) { fprintf(stderr, "error: %s\n", s); }
%}

%token NUMBER
%left '+' '-'
%left '*' '/'
%right UMINUS

%%
lines : /* nothing */
      | lines line
      ;
line  : expr '\n'          { printf("%d\n", $1); }
      | '\n'
      | error '\n'         { yyerrok; }
      ;
expr  : expr '+' expr      { $$ = $1 + $3; }
      | expr '-' expr      { $$ = $1 - $3; }
      | expr '*' expr      { $$ = $1 * $3; }
      | expr '/' expr      { if ($3 == 0) { yyerror("division by zero"); $$ = 0; } else $$ = $1 / $3; }
      | '-' expr %prec UMINUS { $$ = -$2; }
      | '(' expr ')'       { $$ = $2; }
      | NUMBER
      ;
%%

int main(void) { return yyparse(); }
`,
    "calc.l": String.raw`%{
/* The tokens of calc.y: numbers, operators, parentheses and the end of a line. */
#include <stdlib.h>
#include "calc.tab.h"
%}
%option noyywrap

%%
[0-9]+      { yylval = atoi(yytext); return NUMBER; }
[-+*/()\n]  { return yytext[0]; }
[ \t]       ;
.           { fprintf(stderr, "unexpected %s\n", yytext); }
%%
` } },
  { title: "Practical 14: x86 assembly with NASM", about: "System calls with int 0x80: writing a message, and the exit status.", files: {
    "hello.asm": String.raw`; Practical 14: hello.asm, for 32-bit Linux, without the C library.
;   nasm -f elf32 hello.asm -o hello.o && ld -m elf_i386 hello.o -o hello && ./hello
section .data
msg     db      "Hello from NASM", 10           ; the text and a newline
len     equ     $ - msg                         ; its length, worked out by the assembler

section .text
global _start
_start:
        mov     eax, 4                          ; system call 4: write
        mov     ebx, 1                          ;   to standard output
        mov     ecx, msg                        ;   from msg
        mov     edx, len                        ;   len bytes
        int     0x80
        mov     eax, 1                          ; system call 1: exit
        mov     ebx, 0                          ;   with status 0
        int     0x80
`,
    "sum.asm": String.raw`; sum.asm: 1 + 2 + ... + 10, as the exit status.   ./sum; echo $?   prints 55
section .text
global _start
_start:
        mov     ecx, 10                         ; count down from 10
        xor     ebx, ebx                        ; ebx = 0, the sum
next:   add     ebx, ecx
        loop    next                            ; ecx = ecx - 1, and again until it is 0
        mov     eax, 1                          ; exit, with ebx as the status
        int     0x80
` } },
  { title: "Practical 15: static and shared libraries", about: "ar, -fPIC -shared, linking each way, and nm, readelf, ldd.", files: {
    "mymath.h": String.raw`#ifndef MYMATH_H
#define MYMATH_H
int add(int a, int b);
int multiply(int a, int b);
#endif
`,
    "mymath.c": String.raw`#include "mymath.h"

int add(int a, int b) { return a + b; }
int multiply(int a, int b) { return a * b; }
`,
    "main.c": String.raw`#include <stdio.h>
#include "mymath.h"

int main(void) {
    printf("add(2, 3) = %d\n", add(2, 3));
    printf("multiply(4, 5) = %d\n", multiply(4, 5));
    return 0;
}
`,
    "libs.sh": String.raw`#!/bin/sh
# Practical 15: type these one at a time (or: sh libs.sh)
gcc -c mymath.c -o mymath.o                     # an object file
ar rcs libmymath.a mymath.o                     # the static library: an archive of object files
ar t libmymath.a
gcc main.c libmymath.a -o prog_static           # the library's code is copied into the program
gcc -fPIC -shared mymath.c -o libmymath.so      # the shared library: position-independent code
gcc main.c -L. -lmymath -o prog_shared          # the program only names the library
readelf -d prog_shared | grep NEEDED            # ... and needs it when it runs
LD_LIBRARY_PATH=. ./prog_shared
./prog_static
nm mymath.o                                     # T: defined here (in .text)
gcc -c main.c -o main.o && nm main.o            # U: used here, defined elsewhere
objdump -r main.o                               # the relocations the linker completes
ls -l prog_static prog_shared
` } },
  { title: "Practical 16: the bug in average.c", about: "The loop runs from 1 to n (one too far), and sum / n divides integers.", files: { "average.c": String.raw`#include <stdio.h>

/* The average of the numbers: it prints "Average = 5.50". Two fixes:
   the loop runs from 0 to n - 1 (it ran from 1 to n, adding numbers[6], which is past the end),
   and the division is done in floating point (sum / n divided integers: 33 / 6 = 5). */
int main(void) {
    int numbers[6] = {2, 4, 6, 8, 7, 6};
    int n = 6, sum = 0;
    for (int i = 0; i < n; i++)
        sum += numbers[i];
    float average = (float) sum / n;
    printf("Average = %.2f\n", average);
    return 0;
}
` } },
  { title: "Practical 17: building with make", about: "Rules, dependencies, and only what changed is made again.", files: {
    "Makefile": "# Practical 17: make builds app; it remakes only what is older than what it is made from.\nCC = gcc\nCFLAGS = -Wall\n\napp: main.o util.o\n\t$(CC) main.o util.o -o app\n\nmain.o: main.c util.h\n\t$(CC) $(CFLAGS) -c main.c\n\nutil.o: util.c util.h\n\t$(CC) $(CFLAGS) -c util.c\n\nclean:\n\trm -f app *.o\n",
    "main.c": String.raw`#include <stdio.h>
#include "util.h"

int main(void) {
    printf("square(7) = %d\n", square(7));
    return 0;
}
`,
    "util.c": String.raw`#include "util.h"

int square(int x) { return x * x; }
`,
    "util.h": String.raw`#ifndef UTIL_H
#define UTIL_H
int square(int x);
#endif
` } },
  { title: "Practical 18: macros of the C preprocessor", about: "Parentheses, # and ##, and conditional compilation.", files: {
    "mymacros.h": String.raw`/* Practical 18: see what the preprocessor makes of them with  gcc -E test.c */
#ifndef MYMACROS_H
#define MYMACROS_H
#include <stdio.h>

#define SQUARE(x)       ((x) * (x))              /* each argument, and the whole, in parentheses */
#define MAX(a, b)       ((a) > (b) ? (a) : (b))
#define STR(x)          #x                       /* the argument as a string */
#define CONCAT(a, b)    a##b                     /* two names joined into one */

#ifdef DEBUG                                     /* gcc -DDEBUG ... */
#define DEBUG_PRINT(msg) printf("DEBUG: %s\n", msg)
#else
#define DEBUG_PRINT(msg) ((void) 0)
#endif

#endif
`,
    "test.c": String.raw`#include "mymacros.h"

int main(void) {
    int i = 2;
    printf("%d %d %s\n", SQUARE(i + 1), MAX(3, 7), STR(hello world));
    int CONCAT(var, 1) = 5;
    printf("%d\n", var1);
    DEBUG_PRINT("this line shows only with -DDEBUG");
    return 0;
}
` } },
  { title: "Practical 19: a simple text editor", about: "A line editor: display, append, insert, delete, replace and save.", files: { "editor.c": String.raw`/* Practical 19: a line editor. ./editor notes.txt
   Commands: p (print), a TEXT (append), i N TEXT (insert before line N), d N (delete line N),
             r OLD NEW (replace the word OLD with NEW everywhere), w (write the file), q (quit) */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define MAXLINES 1000
static char *lines[MAXLINES];
static int count;

static void insert(int at, const char *text) {
    if (count == MAXLINES) { printf("the buffer is full\n"); return; }
    memmove(&lines[at + 1], &lines[at], (count - at) * sizeof *lines);
    lines[at] = strdup(text);
    count++;
}

int main(int argc, char *argv[]) {
    const char *file = argc > 1 ? argv[1] : "notes.txt";
    char buf[1024];
    FILE *f = fopen(file, "r");
    if (f) {
        while (fgets(buf, sizeof buf, f)) { buf[strcspn(buf, "\n")] = 0; insert(count, buf); }
        fclose(f);
    }
    printf("%s: %d lines. Commands: p, a TEXT, i N TEXT, d N, r OLD NEW, w, q\n", file, count);
    while (printf("> "), fflush(stdout), fgets(buf, sizeof buf, stdin)) {
        buf[strcspn(buf, "\n")] = 0;
        char cmd = buf[0], *arg = buf[1] ? buf + 2 : buf + 1;
        int n;
        if (cmd == 'p') for (int k = 0; k < count; k++) printf("%3d  %s\n", k + 1, lines[k]);
        else if (cmd == 'a') insert(count, arg);
        else if (cmd == 'i' && sscanf(arg, "%d", &n) == 1 && n >= 1 && n <= count + 1) insert(n - 1, strchr(arg, ' ') ? strchr(arg, ' ') + 1 : "");
        else if (cmd == 'd' && sscanf(arg, "%d", &n) == 1 && n >= 1 && n <= count) {
            free(lines[n - 1]);
            memmove(&lines[n - 1], &lines[n], (count - n) * sizeof *lines);
            count--;
        } else if (cmd == 'r') {
            char old[100], new[100], out[2048];
            if (sscanf(arg, "%99s %99s", old, new) != 2) { printf("r OLD NEW\n"); continue; }
            for (int k = 0; k < count; k++) {
                out[0] = 0;
                for (char *s = lines[k], *hit; (hit = strstr(s, old)); s = hit + strlen(old)) {
                    strncat(out, s, hit - s);
                    strcat(out, new);
                    if (!strstr(hit + strlen(old), old)) { strcat(out, hit + strlen(old)); goto done; }
                }
                continue;
            done:
                free(lines[k]);
                lines[k] = strdup(out);
            }
        } else if (cmd == 'w') {
            f = fopen(file, "w");
            for (int k = 0; k < count; k++) fprintf(f, "%s\n", lines[k]);
            fclose(f);
            printf("%d lines written to %s\n", count, file);
        } else if (cmd == 'q') break;
        else printf("?\n");
    }
    return 0;
}
` } },
];
