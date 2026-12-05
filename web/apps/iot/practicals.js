// FoCT Virtual Labs - IoT Lab: the practicals. Each has its task (with what Check my work looks for: the pins, the
// timing, what to print), its board and circuit, and a start file to complete. They stay in an exam (there without
// hints, checks or solutions); their solutions are the experiments (examples.js) named by ex.
const P = (type, pins, props = {}) => ({ type, pins, props });
const LIST = [];
const add = (p) => LIST.push(p);

// ------------------------------------------------------------------------------------------------ Arduino Uno
let g = "Uno: digital output";
add({ id: "blink", group: g, title: "Blink the board's LED", board: "uno", parts: [], file: "Blink.ino",
  brief: "the LED on pin 13: on 1 s, off 1 s, again and again",
  task: `<p>Blink the Uno's own LED, <b>L</b> on pin <code>13</code> (<code>LED_BUILTIN</code>): on for 1 second, off for 1 second, for ever.</p>
    <p>The check watches pin 13 for 6 seconds: it must be an OUTPUT, and go round once every 2 s, on half the time.</p>` });
add({ id: "led", group: g, title: "An LED on pin 8 at 1 Hz", board: "uno", parts: [P("led", { a: "D8" })], file: "LedBlink.ino",
  brief: "the LED on pin 8: on 0.5 s, off 0.5 s",
  task: `<p>The LED is on pin <code>8</code> (through its resistor to GND). Blink it once a second: on for 0.5 s, off for 0.5 s.</p>` });
add({ id: "traffic", group: g, title: "Traffic light", board: "uno", file: "TrafficLight.ino",
  parts: [P("led", { a: "D12" }, { color: "red" }), P("led", { a: "D11" }, { color: "yellow" }), P("led", { a: "D10" }, { color: "green" })],
  brief: "red 12, yellow 11, green 10: green 5 s, yellow 2 s, red 5 s, red and yellow 1 s",
  task: `<p>Red on pin <code>12</code>, yellow on <code>11</code>, green on <code>10</code>. Light them as a road's traffic light, for ever:</p>
    <ol><li>green alone, 5 s</li><li>yellow alone, 2 s</li><li>red alone, 5 s</li><li>red and yellow together, 1 s</li></ol>
    <p>The check samples the lights for 14 s and times each step (to within 0.3 s).</p>` });
add({ id: "millis", group: g, title: "Two blinks at once, with millis()", board: "uno", file: "TwoBlinks.ino",
  parts: [P("led", { a: "D12" }, { color: "red" }), P("led", { a: "D11" }, { color: "blue" })],
  brief: "pin 12 changes every 500 ms, pin 11 every 170 ms, without delay()",
  task: `<p>Two LEDs blink at their own rates: the one on pin <code>12</code> changes every <b>500 ms</b>, the one on pin <code>11</code> every <b>170 ms</b>.</p>
    <p>With <code>delay()</code> one would hold the other up: use <code>millis()</code> and remember when each last changed.</p>` });

g = "Uno: inputs";
add({ id: "button", group: g, title: "A button lights an LED", board: "uno", file: "Button.ino", parts: [P("button", { s: "D2" }), P("led", { a: "D13" }, { color: "green" })],
  brief: "button on pin 2 (to GND, INPUT_PULLUP), LED on pin 13 lit while it is held",
  task: `<p>The button on pin <code>2</code> connects it to GND when pressed: use <code>INPUT_PULLUP</code> (pressed reads LOW). Light the LED on pin <code>13</code> while the button is held down, and only then.</p>` });
add({ id: "toggle", group: g, title: "Toggle with a button (debounced)", board: "uno", file: "ToggleButton.ino", parts: [P("button", { s: "D2" }, { color: "blue" }), P("led", { a: "D9" }, { color: "yellow" })],
  brief: "each press of the button on pin 2 switches the LED on pin 9 on or off",
  task: `<p>Each press of the button on pin <code>2</code> (to GND) switches the LED on pin <code>9</code>: on, off, on &hellip; A press counts once, however long it is held.</p>
    <p>This button's contacts <b>bounce</b> (they open and close a few times in the first millisecond): ignore changes that do not last, as real programs must.</p>` });
