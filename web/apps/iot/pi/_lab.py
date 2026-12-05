"""FoCT Virtual Labs - IoT Lab: the Raspberry Pi's side of the lab (written for the lab, MIT).

The student's program is real Python 3 (Pyodide). Its GPIO, I2C, SPI and network calls go to the page through
foct_pi (pi.js), which works the circuit's parts. time.sleep() waits without stopping the page, and while the program
waits (or runs a long loop) the lab runs the callbacks of buttons, sensors and MQTT, as the Pi's threads would.

threading works too: each Thread runs on a stack of its own, and the threads take turns whenever one waits (sleep,
input, the network, a lock), as Python's own threads take turns holding the GIL.
"""
import builtins
import sys
import time as _time
import threading as _threading

from pyodide.ffi import run_sync, create_proxy
import foct_pi as _js

_epoch = _time.time()
_timers = []        # [when (board s), fn] run from waits and the tracer
_hooks = []         # fn() run every time the lab looks at events (MQTT clients, web servers)
_watch = {}         # bcm -> [fn(level, t)]
_threads = []       # the program's threads that are still running
_last_yield = [0.0]
_state = {"gen": 0, "current": None}   # the run, and the thread running now (None: the main program)
_ORIGINAL = {}


class Stopped(KeyboardInterrupt):
    """The Stop button (a KeyboardInterrupt, so `except Exception` in a program does not catch it)."""


def now():
    """The board's time in seconds (it follows real time, and jumps where the lab times a pulse exactly)."""
    return _js.now_us() / 1e6


def check():
    """Stop pressed, or a thread of an earlier run: it ends here."""
    t = _state["current"]
    if _js.stopped() or (t is not None and getattr(t, "_lab_gen", -1) != _state["gen"]):
        raise Stopped()


def wait(promise):
    """Wait for a promise of the page: the other threads run meanwhile."""
    me = _state["current"]
    try:
        return run_sync(promise)
    finally:
        _state["current"] = me
        _last_yield[0] = _js.wall()
        check()


def watch(bcm, fn):
    _watch.setdefault(bcm, []).append(fn)
    _js.watch(bcm)


def unwatch(bcm, fn=None):
    if fn is None:
        _watch.pop(bcm, None)
    elif fn in _watch.get(bcm, []):
        _watch[bcm].remove(fn)


def after(delay, fn):
    """fn() after delay seconds of the board's time (repeating tasks schedule themselves again)."""
    item = [now() + delay, fn]
    _timers.append(item)
    return item


def cancel(item):
    if item in _timers:
        _timers.remove(item)


_busy = [False]


def _call(fn, *args):
    """A callback, as a Pi's background thread runs it: an error in it is printed, and the program goes on."""
    try:
        fn(*args)
    except Stopped:
        raise
    except Exception as e:
        import traceback
        sys.stderr.write("Exception in thread Thread-1 (callback):\n")
        traceback.print_exception(type(e), e, e.__traceback__.tb_next)    # (from the library's call on)


def run_events():
    """Pin edges, timers and the hooks: what the Pi's background threads do."""
    if _busy[0]:
        return
    _busy[0] = True
    try:
        evs = _js.events()
        if evs:
            for bcm, level, t in evs.to_py():
                for fn in list(_watch.get(bcm, [])):
                    _call(fn, level, t)
        if _timers:
            t = now()
            for item in sorted([x for x in _timers if x[0] <= t], key=lambda x: x[0]):
                if item in _timers:
                    _timers.remove(item)
                    _call(item[1])
        for hook in list(_hooks):
            _call(hook)
    finally:
        _busy[0] = False


def sleep(seconds=0):
    """time.sleep: waits on the board's clock, running callbacks meanwhile."""
    try:
        seconds = float(seconds)
    except (TypeError, ValueError):
        raise TypeError("sleep() takes a number of seconds")
    if seconds < 0:
        raise ValueError("sleep length must be non-negative")
    end = now() + seconds
    while True:
        check()
        run_events()
        left = end - now()
        if left <= 0:
            break
        if left < 0.002 and not _timers and not _threads:
            _js.delay_us(left * 1e6)          # a short wait, timed exactly
            break
        wait(_js.pause(min(left, 0.02)))


