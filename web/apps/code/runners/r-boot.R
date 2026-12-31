# FoCT Virtual Labs: runs a program in R (webR) the way Rscript does: one expression after the other, and a value that is
# not assigned is printed. New is that an error names its line. r-worker.js reads this file when R has started: its
# value, at the end, is the function that runs a program. The functions called through js() are in r-worker.js.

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
              quote(parse(main, keep.source = TRUE, encoding = "UTF-8")), quote(print_value(value$value)))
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
  lab$View <- function(x, title) print(x)
  lab$windows <- lab$x11 <- lab$X11 <- lab$quartz <- function(...) grDevices::dev.new()
  lab$file.choose <- function(...) {
    stop("a program in the browser cannot open a file window: open the file as a tab here, and use its name", call. = FALSE)
  }
  options(
    device = function(...) webr::canvas(width = 504, height = 378, bg = "white", capture = TRUE),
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

  function(main, files) {
    fresh()
    state$files <- files
    state$warnings <- list()
    state$statement <- NULL
    status <- 0L
    tryCatch(
      withCallingHandlers({
        program <- parse(main, keep.source = TRUE, encoding = "UTF-8")
        lines <- attr(program, "srcref")
        for (i in seq_along(program)) {
          state$statement <- lines[[i]]
          value <- withVisible(eval(program[[i]], globalenv()))
          if (value$visible) print_value(value$value)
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
})
