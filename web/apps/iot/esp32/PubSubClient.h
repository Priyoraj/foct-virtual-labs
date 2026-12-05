// FoCT Virtual Labs - IoT Lab: PubSubClient, the usual Arduino MQTT client (its functions; written for the lab, MIT).
// Any broker's name means the lab's broker: the lab has no internet.
#ifndef FOCT_PUBSUBCLIENT_H
#define FOCT_PUBSUBCLIENT_H
#include "Arduino.h"
#include "WiFiClient.h"

#define MQTT_VERSION_3_1_1 4
#define MQTT_MAX_PACKET_SIZE 256
#define MQTT_KEEPALIVE 15
#define MQTT_CONNECTION_TIMEOUT (-4)
#define MQTT_CONNECTION_LOST (-3)
#define MQTT_CONNECT_FAILED (-2)
#define MQTT_DISCONNECTED (-1)
#define MQTT_CONNECTED 0
#define MQTT_CALLBACK_SIGNATURE foct::Func<void(char *, uint8_t *, unsigned int)> callback

class PubSubClient {
 public:
  PubSubClient() {}
  explicit PubSubClient(Client &c) { (void)c; }
  PubSubClient(const char *host, uint16_t port, Client &c) : _port(port) { _host = host; (void)c; }
  PubSubClient &setServer(const char *host, uint16_t port) { _host = host; _port = port; return *this; }
  PubSubClient &setServer(IPAddress ip, uint16_t port) { _host = ip.toString(); _port = port; return *this; }
  PubSubClient &setServer(const String &host, uint16_t port) { _host = host; _port = port; return *this; }
  PubSubClient &setClient(Client &c) { (void)c; return *this; }
  PubSubClient &setCallback(foct::Func<void(char *, uint8_t *, unsigned int)> cb) { _cb = cb; return *this; }
  PubSubClient &setKeepAlive(uint16_t) { return *this; }
  PubSubClient &setSocketTimeout(uint16_t) { return *this; }
  bool setBufferSize(uint16_t n) { _size = n < 32 ? 32 : n; return true; }
  uint16_t getBufferSize() { return _size; }
  bool connect(const char *id) { if (_c >= 0) foct_mqtt_disconnect(_c); _c = foct_mqtt_connect(_host.c_str(), _port, id ? id : ""); _state = _c >= 0 ? MQTT_CONNECTED : MQTT_CONNECT_FAILED; return _c >= 0; }
  bool connect(const char *id, const char *user, const char *pass) { (void)user; (void)pass; return connect(id); }
  bool connect(const char *id, const char *willTopic, uint8_t willQos, bool willRetain, const char *willMessage) { (void)willTopic; (void)willQos; (void)willRetain; (void)willMessage; return connect(id); }
  bool connect(const char *id, const char *user, const char *pass, const char *willTopic, uint8_t willQos, bool willRetain, const char *willMessage, bool clean = true) {
    (void)user; (void)pass; (void)willTopic; (void)willQos; (void)willRetain; (void)willMessage; (void)clean; return connect(id);
  }
  void disconnect() { if (_c >= 0) foct_mqtt_disconnect(_c); _c = -1; _state = MQTT_DISCONNECTED; }
  bool publish(const char *topic, const char *payload) { return publish(topic, (const uint8_t *)payload, payload ? strlen(payload) : 0, false); }
  bool publish(const char *topic, const char *payload, bool retained) { return publish(topic, (const uint8_t *)payload, payload ? strlen(payload) : 0, retained); }
  bool publish(const char *topic, const uint8_t *payload, unsigned int n) { return publish(topic, payload, n, false); }
  bool publish(const char *topic, const uint8_t *payload, unsigned int n, bool retained) { return connected() && foct_mqtt_publish(_c, topic, payload, n, retained); }
  bool publish_P(const char *topic, const char *payload, bool retained) { return publish(topic, payload, retained); }
  bool subscribe(const char *topic, uint8_t qos = 0) { (void)qos; return connected() && foct_mqtt_subscribe(_c, topic); }
  bool unsubscribe(const char *topic) { return connected() && foct_mqtt_unsubscribe(_c, topic); }
  // Messages that came for the subscriptions go to the callback here, one after another
  bool loop() {
    if (!connected()) return false;
    char topic[256];
    uint8_t *payload = (uint8_t *)malloc(_size + 1);
    if (!payload) return true;
    for (int k = 0; k < 20; k++) {
      int n = foct_mqtt_next(_c, topic, sizeof topic, payload, _size);
      if (n < 0) break;
      payload[n] = 0;
      if (_cb) _cb(topic, payload, (unsigned int)n);
    }
    free(payload);
    return true;
  }
  bool connected() { if (_c >= 0 && !foct_mqtt_connected(_c)) { _c = -1; _state = MQTT_CONNECTION_LOST; } return _c >= 0; }
  int state() { return _state; }
 private:
  String _host = "lab";
  uint16_t _port = 1883;
  int _c = -1, _state = MQTT_DISCONNECTED;
  uint16_t _size = MQTT_MAX_PACKET_SIZE;
  foct::Func<void(char *, uint8_t *, unsigned int)> _cb;
};
#endif
