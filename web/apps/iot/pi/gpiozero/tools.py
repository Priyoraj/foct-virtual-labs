"""FoCT Virtual Labs - IoT Lab: gpiozero.tools (its source tools; written for the lab, MIT).

    from gpiozero import LED, Button, PWMLED, MCP3008
    from gpiozero.tools import negated, scaled
    led.source = negated(button)          # on while the button is NOT pressed
    servo.source = scaled(pot, -1, 1)     # a knob turns the servo
"""
import math
import random
from . import Device


def _values(v):
    return v.values if isinstance(v, Device) else v


def negated(values):
    for v in _values(values):
        yield not v


def inverted(values, input_min=0, input_max=1):
    for v in _values(values):
        yield input_min + input_max - v


def scaled(values, output_min, output_max, input_min=0, input_max=1):
    span = input_max - input_min
    for v in _values(values):
        yield output_min + (v - input_min) / span * (output_max - output_min)


def scaled_full(values):
    return scaled(values, -1, 1)


def scaled_half(values):
    return scaled(values, 0, 1, -1, 1)


def clamped(values, output_min=0, output_max=1):
    for v in _values(values):
        yield min(max(v, output_min), output_max)


def absoluted(values):
    for v in _values(values):
        yield abs(v)


def quantized(values, steps, input_min=0, input_max=1):
    span = input_max - input_min
    for v in _values(values):
        yield (int((v - input_min) / span * steps) / steps) * span + input_min


def booleanized(values, min_value, max_value, hysteresis=0):
    state = False
    for v in _values(values):
        if hysteresis:
            if state and not (min_value - hysteresis <= v <= max_value + hysteresis):
                state = False
            elif not state and min_value + hysteresis <= v <= max_value - hysteresis:
                state = True
        else:
            state = min_value <= v <= max_value
        yield state


def all_values(*values):
    for vs in zip(*[_values(v) for v in values]):
        yield all(vs)


def any_values(*values):
    for vs in zip(*[_values(v) for v in values]):
        yield any(vs)


def averaged(*values):
    for vs in zip(*[_values(v) for v in values]):
        yield sum(vs) / len(vs)


def summed(*values):
    for vs in zip(*[_values(v) for v in values]):
        yield sum(vs)


def multiplied(*values):
    for vs in zip(*[_values(v) for v in values]):
        r = 1
        for v in vs:
            r *= v
        yield r


def zip_values(*devices):
    return zip(*[d.values for d in devices])


def queued(values, qsize):
    q = []
    it = iter(_values(values))
    for v in it:
        q.append(v)
        if len(q) >= qsize:
            yield q.pop(0)


def smoothed(values, qsize, average=None):
    q = []
    for v in _values(values):
        q.append(v)
        if len(q) > qsize:
            q.pop(0)
        if len(q) == qsize:
            yield (average or (lambda x: sum(x) / len(x)))(q)


def pre_delayed(values, delay):
    import time
    for v in _values(values):
        time.sleep(delay)
        yield v


def post_delayed(values, delay):
    import time
    for v in _values(values):
        yield v
        time.sleep(delay)


def random_values():
    while True:
        yield random.random()


def sin_values(period=360):
    while True:
        for i in range(period):
            yield math.sin(2 * math.pi * i / period)


def cos_values(period=360):
    while True:
        for i in range(period):
            yield math.cos(2 * math.pi * i / period)


def alternating_values(initial_value=False):
    v = initial_value
    while True:
        yield v
        v = not v


def ramping_values(period=360):
    step = 2 / period
    v = 0.0
    while True:
        for _ in range(period // 2):
            yield v
            v += step
        for _ in range(period // 2):
            yield v
            v -= step
