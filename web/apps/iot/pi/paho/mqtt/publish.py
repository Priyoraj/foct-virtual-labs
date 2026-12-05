"""FoCT Virtual Labs - IoT Lab: paho.mqtt.publish.single() and multiple()."""
from . import client as _client


def single(topic, payload=None, qos=0, retain=False, hostname="localhost", port=1883, client_id="", **kw):
    c = _client.Client(_client.CallbackAPIVersion.VERSION2, client_id)
    c.connect(hostname, port)
    c.publish(topic, payload, qos, retain)
    c.disconnect()


def multiple(msgs, hostname="localhost", port=1883, client_id="", **kw):
    c = _client.Client(_client.CallbackAPIVersion.VERSION2, client_id)
    c.connect(hostname, port)
    for m in msgs:
        if isinstance(m, dict):
            c.publish(m["topic"], m.get("payload"), m.get("qos", 0), m.get("retain", False))
        else:
            c.publish(*m)
    c.disconnect()
