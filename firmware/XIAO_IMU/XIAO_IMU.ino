// Seeed nRF52 Boards (non-mbed), board: Seeed XIAO nRF52840 Sense or Sense Plus.
#include <Arduino.h>
#include <Wire.h>
#include <bluefruit.h>
#include <FreeRTOS.h>
#include <queue.h>
#include <stdio.h>
#ifdef PIN_LSM6DS3TR_C_POWER
#define IMU_POWER PIN_LSM6DS3TR_C_POWER
#else
#error Select Seeed XIAO nRF52840 Sense or Sense Plus in the non-mbed Seeed nRF52 Boards package.
#endif
constexpr uint8_t ADDR=0x6A, WHO=0x0F, XL=0x10, GY=0x11, CTRL3=0x12, STATUS=0x1E, OUT=0x22;
int ar=4, gr=500;
bool ready=false;
// Static custom GATT service. Each value fits the default 20-byte ATT payload.
BLEService imuService("38952400-95a2-47fb-87c0-aefc773b5eb9");
BLECharacteristic bleData("38952401-95a2-47fb-87c0-aefc773b5eb9");
BLECharacteristic bleCommand("38952402-95a2-47fb-87c0-aefc773b5eb9");
BLECharacteristic bleAck("38952403-95a2-47fb-87c0-aefc773b5eb9");
struct Request { uint16_t handle; char text[21]; };
QueueHandle_t requestQueue=nullptr;
constexpr uint16_t USB=BLE_CONN_HANDLE_INVALID;
void onBleCommand(uint16_t handle,BLECharacteristic*,uint8_t* data,uint16_t length){
  if(!requestQueue||!length||length>20||memchr(data,0,length))return;
  Request r{};
  r.handle=handle;memcpy(r.text,data,length);
  xQueueSend(requestQueue,&r,0); // Bluetooth callback runs in the Bluefruit callback task.
}
void startBle(){
  requestQueue=xQueueCreate(4,sizeof(Request));
  if(!requestQueue)return;
  Bluefruit.configPrphBandwidth(BANDWIDTH_HIGH);
  if(!Bluefruit.begin())return;
  Bluefruit.setName("XIAO IMU");
  Bluefruit.Periph.setConnInterval(12,24); // 15–30 ms
  imuService.begin();
  bleData.setProperties(CHR_PROPS_NOTIFY);
  bleData.setPermission(SECMODE_OPEN,SECMODE_NO_ACCESS);
  bleData.setFixedLen(19);bleData.begin();
  bleCommand.setProperties(CHR_PROPS_WRITE);
  bleCommand.setPermission(SECMODE_NO_ACCESS,SECMODE_OPEN);
  bleCommand.setMaxLen(20);bleCommand.setWriteCallback(onBleCommand);bleCommand.begin();
  bleAck.setProperties(CHR_PROPS_NOTIFY);
  bleAck.setPermission(SECMODE_OPEN,SECMODE_NO_ACCESS);
  bleAck.setMaxLen(20);bleAck.begin();
  Bluefruit.Advertising.addFlags(BLE_GAP_ADV_FLAGS_LE_ONLY_GENERAL_DISC_MODE);
  Bluefruit.Advertising.addService(imuService);
  Bluefruit.ScanResponse.addName();
  Bluefruit.Advertising.restartOnDisconnect(true);
  Bluefruit.Advertising.setInterval(32,160);
  Bluefruit.Advertising.setFastTimeout(30);
  Bluefruit.Advertising.start(0);
}
char line[72]; size_t used=0; bool discard=false;

