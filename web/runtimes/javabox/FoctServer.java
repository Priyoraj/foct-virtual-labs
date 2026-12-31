import javax.tools.*;
import java.io.*;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.*;

/**
 * FoCT Virtual Labs: compile-and-run service inside the in-browser OpenJDK (JavaBox).
 *
 * Started once through JavaBox's CompileServer; afterwards it owns stdin. Protocol (UTF-8):
 *   page -> JVM : "FOCT_RUN <mainClass> <files>\n" then per file "FOCT_FILE <name> <bytes>\n" + bytes
 *                 "FOCT_LIB <path>\n": a .jar file for this program and the next ones, such as a database for JDBC; for a
 *                 .java file (AnyDriver.java) its class, and a class with each of its NAMES that extends it
 *                 keyboard lines while a program runs; a line holding only \u0004 means end of input
 *   JVM -> page : lines starting with \u0001 are control messages, everything else is program output
 *
 * One JVM runs one program after the other. As with a JVM of its own, a program is over when main() and all its
 * threads that are no daemons have ended, or at System.exit(). If threads of it are left then (daemons), the page
 * starts a new JVM: "FOCT_EXIT <status> restart".
 */
public class FoctServer {
    static final InputStream RAW_IN = System.in;
    static final PrintStream RAW_OUT = System.out;
    static final PrintStream RAW_ERR = System.err;
    static final JavaCompiler JAVAC = ToolProvider.getSystemJavaCompiler();
    static final String C = "\u0001";

    public static void main(String[] args) throws Exception {
        RAW_OUT.println(C + "FOCT_READY " + System.getProperty("java.version"));
        RAW_OUT.flush();
        String line;
        while ((line = readLine()) != null) {
            if (line.startsWith("FOCT_RUN ")) {
                running = true;
                try {
                    run(line);
                } catch (Throwable t) {
                    restoreStreams();
                    RAW_OUT.println(C + "FOCT_ERROR " + t);
                    RAW_OUT.println(C + "FOCT_EXIT 1");
                }
                running = false;
                if (exitGuard != null) { exitGuard.interrupt(); exitGuard = null; }
                RAW_OUT.flush();
            } else if (line.startsWith("FOCT_LIB ")) {
                String problem = "";
                try { addLibrary(line.substring(9)); } catch (Throwable t) { problem = " " + String.valueOf(t).replace('\n', ' '); }
                RAW_OUT.println(C + "FOCT_HAVE" + problem);
                RAW_OUT.flush();
            } else if (line.equals("FOCT_PING")) {
                RAW_OUT.println(C + "FOCT_READY " + System.getProperty("java.version"));
                RAW_OUT.flush();
            }
        }
    }

