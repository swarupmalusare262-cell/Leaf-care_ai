/*
 LeafCare prototype robot controller: classic ESP32 DevKit, USB serial 115200.
 NO ACTUATION until calibration and local configuration below are explicitly set.
 This is reference firmware, NOT a certified unattended controller.
 Use normally-off low-voltage drivers, flyback protection, independent fused
 pump power, physical emergency cutoff, and hardware timeout. Do not use mains.
 A bare pH electrode cannot drive an ADC. Use a suitable amplifier with safe
 ADC voltage and an electrode rated for the soil measurement method.
*/
#include <Arduino.h>
#include <math.h>

constexpr int PH_PIN=34, MOISTURE_PIN=35;
constexpr int WATER_OUT=25, FEED_OUT=26;
constexpr int ARM_PIN=27, WATER_OK_PIN=32, FEED_ENABLE_PIN=33, FEED_OK_PIN=23;
// Inputs use pull-ups: normally-open/disconnected inputs inhibit actuation.
// Wire independent physical emergency stop and tank protection in pump power path.
constexpr float PH7_MV=-1, PH4_MV=-1; // measured calibration buffers, not examples
constexpr float DRY_MV=-1, WET_MV=-1; // site-specific measured reference endpoints
constexpr float DRY_TRIGGER=-1; // calibrated relative moisture %, not VWC
constexpr bool AUTO_WATER=false;
constexpr uint32_t WATER_MS=0, FEED_MS=0; // set ONLY after flow/volume calibration
constexpr uint32_t MAX_WATER_MS=5000, MAX_FEED_MS=2000;
constexpr uint32_t COOLDOWN_MS=600000; // soak time; conservative bench limits
constexpr uint32_t MAX_WATER_CYCLES=3; // per power-on session; not daily quota
constexpr uint32_t SAMPLE_MS=1500;
float ph=NAN, moisture=NAN;
uint32_t waterCycles=0, feedCycles=0, lastEnd=0, started=0, duration=0, lastSample=0;
enum Pump { NONE, WATER, FEED };
Pump running=NONE;
uint8_t dryCount=0;
char command[24]; size_t used=0;
bool stopped=false;
bool closed(int pin){return digitalRead(pin)==LOW;}
bool arm(){return closed(ARM_PIN)&&!stopped;}
bool tank(){return closed(WATER_OK_PIN);}
bool feedInterlock(){return closed(FEED_ENABLE_PIN)&&closed(FEED_OK_PIN);}
bool validCal(float a,float b){return a>=10&&a<=3270&&b>=10&&b<=3270&&fabsf(a-b)>=50;}
float readMv(int pin){
  uint32_t sum=0;
  for(int i=0;i<8;i++)sum+=analogReadMilliVolts(pin);
  return sum/8.0f;
}
bool validValue(float v,float max){return isfinite(v)&&v>=0&&v<=max;}
bool thresholdOk(){return DRY_TRIGGER>0&&DRY_TRIGGER<100;}
bool waterEnabled(){return AUTO_WATER&&WATER_MS>0&&WATER_MS<=MAX_WATER_MS&&thresholdOk()&&validCal(DRY_MV,WET_MV);}
void outputsOff(){digitalWrite(WATER_OUT,LOW);digitalWrite(FEED_OUT,LOW);}
void stopPump(){
  outputsOff();
  if(running!=NONE)lastEnd=millis();
  running=NONE; duration=0;
}
bool ready(){return arm()&&running==NONE&&millis()-lastEnd>=COOLDOWN_MS&&validValue(moisture,100);}
bool feedReady(){return ready()&&tank()&&feedInterlock()&&validValue(ph,14)&&FEED_MS>0&&FEED_MS<=MAX_FEED_MS&&feedCycles==0;}
void startPump(Pump p){
  if(!ready()||!tank())return;
  if(p==WATER){
    if(!waterEnabled()||waterCycles>=MAX_WATER_CYCLES||dryCount<3||moisture>=DRY_TRIGGER)return;
    duration=WATER_MS; waterCycles++;
  }else if(p==FEED){
    if(!feedReady())return;
    duration=FEED_MS; feedCycles++;
  }else return;
  outputsOff();started=millis();running=p;
  digitalWrite(p==WATER?WATER_OUT:FEED_OUT,HIGH);
  dryCount=0;
}
void readSensors(){
  const float p=readMv(PH_PIN), m=readMv(MOISTURE_PIN);
  ph=NAN;moisture=NAN;
  if(validCal(PH7_MV,PH4_MV)&&p>=10&&p<=3270){
    float v=7.0f+(p-PH7_MV)*(-3.0f)/(PH4_MV-PH7_MV);
    if(validValue(v,14))ph=v;
  }
  if(validCal(DRY_MV,WET_MV)&&m>=10&&m<=3270){
    float v=100.0f*(m-DRY_MV)/(WET_MV-DRY_MV);
    // Out-of-reference readings inhibit control rather than clamping faults.
    if(validValue(v,100))moisture=v;
  }
  if(validValue(moisture,100)&&thresholdOk()&&moisture<DRY_TRIGGER){
    if(dryCount<3)dryCount++;
  }else dryCount=0;
}
void enforce(){
  if(running!=NONE&&(!arm()||!tank()||!validValue(moisture,100)||
      (running==FEED&&(!feedInterlock()||!validValue(ph,14)))||
      millis()-started>=duration))stopPump();
}
void b(bool x){Serial.print(x?"true":"false");}
void val(float x){if(isfinite(x))Serial.print(x,2);else Serial.print("null");}
void report(){
  Serial.print("{\"soil_ph\":");val(ph);
  Serial.print(",\"moisture_percent\":");val(moisture);
  Serial.print(",\"ph_calibrated\":");b(validValue(ph,14));
  Serial.print(",\"moisture_calibrated\":");b(validValue(moisture,100));
  Serial.print(",\"armed\":");b(arm());
  Serial.print(",\"tank_ok\":");b(tank());
  Serial.print(",\"water_pump\":");b(running==WATER);
  Serial.print(",\"fertilizer_pump\":");b(running==FEED);
  Serial.print(",\"auto_irrigation\":");b(waterEnabled());
  Serial.print(",\"moisture_threshold\":");val(thresholdOk()?DRY_TRIGGER:NAN);
  Serial.print(",\"water_cycles\":");Serial.print(waterCycles);
  Serial.print(",\"feed_cycles\":");Serial.print(feedCycles);
  Serial.print(",\"feed_ready\":");b(feedReady());
  Serial.println("}");
}
void handle(){
  command[used]=0;
  if(strcmp(command,"STOP")==0){stopped=true;stopPump();}
  // No remotely provided duration, threshold or chemical dose is accepted.
  if(strcmp(command,"FEED")==0)startPump(FEED);
  used=0;
}
void setup(){
  digitalWrite(WATER_OUT,LOW);digitalWrite(FEED_OUT,LOW);
  pinMode(WATER_OUT,OUTPUT);pinMode(FEED_OUT,OUTPUT);outputsOff();
  pinMode(ARM_PIN,INPUT_PULLUP);pinMode(WATER_OK_PIN,INPUT_PULLUP);
  pinMode(FEED_ENABLE_PIN,INPUT_PULLUP);pinMode(FEED_OK_PIN,INPUT_PULLUP);
  analogReadResolution(12);Serial.begin(115200);
  lastEnd=millis(); // full cooldown on startup
}
void loop(){
  enforce();
  // Limit command processing so a noisy serial input cannot starve the pump timeout.
  for(int i=0;i<32&&Serial.available();i++){
    char c=Serial.read();
    if(c=='\n'||c=='\r'){if(used)handle();}
    else if(used<sizeof(command)-1&&c>=32&&c<127)command[used++]=c;
    else used=0;
  }
  if(millis()-lastSample>=SAMPLE_MS){
    lastSample=millis();readSensors();enforce();
    if(waterEnabled())startPump(WATER);
    report();
  }
  enforce();
  delay(2);
}
