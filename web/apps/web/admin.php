<?php
/* The Database panel of the Web Programming lab: ?op=list gives all databases and tables, ?op=sql runs SQL (POST: db, sql). */
header('Content-Type: application/json');
$foctOpen = function (string $id): array {                    // [PDO, name for MySQL or null]
    if (str_starts_with($id, 'mysql:')) {
        $m = new FoctMySql;
        $m->open(substr($id, 6));
        return [$m->pdo, substr($id, 6), $m];
    }
    $file = $_SERVER['DOCUMENT_ROOT'] . '/' . basename(substr($id, 7));
    $p = new PDO('sqlite:' . $file);
    $p->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    return [$p, null, null];
};
$foctRows = function (PDOStatement $s): array {
    $head = $types = [];
    for ($i = 0; $i < $s->columnCount(); $i++) { $m = $s->getColumnMeta($i) ?: []; $head[] = $m['name'] ?? ''; $types[] = $m['sqlite:decl_type'] ?? ''; }
    $rows = [];
    while (count($rows) < 500 && ($r = $s->fetch(PDO::FETCH_NUM))) $rows[] = array_map(fn($v, $t) => $v === null ? null : mb_convert_encoding(mb_substr((string) FoctMySql::value($v, $t), 0, 300), 'UTF-8', 'UTF-8'), $r, $types);
    return ['head' => $head, 'rows' => $rows];
};
$foctOut = [];
if (($_GET['op'] ?? '') === 'list') {
    $ids = array_map(fn($d) => "mysql:$d", FoctMySql::databases());
    foreach (glob($_SERVER['DOCUMENT_ROOT'] . '/*') ?: [] as $f) if (is_file($f) && file_get_contents($f, false, null, 0, 15) === 'SQLite format 3') $ids[] = 'sqlite:' . basename($f);
    foreach ($ids as $id) {
        $tables = [];
        try {
            [$p] = $foctOpen($id);
            foreach ($p->query("SELECT name, type FROM sqlite_master WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%' ORDER BY name")->fetchAll(PDO::FETCH_NUM) as [$t, $kind]) {
                $q = '"' . str_replace('"', '""', $t) . '"';
                $tables[] = ['name' => $t, 'kind' => $kind, 'count' => (int) $p->query("SELECT COUNT(*) FROM $q")->fetchColumn(),
                    'columns' => array_map(fn($c) => [$c['name'], strtolower($c['type']) . ($c['pk'] ? ', key' : '')], $p->query("PRAGMA table_info($q)")->fetchAll(PDO::FETCH_ASSOC))];
            }
        } catch (Throwable $e) { /* not a database after all */ }
        $foctOut[] = ['id' => $id, 'tables' => $tables];
    }
} else {
    try {
        [$p, $my, $engine] = $foctOpen($_POST['db']);
        $foctOut['results'] = [];
        foreach (FoctMySql::statements($_POST['sql']) as $s) {
            $sql = $my === null ? null : FoctMySql::translate($s, $engine->db);
            if (is_array($sql)) {
                if ($sql[0] === 'use') { $engine->open($sql[1]); $p = $engine->pdo; $foctOut['db'] = 'mysql:' . strtolower($sql[1]); } else foct_database($sql);
                $foctOut['results'][] = ['info' => ['use' => 'Database changed', 'create' => 'Database created', 'drop' => 'Database deleted'][$sql[0]]];
                continue;
            }
            $st = $p->query($sql ?? implode(' ', $s));
            $first = strtoupper($s[0]);
            if ($st->columnCount() && $sql !== 'SELECT 0 WHERE 0') $foctOut['results'][] = $foctRows($st);
            else $foctOut['results'][] = ['info' => in_array($first, ['INSERT', 'UPDATE', 'DELETE', 'REPLACE'], true) ? $st->rowCount() . ' row(s) changed' : 'OK'];
        }
    } catch (PDOException $e) {
        [$no, , $text] = is_int($e->getCode()) && $e->getCode() >= 1000 ? [$e->getCode(), '', $e->getMessage()] : FoctMySql::problem($e->getMessage(), $my ?? '');
        $foctOut['error'] = $my === null ? preg_replace('/^SQLSTATE\[\w+\]: .*?: \d+ /', '', $e->getMessage()) : "#$no $text";
    }
}
echo json_encode($foctOut, JSON_INVALID_UTF8_SUBSTITUTE | JSON_UNESCAPED_UNICODE);
