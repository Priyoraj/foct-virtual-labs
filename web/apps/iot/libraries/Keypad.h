// FoCT Virtual Labs - IoT Lab: Keypad, for matrix keypads (4x4, 4x3), written for the lab (MIT). It has the functions
// of the widely used Arduino library of the same name:
//   Keypad keypad = Keypad(makeKeymap(keys), rowPins, colPins, ROWS, COLS);   char k = keypad.getKey();
// How it reads the keys: the row pins are inputs with pull-ups; each column in turn is driven LOW, and a row that
// reads LOW has its key at that column pressed.
#ifndef FOCT_KEYPAD_H
#define FOCT_KEYPAD_H
#include <Arduino.h>

#define makeKeymap(x) ((char *)x)
#define NO_KEY '\0'
typedef char KeypadEvent;
enum KeyState { IDLE, PRESSED, HOLD, RELEASED };

class Keypad {
 public:
  Keypad(char *keymap, byte *rows, byte *cols, byte numRows, byte numCols)
    : _map(keymap), _rowPins(rows), _colPins(cols), _nr(numRows), _nc(numCols), _key(NO_KEY), _state(IDLE),
      _debounce(10), _hold(500), _scanAt(0), _since(0), _listener(0), _changed(false) {}

  char getKey() {
    if (!update()) return NO_KEY;
    return _state == PRESSED ? _key : NO_KEY;
  }
  char waitForKey() {
    char k;
    while ((k = getKey()) == NO_KEY) {}
    return k;
  }
  KeyState getState() { return _state; }
  bool keyStateChanged() { return _changed; }
  bool isPressed(char c) { return _key == c && (_state == PRESSED || _state == HOLD); }
  void setDebounceTime(uint16_t ms) { _debounce = ms < 1 ? 1 : ms; }
  void setHoldTime(uint16_t ms) { _hold = ms; }
  void addEventListener(void (*listener)(char)) { _listener = listener; }
  // Scan the keys now and then; true when the state of the key changed
  bool update() {
    _changed = false;
    if (millis() - _scanAt < _debounce) return false;
    _scanAt = millis();
    char now = scan();
    KeyState was = _state;
    if (now != NO_KEY && (_state == IDLE || _state == RELEASED || now != _key)) { _key = now; set(PRESSED); _since = millis(); }
    else if (now != NO_KEY && _state == PRESSED && millis() - _since > _hold) set(HOLD);
    else if (now == NO_KEY && (_state == PRESSED || _state == HOLD)) set(RELEASED);
    else if (now == NO_KEY && _state == RELEASED) { set(IDLE); _key = NO_KEY; }
    return _state != was;
  }

 private:
  char scan() {
    char found = NO_KEY;
    for (byte r = 0; r < _nr; r++) pinMode(_rowPins[r], INPUT_PULLUP);
    for (byte c = 0; c < _nc; c++) {
      pinMode(_colPins[c], OUTPUT);
      digitalWrite(_colPins[c], LOW);
      for (byte r = 0; r < _nr; r++)
        if (found == NO_KEY && !digitalRead(_rowPins[r])) found = _map[r * _nc + c];
      digitalWrite(_colPins[c], HIGH);
      pinMode(_colPins[c], INPUT);
    }
    return found;
  }
  void set(KeyState s) { _state = s; _changed = true; if (_listener) _listener(_key); }
  char *_map;
  byte *_rowPins, *_colPins, _nr, _nc;
  char _key;
  KeyState _state;
  uint16_t _debounce, _hold;
  unsigned long _scanAt, _since;
  void (*_listener)(char);
  bool _changed;
};
#endif
