// FoCT Virtual Labs - IoT Lab: MFRC522, written for the lab after the MFRC522 library for Arduino (its API and its way
// of working the chip's registers over SPI: REQA, anticollision and SELECT, HLTA, MIFARE Classic authentication, READ and
// WRITE). The reader's SDA pin is its chip select (SS), RST its reset; SCK, MOSI and MISO are the board's SPI pins.
#ifndef FOCT_MFRC522_H
#define FOCT_MFRC522_H
#include <Arduino.h>
#include <SPI.h>

#ifdef ARDUINO_ARCH_AVR
typedef const __FlashStringHelper *MFRC522_Text;
#define MFRC522_F(s) F(s)
#else
typedef const char *MFRC522_Text;
#define MFRC522_F(s) (s)
#endif

class MFRC522 {
 public:
  enum PCD_Register : byte {
    CommandReg = 0x01 << 1, ComIEnReg = 0x02 << 1, DivIEnReg = 0x03 << 1, ComIrqReg = 0x04 << 1, DivIrqReg = 0x05 << 1,
    ErrorReg = 0x06 << 1, Status1Reg = 0x07 << 1, Status2Reg = 0x08 << 1, FIFODataReg = 0x09 << 1, FIFOLevelReg = 0x0A << 1,
    WaterLevelReg = 0x0B << 1, ControlReg = 0x0C << 1, BitFramingReg = 0x0D << 1, CollReg = 0x0E << 1, ModeReg = 0x11 << 1,
    TxModeReg = 0x12 << 1, RxModeReg = 0x13 << 1, TxControlReg = 0x14 << 1, TxASKReg = 0x15 << 1, CRCResultRegH = 0x21 << 1,
    CRCResultRegL = 0x22 << 1, ModWidthReg = 0x24 << 1, RFCfgReg = 0x26 << 1, TModeReg = 0x2A << 1, TPrescalerReg = 0x2B << 1,
    TReloadRegH = 0x2C << 1, TReloadRegL = 0x2D << 1, VersionReg = 0x37 << 1
  };
  enum PCD_Command : byte { PCD_Idle = 0x00, PCD_Mem = 0x01, PCD_GenerateRandomID = 0x02, PCD_CalcCRC = 0x03, PCD_Transmit = 0x04,
    PCD_NoCmdChange = 0x07, PCD_Receive = 0x08, PCD_Transceive = 0x0C, PCD_MFAuthent = 0x0E, PCD_SoftReset = 0x0F };
  enum PICC_Command : byte { PICC_CMD_REQA = 0x26, PICC_CMD_WUPA = 0x52, PICC_CMD_CT = 0x88, PICC_CMD_SEL_CL1 = 0x93,
    PICC_CMD_SEL_CL2 = 0x95, PICC_CMD_SEL_CL3 = 0x97, PICC_CMD_HLTA = 0x50, PICC_CMD_MF_AUTH_KEY_A = 0x60,
    PICC_CMD_MF_AUTH_KEY_B = 0x61, PICC_CMD_MF_READ = 0x30, PICC_CMD_MF_WRITE = 0xA0 };
  enum MIFARE_Misc { MF_ACK = 0xA, MF_KEY_SIZE = 6 };
  enum PICC_Type : byte { PICC_TYPE_UNKNOWN, PICC_TYPE_ISO_14443_4, PICC_TYPE_ISO_18092, PICC_TYPE_MIFARE_MINI, PICC_TYPE_MIFARE_1K,
    PICC_TYPE_MIFARE_4K, PICC_TYPE_MIFARE_UL, PICC_TYPE_MIFARE_PLUS, PICC_TYPE_MIFARE_DESFIRE, PICC_TYPE_TNP3XXX, PICC_TYPE_NOT_COMPLETE = 0xff };
  enum StatusCode : byte { STATUS_OK, STATUS_ERROR, STATUS_COLLISION, STATUS_TIMEOUT, STATUS_NO_ROOM, STATUS_INTERNAL_ERROR,
    STATUS_INVALID, STATUS_CRC_WRONG, STATUS_MIFARE_NACK = 0xff };
  typedef struct { byte size; byte uidByte[10]; byte sak; } Uid;
  typedef struct { byte keyByte[MF_KEY_SIZE]; } MIFARE_Key;
  static const byte UNUSED_PIN = 0xFF;
  Uid uid;