add({ id: "count", group: g, title: "Count the presses", board: "uno", file: "CountPresses.ino", parts: [P("button", { s: "D2" })],
  brief: "print Presses: n at each press of the bouncing button on pin 2",
  task: `<p>Count the presses of the button on pin <code>2</code> (to GND) and print <code>Presses: 1</code>, <code>Presses: 2</code> &hellip; once for each, at 9600 baud.</p>
    <p>The contacts bounce: three presses must print 3, not more.</p>` });

g = "Uno: analog and PWM";
add({ id: "pot", group: g, title: "Read a potentiometer", board: "uno", file: "ReadKnob.ino", parts: [P("pot", { w: "A0" })],
  brief: "print analogRead(A0) at least 5 times a second",
  task: `<p>The knob's middle pin is on <code>A0</code>. Print its reading, <code>analogRead(A0)</code> (0 to 1023), at least five times a second, at 9600 baud.</p>` });
add({ id: "dimmer", group: g, title: "A knob dims an LED", board: "uno", file: "Dimmer.ino", parts: [P("pot", { w: "A0" }), P("led", { a: "D9" }, { color: "white" })],
  brief: "the knob on A0 sets the LED's brightness on pin 9 (PWM)",
  task: `<p>The knob on <code>A0</code> sets the brightness of the LED on pin <code>9</code>: knob at 0 off, knob at the top fully on, in between in proportion. Use <code>analogWrite()</code> (PWM) and <code>map()</code>.</p>` });
add({ id: "fade", group: g, title: "Fade an LED in and out", board: "uno", file: "Fade.ino", parts: [P("led", { a: "D9" }, { color: "blue" })],
  brief: "the LED on pin 9 fades from off to full and back, again and again",
  task: `<p>Fade the LED on pin <code>9</code> smoothly from off to full brightness and back down, over and over; one whole fade up and down taking between 1 and 6 seconds.</p>` });
add({ id: "nightlamp", group: g, title: "Night lamp", board: "uno", file: "NightLamp.ino", parts: [P("ldr", { o: "A0" }, { lux: 300 }), P("led", { a: "D9" }, { color: "white" })],
  brief: "lamp on pin 9 on when analogRead(A0) < 500, off when > 600",
  task: `<p>A light sensor (LDR) on <code>A0</code>: <code>analogRead(A0)</code> goes down as it gets darker. Light the lamp on pin <code>9</code> when the reading falls below <b>500</b>, and switch it off when it rises above <b>600</b> (between, leave it as it is).</p>` });
add({ id: "lm35", group: g, title: "Thermometer (LM35)", board: "uno", file: "Thermometer.ino", parts: [P("lm35", { o: "A1" })],
  brief: "print the LM35's temperature (A1) in degrees C every second",
  task: `<p>An LM35 on <code>A1</code> gives 10 mV for each °C. Print the temperature in °C with one decimal, every second, at 9600 baud (for example <code>Temperature: 24.5 C</code>).</p>` });
add({ id: "doorbell", group: g, title: "Doorbell", board: "uno", file: "Doorbell.ino", parts: [P("button", { s: "D2" }, { color: "black" }), P("buzzer", { s: "D8" })],
  brief: "a press of the button on pin 2 sounds the buzzer on pin 8",
  task: `<p>When the button on pin <code>2</code> (to GND) is pressed, sound the buzzer on pin <code>8</code> with <code>tone()</code> (any pitch from 200 to 3000 Hz); when nobody presses it, the buzzer is silent.</p>` });

