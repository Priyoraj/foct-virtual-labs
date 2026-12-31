<?php
/*
 * MySQL for PHP programs of the Web Programming lab. A browser has no MySQL server, and PHP here has no mysqli: this file,
 * which PHP reads before every script (auto_prepend_file), gives programs mysqli in both styles, PDO for "mysql:" (the lab
 * writes FoctPDO for PDO) and the mysql_ functions of old textbooks. The databases are SQLite files: the SQL is translated,
 * MySQL's functions are added, and errors come with MySQL's numbers and texts. Any host, user name and password will do.
 */
final class FoctMySql
{
    const DIR = '/var/lib/mysql';
    const CHARS = 'char|varchar|text|tinytext|mediumtext|longtext|enum|set';
    public ?PDO $pdo = null;
    public string $db = '';

    public static function path(string $db): string
    {
        return self::DIR . '/' . strtolower(preg_replace('/[^\w$\-]/', '_', $db)) . '.db';
    }

    public static function databases(): array
    {
        $names = array_map(fn($f) => basename($f, '.db'), glob(self::DIR . '/*.db') ?: []);
        sort($names);
        return $names;
    }

    public function open(string $db): void
    {
        $this->db = $db;
        $this->pdo = new PDO('sqlite:' . ($db === '' ? ':memory:' : self::path($db)));
        $this->pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
        self::functions($this->pdo, $db);
        self::file($this->pdo, $db);
    }

    /** A new database becomes a file at once. */
    public static function file(PDO $p, string $db): void
    {
        clearstatcache();
        if ($db !== '' && !@filesize(self::path($db))) $p->exec('PRAGMA user_version = 1');
    }