  MFRC522() : _cs(SS), _rst(UNUSED_PIN) {}
  MFRC522(byte resetPowerDownPin) : _cs(SS), _rst(resetPowerDownPin) {}
  MFRC522(byte chipSelectPin, byte resetPowerDownPin) : _cs(chipSelectPin), _rst(resetPowerDownPin) {}

  // ------------------------------------------------------------------------------------------ the chip's registers
  void PCD_WriteRegister(PCD_Register reg, byte value) {
    begin(); SPI.transfer(reg); SPI.transfer(value); end();
  }
  void PCD_WriteRegister(PCD_Register reg, byte count, byte *values) {
    begin(); SPI.transfer(reg); for (byte i = 0; i < count; i++) SPI.transfer(values[i]); end();
  }
  byte PCD_ReadRegister(PCD_Register reg) {
    begin(); SPI.transfer(0x80 | reg); byte v = SPI.transfer(0); end();
    return v;
  }
  void PCD_ReadRegister(PCD_Register reg, byte count, byte *values, byte rxAlign = 0) {
    if (count == 0) return;
    byte address = 0x80 | reg, index = 0;
    begin();
    count--;
    SPI.transfer(address);
    if (rxAlign) { byte mask = (0xFF << rxAlign) & 0xFF, v = SPI.transfer(address); values[0] = (values[0] & ~mask) | (v & mask); index++; }
    while (index < count) values[index++] = SPI.transfer(address);
    values[index] = SPI.transfer(0);
    end();
  }
  void PCD_SetRegisterBitMask(PCD_Register reg, byte mask) { PCD_WriteRegister(reg, PCD_ReadRegister(reg) | mask); }
  void PCD_ClearRegisterBitMask(PCD_Register reg, byte mask) { PCD_WriteRegister(reg, PCD_ReadRegister(reg) & (~mask)); }
  StatusCode PCD_CalculateCRC(byte *data, byte length, byte *result) {
    PCD_WriteRegister(CommandReg, PCD_Idle);
    PCD_WriteRegister(DivIrqReg, 0x04);
    PCD_WriteRegister(FIFOLevelReg, 0x80);
    PCD_WriteRegister(FIFODataReg, length, data);
    PCD_WriteRegister(CommandReg, PCD_CalcCRC);
    const uint32_t deadline = millis() + 89;
    do {
      if (PCD_ReadRegister(DivIrqReg) & 0x04) {
        PCD_WriteRegister(CommandReg, PCD_Idle);
        result[0] = PCD_ReadRegister(CRCResultRegL);
        result[1] = PCD_ReadRegister(CRCResultRegH);
        return STATUS_OK;
      }
      yield();
    } while ((int32_t)(millis() - deadline) < 0);
    return STATUS_TIMEOUT;
  }