g = "Uno: displays";
add({ id: "lcd", group: g, title: "Hello on an LCD", board: "uno", file: "LcdHello.ino", parts: [P("lcd", { rs: "D12", e: "D11", d4: "D5", d5: "D4", d6: "D3", d7: "D2" })],
  brief: "LCD (RS 12, E 11, D4-D7 on 5, 4, 3, 2): Hello, World! and the seconds since the start",
  task: `<p>A 16x2 LCD with RS on <code>12</code>, E on <code>11</code> and D4-D7 on <code>5, 4, 3, 2</code> (LiquidCrystal). Show <code>Hello, World!</code> on the first line and, on the second, the seconds since the start, kept up to date (for example <code>Up for 12 s</code>).</p>` });
add({ id: "lcdi2c", group: g, title: "I2C LCD thermometer", board: "uno", file: "I2cLcdThermometer.ino", parts: [P("lm35", { o: "A1" }), P("lcdi2c", {})],
  brief: "the LM35's temperature (A1) on the I2C LCD (0x27), with one decimal",
  task: `<p>Show the LM35's temperature (on <code>A1</code>) on the I2C LCD at address <code>0x27</code> (LiquidCrystal_I2C), with one decimal, updated at least every second.</p>` });
add({ id: "seg7", group: g, title: "Count on a 7-segment display", board: "uno", file: "SevenSegment.ino", parts: [P("seg7", { a: "D2", b: "D3", c: "D4", d: "D5", e: "D6", f: "D7", g: "D8" })],
  brief: "segments a-g on pins 2-8 (HIGH lights): 0, 1, 2 ... 9, a digit every 0.7 s",
  task: `<p>A common-cathode 7-segment display: segments a, b, c, d, e, f, g on pins <code>2</code> to <code>8</code> (HIGH lights a segment). Count 0, 1, 2 &hellip; 9 and round again, a new digit every <b>0.7 s</b>.</p>` });

g = "Uno: sensors";
add({ id: "ultrasonic", group: g, title: "Distance with an ultrasonic sensor", board: "uno", file: "Distance.ino", parts: [P("ultrasonic", { trig: "D9", echo: "D10" })],
  brief: "HC-SR04, TRIG 9, ECHO 10: print the distance in cm, 3 times a second",
  task: `<p>An HC-SR04 with TRIG on <code>9</code> and ECHO on <code>10</code>. Print the distance in centimetres (one decimal) at least three times a second: a 10 µs pulse on TRIG, then <code>pulseIn(ECHO, HIGH)</code>, which lasts 58 µs for each cm.</p>` });
add({ id: "dht", group: g, title: "Temperature and humidity on an LCD", board: "uno", file: "DhtLcd.ino", parts: [P("dht", { d: "D2" }), P("lcdi2c", {})],
  brief: "the DHT11 on pin 2: temperature and humidity on the I2C LCD",
  task: `<p>A DHT11 on pin <code>2</code> (the DHT library) and an I2C LCD at <code>0x27</code>: show the temperature on the first line and the humidity on the second, read every 2 seconds.</p>` });
add({ id: "pir", group: g, title: "Intruder alarm", board: "uno", file: "IntruderAlarm.ino", parts: [P("pir", { o: "D2" }, { hold: 2 }), P("led", { a: "D13" }), P("buzzer", { s: "D8" })],
  brief: "PIR on pin 2: while it sees motion, LED 13 on and the buzzer on pin 8 sounding",
  task: `<p>A PIR sensor on pin <code>2</code> (HIGH while it senses motion). While it is HIGH, light the LED on pin <code>13</code> and sound the buzzer on pin <code>8</code>; when it goes LOW again, both stop.</p>` });
add({ id: "irsensor", group: g, title: "Count objects", board: "uno", file: "ObjectCounter.ino", parts: [P("sensor", { o: "D4" }), P("led", { a: "D13" }, { color: "yellow" })],
  brief: "IR obstacle sensor on pin 4 (LOW while an object is there): print Objects: n",
  task: `<p>An IR obstacle sensor on pin <code>4</code>: LOW while an object is in front of it. Count the objects that pass (each one once, however long it stays) and print <code>Objects: 1</code>, <code>Objects: 2</code> &hellip; Light the LED on pin <code>13</code> while an object is there.</p>` });