    // ------------------------------------------------------------------------------------------ MySQL's functions
    public static function functions(PDO $p, string $db): void
    {
        $f = fn(string $name, callable $do, int $args = -1) => $p->sqliteCreateFunction($name, $do, $args);
        $time = fn($t) => $t === null || $t === '' ? false : strtotime((string) $t);
        $part = fn(string $format) => fn($t = null) => ($s = $time($t)) === false ? null : (int) date($format, $s);
        $f('now', fn() => date('Y-m-d H:i:s'));
        $f('sysdate', fn() => date('Y-m-d H:i:s'));
        $f('curdate', fn() => date('Y-m-d'));
        $f('curtime', fn() => date('H:i:s'));
        foreach (['year' => 'Y', 'month' => 'n', 'day' => 'j', 'dayofmonth' => 'j', 'hour' => 'G', 'minute' => 'i', 'second' => 's', 'week' => 'W'] as $n => $x) $f($n, $part($x), 1);
        $f('dayofweek', fn($t) => ($s = $time($t)) === false ? null : (int) date('w', $s) + 1, 1);
        $f('dayofyear', fn($t) => ($s = $time($t)) === false ? null : (int) date('z', $s) + 1, 1);
        $f('dayname', fn($t) => ($s = $time($t)) === false ? null : date('l', $s), 1);
        $f('monthname', fn($t) => ($s = $time($t)) === false ? null : date('F', $s), 1);
        $f('last_day', fn($t) => ($s = $time($t)) === false ? null : date('Y-m-t', $s), 1);
        $f('unix_timestamp', fn($t = null) => $t === null ? time() : ($time($t) ?: 0));
        $f('from_unixtime', fn($t) => date('Y-m-d H:i:s', (int) $t), 1);
        $f('datediff', fn($a, $b) => $time($a) === false || $time($b) === false ? null : (int) round(($time(substr($a, 0, 10)) - $time(substr($b, 0, 10))) / 86400), 2);
        $f('timestampdiff', function ($unit, $a, $b) use ($time) {
            if ($time($a) === false || $time($b) === false) return null;
            $d = (new DateTime($a))->diff(new DateTime($b));
            $months = ($d->y * 12 + $d->m) * ($d->invert ? -1 : 1);
            $s = $time($b) - $time($a);
            return match (strtoupper($unit)) { 'YEAR' => intdiv($months, 12), 'QUARTER' => intdiv($months, 3), 'MONTH' => $months, 'WEEK' => intdiv($s, 604800), 'DAY' => intdiv($s, 86400), 'HOUR' => intdiv($s, 3600), 'MINUTE' => intdiv($s, 60), default => $s };
        }, 3);
        $f('foct_date_add', function ($t, $n, $unit) use ($time) {
            if (($s = $time($t)) === false) return null;
            $r = strtotime(sprintf('%+d %s', $n, strtolower($unit)), $s);
            return date(strlen((string) $t) > 10 || preg_match('/hour|minute|second/i', $unit) ? 'Y-m-d H:i:s' : 'Y-m-d', $r);
        }, 3);
        $f('date_format', function ($t, $format) use ($time) {
            if (($s = $time($t)) === false) return null;
            $map = ['a' => 'D', 'b' => 'M', 'c' => 'n', 'D' => 'jS', 'd' => 'd', 'e' => 'j', 'H' => 'H', 'h' => 'h', 'I' => 'h', 'i' => 'i', 'k' => 'G', 'l' => 'g', 'M' => 'F', 'm' => 'm', 'p' => 'A', 'r' => 'h:i:s A', 'S' => 's', 's' => 's', 'T' => 'H:i:s', 'W' => 'l', 'w' => 'w', 'Y' => 'Y', 'y' => 'y'];
            return preg_replace_callback('/%(.)/', fn($m) => isset($map[$m[1]]) ? date($map[$m[1]], $s) : $m[1], $format);
        }, 2);
        $f('concat', fn(...$a) => in_array(null, $a, true) ? null : implode('', $a));
        $f('concat_ws', fn($sep, ...$a) => implode($sep, array_filter($a, fn($x) => $x !== null)));
        $f('foct_left', fn($s, $n) => $s === null ? null : mb_substr((string) $s, 0, max(0, (int) $n)), 2);
        $f('foct_right', fn($s, $n) => $s === null ? null : ((int) $n > 0 ? mb_substr((string) $s, -(int) $n) : ''), 2);
        $f('lcase', fn($s) => $s === null ? null : mb_strtolower((string) $s), 1);
        $f('ucase', fn($s) => $s === null ? null : mb_strtoupper((string) $s), 1);
        $f('char_length', fn($s) => $s === null ? null : mb_strlen((string) $s), 1);
        $f('character_length', fn($s) => $s === null ? null : mb_strlen((string) $s), 1);
        $f('reverse', fn($s) => $s === null ? null : implode('', array_reverse(mb_str_split((string) $s))), 1);
        $f('repeat', fn($s, $n) => $s === null ? null : str_repeat((string) $s, max(0, (int) $n)), 2);
        $f('space', fn($n) => str_repeat(' ', max(0, (int) $n)), 1);
        $f('lpad', fn($s, $n, $p) => $s === null ? null : (mb_strlen((string) $s) >= $n ? mb_substr((string) $s, 0, (int) $n) : str_pad((string) $s, (int) $n, (string) $p, STR_PAD_LEFT)), 3);
        $f('rpad', fn($s, $n, $p) => $s === null ? null : (mb_strlen((string) $s) >= $n ? mb_substr((string) $s, 0, (int) $n) : str_pad((string) $s, (int) $n, (string) $p)), 3);
        $f('locate', fn($x, $s, $from = 1) => $s === null ? null : (($i = mb_stripos((string) $s, (string) $x, $from - 1)) === false ? 0 : $i + 1));
        $f('field', fn($x, ...$a) => ($i = array_search($x, $a)) === false ? 0 : $i + 1);
        $f('find_in_set', fn($x, $list) => ($i = array_search((string) $x, explode(',', (string) $list), true)) === false ? 0 : $i + 1, 2);
        $f('md5', fn($s) => $s === null ? null : md5((string) $s), 1);
        $f('sha1', fn($s) => $s === null ? null : sha1((string) $s), 1);
        $f('sha', fn($s) => $s === null ? null : sha1((string) $s), 1);
        $f('sha2', fn($s, $n) => $s === null ? null : hash('sha' . ($n ?: 256), (string) $s), 2);
        $f('password', fn($s) => $s === null ? null : '*' . strtoupper(sha1(sha1((string) $s, true))), 1);
        $f('uuid', fn() => vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex(random_bytes(16)), 4)), 0);
        $f('rand', fn($seed = null) => mt_rand() / mt_getrandmax());
        $f('mod', fn($a, $b) => $b == 0 ? null : (is_int($a) && is_int($b) ? $a % $b : fmod((float) $a, (float) $b)), 2);
        $f('power', fn($a, $b) => $a === null || $b === null ? null : $a ** $b, 2);
        $f('pow', fn($a, $b) => $a === null || $b === null ? null : $a ** $b, 2);
        foreach (['sqrt', 'exp', 'sin', 'cos', 'tan', 'log10', 'log2'] as $n) $f($n, fn($x) => $x === null ? null : ($n === 'log2' ? log((float) $x, 2) : $n((float) $x)), 1);
        foreach (['ceil', 'ceiling', 'floor'] as $n) $f($n, fn($x) => $x === null ? null : (int) ($n === 'floor' ? floor((float) $x) : ceil((float) $x)), 1);
        $f('truncate', fn($x, $d) => $x === null ? null : (($k = 10 ** (int) $d) ? ((float) $x < 0 ? ceil($x * $k) : floor($x * $k)) / $k : 0), 2);
        $f('format', fn($x, $d = 0) => $x === null ? null : number_format((float) $x, (int) $d));
        $f('foct_isnull', fn($x) => $x === null ? 1 : 0, 1);
        $f('greatest', fn(...$a) => in_array(null, $a, true) ? null : max($a));
        $f('least', fn(...$a) => in_array(null, $a, true) ? null : min($a));
        $f('regexp', fn($pattern, $s) => $s === null ? null : (int) preg_match('/' . str_replace('/', '\/', (string) $pattern) . '/iu', (string) $s), 2);
        $f('database', fn() => $db === '' ? null : $db, 0);
        $f('schema', fn() => $db === '' ? null : $db, 0);
        $f('version', fn() => '8.0 (FoCT Virtual Labs, SQLite ' . SQLite3::version()['versionString'] . ')', 0);
        foreach (['user', 'current_user', 'session_user'] as $n) $f($n, fn() => 'root@localhost', 0);
        $f('last_insert_id', fn() => (int) $p->lastInsertId(), 0);
        $f('row_count', fn() => (int) $p->query('SELECT changes()')->fetchColumn(), 0);
        $p->exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000');
    }

    // ------------------------------------------------------------------------------------------ MySQL's SQL
    /** The parts of an SQL text: strings and names as SQLite writes them, no comments, one blank between the others. */
    private static function tokens(string $sql): array
    {
        preg_match_all('/\'(?:[^\'\\\\]|\\\\.|\'\')*\'|"(?:[^"\\\\]|\\\\.|"")*"|`(?:[^`]|``)*`|--(?=\s|$)[^\n]*|#[^\n]*|\/\*.*?\*\/|[A-Za-z_$@][\w$@]*|\d+(?:\.\d+)?(?:e[+-]?\d+)?|\.\d+|\s+|<=>|<>|!=|<=|>=|:=|&&|\|\||:[A-Za-z_]\w*|./su', $sql, $m);
        $out = [];
        foreach ($m[0] as $t) {
            $c = $t[0];
            if (trim($t) === '' || $c === '#' || str_starts_with($t, '/*') || str_starts_with($t, '--')) continue;
            if (($c === "'" || $c === '"') && strlen($t) > 1) {
                $s = str_replace($c . $c, $c, substr($t, 1, -1));
                $s = preg_replace_callback('/\\\\(.)/su', fn($x) => match ($x[1]) { 'n' => "\n", 'r' => "\r", 't' => "\t", '0' => "\0", '%', '_' => '\\' . $x[1], default => $x[1] }, $s);
                $t = "'" . str_replace("'", "''", $s) . "'";
            } elseif ($c === '`') $t = '"' . str_replace('"', '""', str_replace('``', '`', substr($t, 1, -1))) . '"';
            $out[] = $t;
        }
        return $out;
    }

    private static function text(array $tokens): string
    {
        return preg_replace(['/ ([,;)])/', '/\( /', '/ \. /'], ['$1', '(', '.'], implode(' ', $tokens));
    }

    /** Splits at the commas (or another mark) that are not inside brackets. */
    private static function split(array $tokens, string $mark = ','): array
    {
        $out = [[]];
        $deep = 0;
        foreach ($tokens as $t) {
            if ($t === '(') $deep++;
            if ($t === ')') $deep--;
            if ($t === $mark && $deep === 0) $out[] = []; else $out[count($out) - 1][] = $t;
        }
        return array_values(array_filter($out, fn($x) => $x !== []));
    }

    private static function unquote(string $name): string
    {
        return trim($name, "\"'`");
    }

    /** The statements of an SQL text. */
    public static function statements(string $sql): array
    {
        return self::split(self::tokens($sql), ';');
    }

    /** One statement for SQLite, or ['use', name] / ['create', name] / ['drop', name] for what works on whole databases. */
    public static function translate(array $t, string $db): string|array
    {
        $up = array_map('strtoupper', $t);
        $w = fn(int $i) => $up[$i] ?? '';
        $exists = $w(2) === 'IF';
        if (in_array($w(1), ['DATABASE', 'SCHEMA'], true) && in_array($w(0), ['CREATE', 'DROP'], true)) {
            return [strtolower($w(0)), self::unquote($t[$exists ? ($w(3) === 'NOT' ? 5 : 4) : 2] ?? ''), $exists];
        }
        switch ($w(0)) {
            case 'USE': return ['use', self::unquote($t[1] ?? '')];
            case 'SET':
                if (preg_match('/FOREIGN_KEY_CHECKS\s*=\s*(\d)/i', self::text($t), $m)) return 'PRAGMA foreign_keys = ' . $m[1];
                return 'SELECT 0 WHERE 0';
            case 'LOCK': case 'UNLOCK': case 'FLUSH': case 'GRANT': case 'REVOKE': case 'OPTIMIZE': case 'ANALYZE': return 'SELECT 0 WHERE 0';
            case 'START': return 'BEGIN';
            case 'TRUNCATE': return 'DELETE FROM ' . $t[$w(1) === 'TABLE' ? 2 : 1];
            case 'SHOW':
                if ($w(1) === 'DATABASES' || $w(1) === 'SCHEMAS') return 'SELECT * FROM (' . (implode(' UNION ALL ', array_map(fn($d) => "SELECT '" . $d . "' AS \"Database\"", self::databases())) ?: "SELECT '' AS \"Database\" WHERE 0") . ')';
                if ($w(1) === 'TABLES' || $w(1) === 'FULL') return "SELECT name AS \"Tables_in_$db\" FROM sqlite_master WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%' ORDER BY name";
                if ($w(1) === 'CREATE') return 'SELECT name AS "Table", sql AS "Create Table" FROM sqlite_master WHERE name = \'' . self::unquote($t[3] ?? '') . "' COLLATE NOCASE";
                if (in_array($w(1), ['COLUMNS', 'FIELDS'], true)) return self::describe($t[3] ?? '');
                return 'SELECT 0 WHERE 0';
            case 'DESCRIBE': case 'DESC': return self::describe($t[1] ?? '');
            case 'EXPLAIN': if (count($t) === 2) return self::describe($t[1]); break;
            case 'CREATE':
                $i = array_search('TABLE', $up, true);
                if ($i !== false && $i <= 2) return self::createTable($t, $up);
                break;
            case 'ALTER': return self::alterTable($t, $up);
            case 'INSERT': case 'REPLACE': $t = self::insert($t, $up); break;
            case 'DELETE': case 'UPDATE': $t = self::limited($t, $up); break;
        }
        return self::text(self::expression($t));
    }

    private static function describe(string $table): string
    {
        $name = self::unquote($table);
        return "SELECT name AS \"Field\", CASE type WHEN 'INTEGER' THEN 'int' ELSE lower(type) END AS \"Type\", CASE WHEN \"notnull\" OR pk THEN 'NO' ELSE 'YES' END AS \"Null\", CASE WHEN pk THEN 'PRI' ELSE '' END AS \"Key\", "
            . "dflt_value AS \"Default\", CASE WHEN pk AND (SELECT sql FROM sqlite_master WHERE name = '$name' COLLATE NOCASE) LIKE '%AUTOINCREMENT%' THEN 'auto_increment' ELSE '' END AS \"Extra\" FROM pragma_table_info('$name')";
    }

    /** What is written differently inside expressions. */
    private static function expression(array $t): array
    {
        $out = [];
        for ($i = 0, $n = count($t); $i < $n; $i++) {
            $x = $t[$i];
            $up = strtoupper($x);
            $call = ($t[$i + 1] ?? '') === '(';
            if ($x === '&&') $x = 'AND';
            elseif ($x === '||') $x = 'OR';
            elseif ($x === '<=>') $x = 'IS';
            elseif ($x === '/') $x = '* 1.0 /';                             // 5 / 2 is 2.5 in MySQL
            elseif ($up === 'DIV') $x = '/';
            elseif ($up === 'MOD' && !$call) $x = '%';
            elseif ($up === 'RLIKE') $x = 'REGEXP';
            elseif ($up === 'STRAIGHT_JOIN') $x = 'JOIN';
            elseif (in_array($up, ['SQL_CALC_FOUND_ROWS', 'HIGH_PRIORITY', 'LOW_PRIORITY', 'DELAYED', 'QUICK'], true)) continue;
            elseif ($up === 'SEPARATOR') $x = ',';
            elseif ($call && $up === 'IF') $x = 'iif';
            elseif ($call && in_array($up, ['LEFT', 'RIGHT', 'ISNULL'], true)) $x = 'foct_' . strtolower($x);
            elseif ($call && $up === 'MID') $x = 'substr';
            elseif ($call && $up === 'CURRENT_DATE') $x = 'curdate';
            elseif ($call && $up === 'CURRENT_TIMESTAMP') $x = 'now';
            elseif (!$call && $up === 'CURRENT_TIMESTAMP') $x = 'now()';
            elseif (!$call && $up === 'CURRENT_DATE') $x = 'curdate()';
            elseif ($call && in_array($up, ['DATE_ADD', 'DATE_SUB', 'ADDDATE', 'SUBDATE', 'TIMESTAMPDIFF', 'CAST', 'CONVERT'], true)) {
                for ($j = $i + 2, $deep = 1; $j < $n && $deep; $j++) $deep += $t[$j] === '(' ? 1 : ($t[$j] === ')' ? -1 : 0);
                $args = self::split(array_slice($t, $i + 2, $j - $i - 3));
                if ($up === 'TIMESTAMPDIFF' && count($args) === 3) {
                    array_push($out, 'timestampdiff', '(', "'" . $args[0][0] . "'", ',', ...self::expression($args[1]), ...[',', ...self::expression($args[2]), ')']);
                    $i = $j - 1;
                    continue;
                }
                if (in_array($up, ['CAST', 'CONVERT'], true)) {
                    $all = array_slice($t, $i + 2, $j - $i - 3);
                    if ($up === 'CONVERT' && count($args) === 2) $all = [...$args[0], 'AS', ...$args[1]];
                    $k = array_search('AS', array_map('strtoupper', $all), true);
                    $type = strtoupper($all[$k + 1] ?? '');
                    $to = in_array($type, ['SIGNED', 'UNSIGNED', 'INT', 'INTEGER'], true) ? 'INTEGER' : (in_array($type, ['CHAR', 'VARCHAR', 'DATE', 'DATETIME', 'TIME'], true) ? 'TEXT' : 'REAL');
                    array_push($out, 'CAST', '(', ...self::expression(array_slice($all, 0, (int) $k)), ...['AS', $to, ')']);
                    $i = $j - 1;
                    continue;
                }
                if (strtoupper($args[1][0] ?? '') === 'INTERVAL') {
                    $unit = array_pop($args[1]);
                    $sign = str_contains($up, 'SUB') ? '-' : '';
                    array_push($out, 'foct_date_add', '(', ...self::expression($args[0]), ...[',', "$sign(", ...self::expression(array_slice($args[1], 1)), '),', "'$unit'", ')']);
                    $i = $j - 1;
                    continue;
                }
            } elseif (($x === '+' || $x === '-') && strtoupper($t[$i + 1] ?? '') === 'INTERVAL' && $out) {       // d + INTERVAL 7 DAY
                $before = array_pop($out);
                if ($before === ')') { for ($deep = 1, $before = ')'; $out && $deep; ) { $y = array_pop($out); $deep += $y === ')' ? 1 : ($y === '(' ? -1 : 0); $before = $y . ' ' . $before; } if ($out && preg_match('/^\w+$/', end($out))) $before = array_pop($out) . $before; }
                array_push($out, 'foct_date_add', '(', $before, ',', $x . $t[$i + 2], ',', "'" . ($t[$i + 3] ?? 'DAY') . "'", ')');
                $i += 3;
                continue;
            }
            $out[] = $x;
        }
        return $out;
    }

    private static function insert(array $t, array $up): array
    {
        $i = array_search('IGNORE', $up, true);
        if ($i === 1) { array_splice($t, 0, 2, ['INSERT', 'OR', 'IGNORE']); $up = array_map('strtoupper', $t); }
        if (!in_array('INTO', array_slice($up, 0, 4), true)) { array_splice($t, $i === 1 ? 3 : 1, 0, ['INTO']); $up = array_map('strtoupper', $t); }
        $set = array_search('SET', $up, true);
        $dup = array_search('DUPLICATE', $up, true);
        if ($set !== false && !in_array('VALUES', $up, true) && !in_array('VALUE', $up, true) && !in_array('SELECT', $up, true) && ($dup === false || $set < $dup)) {
            $pairs = self::split(array_slice($t, $set + 1, $dup === false ? null : $dup - 1 - $set - 1));
            $names = $values = [];
            foreach ($pairs as $p) { array_push($names, $p[0], ','); array_push($values, ...array_slice($p, 2), ...[',']); }
            array_pop($names); array_pop($values);
            $t = [...array_slice($t, 0, $set), '(', ...$names, ')', 'VALUES', '(', ...$values, ')', ...($dup === false ? [] : array_slice($t, $dup - 1))];
            $up = array_map('strtoupper', $t);
        }
        $v = array_search('VALUE', $up, true);
        if ($v !== false) $t[$v] = 'VALUES';
        $dup = array_search('DUPLICATE', $up, true);
        if ($dup !== false) {                                         // ON DUPLICATE KEY UPDATE a = VALUES(a)
            $rest = array_slice($t, $dup + 3);
            $new = [];
            for ($i = 0; $i < count($rest); $i++) {
                if (strtoupper($rest[$i]) === 'VALUES' && ($rest[$i + 1] ?? '') === '(') { array_push($new, 'excluded.' . $rest[$i + 2]); $i += 3; } else $new[] = $rest[$i];
            }
            $t = [...array_slice($t, 0, $dup - 1), 'ON', 'CONFLICT', 'DO', 'UPDATE', 'SET', ...$new];
        }
        return $t;
    }

    /** DELETE and UPDATE with LIMIT. */
    private static function limited(array $t, array $up): array
    {
        $limit = array_search('LIMIT', $up, true);
        if ($limit === false || $limit < count($t) - 2) return $t;
        $table = $up[0] === 'DELETE' ? $t[2] : $t[1];
        $where = array_search('WHERE', $up, true);
        $order = array_search('ORDER', $up, true);
        $from = $where !== false ? $where : ($order !== false ? $order : $limit);
        return [...array_slice($t, 0, $from), 'WHERE', 'rowid', 'IN', '(', 'SELECT', 'rowid', 'FROM', $table, ...array_slice($t, $from), ')'];
    }

    private static function column(array $d, bool $auto, bool $alone = false): string
    {
        $name = $d[0];
        $up = array_map('strtoupper', $d);
        $type = $d[1] ?? 'TEXT';
        $i = 2;
        $size = '';
        if (($d[$i] ?? '') === '(') {
            for ($j = $i + 1, $deep = 1; $j < count($d) && $deep; $j++) $deep += $d[$j] === '(' ? 1 : ($d[$j] === ')' ? -1 : 0);
            $size = str_replace(' ', '', self::text(array_slice($d, $i, $j - $i)));
            $i = $j;
        }
        if ($auto) return "$name INTEGER PRIMARY KEY AUTOINCREMENT";
        $rest = [];
        $chars = (bool) preg_match('/^(' . self::CHARS . ')$/i', $type);
        $binary = false;
        for (; $i < count($d); $i++) {
            $u = $up[$i];
            $next = $up[$i + 1] ?? '';
            if (in_array($u, ['UNSIGNED', 'SIGNED', 'ZEROFILL', 'AUTO_INCREMENT', 'VISIBLE'], true)) continue;
            if ($u === 'BINARY') { $binary = true; continue; }
            if ($u === 'CHARACTER' && $next === 'SET') { $i += 2; continue; }
            if ($u === 'CHARSET' || $u === 'COMMENT' || $u === 'AFTER') { $i++; continue; }
            if ($u === 'FIRST') continue;
            if ($u === 'COLLATE') { $binary = str_ends_with($next, '_BIN'); $i++; continue; }
            if ($u === 'ON' && $next === 'UPDATE' && in_array($up[$i + 2] ?? '', ['CURRENT_TIMESTAMP', 'NOW'], true)) { $i += 2; while (in_array($d[$i + 1] ?? '', ['(', ')'], true)) $i++; continue; }
            if ($u === 'DEFAULT' && in_array($next, ['CURRENT_TIMESTAMP', 'NOW', 'CURRENT_DATE', 'CURDATE'], true)) {
                $rest[] = 'DEFAULT (' . (str_contains($next, 'DATE') ? 'curdate' : 'now') . '())';
                $i++;
                while (in_array($d[$i + 1] ?? '', ['(', ')'], true)) $i++;
                continue;
            }
            $rest[] = $d[$i];
        }
        if (preg_match('/^enum$/i', $type)) { $rest[] = "CHECK ($name IN $size)"; $size = ''; $type = 'ENUM'; }
        if (preg_match('/^set$/i', $type)) $size = '';
        if ($chars && !$binary) $rest[] = 'COLLATE NOCASE';               // 'asha' = 'Asha' in MySQL
        $isKey = in_array('PRIMARY', $up, true);
        if ($isKey && preg_match('/^(int|integer|bigint|smallint|mediumint|tinyint)$/i', $type)) $type = 'INT';
        return trim("$name $type$size " . self::text(self::expression($rest)));
    }

    private static function createTable(array $t, array $up): string
    {
        $open = array_search('(', $t, true);
        $as = array_search('SELECT', $up, true);
        if ($open === false || ($as !== false && $as < $open)) return self::text(self::expression($t));
        for ($j = $open + 1, $deep = 1; $j < count($t) && $deep; $j++) $deep += $t[$j] === '(' ? 1 : ($t[$j] === ')' ? -1 : 0);
        if ($deep) return self::text($t);                              // a bracket is missing: SQLite says so
        $defs = self::split(array_slice($t, $open + 1, $j - $open - 2));
        $auto = null;
        foreach ($defs as $d) if (in_array('AUTO_INCREMENT', array_map('strtoupper', $d), true)) $auto = strtolower(self::unquote($d[0]));
        $out = [];
        foreach ($defs as $d) {
            $u = array_map('strtoupper', $d);
            $k = $u[0] === 'CONSTRAINT' ? ($u[1] === 'FOREIGN' || $u[1] === 'UNIQUE' || $u[1] === 'PRIMARY' || $u[1] === 'CHECK' ? 1 : 2) : 0;
            $first = $u[$k] ?? '';
            if (in_array($first, ['KEY', 'INDEX', 'FULLTEXT', 'SPATIAL'], true) && in_array('(', $d, true) && !preg_match('/^(int|varchar|char|text)$/i', $d[1] ?? '')) continue;
            if ($first === 'PRIMARY') {
                $at = array_search('(', $d, true);
                if ($auto !== null) continue;
                $out[] = 'PRIMARY KEY ' . self::text(array_slice($d, (int) $at));
            } elseif ($first === 'UNIQUE') $out[] = 'UNIQUE ' . preg_replace('/\(\d+\)/', '', self::text(array_slice($d, (int) array_search('(', $d, true))));
            elseif ($first === 'FOREIGN' || $first === 'CHECK') $out[] = self::text(self::expression(array_slice($d, $k)));
            else $out[] = self::column($d, $auto !== null && strtolower(self::unquote($d[0])) === $auto);
        }
        return self::text(array_slice($t, 0, $open)) . ' (' . implode(', ', $out) . ')';
    }

    private static function alterTable(array $t, array $up): string
    {
        $head = 'ALTER TABLE ' . ($t[2] ?? '');
        $rest = array_slice($t, 3);
        $u = array_slice($up, 3);
        $k = ($u[1] ?? '') === 'COLUMN' ? 2 : 1;
        switch ($u[0] ?? '') {
            case 'ADD':
                if (in_array($u[1] ?? '', ['PRIMARY', 'UNIQUE', 'INDEX', 'KEY'], true)) {
                    $at = array_search('(', $rest, true);
                    $columns = self::text(array_slice($rest, (int) $at));
                    return 'CREATE ' . (in_array($u[1], ['PRIMARY', 'UNIQUE'], true) ? 'UNIQUE ' : '') . 'INDEX IF NOT EXISTS "' . self::unquote($t[2]) . '_' . preg_replace('/\W+/', '_', $columns) . '" ON ' . $t[2] . ' ' . $columns;
                }
                if (in_array($u[1] ?? '', ['CONSTRAINT', 'FOREIGN'], true)) return 'SELECT 0 WHERE 0';
                return "$head ADD COLUMN " . self::column(array_slice($rest, $k), false);
            case 'DROP': return "$head DROP COLUMN " . ($rest[$k] ?? '');
            case 'CHANGE': return strtolower($rest[$k] ?? '') === strtolower($rest[$k + 1] ?? '') ? 'SELECT 0 WHERE 0' : "$head RENAME COLUMN " . $rest[$k] . ' TO ' . $rest[$k + 1];
            case 'MODIFY': case 'AUTO_INCREMENT': case 'ENGINE': case 'CONVERT': case 'DEFAULT': return 'SELECT 0 WHERE 0';
        }
        return self::text($t);
    }

    // ------------------------------------------------------------------------------------------ errors and values
    /** [number, SQLSTATE, text] as MySQL says it. */
    public static function problem(string $text, string $db): array
    {
        $text = preg_replace('/^SQLSTATE\[\w+\](?:: | \[\d+\] )(?:.*?: )?\d* ?/', '', $text);
        $rules = [
            ['/no such table: (?:main\.)?(.+)/', 1146, '42S02', fn($m) => "Table '$db.$m[1]' doesn't exist"],
            ['/no such column: (.+)/', 1054, '42S22', fn($m) => "Unknown column '$m[1]' in 'field list'"],
            ['/table (.+) has no column named (.+)/', 1054, '42S22', fn($m) => "Unknown column '$m[2]' in 'field list'"],
            ['/UNIQUE constraint failed: ([^,]+)/', 1062, '23000', fn($m) => "Duplicate entry for key '" . trim($m[1]) . "'"],
            ['/NOT NULL constraint failed: .*?\.(\w+)/', 1048, '23000', fn($m) => "Column '$m[1]' cannot be null"],
            ['/FOREIGN KEY constraint failed/', 1452, '23000', fn($m) => 'Cannot add, change or delete a row: a foreign key constraint fails'],
            ['/CHECK constraint failed: (.+)/', 3819, 'HY000', fn($m) => "Check constraint '$m[1]' is violated."],
            ['/table "?([^"]+)"? already exists/', 1050, '42S01', fn($m) => "Table '$m[1]' already exists"],
            ['/(\d+) values for (\d+) columns/', 1136, '21S01', fn($m) => "Column count doesn't match value count at row 1"],
            ['/has (\d+) columns but (\d+) values/', 1136, '21S01', fn($m) => "Column count doesn't match value count at row 1"],
            ['/ambiguous column name: (.+)/', 1052, '23000', fn($m) => "Column '$m[1]' in field list is ambiguous"],
            ['/no such function: (.+)/', 1305, '42000', fn($m) => "FUNCTION $db.$m[1] does not exist"],
            ['/near "(.*)": syntax error/s', 1064, '42000', fn($m) => "You have an error in your SQL syntax; check the manual for the right syntax to use near '$m[1]'"],
            ['/incomplete input/', 1064, '42000', fn($m) => "You have an error in your SQL syntax; check the manual for the right syntax to use near ''"],
        ];
        foreach ($rules as [$rx, $no, $state, $say]) if (preg_match($rx, $text, $m)) return [$no, $state, $say($m)];
        return [1105, 'HY000', $text];
    }

    /** 450 as 450.00 in a DECIMAL(8,2) column. */
    public static function value(mixed $v, string $type): mixed
    {
        if ($v === null) return null;
        if (preg_match('/^(?:decimal|numeric|dec)\s*\(\s*\d+\s*,\s*(\d+)\s*\)/i', $type, $m)) return number_format((float) $v, (int) $m[1], '.', '');
        if (is_float($v) && $v == floor($v) && abs($v) < 1e15) return (string) (int) $v;
        return $v;
    }
}