    /** Reads one protocol line byte by byte, so nothing meant for the program is swallowed. */
    static String readLine() throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        int c;
        while ((c = RAW_IN.read()) != -1 && c != '\n') b.write(c);
        if (c == -1 && b.size() == 0) return null;
        return b.toString(StandardCharsets.UTF_8);
    }

    static byte[] readBytes(int n) throws IOException {
        byte[] out = new byte[n];
        int off = 0;
        while (off < n) {
            int r = RAW_IN.read(out, off, n - off);
            if (r < 0) throw new EOFException();
            off += r;
        }
        return out;
    }

    // ------------------------------------------------------------------ in-memory javac
    static final class Source extends SimpleJavaFileObject {
        final String code;
        Source(String name, String code) {
            super(URI.create("string:///" + name), Kind.SOURCE);
            this.code = code;
        }
        @Override public CharSequence getCharContent(boolean ignore) { return code; }
    }

    static final class ClassOut extends SimpleJavaFileObject {
        final ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        ClassOut(String name) { super(URI.create("mem:///" + name.replace('.', '/') + ".class"), Kind.CLASS); }
        @Override public OutputStream openOutputStream() { return bytes; }
    }

    static final class Files extends ForwardingJavaFileManager<StandardJavaFileManager> {
        final Map<String, ClassOut> out = new HashMap<>();
        Files(StandardJavaFileManager m) { super(m); }
        @Override
        public JavaFileObject getJavaFileForOutput(Location loc, String name, JavaFileObject.Kind kind, FileObject sib) {
            ClassOut c = new ClassOut(name);
            out.put(name, c);
            return c;
        }
    }

    // Libraries stay loaded from one program to the next: a database in memory keeps its tables, as a real server does
    static final List<String> LIBRARIES = new ArrayList<>();
    static ClassLoader libraries = FoctServer.class.getClassLoader();
    static void addLibrary(String path) throws Exception {
        boolean source = path.endsWith(".java");
        String place = source ? path.substring(0, path.length() - 5) : path;
        if (source) new File(place).mkdirs();
        libraries = new java.net.URLClassLoader(new java.net.URL[] {new File(place).toURI().toURL()}, libraries);
        if (source) {
            String code = java.nio.file.Files.readString(java.nio.file.Path.of(path));
            String name = code.replaceFirst("(?s).*?package\\s+([\\w.]+)\\s*;.*", "$1") + "." + new File(place).getName();
            compileInto(place, List.of(new Source(name.replace('.', '/') + ".java", code)));
            Thread.currentThread().setContextClassLoader(libraries);
            Class<?> base = Class.forName(name, true, libraries);              // which registers itself as a driver
            LIBRARIES.add(place);
            List<JavaFileObject> named = new ArrayList<>();
            for (String n : (String[]) base.getField("NAMES").get(null)) {
                int dot = n.lastIndexOf('.');
                named.add(new Source(n.replace('.', '/') + ".java",
                        "package " + n.substring(0, dot) + "; public class " + n.substring(dot + 1) + " extends " + name + " { }"));
            }
            compileInto(place, named);
        } else {
            LIBRARIES.add(place);
        }
    }

    static void compileInto(String folder, List<JavaFileObject> sources) throws IOException {
        List<String> options = List.of("-proc:none", "-nowarn", "-classpath", String.join(File.pathSeparator, LIBRARIES));
        StringWriter log = new StringWriter();
        Files files = new Files(JAVAC.getStandardFileManager(null, Locale.US, StandardCharsets.UTF_8));
        if (!JAVAC.getTask(log, files, null, options, null, sources).call()) throw new IllegalStateException(log.toString());
        for (Map.Entry<String, ClassOut> c : files.out.entrySet()) save(folder, c.getKey().replace('.', '/') + ".class", c.getValue().bytes.toByteArray());
    }

    /** With java.io: java.nio.file.Files makes no new files and folders in this JVM. */
    static void save(String folder, String name, byte[] data) throws IOException {
        File f = new File(folder, name);
        f.getParentFile().mkdirs();
        try (FileOutputStream out = new FileOutputStream(f)) { out.write(data); }
    }

    static final class Loader extends ClassLoader {
        final Map<String, ClassOut> classes;
        Loader(Map<String, ClassOut> classes) { super(libraries); this.classes = classes; }
        @Override protected Class<?> findClass(String name) throws ClassNotFoundException {
            ClassOut c = classes.get(name);
            if (c == null) throw new ClassNotFoundException(name);
            byte[] b = c.bytes.toByteArray();
            return defineClass(name, b, 0, b.length);
        }
    }

    // ------------------------------------------------------------------ program I/O
    /** Program output: whole lines go straight out; a pending partial line is sent on flush. */
    static final class LineOut extends OutputStream {
        final boolean err;
        final ByteArrayOutputStream line = new ByteArrayOutputStream();
        LineOut(boolean err) { this.err = err; }
        @Override public synchronized void write(int b) {
            if (over) return;
            if (b == '\n') {
                (err ? RAW_ERR : RAW_OUT).println(line.toString(StandardCharsets.UTF_8));
                line.reset();
            } else {
                line.write(b);
            }
        }
        @Override public synchronized void flush() {
            if (over) return;
            if (line.size() > 0) {
                RAW_OUT.println(C + (err ? "FOCT_PARTERR " : "FOCT_PART ") + line.toString(StandardCharsets.UTF_8));
                line.reset();
            }
            RAW_OUT.flush();
            RAW_ERR.flush();
        }
    }

    static PrintStream progOut, progErr;

    /** Keyboard input for the program; asks the page for a line when empty. */
    static final class ProgramIn extends InputStream {
        byte[] buf = new byte[0];
        int pos;
        boolean eof;
        boolean fill() throws IOException {
            if (eof || over) return false;
            progOut.flush();
            progErr.flush();
            RAW_OUT.println(C + "FOCT_WAIT");
            RAW_OUT.flush();
            String line = readLine();
            if (line == null || line.equals("\u0004")) {
                eof = true;
                return false;
            }
            buf = (line + "\n").getBytes(StandardCharsets.UTF_8);
            pos = 0;
            return true;
        }
        @Override public int read() throws IOException {
            if (pos >= buf.length && !fill()) return -1;
            return buf[pos++] & 0xFF;
        }
        @Override public int read(byte[] b, int off, int len) throws IOException {
            if (len == 0) return 0;
            if (pos >= buf.length && !fill()) return -1;
            int n = Math.min(len, buf.length - pos);
            System.arraycopy(buf, pos, b, off, n);
            pos += n;
            return n;
        }
        @Override public int available() { return buf.length - pos; }
    }

    static void restoreStreams() {
        System.setIn(RAW_IN);
        System.setOut(RAW_OUT);
        System.setErr(RAW_ERR);
    }

    // ------------------------------------------------------------------ one run
    static void run(String header) throws Exception {
        String[] h = header.split(" ");
        String mainClass = h[1];
        int count = Integer.parseInt(h[2]);
        List<JavaFileObject> sources = new ArrayList<>();
        for (int i = 0; i < count; i++) {
            String[] f = readLine().split(" ");
            String name = f[1];
            String code = new String(readBytes(Integer.parseInt(f[2])), StandardCharsets.UTF_8);
            readLine(); // newline after the file bytes
            sources.add(new Source(name, code));
        }
        long t0 = System.currentTimeMillis();
        DiagnosticCollector<JavaFileObject> diags = new DiagnosticCollector<>();
        Files files = new Files(JAVAC.getStandardFileManager(diags, Locale.US, StandardCharsets.UTF_8));
        List<String> options = new ArrayList<>(List.of("-g", "-encoding", "UTF-8", "-Xlint:-options"));
        if (!LIBRARIES.isEmpty()) options.addAll(List.of("-classpath", String.join(File.pathSeparator, LIBRARIES)));
        boolean ok = JAVAC.getTask(null, files, diags, options, null, sources).call();
        for (Diagnostic<? extends JavaFileObject> d : diags.getDiagnostics()) {
            String file = d.getSource() == null ? "" : d.getSource().toUri().getPath().replaceFirst("^/", "");
            RAW_OUT.println(C + "FOCT_DIAG " + d.getKind() + "\t" + file + "\t" + d.getLineNumber() + "\t"
                    + d.getColumnNumber() + "\t" + d.getMessage(Locale.US).replace("\\", "\\\\").replace("\n", "\\n"));
        }
        if (!ok) {
            RAW_OUT.println(C + "FOCT_EXIT compile");
            return;
        }
        RAW_OUT.println(C + "FOCT_COMPILED " + (System.currentTimeMillis() - t0));
        RAW_OUT.flush();

        over = false;
        resetNames();
        progOut = new PrintStream(new LineOut(false), true, StandardCharsets.UTF_8);
        progErr = new PrintStream(new LineOut(true), true, StandardCharsets.UTF_8);
        System.setIn(new ProgramIn());
        System.setOut(progOut);
        System.setErr(progErr);
        int status = 0;
        try {
            Loader loader = new Loader(files.out);
            Thread.currentThread().setContextClassLoader(loader);          // where java.sql looks for drivers
            Class<?> cls = loader.loadClass(mainClass);
            Method m = cls.getMethod("main", String[].class);
            m.setAccessible(true);
            m.invoke(null, (Object) new String[0]);
        } catch (InvocationTargetException e) {
            status = failed(e.getCause());
        } catch (LinkageError e) {                       // such as an exception in a static { } block
            status = failed(e);
        } catch (NoSuchMethodException e) {
            progErr.println("error: no  public static void main(String[] args)  in class " + mainClass);
            status = 1;
        }
        waitForThreads();
        finish(status, !threads(true).isEmpty());
        restoreStreams();
    }

    /** The uncaught exception of main(), as the JVM shows it. */
    static int failed(Throwable t) {
        if (over || isExit(t)) return 0;
        progOut.flush();
        trimTrace(t);
        progErr.print("Exception in thread \"main\" ");
        t.printStackTrace(progErr);
        return 1;
    }

    // ------------------------------------------------------------------ the end of a program
    static final Thread MAIN = Thread.currentThread();
    static volatile boolean over = true;       // after the end nothing that the program still does shows

    /** The threads of the program that still run, except main (and idle ones of the common pool): those that keep a
     *  program going, or the daemons too. */
    static List<Thread> threads(boolean daemonsToo) {
        Thread[] all = new Thread[MAIN.getThreadGroup().activeCount() + 32];
        int n = MAIN.getThreadGroup().enumerate(all);
        List<Thread> out = new ArrayList<>();
        for (Thread t : Arrays.copyOf(all, n)) {
            boolean idle = t instanceof java.util.concurrent.ForkJoinWorkerThread && t.getState() != Thread.State.RUNNABLE;
            if (t != MAIN && !idle && (daemonsToo || !t.isDaemon())) out.add(t);
        }
        return out;
    }

    static void waitForThreads() {
        for (List<Thread> left; !over && !(left = threads(false)).isEmpty(); ) {
            try { left.get(0).join(100); } catch (InterruptedException e) { /* meant for main(), which has ended */ }
        }
    }

    /** Tells the page once that the program has ended. */
    static synchronized void finish(int status, boolean restart) {
        if (over) return;
        progOut.flush();
        progErr.flush();
        over = true;
        RAW_OUT.println(C + "FOCT_EXIT " + status + (restart ? " restart" : ""));
        RAW_OUT.flush();
    }

    /** System.exit() in the program (foct.Sys, which then throws foct.ExitError): no finally block or other thread shows
     *  anything any more. If main() does not end by that (it catches Throwable, or another thread called), a new JVM starts. */
    public static void exit(int status) throws InterruptedException {
        boolean alone = Thread.currentThread() == MAIN && threads(true).isEmpty();
        finish(status, !alone);
        if (!alone) return;
        Thread guard = new Thread(MAIN.getThreadGroup().getParent(), () -> {
            try {
                Thread.sleep(700);
                if (running) RAW_OUT.println(C + "FOCT_RESTART");
                RAW_OUT.flush();
            } catch (InterruptedException e) { /* the program has ended */ }
        });
        guard.setDaemon(true);
        guard.start();
        exitGuard = guard;
    }
    static volatile Thread exitGuard;
    static volatile boolean running;

    /** Thread-0, pool-1 and Timer-0 again for the next program, as in a JVM of its own. */
    static void resetNames() {
        try {
            Class<?> u = Class.forName("sun.misc.Unsafe");
            java.lang.reflect.Field f = u.getDeclaredField("theUnsafe");
            f.setAccessible(true);
            Object unsafe = f.get(null);
            Method base = u.getMethod("staticFieldBase", java.lang.reflect.Field.class), offset = u.getMethod("staticFieldOffset", java.lang.reflect.Field.class);
            Method putInt = u.getMethod("putIntVolatile", Object.class, long.class, int.class), get = u.getMethod("getObject", Object.class, long.class);
            java.lang.reflect.Field next = Class.forName("java.lang.Thread$ThreadNumbering").getDeclaredField("next");
            putInt.invoke(unsafe, base.invoke(unsafe, next), offset.invoke(unsafe, next), 0);
            for (String[] c : new String[][] {{"java.util.concurrent.Executors$DefaultThreadFactory", "poolNumber", "1"}, {"java.util.Timer", "nextSerialNumber", "0"}}) {
                java.lang.reflect.Field n = Class.forName(c[0]).getDeclaredField(c[1]);
                ((java.util.concurrent.atomic.AtomicInteger) get.invoke(unsafe, base.invoke(unsafe, n), offset.invoke(unsafe, n))).set(Integer.parseInt(c[2]));
            }
        } catch (ReflectiveOperationException | RuntimeException e) { /* then the numbers go on */ }
    }

    /** Hide the reflection/launcher frames below the student's main(). */
    static void trimTrace(Throwable t) {
        Set<Throwable> seen = Collections.newSetFromMap(new IdentityHashMap<>());
        for (; t != null && seen.add(t); t = t.getCause()) {
            StackTraceElement[] st = t.getStackTrace();
            int cut = st.length;
            for (int i = 0; i < st.length; i++) {
                String c = st[i].getClassName();
                if (c.startsWith("jdk.internal.reflect.") || c.startsWith("java.lang.reflect.")
                        || c.equals("FoctServer") || c.equals("CompileServer")) {
                    cut = i;
                    break;
                }
            }
            t.setStackTrace(Arrays.copyOf(st, cut));
        }
    }

    static boolean isExit(Throwable t) {
        for (; t != null; t = t.getCause()) if (t.getClass().getName().equals("foct.ExitError")) return true;
        return false;
    }
}
