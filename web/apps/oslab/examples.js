// FoCT Virtual Labs - OS Lab: example programs (Examples menu). Each opens in a tab of its own. During an exam the
// lab server sends this file empty (server/exam_mode.py, EXAMPLE_STUBS), and the programs are not in the Linux image,
// so they cannot be found there either.
export const EXAMPLES = [
  { name: "fork.c", title: "fork() and wait(): parent and child processes", text: String.raw`#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>
#include <sys/wait.h>

int main(void) {
    printf("parent %d starts\n", getpid());
    pid_t pid = fork();
    if (pid < 0) { perror("fork"); return 1; }
    if (pid == 0) {
        printf("child %d, my parent is %d\n", getpid(), getppid());
        exit(7);
    }
    int status;
    wait(&status);
    printf("parent: child %d exited with status %d\n", pid, WEXITSTATUS(status));
    return 0;
}
` },
  { name: "zombie.c", title: "A zombie process (ps shows it as Z)", text: String.raw`#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>
#include <sys/wait.h>

int main(void) {
    if (fork() == 0) {
        printf("child %d exits\n", getpid());
        exit(0);
    }
    sleep(1);                 /* the child has exited, but the parent has not waited for it yet */
    printf("\nbefore wait():\n");
    fflush(stdout);
    system("ps -o pid,ppid,stat,comm");      /* the child is a zombie: STAT Z, <defunct> */
    wait(NULL);
    printf("\nafter wait():\n");
    fflush(stdout);
    system("ps -o pid,ppid,stat,comm");
    return 0;
}
` },
  { name: "orphan.c", title: "An orphan process (init adopts it)", text: String.raw`#include <stdio.h>
#include <unistd.h>

int main(void) {
    if (fork() == 0) {
        printf("child %d, parent %d\n", getpid(), getppid());
        sleep(2);             /* meanwhile the parent ends */
        printf("child %d, parent is now %d (init adopted the orphan)\n", getpid(), getppid());
        return 0;
    }
    printf("parent %d ends without waiting\n", getpid());
    return 0;
}
` },
  { name: "exec.c", title: "exec(): a child runs another program", text: String.raw`#include <stdio.h>
#include <unistd.h>
#include <sys/wait.h>

int main(void) {
    pid_t pid = fork();
    if (pid == 0) {
        execlp("ls", "ls", "-l", NULL);          /* replaces the child with ls */
        perror("execlp");                        /* only reached if exec failed */
        return 1;
    }
    waitpid(pid, NULL, 0);
    printf("parent: ls has finished\n");
    return 0;
}
` },
  { name: "files.c", title: "File system calls: open, write, lseek, read", text: String.raw`#include <stdio.h>
#include <string.h>
#include <fcntl.h>
#include <unistd.h>

int main(void) {
    const char *text = "Operating systems\nFile system calls\n";
    int fd = open("notes.txt", O_CREAT | O_WRONLY | O_TRUNC, 0644);
    write(fd, text, strlen(text));
    close(fd);

    char buf[64] = {0};
    fd = open("notes.txt", O_RDONLY);
    lseek(fd, 18, SEEK_SET);                     /* skip the first line (18 bytes) */
    read(fd, buf, sizeof buf - 1);
    close(fd);
    printf("from byte 18: %s", buf);
    return 0;                                    /* notes.txt also appears in the editor */
}
` },
  { name: "pipe.c", title: "A pipe between parent and child", text: String.raw`#include <stdio.h>
#include <string.h>
#include <unistd.h>
#include <sys/wait.h>

int main(void) {
    int fd[2];
    char buf[64];
    pipe(fd);
    if (fork() == 0) {
        close(fd[0]);                            /* the child writes */
        const char *msg = "hello through the pipe";
        write(fd[1], msg, strlen(msg) + 1);
        return 0;
    }
    close(fd[1]);                                /* the parent reads */
    read(fd[0], buf, sizeof buf);
    printf("parent read: %s\n", buf);
    wait(NULL);
    return 0;
}
` },
  { name: "shm.c", title: "System V shared memory", text: String.raw`#include <stdio.h>
#include <string.h>
#include <unistd.h>
#include <sys/ipc.h>
#include <sys/shm.h>
#include <sys/wait.h>

int main(void) {
    int id = shmget(IPC_PRIVATE, 128, IPC_CREAT | 0600);
    char *mem = shmat(id, NULL, 0);
    if (fork() == 0) {
        strcpy(mem, "written by the child");
        return 0;
    }
    wait(NULL);
    printf("parent sees: %s\n", mem);
    shmdt(mem);
    shmctl(id, IPC_RMID, NULL);
    return 0;
}
` },
  { name: "msgq.c", title: "System V message queue", text: String.raw`#include <stdio.h>
#include <unistd.h>
#include <sys/ipc.h>
#include <sys/msg.h>
#include <sys/wait.h>

struct message { long type; char text[64]; };

int main(void) {
    int q = msgget(IPC_PRIVATE, IPC_CREAT | 0600);
    if (fork() == 0) {
        struct message m = { 1, "hello through a message queue" };
        msgsnd(q, &m, sizeof m.text, 0);
        return 0;
    }
    struct message m;
    msgrcv(q, &m, sizeof m.text, 1, 0);
    printf("parent received: %s\n", m.text);
    wait(NULL);
    msgctl(q, IPC_RMID, NULL);
    return 0;
}
` },
  { name: "signal.c", title: "Signals: a handler for SIGALRM", text: String.raw`#include <stdio.h>
#include <signal.h>
#include <unistd.h>

void on_alarm(int sig) {
    printf("caught signal %d (SIGALRM)\n", sig);
}

int main(void) {
    signal(SIGALRM, on_alarm);
    alarm(1);                                    /* SIGALRM in one second */
    pause();                                     /* sleep until a signal arrives */
    printf("back in main\n");
    return 0;
}
` },
  { name: "race.c", title: "Threads: a race condition, and a mutex that fixes it", text: String.raw`#include <stdio.h>
#include <pthread.h>

/* Two threads add 1 to the same counter a million times each. Without the mutex some
   additions are lost (a race condition): run it a few times. With the mutex, compile with
       gcc -DUSE_MUTEX race.c -o race -pthread
   Each thread reads the counter, works a little, then writes it back: this lab's emulated
   PC has one CPU and switches threads only between such steps, so a bare counter++ would
   not show the race here (on a multi-core PC it does). */
long counter = 0;
pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;

void *work(void *arg) {
    for (int i = 0; i < 1000000; i++) {
#ifdef USE_MUTEX
        pthread_mutex_lock(&lock);
#endif
        long seen = counter;                        /* read  */
        for (volatile int k = 0; k < 3; k++) ;      /* work  */
        counter = seen + 1;                         /* write */
#ifdef USE_MUTEX
        pthread_mutex_unlock(&lock);
#endif
    }
    return NULL;
}

int main(void) {
    pthread_t a, b;
    pthread_create(&a, NULL, work, NULL);
    pthread_create(&b, NULL, work, NULL);
    pthread_join(a, NULL);
    pthread_join(b, NULL);
    printf("counter = %ld (expected 2000000)\n", counter);
    return 0;
}
` },
  { name: "prodcons.c", title: "Producer-consumer with semaphores", text: String.raw`#include <stdio.h>
#include <pthread.h>
#include <semaphore.h>

#define N 5                       /* buffer size */
int buf[N], in = 0, out = 0;
sem_t empty, full;
pthread_mutex_t m = PTHREAD_MUTEX_INITIALIZER;

void *producer(void *a) {
    for (int i = 1; i <= 10; i++) {
        sem_wait(&empty);
        pthread_mutex_lock(&m);
        buf[in] = i; in = (in + 1) % N;
        printf("produced %d\n", i);
        pthread_mutex_unlock(&m);
        sem_post(&full);
    }
    return NULL;
}

void *consumer(void *a) {
    for (int i = 1; i <= 10; i++) {
        sem_wait(&full);
        pthread_mutex_lock(&m);
        int v = buf[out]; out = (out + 1) % N;
        printf("        consumed %d\n", v);
        pthread_mutex_unlock(&m);
        sem_post(&empty);
    }
    return NULL;
}

int main(void) {
    pthread_t p, c;
    sem_init(&empty, 0, N);
    sem_init(&full, 0, 0);
    pthread_create(&p, NULL, producer, NULL);
    pthread_create(&c, NULL, consumer, NULL);
    pthread_join(p, NULL);
    pthread_join(c, NULL);
    return 0;
}
` },
  { name: "philosophers.c", title: "Dining philosophers with semaphores", text: String.raw`#include <stdio.h>
#include <pthread.h>
#include <semaphore.h>
#include <unistd.h>

#define N 5
sem_t fork_sem[N];

void *philosopher(void *arg) {
    int i = *(int *)arg;
    int first = i, second = (i + 1) % N;
    if (i == N - 1) { first = (i + 1) % N; second = i; }   /* the last one picks up the other fork first: no deadlock */
    for (int meal = 1; meal <= 2; meal++) {
        printf("philosopher %d is thinking\n", i);
        usleep(1000);
        sem_wait(&fork_sem[first]);
        sem_wait(&fork_sem[second]);
        printf("philosopher %d eats meal %d\n", i, meal);
        usleep(1000);
        sem_post(&fork_sem[second]);
        sem_post(&fork_sem[first]);
    }
    return NULL;
}

int main(void) {
    pthread_t t[N];
    int id[N];
    for (int i = 0; i < N; i++) sem_init(&fork_sem[i], 0, 1);
    for (int i = 0; i < N; i++) { id[i] = i; pthread_create(&t[i], NULL, philosopher, &id[i]); }
    for (int i = 0; i < N; i++) pthread_join(t[i], NULL);
    printf("everyone has eaten\n");
    return 0;
}
` },
  { name: "fcfs.c", title: "FCFS CPU scheduling", text: String.raw`#include <stdio.h>

/* First Come First Served: waiting and turnaround times, and a Gantt chart */
int main(void) {
    int n = 4, burst[] = {5, 3, 8, 6};
    int start = 0, total_wait = 0, total_tat = 0;
    printf("Process  Burst  Waiting  Turnaround\n");
    for (int i = 0; i < n; i++) {
        int wait = start, tat = start + burst[i];
        printf("P%-7d %-6d %-8d %d\n", i + 1, burst[i], wait, tat);
        total_wait += wait;
        total_tat += tat;
        start += burst[i];
    }
    printf("Average waiting time    %.2f\n", (double)total_wait / n);
    printf("Average turnaround time %.2f\n", (double)total_tat / n);
    printf("Gantt chart: |");
    for (int i = 0; i < n; i++) printf(" P%d |", i + 1);
    printf("\n");
    return 0;
}
` },
  { name: "threads.py", title: "Python: threads, processes and os.fork", text: String.raw`import multiprocessing as mp
import os
import threading

counter = 0
lock = threading.Lock()

def work():
    global counter
    for _ in range(100000):
        with lock:
            counter += 1

def child(q):
    q.put(f"hello from process {os.getpid()}")

if __name__ == "__main__":       # multiprocessing starts its children by importing this file again
    threads = [threading.Thread(target=work) for _ in range(2)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    print("threads: counter =", counter)

    q = mp.Queue()
    p = mp.Process(target=child, args=(q,))
    p.start()
    print("multiprocessing:", q.get())
    p.join()

    pid = os.fork()
    if pid == 0:
        print("os.fork: I am the child", os.getpid())
        os._exit(0)
    os.waitpid(pid, 0)
    print("os.fork: the child", pid, "has finished")
` },
  { name: "factorial.sh", title: "Shell script: factorial of a number", text: String.raw`#!/bin/bash
# Factorial of a number
read -p "Enter a number: " n
f=1
for (( i = 2; i <= n; i++ )); do
    f=$(( f * i ))
done
echo "$n! = $f"
` },
];
