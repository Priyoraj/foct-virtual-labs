"""FoCT Virtual Labs - IoT Lab: mfrc522, written for the lab after the mfrc522 package's SimpleMFRC522 and MFRC522 classes
(MIT). The RC522 reader is on SPI0: its SDA (chip select) on CE0 (GPIO8, as usual) or CE1 (GPIO7), RST on GPIO25.

    from mfrc522 import SimpleMFRC522
    reader = SimpleMFRC522()
    id, text = reader.read()        # waits for a card
"""
import time
import spidev
import RPi.GPIO as GPIO


class MFRC522:
    MAX_LEN = 16
    PCD_IDLE, PCD_AUTHENT, PCD_TRANSCEIVE, PCD_RESETPHASE, PCD_CALCCRC = 0x00, 0x0E, 0x0C, 0x0F, 0x03
    PICC_REQIDL, PICC_REQALL, PICC_ANTICOLL, PICC_SElECTTAG = 0x26, 0x52, 0x93, 0x93
    PICC_AUTHENT1A, PICC_AUTHENT1B, PICC_READ, PICC_WRITE, PICC_HALT = 0x60, 0x61, 0x30, 0xA0, 0x50
    MI_OK, MI_NOTAGERR, MI_ERR = 0, 1, 2
    CommandReg, CommIEnReg, DivlEnReg, CommIrqReg, DivIrqReg, ErrorReg = 0x01, 0x02, 0x03, 0x04, 0x05, 0x06
    Status2Reg, FIFODataReg, FIFOLevelReg, ControlReg, BitFramingReg = 0x08, 0x09, 0x0A, 0x0C, 0x0D
    ModeReg, TxControlReg, TxAutoReg, CRCResultRegM, CRCResultRegL = 0x11, 0x14, 0x15, 0x21, 0x22
    TModeReg, TPrescalerReg, TReloadRegH, TReloadRegL, VersionReg = 0x2A, 0x2B, 0x2C, 0x2D, 0x37

    def __init__(self, bus=0, device=0, spd=1000000, pin_mode=10, pin_rst=-1, debugLevel="WARNING"):
        self.spi = spidev.SpiDev()
        self.spi.open(bus, device)
        self.spi.max_speed_hz = spd
        GPIO.setwarnings(False)
        if GPIO.getmode() is None:
            GPIO.setmode(pin_mode)
        if pin_rst == -1:
            pin_rst = 25 if GPIO.getmode() == GPIO.BCM else 22   # RST on GPIO25 (BOARD pin 22)
        GPIO.setup(pin_rst, GPIO.OUT)
        GPIO.output(pin_rst, 1)
        self.MFRC522_Init()

    def Write_MFRC522(self, addr, val):
        self.spi.xfer2([(addr << 1) & 0x7E, val])

    def Read_MFRC522(self, addr):
        return self.spi.xfer2([((addr << 1) & 0x7E) | 0x80, 0])[1]

    def Close_MFRC522(self):
        self.spi.close()

    def SetBitMask(self, reg, mask):
        self.Write_MFRC522(reg, self.Read_MFRC522(reg) | mask)

    def ClearBitMask(self, reg, mask):
        self.Write_MFRC522(reg, self.Read_MFRC522(reg) & (~mask))

    def AntennaOn(self):
        if ~(self.Read_MFRC522(self.TxControlReg)) & 0x03:
            self.SetBitMask(self.TxControlReg, 0x03)

    def AntennaOff(self):
        self.ClearBitMask(self.TxControlReg, 0x03)

    def MFRC522_Reset(self):
        self.Write_MFRC522(self.CommandReg, self.PCD_RESETPHASE)

    def MFRC522_ToCard(self, command, sendData):
        backData, backLen, status = [], 0, self.MI_ERR
        irqEn, waitIRq = (0x12, 0x10) if command == self.PCD_AUTHENT else (0x77, 0x30)
        self.Write_MFRC522(self.CommIEnReg, irqEn | 0x80)
        self.ClearBitMask(self.CommIrqReg, 0x80)
        self.SetBitMask(self.FIFOLevelReg, 0x80)
        self.Write_MFRC522(self.CommandReg, self.PCD_IDLE)
        for b in sendData:
            self.Write_MFRC522(self.FIFODataReg, b)
        self.Write_MFRC522(self.CommandReg, command)
        if command == self.PCD_TRANSCEIVE:
            self.SetBitMask(self.BitFramingReg, 0x80)
        i = 2000
        while True:
            n = self.Read_MFRC522(self.CommIrqReg)
            i -= 1
            if not (i != 0 and not (n & 0x01) and not (n & waitIRq)):
                break
        self.ClearBitMask(self.BitFramingReg, 0x80)
        if i != 0:
            if (self.Read_MFRC522(self.ErrorReg) & 0x1B) == 0x00:
                status = self.MI_OK
                if n & irqEn & 0x01:
                    status = self.MI_NOTAGERR
                if command == self.PCD_TRANSCEIVE:
                    n = self.Read_MFRC522(self.FIFOLevelReg)
                    lastBits = self.Read_MFRC522(self.ControlReg) & 0x07
                    backLen = (n - 1) * 8 + lastBits if lastBits != 0 else n * 8
                    n = max(1, min(n, self.MAX_LEN))
                    backData = [self.Read_MFRC522(self.FIFODataReg) for _ in range(n)]
            else:
                status = self.MI_ERR
        return (status, backData, backLen)

    def MFRC522_Request(self, reqMode):
        self.Write_MFRC522(self.BitFramingReg, 0x07)
        status, backData, backBits = self.MFRC522_ToCard(self.PCD_TRANSCEIVE, [reqMode])
        if status != self.MI_OK or backBits != 0x10:
            status = self.MI_ERR
        return (status, backBits)

    def MFRC522_Anticoll(self):
        self.Write_MFRC522(self.BitFramingReg, 0x00)
        status, backData, backBits = self.MFRC522_ToCard(self.PCD_TRANSCEIVE, [self.PICC_ANTICOLL, 0x20])
        if status == self.MI_OK:
            if len(backData) == 5:
                serNumCheck = 0
                for i in range(4):
                    serNumCheck ^= backData[i]
                if serNumCheck != backData[4]:
                    status = self.MI_ERR
            else:
                status = self.MI_ERR
        return (status, backData)

    def CalulateCRC(self, pIndata):
        self.ClearBitMask(self.DivIrqReg, 0x04)
        self.SetBitMask(self.FIFOLevelReg, 0x80)
        for b in pIndata:
            self.Write_MFRC522(self.FIFODataReg, b)
        self.Write_MFRC522(self.CommandReg, self.PCD_CALCCRC)
        i = 0xFF
        while True:
            n = self.Read_MFRC522(self.DivIrqReg)
            i -= 1
            if not (i != 0 and not (n & 0x04)):
                break
        return [self.Read_MFRC522(self.CRCResultRegL), self.Read_MFRC522(self.CRCResultRegM)]

    def MFRC522_SelectTag(self, serNum):
        buf = [self.PICC_SElECTTAG, 0x70] + list(serNum[:5])
        buf += self.CalulateCRC(buf)
        status, backData, backLen = self.MFRC522_ToCard(self.PCD_TRANSCEIVE, buf)
        return backData[0] if status == self.MI_OK and backLen == 0x18 else 0

    def MFRC522_Auth(self, authMode, BlockAddr, Sectorkey, serNum):
        buff = [authMode, BlockAddr] + list(Sectorkey) + list(serNum[:4])
        status, backData, backLen = self.MFRC522_ToCard(self.PCD_AUTHENT, buff)
        if not (self.Read_MFRC522(self.Status2Reg) & 0x08):
            status = self.MI_ERR
        return status

    def MFRC522_StopCrypto1(self):
        self.ClearBitMask(self.Status2Reg, 0x08)

    def MFRC522_Read(self, blockAddr):
        recvData = [self.PICC_READ, blockAddr]
        recvData += self.CalulateCRC(recvData)
        status, backData, backLen = self.MFRC522_ToCard(self.PCD_TRANSCEIVE, recvData)
        if status != self.MI_OK or len(backData) < 16:
            return None
        return backData[:16]

    def MFRC522_Write(self, blockAddr, writeData):
        buff = [self.PICC_WRITE, blockAddr]
        buff += self.CalulateCRC(buff)
        status, backData, backLen = self.MFRC522_ToCard(self.PCD_TRANSCEIVE, buff)
        if status != self.MI_OK or backLen != 4 or (backData[0] & 0x0F) != 0x0A:
            return self.MI_ERR
        buf = list(writeData[:16]) + [0] * (16 - len(writeData[:16]))
        buf += self.CalulateCRC(buf)
        status, backData, backLen = self.MFRC522_ToCard(self.PCD_TRANSCEIVE, buf)
        if status != self.MI_OK or backLen != 4 or (backData[0] & 0x0F) != 0x0A:
            return self.MI_ERR
        return self.MI_OK

    def MFRC522_Init(self):
        self.MFRC522_Reset()
        self.Write_MFRC522(self.TModeReg, 0x8D)
        self.Write_MFRC522(self.TPrescalerReg, 0x3E)
        self.Write_MFRC522(self.TReloadRegL, 30)
        self.Write_MFRC522(self.TReloadRegH, 0)
        self.Write_MFRC522(self.TxAutoReg, 0x40)
        self.Write_MFRC522(self.ModeReg, 0x3D)
        self.AntennaOn()


