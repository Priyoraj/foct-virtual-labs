// FoCT Virtual Labs - plain-language hints after a run, for things students try that a lab in the
// browser cannot do (pip, shell commands, starting other programs) and for missing packages of Python and R.
// hintsFor() looks at the program and at what this run printed, and returns the hints to show.

import { R_INSTEAD, rPackages } from "./runners/r-packages.js";

const PIP_LINE = /^[ \t]*(?:[!%][ \t]*)?(?:pip3?|python3?[ \t]+-m[ \t]+pip|py[ \t]+-m[ \t]+pip|conda)[ \t]+install\b(.*)$/gim;
const NO_WINDOW = new Set(["tkinter", "_tkinter", "turtle"]);
const TOO_BIG = new Set(["tensorflow", "torch", "torchvision", "keras"]);

const norm = (s) => String(s).toLowerCase().replace(/[-_.]+/g, "-");

// What the Python lab has: pip names and import names, from Pyodide's list and the lab's extras (which grow
// when a teacher adds a package on the lab server, so they are read again after a while).
let known = null, knownAt = 0;
function packages() {
  if (known && Date.now() - knownAt < 15000) return known;
  knownAt = Date.now();
  known = Promise.all([
    fetch("/runtimes/pyodide/pyodide-lock.json").then((r) => r.json()).catch(() => null),
    fetch("/runtimes/pywheels/index.json", { cache: "no-cache" }).then((r) => r.json()).catch(() => null),
  ]).then(([lock, extras]) => {
    const byName = new Map(), byImport = new Map();      // pip name -> import name; import name -> itself
    for (const p of Object.values((lock && lock.packages) || {})) {
      if (!p || !Array.isArray(p.imports) || !p.imports.length) continue;   // shared libraries
      byName.set(norm(p.name), p.imports[0]);
      for (const i of p.imports) byImport.set(i.toLowerCase(), i);
    }
    for (const [imp, e] of Object.entries(extras || {})) {
      byName.set(norm(e.name), imp);
      byImport.set(imp.toLowerCase(), imp);
    }
    return { byName, byImport };
  });
  return known;
}

function asked(lines) {                 // the package names on "pip install ..." lines
  const out = [];
  for (const rest of lines) {
    for (const w of rest.trim().split(/\s+/)) {
      if (!w || w.startsWith("-") || /[/\\]|\.(txt|whl)$|^(git\+|https?:)/i.test(w)) continue;
      const name = w.split(/[<>=!~[;@]/)[0];
      if (name && !out.some((n) => norm(n) === norm(name))) out.push(name);
    }
  }
  return out;
}

async function pythonHints(files, output) {
  const hints = [];
  const src = files.filter((f) => f.name.endsWith(".py")).map((f) => f.text).join("\n");

  const pip = [...src.matchAll(PIP_LINE)].map((m) => m[1]);
  if (pip.length && /SyntaxError/.test(output)) {
    const { byName, byImport } = await packages();
    const lines = ['Hint: "pip install" is a command for a terminal, and these labs have no terminal: the editor holds Python only.',
                   "There is nothing to install here. A package loads by itself when your program imports it."];
    for (const a of asked(pip)) {
      const imp = byName.get(norm(a)) || byImport.get(a.toLowerCase());
      lines.push(imp ? `  ${a}: already here, write   import ${imp}`
                     : `  ${a}: not part of this lab yet. Your teacher can add it on the lab server; then it loads by itself.`);
    }
    lines.push("Delete the pip line and run again.");
    hints.push(lines.join("\n"));
  }

  const missing = /ModuleNotFoundError: No module named '([^']+)'/.exec(output);
  if (missing) {
    const top = missing[1].split(".")[0];
    const own = files.some((f) => f.name === `${top}.py`);
    if (NO_WINDOW.has(top)) {
      hints.push(`Hint: ${top} needs a desktop window, which a lab in the browser cannot open. For drawings and charts, use matplotlib: plots appear in the output.`);
    } else if (TOO_BIG.has(top)) {
      hints.push(`Hint: ${top} is too big to run in a browser. For machine learning, use scikit-learn (import sklearn).`);
    } else if (!own) {
      const { byName, byImport } = await packages();
      const imp = byName.get(norm(top));
      hints.push(byImport.has(top.toLowerCase())
        ? (new RegExp(`^\\s*(?:import|from)\\s.*\\b${top}\\b`, "m").test(src)
          ? `Hint: ${top} is part of this lab, but it could not be loaded from the lab server. Check the network and run again.`
          : `Hint: ${top} is part of this lab. A package loads when your program imports it, so add   import ${top}   at the top and run again.`)
        : imp && imp !== top
        ? `Hint: "${top}" is the name pip uses. In Python this package is   import ${imp}`
        : `Hint: ${top} is not part of this lab. Your teacher can add it on the lab server (pure-Python packages); ` +
          `then it loads by itself when your program imports it. If ${top} is your own file, add it with + as ${top}.py.`);
    }
  }

  if (/emscripten does not support processes/.test(output) || /\bos\.(system|popen)\s*\(/.test(src)) {
    hints.push("Hint: Python programs here cannot start other programs (os.system, subprocess): the lab runs inside the browser, " +
               "with no operating system to run them in. os.system() does nothing and returns -1. To clear the output, use Clear.");
  }
  return hints;
}

