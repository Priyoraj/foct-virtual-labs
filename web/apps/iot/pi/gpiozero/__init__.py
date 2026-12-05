"""FoCT Virtual Labs - IoT Lab: gpiozero for the lab's Raspberry Pi (its classes and functions; written for the lab, MIT).

    from gpiozero import LED, Button
    led = LED(17); button = Button(2)
    button.when_pressed = led.on

Pins are BCM (GPIO) numbers, as gpiozero takes them ("GPIO17", "BOARD11" and "J8:11" work too).
"""
import inspect
import math
import _lab
import foct_pi as _js


def _wrap_callback(fn, dev):
    """As gpiozero does: a callback that takes no parameter is called as it is, one that takes one gets the device."""
    if fn is None:
        return lambda: None
    if not callable(fn):
        raise BadEventHandler("value must be None or a callable")
    try:
        sig = inspect.signature(fn)
    except (TypeError, ValueError):
        return fn                       # a builtin: no parameters
    try:
        sig.bind()
        return fn
    except TypeError:
        pass
    try:
        sig.bind(dev)
        return lambda: fn(dev)
    except TypeError:
        raise BadEventHandler("value must be a callable which accepts up to one mandatory parameter")

__version__ = "2.0.1 (FoCT lab)"
_BOARD = {3: 2, 5: 3, 7: 4, 8: 14, 10: 15, 11: 17, 12: 18, 13: 27, 15: 22, 16: 23, 18: 24, 19: 10, 21: 9, 22: 25, 23: 11, 24: 8,
          26: 7, 27: 0, 28: 1, 29: 5, 31: 6, 32: 12, 33: 13, 35: 19, 36: 16, 37: 26, 38: 20, 40: 21}
_taken = {}


class GPIOZeroError(Exception):
    pass


class BadPinFactory(GPIOZeroError):
    pass


class GPIOPinInUse(GPIOZeroError):
    pass


class PinInvalidPin(GPIOZeroError):
    pass


class DeviceClosed(GPIOZeroError):
    pass


class BadEventHandler(GPIOZeroError, ValueError):
    pass


def _pin(p):
    if isinstance(p, int):
        n = p
    else:
        s = str(p).upper().replace("J8:", "BOARD")
        if s.startswith("GPIO"):
            n = int(s[4:])
        elif s.startswith("BCM"):
            n = int(s[3:])
        elif s.startswith("BOARD"):
            k = int(s[5:])
            if k not in _BOARD:
                raise PinInvalidPin("BOARD%d is not a GPIO pin" % k)
            n = _BOARD[k]
        else:
            n = int(s)
    if not 0 <= n <= 27:
        raise PinInvalidPin("%r is not a valid pin" % p)
    return n


def _close_all():
    """As gpiozero does when Python exits: every device closed, and its pin an input again."""
    for n, dev in list(_taken.items()):
        try:
            dev.close()
        except Exception:
            pass
        try:
            _js.pwm(n, 0, 0)
            _js.mode(n, "in")
        except Exception:
            pass
    _taken.clear()


class Pin:
    def __init__(self, n):
        self.number = n

    def __repr__(self):
        return "GPIO%d" % self.number


class Device:
    def __init__(self):
        self._closed = False
        self._source = None
        self._source_timer = None
        self.source_delay = 0.01

    @property
    def values(self):
        """The device's value, again and again (for another device's source)."""
        while not self._closed:
            yield self.value

    @property
    def source(self):
        return self._source

    @source.setter
    def source(self, value):
        """led.source = button: the value follows the source's values (every source_delay seconds)."""
        if self._source_timer:
            _lab.cancel(self._source_timer)
            self._source_timer = None
        self._source = value
        if value is None:
            return
        it = iter(value.values if isinstance(value, Device) else value)

        def step():
            self._source_timer = None
            if self._closed:
                return
            try:
                v = next(it)
            except StopIteration:
                return
            self.value = v
            self._source_timer = _lab.after(self.source_delay, step)
        step()

    def close(self):
        if self._source_timer:
            _lab.cancel(self._source_timer)
            self._source_timer = None
        self._closed = True

    @property
    def closed(self):
        return self._closed

    def __enter__(self):
        return self

    def __exit__(self, *a):
        self.close()