def pause():
    """signal.pause(): wait for callbacks for ever (until Stop)."""
    while True:
        sleep(0.05)


def lab_input(prompt=""):
    """input(): the line typed in the Serial Monitor."""
    if prompt:
        sys.stdout.write(str(prompt))
        sys.stdout.flush()
    while True:
        check()
        run_events()
        line = _js.line()
        if line is not None:
            return str(line)
        wait(_js.pause(0.05))


def _tracer(frame, event, arg):
    """Every 2000 lines: Stop, the callbacks, and a moment for the page (a loop that never sleeps stays responsive)."""
    if event == "line":
        _tracer.n += 1
        if _tracer.n >= 2000:
            _tracer.n = 0
            check()
            if _js.wall() - _last_yield[0] > 40:
                run_events()
                wait(_js.pause(0))
    return _tracer


_tracer.n = 0


# ---------------------------------------------------------------------------------------------- threading
def _thread_start(self):
    if getattr(self, "_lab_started", False):
        raise RuntimeError("threads can only be started once")
    self._lab_started = True
    self._lab_alive = True
    self._lab_gen = _state["gen"]
    _threads.append(self)

    def body():
        _state["current"] = self
        try:
            check()
            self.run()
        except (Stopped, SystemExit):
            pass
        except BaseException:
            import traceback
            sys.stderr.write("Exception in thread %s:\n" % self.name)
            traceback.print_exc()
        finally:
            self._lab_alive = False
            if self in _threads:
                _threads.remove(self)
    _js.spawn(create_proxy(body))


def _thread_is_alive(self):
    return self is _threading.main_thread() or getattr(self, "_lab_alive", False)


def _thread_join(self, timeout=None):
    if not getattr(self, "_lab_started", False):
        raise RuntimeError("cannot join thread before it is started")
    if self is _state["current"]:
        raise RuntimeError("cannot join current thread")
    end = None if timeout is None else now() + timeout
    while self._lab_alive:
        if end is not None and now() >= end:
            return
        sleep(0.01)


def _event_wait(self, timeout=None):
    end = None if timeout is None else now() + max(0.0, float(timeout))
    while not self.is_set():
        if end is not None and now() >= end:
            return False
        sleep(0.005)
    return True


class Lock:
    """threading.Lock for the lab's threads: a thread that waits for it lets the others run."""
    def __init__(self):
        self._held = False

    def acquire(self, blocking=True, timeout=-1):
        if not self._held:
            self._held = True
            return True
        if not blocking:
            return False
        end = None if timeout is None or timeout < 0 else now() + timeout
        while self._held:
            if end is not None and now() >= end:
                return False
            sleep(0.002)
        self._held = True
        return True

    def release(self):
        if not self._held:
            raise RuntimeError("release unlocked lock")
        self._held = False

    def locked(self):
        return self._held

    def _at_fork_reinit(self):
        self._held = False

    def __enter__(self):
        return self.acquire()

    def __exit__(self, *exc):
        self.release()

    acquire_lock, release_lock, locked_lock = acquire, release, locked


def _cond_wait(self, timeout=None):
    if not self._is_owned():
        raise RuntimeError("cannot wait on un-acquired lock")
    waiter = Lock()
    waiter.acquire()
    self._waiters.append(waiter)
    saved = self._release_save()
    got = False
    try:
        got = waiter.acquire(True, -1 if timeout is None else timeout)
        return got
    finally:
        self._acquire_restore(saved)
        if not got:
            try:
                self._waiters.remove(waiter)
            except ValueError:
                pass


def _current_thread():
    return _state["current"] or _ORIGINAL[(_threading, "current_thread")]()


def _enumerate():
    return [_threading.main_thread()] + list(_threads)