// ---- R
// Functions that students use often, by the package that they are in
const R_FUNCTIONS = {
  ggplot2: "ggplot aes qplot geom_point geom_line geom_bar geom_col geom_histogram geom_boxplot geom_smooth labs ggtitle facet_wrap theme_minimal ggsave",
  dplyr: "%>% mutate select summarise summarize group_by arrange slice left_join inner_join count bind_rows glimpse case_when n_distinct",
  tidyr: "pivot_longer pivot_wider gather spread separate unite drop_na", readr: "read_csv write_csv read_tsv", tibble: "tibble as_tibble tribble",
  stringr: "str_detect str_replace str_split str_length str_sub str_to_upper str_to_lower str_trim", lubridate: "ymd dmy mdy ymd_hms year month day",
  purrr: "map map_dbl map_chr reduce", readxl: "read_excel read_xlsx", writexl: "write_xlsx", "data.table": "data.table fread fwrite",
  reshape2: "melt dcast", e1071: "svm naiveBayes skewness kurtosis", moments: "jarque.test", class: "knn", MASS: "lda qda stepAIC polr",
  caret: "train trainControl createDataPartition confusionMatrix", randomForest: "randomForest varImpPlot", rpart: "rpart prp", "rpart.plot": "rpart.plot",
  party: "ctree", nnet: "nnet multinom", neuralnet: "neuralnet", glmnet: "glmnet cv.glmnet", gbm: "gbm", ROCR: "prediction performance",
  pROC: "roc auc", arules: "apriori inspect itemFrequencyPlot eclat", factoextra: "fviz_cluster fviz_nbclust fviz_dend fviz_pca_ind", cluster: "clusplot pam agnes daisy silhouette",
  forecast: "forecast auto.arima ets checkresiduals", tseries: "adf.test", zoo: "rollmean", tm: "Corpus VCorpus tm_map TermDocumentMatrix DocumentTermMatrix stopwords", wordcloud: "wordcloud",
  RColorBrewer: "brewer.pal", corrplot: "corrplot", gridExtra: "grid.arrange", plotrix: "pie3D", psych: "describe", igraph: "graph_from_data_frame make_graph graph",
  car: "vif leveneTest", Hmisc: "rcorr", lmtest: "bptest dwtest", nortest: "ad.test lillie.test", survival: "Surv survfit coxph", lpSolve: "lp", jsonlite: "fromJSON toJSON",
};

