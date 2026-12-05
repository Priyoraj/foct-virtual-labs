"""FoCT Virtual Labs - IoT Lab: RPi.GPIO for the lab's Raspberry Pi (its functions; written for the lab, MIT).

    import RPi.GPIO as GPIO
    GPIO.setmode(GPIO.BCM); GPIO.setup(17, GPIO.OUT); GPIO.output(17, GPIO.HIGH)

BCM numbers are the GPIO numbers; BOARD numbers are the header's pin numbers (pin 11 is GPIO17).
"""
import _lab
import foct_pi as _js

VERSION = "0.7.1 (FoCT lab)"
RPI_INFO = {"P1_REVISION": 3, "REVISION": "c03114", "TYPE": "Pi 4 Model B", "MANUFACTURER": "Sony", "PROCESSOR": "BCM2711", "RAM": "4G"}
RPI_REVISION = 3
HIGH, LOW = 1, 0
OUT, IN = 0, 1
BCM, BOARD = 11, 10
PUD_OFF, PUD_DOWN, PUD_UP = 20, 21, 22
RISING, FALLING, BOTH = 31, 32, 33
HARD_PWM, SERIAL, I2C, SPI, UNKNOWN = 43, 40, 42, 41, -1

# header pin -> BCM
_BOARD = {3: 2, 5: 3, 7: 4, 8: 14, 10: 15, 11: 17, 12: 18, 13: 27, 15: 22, 16: 23, 18: 24, 19: 10, 21: 9, 22: 25, 23: 11, 24: 8,
          26: 7, 27: 0, 28: 1, 29: 5, 31: 6, 32: 12, 33: 13, 35: 19, 36: 16, 37: 26, 38: 20, 40: 21}
_mode = [None]
_used = {}
_warn = [True]
_detect = {}       # bcm -> {"edge", "callbacks", "bounce", "last", "flag"}


def setwarnings(flag):
    _warn[0] = bool(flag)


def setmode(mode):
    if mode not in (BCM, BOARD):
        raise ValueError("An invalid mode was passed to setmode(): use GPIO.BCM or GPIO.BOARD")
    if _mode[0] is not None and _mode[0] != mode:
        raise ValueError("A different mode has already been set!")
    _mode[0] = mode


def getmode():
    return _mode[0]


def _bcm(channel):
    if _mode[0] is None:
        raise RuntimeError("Please set pin numbering mode using GPIO.setmode(GPIO.BOARD) or GPIO.setmode(GPIO.BCM)")
    try:
        c = int(channel)
    except (TypeError, ValueError):
        raise ValueError("The channel sent is invalid on a Raspberry Pi")
    if _mode[0] == BOARD:
        if c not in _BOARD:
            raise ValueError("The channel sent is invalid on a Raspberry Pi (pin %d is not a GPIO pin)" % c)
        return _BOARD[c]
    if not 0 <= c <= 27:
        raise ValueError("The channel sent is invalid on a Raspberry Pi")
    return c


def _many(x):
    return list(x) if isinstance(x, (list, tuple)) else [x]


def setup(channel, direction, pull_up_down=PUD_OFF, initial=-1):
    for ch in _many(channel):
        b = _bcm(ch)
        if direction == OUT:
            if pull_up_down != PUD_OFF:
                raise ValueError("pull_up_down parameter is not valid for outputs")
            if _warn[0] and b in _used and _used[b] != OUT:
                print("RuntimeWarning: This channel is already in use, continuing anyway.  Use GPIO.setwarnings(False) to disable warnings.")
            _js.mode(b, "out")
            if initial != -1:
                _js.write(b, 1 if initial else 0)
        elif direction == IN:
            _js.mode(b, "up" if pull_up_down == PUD_UP else "down" if pull_up_down == PUD_DOWN else "in")
        else:
            raise ValueError("An invalid direction was passed to setup()")
        _used[b] = direction


def output(channel, value):
    chans = _many(channel)
    vals = _many(value) if isinstance(value, (list, tuple)) else [value] * len(chans)
    for ch, v in zip(chans, vals):
        b = _bcm(ch)
        if _used.get(b) != OUT:
            raise RuntimeError("The GPIO channel has not been set up as an OUTPUT")
        _js.write(b, 1 if v else 0)


