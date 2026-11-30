// FoCT SPICE simulator: example circuits for common electronics labs (Examples menu). During an exam the lab server sends this file empty (server/exam_mode.py, EXAMPLE_STUBS).
export const EXAMPLES = {
  "RC low-pass: step response (transient)": `RC low-pass filter - step response
* A 5 V step charges the capacitor through R: time constant tau = R*C = 1 ms
V1 in 0 PULSE(0 5 0 1u 1u 5m 10m)
R1 in out 1k
C1 out 0 1u
.tran 10u 10m
.end
`,
  "RC low-pass: frequency response (AC)": `RC low-pass filter - Bode plot
* Cut-off frequency fc = 1/(2*pi*R*C) = 159 Hz (output is -3 dB there)
V1 in 0 DC 0 AC 1
R1 in out 1k
C1 out 0 1u
.ac dec 50 1 100k
.end
`,
  "Series RLC resonance (AC)": `Series RLC band-pass
* Resonance f0 = 1/(2*pi*sqrt(L*C)) = 5.03 kHz
V1 in 0 DC 0 AC 1
R1 in a 10
L1 a b 10m
C1 b out 100n
R2 out 0 100
.ac dec 100 100 100k
.end
`,
  "Diode I-V characteristic (DC sweep)": `Silicon diode forward characteristic (1N4148)
* VAM is a 0 V source used as an ammeter: i(VAM) is the diode current.
* It stays tiny until about 0.6 V, then rises steeply.
V1 in 0 0
VAM in a 0
D1 a 0 1N4148
.dc V1 0 0.9 2m
.end
`,
  "Voltage divider: DC operating point (.op)": `Voltage divider - DC operating point
* .op lists the DC voltage at every node and the current in every source.
* Expected: V(mid) = 9 * 4.7k / (10k + 4.7k) = 2.878 V
V1 in 0 9
R1 in mid 10k
R2 mid 0 4.7k
.op
.end
`,
  "Half-wave rectifier with filter": `Half-wave rectifier with capacitor filter
V1 in 0 SIN(0 12 50)
D1 in out 1N4007
C1 out 0 100u
RL out 0 1k
.tran 50u 100m
.end
`,
  "Full-wave bridge rectifier": `Full-wave bridge rectifier
V1 a b SIN(0 12 50)
D1 a out 1N4007
D2 b out 1N4007
D3 0 a 1N4007
D4 0 b 1N4007
C1 out 0 220u
RL out 0 1k
.tran 50u 80m
.end
`,
  "Zener voltage regulator": `Zener shunt regulator (5.1 V)
* Sweep the input from 0 to 15 V: the output stays near 5.1 V above the breakdown
VIN in 0 0
RS in out 220
DZ 0 out 1N4733
RL out 0 1k
.dc VIN 0 15 0.05
.end
`,
  "BJT common-emitter amplifier": `Common-emitter amplifier (2N3904)
VCC vcc 0 12
VIN in 0 SIN(0 10m 1k) AC 1
C1 in b 10u
R1 vcc b 47k
R2 b 0 10k
RC vcc c 4.7k
RE e 0 1k
CE e 0 100u
Q1 c b e 2N3904
C2 c out 10u
RL out 0 10k
.tran 10u 4m
.end
`,
  "Op-amp inverting amplifier (uA741)": `Inverting amplifier, gain = -Rf/Rin = -10
VCC vcc 0 15
VEE vee 0 -15
VIN in 0 SIN(0 0.5 1k)
RIN in inv 10k
RF inv out 100k
XU1 0 inv vcc vee out UA741
.tran 5u 3m
.end
`,
  "CMOS inverter transfer curve": `CMOS inverter voltage transfer characteristic
VDD vdd 0 5
VIN in 0 0
MP out in vdd vdd PMOS1 W=20u L=1u
MN out in 0 0 NMOS1 W=10u L=1u
.dc VIN 0 5 0.01
.end
`,
  "LTspice-style netlist": `* Exported from LTspice: View > SPICE Netlist (pasted unchanged)
V1 N001 0 SINE(0 1 1k) Rser=1
R1 N001 N002 1k
C1 N002 0 100n Rpar=1Meg
.tran 5m
.backanno
.end
`,
};