  // ------------------------------------------------------------------------------------------ the reader
  void PCD_Init() {
    pinMode(_cs, OUTPUT);
    digitalWrite(_cs, HIGH);
    bool hard = false;
    if (_rst != UNUSED_PIN) {
      pinMode(_rst, INPUT);
      if (digitalRead(_rst) == LOW) { pinMode(_rst, OUTPUT); digitalWrite(_rst, LOW); delayMicroseconds(2); digitalWrite(_rst, HIGH); delay(50); hard = true; }
    }
    if (!hard) PCD_Reset();
    PCD_WriteRegister(TxModeReg, 0x00);
    PCD_WriteRegister(RxModeReg, 0x00);
    PCD_WriteRegister(ModWidthReg, 0x26);
    PCD_WriteRegister(TModeReg, 0x80);          // the timer: a timeout after 25 ms
    PCD_WriteRegister(TPrescalerReg, 0xA9);
    PCD_WriteRegister(TReloadRegH, 0x03);
    PCD_WriteRegister(TReloadRegL, 0xE8);
    PCD_WriteRegister(TxASKReg, 0x40);
    PCD_WriteRegister(ModeReg, 0x3D);
    PCD_AntennaOn();
  }
  void PCD_Init(byte chipSelectPin, byte resetPowerDownPin) { _cs = chipSelectPin; _rst = resetPowerDownPin; PCD_Init(); }
  void PCD_Reset() {
    PCD_WriteRegister(CommandReg, PCD_SoftReset);
    uint8_t n = 0;
    do { delay(50); } while ((PCD_ReadRegister(CommandReg) & (1 << 4)) && (++n < 3));
  }
  void PCD_AntennaOn() { byte v = PCD_ReadRegister(TxControlReg); if ((v & 0x03) != 0x03) PCD_WriteRegister(TxControlReg, v | 0x03); }
  void PCD_AntennaOff() { PCD_ClearRegisterBitMask(TxControlReg, 0x03); }
  byte PCD_GetAntennaGain() { return PCD_ReadRegister(RFCfgReg) & (0x07 << 4); }
  void PCD_SetAntennaGain(byte mask) { PCD_ClearRegisterBitMask(RFCfgReg, (0x07 << 4)); PCD_SetRegisterBitMask(RFCfgReg, mask & (0x07 << 4)); }
  bool PCD_PerformSelfTest() { return PCD_ReadRegister(VersionReg) == 0x92 || PCD_ReadRegister(VersionReg) == 0x91; }
  void PCD_SoftPowerDown() { PCD_SetRegisterBitMask(CommandReg, 1 << 4); }
  void PCD_SoftPowerUp() { PCD_ClearRegisterBitMask(CommandReg, 1 << 4); }
  void PCD_DumpVersionToSerial() {
    byte v = PCD_ReadRegister(VersionReg);
    Serial.print(MFRC522_F("Firmware Version: 0x"));
    Serial.print(v, HEX);
    switch (v) {
      case 0x88: Serial.println(MFRC522_F(" = (clone)")); break;
      case 0x90: Serial.println(MFRC522_F(" = v0.0")); break;
      case 0x91: Serial.println(MFRC522_F(" = v1.0")); break;
      case 0x92: Serial.println(MFRC522_F(" = v2.0")); break;
      default: Serial.println(MFRC522_F(" = (unknown)"));
    }
    if (v == 0x00 || v == 0xFF) Serial.println(MFRC522_F("WARNING: Communication failure, is the MFRC522 properly connected?"));
  }