add({ id: "keypad", group: g, title: "Read a keypad", board: "uno", file: "KeypadRead.ino",
  parts: [P("keypad", { r1: "D9", r2: "D8", r3: "D7", r4: "D6", c1: "D5", c2: "D4", c3: "D3", c4: "D2" })],
  brief: "4x4 keypad, rows on 9-6 and columns on 5-2: print each key",
  task: `<p>A 4x4 keypad (keys 1-9, 0, A-D, *, #) with its rows on pins <code>9, 8, 7, 6</code> and columns on <code>5, 4, 3, 2</code>. Print each key that is pressed, once (for example <code>Key: 7</code>). The Keypad library helps.</p>` });

g = "Uno: motors and commands";
add({ id: "knob", group: g, title: "A servo follows a knob", board: "uno", file: "ServoKnob.ino", parts: [P("pot", { w: "A0" }), P("servo", { s: "D9" })],
  brief: "the knob on A0 turns the servo on pin 9 from 0 to 180 degrees",
  task: `<p>The knob on <code>A0</code> turns the servo on pin <code>9</code>: knob at 0, servo at 0°; knob at the top, 180°; in between in proportion (the Servo library and <code>map()</code>).</p>` });
add({ id: "relay", group: g, title: "A lamp by command", board: "uno", file: "LampCommands.ino", parts: [P("relay", { in: "D7" })],
  brief: "Serial commands ON and OFF switch the relay on pin 7",
  task: `<p>A relay on pin <code>7</code> switches a lamp. Read lines from the Serial Monitor (9600 baud): <code>ON</code> switches it on (pin 7 HIGH) and prints <code>Lamp on</code>; <code>OFF</code> switches it off and prints <code>Lamp off</code>.</p>` });
add({ id: "scanner", group: g, title: "I2C scanner", board: "uno", file: "I2cScanner.ino", parts: [P("lcdi2c", {}), P("oled", {})],
  brief: "print the address of each I2C device that answers, as 0x27",
  task: `<p>Find the devices on the I2C bus: for each address from 1 to 126, <code>Wire.beginTransmission(a)</code> and <code>Wire.endTransmission()</code>, which returns 0 when a device answered. Print each address found in hex with <code>0x</code> in front (two digits), then how many were found.</p>` });

g = "Uno: clocks, motion and pressure";
add({ id: "rtc", group: g, title: "A clock on an LCD", board: "uno", file: "RtcClock.ino", parts: [P("rtc", {}), P("lcdi2c", {})],
  brief: "the DS3231's time as hh:mm:ss on the I2C LCD's first line, every second",
  task: `<p>A DS3231 real-time clock (RTClib) and an I2C LCD at <code>0x27</code>: show the time as <code>hh:mm:ss</code> (two digits each) on the first line, updated every second.</p>` });
add({ id: "mputilt", group: g, title: "Tilt angles from an MPU6050", board: "uno", file: "MpuTilt.ino", parts: [P("mpu6050", {})],
  brief: "print pitch:<p>,roll:<r> in degrees from the accelerometer, 5 times a second",
  task: `<p>Read the MPU6050's accelerometer (I2C at <code>0x68</code>: wake it by writing 0 to <code>0x6B</code>, then 6 bytes from <code>0x3B</code>) and print the tilt as <code>pitch:12.3,roll:-4.5</code>, five times a second, where</p>
    <pre>pitch = atan2(-ax, sqrt(ay*ay + az*az)) * 180 / PI
roll  = atan2(ay, az) * 180 / PI</pre>` });
add({ id: "bmp180", group: g, title: "Barometer (BMP180)", board: "uno", file: "Barometer.ino", parts: [P("bmp180", {}, { temp: 22, hpa: 990 })],
  brief: "print the BMP180's temperature (C) and pressure (hPa) every second",
  task: `<p>Print the BMP180's temperature in °C and pressure in <b>hPa</b> (the Adafruit_BMP085 library gives Pa: divide by 100) every second.</p>` });