class GPIODevice(Device):
    def __init__(self, pin=None):
        super().__init__()
        if pin is None:
            raise GPIOZeroError("No pin given")
        n = _pin(pin)
        if n in _taken and not _taken[n].closed:
            raise GPIOPinInUse("pin GPIO%d is already in use by %r" % (n, _taken[n]))
        _taken[n] = self
        self._n = n
        self.pin = Pin(n)

    def close(self):
        if not self._closed and _taken.get(self._n) is self:
            del _taken[self._n]
        super().close()

    def __repr__(self):
        return "<gpiozero.%s object on pin GPIO%d, is_active=%s>" % (type(self).__name__, self._n, getattr(self, "is_active", "?"))


# ---------------------------------------------------------------------------------------------- outputs
class OutputDevice(GPIODevice):
    def __init__(self, pin=None, active_high=True, initial_value=False, pin_factory=None):
        super().__init__(pin)
        self.active_high = active_high
        self._value = 0
        self._blink = None
        _js.mode(self._n, "out")
        self._set(1 if initial_value else 0)

    def _set(self, v):
        self._value = v
        _js.write(self._n, (1 if v else 0) if self.active_high else (0 if v else 1))

    def _stop_blink(self):
        if self._blink:
            _lab.cancel(self._blink)
            self._blink = None

    def on(self):
        self._stop_blink()
        self._set(1)

    def off(self):
        self._stop_blink()
        self._set(0)

    def toggle(self):
        self._stop_blink()
        self._set(0 if self._value else 1)

    @property
    def value(self):
        return self._value

    @value.setter
    def value(self, v):
        self._stop_blink()
        self._set(1 if v else 0)

    @property
    def is_active(self):
        return bool(self._value)

    is_lit = is_active

    def blink(self, on_time=1, off_time=1, n=None, background=True):
        self._stop_blink()
        state = {"left": n}

        def step(on):
            if state["left"] is not None and not on:
                state["left"] -= 1
            self._set(1 if on else 0)
            if state["left"] is not None and state["left"] <= 0 and not on:
                self._blink = None
                return
            self._blink = _lab.after(on_time if on else off_time, lambda: step(not on))
        step(True)
        if not background:
            while self._blink:
                _lab.sleep(0.01)

    def close(self):
        self._stop_blink()
        if not self._closed:
            _js.mode(self._n, "in")
        super().close()


class DigitalOutputDevice(OutputDevice):
    pass


class LED(DigitalOutputDevice):
    pass


class Buzzer(DigitalOutputDevice):
    def beep(self, on_time=1, off_time=1, n=None, background=True):
        self.blink(on_time, off_time, n, background)


class PWMOutputDevice(OutputDevice):
    def __init__(self, pin=None, active_high=True, initial_value=0, frequency=100, pin_factory=None):
        self.frequency = frequency
        super().__init__(pin, active_high, False)
        self._set(initial_value)

    def _set(self, v):
        v = max(0.0, min(1.0, float(v)))
        self._value = v
        duty = v if self.active_high else 1 - v
        if duty <= 0:
            _js.pwm(self._n, 0, 0)
            _js.write(self._n, 0)
        elif duty >= 1:
            _js.pwm(self._n, 0, 0)
            _js.write(self._n, 1)
        else:
            _js.pwm(self._n, self.frequency, duty)

    @property
    def value(self):
        return self._value

    @value.setter
    def value(self, v):
        self._stop_blink()
        self._set(v)

    @property
    def is_active(self):
        return self._value > 0

    def pulse(self, fade_in_time=1, fade_out_time=1, n=None, background=True):
        self._stop_blink()
        start = _lab.now()
        period = fade_in_time + fade_out_time
        state = {"left": n}

        def step():
            t = (_lab.now() - start) % period if period else 0
            self._set(t / fade_in_time if t < fade_in_time else 1 - (t - fade_in_time) / max(fade_out_time, 1e-6))
            if state["left"] is not None and _lab.now() - start >= state["left"] * period:
                self._set(0)
                self._blink = None
                return
            self._blink = _lab.after(0.02, step)
        step()
        if not background:
            while self._blink:
                _lab.sleep(0.01)


class PWMLED(PWMOutputDevice):
    pass