  // ------------------------------------------------------------------------------------------ talking to a card
  StatusCode PCD_TransceiveData(byte *sendData, byte sendLen, byte *backData, byte *backLen, byte *validBits = nullptr, byte rxAlign = 0, bool checkCRC = false) {
    return PCD_CommunicateWithPICC(PCD_Transceive, 0x30, sendData, sendLen, backData, backLen, validBits, rxAlign, checkCRC);
  }
  StatusCode PCD_CommunicateWithPICC(byte command, byte waitIRq, byte *sendData, byte sendLen, byte *backData = nullptr, byte *backLen = nullptr,
                                     byte *validBits = nullptr, byte rxAlign = 0, bool checkCRC = false) {
    byte txLastBits = validBits ? *validBits : 0;
    PCD_WriteRegister(CommandReg, PCD_Idle);
    PCD_WriteRegister(ComIrqReg, 0x7F);
    PCD_WriteRegister(FIFOLevelReg, 0x80);
    PCD_WriteRegister(FIFODataReg, sendLen, sendData);
    PCD_WriteRegister(BitFramingReg, (rxAlign << 4) + txLastBits);
    PCD_WriteRegister(CommandReg, command);
    if (command == PCD_Transceive) PCD_SetRegisterBitMask(BitFramingReg, 0x80);
    const uint32_t deadline = millis() + 36;
    bool done = false;
    do {
      byte n = PCD_ReadRegister(ComIrqReg);
      if (n & waitIRq) { done = true; break; }
      if (n & 0x01) return STATUS_TIMEOUT;
      yield();
    } while ((int32_t)(millis() - deadline) < 0);
    if (!done) return STATUS_TIMEOUT;
    byte err = PCD_ReadRegister(ErrorReg);
    if (err & 0x13) return STATUS_ERROR;
    byte vb = 0;
    if (backData && backLen) {
      byte n = PCD_ReadRegister(FIFOLevelReg);
      if (n > *backLen) return STATUS_NO_ROOM;
      *backLen = n;
      PCD_ReadRegister(FIFODataReg, n, backData, rxAlign);
      vb = PCD_ReadRegister(ControlReg) & 0x07;
      if (validBits) *validBits = vb;
    }
    if (err & 0x08) return STATUS_COLLISION;
    if (backData && backLen && checkCRC) {
      if (*backLen == 1 && vb == 4) return STATUS_MIFARE_NACK;
      if (*backLen < 2 || vb != 0) return STATUS_CRC_WRONG;
      byte crc[2];
      StatusCode s = PCD_CalculateCRC(backData, *backLen - 2, crc);
      if (s != STATUS_OK) return s;
      if (backData[*backLen - 2] != crc[0] || backData[*backLen - 1] != crc[1]) return STATUS_CRC_WRONG;
    }
    return STATUS_OK;
  }
  StatusCode PICC_RequestA(byte *bufferATQA, byte *bufferSize) { return PICC_REQA_or_WUPA(PICC_CMD_REQA, bufferATQA, bufferSize); }
  StatusCode PICC_WakeupA(byte *bufferATQA, byte *bufferSize) { return PICC_REQA_or_WUPA(PICC_CMD_WUPA, bufferATQA, bufferSize); }
  StatusCode PICC_REQA_or_WUPA(byte command, byte *bufferATQA, byte *bufferSize) {
    if (bufferATQA == nullptr || *bufferSize < 2) return STATUS_NO_ROOM;
    PCD_ClearRegisterBitMask(CollReg, 0x80);
    byte validBits = 7;                         // REQA and WUPA are 7-bit frames
    StatusCode s = PCD_TransceiveData(&command, 1, bufferATQA, bufferSize, &validBits);
    if (s != STATUS_OK) return s;
    if (*bufferSize != 2 || validBits != 0) return STATUS_ERROR;
    return STATUS_OK;
  }
  /** Anticollision and SELECT, cascade level 1 (the 4-byte UIDs of MIFARE Classic cards). */
  StatusCode PICC_Select(Uid *u, byte validBits = 0) {
    (void)validBits;
    byte buffer[9], back[5], backLen = 5, vb = 0;
    PCD_ClearRegisterBitMask(CollReg, 0x80);
    buffer[0] = PICC_CMD_SEL_CL1;
    buffer[1] = 0x20;
    StatusCode s = PCD_TransceiveData(buffer, 2, back, &backLen, &vb, 0);
    if (s != STATUS_OK) return s;
    if (backLen != 5 || (back[0] ^ back[1] ^ back[2] ^ back[3]) != back[4]) return STATUS_ERROR;
    buffer[1] = 0x70;
    for (byte i = 0; i < 5; i++) buffer[2 + i] = back[i];
    s = PCD_CalculateCRC(buffer, 7, &buffer[7]);
    if (s != STATUS_OK) return s;
    byte sak[3], sakLen = 3;
    vb = 0;
    s = PCD_TransceiveData(buffer, 9, sak, &sakLen, &vb, 0);
    if (s != STATUS_OK) return s;
    if (sakLen != 3 || vb != 0) return STATUS_ERROR;
    byte crc[2];
    s = PCD_CalculateCRC(sak, 1, crc);
    if (s != STATUS_OK) return s;
    if (crc[0] != sak[1] || crc[1] != sak[2]) return STATUS_CRC_WRONG;
    for (byte i = 0; i < 4; i++) u->uidByte[i] = back[i];
    u->size = 4;
    u->sak = sak[0];
    return STATUS_OK;
  }
  StatusCode PICC_HaltA() {
    byte buffer[4] = {PICC_CMD_HLTA, 0, 0, 0};
    StatusCode s = PCD_CalculateCRC(buffer, 2, &buffer[2]);
    if (s != STATUS_OK) return s;
    s = PCD_TransceiveData(buffer, sizeof(buffer), nullptr, nullptr);
    if (s == STATUS_TIMEOUT) return STATUS_OK;          // a halted card does not answer
    if (s == STATUS_OK) return STATUS_ERROR;
    return s;
  }
  StatusCode PCD_Authenticate(byte command, byte blockAddr, MIFARE_Key *key, Uid *u) {
    byte send[12];
    send[0] = command;
    send[1] = blockAddr;
    for (byte i = 0; i < MF_KEY_SIZE; i++) send[2 + i] = key->keyByte[i];
    for (byte i = 0; i < 4; i++) send[8 + i] = u->uidByte[i + u->size - 4];
    return PCD_CommunicateWithPICC(PCD_MFAuthent, 0x10, send, sizeof(send));
  }
  void PCD_StopCrypto1() { PCD_ClearRegisterBitMask(Status2Reg, 0x08); }
  StatusCode MIFARE_Read(byte blockAddr, byte *buffer, byte *bufferSize) {
    if (buffer == nullptr || *bufferSize < 18) return STATUS_NO_ROOM;
    buffer[0] = PICC_CMD_MF_READ;
    buffer[1] = blockAddr;
    StatusCode s = PCD_CalculateCRC(buffer, 2, &buffer[2]);
    if (s != STATUS_OK) return s;
    return PCD_TransceiveData(buffer, 4, buffer, bufferSize, nullptr, 0, true);
  }
  StatusCode MIFARE_Write(byte blockAddr, byte *buffer, byte bufferSize) {
    if (buffer == nullptr || bufferSize < 16) return STATUS_INVALID;
    byte cmd[2] = {PICC_CMD_MF_WRITE, blockAddr};
    StatusCode s = PCD_MIFARE_Transceive(cmd, 2);
    if (s != STATUS_OK) return s;
    return PCD_MIFARE_Transceive(buffer, 16);
  }
  StatusCode PCD_MIFARE_Transceive(byte *sendData, byte sendLen, bool acceptTimeout = false) {
    byte buf[18];
    if (sendData == nullptr || sendLen > 16) return STATUS_INVALID;
    for (byte i = 0; i < sendLen; i++) buf[i] = sendData[i];
    StatusCode s = PCD_CalculateCRC(buf, sendLen, &buf[sendLen]);
    if (s != STATUS_OK) return s;
    byte size = sizeof(buf), vb = 0;
    s = PCD_CommunicateWithPICC(PCD_Transceive, 0x30, buf, sendLen + 2, buf, &size, &vb);
    if (acceptTimeout && s == STATUS_TIMEOUT) return STATUS_OK;
    if (s != STATUS_OK) return s;
    if (size != 1 || vb != 4) return STATUS_ERROR;
    if (buf[0] != MF_ACK) return STATUS_MIFARE_NACK;
    return STATUS_OK;
  }