def _patch_threading(on):
    T = _threading
    names = {(T.Thread, "start"): _thread_start, (T.Thread, "is_alive"): _thread_is_alive, (T.Thread, "join"): _thread_join,
             (T.Event, "wait"): _event_wait, (T.Condition, "wait"): _cond_wait, (T, "Lock"): Lock,
             (T, "current_thread"): _current_thread, (T, "enumerate"): _enumerate, (T, "active_count"): lambda: 1 + len(_threads)}
    for (owner, name), fn in names.items():
        if on:
            _ORIGINAL.setdefault((owner, name), getattr(owner, name))
            setattr(owner, name, fn)
        elif (owner, name) in _ORIGINAL:
            setattr(owner, name, _ORIGINAL[(owner, name)])


# ---------------------------------------------------------------------------------------------- the run
_OURS = ("RPi", "gpiozero", "smbus", "smbus2", "spidev", "board", "adafruit_dht", "Adafruit_DHT", "requests", "paho", "flask", "RPLCD", "picamera",
         "mpu6050", "Adafruit_BMP", "mfrc522", "_lab")


def _settle(seconds):
    """After the program: its threads stop at their next wait (they belong to an earlier run now)."""
    end = _js.wall() + seconds * 1000
    while _threads and _js.wall() < end:
        run_sync(_js.tick(5))
        _state["current"] = None


def run(path):
    """Run the student's file as __main__ (python3 /home/pi/main.py)."""
    import importlib
    import signal
    home = path.rsplit("/", 1)[0] + "/"
    for m in [m for m in sys.modules if m.split(".")[0] in _OURS and m != "_lab"]:
        del sys.modules[m]                     # each run starts with fresh devices
    for m in [m for m, mod in list(sys.modules.items()) if str(getattr(mod, "__file__", "") or "").startswith(home)]:
        del sys.modules[m]                     # and the student's own modules as the tabs now have them
    importlib.invalidate_caches()
    _state["gen"] += 1
    _state["current"] = None
    _timers.clear()
    _hooks.clear()
    _watch.clear()
    _threads.clear()
    saved = (_time.sleep, _time.time, _time.monotonic, _time.perf_counter, signal.pause, builtins.input)
    _time.sleep = sleep
    _time.time = lambda: _epoch + now()
    _time.monotonic = now
    _time.perf_counter = now
    signal.pause = pause
    builtins.input = lab_input
    _patch_threading(True)
    with open(path, encoding="utf-8") as f:
        code = compile(f.read(), path, "exec")
    g = {"__name__": "__main__", "__file__": path, "__builtins__": builtins}
    sys.argv = [path]
    _last_yield[0] = _js.wall()
    sys.settrace(_tracer)
    # Stop is a KeyboardInterrupt in the program (its `except KeyboardInterrupt:` clean-up runs), but it ends here:
    # asyncio would pass a KeyboardInterrupt or SystemExit on to the page's event loop.
    try:
        exec(code, g)
        sleep(0.05)                           # let the last callbacks and output through
        while any(not t.daemon for t in _threads):
            sleep(0.02)                       # Python waits for the threads that are not daemon threads
        return "ended"
    except Stopped:
        return "stopped"
    except SystemExit as e:                  # sys.exit(), exit(), quit()
        if isinstance(e.code, str):
            sys.stderr.write(e.code + "\n")
        elif e.code not in (None, 0):
            print("[the program exited with status %s]" % e.code)
        return "exit"
    except KeyboardInterrupt:
        return "stopped"
    finally:
        _state["gen"] += 1                    # the threads still running stop at their next wait
        _settle(2)
        sys.settrace(None)
        try:
            sys.stdout.flush()
            sys.stderr.flush()
        except Exception:
            pass
        _time.sleep, _time.time, _time.monotonic, _time.perf_counter, signal.pause, builtins.input = saved
        _patch_threading(False)
        for name, fn in (("RPi.GPIO", "_release_all"), ("gpiozero", "_close_all")):
            mod = sys.modules.get(name)          # gpiozero closes its devices as Python exits (their pins: inputs)
            if mod is not None and hasattr(mod, fn):
                try:
                    getattr(mod, fn)()
                except Exception:
                    pass