g = "Uno: RFID, IR and wireless";
add({ id: "rfiduid", group: g, title: "Read RFID cards", board: "uno", file: "RfidRead.ino", parts: [P("rfid", { ss: "D10", rst: "D9" })],
  brief: "RC522 (SDA 10, RST 9): print the UID of each card in hex",
  task: `<p>An RC522 reader with SDA (its chip select) on <code>10</code> and RST on <code>9</code>, SCK, MOSI and MISO on the SPI pins (the MFRC522 library). Print the UID of each card held on it, in hex, once each time (for example <code>Card UID: A3 5F 1B 0C</code>).</p>` });
add({ id: "rfiddoor", group: g, title: "RFID door lock", board: "uno", file: "RfidDoor.ino",
  parts: [P("rfid", { ss: "D10", rst: "D9" }), P("servo", { s: "D6" }), P("led", { a: "D4" }, { color: "green" }), P("led", { a: "D5" }, { color: "red" }), P("buzzer", { s: "D8" })],
  brief: "card A3 5F 1B 0C opens: servo (pin 6) to 90 degrees for 3 s and green LED (4); other cards: red LED (5) and buzzer (8)",
  task: `<p>Only the card with UID <code>A3 5F 1B 0C</code> opens the door: the servo on pin <code>6</code> turns from 0° to <b>90°</b> for 3 seconds and the green LED on pin <code>4</code> lights meanwhile. Any other card lights the red LED on pin <code>5</code> and sounds the buzzer on pin <code>8</code> for about a second. The RC522: SDA on 10, RST on 9.</p>` });
add({ id: "irremote", group: g, title: "An IR remote switches LEDs", board: "uno", file: "IrRemote.ino",
  parts: [P("ir", { o: "D11" }), P("led", { a: "D4" }, { color: "red" }), P("led", { a: "D5" }, { color: "green" }), P("led", { a: "D6" }, { color: "blue" })],
  brief: "IR receiver on pin 11: keys 1, 2, 3 toggle the LEDs on pins 4, 5, 6; 0 switches them off",
  task: `<p>An IR receiver's OUT on pin <code>11</code> (IRremote: NEC commands). Keys <b>1</b>, <b>2</b> and <b>3</b> of the remote (commands 0x0C, 0x18, 0x5E) switch the LEDs on pins <code>4</code>, <code>5</code> and <code>6</code> on or off; key <b>0</b> (0x16) switches all three off. Ignore the repeat codes a held key sends.</p>` });
add({ id: "hc05", group: g, title: "Bluetooth: a phone switches an LED", board: "uno", file: "Bluetooth.ino",
  parts: [P("hc05", { tx: "D10", rx: "D11" }), P("led", { a: "D13" }, { color: "yellow" }), P("lm35", { o: "A0" })],
  brief: "HC-05 on SoftwareSerial (10, 11): 1 = LED 13 on and answer LED ON, 0 = off and LED OFF",
  task: `<p>An HC-05 Bluetooth module, its TXD on pin <code>10</code> and RXD on <code>11</code>: use <code>SoftwareSerial bt(10, 11)</code> at 9600 baud. When the phone sends <code>1</code>, light the LED on pin <code>13</code> and answer <code>LED ON</code>; on <code>0</code>, switch it off and answer <code>LED OFF</code>.</p>` });
add({ id: "twounos", group: g, title: "Two Unos talk", board: "uno", file: "TwoUnos.ino", parts: [P("uno2", { tx: "D10", rx: "D11" }, { knob: 40 })],
  extra: { "Uno2.ino": `// The second Uno: obeys the board's commands on its Serial (1: LED on, 0: LED off, R: read the knob).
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
` },
  brief: "send 1, R, 0, R over SoftwareSerial (10, 11) and print the second Uno's answers",
  task: `<p>A second Uno runs the sketch in the tab <code>Uno2.ino</code> (it is given): it answers <code>1</code> (its LED on), <code>0</code> (off) and <code>R</code> (its knob's reading) with a line each. It is wired to pins <code>10</code> (its TX) and <code>11</code> (its RX): use <code>SoftwareSerial link(10, 11)</code> at 9600 baud.</p>
    <p>Write this board's sketch: send <code>1</code>, <code>R</code>, <code>0</code>, <code>R</code> and round again, one every 0.7 s, and print each line that comes back.</p>` });