class RGBLED(Device):
    def __init__(self, red=None, green=None, blue=None, active_high=True, initial_value=(0, 0, 0), pwm=True, pin_factory=None):
        super().__init__()
        cls = PWMOutputDevice if pwm else DigitalOutputDevice
        self.red, self.green, self.blue = cls(red, active_high), cls(green, active_high), cls(blue, active_high)
        self.color = initial_value

    @property
    def color(self):
        return (self.red.value, self.green.value, self.blue.value)

    @color.setter
    def color(self, c):
        r, g, b = c
        self.red.value, self.green.value, self.blue.value = r, g, b

    value = color

    def on(self):
        self.color = (1, 1, 1)

    def off(self):
        self.color = (0, 0, 0)

    def toggle(self):
        self.color = tuple(1 - x for x in self.color)

    @property
    def is_active(self):
        return any(self.color)

    def close(self):
        for d in (self.red, self.green, self.blue):
            d.close()
        super().close()


class Motor(Device):
    def __init__(self, forward=None, backward=None, enable=None, pwm=True, pin_factory=None):
        super().__init__()
        cls = PWMOutputDevice if pwm else DigitalOutputDevice
        self.forward_device, self.backward_device = cls(forward), cls(backward)
        self.enable_device = DigitalOutputDevice(enable, initial_value=True) if enable is not None else None
        self._v = 0

    def forward(self, speed=1):
        self.backward_device.value = 0
        self.forward_device.value = speed
        self._v = speed

    def backward(self, speed=1):
        self.forward_device.value = 0
        self.backward_device.value = speed
        self._v = -speed

    def stop(self):
        self.forward_device.value = 0
        self.backward_device.value = 0
        self._v = 0

    def reverse(self):
        self.value = -self._v

    @property
    def value(self):
        return self._v

    @value.setter
    def value(self, v):
        if v > 0:
            self.forward(v)
        elif v < 0:
            self.backward(-v)
        else:
            self.stop()

    @property
    def is_active(self):
        return self._v != 0

    def close(self):
        for d in (self.forward_device, self.backward_device, self.enable_device):
            if d is not None:
                d.close()
        super().close()


class LEDBoard(Device):
    """LEDs together: LEDBoard(5, 6, 13), or with names, LEDBoard(red=2, green=3)."""
    def __init__(self, *pins, pwm=False, active_high=True, initial_value=False, pin_factory=None, **named):
        super().__init__()
        cls = PWMLED if pwm else LED
        self._leds = []
        for pin in pins:
            self._leds.append(pin if isinstance(pin, Device) else cls(pin, active_high))
        self._names = []
        for name, pin in named.items():
            d = pin if isinstance(pin, Device) else cls(pin, active_high)
            setattr(self, name, d)
            self._names.append(name)
            self._leds.append(d)
        self._blinker = None
        if initial_value:
            self.on()

    leds = property(lambda s: tuple(s._leds))
    namedtuple = property(lambda s: tuple(s._leds))

    def __len__(self):
        return len(self._leds)

    def __getitem__(self, i):
        return self._leds[i]

    def __iter__(self):
        return iter(self._leds)

    def _pick(self, idx):
        return [self._leds[i] for i in idx] if idx else self._leds

    def _stop(self):
        if self._blinker:
            _lab.cancel(self._blinker)
            self._blinker = None

    def on(self, *idx):
        self._stop()
        for d in self._pick(idx):
            d.on()

    def off(self, *idx):
        self._stop()
        for d in self._pick(idx):
            d.off()

    def toggle(self, *idx):
        self._stop()
        for d in self._pick(idx):
            d.toggle()

    @property
    def value(self):
        return tuple(d.value for d in self._leds)

    @value.setter
    def value(self, v):
        self._stop()
        for d, x in zip(self._leds, v):
            d.value = x

    @property
    def is_active(self):
        return any(d.value for d in self._leds)

    is_lit = is_active

    def blink(self, on_time=1, off_time=1, n=None, background=True):
        self._stop()
        state = {"left": n}

        def step(on):
            if state["left"] is not None and not on:
                state["left"] -= 1
            for d in self._leds:
                d._set(1 if on else 0)
            if state["left"] is not None and state["left"] <= 0 and not on:
                self._blinker = None
                return
            self._blinker = _lab.after(on_time if on else off_time, lambda: step(not on))
        step(True)
        if not background:
            while self._blinker:
                _lab.sleep(0.01)

    def close(self):
        self._stop()
        for d in self._leds:
            d.close()
        super().close()


class TrafficLights(LEDBoard):
    def __init__(self, red=None, amber=None, green=None, pwm=False, initial_value=False, yellow=None, pin_factory=None):
        amber = amber if amber is not None else yellow
        super().__init__(pwm=pwm, initial_value=initial_value, red=red, amber=amber, green=green)
        self.yellow = self.amber