// ============================================================================================== PDO
/** PDO in the lab's programs: for "mysql:" with the translation above, for others as it is. */
class FoctPDO extends PDO
{
    public ?string $foctDb = null;
    private bool $foctOpen = false;

    public function __construct(string $dsn, ?string $user = null, ?string $password = null, ?array $options = null)
    {
        if (!preg_match('/^mysql:/i', $dsn)) {
            if (!preg_match('/^sqlite:/i', $dsn)) throw new PDOException('could not find driver (this lab has MySQL and SQLite)');
            parent::__construct($dsn, $user, $password, $options);
            return;
        }
        preg_match('/dbname=([^;]*)/i', $dsn, $m);
        $this->foctConnect(trim($m[1] ?? ''), $options ?? []);
    }

    private function foctConnect(string $db, array $options): void
    {
        $this->foctDb = $db;
        $own = array_filter($options, fn($k) => is_int($k) && $k < 1000, ARRAY_FILTER_USE_KEY);
        parent::__construct('sqlite:' . ($db === '' ? ':memory:' : FoctMySql::path($db)), null, null, $own);
        FoctMySql::functions($this, $db);
        FoctMySql::file($this, $db);
        parent::setAttribute(PDO::ATTR_STATEMENT_CLASS, [FoctPDOStatement::class, [$this]]);
    }