// ------------------------------------------------------------------------------------------------ ESP32
g = "ESP32 and Wi-Fi";
add({ id: "esp32blink", group: g, title: "ESP32: two LEDs in turn", board: "esp32", file: "Esp32Blink.ino", parts: [P("led", { a: "GPIO4" }, { color: "green" })],
  brief: "GPIO2 (the board's LED) and GPIO4 take turns, half a second each",
  task: `<p>On the ESP32, the board's own LED (<code>GPIO2</code>) and an LED on <code>GPIO4</code> take turns: one on while the other is off, changing every <b>0.5 s</b>.</p>` });
add({ id: "esp32web", group: g, title: "ESP32: a web page switches LEDs", board: "esp32", file: "Esp32WebLeds.ino",
  parts: [P("led", { a: "GPIO4" }, { color: "red" }), P("led", { a: "GPIO5" }, { color: "green" })],
  brief: "a web server on port 80: /led1/on, /led1/off, /led2/on, /led2/off for GPIO4 and GPIO5",
  task: `<p>Join the Wi-Fi and run a web server on port 80 (WebServer). <code>/led1/on</code> and <code>/led1/off</code> switch the LED on <code>GPIO4</code>, <code>/led2/on</code> and <code>/led2/off</code> the one on <code>GPIO5</code>; every page shows both LEDs' states as <code>ON</code> or <code>OFF</code>.</p>` });
add({ id: "esp32mqtt", group: g, title: "ESP32: MQTT in and out", board: "esp32", file: "Esp32Mqtt.ino",
  parts: [P("led", { a: "GPIO4" }, { color: "red" }), P("button", { s: "GPIO18" }, { bounce: "no" }), P("pot", { w: "GPIO34" })],
  brief: "MQTT: ON / OFF on foct/student1/led switch GPIO4; a press of GPIO18 publishes PRESSED to foct/student1/button",
  task: `<p>Connect to the MQTT broker (PubSubClient; the lab's broker answers for broker.hivemq.com, port 1883) with the client id <code>student1</code>.</p>
    <ul><li>Subscribe to <code>foct/student1/led</code>: <code>ON</code> lights the LED on <code>GPIO4</code>, <code>OFF</code> puts it out.</li>
    <li>When the button on <code>GPIO18</code> (to GND) is pressed, publish <code>PRESSED</code> to <code>foct/student1/button</code>, once a press.</li></ul>` });
add({ id: "esp32thingspeak", group: g, title: "ESP32: readings to the cloud", board: "esp32", file: "Esp32ThingSpeak.ino", parts: [P("dht", { d: "GPIO15" }, { model: "DHT22", t: 28, h: 55 })],
  brief: "every 20 s, HTTP GET api.thingspeak.com/update with field1 = temperature, field2 = humidity",
  task: `<p>A DHT22 on <code>GPIO15</code>. Join the Wi-Fi, then every 20 seconds send its temperature and humidity to a cloud channel with an HTTP GET (HTTPClient) of</p>
    <pre>http://api.thingspeak.com/update?api_key=KEY&amp;field1=TEMPERATURE&amp;field2=HUMIDITY</pre>
    <p>with your channel's Write API key (the Cloud view makes channels). The check looks at the requests your board sends.</p>` });