def input(channel):
    b = _bcm(channel)
    if b not in _used:
        raise RuntimeError("You must setup() the GPIO channel first")
    return _js.read(b)


def gpio_function(channel):
    b = _bcm(channel)
    return _used.get(b, IN)


def _edge_fn(b):
    def on_edge(level, t):
        d = _detect.get(b)
        if not d:
            return
        e = d["edge"]
        if (e == RISING and not level) or (e == FALLING and level):
            return
        if d["bounce"] and t - d["last"] < d["bounce"] / 1000:
            return
        d["last"] = t
        d["flag"] = True
        for cb in list(d["callbacks"]):
            cb(_back(b))
    return on_edge


def _back(b):
    if _mode[0] == BOARD:
        for k, v in _BOARD.items():
            if v == b:
                return k
    return b


def add_event_detect(channel, edge, callback=None, bouncetime=None):
    b = _bcm(channel)
    if b not in _used or _used[b] != IN:
        raise RuntimeError("You must setup() the GPIO channel as an input first")
    if edge not in (RISING, FALLING, BOTH):
        raise ValueError("The edge must be set to RISING, FALLING or BOTH")
    if b in _detect:
        raise RuntimeError("Conflicting edge detection already enabled for this GPIO channel")
    _detect[b] = {"edge": edge, "callbacks": [callback] if callback else [], "bounce": bouncetime or 0, "last": -1e9, "flag": False, "fn": _edge_fn(b)}
    _lab.watch(b, _detect[b]["fn"])


def add_event_callback(channel, callback):
    b = _bcm(channel)
    if b not in _detect:
        raise RuntimeError("Add event detection using add_event_detect first before adding a callback")
    _detect[b]["callbacks"].append(callback)


def remove_event_detect(channel):
    b = _bcm(channel)
    d = _detect.pop(b, None)
    if d:
        _lab.unwatch(b, d["fn"])


def event_detected(channel):
    b = _bcm(channel)
    d = _detect.get(b)
    if d and d["flag"]:
        d["flag"] = False
        return True
    return False


def wait_for_edge(channel, edge, bouncetime=None, timeout=None):
    b = _bcm(channel)
    start = _js.read(b)
    end = None if timeout is None else _lab.now() + timeout / 1000
    while True:
        _lab.check()
        v = _js.read(b)
        if v != start:
            if edge == BOTH or (edge == RISING and v) or (edge == FALLING and not v):
                return channel
            start = v
        if end is not None and _lab.now() >= end:
            return None
        _lab.sleep(0.001)


def cleanup(channel=None):
    chans = list(_used) if channel is None else [_bcm(c) for c in _many(channel)]
    for b in chans:
        remove_event_detect(_back(b)) if b in _detect else None
        _js.pwm(b, 0, 0)
        _js.mode(b, "in")
        _used.pop(b, None)
    if channel is None:
        _mode[0] = None


def _release_all():
    for b in list(_detect):
        d = _detect.pop(b)
        _lab.unwatch(b, d["fn"])


class PWM:
    def __init__(self, channel, frequency):
        self._b = _bcm(channel)
        if _used.get(self._b) != OUT:
            raise RuntimeError("You must setup() the GPIO channel as an output first")
        if frequency <= 0:
            raise ValueError("frequency must be greater than 0.0")
        self._f = float(frequency)
        self._dc = 0.0
        self._on = False

    def start(self, dutycycle):
        if not 0 <= dutycycle <= 100:
            raise ValueError("dutycycle must have a value from 0.0 to 100.0")
        self._dc = float(dutycycle)
        self._on = True
        _js.pwm(self._b, self._f, self._dc / 100)

    def ChangeDutyCycle(self, dutycycle):
        if not 0 <= dutycycle <= 100:
            raise ValueError("dutycycle must have a value from 0.0 to 100.0")
        self._dc = float(dutycycle)
        if self._on:
            _js.pwm(self._b, self._f, self._dc / 100)

    def ChangeFrequency(self, frequency):
        if frequency <= 0:
            raise ValueError("frequency must be greater than 0.0")
        self._f = float(frequency)
        if self._on:
            _js.pwm(self._b, self._f, self._dc / 100)

    def stop(self):
        self._on = False
        _js.pwm(self._b, 0, 0)