async function rHints(files, output, notebook) {
  const hints = [];
  const src = files.filter((f) => /\.r$/i.test(f.name)).map((f) => f.text).join("\n");

  if (/C stack usage|evaluation nested too deeply|infinite recursion|node stack overflow/.test(output)) {
    hints.push("Hint: a function called itself too often. Most often the recursion has no end: check the condition that stops it. " +
               "A browser also allows fewer calls inside each other than R on a PC: about 500.");
  }

  const gone = /there is no package called [‘'"]([\w.]+)[’'"]|package [‘'"]([\w.]+)[’'"] is not part of this lab/.exec(output);
  if (gone) {
    const name = gone[1] || gone[2], list = await rPackages().catch(() => null);
    const near = list && Object.keys(list.packages).find((n) => n.toLowerCase() === name.toLowerCase());
    hints.push(R_INSTEAD[name] ? `Hint: ${name} is ${R_INSTEAD[name]}.`
      : near && near !== name ? `Hint: R tells capital letters from small ones: the package is   library(${near})`
      : near || !list ? `Hint: ${name} could not be loaded${list && !list.far ? " from the lab server" : ""}. Check the network and run again.`
      : list.far ? `Hint: ${name} is not among the R packages for browsers (repo.r-wasm.org), so it cannot be used here.`
      : `Hint: ${name} is not part of this lab. Your teacher can add it on the lab server; then library(${name}) is enough.`);
  }

  const unknown = /could not find function "([^"]+)"/.exec(output);
  if (unknown) {
    const from = Object.keys(R_FUNCTIONS).find((p) => R_FUNCTIONS[p].split(" ").includes(unknown[1]));
    if (from) hints.push(`Hint: ${unknown[1]}${/^\w/.test(unknown[1]) ? "()" : ""} is in the package ${from}. Add   library(${from})   at the top and run again.`);
  }

  const missing = /cannot open (?:compressed )?file '([^']+)'|does not exist: [‘'"]([^’'"]+)[’'"]/.exec(output);
  const file = missing && (missing[1] || missing[2]), abroad = /["'](?:[A-Za-z]:[\\/]|~[\\/]|\\\\|\/(?:home|Users)\/)/.test(src);
  if ((file || /cannot change working directory|'\\U' used without hex digits|is an unrecognized escape/.test(output)) && abroad) {
    const name = file ? file.split(/[\\/]/).pop() : "marks.csv";
    hints.push("Hint: a program in the browser cannot see the folders of this PC. " + (notebook
      ? "Put the file beside the notebook, with the upload button above the file list, " : "Open the file with Open (Ctrl+O), so that it is a tab here, ") +
               `and use its name only, as in   read.csv("${name}")   without setwd().`);
  } else if (file && !file.includes("/") && !files.some((f) => f.name === file)) {
    hints.push(notebook ? `Hint: there is no file ${file} beside the notebook. Add it with the upload button above the file list. Capital letters count.`
      : `Hint: there is no tab called ${file}. Open the file with Open (Ctrl+O), or make one with +. Capital letters count.`);
  }

  if (/maximal number of DLLs reached/.test(output)) {
    hints.push("Hint: R has no room for more packages now. Restart the kernel (Kernel > Restart Kernel) and load only those that you need.");
  }
  return hints;
}

/** The hints for one finished run: lang is the IDE's language, files the program, output what the run printed. */
export async function hintsFor(lang, files, output, notebook = false) {
  if (lang.runner === "python") return pythonHints(files, output);
  if (lang.runner === "r") return rHints(files, output, notebook);
  if (lang.runner === "java") {
    const server = /jdbc:(mysql|mariadb|oracle|postgresql|sqlserver|derby|sqlite|odbc|ucanaccess|hsqldb):/i.exec(files.map((f) => f.text || "").join("\n"));
    if (server && !/No suitable driver/.test(output)) {
      const name = { mysql: "MySQL", mariadb: "MariaDB", oracle: "Oracle", postgresql: "PostgreSQL", sqlserver: "SQL Server", derby: "Derby", sqlite: "SQLite", odbc: "ODBC", ucanaccess: "Access", hsqldb: "HSQLDB" }[server[1].toLowerCase()];
      return [`Note: there is no ${name} server in a browser. The lab's own database (H2) answered in its place, with any user name and password. ` +
              "Its tables stay for your next runs until you reload or close this page, or press Stop."];
    }
    if (/Cannot run program "[^"]*"/.test(output) && /posix_spawn|error: 52|Function not implemented/.test(output)) {
      return ['Hint: Java programs here cannot start other programs (ProcessBuilder, Runtime.exec): the lab runs inside the browser. ' +
              'The "Possible reasons" and "Possible solutions" lines above are written for a desktop JDK; ignore them.'];
    }
    if (/Exception in thread "[^"]*" java\.lang\.StackOverflowError/.test(output)) {
      return ["Hint: a method called itself too often. Most often the recursion has no end: check the condition that stops it. " +
              "A browser also allows fewer calls inside each other than Java on a PC: about 1,000 in full Java, 5,000 in basic mode."];
    }
    return [];
  }
  if (/\[system\("[^\n]*"\) is not available in the browser\]/.test(output)) {
    return ['Hint: only system("cls"), system("clear") and system("pause") work here. A program in the browser cannot start other programs.'];
  }
  return [];
}