add({ id: "esp32dash", group: g, title: "ESP32: readings as JSON", board: "esp32", file: "Esp32SensorPage.ino",
  parts: [P("dht", { d: "GPIO15" }, { model: "DHT22", t: 26, h: 60 }), P("ldr", { o: "GPIO34" }, { lux: 400 })],
  brief: "a web server: /api answers {\"temperature\":..,\"humidity\":..,\"light\":..}",
  task: `<p>Run a web server on port 80 whose page <code>/api</code> answers the readings as JSON:</p>
    <pre>{"temperature":26.0,"humidity":60,"light":38}</pre>
    <p>the DHT22's temperature (°C) and humidity (%) from <code>GPIO15</code>, and the light from the LDR on <code>GPIO34</code> in percent (<code>analogRead * 100 / 4095</code>).</p>` });

// ------------------------------------------------------------------------------------------------ Raspberry Pi
g = "Raspberry Pi (Python)";
add({ id: "piblink", group: g, title: "Pi: blink an LED", board: "pi", file: "p_blink.py", parts: [P("led", { a: "GPIO17" }, { color: "red" })],
  brief: "the LED on GPIO17: on 0.5 s, off 0.5 s (gpiozero)",
  task: `<p>In Python with gpiozero, blink the LED on <code>GPIO17</code>: on 0.5 s, off 0.5 s, until the program is stopped.</p>` });
add({ id: "pibutton", group: g, title: "Pi: a button switches an LED", board: "pi", file: "p_button.py",
  parts: [P("button", { s: "GPIO27" }, { color: "green" }), P("led", { a: "GPIO17" }, { color: "yellow" })],
  brief: "each press of the button on GPIO27 toggles the LED on GPIO17",
  task: `<p>Each press of the button on <code>GPIO27</code> (to GND) switches the LED on <code>GPIO17</code> on or off. The button's contacts bounce: give gpiozero's Button a <code>bounce_time</code>.</p>` });
add({ id: "pidimmer", group: g, title: "Pi: a knob dims an LED", board: "pi", file: "p_dimmer.py", parts: [P("pot", { w: "CH0" }, { value: 30 }), P("led", { a: "GPIO18" }, { color: "blue" })],
  brief: "the knob on the MCP3008's CH0 sets the brightness of a PWMLED on GPIO18",
  task: `<p>The knob is on the MCP3008's channel <code>0</code> (gpiozero's <code>MCP3008</code>, value 0 to 1). Make the brightness of a <code>PWMLED</code> on <code>GPIO18</code> follow it, all the time.</p>` });
add({ id: "pidistance", group: g, title: "Pi: distance on an LCD", board: "pi", file: "p_distance.py", parts: [P("ultrasonic", { trig: "GPIO23", echo: "GPIO24" }, { cm: 35 }), P("lcdi2c", {})],
  brief: "DistanceSensor (trigger GPIO23, echo GPIO24): the distance in cm, one decimal, on the I2C LCD",
  task: `<p>An HC-SR04 with its trigger on <code>GPIO23</code> and echo on <code>GPIO24</code> (gpiozero's DistanceSensor), and a 16x2 I2C LCD at <code>0x27</code> (RPLCD). Show the distance in centimetres with one decimal on the LCD, updated twice a second.</p>` });
add({ id: "piflask", group: g, title: "Pi: an LED from a web page", board: "pi", file: "p_web.py", parts: [P("led", { a: "GPIO17" }, { color: "green" }), P("lm35", { o: "CH0" })],
  brief: "Flask on port 5000: /on and /off switch the LED on GPIO17; / shows ON or OFF",
  task: `<p>A Flask web server on port <code>5000</code>: <code>/on</code> lights the LED on <code>GPIO17</code>, <code>/off</code> puts it out, and every page (<code>/</code> too) says whether it is <code>ON</code> or <code>OFF</code>.</p>` });