    public static function foctError(PDOException $e, string $db): PDOException
    {
        [$no, $state, $text] = FoctMySql::problem($e->getMessage(), $db);
        $kind = ['42S02' => 'Base table or view not found', '42S22' => 'Column not found', '23000' => 'Integrity constraint violation', '42000' => 'Syntax error or access violation', '42S01' => 'Base table or view already exists', '21S01' => 'Insert value list does not match column list'][$state] ?? 'General error';
        $new = new PDOException("SQLSTATE[$state]: $kind: $no $text");
        $new->errorInfo = [$state, $no, $text];
        foreach (['code' => $state, 'file' => $e->getFile(), 'line' => $e->getLine()] as $k => $v) (new ReflectionProperty(Exception::class, $k))->setValue($new, $v);
        foreach ($e->getTrace() as $f) if (!str_contains($f['file'] ?? '', '/internal/')) { (new ReflectionProperty(Exception::class, 'file'))->setValue($new, $f['file'] ?? ''); (new ReflectionProperty(Exception::class, 'line'))->setValue($new, $f['line'] ?? 0); break; }
        return $new;
    }

    /** One statement for SQLite; what concerns whole databases happens here, and nothing is left to do. */
    private function foctSql(array $s): string
    {
        $r = FoctMySql::translate($s, $this->foctDb);
        if (is_string($r)) return $r;
        foct_database($r);
        if ($r[0] === 'use') throw new PDOException('Give the database in the address: new PDO("mysql:host=localhost;dbname=' . $r[1] . '", ...)');
        return 'SELECT 0 WHERE 0';
    }

