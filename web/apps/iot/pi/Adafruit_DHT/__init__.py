"""FoCT Virtual Labs - IoT Lab: the older Adafruit_DHT library:  humidity, temperature = Adafruit_DHT.read_retry(Adafruit_DHT.DHT11, 4)"""
import adafruit_dht

DHT11, DHT22, AM2302 = 11, 22, 22


def read(sensor, pin):
    try:
        d = (adafruit_dht.DHT11 if sensor == 11 else adafruit_dht.DHT22)(pin)
        return d.humidity, d.temperature
    except RuntimeError:
        return None, None


def read_retry(sensor, pin, retries=15, delay_seconds=2):
    import time
    for _ in range(retries):
        h, t = read(sensor, pin)
        if h is not None:
            return h, t
        time.sleep(delay_seconds)
    return None, None
