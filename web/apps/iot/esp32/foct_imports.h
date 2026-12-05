// FoCT Virtual Labs - IoT Lab: what the lab's ESP32 core asks of the lab (esp32.js). A sketch compiled to WebAssembly
// cannot touch pins or a radio: each of these calls goes to the page, which works the circuit's parts, keeps the board's
// clock, and connects to the lab cloud. delay() and the network calls wait without stopping the page (JSPI).
#pragma once
#include <stdint.h>
#include <stddef.h>

#define FOCT_IMPORT(n) __attribute__((import_module("foct"), import_name(#n)))
#ifdef __cplusplus
extern "C" {
#endif
// pins
FOCT_IMPORT(pin_mode) void foct_pin_mode(int pin, int mode);
FOCT_IMPORT(digital_write) void foct_digital_write(int pin, int v);
FOCT_IMPORT(digital_read) int foct_digital_read(int pin);
FOCT_IMPORT(analog_read) double foct_analog_read(int pin);                 // 0..1 of the supply (3.3 V)
FOCT_IMPORT(pwm) void foct_pwm(int pin, double freq, double duty);         // duty 0..1; freq 0: off
FOCT_IMPORT(touch_read) int foct_touch_read(int pin);
FOCT_IMPORT(pulse_in) unsigned long foct_pulse_in(int pin, int level, unsigned long timeout);
FOCT_IMPORT(attach_isr) void foct_attach_isr(int pin, int mode, int index);  // mode: 1 change, 2 falling, 3 rising
FOCT_IMPORT(detach_isr) void foct_detach_isr(int pin);
// time
FOCT_IMPORT(delay) void foct_delay(unsigned long ms);
FOCT_IMPORT(delay_us) void foct_delay_us(unsigned long us);
FOCT_IMPORT(millis) unsigned long foct_millis(void);
FOCT_IMPORT(micros) unsigned long foct_micros(void);
FOCT_IMPORT(millis_now) unsigned long foct_millis_now(void);                // (these two never wait: for interrupts)
FOCT_IMPORT(delay_us_now) void foct_delay_us_now(unsigned long us);
FOCT_IMPORT(yield) void foct_yield(void);
FOCT_IMPORT(restart) void foct_restart(void);
FOCT_IMPORT(random) uint32_t foct_random(void);
FOCT_IMPORT(note) void foct_note(const char *text);
// serial ports (0: USB, the Serial Monitor)
FOCT_IMPORT(serial_begin) void foct_serial_begin(int port, unsigned long baud);
FOCT_IMPORT(serial_write) void foct_serial_write(int port, const uint8_t *buf, size_t n);
FOCT_IMPORT(serial_available) int foct_serial_available(int port);
FOCT_IMPORT(serial_read) int foct_serial_read(int port, int peek);
// I2C and SPI
FOCT_IMPORT(i2c_write) int foct_i2c_write(int addr, const uint8_t *buf, size_t n);   // 0 ok, 2 no device, 3 data refused
FOCT_IMPORT(i2c_read) int foct_i2c_read(int addr, uint8_t *buf, size_t n);           // bytes read
FOCT_IMPORT(spi_transfer) int foct_spi_transfer(int v);
FOCT_IMPORT(dht_read) int foct_dht_read(int pin, int type, uint8_t *out5);          // 1 ok
FOCT_IMPORT(eeprom) int foct_eeprom(int op, int addr, int v);                      // 0 read 1 write 2 size
// Wi-Fi and the network
FOCT_IMPORT(wifi_begin) void foct_wifi_begin(const char *ssid, const char *pass);
FOCT_IMPORT(wifi_status) int foct_wifi_status(void);
FOCT_IMPORT(wifi_disconnect) void foct_wifi_disconnect(void);
FOCT_IMPORT(wifi_ip) uint32_t foct_wifi_ip(int which);                          // 0 local 1 gateway 2 mask 3 dns 4 AP
FOCT_IMPORT(wifi_rssi) int foct_wifi_rssi(void);
FOCT_IMPORT(wifi_ap) int foct_wifi_ap(const char *ssid, const char *pass);
FOCT_IMPORT(wifi_scan) int foct_wifi_scan(void);
FOCT_IMPORT(wifi_scan_ssid) int foct_wifi_scan_ssid(int i, char *buf, int n);
FOCT_IMPORT(wifi_scan_rssi) int foct_wifi_scan_rssi(int i);
FOCT_IMPORT(wifi_ssid) int foct_wifi_ssid(char *buf, int n);
FOCT_IMPORT(tcp_connect) int foct_tcp_connect(const char *host, int port);          // a socket, or -1
FOCT_IMPORT(tcp_write) int foct_tcp_write(int s, const uint8_t *buf, size_t n);
FOCT_IMPORT(tcp_available) int foct_tcp_available(int s);
FOCT_IMPORT(tcp_read) int foct_tcp_read(int s, uint8_t *buf, size_t n);
FOCT_IMPORT(tcp_peek) int foct_tcp_peek(int s);
FOCT_IMPORT(tcp_connected) int foct_tcp_connected(int s);
FOCT_IMPORT(tcp_stop) void foct_tcp_stop(int s);
FOCT_IMPORT(tcp_listen) void foct_tcp_listen(int port);
FOCT_IMPORT(tcp_unlisten) void foct_tcp_unlisten(int port);
FOCT_IMPORT(tcp_accept) int foct_tcp_accept(int port);
FOCT_IMPORT(http_request) int foct_http_request(const char *method, const char *url, const char *headers, const char *body, size_t len);
FOCT_IMPORT(http_body) int foct_http_body(char *buf, size_t n);
FOCT_IMPORT(mqtt_connect) int foct_mqtt_connect(const char *host, int port, const char *id);
FOCT_IMPORT(mqtt_connected) int foct_mqtt_connected(int c);
FOCT_IMPORT(mqtt_disconnect) void foct_mqtt_disconnect(int c);
FOCT_IMPORT(mqtt_publish) int foct_mqtt_publish(int c, const char *topic, const uint8_t *payload, size_t n, int retain);
FOCT_IMPORT(mqtt_subscribe) int foct_mqtt_subscribe(int c, const char *filter);
FOCT_IMPORT(mqtt_unsubscribe) int foct_mqtt_unsubscribe(int c, const char *filter);
FOCT_IMPORT(mqtt_next) int foct_mqtt_next(int c, char *topic, size_t tn, uint8_t *payload, size_t pn);   // -1 none
#ifdef __cplusplus
}
#endif