class SimpleMFRC522:
    READER = None
    KEY = [0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF]
    BLOCK_ADDRS = [8, 9, 10]

    def __init__(self, bus=0, device=0):
        self.READER = MFRC522(bus=bus, device=device)

    def read(self):
        id, text = self.read_no_block()
        while not id:
            time.sleep(0.05)
            id, text = self.read_no_block()
        return id, text

    def read_id(self):
        id = self.read_id_no_block()
        while not id:
            time.sleep(0.05)
            id = self.read_id_no_block()
        return id

    def read_id_no_block(self):
        status, TagType = self.READER.MFRC522_Request(self.READER.PICC_REQIDL)
        if status != self.READER.MI_OK:
            return None
        status, uid = self.READER.MFRC522_Anticoll()
        if status != self.READER.MI_OK:
            return None
        return self.uid_to_num(uid)

    def read_no_block(self):
        status, TagType = self.READER.MFRC522_Request(self.READER.PICC_REQIDL)
        if status != self.READER.MI_OK:
            return None, None
        status, uid = self.READER.MFRC522_Anticoll()
        if status != self.READER.MI_OK:
            return None, None
        id = self.uid_to_num(uid)
        self.READER.MFRC522_SelectTag(uid)
        status = self.READER.MFRC522_Auth(self.READER.PICC_AUTHENT1A, 11, self.KEY, uid)
        data, text = [], None
        if status == self.READER.MI_OK:
            for block in self.BLOCK_ADDRS:
                d = self.READER.MFRC522_Read(block)
                if d:
                    data += d
            if data:
                text = "".join(chr(i) for i in data)
        self.READER.MFRC522_StopCrypto1()
        return id, text

    def write(self, text):
        id, text_in = self.write_no_block(text)
        while not id:
            time.sleep(0.05)
            id, text_in = self.write_no_block(text)
        return id, text_in

    def write_no_block(self, text):
        status, TagType = self.READER.MFRC522_Request(self.READER.PICC_REQIDL)
        if status != self.READER.MI_OK:
            return None, None
        status, uid = self.READER.MFRC522_Anticoll()
        if status != self.READER.MI_OK:
            return None, None
        id = self.uid_to_num(uid)
        self.READER.MFRC522_SelectTag(uid)
        status = self.READER.MFRC522_Auth(self.READER.PICC_AUTHENT1A, 11, self.KEY, uid)
        self.READER.MFRC522_Read(11)
        if status == self.READER.MI_OK:
            data = bytearray(text.ljust(len(self.BLOCK_ADDRS) * 16).encode("ascii", "replace")[:len(self.BLOCK_ADDRS) * 16])
            for i, block in enumerate(self.BLOCK_ADDRS):
                self.READER.MFRC522_Write(block, data[i * 16:(i + 1) * 16])
        self.READER.MFRC522_StopCrypto1()
        return id, text[:len(self.BLOCK_ADDRS) * 16]

    def uid_to_num(self, uid):
        n = 0
        for i in range(0, 5):
            n = n * 256 + uid[i]
        return n
