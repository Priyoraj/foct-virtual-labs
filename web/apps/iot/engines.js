// FoCT Virtual Labs - IoT Lab: how each kind of board runs a program. The Uno (avr) is stepped by the lab's loop a
// slice of clock cycles at a time; the ESP32 and the Raspberry Pi run their programs themselves on a VirtualBoard;
// the Pico is stepped like the Uno. Each board's heavy runtime loads the first time a sketch uses that board.
import { Esp32Board } from "./esp32.js";
import { PiBoard } from "./pi.js";
import { PicoBoard } from "./pico.js";

export const ENGINES = {
  avr: { stepped: true },
  esp32: { stepped: false, make: (def, lab) => new Esp32Board(def, lab) },
  pi: { stepped: false, make: (def, lab) => new PiBoard(def, lab) },
  rp2040: { stepped: true, make: (def, lab) => new PicoBoard(def, lab) },
};
