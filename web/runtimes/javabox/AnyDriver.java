package foct.sql;

import java.sql.*;
import java.util.*;
import java.util.logging.Logger;
import java.util.regex.*;

/**
 * FoCT Virtual Labs: JDBC programs written for MySQL, Oracle, PostgreSQL ... There is no database server in a browser, so
 * the lab's own database, H2, takes their connections: in memory, and in the mode that knows the other one's SQL. Any user
 * name and password will do. H2's own databases in files are kept in memory as well, for as long as the page is open.
 * FoctServer.java compiles this file once and gives it the names of the usual drivers.
 */
public class AnyDriver implements Driver {
    /** The driver classes that programs name, as in Class.forName("com.mysql.cj.jdbc.Driver"). */
    public static final String[] NAMES = {
        "com.mysql.jdbc.Driver", "com.mysql.cj.jdbc.Driver", "org.mariadb.jdbc.Driver", "oracle.jdbc.driver.OracleDriver",
        "oracle.jdbc.OracleDriver", "org.postgresql.Driver", "com.microsoft.sqlserver.jdbc.SQLServerDriver",
        "org.apache.derby.jdbc.EmbeddedDriver", "org.apache.derby.jdbc.ClientDriver", "org.apache.derby.iapi.jdbc.AutoloadedDriver",
        "org.sqlite.JDBC", "sun.jdbc.odbc.JdbcOdbcDriver", "net.ucanaccess.jdbc.UcanaccessDriver", "org.hsqldb.jdbc.JDBCDriver"};

    static {
        try {
            for (Driver d : Collections.list(DriverManager.getDrivers())) if (d instanceof org.h2.Driver) DriverManager.deregisterDriver(d);
            DriverManager.registerDriver(new AnyDriver());                 // before H2's own, for jdbc:h2:~/test
        } catch (SQLException e) {
            throw new ExceptionInInitializerError(e);
        }
    }

    private static final String LOWER = ";DATABASE_TO_LOWER=TRUE;CASE_INSENSITIVE_IDENTIFIERS=TRUE";
    private static final String[][] KINDS = {        // the address, where the database's name stands in it, H2's settings
        {"mysql|mariadb", "//[^/]*/([^?;]*)", "MODE=MySQL" + LOWER},
        {"oracle", "(?:thin|oci8?):.*?[:/]([\\w.$]+)$", "MODE=Oracle"},
        {"postgresql", "(?://[^/]*/)?([^?]*)", "MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH"},
        {"sqlserver", ".*?databaseName=([^;]*)", "MODE=MSSQLServer;DATABASE_TO_UPPER=FALSE;CASE_INSENSITIVE_IDENTIFIERS=TRUE"},
        {"derby", "(?://[^/]*/)?([^;]*)", "MODE=Derby"},
        {"sqlite|odbc|ucanaccess|hsqldb", "(?:.*[/\\\\:])?([^;?]*)", "CASE_INSENSITIVE_IDENTIFIERS=TRUE"},
    };

    /** The address of the lab's own database for the address of another one, or null for one that is not known here. */
    static String own(String url) {
        Matcher m = Pattern.compile("jdbc:(\\w+):(.*)", Pattern.CASE_INSENSITIVE).matcher(url == null ? "" : url.trim());
        if (!m.matches()) return null;
        String kind = m.group(1).toLowerCase(Locale.ROOT);
        if (kind.equals("h2")) {
            String[] parts = m.group(2).split(";", 2);
            if (parts[0].toLowerCase(Locale.ROOT).startsWith("mem:")) return url.trim();
            return "jdbc:h2:mem:file_" + parts[0].replaceFirst("^(file:|tcp:(//)?[^/]*/)", "").replaceAll("^\\./", "").replaceAll("\\W", "_")
                + (parts.length > 1 ? ";" + parts[1].replaceAll("(?i)(AUTO_SERVER|DB_CLOSE_DELAY|DB_CLOSE_ON_EXIT|IFEXISTS|FILE_LOCK)=\\w+;?", "") : "")
                + ";DB_CLOSE_DELAY=-1";
        }
        for (String[] k : KINDS) {
            if (!kind.matches(k[0])) continue;
            Matcher name = Pattern.compile(k[1], Pattern.CASE_INSENSITIVE).matcher(m.group(2));
            String db = name.lookingAt() ? name.group(1).replaceAll("\\W", "_") : "";
            return "jdbc:h2:mem:" + kind + "_" + (db.isEmpty() ? "lab" : db.toLowerCase(Locale.ROOT)) + ";" + k[2] + ";DB_CLOSE_DELAY=-1";
        }
        return null;
    }

    @Override public boolean acceptsURL(String url) { return own(url) != null; }

    @Override public Connection connect(String url, Properties info) throws SQLException {
        String to = own(url);
        if (to == null) return null;
        if (to.equals(url.trim())) return new org.h2.Driver().connect(to, info);
        Properties p = new Properties();
        p.setProperty("user", "sa");
        p.setProperty("password", "");
        return new org.h2.Driver().connect(to, p);
    }

    @Override public DriverPropertyInfo[] getPropertyInfo(String url, Properties info) { return new DriverPropertyInfo[0]; }
    @Override public int getMajorVersion() { return 1; }
    @Override public int getMinorVersion() { return 0; }
    @Override public boolean jdbcCompliant() { return false; }
    @Override public Logger getParentLogger() throws SQLFeatureNotSupportedException { throw new SQLFeatureNotSupportedException(); }
}
