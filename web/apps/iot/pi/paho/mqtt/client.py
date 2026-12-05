"""FoCT Virtual Labs - IoT Lab: paho.mqtt.client (its Client; written for the lab, MIT). Any broker's name means the
lab's broker (the lab has no internet).

    import paho.mqtt.client as mqtt
    c = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
    c.on_message = lambda client, userdata, msg: print(msg.topic, msg.payload.decode())
    c.connect("broker.hivemq.com", 1883); c.subscribe("lab/room3/#"); c.loop_forever()
"""
import enum
import inspect
import _lab
import foct_pi as _js

MQTT_ERR_SUCCESS, MQTT_ERR_NO_CONN = 0, 4
MQTTv31, MQTTv311, MQTTv5 = 3, 4, 5
CONNACK_ACCEPTED = 0


class CallbackAPIVersion(enum.Enum):
    VERSION1 = 1
    VERSION2 = 2


class MQTTMessage:
    def __init__(self, topic, payload, retain=False):
        self.topic = topic
        self.payload = payload.encode("utf-8") if isinstance(payload, str) else payload
        self.qos, self.retain, self.mid = 0, retain, 0

    def __repr__(self):
        return "MQTTMessage(topic=%r, payload=%r)" % (self.topic, self.payload)


class MQTTMessageInfo:
    def __init__(self, mid):
        self.mid, self.rc = mid, MQTT_ERR_SUCCESS

    def wait_for_publish(self, timeout=None):
        return True

    def is_published(self):
        return True


def topic_matches_sub(sub, topic):
    s, t = sub.split("/"), topic.split("/")
    for i, part in enumerate(s):
        if part == "#":
            return True
        if i >= len(t) or (part != "+" and part != t[i]):
            return False
    return len(s) == len(t)


class Client:
    def __init__(self, callback_api_version=None, client_id="", clean_session=None, userdata=None, protocol=MQTTv311, transport="tcp", reconnect_on_failure=True, **kw):
        if isinstance(callback_api_version, str):           # paho 1.x: Client("my-id")
            client_id, callback_api_version = callback_api_version, CallbackAPIVersion.VERSION1
        self._v2 = callback_api_version == CallbackAPIVersion.VERSION2
        self._client_id = client_id
        self._userdata = userdata
        self.on_connect = self.on_message = self.on_disconnect = self.on_subscribe = self.on_publish = self.on_unsubscribe = None
        self._subs = {}
        self._topic_cbs = {}
        self._connected = False
        self._mid = 0
        self._pending = []
        self._looping = False

    def _call(self, fn, *args):
        if not fn:
            return
        try:
            n = len(inspect.signature(fn).parameters)
        except (TypeError, ValueError):
            n = len(args)
        fn(*args[:n])

    def username_pw_set(self, username, password=None):
        pass

    def tls_set(self, *a, **kw):
        pass

    def tls_insecure_set(self, v):
        pass

    def will_set(self, topic, payload=None, qos=0, retain=False):
        pass

    def reconnect_delay_set(self, min_delay=1, max_delay=120):
        pass

    def user_data_set(self, userdata):
        self._userdata = userdata

    def connect(self, host, port=1883, keepalive=60, bind_address="", **kw):
        _js.note('MQTT: %s:%d is the lab\'s broker here (the lab has no internet). Client "%s" connected.' % (host, port, self._client_id))
        self._connected = True
        self._pending.append(("connect", None))
        return MQTT_ERR_SUCCESS

    connect_async = connect

    def reconnect(self):
        self._connected = True
        return MQTT_ERR_SUCCESS

    def disconnect(self, *a, **kw):
        for sid in self._subs.values():
            _js.mqtt_unsubscribe(sid)
        self._subs.clear()
        self._connected = False
        self._pending.append(("disconnect", None))
        return MQTT_ERR_SUCCESS

    def is_connected(self):
        return self._connected

    def subscribe(self, topic, qos=0, **kw):
        topics = [t if isinstance(t, str) else t[0] for t in (topic if isinstance(topic, list) else [topic])]
        if not self._connected:
            return (MQTT_ERR_NO_CONN, None)
        for t in topics:
            if t not in self._subs:
                self._subs[t] = _js.mqtt_subscribe(t)
        self._mid += 1
        self._pending.append(("subscribe", self._mid))
        return (MQTT_ERR_SUCCESS, self._mid)

    def unsubscribe(self, topic, **kw):
        for t in (topic if isinstance(topic, list) else [topic]):
            sid = self._subs.pop(t, None)
            if sid is not None:
                _js.mqtt_unsubscribe(sid)
        self._mid += 1
        return (MQTT_ERR_SUCCESS, self._mid)

    def publish(self, topic, payload=None, qos=0, retain=False, properties=None):
        if not self._connected:
            info = MQTTMessageInfo(0)
            info.rc = MQTT_ERR_NO_CONN
            return info
        if isinstance(payload, (int, float)):
            payload = str(payload)
        elif isinstance(payload, (bytes, bytearray)):
            payload = bytes(payload).decode("utf-8", "replace")
        if not _js.mqtt_publish(str(topic), "" if payload is None else str(payload), bool(retain)):
            raise ValueError("Publish topic cannot contain wildcards.")
        self._mid += 1
        self._pending.append(("publish", self._mid))
        return MQTTMessageInfo(self._mid)

    def message_callback_add(self, sub, callback):
        self._topic_cbs[sub] = callback

    def message_callback_remove(self, sub):
        self._topic_cbs.pop(sub, None)

    def _dispatch(self):
        """Callbacks of this client: connect, then the messages that came for its subscriptions."""
        while self._pending:
            what, mid = self._pending.pop(0)
            if what == "connect":
                if self._v2:
                    self._call(self.on_connect, self, self._userdata, {}, 0, None)
                else:
                    self._call(self.on_connect, self, self._userdata, {}, 0)
            elif what == "subscribe":
                self._call(self.on_subscribe, self, self._userdata, mid, [0], None)
            elif what == "publish":
                self._call(self.on_publish, self, self._userdata, mid, 0, None)
            elif what == "disconnect":
                self._call(self.on_disconnect, self, self._userdata, 0)
        if not self._subs:
            return
        for _ in range(50):
            m = _js.mqtt_next(list(self._subs.values()))
            if m is None:
                break
            topic, payload = str(m[0]), str(m[1])
            msg = MQTTMessage(topic, payload)
            handled = False
            for sub, cb in self._topic_cbs.items():
                if topic_matches_sub(sub, topic):
                    self._call(cb, self, self._userdata, msg)
                    handled = True
            if not handled:
                self._call(self.on_message, self, self._userdata, msg)

    def loop(self, timeout=1.0, max_packets=1):
        self._dispatch()
        _lab.sleep(min(timeout, 0.1))
        self._dispatch()
        return MQTT_ERR_SUCCESS

    def loop_start(self):
        if not self._looping:
            self._looping = True
            _lab._hooks.append(self._dispatch)

    def loop_stop(self, force=False):
        if self._looping:
            self._looping = False
            if self._dispatch in _lab._hooks:
                _lab._hooks.remove(self._dispatch)

    def loop_forever(self, timeout=1.0, max_packets=1, retry_first_connection=False):
        while self._connected:
            self._dispatch()
            _lab.sleep(0.05)
        self._dispatch()