class LEDBarGraph(LEDBoard):
    """value 0 to 1 lights that part of the LEDs (from the other end for -1 to 0)."""
    def __init__(self, *pins, pwm=False, active_high=True, initial_value=0, pin_factory=None):
        super().__init__(*pins, pwm=pwm, active_high=active_high)
        self._pwm = pwm
        self._bar = 0
        self.value = initial_value

    @property
    def value(self):
        return self._bar

    @value.setter
    def value(self, v):
        self._stop()
        v = max(-1.0, min(1.0, float(v)))
        self._bar = v
        leds = self._leds if v >= 0 else self._leds[::-1]
        lit = abs(v) * len(leds)
        for i, d in enumerate(leds):
            part = max(0.0, min(1.0, lit - i))
            d.value = part if self._pwm else (1 if part >= 1 or (part > 0 and lit - i >= 0.5) else 0)

    @property
    def lit_count(self):
        return int(round(self._bar * len(self._leds)))


class Robot(Device):
    """Two motors: Robot(left=(4, 14), right=(17, 18)), or left=Motor(...), right=Motor(...)."""
    def __init__(self, left=None, right=None, pwm=True, pin_factory=None):
        super().__init__()
        self.left_motor = left if isinstance(left, Device) else Motor(*left, pwm=pwm)
        self.right_motor = right if isinstance(right, Device) else Motor(*right, pwm=pwm)

    def forward(self, speed=1, curve_left=0, curve_right=0):
        self.left_motor.forward(speed * (1 - curve_left))
        self.right_motor.forward(speed * (1 - curve_right))

    def backward(self, speed=1, curve_left=0, curve_right=0):
        self.left_motor.backward(speed * (1 - curve_left))
        self.right_motor.backward(speed * (1 - curve_right))

    def left(self, speed=1):
        self.right_motor.forward(speed)
        self.left_motor.backward(speed)

    def right(self, speed=1):
        self.left_motor.forward(speed)
        self.right_motor.backward(speed)

    def stop(self):
        self.left_motor.stop()
        self.right_motor.stop()

    def reverse(self):
        self.left_motor.reverse()
        self.right_motor.reverse()

    @property
    def value(self):
        return (self.left_motor.value, self.right_motor.value)

    @value.setter
    def value(self, v):
        self.left_motor.value, self.right_motor.value = v

    @property
    def is_active(self):
        return self.left_motor.is_active or self.right_motor.is_active

    def close(self):
        self.left_motor.close()
        self.right_motor.close()
        super().close()


class Servo(Device):
    def __init__(self, pin=None, initial_value=0.0, min_pulse_width=1 / 1000, max_pulse_width=2 / 1000, frame_width=20 / 1000, pin_factory=None):
        super().__init__()
        self._dev = GPIODevice(pin)
        _js.mode(self._dev._n, "out")
        self.min_pulse_width, self.max_pulse_width, self.frame_width = min_pulse_width, max_pulse_width, frame_width
        self.value = initial_value

    @property
    def value(self):
        return self._value

    @value.setter
    def value(self, v):
        self._value = v
        if v is None:
            _js.pwm(self._dev._n, 0, 0)
            return
        v = max(-1.0, min(1.0, float(v)))
        self._value = v
        width = self.min_pulse_width + (v + 1) / 2 * (self.max_pulse_width - self.min_pulse_width)
        _js.pwm(self._dev._n, 1 / self.frame_width, width / self.frame_width)

    @property
    def pulse_width(self):
        return None if self._value is None else self.min_pulse_width + (self._value + 1) / 2 * (self.max_pulse_width - self.min_pulse_width)

    def min(self):
        self.value = -1

    def mid(self):
        self.value = 0

    def max(self):
        self.value = 1

    def detach(self):
        self.value = None

    def close(self):
        self.detach()
        self._dev.close()
        super().close()


class AngularServo(Servo):
    def __init__(self, pin=None, initial_angle=0.0, min_angle=-90, max_angle=90, min_pulse_width=1 / 1000, max_pulse_width=2 / 1000, frame_width=20 / 1000, pin_factory=None):
        self.min_angle, self.max_angle = min_angle, max_angle
        super().__init__(pin, self._v(initial_angle), min_pulse_width, max_pulse_width, frame_width)

    def _v(self, a):
        return None if a is None else (a - self.min_angle) / (self.max_angle - self.min_angle) * 2 - 1

    @property
    def angle(self):
        return None if self._value is None else self.min_angle + (self._value + 1) / 2 * (self.max_angle - self.min_angle)

    @angle.setter
    def angle(self, a):
        self.value = self._v(a)