    private function foctTry(callable $do): mixed
    {
        try {
            return $do();
        } catch (PDOException $e) {
            throw self::foctError($e, (string) $this->foctDb);
        }
    }

    public function query(string $query, ?int $fetchMode = null, mixed ...$args): PDOStatement|false
    {
        if ($this->foctDb === null) return $fetchMode === null ? parent::query($query) : parent::query($query, $fetchMode, ...$args);
        return $this->foctTry(function () use ($query, $fetchMode, $args) {
            $r = false;
            foreach (FoctMySql::statements($query) as $s) { $sql = $this->foctSql($s); $r = $fetchMode === null ? parent::query($sql) : parent::query($sql, $fetchMode, ...$args); }
            return $r;
        });
    }

    public function exec(string $statement): int|false
    {
        if ($this->foctDb === null) return parent::exec($statement);
        return $this->foctTry(function () use ($statement) {
            $n = 0;
            foreach (FoctMySql::statements($statement) as $s) $n = parent::exec($this->foctSql($s));
            return preg_match('/^\s*(insert|update|delete|replace)/i', $statement) ? $n : 0;
        });
    }

    public function prepare(string $query, array $options = []): PDOStatement|false
    {
        if ($this->foctDb === null) return parent::prepare($query, $options);
        $all = FoctMySql::statements($query);
        return $this->foctTry(fn() => parent::prepare($all ? $this->foctSql($all[0]) : $query, $options));
    }

    public function setAttribute(int $attribute, mixed $value): bool
    {
        return $this->foctDb !== null && ($attribute >= 1000 || $attribute === PDO::ATTR_EMULATE_PREPARES) ? true : parent::setAttribute($attribute, $value);
    }

    public function getAttribute(int $attribute): mixed
    {
        if ($this->foctDb !== null && $attribute === PDO::ATTR_DRIVER_NAME) return 'mysql';
        return parent::getAttribute($attribute);
    }
}

class FoctPDOStatement extends PDOStatement
{
    private ?array $foctDecimals = null;
    protected function __construct(private FoctPDO $foctPdo) { }

    /** 45.5 as 45.50 from a DECIMAL(8,2) column, in a row as an array or an object. */
    private function foctRow(mixed $row): mixed
    {
        if ($this->foctDecimals === null) {
            $this->foctDecimals = [];
            for ($i = 0; $i < $this->columnCount(); $i++) {
                $m = $this->getColumnMeta($i) ?: [];
                if (preg_match('/^(decimal|numeric|dec)\b/i', $m['sqlite:decl_type'] ?? '')) $this->foctDecimals += [$i => $m['sqlite:decl_type'], $m['name'] => $m['sqlite:decl_type']];
            }
        }
        foreach ($this->foctDecimals as $k => $type) {
            if (is_array($row) && isset($row[$k])) $row[$k] = FoctMySql::value($row[$k], $type);
            elseif (is_object($row) && is_string($k) && isset($row->$k)) $row->$k = FoctMySql::value($row->$k, $type);
        }
        return $row;
    }
    public function fetch(int $mode = PDO::FETCH_DEFAULT, int $cursorOrientation = PDO::FETCH_ORI_NEXT, int $cursorOffset = 0): mixed { return $this->foctRow(parent::fetch($mode, $cursorOrientation, $cursorOffset)); }
    public function fetchColumn(int $column = 0): mixed { $v = parent::fetchColumn($column); $this->foctRow(null); return isset($this->foctDecimals[$column]) && $v !== false && $v !== null ? FoctMySql::value($v, $this->foctDecimals[$column]) : $v; }
    public function fetchObject(?string $class = 'stdClass', array $args = []): object|false { return $this->foctRow(parent::fetchObject($class, $args)); }
    public function fetchAll(int $mode = PDO::FETCH_DEFAULT, mixed ...$args): array
    {
        $rows = $mode === PDO::FETCH_DEFAULT && !$args ? parent::fetchAll() : parent::fetchAll($mode, ...$args);
        return $mode & (PDO::FETCH_GROUP | PDO::FETCH_UNIQUE) || in_array($mode, [PDO::FETCH_COLUMN, PDO::FETCH_KEY_PAIR], true) ? $rows : array_map($this->foctRow(...), $rows);
    }
    public function getIterator(): Iterator { while (($r = $this->fetch()) !== false) yield $r; }

    public function execute(?array $params = null): bool
    {
        try {
            return parent::execute($params);
        } catch (PDOException $e) {
            throw FoctPDO::foctError($e, (string) $this->foctPdo->foctDb);
        }
    }
}

