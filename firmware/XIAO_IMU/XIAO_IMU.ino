// Seeed nRF52 Boards (non-mbed), board: Seeed XIAO nRF52840 Sense.
#include <Arduino.h>
#include <Wire.h>
#include <stdio.h>
#ifdef PIN_LSM6DS3TR_C_POWER
#define IMU_POWER PIN_LSM6DS3TR_C_POWER
#else
#error Select Seeed XIAO nRF52840 Sense in the non-mbed Seeed nRF52 Boards package.
#endif
constexpr uint8_t ADDR=0x6A, WHO=0x0F, XL=0x10, GY=0x11, CTRL3=0x12, STATUS=0x1E, OUT=0x22;
int ar=4, gr=500;
bool ready=false;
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
void ack(long id){
  Serial.print("OK,");Serial.print(id);Serial.print(',');Serial.print(ar);Serial.print(',');Serial.println(gr);
}
void err(long id,const char* why){
  Serial.print("ERR,");Serial.print(id);Serial.print(',');Serial.println(why);
}
void command(const char* s){
  long id=0; int a=0,g=0; char tail;
  if(sscanf(s,"GET,%ld%c",&id,&tail)==1 && id>0){if(ready)ack(id);else err(id,"IMU");return;}
  if(sscanf(s,"SET,%ld,%d,%d%c",&id,&a,&g,&tail)==3 && id>0){
    if(!ready){err(id,"IMU");return;}
    if(abits(a)<0||gbits(g)<0){err(id,"RANGE");return;}
    if(a==ar&&g==gr){ack(id);return;}
    int oa=ar,og=gr;
    if(setRange(a,g))ack(id);else{ready=setRange(oa,og);err(id,ready?"WRITE":"IMU");}
    return;
  }
  err(id,"COMMAND");
}
void setup(){
  Serial.begin(115200);
  pinMode(IMU_POWER,OUTPUT);digitalWrite(IMU_POWER,HIGH);delay(30);
  Wire1.begin();Wire1.setClock(400000);
  uint8_t who=0;
  ready=regRead(WHO,&who,1)&&who==0x6A&&regWrite(CTRL3,0x44)&&setRange(ar,gr); // BDU + auto-increment
}
int16_t s16(const uint8_t *p){return (int16_t)(uint16_t(p[0])|(uint16_t(p[1])<<8));}
void loop(){
  while(Serial.available()){
    char c=(char)Serial.read();
    if(c=='\n'){if(!discard&&used){line[used]=0;command(line);}used=0;discard=false;}
    else if(c!='\r'&&!discard){if(used<sizeof(line)-1)line[used++]=c;else discard=true;}
  }
  if(!Serial||!ready){delay(2);return;}
  uint8_t st,b[12];
  if(!regRead(STATUS,&st,1)||(st&3)!=3||!regRead(OUT,b,12)){delay(1);return;}
  // D,board_ms,accel_range,gyro_range,ax,ay,az,gx,gy,gz (int16 raw counts)
  char out[112];
  snprintf(out,sizeof(out),"D,%lu,%d,%d,%d,%d,%d,%d,%d,%d",
    (unsigned long)millis(),ar,gr,s16(b+6),s16(b+8),s16(b+10),s16(b),s16(b+2),s16(b+4));
  Serial.println(out);
}