bool regWrite(uint8_t reg,uint8_t value){
  Wire1.beginTransmission(ADDR); Wire1.write(reg); Wire1.write(value);
  return Wire1.endTransmission()==0;
}
bool regRead(uint8_t reg,uint8_t *p,uint8_t n){
  Wire1.beginTransmission(ADDR); Wire1.write(reg);
  if(Wire1.endTransmission(false)!=0) return false;
  if(Wire1.requestFrom(ADDR,n)!=n){while(Wire1.available()) Wire1.read(); return false;}
  for(uint8_t i=0;i<n;i++) p[i]=Wire1.read();
  return true;
}
int abits(int n){switch(n){case 2:return 0;case 4:return 8;case 8:return 12;case 16:return 4;default:return -1;}}
int gbits(int n){switch(n){case 125:return 2;case 250:return 0;case 500:return 4;case 1000:return 8;case 2000:return 12;default:return -1;}}
bool setRange(int a,int g){
  int aa=abits(a), gg=gbits(g); if(aa<0||gg<0)return false;
  uint8_t x=0x30|aa, y=0x30|gg, v[2]; // 52 Hz on both channels.
  if(!regWrite(XL,x)||!regWrite(GY,y)||!regRead(XL,v,2)||v[0]!=x||v[1]!=y)return false;
  delay(65); // Allow new full-scale data to settle; discard one output block.
  uint8_t old[12];
  if(!regRead(OUT,old,12))return false;
  ar=a;gr=g;return true;
}
void reply(uint16_t handle,const char* msg){
  if(handle==USB){Serial.println(msg);return;}
  for(int n=0;n<3;n++){
    if(!bleAck.notifyEnabled(handle)||bleAck.notify(handle,msg,(uint16_t)strlen(msg)))return;
    delay(12);
  }
}
void ack(uint16_t handle,long id){
  char msg[21];snprintf(msg,sizeof(msg),"OK,%ld,%d,%d",id,ar,gr);reply(handle,msg);
}
void err(uint16_t handle,long id,const char* why){
  char msg[21];snprintf(msg,sizeof(msg),"ERR,%ld,%s",id,why);reply(handle,msg);
}
void command(const char* s,uint16_t handle){
  long id=0; int a=0,g=0; char tail;
  if(sscanf(s,"GET,%ld%c",&id,&tail)==1 && id>0 && id<=65535){if(ready)ack(handle,id);else err(handle,id,"IMU");return;}
  if(sscanf(s,"SET,%ld,%d,%d%c",&id,&a,&g,&tail)==3 && id>0 && id<=65535){
    if(!ready){err(handle,id,"IMU");return;}
    if(abits(a)<0||gbits(g)<0){err(handle,id,"RANGE");return;}
    if(a==ar&&g==gr){ack(handle,id);return;}
    int oa=ar,og=gr;
    if(setRange(a,g))ack(handle,id);else{ready=setRange(oa,og);err(handle,id,ready?"WRITE":"IMU");}
    return;
  }
  err(handle,(id>0&&id<=65535)?id:0,"COMMAND");
}
void setup(){
  Serial.begin(115200);
  pinMode(IMU_POWER,OUTPUT);digitalWrite(IMU_POWER,HIGH);delay(30);
  Wire1.begin();Wire1.setClock(400000);
  uint8_t who=0;
  ready=regRead(WHO,&who,1)&&who==0x6A&&regWrite(CTRL3,0x44)&&setRange(ar,gr); // BDU + auto-increment
  startBle();
}
int16_t s16(const uint8_t *p){return (int16_t)(uint16_t(p[0])|(uint16_t(p[1])<<8));}
void loop(){
  while(Serial.available()){
    char c=(char)Serial.read();
    if(c=='\n'){if(!discard&&used){line[used]=0;command(line,USB);}used=0;discard=false;}
    else if(c!='\r'&&!discard){if(used<sizeof(line)-1)line[used++]=c;else discard=true;}
  }
  Request request;
  if(requestQueue && xQueueReceive(requestQueue,&request,0)==pdTRUE){
    if(bleAck.notifyEnabled(request.handle))command(request.text,request.handle);
  }
  const bool usb=(bool)Serial, ble=bleData.notifyEnabled();
  if((!usb&&!ble)||!ready){delay(2);return;}
  uint8_t st,b[12];
  if(!regRead(STATUS,&st,1)||(st&3)!=3||!regRead(OUT,b,12)){delay(1);return;}
  const uint32_t t=millis();
  if(ble){
    uint8_t pkt[19]={
      uint8_t(t),uint8_t(t>>8),uint8_t(t>>16),uint8_t(t>>24),
      uint8_t(ar),uint8_t(gr),uint8_t(gr>>8)
    };
    memcpy(pkt+7,b+6,6); // acceleration XYZ
    memcpy(pkt+13,b,6);  // gyro XYZ
    bleData.notify(pkt,sizeof(pkt));
  }
  if(usb){
    char out[112];
    snprintf(out,sizeof(out),"D,%lu,%d,%d,%d,%d,%d,%d,%d,%d",
      (unsigned long)t,ar,gr,s16(b+6),s16(b+8),s16(b+10),s16(b),s16(b+2),s16(b+4));
    Serial.println(out);
  }
}