_NOTES = {"C": -9, "D": -7, "E": -5, "F": -4, "G": -2, "A": 0, "B": 2}


class Tone(float):
    def __new__(cls, value=None, midi=None, note=None, frequency=None):
        if note is None and isinstance(value, str):
            note = value
        if note is not None:
            n = note.upper()
            k = _NOTES[n[0]] + (1 if "#" in n else -1 if "B" in n[1:] else 0)
            octave = int("".join(c for c in n if c.isdigit()) or 4)
            return float.__new__(cls, 440.0 * 2 ** ((k + (octave - 4) * 12) / 12))
        if midi is not None:
            return float.__new__(cls, 440.0 * 2 ** ((midi - 69) / 12))
        return float.__new__(cls, frequency if frequency is not None else value)

    @property
    def frequency(self):
        return float(self)


class TonalBuzzer(Device):
    def __init__(self, pin=None, initial_value=None, mid_tone=Tone("A4"), octaves=1, pin_factory=None):
        super().__init__()
        self._dev = GPIODevice(pin)
        _js.mode(self._dev._n, "out")
        self._tone = None

    def play(self, tone):
        self._tone = Tone(tone) if not isinstance(tone, Tone) else tone
        _js.pwm(self._dev._n, float(self._tone), 0.5)

    def stop(self):
        self._tone = None
        _js.pwm(self._dev._n, 0, 0)

    @property
    def tone(self):
        return self._tone

    @property
    def is_active(self):
        return self._tone is not None

    def close(self):
        self.stop()
        self._dev.close()
        super().close()


# ---------------------------------------------------------------------------------------------- inputs
class InputDevice(GPIODevice):
    def __init__(self, pin=None, pull_up=False, active_state=None, pin_factory=None):
        super().__init__(pin)
        self.pull_up = pull_up
        _js.mode(self._n, "up" if pull_up else "down" if pull_up is False else "in")
        self._active_low = pull_up if active_state is None else not active_state

    @property
    def value(self):
        v = _js.read(self._n)
        return int(not v) if self._active_low else int(v)

    @property
    def is_active(self):
        return bool(self.value)


class DigitalInputDevice(InputDevice):
    def __init__(self, pin=None, pull_up=False, active_state=None, bounce_time=None, pin_factory=None):
        super().__init__(pin, pull_up, active_state)
        self.bounce_time = bounce_time
        self._when = {}
        self._last = -1e9
        self._was = self.is_active
        self._fn = self._edge
        _lab.watch(self._n, self._fn)

    def _edge(self, level, t):
        active = (not level) if self._active_low else bool(level)
        if active == self._was:
            return
        if self.bounce_time and t - self._last < self.bounce_time:
            return
        self._last = t
        self._was = active
        self._changed(active, t)
        fn = self._when.get(active)
        if fn:
            _wrap_callback(fn, self)()

    def _changed(self, active, t):
        pass

    def _wait(self, active, timeout):
        end = None if timeout is None else _lab.now() + timeout
        while self.is_active != active:
            if end is not None and _lab.now() >= end:
                return False
            _lab.sleep(0.005)
        return True

    def wait_for_active(self, timeout=None):
        return self._wait(True, timeout)

    def wait_for_inactive(self, timeout=None):
        return self._wait(False, timeout)

    when_activated = property(lambda s: s._when.get(True), lambda s, f: s._when.__setitem__(True, f))
    when_deactivated = property(lambda s: s._when.get(False), lambda s, f: s._when.__setitem__(False, f))

    def close(self):
        _lab.unwatch(self._n, self._fn)
        super().close()


