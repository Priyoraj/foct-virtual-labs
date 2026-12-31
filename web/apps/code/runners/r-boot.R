# FoCT Virtual Labs: runs a program in R (webR) the way Rscript does: one expression after the other, and a value that is
# not assigned is printed. New is that an error names its line. r-worker.js reads this file when R has started: its
# value, at the end, is a list of functions: the one that runs a program, and those of the notebook's R kernel (r-kernel.js).
# The functions called through js() are in r-worker.js.

local({
  js <- function(code) webr::eval_js(code)
  state <- new.env()
  work <- getwd()

  # What a program prints is black; messages, warnings and errors have colours of their own
  say <- function(style, ...) {
    js(sprintf("foctStyle('%s')", style))
    cat(..., sep = "", file = stderr())
    js("foctStyle('')")
  }

  # ---- Packages are on the server, and come when they are needed: R asks find.package() for each
  need <- function(name) {
    is.character(name) && all(vapply(name, function(n) isTRUE(js(sprintf("foctPackage(%s)", dQuote(n, FALSE)))), NA))
  }
  finder <- base::find.package
  body(finder) <- bquote({
    .(need)(package)
    .(body(finder))
  })
  unlockBinding("find.package", baseenv())
  assign("find.package", finder, baseenv())
  lockBinding("find.package", baseenv())

  # ---- Errors and warnings, worded as R does it
  worded <- function(start, call, end, message, most) {
    shown <- deparse(call, nlines = 1L)[1L]
    first <- strsplit(message, "\n", fixed = TRUE)[[1L]][1L]
    long <- isTRUE(most + nchar(shown, "width", TRUE) + nchar(first, "width", TRUE) > 75)
    paste0(start, shown, end, if (long) "\n  " else if (!endsWith(end, " ")) " ", message)
  }

  # At the top of a program there is no function; here there are those of this file
  own <- list(quote(eval(program[[i]], globalenv())), quote(withVisible(eval(program[[i]], globalenv()))),
              quote(parse(main, keep.source = TRUE, encoding = "UTF-8")), quote(show_value(value$value)),
              quote(parse(text = code, keep.source = TRUE, srcfile = srcfilecopy(name, code))))
  call_of <- function(condition) {
    call <- conditionCall(condition)
    for (o in own) if (identical(call, o)) return(NULL)
    call
  }

  # The innermost place in the program's own files, from the calls at the time of the error
  place <- function(calls) {
    for (ref in c(rev(lapply(calls, attr, "srcref")), list(state$statement))) {
      file <- attr(ref, "srcfile")
      if (is.environment(file) && isTRUE(file$filename %in% state$files)) {
        text <- trimws(tryCatch(getSrcLines(file, ref[1L], ref[1L]), error = function(e) ""))
        return(paste0("  at ", file$filename, ", line ", ref[1L], if (nzchar(text)) paste0(":  ", text), "\n"))
      }
    }
  }

  show_error <- function(e, calls) {
    text <- conditionMessage(e)
    call <- call_of(e)
    say("err", if (inherits(e, "rlang_error")) {
      tryCatch(rlang::cnd_message(e, prefix = TRUE), error = function(...) paste0("Error: ", text))
    } else if (is.null(call)) paste0("Error: ", text) else worded("Error in ", call, " : ", text, 14), "\n", place(calls))
  }

  keep_warning <- function(w) {
    if (getOption("warn") != 0) return()
    state$warnings[[length(state$warnings) + 1L]] <- list(call = call_of(w), text = conditionMessage(w))
    tryInvokeRestart("muffleWarning")
  }

  show_warnings <- function() {
    found <- state$warnings
    n <- length(found)
    if (!n) return()
    state$warnings <- list()
    try(assign("last.warning", structure(lapply(found, `[[`, "call"), names = vapply(found, `[[`, "", "text")),
               baseenv()), TRUE)
    if (n > 10) {
      return(say("warn", "There were ", if (n >= 50) "50 or more" else n, " warnings (use warnings() to see ",
                 if (n >= 50) "the first 50)\n" else "them)\n"))
    }
    lines <- vapply(found, function(w) {
      if (is.null(w$call)) w$text else worded("In ", w$call, " :", w$text, if (n > 1) 10 else 6)
    }, "")
    say("warn", "Warning message", if (n > 1) "s", ":\n",
        paste0(if (n > 1) paste0(seq_len(n), ": "), lines, "\n", collapse = ""))
  }

  # ---- What works differently in a browser: these stand before R's own functions of the same names
  lab <- attach(NULL, name = "foct:lab")
  lab$install.packages <- function(pkgs, ...) {
    for (name in pkgs) {
      if (need(name)) message("Package ", sQuote(name), " is part of this lab: library(", name, ") is enough.")
      else warning("package ", sQuote(name), " is not part of this lab", call. = FALSE)
    }
    invisible()
  }
  lab$quit <- lab$q <- function(save = "no", status = 0, runLast = FALSE) {
    stop(structure(class = c("foct_quit", "condition"), list(message = "quit", call = NULL, status = as.integer(status))))
  }
  lab$Sys.sleep <- function(time) {
    js("foctShow()")
    base::Sys.sleep(time)
  }
  lab$View <- function(x, title) invisible(state$show(x))
  lab$windows <- lab$x11 <- lab$X11 <- lab$quartz <- function(...) grDevices::dev.new()
  lab$file.choose <- function(...) {
    stop("a program in the browser cannot open a file window: open the file as a tab here, and use its name", call. = FALSE)
  }
  options(
    device = function(...) {                       # the size in inches; notebooks from elsewhere set these options
      webr::canvas(width = 72 * getOption("repr.plot.width", 7), height = 72 * getOption("repr.plot.height", 5.25),
                   bg = "white", capture = TRUE)
    },
    webr.hook_system = function(command) stop("programs in the browser cannot start other programs", call. = FALSE),
    browser = function(url) message("This would open ", url, " in the browser."),
    pager = function(files, header, title, delete.file) {          # help(): its bold and underlined letters use backspaces
      for (f in files) cat(gsub(".\b", "", readLines(f, warn = FALSE), perl = TRUE), sep = "\n")
      if (delete.file) unlink(files)
    },
    keep.source = TRUE,
    warn = 0                                   # webR sets 1
  )

  # ---- One program
  attached <- search()
  usual <- options()

  # As if R had just been started
  fresh <- function() {
    while (sink.number() > 0) sink()
    if (sink.number("message") != 2) sink(type = "message")
    closeAllConnections()
    grDevices::graphics.off()
    for (name in setdiff(search(), attached)) detach(name, character.only = TRUE, force = TRUE)
    rm(list = ls(globalenv(), all.names = TRUE), envir = globalenv())
    new <- setdiff(names(options()), names(usual))
    options(c(usual, structure(vector("list", length(new)), names = new)))
    RNGkind("default", "default", "default")
    if (exists(".Random.seed", globalenv(), inherits = FALSE)) rm(".Random.seed", envir = globalenv())
    setwd(work)
  }

  print_value <- function(x) if (isS4(x)) methods::show(x) else print(x)

  # Runs the expressions that read() gets, one after the other
  run <- function(read, show_value) {
    state$show <- show_value
    state$warnings <- list()
    state$statement <- NULL
    status <- 0L
    tryCatch(
      withCallingHandlers({
        program <- read()
        lines <- attr(program, "srcref")
        for (i in seq_along(program)) {
          state$statement <- lines[[i]]
          value <- withVisible(eval(program[[i]], globalenv()))
          if (value$visible) show_value(value$value)
          show_warnings()
          if (isTRUE(js("foctShow()"))) stop(structure(class = c("interrupt", "condition"), list(message = "", call = NULL)))
        }
      },
      error = function(e) state$calls <- sys.calls(),       # no more than this: after endless recursion, R is at its limit
      warning = keep_warning,
      message = function(m) {
        if (sink.number("message") != 2) return()
        say("info", conditionMessage(m))
        tryInvokeRestart("muffleMessage")
      }),
      foct_quit = function(e) status <<- e$status,
      interrupt = function(e) status <<- 130L,
      error = function(e) {
        status <<- 1L
        show_warnings()
        show_error(e, state$calls)
      }
    )
    show_warnings()
    while (sink.number() > 0) sink()
    js("foctShow()")
    grDevices::graphics.off()
    webr::canvas_purge()
    status
  }

  # ---- In a notebook
  # A data frame is a table there. Of a long or a wide one, it has the beginning and the end
  show_table <- function(x) {
    some <- function(n, most) if (n > most) c(seq_len(most / 2), seq(n - most / 2 + 1, n)) else seq_len(n)
    escape <- function(s) gsub("<", "&lt;", gsub("&", "&amp;", s, fixed = TRUE), fixed = TRUE)
    rows <- some(nrow(x), 60L)
    shown <- as.data.frame(x)[rows, , drop = FALSE]
    cells <- as.matrix(format(shown, na.encode = FALSE))
    size <- c(nrow(x), ncol(cells))
    columns <- some(size[2L], 20L)
    cells <- cells[, columns, drop = FALSE]
    top <- c("<th></th>", paste0("<th>", escape(colnames(cells)), "</th>"))
    cells <- cbind(paste0("<th>", escape(row.names(shown)), "</th>", recycle0 = TRUE),
                   matrix(paste0("<td>", escape(trimws(cells)), "</td>", recycle0 = TRUE), length(rows)))
    if (length(columns) < size[2L]) {
      cells <- cbind(cells[, 1:11, drop = FALSE], "<td>\u22ef</td>", cells[, 12:21, drop = FALSE])
      top <- append(top, "<th>\u22ef</th>", 11)
    }
    lines <- apply(cells, 1L, paste, collapse = "")
    if (length(rows) < size[1L]) lines <- append(lines, strrep("<td>\u22ee</td>", ncol(cells)), 30)
    whole <- length(rows) == size[1L] && length(columns) == size[2L]
    html <- c("<table class=\"dataframe\">", "<thead><tr>", top, "</tr></thead>", "<tbody>",
              paste0("<tr>", lines, "</tr>", recycle0 = TRUE), "</tbody>", "</table>",
              if (!whole || !length(rows)) sprintf("<p>%d rows \u00d7 %d columns</p>", size[1L], size[2L]))
    text <- utils::capture.output(print(if (whole) x else shown[, some(length(shown), 20L), drop = FALSE]))
    writeLines(enc2utf8(html), "/tmp/foct-table.html", useBytes = TRUE)
    writeLines(enc2utf8(text), "/tmp/foct-table.txt", useBytes = TRUE)
    js("foctTable()")
  }
  show_in_notebook <- function(x) if (is.data.frame(x) && length(x)) show_table(x) else print_value(x)
  quietly <- function(f) function(...) tryCatch(suppressWarnings(f(...)), error = function(e) character())

  list(
    program = function(main, files) {
      fresh()
      state$files <- files
      run(function() parse(main, keep.source = TRUE, encoding = "UTF-8"), print_value)
    },
    # The next cell of a notebook. An error in a function names the cell that has it
    cell = function(code, name) {
      state$files <- c(state$files, name)
      run(function() parse(text = code, keep.source = TRUE, srcfile = srcfilecopy(name, code)), show_in_notebook)
    },
    # What can stand at the cursor, which is after at letters -> where the word begins, and the words
    complete = quietly(function(code, at) {
      before <- strsplit(paste0(substr(code, 1L, at), " "), "\n", fixed = TRUE)[[1L]]
      line <- sub(" $", "", before[length(before)])
      utils <- asNamespace("utils")
      utils$.assignLinebuffer(line)
      utils$.assignEnd(nchar(line))
      start <- utils$.guessTokenFromLine(update = FALSE)$start
      utils$.guessTokenFromLine()
      utils$.completeToken()
      c(at - nchar(line) + start, utils$.retrieveCompletions())
    }),
    # What a name is: a function with its arguments, or the beginning of a value
    describe = quietly(function(name) {
      value <- eval(str2lang(name), globalenv())
      if (!is.function(value)) return(utils::capture.output(utils::str(value)))
      usage <- utils::capture.output(print(args(value)))
      package <- if (is.primitive(value)) "base" else environmentName(topenv(environment(value)))
      c(sub("^function ", name, usage[-length(usage)]), "",
        if (package != "R_GlobalEnv") paste0("From the package ", package, ". Its help page:  ?", name))
    }),
    # Whether the console may run it, or waits for another line
    finished = function(code) {
      tryCatch({
        parse(text = code)
        "complete"
      }, error = function(e) {
        if (grepl("unexpected (end of input|INCOMPLETE_STRING)", conditionMessage(e))) "incomplete" else "invalid"
      })
    }
  )
})