  // ------------------------------------------------------------------------------------------ names and dumps
  static MFRC522_Text GetStatusCodeName(StatusCode code) {
    switch (code) {
      case STATUS_OK: return MFRC522_F("Success.");
      case STATUS_ERROR: return MFRC522_F("Error in communication.");
      case STATUS_COLLISION: return MFRC522_F("Collision detected.");
      case STATUS_TIMEOUT: return MFRC522_F("Timeout in communication.");
      case STATUS_NO_ROOM: return MFRC522_F("A buffer is not big enough.");
      case STATUS_INTERNAL_ERROR: return MFRC522_F("Internal error in the code. Should not happen.");
      case STATUS_INVALID: return MFRC522_F("Invalid argument.");
      case STATUS_CRC_WRONG: return MFRC522_F("The CRC_A does not match.");
      case STATUS_MIFARE_NACK: return MFRC522_F("A MIFARE PICC responded with NAK.");
      default: return MFRC522_F("Unknown error");
    }
  }
  static PICC_Type PICC_GetType(byte sak) {
    switch (sak & 0x7F) {
      case 0x04: return PICC_TYPE_NOT_COMPLETE;
      case 0x09: return PICC_TYPE_MIFARE_MINI;
      case 0x08: return PICC_TYPE_MIFARE_1K;
      case 0x18: return PICC_TYPE_MIFARE_4K;
      case 0x00: return PICC_TYPE_MIFARE_UL;
      case 0x10: case 0x11: return PICC_TYPE_MIFARE_PLUS;
      case 0x01: return PICC_TYPE_TNP3XXX;
      case 0x20: return PICC_TYPE_ISO_14443_4;
      case 0x40: return PICC_TYPE_ISO_18092;
      default: return PICC_TYPE_UNKNOWN;
    }
  }
  static MFRC522_Text PICC_GetTypeName(PICC_Type t) {
    switch (t) {
      case PICC_TYPE_ISO_14443_4: return MFRC522_F("PICC compliant with ISO/IEC 14443-4");
      case PICC_TYPE_ISO_18092: return MFRC522_F("PICC compliant with ISO/IEC 18092 (NFC)");
      case PICC_TYPE_MIFARE_MINI: return MFRC522_F("MIFARE Mini, 320 bytes");
      case PICC_TYPE_MIFARE_1K: return MFRC522_F("MIFARE 1KB");
      case PICC_TYPE_MIFARE_4K: return MFRC522_F("MIFARE 4KB");
      case PICC_TYPE_MIFARE_UL: return MFRC522_F("MIFARE Ultralight or Ultralight C");
      case PICC_TYPE_MIFARE_PLUS: return MFRC522_F("MIFARE Plus");
      case PICC_TYPE_TNP3XXX: return MFRC522_F("MIFARE TNP3XXX");
      case PICC_TYPE_NOT_COMPLETE: return MFRC522_F("SAK indicates UID is not complete.");
      default: return MFRC522_F("Unknown type");
    }
  }
  void PICC_DumpDetailsToSerial(Uid *u) {
    Serial.print(MFRC522_F("Card UID:"));
    for (byte i = 0; i < u->size; i++) { Serial.print(u->uidByte[i] < 0x10 ? " 0" : " "); Serial.print(u->uidByte[i], HEX); }
    Serial.println();
    Serial.print(MFRC522_F("Card SAK: "));
    if (u->sak < 0x10) Serial.print("0");
    Serial.println(u->sak, HEX);
    Serial.print(MFRC522_F("PICC type: "));
    Serial.println(PICC_GetTypeName(PICC_GetType(u->sak)));
  }
  void PICC_DumpMifareClassicSectorToSerial(Uid *u, MIFARE_Key *key, byte sector) {
    byte first = sector * 4, buffer[18];
    for (int8_t b = 3; b >= 0; b--) {
      byte block = first + b;
      if (b == 3) { if (sector < 10) Serial.print("   "); else Serial.print("  "); Serial.print(sector); Serial.print("   "); }
      else Serial.print("       ");
      if (block < 10) Serial.print("   "); else Serial.print("  ");
      Serial.print(block);
      if (b == 3) {
        StatusCode s = PCD_Authenticate(PICC_CMD_MF_AUTH_KEY_A, first, key, u);
        if (s != STATUS_OK) { Serial.print(MFRC522_F("PCD_Authenticate() failed: ")); Serial.println(GetStatusCodeName(s)); return; }
      }
      byte size = sizeof(buffer);
      StatusCode s = MIFARE_Read(block, buffer, &size);
      if (s != STATUS_OK) { Serial.print(MFRC522_F("MIFARE_Read() failed: ")); Serial.println(GetStatusCodeName(s)); continue; }
      for (byte i = 0; i < 16; i++) { Serial.print(buffer[i] < 0x10 ? " 0" : " "); Serial.print(buffer[i], HEX); if ((i % 4) == 3) Serial.print(" "); }
      Serial.println();
    }
  }
  void PICC_DumpMifareClassicToSerial(Uid *u, PICC_Type t, MIFARE_Key *key) {
    (void)t;
    Serial.println(MFRC522_F("Sector Block   0  1  2  3   4  5  6  7   8  9 10 11  12 13 14 15"));
    for (int8_t i = 15; i >= 0; i--) PICC_DumpMifareClassicSectorToSerial(u, key, i);
    PICC_HaltA();
    PCD_StopCrypto1();
  }
  void PICC_DumpToSerial(Uid *u) {
    MIFARE_Key key;
    PICC_DumpDetailsToSerial(u);
    PICC_Type t = PICC_GetType(u->sak);
    if (t == PICC_TYPE_MIFARE_MINI || t == PICC_TYPE_MIFARE_1K || t == PICC_TYPE_MIFARE_4K) {
      for (byte i = 0; i < 6; i++) key.keyByte[i] = 0xFF;
      PICC_DumpMifareClassicToSerial(u, t, &key);
    } else Serial.println(MFRC522_F("Dumping memory contents not implemented for that PICC type."));
    Serial.println();
    PICC_HaltA();
  }
  bool PICC_IsNewCardPresent() {
    byte atqa[2], size = sizeof(atqa);
    PCD_WriteRegister(TxModeReg, 0x00);
    PCD_WriteRegister(RxModeReg, 0x00);
    PCD_WriteRegister(ModWidthReg, 0x26);
    StatusCode s = PICC_RequestA(atqa, &size);
    return s == STATUS_OK || s == STATUS_COLLISION;
  }
  bool PICC_ReadCardSerial() { return PICC_Select(&uid) == STATUS_OK; }

 private:
  byte _cs, _rst;
  void begin() { SPI.beginTransaction(SPISettings(4000000u, MSBFIRST, SPI_MODE0)); digitalWrite(_cs, LOW); }
  void end() { digitalWrite(_cs, HIGH); SPI.endTransaction(); }
};
#endif