add({ id: "pimqtt", group: g, title: "Pi: MQTT in and out", board: "pi", file: "p_mqtt.py", parts: [P("led", { a: "GPIO17" }, { color: "red" }), P("pot", { w: "CH0" }, { value: 40 })],
  brief: "paho: publish the knob (CH0, 0 to 1) to foct/student1/knob every 2 s; ON / OFF on foct/student1/led switch GPIO17",
  task: `<p>With paho-mqtt (the lab's broker answers for broker.hivemq.com, port 1883):</p>
    <ul><li>every 2 seconds publish the knob's value (the MCP3008's channel 0, 0 to 1) to <code>foct/student1/knob</code>;</li>
    <li>subscribe to <code>foct/student1/led</code>: <code>ON</code> lights the LED on <code>GPIO17</code>, <code>OFF</code> puts it out.</li></ul>` });

// ------------------------------------------------------------------------------------------------ Pico
g = "Raspberry Pi Pico (MicroPython)";
add({ id: "picoblink", group: g, title: "Pico: blink its LED", board: "pico", file: "p_pico_blink.py", parts: [],
  brief: "the board's LED (GP25) changes every 0.5 s",
  task: `<p>In MicroPython, make the Pico's own LED (<code>Pin(25)</code>) change every 0.5 s: on, off, on &hellip;</p>` });
add({ id: "picobutton", group: g, title: "Pico: count presses with an interrupt", board: "pico", file: "p_pico_button.py",
  parts: [P("button", { s: "GP14" }, { color: "blue", bounce: "no" }), P("led", { a: "GP15" }, { color: "green" })],
  brief: "an interrupt on GP14 (falling edge) toggles the LED on GP15 and counts; print Presses: n",
  task: `<p>A button on <code>GP14</code> (to GND: <code>Pin.PULL_UP</code>). With an interrupt (<code>Pin.irq</code>, falling edge), each press toggles the LED on <code>GP15</code> and adds one to a count; print <code>Presses: n</code> each time the count changes.</p>` });
add({ id: "picofade", group: g, title: "Pico: a knob dims an LED", board: "pico", file: "p_pico_dimmer.py", parts: [P("pot", { w: "GP26" }, { value: 60 }), P("led", { a: "GP15" }, { color: "white" })],
  brief: "ADC(26) read_u16 -> PWM on GP15 duty_u16, at least 10 times a second",
  task: `<p>Read the knob on <code>GP26</code> with <code>ADC(26).read_u16()</code> (0 to 65535) and give the same number to a PWM on <code>GP15</code> (<code>duty_u16</code>), at least ten times a second: the LED's brightness follows the knob.</p>` });
add({ id: "picotemp", group: g, title: "Pico: its own temperature", board: "pico", file: "p_pico_temp.py", parts: [],
  brief: "print the RP2040's temperature (ADC 4) with one decimal, every second",
  task: `<p>The RP2040's temperature sensor is <code>ADC(4)</code>: its voltage is 0.706 V at 27 °C and falls by 1.721 mV for each degree more. Print the temperature in °C with one decimal, every second.</p>` });

// ------------------------------------------------------------------------------------------------ start files
const START = {
  uno: (p) => `// Practical ${p.n}: ${p.title}\n// ${p.brief}\n\nvoid setup() {\n  \n}\n\nvoid loop() {\n  \n}\n`,
  esp32: (p) => `// Practical ${p.n}: ${p.title} (ESP32)\n// ${p.brief}\n\nvoid setup() {\n  Serial.begin(115200);\n  \n}\n\nvoid loop() {\n  \n}\n`,
  pi: (p) => `# Practical ${p.n}: ${p.title} (Python on the Raspberry Pi)\n# ${p.brief}\n\n`,
  pico: (p) => `# Practical ${p.n}: ${p.title} (MicroPython on the Pico)\n# ${p.brief}\nfrom machine import Pin\nimport time\n\n`,
};

export const PRACTICALS = LIST.map((p, i) => {
  const q = { ex: p.id, ...p, n: i + 1 };
  const num = String(i + 1).padStart(2, "0");
  q.file = q.board === "uno" || q.board === "esp32" ? `P${num}_${p.file}` : `p${num}_${p.file.replace(/^p_/, "")}`;
  q.start = START[q.board](q);
  return q;
});
