// foct.Files: java.nio.file.Files for programs in full Java (rewriteJava() in java-support.js puts it in).
export const JDK_FILES = `package foct;

import java.io.*;
import java.nio.channels.*;
import java.nio.charset.*;
import java.nio.file.*;
import java.nio.file.attribute.*;
import java.util.*;
import java.util.function.*;
import java.util.stream.*;

/** java.nio.file.Files for this JVM. The original cannot make new files and folders here, for the JVM was built with the
 *  numbers of another system, and it does not say what went wrong. This one makes them with java.io. */
public final class Files {
    private Files() { }

    private static Path there(Path p) throws NoSuchFileException {
        if (!exists(p)) throw new NoSuchFileException(p.toString());
        return p;
    }

    /** For a new file or folder: its folder must exist, and it must not. */
    private static File fresh(Path p, boolean mustBeNew) throws IOException {
        File f = p.toFile(), in = f.getAbsoluteFile().getParentFile();
        if (in != null && !in.isDirectory()) throw new NoSuchFileException(p.toString());
        if (mustBeNew && f.exists()) throw new FileAlreadyExistsException(p.toString());
        return f;
    }

    public static OutputStream newOutputStream(Path p, OpenOption... options) throws IOException {
        Set<OpenOption> o = new HashSet<>(Arrays.asList(options));
        if (o.contains(StandardOpenOption.READ)) throw new IllegalArgumentException("READ not allowed");
        boolean plain = o.isEmpty(), makes = plain || o.contains(StandardOpenOption.CREATE) || o.contains(StandardOpenOption.CREATE_NEW);
        if (!makes) there(p);
        File f = fresh(p, o.contains(StandardOpenOption.CREATE_NEW));
        if (f.isDirectory()) throw new FileSystemException(p.toString(), null, "Is a directory");
        if (o.contains(StandardOpenOption.APPEND)) return new FileOutputStream(f, true);
        if (plain || o.contains(StandardOpenOption.TRUNCATE_EXISTING) || !f.exists()) return new FileOutputStream(f);
        return Channels.newOutputStream(new RandomAccessFile(f, "rw").getChannel());
    }

    public static SeekableByteChannel newByteChannel(Path p, Set<? extends OpenOption> o, FileAttribute<?>... attrs) throws IOException {
        if (!o.contains(StandardOpenOption.WRITE) && !o.contains(StandardOpenOption.APPEND)) return java.nio.file.Files.newByteChannel(there(p), o, attrs);
        if (!o.contains(StandardOpenOption.CREATE) && !o.contains(StandardOpenOption.CREATE_NEW)) there(p);
        FileChannel c = new RandomAccessFile(fresh(p, o.contains(StandardOpenOption.CREATE_NEW)), "rw").getChannel();
        if (o.contains(StandardOpenOption.TRUNCATE_EXISTING)) c.truncate(0);
        if (o.contains(StandardOpenOption.APPEND)) c.position(c.size());
        return c;
    }
    public static SeekableByteChannel newByteChannel(Path p, OpenOption... o) throws IOException { return newByteChannel(p, new HashSet<>(Arrays.asList(o))); }

    public static Path createFile(Path p, FileAttribute<?>... attrs) throws IOException {
        new FileOutputStream(fresh(p, true)).close();
        return p;
    }
    public static Path createDirectory(Path p, FileAttribute<?>... attrs) throws IOException {
        if (!fresh(p, true).mkdir()) throw new FileSystemException(p.toString());
        return p;
    }
    public static Path createDirectories(Path p, FileAttribute<?>... attrs) throws IOException {
        File f = p.toFile();
        if (f.exists() && !f.isDirectory()) throw new FileAlreadyExistsException(p.toString());
        if (!f.isDirectory() && !f.mkdirs()) throw new FileSystemException(p.toString());
        return p;
    }
    private static Path temporary(Path dir, String prefix, String suffix) {
        Path in = dir == null ? Path.of(System.getProperty("java.io.tmpdir")) : dir;
        while (true) {
            Path p = in.resolve((prefix == null ? "" : prefix) + Long.toUnsignedString(new Random().nextLong()) + suffix);
            if (!exists(p)) return p;
        }
    }
    public static Path createTempFile(Path dir, String prefix, String suffix, FileAttribute<?>... a) throws IOException { return createFile(temporary(dir, prefix, suffix == null ? ".tmp" : suffix)); }
    public static Path createTempFile(String prefix, String suffix, FileAttribute<?>... a) throws IOException { return createTempFile(null, prefix, suffix); }
    public static Path createTempDirectory(Path dir, String prefix, FileAttribute<?>... a) throws IOException { return createDirectory(temporary(dir, prefix, "")); }
    public static Path createTempDirectory(String prefix, FileAttribute<?>... a) throws IOException { return createTempDirectory(null, prefix); }
    public static Path createSymbolicLink(Path link, Path target, FileAttribute<?>... a) throws IOException { return java.nio.file.Files.createSymbolicLink(link, target, a); }
    public static Path createLink(Path link, Path existing) throws IOException { return java.nio.file.Files.createLink(link, existing); }

    public static void delete(Path p) throws IOException {
        File f = there(p).toFile();
        String[] inside = f.isDirectory() ? f.list() : null;
        if (inside != null && inside.length > 0) throw new DirectoryNotEmptyException(p.toString());
        if (!f.delete()) throw new FileSystemException(p.toString());
    }
    public static boolean deleteIfExists(Path p) throws IOException {
        if (!exists(p)) return false;
        delete(p);
        return true;
    }
    private static void replace(Path to, CopyOption... options) throws IOException {
        if (!exists(to)) return;
        if (!Arrays.asList(options).contains(StandardCopyOption.REPLACE_EXISTING)) throw new FileAlreadyExistsException(to.toString());
        delete(to);
    }
    public static Path copy(Path from, Path to, CopyOption... options) throws IOException {
        there(from);
        if (exists(to) && isSameFile(from, to)) return to;
        replace(to, options);
        if (isDirectory(from)) return createDirectory(to);
        try (InputStream in = newInputStream(from)) { copy(in, to); }
        return to;
    }
    public static long copy(InputStream in, Path to, CopyOption... options) throws IOException {
        replace(to, options);
        try (OutputStream out = newOutputStream(to, StandardOpenOption.CREATE_NEW)) { return in.transferTo(out); }
    }
    public static long copy(Path from, OutputStream out) throws IOException {
        try (InputStream in = newInputStream(from)) { return in.transferTo(out); }
    }
    public static Path move(Path from, Path to, CopyOption... options) throws IOException {
        there(from);
        if (exists(to) && isSameFile(from, to)) return to;
        replace(to, options);
        if (!from.toFile().renameTo(fresh(to, true))) throw new FileSystemException(from.toString(), to.toString(), "cannot be moved");
        return to;
    }

    // ---- writing text and bytes
    public static BufferedWriter newBufferedWriter(Path p, Charset cs, OpenOption... o) throws IOException { return new BufferedWriter(new OutputStreamWriter(newOutputStream(p, o), cs.newEncoder())); }
    public static BufferedWriter newBufferedWriter(Path p, OpenOption... o) throws IOException { return newBufferedWriter(p, StandardCharsets.UTF_8, o); }
    public static Path write(Path p, byte[] bytes, OpenOption... o) throws IOException {
        try (OutputStream out = newOutputStream(p, o)) { out.write(bytes); }
        return p;
    }
    public static Path write(Path p, Iterable<? extends CharSequence> lines, Charset cs, OpenOption... o) throws IOException {
        try (BufferedWriter w = newBufferedWriter(p, cs, o)) { for (CharSequence line : lines) { w.append(line); w.newLine(); } }
        return p;
    }
    public static Path write(Path p, Iterable<? extends CharSequence> lines, OpenOption... o) throws IOException { return write(p, lines, StandardCharsets.UTF_8, o); }
    public static Path writeString(Path p, CharSequence text, OpenOption... o) throws IOException { return writeString(p, text, StandardCharsets.UTF_8, o); }
    public static Path writeString(Path p, CharSequence text, Charset cs, OpenOption... o) throws IOException { return write(p, text.toString().getBytes(cs), o); }

    // ---- reading: the original, which says first when there is no such file
    public static InputStream newInputStream(Path p, OpenOption... o) throws IOException { return java.nio.file.Files.newInputStream(there(p), o); }
    public static BufferedReader newBufferedReader(Path p, Charset cs) throws IOException { return java.nio.file.Files.newBufferedReader(there(p), cs); }
    public static BufferedReader newBufferedReader(Path p) throws IOException { return java.nio.file.Files.newBufferedReader(there(p)); }
    public static byte[] readAllBytes(Path p) throws IOException { return java.nio.file.Files.readAllBytes(there(p)); }
    public static String readString(Path p) throws IOException { return java.nio.file.Files.readString(there(p)); }
    public static String readString(Path p, Charset cs) throws IOException { return java.nio.file.Files.readString(there(p), cs); }
    public static List<String> readAllLines(Path p, Charset cs) throws IOException { return java.nio.file.Files.readAllLines(there(p), cs); }
    public static List<String> readAllLines(Path p) throws IOException { return java.nio.file.Files.readAllLines(there(p)); }
    public static Stream<String> lines(Path p, Charset cs) throws IOException { return java.nio.file.Files.lines(there(p), cs); }
    public static Stream<String> lines(Path p) throws IOException { return java.nio.file.Files.lines(there(p)); }
    public static Stream<Path> list(Path p) throws IOException { return java.nio.file.Files.list(there(p)); }
    public static Stream<Path> walk(Path p, int depth, FileVisitOption... o) throws IOException { return java.nio.file.Files.walk(there(p), depth, o); }
    public static Stream<Path> walk(Path p, FileVisitOption... o) throws IOException { return java.nio.file.Files.walk(there(p), o); }
    public static Stream<Path> find(Path p, int depth, BiPredicate<Path, BasicFileAttributes> m, FileVisitOption... o) throws IOException { return java.nio.file.Files.find(there(p), depth, m, o); }
    public static Path walkFileTree(Path p, Set<FileVisitOption> o, int depth, FileVisitor<? super Path> v) throws IOException { return java.nio.file.Files.walkFileTree(p, o, depth, v); }
    public static Path walkFileTree(Path p, FileVisitor<? super Path> v) throws IOException { return java.nio.file.Files.walkFileTree(p, v); }
    public static DirectoryStream<Path> newDirectoryStream(Path p) throws IOException { return java.nio.file.Files.newDirectoryStream(there(p)); }
    public static DirectoryStream<Path> newDirectoryStream(Path p, String glob) throws IOException { return java.nio.file.Files.newDirectoryStream(there(p), glob); }
    public static DirectoryStream<Path> newDirectoryStream(Path p, DirectoryStream.Filter<? super Path> f) throws IOException { return java.nio.file.Files.newDirectoryStream(there(p), f); }
    public static long size(Path p) throws IOException { return java.nio.file.Files.size(there(p)); }
    public static boolean isSameFile(Path a, Path b) throws IOException { return a.equals(b) || there(a).toFile().getCanonicalFile().equals(there(b).toFile().getCanonicalFile()); }
    public static long mismatch(Path a, Path b) throws IOException { return java.nio.file.Files.mismatch(there(a), there(b)); }

    // ---- questions
    public static boolean exists(Path p, LinkOption... o) { return java.nio.file.Files.exists(p, o); }
    public static boolean notExists(Path p, LinkOption... o) { return !exists(p, o); }
    public static boolean isDirectory(Path p, LinkOption... o) { return java.nio.file.Files.isDirectory(p, o); }
    public static boolean isRegularFile(Path p, LinkOption... o) { return java.nio.file.Files.isRegularFile(p, o); }
    public static boolean isSymbolicLink(Path p) { return java.nio.file.Files.isSymbolicLink(p); }
    public static boolean isHidden(Path p) throws IOException { return java.nio.file.Files.isHidden(p); }
    public static boolean isReadable(Path p) { return p.toFile().canRead(); }
    public static boolean isWritable(Path p) { return p.toFile().canWrite(); }
    public static boolean isExecutable(Path p) { return p.toFile().canExecute(); }
    public static String probeContentType(Path p) throws IOException { return java.net.URLConnection.guessContentTypeFromName(p.toString()); }
    public static Path readSymbolicLink(Path p) throws IOException { return java.nio.file.Files.readSymbolicLink(there(p)); }
    public static FileStore getFileStore(Path p) throws IOException { return java.nio.file.Files.getFileStore(there(p)); }
    public static <V extends FileAttributeView> V getFileAttributeView(Path p, Class<V> type, LinkOption... o) { return java.nio.file.Files.getFileAttributeView(p, type, o); }
    public static <A extends BasicFileAttributes> A readAttributes(Path p, Class<A> type, LinkOption... o) throws IOException { return java.nio.file.Files.readAttributes(there(p), type, o); }
    public static Map<String, Object> readAttributes(Path p, String names, LinkOption... o) throws IOException { return java.nio.file.Files.readAttributes(there(p), names, o); }
    public static Object getAttribute(Path p, String name, LinkOption... o) throws IOException { return java.nio.file.Files.getAttribute(there(p), name, o); }
    public static Path setAttribute(Path p, String name, Object value, LinkOption... o) throws IOException { return java.nio.file.Files.setAttribute(there(p), name, value, o); }
    public static FileTime getLastModifiedTime(Path p, LinkOption... o) throws IOException { return java.nio.file.Files.getLastModifiedTime(there(p), o); }
    public static Path setLastModifiedTime(Path p, FileTime time) throws IOException { there(p).toFile().setLastModified(time.toMillis()); return p; }
    public static Set<PosixFilePermission> getPosixFilePermissions(Path p, LinkOption... o) throws IOException { return java.nio.file.Files.getPosixFilePermissions(there(p), o); }
    public static Path setPosixFilePermissions(Path p, Set<PosixFilePermission> perms) throws IOException { return java.nio.file.Files.setPosixFilePermissions(there(p), perms); }
    public static UserPrincipal getOwner(Path p, LinkOption... o) throws IOException { return java.nio.file.Files.getOwner(there(p), o); }
    public static Path setOwner(Path p, UserPrincipal owner) throws IOException { return java.nio.file.Files.setOwner(there(p), owner); }
}
`;