/** ['use' | 'create' | 'drop', name, "IF [NOT] EXISTS" given] */
function foct_database(array $r): void
{
    [$do, $name] = $r;
    $there = is_file(FoctMySql::path($name));
    if ($do === 'create') {
        if ($there && empty($r[2])) throw new PDOException("Can't create database '$name'; database exists", 1007);
        if (!$there) (new FoctMySql)->open($name);
    } elseif ($do === 'drop') {
        if (!$there && empty($r[2])) throw new PDOException("Can't drop database '$name'; database doesn't exist", 1008);
        if ($there) unlink(FoctMySql::path($name));
    }
}

// ============================================================================================== mysqli
if (!class_exists('mysqli', false)) {
    foreach (['MYSQLI_ASSOC' => 1, 'MYSQLI_NUM' => 2, 'MYSQLI_BOTH' => 3, 'MYSQLI_STORE_RESULT' => 0, 'MYSQLI_USE_RESULT' => 1, 'MYSQLI_REPORT_OFF' => 0, 'MYSQLI_REPORT_ERROR' => 1,
        'MYSQLI_REPORT_STRICT' => 2, 'MYSQLI_REPORT_INDEX' => 4, 'MYSQLI_REPORT_ALL' => 255, 'MYSQLI_OPT_CONNECT_TIMEOUT' => 0, 'MYSQLI_OPT_INT_AND_FLOAT_NATIVE' => 201,
        'MYSQL_ASSOC' => 1, 'MYSQL_NUM' => 2, 'MYSQL_BOTH' => 3] as $foctName => $foctValue) define($foctName, $foctValue);
    unset($foctName, $foctValue);

    class mysqli_sql_exception extends RuntimeException
    {
        protected string $sqlstate = 'HY000';
        public static function foct(int $no, string $state, string $text): self
        {
            $e = new self($text, $no);
            $e->sqlstate = $state;
            foreach ($e->getTrace() as $f) if (!str_contains($f['file'] ?? '', '/internal/')) { $e->file = $f['file'] ?? ''; $e->line = $f['line'] ?? 0; break; }
            return $e;
        }
        public function getSqlState(): string { return $this->sqlstate; }
    }

    class mysqli_driver { public int $report_mode = 3; }

    class mysqli_result implements IteratorAggregate
    {
        public int $num_rows = 0;
        public int $field_count = 0;
        public int $current_field = 0;
        public ?array $lengths = null;
        private array $rows = [];
        private array $names = [];
        private array $types = [];
        private int $at = 0;

        public static function foct(PDOStatement $s, bool $texts): self
        {
            $r = new self;
            $r->field_count = $s->columnCount();
            for ($i = 0; $i < $r->field_count; $i++) {
                $m = $s->getColumnMeta($i) ?: [];
                $r->names[] = $m['name'] ?? '';
                $r->types[] = $m['sqlite:decl_type'] ?? '';
            }
            foreach ($s->fetchAll(PDO::FETCH_NUM) as $row) {
                foreach ($row as $i => $v) { $v = FoctMySql::value($v, $r->types[$i]); $row[$i] = $texts && $v !== null ? (string) $v : $v; }
                $r->rows[] = $row;
            }
            $r->num_rows = count($r->rows);
            return $r;
        }

        public function fetch_row(): array|null|false
        {
            $row = $this->rows[$this->at] ?? null;
            if ($row !== null) { $this->at++; $this->lengths = array_map(fn($v) => strlen((string) $v), $row); }
            return $row;
        }
        public function fetch_assoc(): array|null|false { return ($r = $this->fetch_row()) === null ? null : $this->named($r); }
        private function named(array $r): array { $o = []; foreach ($this->names as $i => $n) $o[$n] = $r[$i]; return $o; }
        public function fetch_array(int $mode = MYSQLI_BOTH): array|null|false
        {
            if (($r = $this->fetch_row()) === null) return null;
            if ($mode === MYSQLI_NUM) return $r;
            if ($mode === MYSQLI_ASSOC) return $this->named($r);
            $o = [];
            foreach ($this->names as $i => $n) { $o[$i] = $r[$i]; $o[$n] = $r[$i]; }
            return $o;
        }
        public function fetch_object(string $class = 'stdClass', array $args = []): object|null|false
        {
            if (($r = $this->fetch_row()) === null) return null;
            $o = new $class(...$args);
            foreach ($this->named($r) as $k => $v) $o->$k = $v;
            return $o;
        }
        public function fetch_all(int $mode = MYSQLI_NUM): array { $o = []; while (($r = $this->fetch_array($mode)) !== null) $o[] = $r; return $o; }
        public function fetch_column(int $column = 0): null|int|float|string|false { return ($r = $this->fetch_row()) === null ? false : $r[$column]; }
        public function data_seek(int $offset): bool { if ($offset < 0 || $offset >= $this->num_rows) return false; $this->at = $offset; return true; }
        public function fetch_field(): object|false { return $this->current_field < $this->field_count ? $this->fetch_field_direct($this->current_field++) : false; }
        public function fetch_field_direct(int $i): object|false { return isset($this->names[$i]) ? (object) ['name' => $this->names[$i], 'orgname' => $this->names[$i], 'table' => '', 'type' => $this->types[$i], 'max_length' => 0, 'length' => 0] : false; }
        public function fetch_fields(): array { return array_map(fn($i) => $this->fetch_field_direct($i), array_keys($this->names)); }
        public function field_seek(int $i): bool { $this->current_field = $i; return true; }
        public function free(): void { $this->rows = []; }
        public function close(): void { $this->free(); }
        public function free_result(): void { $this->free(); }
        public function getIterator(): Iterator { while (($r = $this->fetch_assoc()) !== null) yield $r; }
    }

    class mysqli
    {
        public static ?string $foctConnectError = null;
        public static int $foctReport = 3;
        public string|int $affected_rows = 0;
        public string|int $insert_id = 0;
        public int $errno = 0, $connect_errno = 0, $field_count = 0, $warning_count = 0, $client_version = 80000, $server_version = 80000;
        public string $error = '', $sqlstate = '00000', $host_info = 'localhost via TCP/IP', $server_info = '8.0 (FoCT Virtual Labs)', $client_info = 'mysqlnd 8.4 (FoCT Virtual Labs)';
        public ?string $connect_error = null, $info = null;
        public array $error_list = [];
        public ?FoctMySql $foct = null;
        private array $more = [];

        public function __construct(?string $host = null, ?string $user = null, ?string $password = null, ?string $database = null, mixed ...$more)
        {
            if (func_num_args()) $this->real_connect($host, $user, $password, $database);
        }
        public function real_connect(?string $host = null, ?string $user = null, ?string $password = null, ?string $database = null, mixed ...$more): bool
        {
            $this->foct = new FoctMySql;
            $this->foct->open((string) $database);
            return true;
        }
        public function init(): static { return $this; }
        public function options(int $option, mixed $value): bool { return true; }

        /** Does something with the database; an error becomes an exception, or false after mysqli_report(MYSQLI_REPORT_OFF). */
        public function foctTry(callable $do, ?mysqli_stmt $for = null): mixed
        {
            if (!$this->foct || !$this->foct->pdo) throw new Error('mysqli object is already closed');
            [$this->errno, $this->error, $this->sqlstate, $this->error_list] = [0, '', '00000', []];
            try {
                return $do();
            } catch (PDOException $e) {
                [$no, $state, $text] = $e->getCode() >= 1000 && is_int($e->getCode()) ? [$e->getCode(), 'HY000', $e->getMessage()] : FoctMySql::problem($e->getMessage(), $this->foct->db);
                [$this->errno, $this->error, $this->sqlstate, $this->error_list] = [$no, $text, $state, [['errno' => $no, 'sqlstate' => $state, 'error' => $text]]];
                $this->affected_rows = -1;
                if ($for) [$for->errno, $for->error, $for->sqlstate] = [$no, $text, $state];
                if (self::$foctReport & MYSQLI_REPORT_STRICT) throw mysqli_sql_exception::foct($no, $state, $text);
                if (self::$foctReport & MYSQLI_REPORT_ERROR) trigger_error("mysqli_query(): ($state/$no): $text", E_USER_WARNING);
                return false;
            }
        }

        /** Runs one statement: a result for SELECT and SHOW, else true. */
        public function foctRun(array $tokens, bool $texts = true, ?array $params = null, string $types = ''): mysqli_result|bool
        {
            $r = FoctMySql::translate($tokens, $this->foct->db);
            if (is_array($r)) {
                if ($r[0] === 'use') $this->foct->open($r[1]); else foct_database($r);
                $this->affected_rows = $r[0] === 'create' ? 1 : 0;
                return true;
            }
            $s = $this->foct->pdo->prepare($r);
            foreach ($params ?? [] as $i => $v) $s->bindValue($i + 1, $v, $v === null ? PDO::PARAM_NULL : (($types[$i] ?? '') === 'i' || is_int($v) ? PDO::PARAM_INT : PDO::PARAM_STR));
            $s->execute();
            if ($s->columnCount() && !preg_match('/^SELECT 0 WHERE 0$/', $r)) {
                $o = mysqli_result::foct($s, $texts);
                $this->affected_rows = $o->num_rows;
                $this->field_count = $o->field_count;
                return $o;
            }
            $change = preg_match('/^\s*(insert|update|delete|replace)/i', $r);
            $this->affected_rows = $change ? $s->rowCount() : 0;
            $this->insert_id = $s->rowCount() && preg_match('/^\s*(insert|replace)/i', $r) ? (int) $this->foct->pdo->lastInsertId() : 0;
            $this->field_count = 0;
            return true;
        }

        public function query(string $query, int $mode = MYSQLI_STORE_RESULT): mysqli_result|bool
        {
            return $this->foctTry(function () use ($query) {
                $all = FoctMySql::statements($query);
                if (!$all) throw new PDOException('Query was empty', 1065);
                if (count($all) > 1) throw new PDOException('near "' . implode(' ', array_slice($all[1], 0, 8)) . '": syntax error');
                return $this->foctRun($all[0]);
            });
        }
        public function multi_query(string $query): bool
        {
            $this->more = FoctMySql::statements($query);
            return $this->next_result();
        }
        private mysqli_result|bool $last = false;
        public function next_result(): bool { if (!$this->more) return false; $s = array_shift($this->more); $this->last = $this->foctTry(fn() => $this->foctRun($s)); return $this->last !== false; }
        public function more_results(): bool { return (bool) $this->more; }
        public function store_result(int $mode = 0): mysqli_result|false { return $this->last instanceof mysqli_result ? $this->last : false; }
        public function use_result(): mysqli_result|false { return $this->store_result(); }
        public function prepare(string $query): mysqli_stmt|false { $s = new mysqli_stmt($this); return $s->prepare($query) ? $s : false; }
        public function stmt_init(): mysqli_stmt { return new mysqli_stmt($this); }
        public function execute_query(string $query, ?array $params = null): mysqli_result|bool { $s = $this->prepare($query); return $s && $s->execute($params) ? ($s->get_result() ?: true) : false; }
        public function real_escape_string(string $s): string { return str_replace(['\\', "'", "\0", "\n", "\r", '"'], ['\\\\', "\\'", '\\0', '\\n', '\\r', '\\"'], $s); }
        public function escape_string(string $s): string { return $this->real_escape_string($s); }
        public function select_db(string $db): bool { $this->foct->open($db); return true; }
        public function set_charset(string $charset): bool { return true; }
        public function character_set_name(): string { return 'utf8mb4'; }
        public function autocommit(bool $on): bool { $p = $this->foct->pdo; if (!$on && !$p->inTransaction()) $p->beginTransaction(); if ($on && $p->inTransaction()) $p->commit(); $this->manual = !$on; return true; }
        private bool $manual = false;
        public function begin_transaction(int $flags = 0, ?string $name = null): bool { return $this->foct->pdo->inTransaction() || $this->foct->pdo->beginTransaction(); }
        public function commit(int $flags = 0, ?string $name = null): bool { $p = $this->foct->pdo; if ($p->inTransaction()) $p->commit(); if ($this->manual) $p->beginTransaction(); return true; }
        public function rollback(int $flags = 0, ?string $name = null): bool { $p = $this->foct->pdo; if ($p->inTransaction()) $p->rollBack(); if ($this->manual) $p->beginTransaction(); return true; }
        public function ping(): bool { return true; }
        public function stat(): string { return 'Uptime: 1  Threads: 1'; }
        public function get_server_info(): string { return $this->server_info; }
        public function close(): true { if ($this->foct) $this->foct->pdo = null; return true; }
    }

    class mysqli_stmt
    {
        public string|int $affected_rows = 0, $insert_id = 0, $num_rows = 0;
        public int $param_count = 0, $field_count = 0, $errno = 0;
        public string $error = '', $sqlstate = '00000';
        private array $tokens = [], $params = [], $out = [];
        private string $types = '';
        private mysqli_result|bool|null $result = null;

        public function __construct(private mysqli $link, ?string $query = null) { if ($query !== null) $this->prepare($query); }
        public function prepare(string $query): bool
        {
            $this->tokens = FoctMySql::statements($query)[0] ?? [];
            $this->param_count = count(array_keys($this->tokens, '?', true));
            return $this->link->foctTry(function () {                     // a wrong table or column shows here already
                $r = FoctMySql::translate($this->tokens, $this->link->foct->db);
                if (is_string($r)) $this->link->foct->pdo->prepare($r);
                return true;
            }, $this);
        }
        public function bind_param(string $types, mixed &...$vars): bool
        {
            if (strlen($types) !== count($vars)) throw new ArgumentCountError('The number of elements in the type definition string must match the number of bind variables');
            if (count($vars) !== $this->param_count) throw new ArgumentCountError('The number of variables must match the number of parameters in the prepared statement');
            $this->types = $types;
            $this->params = &$vars;
            return true;
        }
        public function execute(?array $params = null): bool
        {
            $values = $params !== null ? array_values($params) : array_map(fn($v) => is_bool($v) ? (int) $v : $v, array_values($this->params));
            if (count($values) !== $this->param_count) throw new mysqli_sql_exception('No data supplied for parameters in prepared statement', 2031);
            foreach ($values as $i => $v) if ($v !== null && ($this->types[$i] ?? '') === 'i') $values[$i] = (int) $v; elseif ($v !== null && ($this->types[$i] ?? '') === 'd') $values[$i] = (float) $v;
            $values = array_map(fn($v) => is_float($v) ? (string) $v : $v, $values);
            $this->result = $this->link->foctTry(fn() => $this->link->foctRun($this->tokens, false, $values, $this->types), $this);
            [$this->affected_rows, $this->insert_id] = [$this->link->affected_rows, $this->link->insert_id];
            if ($this->result instanceof mysqli_result) { $this->field_count = $this->result->field_count; $this->num_rows = 0; }
            return $this->result !== false;
        }
        public function get_result(): mysqli_result|false { return $this->result instanceof mysqli_result ? $this->result : false; }
        public function store_result(): bool { if ($this->result instanceof mysqli_result) $this->num_rows = $this->result->num_rows; return true; }
        public function result_metadata(): mysqli_result|false { return $this->get_result(); }
        public function bind_result(mixed &...$vars): bool { $this->out = &$vars; return true; }
        public function fetch(): ?bool
        {
            $row = $this->result instanceof mysqli_result ? $this->result->fetch_row() : null;
            if ($row === null) return null;
            foreach (array_keys($this->out) as $i => $k) $this->out[$k] = $row[$i] ?? null;
            return true;
        }
        public function data_seek(int $n): void { if ($this->result instanceof mysqli_result) $this->result->data_seek($n); }
        public function free_result(): void { $this->result = null; }
        public function reset(): bool { $this->result = null; return true; }
        public function close(): true { return true; }
    }

    function mysqli_connect(?string $host = null, ?string $user = null, ?string $password = null, ?string $database = null, mixed ...$more): mysqli|false { return new mysqli($host, $user, $password, $database); }
    function mysqli_init(): mysqli { return new mysqli; }
    function mysqli_real_connect(mysqli $c, mixed ...$a): bool { return $c->real_connect(...array_slice($a, 0, 4)); }
    function mysqli_connect_error(): ?string { return null; }
    function mysqli_connect_errno(): int { return 0; }
    function mysqli_report(int $flags): bool { mysqli::$foctReport = $flags; return true; }
    function mysqli_query(mysqli $c, string $sql, int $mode = 0): mysqli_result|bool { return $c->query($sql); }
    function mysqli_execute_query(mysqli $c, string $sql, ?array $params = null): mysqli_result|bool { return $c->execute_query($sql, $params); }
    function mysqli_multi_query(mysqli $c, string $sql): bool { return $c->multi_query($sql); }
    function mysqli_next_result(mysqli $c): bool { return $c->next_result(); }
    function mysqli_more_results(mysqli $c): bool { return $c->more_results(); }
    function mysqli_store_result(mysqli $c, int $mode = 0): mysqli_result|false { return $c->store_result(); }
    function mysqli_fetch_assoc(mysqli_result $r): array|null|false { return $r->fetch_assoc(); }
    function mysqli_fetch_array(mysqli_result $r, int $mode = MYSQLI_BOTH): array|null|false { return $r->fetch_array($mode); }
    function mysqli_fetch_row(mysqli_result $r): array|null|false { return $r->fetch_row(); }
    function mysqli_fetch_object(mysqli_result $r, string $class = 'stdClass', array $args = []): object|null|false { return $r->fetch_object($class, $args); }
    function mysqli_fetch_all(mysqli_result $r, int $mode = MYSQLI_NUM): array { return $r->fetch_all($mode); }
    function mysqli_fetch_column(mysqli_result $r, int $column = 0): mixed { return $r->fetch_column($column); }
    function mysqli_fetch_field(mysqli_result $r): object|false { return $r->fetch_field(); }
    function mysqli_fetch_fields(mysqli_result $r): array { return $r->fetch_fields(); }
    function mysqli_fetch_field_direct(mysqli_result $r, int $i): object|false { return $r->fetch_field_direct($i); }
    function mysqli_num_rows(mysqli_result $r): int|string { return $r->num_rows; }
    function mysqli_num_fields(mysqli_result $r): int { return $r->field_count; }
    function mysqli_field_count(mysqli $c): int { return $c->field_count; }
    function mysqli_data_seek(mysqli_result $r, int $n): bool { return $r->data_seek($n); }
    function mysqli_free_result(mysqli_result $r): void { $r->free(); }
    function mysqli_affected_rows(mysqli $c): int|string { return $c->affected_rows; }
    function mysqli_insert_id(mysqli $c): int|string { return $c->insert_id; }
    function mysqli_error(mysqli $c): string { return $c->error; }
    function mysqli_errno(mysqli $c): int { return $c->errno; }
    function mysqli_sqlstate(mysqli $c): string { return $c->sqlstate; }
    function mysqli_real_escape_string(mysqli $c, string $s): string { return $c->real_escape_string($s); }
    function mysqli_escape_string(mysqli $c, string $s): string { return $c->real_escape_string($s); }
    function mysqli_select_db(mysqli $c, string $db): bool { return $c->select_db($db); }
    function mysqli_set_charset(mysqli $c, string $charset): bool { return true; }
    function mysqli_autocommit(mysqli $c, bool $on): bool { return $c->autocommit($on); }
    function mysqli_begin_transaction(mysqli $c, int $flags = 0, ?string $name = null): bool { return $c->begin_transaction(); }
    function mysqli_commit(mysqli $c, int $flags = 0, ?string $name = null): bool { return $c->commit(); }
    function mysqli_rollback(mysqli $c, int $flags = 0, ?string $name = null): bool { return $c->rollback(); }
    function mysqli_ping(mysqli $c): bool { return true; }
    function mysqli_get_server_info(mysqli $c): string { return $c->server_info; }
    function mysqli_get_host_info(mysqli $c): string { return $c->host_info; }
    function mysqli_close(mysqli $c): true { return $c->close(); }
    function mysqli_prepare(mysqli $c, string $sql): mysqli_stmt|false { return $c->prepare($sql); }
    function mysqli_stmt_init(mysqli $c): mysqli_stmt { return $c->stmt_init(); }
    function mysqli_stmt_prepare(mysqli_stmt $s, string $sql): bool { return $s->prepare($sql); }
    function mysqli_stmt_bind_param(mysqli_stmt $s, string $types, mixed &...$vars): bool { return $s->bind_param($types, ...$vars); }
    function mysqli_stmt_execute(mysqli_stmt $s, ?array $params = null): bool { return $s->execute($params); }
    function mysqli_execute(mysqli_stmt $s, ?array $params = null): bool { return $s->execute($params); }
    function mysqli_stmt_get_result(mysqli_stmt $s): mysqli_result|false { return $s->get_result(); }
    function mysqli_stmt_store_result(mysqli_stmt $s): bool { return $s->store_result(); }
    function mysqli_stmt_bind_result(mysqli_stmt $s, mixed &...$vars): bool { return $s->bind_result(...$vars); }
    function mysqli_stmt_fetch(mysqli_stmt $s): ?bool { return $s->fetch(); }
    function mysqli_stmt_num_rows(mysqli_stmt $s): int|string { return $s->num_rows; }
    function mysqli_stmt_affected_rows(mysqli_stmt $s): int|string { return $s->affected_rows; }
    function mysqli_stmt_insert_id(mysqli_stmt $s): int|string { return $s->insert_id; }
    function mysqli_stmt_error(mysqli_stmt $s): string { return $s->error; }
    function mysqli_stmt_errno(mysqli_stmt $s): int { return $s->errno; }
    function mysqli_stmt_free_result(mysqli_stmt $s): void { $s->free_result(); }
    function mysqli_stmt_close(mysqli_stmt $s): true { return true; }

    // ---- the functions of PHP 5, which PHP 7 took away
    final class FoctOldMysql
    {
        public static ?mysqli $link = null;
        public static function link(?mysqli $c): mysqli { return $c ?? self::$link ?? throw new Error('mysql_connect() comes first'); }
    }
    function mysql_connect(string $host = 'localhost', string $user = '', string $password = '', mixed ...$more): mysqli
    {
        static $said = false;
        $at = debug_backtrace(0, 1)[0];
        if (!$said && error_reporting() & E_DEPRECATED) echo "<br />\n<b>Deprecated</b>:  mysql_connect() and the other mysql_ functions are gone since PHP 7. The lab still runs them; new programs use mysqli or PDO in <b>{$at['file']}</b> on line <b>{$at['line']}</b><br />\n";
        $said = true;
        mysqli::$foctReport = MYSQLI_REPORT_OFF;
        return FoctOldMysql::$link = new mysqli($host, $user, $password, '');
    }
    function mysql_pconnect(mixed ...$a): mysqli { return mysql_connect(...$a); }
    function mysql_select_db(string $db, ?mysqli $c = null): bool { return FoctOldMysql::link($c)->select_db($db); }
    function mysql_query(string $sql, ?mysqli $c = null): mysqli_result|bool { return FoctOldMysql::link($c)->query($sql); }
    function mysql_error(?mysqli $c = null): string { return FoctOldMysql::link($c)->error; }
    function mysql_errno(?mysqli $c = null): int { return FoctOldMysql::link($c)->errno; }
    function mysql_insert_id(?mysqli $c = null): int|string { return FoctOldMysql::link($c)->insert_id; }
    function mysql_affected_rows(?mysqli $c = null): int|string { return FoctOldMysql::link($c)->affected_rows; }
    function mysql_real_escape_string(string $s, ?mysqli $c = null): string { return FoctOldMysql::link($c)->real_escape_string($s); }
    function mysql_close(?mysqli $c = null): bool { return FoctOldMysql::link($c)->close(); }
    function mysql_fetch_array(mysqli_result $r, int $mode = 3): array|false { return $r->fetch_array($mode) ?? false; }
    function mysql_fetch_assoc(mysqli_result $r): array|false { return $r->fetch_assoc() ?? false; }
    function mysql_fetch_row(mysqli_result $r): array|false { return $r->fetch_row() ?? false; }
    function mysql_fetch_object(mysqli_result $r): object|false { return $r->fetch_object() ?? false; }
    function mysql_num_rows(mysqli_result $r): int { return (int) $r->num_rows; }
    function mysql_num_fields(mysqli_result $r): int { return $r->field_count; }
    function mysql_field_name(mysqli_result $r, int $i): string|false { return $r->fetch_field_direct($i)->name ?? false; }
    function mysql_free_result(mysqli_result $r): bool { $r->free(); return true; }
    function mysql_result(mysqli_result $r, int $row, int|string $field = 0): mixed { return $r->data_seek($row) ? ($r->fetch_array()[$field] ?? false) : false; }
}