class Button(DigitalInputDevice):
    def __init__(self, pin=None, pull_up=True, active_state=None, bounce_time=None, hold_time=1, hold_repeat=False, pin_factory=None):
        self.hold_time, self.hold_repeat = hold_time, hold_repeat
        self.when_held = None
        self._since = None
        self._hold = None
        super().__init__(pin, pull_up, active_state, bounce_time)

    def _changed(self, active, t):
        if self._hold:
            _lab.cancel(self._hold)
            self._hold = None
        self._since = t if active else None
        if active:
            self._arm(self.hold_time)

    def _arm(self, delay):
        def held():
            self._hold = None
            if self._since is None or not self.is_active:
                return
            if self.when_held:
                _wrap_callback(self.when_held, self)()
            if self.hold_repeat and self._since is not None:
                self._arm(self.hold_time)
        self._hold = _lab.after(delay, held)

    @property
    def is_held(self):
        return self._since is not None and _lab.now() - self._since >= self.hold_time

    @property
    def held_time(self):
        return None if self._since is None else _lab.now() - self._since

    is_pressed = property(lambda s: s.is_active)
    when_pressed = DigitalInputDevice.when_activated
    when_released = DigitalInputDevice.when_deactivated
    wait_for_press = DigitalInputDevice.wait_for_active
    wait_for_release = DigitalInputDevice.wait_for_inactive


class MotionSensor(DigitalInputDevice):
    def __init__(self, pin=None, pull_up=False, active_state=None, queue_len=1, sample_rate=10, threshold=0.5, partial=False, pin_factory=None):
        super().__init__(pin, pull_up, active_state)

    motion_detected = property(lambda s: s.is_active)
    when_motion = DigitalInputDevice.when_activated
    when_no_motion = DigitalInputDevice.when_deactivated
    wait_for_motion = DigitalInputDevice.wait_for_active
    wait_for_no_motion = DigitalInputDevice.wait_for_inactive


class LineSensor(DigitalInputDevice):
    def __init__(self, pin=None, pull_up=False, active_state=None, queue_len=5, sample_rate=100, threshold=0.5, partial=False, pin_factory=None):
        super().__init__(pin, pull_up, active_state)

    line_detected = property(lambda s: not s.is_active)
    when_line = DigitalInputDevice.when_deactivated
    when_no_line = DigitalInputDevice.when_activated


class LightSensor(InputDevice):
    """An LDR (with its capacitor) on a pin: value is the light, 0 (dark) to 1."""
    def __init__(self, pin=None, queue_len=5, charge_time_limit=0.01, threshold=0.1, partial=False, pin_factory=None):
        super().__init__(pin, False)
        self.threshold = threshold

    @property
    def value(self):
        return max(0.0, min(1.0, _js.voltage(self._n) / 3.3))

    light_detected = property(lambda s: s.value > s.threshold)


class DistanceSensor(Device):
    """An HC-SR04: distance in metres (up to max_distance)."""
    def __init__(self, echo=None, trigger=None, queue_len=9, max_distance=1, threshold_distance=0.3, partial=False, pin_factory=None):
        super().__init__()
        self._echo, self._trig = GPIODevice(echo), GPIODevice(trigger)
        _js.mode(self._echo._n, "in")
        _js.mode(self._trig._n, "out")
        _js.write(self._trig._n, 0)
        self.max_distance = max_distance
        self.threshold_distance = threshold_distance

    @property
    def distance(self):
        _js.write(self._trig._n, 1)
        _js.delay_us(10)
        _js.write(self._trig._n, 0)
        us = _js.pulse_in(self._echo._n, 1, 40000)
        d = us * 343.0 / 2 / 1e6 if us else self.max_distance
        return min(d, self.max_distance)

    @property
    def value(self):
        return self.distance / self.max_distance

    in_range = property(lambda s: s.distance < s.threshold_distance)

    def close(self):
        self._echo.close()
        self._trig.close()
        super().close()


class MCP3008(Device):
    """The MCP3008 on the lab's Pi (SPI0, CE0): value 0 to 1 of 3.3 V, raw_value 0 to 1023."""
    def __init__(self, channel=0, differential=False, max_voltage=3.3, **kw):
        super().__init__()
        if not 0 <= channel <= 7:
            raise GPIOZeroError("channel must be between 0 and 7")
        self.channel, self.max_voltage = channel, max_voltage

    @property
    def raw_value(self):
        return int(round(_js.adc(self.channel) * 1023))

    @property
    def value(self):
        return self.raw_value / 1023

    @property
    def voltage(self):
        return self.value * self.max_voltage


MCP3004 = MCP3208 = MCP3008


class CPUTemperature(Device):
    @property
    def temperature(self):
        return 47.2 + 0.4 * math.sin(_lab.now() / 10)

    value = property(lambda s: s.temperature / 100)
    is_active = property(lambda s: s.temperature > 80)


class LoadAverage(Device):
    load_average = property(lambda s: 0.12)
    value = load_average
