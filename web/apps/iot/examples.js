// FoCT Virtual Labs - IoT Lab: the experiments, each a sketch with its circuit (the parts and the pins they are wired to)
// and what to try while it runs. Written for the lab.
const C = (s, ...v) => String.raw(s, ...v).replace(/^\n/, "");
const P = (type, pins, props = {}) => ({ type, pins, props });

const LIST = [
  // ------------------------------------------------------------------------------------------------ digital output
  {
    id: "blink", group: "Digital output", title: "Blink the Uno's LED", file: "Blink.ino", parts: [],
    aim: "The Uno's own LED, L on pin 13, on for a second and off for a second: pinMode(), digitalWrite() and delay().",
    try: "change 1000 to 200 and press Run again.",
    code: C`
// Blink: the Uno's own LED (L, on pin 13) on for a second, off for a second.

void setup() {
  pinMode(LED_BUILTIN, OUTPUT);     // pin 13 drives the LED
}

void loop() {
  digitalWrite(LED_BUILTIN, HIGH);  // 5 V: on
  delay(1000);                      // wait 1000 ms
  digitalWrite(LED_BUILTIN, LOW);   // 0 V: off
  delay(1000);
}
`,
  },
  {
    id: "led", group: "Digital output", title: "Blink an LED on a pin", file: "LedBlink.ino", parts: [P("led", { a: "D8" })],
    aim: "An LED with a 220 Ω resistor on pin 8, switched on and off from the sketch.",
    try: "wire the LED to another pin (the ⚙ on the part) and change LED to match.",
    code: C`
// An LED on pin 8 (through a 220 ohm resistor to GND) blinks: on half a second, off half a second.
const int LED = 8;

void setup() {
  pinMode(LED, OUTPUT);
}

void loop() {
  digitalWrite(LED, HIGH);   // current flows: the LED lights
  delay(500);
  digitalWrite(LED, LOW);
  delay(500);
}
`,
  },
  {
    id: "traffic", group: "Digital output", title: "Traffic light", file: "TrafficLight.ino",
    parts: [P("led", { a: "D12" }, { color: "red" }), P("led", { a: "D11" }, { color: "yellow" }), P("led", { a: "D10" }, { color: "green" })],
    aim: "Red, yellow and green LEDs in the order of a road's traffic light, with a function that sets all three.",
    try: "add a pedestrian's button that shortens the green.",
    code: C`
// A traffic light: green 5 s, yellow 2 s, red 5 s, red and yellow 1 s, and again.
const int RED = 12, YELLOW = 11, GREEN = 10;

void light(bool red, bool yellow, bool green, unsigned long ms) {
  digitalWrite(RED, red);
  digitalWrite(YELLOW, yellow);
  digitalWrite(GREEN, green);
  delay(ms);
}

void setup() {
  pinMode(RED, OUTPUT);
  pinMode(YELLOW, OUTPUT);
  pinMode(GREEN, OUTPUT);
}

void loop() {
  light(0, 0, 1, 5000);   // go
  light(0, 1, 0, 2000);   // about to stop
  light(1, 0, 0, 5000);   // stop
  light(1, 1, 0, 1000);   // about to go
}
`,
  },
  {
    id: "chaser", group: "Digital output", title: "Running lights", file: "RunningLights.ino",
    parts: ["red", "orange", "yellow", "green", "blue", "white"].map((c, i) => P("led", { a: "D" + (i + 2) }, { color: c })),
    aim: "Six LEDs on pins 2 to 7 light one after another, there and back, using a for loop over the pins.",
    try: "make two lights run at once, from the ends to the middle.",
    code: C`
// Running lights: six LEDs on pins 2 to 7 light one after another, there and back.
const int FIRST = 2, COUNT = 6;
int speed = 80;   // milliseconds a step

void setup() {
  for (int i = 0; i < COUNT; i++) pinMode(FIRST + i, OUTPUT);
}

void loop() {
  for (int i = 0; i < COUNT; i++) show(i);
  for (int i = COUNT - 2; i > 0; i--) show(i);
}

// Light LED number n (0 to 5) alone
void show(int n) {
  for (int i = 0; i < COUNT; i++) digitalWrite(FIRST + i, i == n ? HIGH : LOW);
  delay(speed);
}
`,
  },
  {
    id: "sos", group: "Digital output", title: "SOS in Morse code", file: "MorseSOS.ino", parts: [P("led", { a: "D7" }, { color: "yellow" }), P("buzzer", { s: "D8" })],
    aim: "Dots and dashes on an LED and a buzzer, with Morse code's timing: a dash is three dots, letters three dots apart.",
    try: "send your name: add a table of letters' codes.",
    code: C`
// SOS in Morse code (... --- ...) on an LED and a buzzer. A dot lasts one unit and a dash three; one unit
// between signals, three between letters, seven between words.
const int LED = 7, BUZZER = 8, UNIT = 150;   // ms

void signal(int units) {
  digitalWrite(LED, HIGH);
  tone(BUZZER, 800);
  delay(units * UNIT);
  digitalWrite(LED, LOW);
  noTone(BUZZER);
  delay(UNIT);
}

void letter(const char *code) {
  for (const char *c = code; *c; c++) signal(*c == '.' ? 1 : 3);
  delay(2 * UNIT);           // with the unit after the last signal, three
}

void setup() {
  pinMode(LED, OUTPUT);
}

void loop() {
  letter("...");
  letter("---");
  letter("...");
  delay(4 * UNIT);           // seven units between words
}
`,
  },
  {
    id: "millis", group: "Digital output", title: "Two things at once with millis()", file: "TwoBlinks.ino", parts: [P("led", { a: "D12" }, { color: "red" }), P("led", { a: "D11" }, { color: "blue" })],
    aim: "Two LEDs blinking at their own rates: millis() instead of delay(), so loop() never stops to wait.",
    try: "add a third LED blinking every 1.3 s.",
    code: C`
// Two LEDs blinking at their own rates, with millis() instead of delay(): loop() never waits, so it
// can look after several things at once.
const int LED1 = 12, LED2 = 11;
unsigned long last1 = 0, last2 = 0;
bool on1 = false, on2 = false;

void setup() {
  pinMode(LED1, OUTPUT);
  pinMode(LED2, OUTPUT);
}

void loop() {
  unsigned long now = millis();
  if (now - last1 >= 500) { last1 = now; on1 = !on1; digitalWrite(LED1, on1); }
  if (now - last2 >= 170) { last2 = now; on2 = !on2; digitalWrite(LED2, on2); }
}
`,
  },
  {
    id: "timer1", group: "Digital output", title: "Timer interrupt, from the registers", file: "Timer1Interrupt.ino", parts: [],
    aim: "Timer1 set up through its registers (TCCR1A, TCCR1B, OCR1A, TIMSK1) to interrupt twice a second; the interrupt toggles the LED while loop() prints.",
    try: "work out OCR1A for 10 interrupts a second.",
    code: C`
// Timer1 set up by its registers: an interrupt every half second toggles the LED, and loop() is free.
void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
  noInterrupts();
  TCCR1A = 0;
  TCCR1B = 0;
  TCNT1 = 0;
  OCR1A = 31249;               // 16 MHz / 256 / 2 Hz - 1
  TCCR1B |= (1 << WGM12);      // CTC mode: count up to OCR1A, then from 0 again
  TCCR1B |= (1 << CS12);       // the clock divided by 256
  TIMSK1 |= (1 << OCIE1A);     // interrupt when the count reaches OCR1A
  interrupts();
  Serial.begin(9600);
}

ISR(TIMER1_COMPA_vect) {
  digitalWrite(LED_BUILTIN, !digitalRead(LED_BUILTIN));
}

void loop() {
  Serial.print("millis: ");
  Serial.println(millis());
  delay(1000);
}
`,
  },

  // ------------------------------------------------------------------------------------------------ digital input
  {
    id: "button", group: "Digital input", title: "A button lights an LED", file: "Button.ino", parts: [P("button", { s: "D2" }), P("led", { a: "D13" }, { color: "green" })],
    aim: "Reading a push button with INPUT_PULLUP: the pin reads HIGH, and LOW while the button joins it to GND.",
    try: "press and hold the button (or press Space with the circuit selected).",
    code: C`
// While the button is pressed, the LED is on. The button joins pin 2 to GND; INPUT_PULLUP holds the pin
// HIGH otherwise, so pressed reads LOW.
const int BUTTON = 2, LED = 13;

void setup() {
  pinMode(BUTTON, INPUT_PULLUP);
  pinMode(LED, OUTPUT);
}

void loop() {
  bool pressed = digitalRead(BUTTON) == LOW;
  digitalWrite(LED, pressed ? HIGH : LOW);
}
`,
  },
  {
    id: "toggle", group: "Digital input", title: "Toggle with a button, debounced", file: "ToggleButton.ino", parts: [P("button", { s: "D2" }, { color: "blue" }), P("led", { a: "D9" }, { color: "yellow" })],
    aim: "Each press turns the LED on or off. A press counts once the button has read the same for 30 ms, because its contacts bounce.",
    try: "take out the 30 ms wait and see presses missed or doubled.",
    code: C`
// Each press of the button turns the LED on or off. The button must read the same for 30 ms before
// a change counts: its contacts bounce for a millisecond or so.
const int BUTTON = 2, LED = 9;
bool ledOn = false;
int stable = HIGH, last = HIGH;
unsigned long changedAt = 0;

void setup() {
  pinMode(BUTTON, INPUT_PULLUP);
  pinMode(LED, OUTPUT);
}

void loop() {
  int now = digitalRead(BUTTON);
  if (now != last) { changedAt = millis(); last = now; }   // it moved: wait for it to settle
  if (millis() - changedAt > 30 && now != stable) {
    stable = now;
    if (stable == LOW) {                                     // a new press
      ledOn = !ledOn;
      digitalWrite(LED, ledOn);
    }
  }
}
`,
  },
  {
    id: "count", group: "Digital input", title: "Count presses (and see bouncing)", file: "CountPresses.ino", parts: [P("button", { s: "D2" })],
    aim: "Counting the presses of a button on the Serial Monitor; with DEBOUNCE false, one press counts two or three times.",
    try: "set DEBOUNCE to false, Run, and press the button a few times.",
    code: C`
// Counts the presses of the button and prints the count. Set DEBOUNCE to false to see what the
// contacts' bouncing does: one press can count two or three times.
const int BUTTON = 2;
const bool DEBOUNCE = true;
int count = 0, previous = HIGH;

void setup() {
  pinMode(BUTTON, INPUT_PULLUP);
  Serial.begin(9600);
  Serial.println("Press the button.");
}

void loop() {
  int now = digitalRead(BUTTON);
  if (now != previous) {
    if (now == LOW) {
      count++;
      Serial.print("Presses: ");
      Serial.println(count);
    }
    if (DEBOUNCE) {
      delay(50);                   // the bouncing is over by then: read again
      now = digitalRead(BUTTON);
    }
    previous = now;
  }
}
`,
  },
  {
    id: "interrupt", group: "Digital input", title: "Button on an interrupt", file: "ButtonInterrupt.ino", parts: [P("button", { s: "D2" }, { color: "green" })],
    aim: "attachInterrupt() runs a function the moment pin 2 changes, whatever loop() is doing (here a slow blink): volatile variables, telling a press from the contacts' bounces, and reading the count with interrupts off.",
    try: "press several times within one blink: none is lost.",
    code: C`
// The button on pin 2 interrupts the Uno: the count goes up at the moment of the press, whatever loop()
// is doing (here, a slow blink). The interrupt comes at every change of the pin, the bounces of the
// contacts too, so a change counts only after 20 ms without another.
const int BUTTON = 2;
volatile unsigned int presses = 0;
volatile unsigned long lastChange = 0;
volatile bool down = false;

void changed() {                       // the interrupt's function: keep it short
  unsigned long now = millis();
  if (now - lastChange > 20) {         // not a bounce
    bool low = digitalRead(BUTTON) == LOW;
    if (low && !down) presses++;       // a new press
    down = low;
  }
  lastChange = now;
}

void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
  pinMode(BUTTON, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(BUTTON), changed, CHANGE);
  Serial.begin(9600);
}

void loop() {
  digitalWrite(LED_BUILTIN, HIGH);
  delay(1000);
  digitalWrite(LED_BUILTIN, LOW);
  delay(1000);
  noInterrupts();
  unsigned int n = presses;            // two bytes: read them with interrupts off
  interrupts();
  Serial.print("Presses so far: ");
  Serial.println(n);
}
`,
  },
  {
    id: "switch", group: "Digital input", title: "A switch picks the speed", file: "SwitchSpeed.ino", parts: [P("switch", { s: "D4" })],
    aim: "A slide switch gives HIGH or LOW by itself (no pull-up needed); the sketch blinks fast or slowly by it.",
    try: "slide the switch while it runs.",
    code: C`
// The slide switch picks the speed: at HIGH the LED blinks fast, at LOW slowly.
const int SWITCH = 4;

void setup() {
  pinMode(SWITCH, INPUT);            // the switch itself gives 5 V or GND
  pinMode(LED_BUILTIN, OUTPUT);
}

void loop() {
  int wait = digitalRead(SWITCH) == HIGH ? 100 : 600;
  digitalWrite(LED_BUILTIN, HIGH);
  delay(wait);
  digitalWrite(LED_BUILTIN, LOW);
  delay(wait);
}
`,
  },

  // ------------------------------------------------------------------------------------------------ analog
  {
    id: "pot", group: "Analog input and PWM", title: "Read a potentiometer", file: "ReadKnob.ino", parts: [P("pot", { w: "A0" })],
    aim: "analogRead() turns 0-5 V into 0-1023; the sketch prints the reading and the voltage.",
    try: "open the Serial Plotter and turn the knob.",
    code: C`
// Prints the potentiometer's reading (0-1023) and its voltage. Open the Serial Plotter to see them
// as a graph while you turn the knob.
void setup() {
  Serial.begin(9600);
}

void loop() {
  int raw = analogRead(A0);
  float volts = raw * 5.0 / 1023;
  Serial.print("reading:");
  Serial.print(raw);
  Serial.print(" volts:");
  Serial.println(volts, 2);
  delay(100);
}
`,
  },
  {
    id: "fade", group: "Analog input and PWM", title: "Fade an LED (PWM)", file: "Fade.ino", parts: [P("led", { a: "D9" }, { color: "blue" })],
    aim: "analogWrite() switches pin 9 on and off 490 times a second; the share of time it is on sets the brightness.",
    try: "look at pin 9 in the Pins tab: its PWM % follows the value.",
    code: C`
// The LED fades up and down. analogWrite() switches pin 9 on and off 490 times a second, on for
// value/255 of the time.
const int LED = 9;

void setup() {
  pinMode(LED, OUTPUT);
}

void loop() {
  for (int v = 0; v <= 255; v += 5) { analogWrite(LED, v); delay(30); }
  for (int v = 255; v >= 0; v -= 5) { analogWrite(LED, v); delay(30); }
}
`,
  },
  {
    id: "dimmer", group: "Analog input and PWM", title: "A knob dims an LED", file: "Dimmer.ino", parts: [P("pot", { w: "A0" }), P("led", { a: "D9" }, { color: "white" })],
    aim: "analogRead() gives 0-1023 and analogWrite() takes 0-255: map() converts one range into the other.",
    try: "make the LED brightest at the knob's middle position.",
    code: C`
// The knob sets the LED's brightness: analogRead gives 0-1023, analogWrite takes 0-255, map() converts.
const int LED = 9;

void setup() {
  pinMode(LED, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int knob = analogRead(A0);
  int level = map(knob, 0, 1023, 0, 255);
  analogWrite(LED, level);
  Serial.print("knob ");
  Serial.print(knob);
  Serial.print(" -> brightness ");
  Serial.println(level);
  delay(50);
}
`,
  },
  {
    id: "rgb", group: "Analog input and PWM", title: "RGB colour wheel", file: "ColourWheel.ino", parts: [P("rgb", { r: "D9", g: "D10", b: "D11" })],
    aim: "Mixing red, green and blue light with three PWM pins, round the colour wheel.",
    try: "make the colours change with a potentiometer on A0.",
    code: C`
// The RGB LED goes round the colour wheel: red, yellow, green, cyan, blue, magenta. Each colour is
// a PWM level on its pin.
const int R = 9, G = 10, B = 11;

void color(int r, int g, int b) {
  analogWrite(R, r);
  analogWrite(G, g);
  analogWrite(B, b);
}

void setup() {
  pinMode(R, OUTPUT);
  pinMode(G, OUTPUT);
  pinMode(B, OUTPUT);
}

void loop() {
  for (int i = 0; i < 256; i++) { color(255, i, 0); delay(6); }    // red to yellow
  for (int i = 255; i >= 0; i--) { color(i, 255, 0); delay(6); }   // yellow to green
  for (int i = 0; i < 256; i++) { color(0, 255, i); delay(6); }    // green to cyan
  for (int i = 255; i >= 0; i--) { color(0, i, 255); delay(6); }   // cyan to blue
  for (int i = 0; i < 256; i++) { color(i, 0, 255); delay(6); }    // blue to magenta
  for (int i = 255; i >= 0; i--) { color(255, 0, i); delay(6); }   // magenta to red
}
`,
  },
  {
    id: "nightlamp", group: "Analog input and PWM", title: "Night lamp (light sensor)", file: "NightLamp.ino", parts: [P("ldr", { o: "A0" }, { lux: 300 }), P("led", { a: "D9" }, { color: "white" })],
    aim: "An LDR turns the lamp on in the dark. Two thresholds (hysteresis) stop it flickering at dusk.",
    try: "slide the light down below 10 lux, then up again, and watch the Serial Plotter.",
    code: C`
// A night lamp: when it gets dark, the lamp turns on. Two thresholds (hysteresis) stop it flickering
// when the light is just at the limit.
const int LDR = A0, LAMP = 9;
const int DARK = 500, LIGHT = 600;   // below DARK turn on, above LIGHT turn off
bool on = false;

void setup() {
  pinMode(LAMP, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int light = analogRead(LDR);
  if (!on && light < DARK) on = true;
  if (on && light > LIGHT) on = false;
  digitalWrite(LAMP, on);
  Serial.print("light:");
  Serial.print(light);
  Serial.print(" lamp:");
  Serial.println(on ? 1000 : 0);
  delay(200);
}
`,
  },
  {
    id: "lm35", group: "Analog input and PWM", title: "Thermometer (LM35)", file: "Thermometer.ino", parts: [P("lm35", { o: "A1" })],
    aim: "The LM35 gives 10 mV per °C: converting the reading into millivolts, then degrees Celsius and Fahrenheit.",
    try: "print a warning above 40 °C.",
    code: C`
// A thermometer: the LM35 gives 10 mV per degree. reading * 5000 mV / 1024 is millivolts; divided by
// 10, degrees Celsius.
void setup() {
  Serial.begin(9600);
}

void loop() {
  int raw = analogRead(A1);
  float c = raw * 500.0 / 1024;
  float f = c * 9 / 5 + 32;
  Serial.print("Temperature: ");
  Serial.print(c, 1);
  Serial.print(" C  ");
  Serial.print(f, 1);
  Serial.println(" F");
  delay(1000);
}
`,
  },
  {
    id: "bargraph", group: "Analog input and PWM", title: "LED bar graph", file: "BarGraph.ino",
    parts: [P("pot", { w: "A0" }), ...["green", "green", "yellow", "yellow", "red", "red"].map((c, i) => P("led", { a: "D" + (i + 2) }, { color: c }))],
    aim: "The further the knob turns, the more LEDs light: map() into a count of LEDs.",
    try: "make the last LED blink when the bar is full.",
    code: C`
// A bar graph: the further you turn the knob, the more LEDs light.
const int FIRST = 2, COUNT = 6;

void setup() {
  for (int i = 0; i < COUNT; i++) pinMode(FIRST + i, OUTPUT);
}

void loop() {
  int lit = map(analogRead(A0), 0, 1023, 0, COUNT);
  for (int i = 0; i < COUNT; i++) digitalWrite(FIRST + i, i < lit);
  delay(20);
}
`,
  },

  // ------------------------------------------------------------------------------------------------ sound
  {
    id: "melody", group: "Sound", title: "Play a tune", file: "Melody.ino", parts: [P("buzzer", { s: "D8" })],
    aim: "tone() makes a square wave of a note's frequency; the notes are named in a header file of the sketch (pitches.h).",
    try: "change TEMPO, or write another tune.",
    extra: {
      "pitches.h": C`
// The frequencies of musical notes, in hertz (equal temperament, A4 = 440 Hz). S is sharp: NOTE_CS4 is C#4.
#define NOTE_C3 131
#define NOTE_D3 147
#define NOTE_E3 165
#define NOTE_F3 175
#define NOTE_G3 196
#define NOTE_A3 220
#define NOTE_B3 247
#define NOTE_C4 262
#define NOTE_CS4 277
#define NOTE_D4 294
#define NOTE_DS4 311
#define NOTE_E4 330
#define NOTE_F4 349
#define NOTE_FS4 370
#define NOTE_G4 392
#define NOTE_GS4 415
#define NOTE_A4 440
#define NOTE_AS4 466
#define NOTE_B4 494
#define NOTE_C5 523
#define NOTE_CS5 554
#define NOTE_D5 587
#define NOTE_DS5 622
#define NOTE_E5 659
#define NOTE_F5 698
#define NOTE_FS5 740
#define NOTE_G5 784
#define NOTE_GS5 831
#define NOTE_A5 880
#define NOTE_AS5 932
#define NOTE_B5 988
#define NOTE_C6 1047
`,
    },
    code: C`
// Plays "Twinkle, Twinkle, Little Star" on a buzzer with tone(). The notes' frequencies are in the
// pitches.h tab.
#include "pitches.h"

const int BUZZER = 8;
const int TEMPO = 400;   // ms a beat
int melody[] = { NOTE_C4, NOTE_C4, NOTE_G4, NOTE_G4, NOTE_A4, NOTE_A4, NOTE_G4,
                 NOTE_F4, NOTE_F4, NOTE_E4, NOTE_E4, NOTE_D4, NOTE_D4, NOTE_C4 };
int beats[]  = { 1, 1, 1, 1, 1, 1, 2,
                 1, 1, 1, 1, 1, 1, 2 };

void setup() {
}

void loop() {
  for (int i = 0; i < 14; i++) {
    int ms = beats[i] * TEMPO;
    tone(BUZZER, melody[i], ms * 9 / 10);   // a short gap between notes
    delay(ms);
  }
  delay(2000);
}
`,
  },
  {
    id: "doorbell", group: "Sound", title: "Doorbell", file: "Doorbell.ino", parts: [P("button", { s: "D2" }, { color: "black" }), P("buzzer", { s: "D8" })],
    aim: "A button and a buzzer: two notes, ding and dong, while the button is pressed.",
    try: "make it play a short tune instead.",
    code: C`
// A doorbell: press the button for a ding-dong.
const int BUTTON = 2, BUZZER = 8;

void setup() {
  pinMode(BUTTON, INPUT_PULLUP);
}

void loop() {
  if (digitalRead(BUTTON) == LOW) {
    tone(BUZZER, 659, 400);   // E5: ding
    delay(450);
    tone(BUZZER, 523, 700);   // C5: dong
    delay(1000);
  }
}
`,
  },

  // ------------------------------------------------------------------------------------------------ displays
  {
    id: "lcd", group: "Displays", title: "LCD: Hello, World", file: "LcdHello.ino", parts: [P("lcd", { rs: "D12", e: "D11", d4: "D5", d5: "D4", d6: "D3", d7: "D2" })],
    aim: "A 16x2 character LCD in 4-bit mode with the LiquidCrystal library: text on line 1, the seconds on line 2.",
    try: "show minutes and seconds as mm:ss.",
    code: C`
// A 16x2 LCD: a greeting on the first line, the seconds since the start on the second.
#include <LiquidCrystal.h>

LiquidCrystal lcd(12, 11, 5, 4, 3, 2);   // RS, E, D4, D5, D6, D7

void setup() {
  lcd.begin(16, 2);
  lcd.print("Hello, World!");
}

void loop() {
  lcd.setCursor(0, 1);         // column 0 of line 1 (the second line)
  lcd.print("Up for ");
  lcd.print(millis() / 1000);
  lcd.print(" s");
  delay(200);
}
`,
  },
  {
    id: "lcdchars", group: "Displays", title: "LCD: characters of your own, scrolling", file: "LcdCustom.ino", parts: [P("lcd", { rs: "D12", e: "D11", d4: "D5", d5: "D4", d6: "D3", d7: "D2" })],
    aim: "Designing characters dot by dot with createChar(), and moving the text with scrollDisplayLeft() and scrollDisplayRight().",
    try: "draw a battery symbol and show it filling up.",
    code: C`
// Characters of your own (a heart and a smiley, 5x8 dots each), and text scrolled across the display.
#include <LiquidCrystal.h>

LiquidCrystal lcd(12, 11, 5, 4, 3, 2);
byte heart[8]  = { 0b00000, 0b01010, 0b11111, 0b11111, 0b01110, 0b00100, 0b00000, 0b00000 };
byte smiley[8] = { 0b00000, 0b01010, 0b01010, 0b00000, 0b10001, 0b01110, 0b00000, 0b00000 };

void setup() {
  lcd.begin(16, 2);
  lcd.createChar(0, heart);
  lcd.createChar(1, smiley);
  lcd.clear();               // back to the screen's memory after making characters
  lcd.print("I ");
  lcd.write(byte(0));
  lcd.print(" Arduino ");
  lcd.write(byte(1));
  lcd.setCursor(0, 1);
  lcd.print("FoCT IoT Lab");
}

void loop() {
  delay(1500);
  for (int i = 0; i < 4; i++) { lcd.scrollDisplayLeft(); delay(300); }
  for (int i = 0; i < 4; i++) { lcd.scrollDisplayRight(); delay(300); }
}
`,
  },
  {
    id: "lcdi2c", group: "Displays", title: "I2C LCD thermometer", file: "I2cLcdThermometer.ino", parts: [P("lm35", { o: "A1" }), P("lcdi2c", {})],
    aim: "An LCD with an I2C backpack needs two wires (SDA on A4, SCL on A5); LiquidCrystal_I2C, and the display's degree sign.",
    try: "open the I2C bus tab to see the bytes going to address 0x27.",
    code: C`
// The temperature on an LCD with an I2C backpack: two wires (SDA A4, SCL A5) instead of six.
#include <Wire.h>
#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);

void setup() {
  lcd.init();
  lcd.backlight();
  lcd.print("Temperature");
}

void loop() {
  float c = analogRead(A1) * 500.0 / 1024;
  lcd.setCursor(0, 1);
  lcd.print(c, 1);
  lcd.print((char)223);        // the display's degree sign
  lcd.print("C   ");
  delay(500);
}
`,
  },
  {
    id: "seg7", group: "Displays", title: "7-segment counter", file: "SevenSegment.ino", parts: [P("seg7", { a: "D2", b: "D3", c: "D4", d: "D5", e: "D6", f: "D7", g: "D8" })],
    aim: "Each digit is a pattern of seven segments, kept as the bits of a byte: count 0 to 9.",
    try: "add the letters A to F to count in hexadecimal.",
    code: C`
// A 7-segment display counts 0 to 9. Each digit is a pattern of the segments a-g: bit 0 is a, bit 6 is g.
const int SEG[7] = {2, 3, 4, 5, 6, 7, 8};   // a, b, c, d, e, f, g
const byte DIGITS[10] = {
  0b0111111, 0b0000110, 0b1011011, 0b1001111, 0b1100110,   // 0-4
  0b1101101, 0b1111101, 0b0000111, 0b1111111, 0b1101111    // 5-9
};

void show(int d) {
  for (int s = 0; s < 7; s++) digitalWrite(SEG[s], (DIGITS[d] >> s) & 1);
}

void setup() {
  for (int s = 0; s < 7; s++) pinMode(SEG[s], OUTPUT);
}

void loop() {
  for (int d = 0; d < 10; d++) {
    show(d);
    delay(700);
  }
}
`,
  },
  {
    id: "seg4", group: "Displays", title: "4-digit display: a stopwatch (multiplexing)", file: "Stopwatch.ino",
    parts: [P("seg4", { a: "D2", b: "D3", c: "D4", d: "D5", e: "D6", f: "D7", g: "D8", d1: "D9", d2: "D10", d3: "D11", d4: "D12" })],
    aim: "Four digits share their segment pins; only one is on at a time, switched every 4 ms, so all four seem lit.",
    try: "change delay(4) to delay(100) to see the digits take turns.",
    code: C`
// A stopwatch on four digits that share their segment pins. One digit is on at a time; switching
// every 4 ms, all four seem lit (multiplexing).
const int SEG[7] = {2, 3, 4, 5, 6, 7, 8};    // a-g
const int DIG[4] = {9, 10, 11, 12};          // digit 1 (left) to 4: LOW turns a digit on
const byte DIGITS[10] = { 0b0111111, 0b0000110, 0b1011011, 0b1001111, 0b1100110,
                          0b1101101, 0b1111101, 0b0000111, 0b1111111, 0b1101111 };

void setup() {
  for (int i = 0; i < 7; i++) pinMode(SEG[i], OUTPUT);
  for (int i = 0; i < 4; i++) { pinMode(DIG[i], OUTPUT); digitalWrite(DIG[i], HIGH); }
}

void loop() {
  int n = (millis() / 100) % 10000;                   // tenths of a second
  int d[4] = { n / 1000, n / 100 % 10, n / 10 % 10, n % 10 };
  for (int k = 0; k < 4; k++) {
    for (int s = 0; s < 7; s++) digitalWrite(SEG[s], (DIGITS[d[k]] >> s) & 1);
    digitalWrite(DIG[k], LOW);
    delay(4);
    digitalWrite(DIG[k], HIGH);
  }
}
`,
  },
  {
    id: "oled", group: "Displays", title: "OLED: text and shapes", file: "OledShapes.ino", parts: [P("oled", {})],
    aim: "A 128x64 graphic OLED (SSD1306) on I2C with the Adafruit libraries: draw into the display's memory, then display() sends it.",
    try: "draw a clock face with a moving second hand.",
    code: C`
// A 128x64 OLED: text in two sizes and some shapes, drawn into memory and sent over I2C by display().
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

Adafruit_SSD1306 oled(128, 64, &Wire, -1);

void setup() {
  Serial.begin(9600);
  if (!oled.begin(SSD1306_SWITCHCAPVCC, 0x3C)) {
    Serial.println("No display at 0x3C");
    while (true) {}
  }
  oled.clearDisplay();
  oled.setTextColor(SSD1306_WHITE);
  oled.setTextSize(2);
  oled.setCursor(10, 0);
  oled.println("IoT Lab");
  oled.setTextSize(1);
  oled.setCursor(10, 20);
  oled.println("Hello from the Uno");
  oled.drawRect(0, 32, 40, 30, SSD1306_WHITE);
  oled.fillCircle(64, 47, 14, SSD1306_WHITE);
  oled.drawTriangle(92, 62, 108, 34, 124, 62, SSD1306_WHITE);
  oled.display();
}

void loop() {
  oled.invertDisplay(true);
  delay(1000);
  oled.invertDisplay(false);
  delay(1000);
}
`,
  },
  {
    id: "oledgraph", group: "Displays", title: "OLED: a live graph", file: "OledGraph.ino", parts: [P("pot", { w: "A0" }), P("oled", {})],
    aim: "Keeping the last 128 readings in an array and drawing them as a line that scrolls, with the value on top.",
    try: "turn the knob up and down quickly.",
    code: C`
// A live graph of the knob's reading on the OLED, scrolling left, with the value as a number.
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

Adafruit_SSD1306 oled(128, 64, &Wire, -1);
byte history[128];

void setup() {
  oled.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  oled.setTextColor(SSD1306_WHITE);
}

void loop() {
  int v = analogRead(A0);
  memmove(history, history + 1, 127);          // everything one place left
  history[127] = map(v, 0, 1023, 0, 47);
  oled.clearDisplay();
  oled.setCursor(0, 0);
  oled.print("A0 = ");
  oled.print(v);
  oled.print("   ");
  oled.print(v * 5.0 / 1023, 2);
  oled.print(" V");
  for (int x = 1; x < 128; x++) oled.drawLine(x - 1, 63 - history[x - 1], x, 63 - history[x], SSD1306_WHITE);
  oled.display();
  delay(30);
}
`,
  },
  {
    id: "shift", group: "Displays", title: "8 LEDs from 3 pins (74HC595)", file: "ShiftRegister.ino", parts: [P("shift595", { ds: "D11", sh: "D12", st: "D8" })],
    aim: "shiftOut() sends a byte to the 74HC595 one bit per clock pulse; a pulse on the latch shows all 8. Counting in binary.",
    try: "make a light run from Q0 to Q7 with 1 << i.",
    code: C`
// Eight LEDs from three pins: shiftOut() sends a byte to the 74HC595 a bit at a time, and a pulse on
// the latch shows it on the outputs. Here, counting in binary.
const int DATA = 11, CLOCK = 12, LATCH = 8;

void setup() {
  pinMode(DATA, OUTPUT);
  pinMode(CLOCK, OUTPUT);
  pinMode(LATCH, OUTPUT);
}

void loop() {
  for (int n = 0; n < 256; n++) {
    digitalWrite(LATCH, LOW);
    shiftOut(DATA, CLOCK, MSBFIRST, n);
    digitalWrite(LATCH, HIGH);   // the rising edge copies the 8 bits to the outputs
    delay(250);
  }
}
`,
  },

  // ------------------------------------------------------------------------------------------------ sensors
  {
    id: "ultrasonic", group: "Sensors", title: "Distance with an ultrasonic sensor", file: "Distance.ino", parts: [P("ultrasonic", { trig: "D9", echo: "D10" })],
    aim: "A 10 µs pulse on TRIG, then pulseIn() times the echo; sound travels 0.0343 cm a microsecond, there and back.",
    try: "move the object out of range (over 400 cm).",
    code: C`
// Measures distance with the HC-SR04: a 10 us pulse on TRIG, then pulseIn() times the echo. Sound goes
// 0.0343 cm a microsecond, there and back.
const int TRIG = 9, ECHO = 10;

void setup() {
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  Serial.begin(9600);
}

void loop() {
  digitalWrite(TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);
  unsigned long us = pulseIn(ECHO, HIGH, 30000);   // give up after 30 ms
  if (us == 0) {
    Serial.println("Nothing in range");
  } else {
    float cm = us * 0.0343 / 2;
    Serial.print("Distance: ");
    Serial.print(cm, 1);
    Serial.println(" cm");
  }
  delay(300);
}
`,
  },
  {
    id: "dht", group: "Sensors", title: "Temperature and humidity (DHT11) on an LCD", file: "DhtLcd.ino", parts: [P("dht", { d: "D2" }), P("lcdi2c", {})],
    aim: "The DHT sensor library reads the DHT11's 40-bit answer; the values go to an I2C LCD and the Serial Monitor.",
    try: "change the temperature and humidity on the sensor; the readings come every 2 seconds.",
    code: C`
// Temperature and humidity from a DHT11 on an I2C LCD. The sensor answers at most once a second.
#include <DHT.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>

DHT dht(2, DHT11);
LiquidCrystal_I2C lcd(0x27, 16, 2);

void setup() {
  dht.begin();
  lcd.init();
  lcd.backlight();
  Serial.begin(9600);
}

void loop() {
  delay(2000);
  float h = dht.readHumidity();
  float t = dht.readTemperature();
  if (isnan(h) || isnan(t)) {
    lcd.setCursor(0, 0);
    lcd.print("Sensor error    ");
    Serial.println("Could not read the DHT11");
    return;
  }
  lcd.setCursor(0, 0);
  lcd.print("Temp: ");
  lcd.print(t, 1);
  lcd.print((char)223);
  lcd.print("C   ");
  lcd.setCursor(0, 1);
  lcd.print("Humidity: ");
  lcd.print(h, 0);
  lcd.print("%  ");
  Serial.print("temperature:");
  Serial.print(t);
  Serial.print(" humidity:");
  Serial.println(h);
}
`,
  },
  {
    id: "pir", group: "Sensors", title: "Intruder alarm (PIR)", file: "IntruderAlarm.ino", parts: [P("pir", { o: "D2" }), P("led", { a: "D13" }), P("buzzer", { s: "D8" })],
    aim: "The PIR sensor's output goes HIGH when something warm moves; the alarm sounds and the time is printed.",
    try: "press Walk past, and change the sensor's hold time.",
    code: C`
// An intruder alarm: when the PIR sensor sees movement, the LED and the buzzer go on, and the time is
// printed.
const int PIR = 2, LED = 13, BUZZER = 8;
bool alarm = false;

void setup() {
  pinMode(PIR, INPUT);
  pinMode(LED, OUTPUT);
  Serial.begin(9600);
  Serial.println("Watching...");
}

void loop() {
  bool moving = digitalRead(PIR) == HIGH;
  if (moving && !alarm) {
    Serial.print("Movement at ");
    Serial.print(millis() / 1000);
    Serial.println(" s");
  }
  alarm = moving;
  digitalWrite(LED, alarm);
  if (alarm) {
    tone(BUZZER, 2000); delay(150);
    tone(BUZZER, 1200); delay(150);
  } else {
    noTone(BUZZER);
  }
}
`,
  },
  {
    id: "gas", group: "Sensors", title: "Gas leak alarm (MQ-2)", file: "GasAlarm.ino",
    parts: [P("gas", { ao: "A0" }), P("led", { a: "D7" }, { color: "red" }), P("led", { a: "D6" }, { color: "green" }), P("buzzer", { s: "D8" })],
    aim: "Above a limit the gas reading sounds the buzzer and lights the red LED; the Plotter shows the reading against the limit.",
    try: "raise the gas slowly, watching the Serial Plotter.",
    code: C`
// A gas leak alarm: the MQ-2's reading above a limit sounds the buzzer and lights the red LED.
const int GAS = A0, BUZZER = 8, RED = 7, GREEN = 6;
const int LIMIT = 400;

void setup() {
  pinMode(RED, OUTPUT);
  pinMode(GREEN, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int level = analogRead(GAS);
  bool danger = level > LIMIT;
  digitalWrite(RED, danger);
  digitalWrite(GREEN, !danger);
  if (danger) tone(BUZZER, 3000, 200);
  Serial.print("gas:");
  Serial.print(level);
  Serial.print(" limit:");
  Serial.println(LIMIT);
  delay(400);
}
`,
  },
  {
    id: "irsensor", group: "Sensors", title: "Object counter (IR sensor)", file: "ObjectCounter.ino", parts: [P("sensor", { o: "D4" }), P("led", { a: "D13" }, { color: "yellow" })],
    aim: "The IR obstacle sensor's output goes LOW while something is in front of it; counting the objects that pass.",
    try: "hold Obstacle down for a while: it still counts once.",
    code: C`
// An object counter: the IR sensor's output goes LOW while something is in front of it.
const int IR = 4, LED = 13;
int count = 0;
bool blocked = false;

void setup() {
  pinMode(IR, INPUT);
  pinMode(LED, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  bool now = digitalRead(IR) == LOW;
  if (now && !blocked) {
    count++;
    Serial.print("Objects: ");
    Serial.println(count);
  }
  blocked = now;
  digitalWrite(LED, blocked);
  delay(10);
}
`,
  },
  {
    id: "joystick", group: "Sensors", title: "Joystick", file: "Joystick.ino", parts: [P("joystick", { x: "A0", y: "A1", sw: "D2" })],
    aim: "A joystick is two potentiometers and a button; its readings go to the Serial Plotter.",
    try: "drag the stick around in the drawing while the Plotter is open.",
    code: C`
// The joystick: two knobs (X on A0, Y on A1, about 512 in the middle) and a button.
// Watch them in the Serial Plotter.
const int SW = 2;

void setup() {
  pinMode(SW, INPUT_PULLUP);
  Serial.begin(9600);
}

void loop() {
  Serial.print("x:");
  Serial.print(analogRead(A0));
  Serial.print(" y:");
  Serial.print(analogRead(A1));
  Serial.print(" button:");
  Serial.println(digitalRead(SW) == LOW ? 1023 : 0);
  delay(50);
}
`,
  },
  {
    id: "keypad", group: "Sensors", title: "Keypad", file: "KeypadRead.ino",
    parts: [P("keypad", { r1: "D9", r2: "D8", r3: "D7", r4: "D6", c1: "D5", c2: "D4", c3: "D3", c4: "D2" })],
    aim: "Reading a 4x4 keypad with the Keypad library: it drives each column LOW in turn and reads the rows.",
    try: "click the keys, or select the circuit and type on your keyboard.",
    code: C`
// A 4x4 keypad: each key pressed is printed.
#include <Keypad.h>

const byte ROWS = 4, COLS = 4;
char keys[ROWS][COLS] = {
  {'1', '2', '3', 'A'},
  {'4', '5', '6', 'B'},
  {'7', '8', '9', 'C'},
  {'*', '0', '#', 'D'}
};
byte rowPins[ROWS] = {9, 8, 7, 6};
byte colPins[COLS] = {5, 4, 3, 2};
Keypad keypad = Keypad(makeKeymap(keys), rowPins, colPins, ROWS, COLS);

void setup() {
  Serial.begin(9600);
  Serial.println("Press a key");
}

void loop() {
  char key = keypad.getKey();
  if (key) {
    Serial.print("Key: ");
    Serial.println(key);
  }
}
`,
  },

  // ------------------------------------------------------------------------------------------------ motors
  {
    id: "sweep", group: "Motors and relays", title: "Servo sweep", file: "ServoSweep.ino", parts: [P("servo", { s: "D9" })],
    aim: "The Servo library sends a pulse every 20 ms; its width sets the angle. Sweeping 0 to 180° and back.",
    try: "sweep only between 45° and 135°.",
    code: C`
// The servo sweeps from 0 to 180 degrees and back, a degree every 15 ms.
#include <Servo.h>

Servo servo;

void setup() {
  servo.attach(9);
}

void loop() {
  for (int a = 0; a <= 180; a++) { servo.write(a); delay(15); }
  for (int a = 180; a >= 0; a--) { servo.write(a); delay(15); }
}
`,
  },
  {
    id: "knob", group: "Motors and relays", title: "Servo follows a knob", file: "ServoKnob.ino", parts: [P("pot", { w: "A0" }), P("servo", { s: "D9" })],
    aim: "map() turns the potentiometer's 0-1023 into 0-180 degrees.",
    try: "turn the knob and watch the pulse width under the servo.",
    code: C`
// The servo follows the knob: 0-1023 from the potentiometer becomes 0-180 degrees.
#include <Servo.h>

Servo servo;

void setup() {
  servo.attach(9);
}

void loop() {
  int angle = map(analogRead(A0), 0, 1023, 0, 180);
  servo.write(angle);
  delay(15);
}
`,
  },
  {
    id: "motor", group: "Motors and relays", title: "DC motor: speed and direction", file: "MotorControl.ino",
    parts: [P("pot", { w: "A0" }), P("button", { s: "D2" }), P("motor", { en: "D9", in1: "D7", in2: "D8" })],
    aim: "An L298N driver: PWM on ENA sets the speed, IN1 and IN2 the direction; a button reverses it.",
    try: "turn the knob, then press the button.",
    code: C`
// A DC motor through an L298N: the knob sets the speed (PWM on ENA), the button reverses it (IN1, IN2).
const int ENA = 9, IN1 = 7, IN2 = 8, BUTTON = 2;
bool forward = true;
int last = HIGH;

void setup() {
  pinMode(ENA, OUTPUT);
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  pinMode(BUTTON, INPUT_PULLUP);
}

void loop() {
  int b = digitalRead(BUTTON);
  if (b == LOW && last == HIGH) { forward = !forward; delay(30); }
  last = b;
  digitalWrite(IN1, forward ? HIGH : LOW);
  digitalWrite(IN2, forward ? LOW : HIGH);
  analogWrite(ENA, map(analogRead(A0), 0, 1023, 0, 255));
  delay(20);
}
`,
  },
  {
    id: "stepper", group: "Motors and relays", title: "Stepper motor", file: "StepperTurn.ino", parts: [P("stepper", { in1: "D8", in2: "D9", in3: "D10", in4: "D11" })],
    aim: "The Stepper library energises the 28BYJ-48's coils in turn; 2048 steps make a turn. Note the pin order 8, 10, 9, 11.",
    try: "turn a quarter turn (512 steps) at a time, waiting between.",
    code: C`
// A stepper motor (28BYJ-48 on a ULN2003): a full turn one way, then back. 2048 steps make a turn.
// The pins go in the order IN1, IN3, IN2, IN4.
#include <Stepper.h>

Stepper motor(2048, 8, 10, 9, 11);

void setup() {
  motor.setSpeed(10);          // revolutions per minute
  Serial.begin(9600);
}

void loop() {
  Serial.println("Clockwise");
  motor.step(2048);
  delay(500);
  Serial.println("Anticlockwise");
  motor.step(-2048);
  delay(500);
}
`,
  },
  {
    id: "relay", group: "Motors and relays", title: "Home automation: a lamp by command", file: "LampCommands.ino", parts: [P("relay", { in: "D7" })],
    aim: "A relay switches a mains lamp; typing ON or OFF in the Serial Monitor sends the command.",
    try: "type ON, then OFF, in the Serial Monitor.",
    code: C`
// Home automation over the serial port: type ON or OFF in the Serial Monitor to switch the lamp on
// the relay.
const int RELAY = 7;

void setup() {
  pinMode(RELAY, OUTPUT);
  Serial.begin(9600);
  Serial.println("Type ON or OFF");
}

void loop() {
  if (Serial.available()) {
    String cmd = Serial.readStringUntil('\n');
    cmd.trim();
    cmd.toUpperCase();
    if (cmd == "ON") { digitalWrite(RELAY, HIGH); Serial.println("Lamp on"); }
    else if (cmd == "OFF") { digitalWrite(RELAY, LOW); Serial.println("Lamp off"); }
    else { Serial.print("Unknown command: "); Serial.println(cmd); }
  }
}
`,
  },

  // ------------------------------------------------------------------------------------------------ serial, I2C, memory
  {
    id: "console", group: "Serial, I2C and memory", title: "A command console (an IoT node)", file: "CommandConsole.ino", parts: [P("led", { a: "D13" }), P("ldr", { o: "A0" }), P("lm35", { o: "A1" })],
    aim: "Taking commands as text and answering, the way an IoT node does: switch an LED, report the temperature and the light.",
    try: "type help, then temp, light, led on.",
    code: C`
// A serial console, the way an IoT node takes commands: "led on", "led off", "temp", "light", "help".
const int LED = 13;

void setup() {
  pinMode(LED, OUTPUT);
  Serial.begin(9600);
  Serial.println("Ready. Type help.");
}

void loop() {
  if (!Serial.available()) return;
  String cmd = Serial.readStringUntil('\n');
  cmd.trim();
  cmd.toLowerCase();
  if (cmd == "led on") { digitalWrite(LED, HIGH); Serial.println("ok: led on"); }
  else if (cmd == "led off") { digitalWrite(LED, LOW); Serial.println("ok: led off"); }
  else if (cmd == "temp") { Serial.print("temp: "); Serial.print(analogRead(A1) * 500.0 / 1024, 1); Serial.println(" C"); }
  else if (cmd == "light") { Serial.print("light: "); Serial.println(analogRead(A0)); }
  else if (cmd == "help") Serial.println("commands: led on, led off, temp, light");
  else { Serial.print("unknown: "); Serial.println(cmd); }
}
`,
  },
  {
    id: "scanner", group: "Serial, I2C and memory", title: "I2C scanner", file: "I2cScanner.ino", parts: [P("lcdi2c", {}), P("oled", {})],
    aim: "Asking every I2C address in turn: the devices on the bus answer with an ACK. Here an LCD (0x27) and an OLED (0x3C).",
    try: "open the I2C bus tab to see each address asked.",
    code: C`
// An I2C scanner: asks every address from 1 to 126 and prints the ones that answer.
#include <Wire.h>

void setup() {
  Wire.begin();
  Serial.begin(9600);
  Serial.println("Scanning the I2C bus...");
  int found = 0;
  for (byte a = 1; a < 127; a++) {
    Wire.beginTransmission(a);
    if (Wire.endTransmission() == 0) {     // 0: the device answered
      Serial.print("Device at 0x");
      if (a < 16) Serial.print('0');
      Serial.println(a, HEX);
      found++;
    }
  }
  Serial.print(found);
  Serial.println(" device(s) found.");
}

void loop() {
}
`,
  },
  {
    id: "eeprom", group: "Serial, I2C and memory", title: "EEPROM: a start counter", file: "StartCounter.ino", parts: [],
    aim: "The EEPROM keeps its bytes with the power off: counting how many times the Uno has started, with EEPROM.get() and put().",
    try: "press the Uno's RESET button, or Run again: the count goes on.",
    code: C`
// The EEPROM keeps its bytes with the power off: this counts how many times the Uno has started.
#include <EEPROM.h>

void setup() {
  Serial.begin(9600);
  unsigned int starts;
  EEPROM.get(0, starts);
  if (starts == 0xFFFF) starts = 0;   // a new chip's EEPROM holds 0xFF everywhere
  starts++;
  EEPROM.put(0, starts);
  Serial.print("This Uno has started ");
  Serial.print(starts);
  Serial.println(starts == 1 ? " time." : " times.");
}

void loop() {
}
`,
  },

  // ------------------------------------------------------------------------------------------------ projects
  // ------------------------------------------------------------------------------------------------ more sensors and modules
  {
    id: "rtc", group: "Clocks, motion and pressure", title: "A clock on an LCD (DS3231 RTC)", file: "RtcClock.ino", parts: [P("rtc", {}), P("lcdi2c", {})],
    aim: "RTClib reads the DS3231 real-time clock over I2C: the time on the LCD's first line, the date and the chip's temperature on the second, every second. If the clock lost power, the sketch sets it to the time it was compiled.",
    try: "set the RTC module's coin cell to flat, and run again; show the day of the week.",
    code: C`
// A clock: the DS3231's date and time on a 16x2 I2C LCD, updated every second.
#include <Wire.h>
#include <RTClib.h>
#include <LiquidCrystal_I2C.h>

RTC_DS3231 rtc;
LiquidCrystal_I2C lcd(0x27, 16, 2);

void two(int v) { if (v < 10) lcd.print('0'); lcd.print(v); }

void setup() {
  Serial.begin(9600);
  lcd.init();
  lcd.backlight();
  if (!rtc.begin()) { lcd.print("No RTC found"); while (true) {} }
  if (rtc.lostPower()) {
    Serial.println("The RTC lost power: setting it to the time of compiling");
    rtc.adjust(DateTime(F(__DATE__), F(__TIME__)));
  }
}

void loop() {
  DateTime now = rtc.now();
  lcd.setCursor(0, 0);
  lcd.print("Time ");
  two(now.hour()); lcd.print(':'); two(now.minute()); lcd.print(':'); two(now.second());
  lcd.setCursor(0, 1);
  two(now.day()); lcd.print('/'); two(now.month()); lcd.print('/'); lcd.print(now.year());
  lcd.print(' ');
  lcd.print((int)rtc.getTemperature());
  lcd.print((char)223);      // the LCD's degree sign
  lcd.print('C');
  char buf[] = "YYYY-MM-DD hh:mm:ss";
  Serial.println(now.toString(buf));
  delay(1000);
}
`,
  },
  {
    id: "rtcalarm", group: "Clocks, motion and pressure", title: "Alarm clock (RTC and buzzer)", file: "RtcAlarm.ino", parts: [P("rtc", {}), P("buzzer", { s: "D8" }), P("button", { s: "D2" }, { bounce: "no" })],
    aim: "The alarm is set for 15 seconds after the start (an RTC DateTime plus a TimeSpan); when the clock reaches it the buzzer sounds until the button on D2 is pressed.",
    try: "set the alarm to a fixed time today (DateTime(now.year(), now.month(), now.day(), 7, 30, 0)).",
    code: C`
// Alarm clock: the RTC's time, an alarm 15 seconds from the start, a buzzer, and a button to stop it.
#include <Wire.h>
#include <RTClib.h>

RTC_DS3231 rtc;
const int BUZZER = 8, BUTTON = 2;
DateTime alarm;
bool ringing = false, done = false;

void setup() {
  Serial.begin(9600);
  pinMode(BUTTON, INPUT_PULLUP);
  rtc.begin();
  alarm = rtc.now() + TimeSpan(15);
  char buf[] = "hh:mm:ss";
  Serial.print("Alarm set for ");
  Serial.println(alarm.toString(buf));
}

void loop() {
  DateTime now = rtc.now();
  if (!done && !ringing && now >= alarm) {
    ringing = true;
    Serial.println("Wake up!");
  }
  if (ringing) {
    tone(BUZZER, 2000, 150);
    delay(300);
    if (digitalRead(BUTTON) == LOW) {
      ringing = false;
      done = true;
      noTone(BUZZER);
      Serial.println("Alarm off");
    }
  } else {
    delay(200);
  }
}
`,
  },
  {
    id: "mputilt", group: "Clocks, motion and pressure", title: "Tilt angles (MPU6050)", file: "MpuTilt.ino", parts: [P("mpu6050", {})],
    aim: "The MPU6050 read straight from its registers with Wire: wake it (0x6B = 0), read 14 bytes from 0x3B, and work out pitch and roll from gravity with atan2. The values suit the Serial Plotter.",
    try: "tilt the sensor with its sliders and watch the Serial Plotter; add the gyro's Z rate.",
    code: C`
// MPU6050 tilt: pitch and roll from the accelerometer (gravity), read from the registers with Wire.
#include <Wire.h>

const int MPU = 0x68;

void setup() {
  Serial.begin(9600);
  Wire.begin();
  Wire.beginTransmission(MPU);
  Wire.write(0x6B);          // PWR_MGMT_1
  Wire.write(0);             // wake up
  Wire.endTransmission();
}

void loop() {
  Wire.beginTransmission(MPU);
  Wire.write(0x3B);          // ACCEL_XOUT_H
  Wire.endTransmission(false);
  Wire.requestFrom(MPU, 6);
  int16_t ax = Wire.read() << 8 | Wire.read();
  int16_t ay = Wire.read() << 8 | Wire.read();
  int16_t az = Wire.read() << 8 | Wire.read();
  float pitch = atan2(-ax, sqrt((float)ay * ay + (float)az * az)) * 180 / PI;
  float roll = atan2(ay, az) * 180 / PI;
  Serial.print("pitch:"); Serial.print(pitch, 1);
  Serial.print(",roll:"); Serial.println(roll, 1);
  delay(200);
}
`,
  },
  {
    id: "mpushake", group: "Clocks, motion and pressure", title: "Shake alarm (MPU6050, Adafruit library)", file: "ShakeAlarm.ino",
    parts: [P("mpu6050", {}), P("led", { a: "D9" }, { color: "red" }), P("buzzer", { s: "D8" })],
    aim: "Adafruit_MPU6050's getEvent gives the acceleration in m/s². At rest its size is g (9.8); a shake makes it differ by more than 3 m/s²: then the LED and buzzer go on for two seconds.",
    try: "hold the module's Shake button; make the alarm count the shakes.",
    code: C`
// Shake alarm: when the acceleration differs from g by more than 3 m/s^2, the LED and buzzer go on for 2 s.
#include <Wire.h>
#include <Adafruit_MPU6050.h>
#include <Adafruit_Sensor.h>

Adafruit_MPU6050 mpu;
const int LED = 9, BUZZER = 8;
unsigned long alarmUntil = 0;

void setup() {
  Serial.begin(9600);
  pinMode(LED, OUTPUT);
  if (!mpu.begin()) { Serial.println("No MPU6050"); while (true) {} }
  mpu.setAccelerometerRange(MPU6050_RANGE_8_G);
  Serial.println("Ready: shake it");
}

void loop() {
  sensors_event_t a, g, temp;
  mpu.getEvent(&a, &g, &temp);
  float size = sqrt(a.acceleration.x * a.acceleration.x + a.acceleration.y * a.acceleration.y + a.acceleration.z * a.acceleration.z);
  if (fabs(size - 9.8) > 3 && millis() > alarmUntil) {
    Serial.print("Shake! ");
    Serial.println(size, 1);
    alarmUntil = millis() + 2000;
  }
  bool on = millis() < alarmUntil;
  digitalWrite(LED, on);
  if (on) tone(BUZZER, 1500); else noTone(BUZZER);
  delay(50);
}
`,
  },
  {
    id: "bmp180", group: "Clocks, motion and pressure", title: "Barometer and altimeter (BMP180)", file: "Barometer.ino", parts: [P("bmp180", {}, { temp: 22, hpa: 990 })],
    aim: "The Adafruit BMP085 library reads the BMP180: temperature, pressure in Pa (hPa: divide by 100) and the altitude it means, from the 11 calibration values in the chip.",
    try: "lower the pressure slider: the altitude goes up about 8 m for each hPa.",
    code: C`
// BMP180: temperature, pressure and altitude, every second.
#include <Wire.h>
#include <Adafruit_BMP085.h>

Adafruit_BMP085 bmp;

void setup() {
  Serial.begin(9600);
  if (!bmp.begin()) { Serial.println("No BMP180 found"); while (true) {} }
}

void loop() {
  Serial.print("Temperature = ");
  Serial.print(bmp.readTemperature());
  Serial.print(" C   Pressure = ");
  Serial.print(bmp.readPressure() / 100.0);
  Serial.print(" hPa   Altitude = ");
  Serial.print(bmp.readAltitude());
  Serial.println(" m");
  delay(1000);
}
`,
  },
  {
    id: "rfiduid", group: "RFID, IR and wireless", title: "Read RFID cards (RC522)", file: "RfidRead.ino", parts: [P("rfid", { ss: "D10", rst: "D9" })],
    aim: "The MFRC522 library finds a card held on the reader (PICC_IsNewCardPresent), reads its UID (PICC_ReadCardSerial) and its type, prints them, and halts the card so it is read once each time it is held.",
    try: "hold each card; print the UID as one number.",
    code: C`
// RFID: the UID and type of each card held on the RC522 reader (SDA on D10, RST on D9).
#include <SPI.h>
#include <MFRC522.h>

MFRC522 rfid(10, 9);

void setup() {
  Serial.begin(9600);
  SPI.begin();
  rfid.PCD_Init();
  rfid.PCD_DumpVersionToSerial();
  Serial.println("Hold a card on the reader");
}

void loop() {
  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) return;
  Serial.print("Card UID:");
  for (byte i = 0; i < rfid.uid.size; i++) {
    Serial.print(rfid.uid.uidByte[i] < 0x10 ? " 0" : " ");
    Serial.print(rfid.uid.uidByte[i], HEX);
  }
  Serial.println();
  Serial.print("Type: ");
  Serial.println(rfid.PICC_GetTypeName(rfid.PICC_GetType(rfid.uid.sak)));
  rfid.PICC_HaltA();
}
`,
  },
  {
    id: "rfiddoor", group: "RFID, IR and wireless", title: "RFID door lock", file: "RfidDoor.ino",
    parts: [P("rfid", { ss: "D10", rst: "D9" }), P("servo", { s: "D6" }), P("led", { a: "D4" }, { color: "green" }), P("led", { a: "D5" }, { color: "red" }), P("buzzer", { s: "D8" })],
    aim: "Only the card whose UID is A3 5F 1B 0C opens the door: the servo turns to 90° for 3 seconds and the green LED lights. Any other card lights the red LED and sounds the buzzer.",
    try: "let both cards in; keep a list of UIDs.",
    code: C`
// RFID door lock: the allowed card opens the door (servo 90 degrees, green LED); others get red and a buzz.
#include <SPI.h>
#include <MFRC522.h>
#include <Servo.h>

MFRC522 rfid(10, 9);
Servo door;
const byte ALLOWED[4] = {0xA3, 0x5F, 0x1B, 0x0C};
const int GREEN = 4, RED = 5, BUZZER = 8;

void setup() {
  Serial.begin(9600);
  SPI.begin();
  rfid.PCD_Init();
  door.attach(6);
  door.write(0);
  pinMode(GREEN, OUTPUT);
  pinMode(RED, OUTPUT);
  Serial.println("Door locked");
}

void loop() {
  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) return;
  bool ok = rfid.uid.size == 4 && memcmp(rfid.uid.uidByte, ALLOWED, 4) == 0;
  rfid.PICC_HaltA();
  if (ok) {
    Serial.println("Access granted");
    digitalWrite(GREEN, HIGH);
    door.write(90);
    delay(3000);
    door.write(0);
    digitalWrite(GREEN, LOW);
    Serial.println("Door locked");
  } else {
    Serial.println("Access denied");
    digitalWrite(RED, HIGH);
    tone(BUZZER, 400, 800);
    delay(1000);
    digitalWrite(RED, LOW);
  }
}
`,
  },
  {
    id: "rfidwallet", group: "RFID, IR and wireless", title: "RFID card as a wallet (read and write a block)", file: "RfidWallet.ino", parts: [P("rfid", { ss: "D10", rst: "D9" })],
    aim: "A MIFARE card's block 4 keeps a balance: the sketch logs in to sector 1 with key A (FF FF FF FF FF FF), reads the block, takes a fare of 20 off it (a new card first gets 100), writes it back and prints it.",
    try: "tap until the balance runs out; add a top-up when the button is pressed.",
    code: C`
// RFID wallet: block 4 of a MIFARE Classic card holds "FoCT" and a balance; each tap pays a fare of 20.
#include <SPI.h>
#include <MFRC522.h>

MFRC522 rfid(10, 9);
MFRC522::MIFARE_Key key;
const byte BLOCK = 4;
const int FARE = 20;

void setup() {
  Serial.begin(9600);
  SPI.begin();
  rfid.PCD_Init();
  for (byte i = 0; i < 6; i++) key.keyByte[i] = 0xFF;     // the factory key A
  Serial.println("Tap a card to pay");
}

void loop() {
  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) return;
  if (rfid.PCD_Authenticate(MFRC522::PICC_CMD_MF_AUTH_KEY_A, BLOCK, &key, &rfid.uid) != MFRC522::STATUS_OK) {
    Serial.println("Could not log in to the card");
  } else {
    byte buf[18], size = sizeof(buf);
    rfid.MIFARE_Read(BLOCK, buf, &size);
    long balance;
    if (memcmp(buf, "FoCT", 4) == 0) {
      balance = buf[4] | (long)buf[5] << 8;
    } else {
      balance = 100;                                        // a new card: 100 to start with
      Serial.println("New card: 100 put on it");
    }
    if (balance < FARE) {
      Serial.print("Not enough: balance ");
      Serial.println(balance);
    } else {
      balance -= FARE;
      byte data[16] = {'F', 'o', 'C', 'T', (byte)(balance & 255), (byte)(balance >> 8)};
      if (rfid.MIFARE_Write(BLOCK, data, 16) == MFRC522::STATUS_OK) {
        Serial.print("Paid ");
        Serial.print(FARE);
        Serial.print(", balance ");
        Serial.println(balance);
      } else Serial.println("Writing failed: try again");
    }
  }
  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();
}
`,
  },
  {
    id: "irremote", group: "RFID, IR and wireless", title: "IR remote controls three LEDs", file: "IrRemote.ino",
    parts: [P("ir", { o: "D11" }), P("led", { a: "D4" }, { color: "red" }), P("led", { a: "D5" }, { color: "green" }), P("led", { a: "D6" }, { color: "blue" })],
    aim: "IRremote decodes the remote's NEC codes on D11: keys 1, 2 and 3 switch the red, green and blue LEDs on or off, 0 switches all off; every key's command is printed (repeats while a key is held are ignored).",
    try: "use CH+ and CH- to step a light along the LEDs.",
    code: C`
// IR remote: keys 1, 2, 3 toggle three LEDs, 0 switches them off. The receiver's OUT is on D11.
#include <IRremote.h>

const int LEDS[3] = {4, 5, 6};

void setup() {
  Serial.begin(9600);
  for (int i = 0; i < 3; i++) pinMode(LEDS[i], OUTPUT);
  IrReceiver.begin(11, ENABLE_LED_FEEDBACK);
  Serial.println("Press a key on the remote");
}

void loop() {
  if (!IrReceiver.decode()) return;
  if (!(IrReceiver.decodedIRData.flags & IRDATA_FLAGS_IS_REPEAT)) {
    uint16_t cmd = IrReceiver.decodedIRData.command;
    Serial.print("Command 0x");
    Serial.println(cmd, HEX);
    switch (cmd) {
      case 0x0C: digitalWrite(LEDS[0], !digitalRead(LEDS[0])); break;   // key 1
      case 0x18: digitalWrite(LEDS[1], !digitalRead(LEDS[1])); break;   // key 2
      case 0x5E: digitalWrite(LEDS[2], !digitalRead(LEDS[2])); break;   // key 3
      case 0x16: for (int i = 0; i < 3; i++) digitalWrite(LEDS[i], LOW); break;   // key 0
    }
  }
  IrReceiver.resume();
}
`,
  },
  {
    id: "twounos", group: "RFID, IR and wireless", title: "Two Unos talk (serial)", file: "TwoUnos.ino",
    parts: [P("uno2", { tx: "D10", rx: "D11" }, { knob: 40 })],
    aim: "The board sends one-letter commands to a second Uno over SoftwareSerial (D10, D11): 1 and 0 switch its LED, R asks for its knob. The second Uno's sketch is in the tab Uno2.ino; its replies come back as lines and are printed.",
    try: "add a command B that answers with the state of the second Uno's button (D2).",
    extra: {
      "Uno2.ino": C`
// The second Uno: obeys the board's commands on its Serial (1: LED on, 0: LED off, R: read the knob).
void setup() {
  Serial.begin(9600);
  pinMode(13, OUTPUT);
}

void loop() {
  if (Serial.available()) {
    char c = Serial.read();
    if (c == '1') { digitalWrite(13, HIGH); Serial.println("LED on"); }
    else if (c == '0') { digitalWrite(13, LOW); Serial.println("LED off"); }
    else if (c == 'R') { Serial.print("Knob "); Serial.println(analogRead(A0)); }
  }
}
`,
    },
    code: C`
// Two Unos: this one sends commands to a second Uno (its sketch is in the tab Uno2.ino) and prints its replies.
#include <SoftwareSerial.h>

SoftwareSerial link(10, 11);     // RX (from the second Uno's TX), TX (to its RX)
const char COMMANDS[] = {'1', 'R', '0', 'R'};
int next = 0;

void setup() {
  Serial.begin(9600);
  link.begin(9600);
  Serial.println("Talking to the second Uno");
  delay(500);
}

void loop() {
  char c = COMMANDS[next];
  next = (next + 1) % 4;
  Serial.print("Sent ");
  Serial.println(c);
  link.print(c);
  unsigned long t = millis();
  while (millis() - t < 700) {
    if (link.available()) {
      String reply = link.readStringUntil('\n');
      reply.trim();
      Serial.print("  It says: ");
      Serial.println(reply);
    }
  }
}
`,
  },
  {
    id: "esp01", group: "RFID, IR and wireless", title: "Uno + ESP-01: to the cloud by AT commands", file: "Esp01Cloud.ino",
    parts: [P("esp01", { tx: "D2", rx: "D3" }), P("lm35", { o: "A0" })],
    aim: "An ESP-01 (ESP8266 with its AT firmware) on SoftwareSerial (D2, D3): AT+CWJAP joins the Wi-Fi, AT+CIPSTART opens a TCP connection to api.thingspeak.com, AT+CIPSEND sends an HTTP GET with the LM35's temperature, every 20 seconds. Everything the module says is printed.",
    try: "put your channel's Write API key in KEY; read the module's answers (OK, CONNECT, SEND OK, +IPD ...).",
    code: C`
// Uno + ESP-01: the LM35's temperature to a cloud channel with AT commands, every 20 seconds.
#include <SoftwareSerial.h>

SoftwareSerial esp(2, 3);                    // RX (from the ESP-01's TX), TX (to its RX)
const String KEY = "YOUR_WRITE_API_KEY";

void listen(unsigned long ms) {             // print what the module says for a while
  unsigned long t = millis();
  while (millis() - t < ms) while (esp.available()) Serial.write(esp.read());
}

void at(const String& command, unsigned long ms) {
  esp.println(command);
  listen(ms);
}

void setup() {
  Serial.begin(9600);
  esp.begin(9600);
  at("AT", 500);
  at("AT+CWMODE=1", 500);
  at("AT+CWJAP=\"FoCT-IoT-Lab\",\"iotlab123\"", 4000);
  at("AT+CIFSR", 800);
}

void loop() {
  float celsius = analogRead(A0) * 500.0 / 1023;
  String get = "GET /update?api_key=" + KEY + "&field1=" + String(celsius, 1) +
               " HTTP/1.1\r\nHost: api.thingspeak.com\r\nConnection: close\r\n\r\n";
  at("AT+CIPSTART=\"TCP\",\"api.thingspeak.com\",80", 2000);
  at("AT+CIPSEND=" + String(get.length()), 500);
  esp.print(get);
  listen(3000);
  delay(20000);
}
`,
  },
  {
    id: "hc05", group: "RFID, IR and wireless", title: "Bluetooth (HC-05): a phone switches an LED", file: "Bluetooth.ino",
    parts: [P("hc05", { tx: "D10", rx: "D11" }), P("led", { a: "D13" }, { color: "yellow" }), P("lm35", { o: "A0" })],
    aim: "An HC-05 on SoftwareSerial (D10, D11) is paired with a phone: 1 from the phone switches the LED on, 0 off, T asks for the temperature; each answer goes back to the phone.",
    try: "use the phone's buttons on the module; add a command that blinks the LED.",
    code: C`
// Bluetooth: an HC-05 (TXD to D10, RXD to D11) and a phone: 1 = LED on, 0 = LED off, T = the temperature.
#include <SoftwareSerial.h>

SoftwareSerial bt(10, 11);
const int LED = 13;

void setup() {
  Serial.begin(9600);
  bt.begin(9600);
  pinMode(LED, OUTPUT);
  bt.println("Hello from the Uno. Send 1, 0 or T");
}

void loop() {
  if (bt.available()) {
    char c = bt.read();
    if (c == '1') { digitalWrite(LED, HIGH); bt.println("LED ON"); }
    else if (c == '0') { digitalWrite(LED, LOW); bt.println("LED OFF"); }
    else if (c == 'T' || c == 't') {
      float celsius = analogRead(A0) * 500.0 / 1023;
      bt.print("Temperature ");
      bt.print(celsius, 1);
      bt.println(" C");
    }
    if (c > ' ') { Serial.print("From the phone: "); Serial.println(c); }
  }
}
`,
  },
  {
    id: "parking", group: "Projects", title: "Parking sensor", file: "ParkingSensor.ino",
    parts: [P("ultrasonic", { trig: "D9", echo: "D10" }), P("led", { a: "D5" }, { color: "green" }), P("led", { a: "D6" }, { color: "yellow" }), P("led", { a: "D7" }, { color: "red" }), P("buzzer", { s: "D8" })],
    aim: "The nearer the object, the faster the beeps; green, yellow and red LEDs show the zone.",
    try: "slide the object closer and closer.",
    code: C`
// A parking sensor: the nearer the object, the faster the beeps; green, yellow and red show the zone.
const int TRIG = 9, ECHO = 10, BUZZER = 8, GREEN = 5, YELLOW = 6, RED = 7;

long distanceCm() {
  digitalWrite(TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);
  unsigned long us = pulseIn(ECHO, HIGH, 30000);
  return us ? us / 58 : 999;
}

void setup() {
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  pinMode(GREEN, OUTPUT);
  pinMode(YELLOW, OUTPUT);
  pinMode(RED, OUTPUT);
}

void loop() {
  long cm = distanceCm();
  digitalWrite(GREEN, cm >= 100);
  digitalWrite(YELLOW, cm >= 30 && cm < 100);
  digitalWrite(RED, cm < 30);
  if (cm < 10) { tone(BUZZER, 1500); delay(100); }               // very close: a steady tone
  else if (cm < 100) { tone(BUZZER, 1500, 60); delay(60 + cm * 4); }
  else { noTone(BUZZER); delay(100); }
}
`,
  },
  {
    id: "irrigation", group: "Projects", title: "Smart irrigation", file: "SmartIrrigation.ino", parts: [P("soil", { o: "A0" }), P("relay", { in: "D7" })],
    aim: "A pump on a relay runs while the soil is dry and stops once it is wet enough, with two thresholds.",
    try: "dry the soil (lower the moisture), then water it.",
    code: C`
// Smart irrigation: the pump (on a relay) runs while the soil is dry, and stops once it is wet enough.
const int SOIL = A0, PUMP = 7;
const int DRY = 700, WET = 450;        // dry soil reads high
bool pumping = false;

void setup() {
  pinMode(PUMP, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int soil = analogRead(SOIL);
  if (!pumping && soil > DRY) { pumping = true; Serial.println("Soil dry: pump on"); }
  if (pumping && soil < WET) { pumping = false; Serial.println("Soil wet: pump off"); }
  digitalWrite(PUMP, pumping ? HIGH : LOW);
  Serial.print("soil:");
  Serial.println(soil);
  delay(500);
}
`,
  },
  {
    id: "doorlock", group: "Projects", title: "Keypad door lock", file: "DoorLock.ino",
    parts: [P("keypad", { r1: "D9", r2: "D8", r3: "D7", r4: "D6", c1: "D5", c2: "D4", c3: "D3", c4: "D2" }), P("servo", { s: "D10" }), P("lcdi2c", {})],
    aim: "Type the PIN and press #: the right PIN opens the lock (a servo) for 5 seconds; * starts again.",
    try: "type 1234#, then a wrong PIN.",
    code: C`
// A door lock: type the PIN on the keypad and press #. The right PIN opens the lock (the servo)
// for 5 seconds; * clears what was typed.
#include <Keypad.h>
#include <Servo.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>

const char PIN_CODE[] = "1234";
const byte ROWS = 4, COLS = 4;
char keys[ROWS][COLS] = { {'1','2','3','A'}, {'4','5','6','B'}, {'7','8','9','C'}, {'*','0','#','D'} };
byte rowPins[ROWS] = {9, 8, 7, 6};
byte colPins[COLS] = {5, 4, 3, 2};
Keypad keypad = Keypad(makeKeymap(keys), rowPins, colPins, ROWS, COLS);
Servo lock;
LiquidCrystal_I2C lcd(0x27, 16, 2);
String typed = "";

void prompt() {
  lcd.clear();
  lcd.print("Enter PIN:");
  lcd.setCursor(0, 1);
  typed = "";
}

void setup() {
  lock.attach(10);
  lock.write(0);               // locked
  lcd.init();
  lcd.backlight();
  prompt();
}

void loop() {
  char k = keypad.getKey();
  if (!k) return;
  if (k == '*') { prompt(); return; }
  if (k == '#') {
    lcd.clear();
    if (typed == PIN_CODE) {
      lcd.print("Welcome!");
      lock.write(90);          // open
      delay(5000);
      lock.write(0);
    } else {
      lcd.print("Wrong PIN");
      delay(1500);
    }
    prompt();
    return;
  }
  if (typed.length() < 8) { typed += k; lcd.print('*'); }
}
`,
  },
  {
    id: "weather", group: "Projects", title: "Weather station", file: "WeatherStation.ino", parts: [P("dht", { d: "D2" }), P("ldr", { o: "A0" }), P("oled", {})],
    aim: "Temperature, humidity (DHT11) and light (LDR) on the OLED every 2 seconds.",
    try: "change the sensors' values and wait for the next reading.",
    code: C`
// A weather station: temperature and humidity (DHT11) and light (LDR) on the OLED, every 2 seconds.
#include <DHT.h>
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

DHT dht(2, DHT11);
Adafruit_SSD1306 oled(128, 64, &Wire, -1);

void setup() {
  dht.begin();
  oled.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  oled.setTextColor(SSD1306_WHITE);
}

void loop() {
  float t = dht.readTemperature();
  float h = dht.readHumidity();
  int light = analogRead(A0);
  oled.clearDisplay();
  oled.setTextSize(1);
  oled.setCursor(0, 0);
  oled.println("Weather station");
  oled.drawLine(0, 10, 127, 10, SSD1306_WHITE);
  oled.setTextSize(2);
  oled.setCursor(0, 16);
  if (isnan(t)) oled.print("--");
  else { oled.print(t, 1); oled.print(" C"); }
  oled.setCursor(0, 36);
  if (!isnan(h)) { oled.print(h, 0); oled.print("% RH"); }
  oled.setTextSize(1);
  oled.setCursor(0, 56);
  oled.print("Light: ");
  oled.print(map(light, 0, 1023, 0, 100));
  oled.print("%");
  oled.display();
  delay(2000);
}
`,
  },
  // ------------------------------------------------------------------------------------------------ ESP32 and Wi-Fi
  {
    id: "esp32blink", group: "ESP32 and Wi-Fi", board: "esp32", title: "ESP32: blink, and the Wi-Fi networks around", file: "Esp32Blink.ino", parts: [P("led", { a: "GPIO4" }, { color: "green" })],
    aim: "The ESP32's own blue LED (GPIO2) and an LED on GPIO4 blink in turn; at the start the sketch scans for Wi-Fi networks and lists them with their signal strength.",
    try: "change the blink to 200 ms, or print WiFi.RSSI(i) as bars.",
    code: C`
// ESP32: the board's LED (GPIO2) and an LED on GPIO4 blink in turn, after a scan of the Wi-Fi networks around.
#include <WiFi.h>

const int BOARD_LED = 2, LED = 4;

void setup() {
  Serial.begin(115200);
  pinMode(BOARD_LED, OUTPUT);
  pinMode(LED, OUTPUT);
  WiFi.mode(WIFI_STA);
  Serial.println("Scanning for Wi-Fi networks...");
  int n = WiFi.scanNetworks();
  for (int i = 0; i < n; i++) {
    Serial.print(i + 1);
    Serial.print(". ");
    Serial.print(WiFi.SSID(i));
    Serial.print("  (");
    Serial.print(WiFi.RSSI(i));
    Serial.println(" dBm)");
  }
}

void loop() {
  digitalWrite(BOARD_LED, HIGH);
  digitalWrite(LED, LOW);
  delay(500);
  digitalWrite(BOARD_LED, LOW);
  digitalWrite(LED, HIGH);
  delay(500);
}
`,
  },
  {
    id: "esp32thingspeak", group: "ESP32 and Wi-Fi", board: "esp32", title: "ESP32: temperature to the cloud (HTTP, ThingSpeak)", file: "Esp32ThingSpeak.ino",
    parts: [P("dht", { d: "GPIO15" }, { model: "DHT22", t: 28, h: 55 })],
    aim: "Join the Wi-Fi, then every 20 seconds send the DHT22's temperature and humidity to a cloud channel with an HTTP GET (the ThingSpeak API: /update?api_key=...&field1=...&field2=...). The lab cloud answers for api.thingspeak.com.",
    try: "make a channel in the Cloud view (two fields), put its Write API key in the sketch, run it, and watch the chart grow.",
    code: C`
// ESP32 -> the cloud: the DHT22's temperature and humidity to a ThingSpeak-style channel every 20 seconds.
// Make a channel in the Cloud view (fields: Temperature, Humidity) and put its Write API key below.
#include <WiFi.h>
#include <HTTPClient.h>
#include <DHT.h>

const char* SSID = "FoCT-IoT-Lab";
const char* PASSWORD = "iotlab123";
const char* WRITE_KEY = "YOUR_WRITE_API_KEY";

DHT dht(15, DHT22);

void setup() {
  Serial.begin(115200);
  dht.begin();
  WiFi.begin(SSID, PASSWORD);
  Serial.print("Connecting to Wi-Fi");
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println();
  Serial.print("Connected, IP address ");
  Serial.println(WiFi.localIP());
}

void loop() {
  float t = dht.readTemperature(), h = dht.readHumidity();
  if (isnan(t) || isnan(h)) {
    Serial.println("No reading from the DHT22");
  } else {
    String url = String("http://api.thingspeak.com/update?api_key=") + WRITE_KEY +
                 "&field1=" + String(t, 1) + "&field2=" + String(h, 0);
    HTTPClient http;
    http.begin(url);
    int code = http.GET();
    String reply = http.getString();
    http.end();
    Serial.print("T = "); Serial.print(t, 1); Serial.print(" C, H = "); Serial.print(h, 0);
    Serial.print(" %  ->  HTTP "); Serial.print(code);
    if (reply == "0") Serial.println(", refused: check the Write API key");
    else { Serial.print(", entry "); Serial.println(reply); }
  }
  delay(20000);   // ThingSpeak takes one update every 15 seconds at most
}
`,
  },
  {
    id: "esp32mqtt", group: "ESP32 and Wi-Fi", board: "esp32", title: "ESP32: MQTT, an LED by message and a button that publishes", file: "Esp32Mqtt.ino",
    parts: [P("led", { a: "GPIO4" }, { color: "red" }), P("button", { s: "GPIO18" }, { bounce: "no" }), P("pot", { w: "GPIO34" })],
    aim: "An MQTT client (PubSubClient): it subscribes to foct/<your id>/led and switches its LED on ON and off on OFF, publishes PRESSED to foct/<your id>/button when the button is pressed, and the knob's value to foct/<your id>/knob every 5 seconds.",
    try: "in the Cloud view, publish ON and OFF to the LED's topic, and watch the knob's topic while you turn it.",
    code: C`
// ESP32 + MQTT (the lab's broker): an LED switched by messages, a button and a knob that publish.
// Topics: foct/<ID>/led (ON or OFF, to the board), foct/<ID>/button and foct/<ID>/knob (from it). Put your own ID.
#include <WiFi.h>
#include <PubSubClient.h>

const char* ID = "student1";
const int LED = 4, BUTTON = 18, KNOB = 34;

WiFiClient net;
PubSubClient mqtt(net);
String topicLed, topicButton, topicKnob;

void message(char* topic, byte* payload, unsigned int length) {
  String text;
  for (unsigned int i = 0; i < length; i++) text += (char)payload[i];
  Serial.print("Message on "); Serial.print(topic); Serial.print(": "); Serial.println(text);
  if (text == "ON") digitalWrite(LED, HIGH);
  else if (text == "OFF") digitalWrite(LED, LOW);
}

void connect() {
  while (!mqtt.connected()) {
    Serial.print("Connecting to the MQTT broker... ");
    if (mqtt.connect(ID)) {
      Serial.println("connected");
      mqtt.subscribe(topicLed.c_str());
    } else {
      Serial.println("failed, trying again");
      delay(2000);
    }
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(LED, OUTPUT);
  pinMode(BUTTON, INPUT_PULLUP);
  topicLed = String("foct/") + ID + "/led";
  topicButton = String("foct/") + ID + "/button";
  topicKnob = String("foct/") + ID + "/knob";
  WiFi.begin("FoCT-IoT-Lab", "iotlab123");
  while (WiFi.status() != WL_CONNECTED) delay(300);
  mqtt.setServer("broker.hivemq.com", 1883);
  mqtt.setCallback(message);
}

bool wasPressed = false;
unsigned long lastKnob = 0;

void loop() {
  connect();
  mqtt.loop();
  bool pressed = digitalRead(BUTTON) == LOW;
  if (pressed && !wasPressed) {
    mqtt.publish(topicButton.c_str(), "PRESSED");
    Serial.println("Published PRESSED");
  }
  wasPressed = pressed;
  if (millis() - lastKnob >= 5000) {
    lastKnob = millis();
    String v = String(analogRead(KNOB));
    mqtt.publish(topicKnob.c_str(), v.c_str());
  }
  delay(20);
}
`,
  },
  {
    id: "esp32web", group: "ESP32 and Wi-Fi", board: "esp32", title: "ESP32: a web page switches two LEDs", file: "Esp32WebLeds.ino",
    parts: [P("led", { a: "GPIO4" }, { color: "red" }), P("led", { a: "GPIO5" }, { color: "green" })],
    aim: "The ESP32 runs a web server: its page shows two LEDs' states with links that switch them (/led1/on, /led1/off ...). The lab's Web page view is the browser.",
    try: "open the Web page view and click the links; add a third LED.",
    code: C`
// ESP32 web server: a page with two LEDs, each switched by a link. Open the Web page view to use it.
#include <WiFi.h>
#include <WebServer.h>

const int LED1 = 4, LED2 = 5;
WebServer server(80);

String page() {
  String s = "<!DOCTYPE html><html><head><title>ESP32 LEDs</title></head><body style='font-family:sans-serif'>";
  s += "<h1>ESP32 LED control</h1>";
  s += "<p>LED 1 (red) is <b>" + String(digitalRead(LED1) ? "ON" : "OFF") + "</b>: <a href='/led1/on'>on</a> | <a href='/led1/off'>off</a></p>";
  s += "<p>LED 2 (green) is <b>" + String(digitalRead(LED2) ? "ON" : "OFF") + "</b>: <a href='/led2/on'>on</a> | <a href='/led2/off'>off</a></p>";
  return s + "</body></html>";
}

void show() { server.send(200, "text/html", page()); }

void setup() {
  Serial.begin(115200);
  pinMode(LED1, OUTPUT);
  pinMode(LED2, OUTPUT);
  WiFi.begin("FoCT-IoT-Lab", "iotlab123");
  while (WiFi.status() != WL_CONNECTED) delay(300);
  Serial.print("Open http://");
  Serial.println(WiFi.localIP());
  server.on("/", show);
  server.on("/led1/on", []() { digitalWrite(LED1, HIGH); show(); });
  server.on("/led1/off", []() { digitalWrite(LED1, LOW); show(); });
  server.on("/led2/on", []() { digitalWrite(LED2, HIGH); show(); });
  server.on("/led2/off", []() { digitalWrite(LED2, LOW); show(); });
  server.onNotFound([]() { server.send(404, "text/plain", "Not found"); });
  server.begin();
}

void loop() {
  server.handleClient();
}
`,
  },
  {
    id: "esp32dash", group: "ESP32 and Wi-Fi", board: "esp32", title: "ESP32: a live sensor page and a JSON API", file: "Esp32SensorPage.ino",
    parts: [P("dht", { d: "GPIO15" }, { model: "DHT22", t: 26, h: 60 }), P("ldr", { o: "GPIO34" }, { lux: 400 })],
    aim: "A web page with the temperature, humidity and light that reloads itself every 3 seconds, and /api, the same readings as JSON for other programs.",
    try: "visit /api in the Web page view; change the sensors and watch the page follow.",
    code: C`
// ESP32: a sensor page that refreshes itself, and the readings as JSON at /api.
#include <WiFi.h>
#include <WebServer.h>
#include <DHT.h>

DHT dht(15, DHT22);
WebServer server(80);
const int LDR = 34;

void setup() {
  Serial.begin(115200);
  dht.begin();
  WiFi.begin("FoCT-IoT-Lab", "iotlab123");
  while (WiFi.status() != WL_CONNECTED) delay(300);
  Serial.print("Sensor page: http://");
  Serial.println(WiFi.localIP());
  server.on("/", []() {
    String s = "<html><head><meta http-equiv='refresh' content='3'><title>Sensors</title></head><body style='font-family:sans-serif'>";
    s += "<h2>Room readings</h2><table border='1' cellpadding='6'>";
    s += "<tr><td>Temperature</td><td>" + String(dht.readTemperature(), 1) + " &deg;C</td></tr>";
    s += "<tr><td>Humidity</td><td>" + String(dht.readHumidity(), 0) + " %</td></tr>";
    s += "<tr><td>Light</td><td>" + String(analogRead(LDR) * 100 / 4095) + " %</td></tr></table>";
    s += "<p>Updated every 3 s. JSON: <a href='/api'>/api</a></p></body></html>";
    server.send(200, "text/html", s);
  });
  server.on("/api", []() {
    String j = "{\"temperature\":" + String(dht.readTemperature(), 1) + ",\"humidity\":" + String(dht.readHumidity(), 0) +
               ",\"light\":" + String(analogRead(LDR) * 100 / 4095) + "}";
    server.send(200, "application/json", j);
  });
  server.begin();
}

void loop() {
  server.handleClient();
}
`,
  },
  {
    id: "esp32servo", group: "ESP32 and Wi-Fi", board: "esp32", title: "ESP32: a servo from a web form", file: "Esp32WebServo.ino", parts: [P("servo", { s: "GPIO13" })],
    aim: "A web page with a form: the angle typed in it (0 to 180) goes to /set?angle=..., and the servo turns to it.",
    try: "type 30, then 150, in the Web page view.",
    code: C`
// ESP32: a servo set from a web form (/set?angle=...).
#include <WiFi.h>
#include <WebServer.h>
#include <ESP32Servo.h>

WebServer server(80);
Servo servo;
int angle = 90;

void show() {
  String s = "<html><body style='font-family:sans-serif'><h2>Servo at " + String(angle) + "&deg;</h2>";
  s += "<form action='/set'>Angle (0-180): <input name='angle' value='" + String(angle) + "'> <input type='submit' value='Turn'></form></body></html>";
  server.send(200, "text/html", s);
}

void setup() {
  Serial.begin(115200);
  servo.attach(13);
  servo.write(angle);
  WiFi.begin("FoCT-IoT-Lab", "iotlab123");
  while (WiFi.status() != WL_CONNECTED) delay(300);
  server.on("/", show);
  server.on("/set", []() {
    if (server.hasArg("angle")) {
      angle = constrain(server.arg("angle").toInt(), 0, 180);
      servo.write(angle);
      Serial.print("Servo to ");
      Serial.println(angle);
    }
    show();
  });
  server.begin();
}

void loop() {
  server.handleClient();
}
`,
  },
  {
    id: "esp32weather", group: "ESP32 and Wi-Fi", board: "esp32", title: "ESP32: a weather node (BMP180, OLED and the cloud)", file: "Esp32WeatherNode.ino",
    parts: [P("bmp180", {}, { temp: 24, hpa: 1004 }), P("oled", {})],
    aim: "The BMP180's temperature and pressure on the OLED every 2 seconds, and to a cloud channel (the ThingSpeak library: setField and writeFields) every 20 seconds.",
    try: "put your channel's number and Write API key in it; move the pressure slider and see the altitude change.",
    code: C`
// ESP32 weather node: BMP180 -> OLED (every 2 s) and -> the cloud with the ThingSpeak library (every 20 s).
#include <WiFi.h>
#include <Wire.h>
#include <Adafruit_BMP085.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <ThingSpeak.h>

unsigned long CHANNEL = 1;                       // your channel's number
const char* WRITE_KEY = "YOUR_WRITE_API_KEY";    // and its Write API key

Adafruit_BMP085 bmp;
Adafruit_SSD1306 oled(128, 64, &Wire, -1);
WiFiClient client;
unsigned long lastSend = 0;

void setup() {
  Serial.begin(115200);
  if (!bmp.begin()) Serial.println("No BMP180 found");
  oled.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  oled.setTextColor(SSD1306_WHITE);
  WiFi.begin("FoCT-IoT-Lab", "iotlab123");
  while (WiFi.status() != WL_CONNECTED) delay(300);
  ThingSpeak.begin(client);
}

void loop() {
  float t = bmp.readTemperature();
  float hpa = bmp.readPressure() / 100.0;
  float alt = bmp.readAltitude();
  oled.clearDisplay();
  oled.setTextSize(1);
  oled.setCursor(0, 0);
  oled.println("Weather node");
  oled.setTextSize(2);
  oled.setCursor(0, 16);
  oled.print(t, 1); oled.println(" C");
  oled.print(hpa, 0); oled.println(" hPa");
  oled.setTextSize(1);
  oled.print("Altitude "); oled.print(alt, 0); oled.println(" m");
  oled.display();
  Serial.print("T "); Serial.print(t, 1); Serial.print(" C, P "); Serial.print(hpa, 1); Serial.println(" hPa");
  if (millis() - lastSend >= 20000 || lastSend == 0) {
    lastSend = millis();
    ThingSpeak.setField(1, t);
    ThingSpeak.setField(2, hpa);
    int code = ThingSpeak.writeFields(CHANNEL, WRITE_KEY);
    Serial.println(code == 200 ? "Sent to the cloud" : "The cloud refused it: check the channel and key");
  }
  delay(2000);
}
`,
  },
  // ------------------------------------------------------------------------------------------------ Raspberry Pi
  {
    id: "piblink", group: "Raspberry Pi (Python)", board: "pi", title: "Pi: blink an LED (gpiozero)", file: "blink.py", parts: [P("led", { a: "GPIO17" }, { color: "red" })],
    aim: "Python on the Raspberry Pi: gpiozero's LED on GPIO17 (header pin 11) blinks, on half a second and off half a second, while the program waits with pause().",
    try: "change the times; use led.on(), sleep() and led.off() in a loop instead of blink().",
    code: C`
# Raspberry Pi: an LED on GPIO17 (pin 11, through a 220 ohm resistor to GND) blinks.
from gpiozero import LED
from signal import pause

led = LED(17)
led.blink(on_time=0.5, off_time=0.5)   # blinks by itself, in the background
print("Blinking on GPIO17: press Stop to end")
pause()                                 # wait here (a real Pi: until Ctrl+C)
`,
  },
  {
    id: "pibutton", group: "Raspberry Pi (Python)", board: "pi", title: "Pi: a button switches an LED", file: "button_led.py",
    parts: [P("button", { s: "GPIO27" }, { color: "green" }), P("led", { a: "GPIO17" }, { color: "yellow" })],
    aim: "gpiozero's Button on GPIO27 (to GND: its pull-up is on) and LED on GPIO17: each press toggles the LED and prints how many presses so far. bounce_time ignores the contacts' bouncing.",
    try: "take out bounce_time and press a few times: a real button's contacts bounce.",
    code: C`
# Raspberry Pi: each press of the button on GPIO27 switches the LED on GPIO17 on or off.
from gpiozero import LED, Button
from signal import pause

led = LED(17)
button = Button(27, bounce_time=0.05)   # to GND; gpiozero turns the pull-up on
presses = 0

def pressed():
    global presses
    presses += 1
    led.toggle()
    print("Press", presses, "- the LED is", "on" if led.is_lit else "off")

button.when_pressed = pressed
print("Press the button")
pause()
`,
  },
  {
    id: "pitraffic", group: "Raspberry Pi (Python)", board: "pi", title: "Pi: a pedestrian crossing (TrafficLights)", file: "crossing.py",
    parts: [P("led", { a: "GPIO5" }, { color: "red" }), P("led", { a: "GPIO6" }, { color: "yellow" }), P("led", { a: "GPIO13" }, { color: "green" }), P("button", { s: "GPIO27" }), P("buzzer", { s: "GPIO19" })],
    aim: "gpiozero's TrafficLights (red GPIO5, amber GPIO6, green GPIO13) stay green; a press of the button on GPIO27 starts the cycle: amber, then red with beeps while people cross, then green again.",
    try: "make the crossing time longer, or beep faster at its end.",
    code: C`
# Raspberry Pi: a pedestrian crossing. Green until the button is pressed; then amber, red (with beeps), green.
from gpiozero import TrafficLights, Button, Buzzer
from time import sleep

lights = TrafficLights(5, 6, 13)        # red, amber, green
button = Button(27)
buzzer = Buzzer(19)

lights.green.on()
print("Green for cars. Press the button to cross.")
while True:
    button.wait_for_press()
    print("Button pressed")
    sleep(1)
    lights.green.off()
    lights.amber.on()
    sleep(2)
    lights.amber.off()
    lights.red.on()
    print("Red: cross now")
    for _ in range(5):                  # beeps while the people cross
        buzzer.on()
        sleep(0.2)
        buzzer.off()
        sleep(0.8)
    lights.red.off()
    lights.green.on()
    print("Green again")
`,
  },
  {
    id: "pidimmer", group: "Raspberry Pi (Python)", board: "pi", title: "Pi: a knob dims an LED (MCP3008, PWM)", file: "dimmer.py",
    parts: [P("pot", { w: "CH0" }, { value: 30 }), P("led", { a: "GPIO18" }, { color: "blue" })],
    aim: "The Pi has no analog inputs: the board's MCP3008 (on SPI) reads the knob on CH0 as 0 to 1, and a PWMLED on GPIO18 takes that as its brightness (led.source = pot). The value is printed every second.",
    try: "use led.value = pot.value in a loop instead of source, or light the LED only above half.",
    code: C`
# Raspberry Pi: the knob (on the MCP3008's CH0) sets the brightness of a PWM LED on GPIO18.
from gpiozero import MCP3008, PWMLED
from time import sleep

pot = MCP3008(channel=0)        # 0.0 (0 V) to 1.0 (3.3 V)
led = PWMLED(18)
led.source = pot                # the LED follows the knob, by itself

while True:
    print("Knob %.2f  (%d of 1023, %.2f V)" % (pot.value, pot.raw_value, pot.voltage))
    sleep(1)
`,
  },
  {
    id: "pipir", group: "Raspberry Pi (Python)", board: "pi", title: "Pi: motion alarm (PIR) with a time log", file: "motion_alarm.py",
    parts: [P("pir", { o: "GPIO4" }), P("buzzer", { s: "GPIO19" }), P("led", { a: "GPIO17" }, { color: "red" })],
    aim: "A MotionSensor on GPIO4: when something moves, the LED lights, the buzzer beeps three times and the time is printed; when it stops, the LED goes off.",
    try: "count the alarms, and print how long each motion lasted.",
    code: C`
# Raspberry Pi: a PIR motion sensor on GPIO4 sets off an LED and three beeps, and logs the time.
from gpiozero import MotionSensor, Buzzer, LED
from signal import pause
from datetime import datetime

pir = MotionSensor(4)
buzzer = Buzzer(19)
led = LED(17)

def moved():
    led.on()
    print("Motion at", datetime.now().strftime("%H:%M:%S"))
    buzzer.beep(on_time=0.1, off_time=0.1, n=3)

def still():
    led.off()
    print("All quiet")

pir.when_motion = moved
pir.when_no_motion = still
print("Watching for motion...")
pause()
`,
  },
  {
    id: "pidistance", group: "Raspberry Pi (Python)", board: "pi", title: "Pi: distance on an I2C LCD", file: "distance_lcd.py",
    parts: [P("ultrasonic", { trig: "GPIO23", echo: "GPIO24" }, { cm: 35 }), P("lcdi2c", {})],
    aim: "gpiozero's DistanceSensor (HC-SR04: trigger GPIO23, echo GPIO24) measures the distance, and RPLCD shows it on a 16x2 I2C LCD every half second, with \"Too close!\" under 10 cm.",
    try: "change the sensor's distance; show a bar of # that grows with it.",
    code: C`
# Raspberry Pi: the HC-SR04's distance on a 16x2 I2C LCD (PCF8574 backpack at 0x27).
from gpiozero import DistanceSensor
from RPLCD.i2c import CharLCD
from time import sleep

sensor = DistanceSensor(echo=24, trigger=23, max_distance=4)
lcd = CharLCD("PCF8574", 0x27, cols=16, rows=2)

while True:
    cm = sensor.distance * 100
    lcd.clear()
    lcd.write_string("Distance %.1f cm" % cm)
    lcd.cursor_pos = (1, 0)
    lcd.write_string("Too close!" if cm < 10 else "OK")
    print("%.1f cm" % cm)
    sleep(0.5)
`,
  },
  {
    id: "picloud", group: "Raspberry Pi (Python)", board: "pi", title: "Pi: temperature to the cloud (requests)", file: "dht_cloud.py",
    parts: [P("dht", { d: "GPIO4" }, { model: "DHT11", t: 29, h: 62 })],
    aim: "adafruit_dht reads the DHT11 on GPIO4; requests sends temperature and humidity to a cloud channel (the ThingSpeak API) every 20 seconds and prints the entry number it got back.",
    try: "make a channel in the Cloud view and put its Write API key in WRITE_KEY.",
    code: C`
# Raspberry Pi: DHT11 readings to a ThingSpeak-style channel with requests, every 20 seconds.
import adafruit_dht
import board
import requests
import time

WRITE_KEY = "YOUR_WRITE_API_KEY"        # the channel's Write API key (the Cloud view)
dht = adafruit_dht.DHT11(board.D4)

while True:
    try:
        t, h = dht.temperature, dht.humidity
    except RuntimeError as e:           # a DHT's reading fails now and then: try again
        print("Reading failed:", e)
        time.sleep(2)
        continue
    r = requests.get("https://api.thingspeak.com/update", params={"api_key": WRITE_KEY, "field1": t, "field2": h})
    print("T = %.1f C, H = %.0f %%  ->  entry %s" % (t, h, r.text) if r.text != "0" else "Refused: check the Write API key")
    time.sleep(20)
`,
  },
  {
    id: "piflask", group: "Raspberry Pi (Python)", board: "pi", title: "Pi: a web page (Flask) for an LED and a sensor", file: "web_led.py",
    parts: [P("led", { a: "GPIO17" }, { color: "green" }), P("lm35", { o: "CH0" })],
    aim: "Flask on the Pi: the page at / shows the LED's state and the LM35's temperature (on the MCP3008's CH0) with links /on and /off; /api gives both as JSON.",
    try: "open the Web page view (port 5000); add a page that blinks the LED.",
    code: C`
# Raspberry Pi + Flask: a page that switches an LED (GPIO17) and shows the temperature (LM35 on the MCP3008's CH0).
from flask import Flask, jsonify
from gpiozero import LED, MCP3008

app = Flask(__name__)
led = LED(17)
lm35 = MCP3008(channel=0)

def temperature():
    return lm35.voltage * 100       # the LM35 gives 10 mV per degree

@app.route("/")
def home():
    state = "ON" if led.is_lit else "OFF"
    return ("<h1>Pi control</h1><p>The LED is <b>%s</b>: <a href='/on'>on</a> | <a href='/off'>off</a></p>"
            "<p>Temperature: %.1f &deg;C</p>" % (state, temperature()))

@app.route("/on")
def on():
    led.on()
    return home()

@app.route("/off")
def off():
    led.off()
    return home()

@app.route("/api")
def api():
    return jsonify(led=led.is_lit, temperature=round(temperature(), 1))

app.run(host="0.0.0.0", port=5000)
`,
  },
  {
    id: "pimqtt", group: "Raspberry Pi (Python)", board: "pi", title: "Pi: MQTT (paho), readings out and commands in", file: "mqtt_node.py",
    parts: [P("led", { a: "GPIO17" }, { color: "red" }), P("pot", { w: "CH0" }, { value: 40 })],
    aim: "paho-mqtt: the Pi publishes the knob's value to foct/<id>/knob every 2 seconds and obeys ON and OFF sent to foct/<id>/led; its callbacks run while the main loop sleeps.",
    try: "send ON and OFF from the Cloud view's MQTT; subscribe there to the knob's topic.",
    code: C`
# Raspberry Pi + MQTT: publish the knob, obey ON / OFF for the LED. Change ID to your own.
import paho.mqtt.client as mqtt
from gpiozero import LED, MCP3008
import time

ID = "student1"
led = LED(17)
knob = MCP3008(channel=0)

def on_connect(client, userdata, flags, reason_code, properties):
    print("Connected to the broker")
    client.subscribe("foct/%s/led" % ID)

def on_message(client, userdata, msg):
    text = msg.payload.decode()
    print("Got", text, "on", msg.topic)
    if text == "ON":
        led.on()
    elif text == "OFF":
        led.off()

client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, "pi-" + ID)
client.on_connect = on_connect
client.on_message = on_message
client.connect("broker.hivemq.com", 1883, 60)
client.loop_start()                      # its network loop, in the background

while True:
    value = round(knob.value, 2)
    client.publish("foct/%s/knob" % ID, value)
    print("Published", value)
    time.sleep(2)
`,
  },
  {
    id: "pirfid", group: "Raspberry Pi (Python)", board: "pi", title: "Pi: RFID attendance", file: "attendance.py",
    parts: [P("rfid", { ss: "GPIO8", rst: "GPIO25" })],
    aim: "SimpleMFRC522 reads the cards (the RC522 on SPI0, CE0); each card's number is looked up in a dictionary of names, and the name and time are logged, at most once a minute each.",
    try: "put your card's number in STUDENTS (it is printed the first time) with your name.",
    code: C`
# Raspberry Pi: RFID attendance. Each card's number is matched to a name and logged with the time.
from mfrc522 import SimpleMFRC522
from datetime import datetime
import time

reader = SimpleMFRC522()
STUDENTS = {
    701675277547: "Asha",               # card numbers (printed when an unknown card is read)
    541478112701: "Ravi",
}
last_seen = {}

print("Hold a card on the reader")
while True:
    card = reader.read_id()             # waits for a card
    now = time.time()
    if now - last_seen.get(card, 0) > 60:
        last_seen[card] = now
        name = STUDENTS.get(card)
        stamp = datetime.now().strftime("%H:%M:%S")
        if name:
            print(stamp, "-", name, "is present")
        else:
            print(stamp, "- unknown card", card)
    time.sleep(0.5)
`,
  },
  {
    id: "pigpio", group: "Raspberry Pi (Python)", board: "pi", title: "Pi: RPi.GPIO, a breathing LED and edge detection", file: "rpi_gpio.py",
    parts: [P("led", { a: "GPIO18" }, { color: "white" }), P("button", { s: "GPIO23" })],
    aim: "The RPi.GPIO library: PWM on GPIO18 (100 Hz) fades the LED up and down, and add_event_detect calls a function at each press of the button on GPIO23, with GPIO.cleanup() at the end.",
    try: "change the PWM frequency to 5 Hz and see the flicker; count the presses in the callback.",
    code: C`
# Raspberry Pi with RPi.GPIO: a breathing LED (PWM on GPIO18) and a button on GPIO23 read by edge detection.
import RPi.GPIO as GPIO
import time

GPIO.setmode(GPIO.BCM)
GPIO.setup(18, GPIO.OUT)
GPIO.setup(23, GPIO.IN, pull_up_down=GPIO.PUD_UP)

def pressed(channel):
    print("Button on GPIO", channel, "pressed")

GPIO.add_event_detect(23, GPIO.FALLING, callback=pressed, bouncetime=200)
pwm = GPIO.PWM(18, 100)                 # 100 Hz
pwm.start(0)
try:
    while True:
        for dc in range(0, 101, 5):     # brighter
            pwm.ChangeDutyCycle(dc)
            time.sleep(0.05)
        for dc in range(100, -1, -5):   # dimmer
            pwm.ChangeDutyCycle(dc)
            time.sleep(0.05)
except KeyboardInterrupt:
    pass
finally:
    pwm.stop()
    GPIO.cleanup()
`,
  },
  // ------------------------------------------------------------------------------------------------ Raspberry Pi Pico
  {
    id: "picoblink", group: "Raspberry Pi Pico (MicroPython)", board: "pico", title: "Pico: blink its LED (MicroPython)", file: "pico_blink.py", parts: [],
    aim: "MicroPython on the Pico: machine.Pin(25), the board's own LED, toggled every half second. When the program ends, the Serial Monitor is MicroPython's REPL.",
    try: "stop the loop after 10 blinks, then type led.value(1) in the REPL.",
    code: C`
# Raspberry Pi Pico (MicroPython): the board's LED (GP25) blinks.
from machine import Pin
import time

led = Pin(25, Pin.OUT)
while True:
    led.toggle()
    time.sleep(0.5)
`,
  },
  {
    id: "picobutton", group: "Raspberry Pi Pico (MicroPython)", board: "pico", title: "Pico: a button interrupt counts presses", file: "pico_irq.py",
    parts: [P("button", { s: "GP14" }, { color: "blue", bounce: "no" }), P("led", { a: "GP15" }, { color: "green" })],
    aim: "A button on GP14 (to GND, Pin.PULL_UP) with an interrupt (Pin.irq on the falling edge): each press toggles the LED on GP15 and counts; the main loop prints the count when it changes.",
    try: "debounce it: ignore presses less than 200 ms apart (time.ticks_ms, ticks_diff).",
    code: C`
# Pico: a button interrupt on GP14 toggles the LED on GP15 and counts the presses.
from machine import Pin
import time

led = Pin(15, Pin.OUT)
button = Pin(14, Pin.IN, Pin.PULL_UP)
count = 0

def pressed(pin):
    global count
    count += 1
    led.toggle()

button.irq(trigger=Pin.IRQ_FALLING, handler=pressed)
shown = -1
while True:
    if count != shown:
        shown = count
        print("Presses:", count)
    time.sleep_ms(50)
`,
  },
  {
    id: "picofade", group: "Raspberry Pi Pico (MicroPython)", board: "pico", title: "Pico: a knob dims an LED (ADC and PWM)", file: "pico_dimmer.py",
    parts: [P("pot", { w: "GP26" }, { value: 60 }), P("led", { a: "GP15" }, { color: "white" })],
    aim: "machine.ADC(26) reads the knob as 0 to 65535 (read_u16); machine.PWM on GP15 (1 kHz) takes the same number as its duty (duty_u16): the LED follows the knob.",
    try: "print the voltage (3.3 * value / 65535) instead.",
    code: C`
# Pico: the knob on GP26 (ADC0) sets the LED's brightness (PWM on GP15).
from machine import Pin, PWM, ADC
import time

knob = ADC(26)
led = PWM(Pin(15))
led.freq(1000)

while True:
    value = knob.read_u16()             # 0 .. 65535
    led.duty_u16(value)
    print("Knob:", value, " %.2f V" % (value * 3.3 / 65535))
    time.sleep(0.5)
`,
  },
  {
    id: "picotemp", group: "Raspberry Pi Pico (MicroPython)", board: "pico", title: "Pico: its own temperature sensor", file: "pico_temperature.py", parts: [],
    aim: "The RP2040 has a temperature sensor on ADC 4: its voltage is 0.706 V at 27 °C and falls 1.721 mV for each degree. The program prints the chip's temperature every second.",
    try: "average ten readings before printing.",
    code: C`
# Pico: the RP2040's own temperature sensor (ADC 4).
from machine import ADC
import time

sensor = ADC(4)
while True:
    volts = sensor.read_u16() * 3.3 / 65535
    celsius = 27 - (volts - 0.706) / 0.001721
    print("Chip temperature: %.1f C" % celsius)
    time.sleep(1)
`,
  },
  {
    id: "picolcd", group: "Raspberry Pi Pico (MicroPython)", board: "pico", title: "Pico: an I2C LCD with a module of your own", file: "pico_lcd.py",
    parts: [P("lcdi2c", {}), P("pot", { w: "GP26" }, { value: 45 })],
    aim: "Two tabs: lcd.py, a small driver for the LCD's PCF8574 backpack (4-bit mode over I2C), and the program, which imports it and shows the knob's percentage. I2C(0) uses GP4 (SDA) and GP5 (SCL).",
    try: "add a clear_line() to lcd.py; scan the bus with i2c.scan() first.",
    extra: {
      "lcd.py": C`
# A small driver for a 16x2 LCD with a PCF8574 I2C backpack (written for the lab).
import time

class LCD:
    def __init__(self, i2c, addr=0x27):
        self.i2c, self.addr, self.light = i2c, addr, 0x08
        time.sleep_ms(50)
        for v in (0x30, 0x30, 0x30, 0x20):     # into 4-bit mode
            self._nibble(v, 0)
            time.sleep_ms(5)
        for c in (0x28, 0x0C, 0x06):           # 2 lines; display on; move right
            self.command(c)
        self.clear()

    def _write(self, v):
        self.i2c.writeto(self.addr, bytes([v | self.light]))

    def _nibble(self, v, rs):
        self._write(v | rs | 0x04)             # E high
        self._write((v | rs) & ~0x04)          # E low: the LCD takes it

    def _send(self, v, rs):
        self._nibble(v & 0xF0, rs)
        self._nibble((v << 4) & 0xF0, rs)

    def command(self, c):
        self._send(c, 0)

    def clear(self):
        self.command(0x01)
        time.sleep_ms(2)

    def move_to(self, col, row):
        self.command(0x80 | (col + (0x40 if row else 0)))

    def putstr(self, text):
        for ch in text:
            self._send(ord(ch), 1)
`,
    },
    code: C`
# Pico: the knob's position on an I2C LCD, with the driver in the tab lcd.py.
from machine import I2C, Pin, ADC
from lcd import LCD
import time

i2c = I2C(0, sda=Pin(4), scl=Pin(5), freq=400000)
print("I2C devices:", [hex(a) for a in i2c.scan()])
lcd = LCD(i2c, 0x27)
knob = ADC(26)

lcd.putstr("Hello, Pico!")
while True:
    percent = knob.read_u16() * 100 // 65535
    lcd.move_to(0, 1)
    lcd.putstr("Knob: %3d %%   " % percent)
    time.sleep(0.5)
`,
  },
  {
    id: "picoservo", group: "Raspberry Pi Pico (MicroPython)", board: "pico", title: "Pico: a servo sweep (PWM at 50 Hz)", file: "pico_servo.py", parts: [P("servo", { s: "GP16" })],
    aim: "A servo wants a pulse every 20 ms (50 Hz), 0.5 ms for 0° to 2.4 ms for 180°: PWM on GP16 with duty_ns sets the pulse's width directly. The servo sweeps 0° to 180° and back.",
    try: "write a function angle(a) and use it; follow a knob on GP26.",
    code: C`
# Pico: a servo on GP16, swept 0 to 180 degrees and back (PWM at 50 Hz, pulse width with duty_ns).
from machine import Pin, PWM
import time

servo = PWM(Pin(16))
servo.freq(50)

def angle(a):
    servo.duty_ns(int(500000 + a * 1900000 / 180))     # 0.5 ms .. 2.4 ms

while True:
    for a in range(0, 181, 10):
        angle(a)
        time.sleep_ms(100)
    for a in range(180, -1, -10):
        angle(a)
        time.sleep_ms(100)
`,
  },
  {
    id: "picoparking", group: "Raspberry Pi Pico (MicroPython)", board: "pico", title: "Pico: a parking sensor (ultrasonic and buzzer)", file: "pico_parking.py",
    parts: [P("ultrasonic", { trig: "GP3", echo: "GP2" }, { cm: 60 }), P("buzzer", { s: "GP18" })],
    aim: "time_pulse_us measures the HC-SR04's echo (trigger GP3, echo GP2): the nearer the obstacle, the faster the buzzer on GP18 beeps, and under 10 cm it sounds without stopping.",
    try: "change the distance on the sensor and listen.",
    code: C`
# Pico: a parking sensor. The HC-SR04 (trigger GP3, echo GP2) and a buzzer on GP18 that beeps faster when closer.
from machine import Pin, time_pulse_us
import time

trig = Pin(3, Pin.OUT)
echo = Pin(2, Pin.IN)
buzzer = Pin(18, Pin.OUT)

def distance_cm():
    trig.value(0); time.sleep_us(2)
    trig.value(1); time.sleep_us(10)
    trig.value(0)
    t = time_pulse_us(echo, 1, 30000)   # the echo's width in microseconds
    return t * 0.0343 / 2 if t > 0 else 999

while True:
    d = distance_cm()
    print("%.1f cm" % d)
    if d < 10:
        buzzer.value(1)
        time.sleep_ms(100)
    elif d < 100:
        buzzer.value(1)
        time.sleep_ms(50)
        buzzer.value(0)
        time.sleep_ms(int(d * 5))       # the pause grows with the distance
    else:
        buzzer.value(0)
        time.sleep_ms(200)
`,
  },
];

export const EXAMPLES = LIST.map((e, i) => ({ ...e, n: i + 1 }));
