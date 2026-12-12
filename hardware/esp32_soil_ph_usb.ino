/*
 * LeafCare AI Soil pH USB sensor — ESP32 DevKit (classic ESP32)
 * Compatible with a suitable analog pH electrode amplifier (NOT a bare electrode).
 *
 * Required:
 *   1) A compatible analog pH probe + signal conditioning/amplifier board.
 *   2) ESP32 DevKit: amplified analog output -> ADC1 GPIO34,
 *      grounds connected. Probe/amplifier power per its own datasheet.
 *   3) IMPORTANT: never exceed the ESP32 ADC pin voltage rating.
 *      Many pH modules output up to 5 V; use a suitable divider/buffer
 *      and calibrate after adding it. ESP32 GPIOs are NOT 5 V tolerant.
 *   4) Buffer solutions pH 7.00 and 4.00 for TWO-POINT calibration.
 *
 * Calibration from Arduino Serial Monitor, 115200 baud, newline:
 *   Immerse in pH 7.00 buffer; allow to stabilize; send CAL7
 *   Rinse; immerse in pH 4.00 buffer; stabilize; send CAL4
 *   Send STATUS to inspect calibration, CLEAR to reset.
 * CAL7 and CAL4 readings are persisted to ESP32 flash using Preferences.
 *
 * Then remove the probe from buffer, clean and test the recommended
 * soil-water slurry (or direct soil, ONLY if your probe is rated for it).
 * Close Serial Monitor before connecting the LeafCare website via USB.
 *
 * Output protocol (only after calibration):
 *   {"ph":6.72,"calibrated":true}
 *
 * pH values depend on calibration, probe chemistry, temperature and soil
 * preparation. This code is an educational integration, NOT a certified
 * laboratory soil pH measurement or a universal plug-and-play driver.
 */
#include <Arduino.h>
#include <Preferences.h>
#include <math.h>

static constexpr int PH_PIN = 34;       // GPIO34, ADC1 on classic ESP32 DevKit
static constexpr int SAMPLES = 32;
static constexpr int SAMPLE_DELAY_MS = 8;
static constexpr uint32_t REPORT_EVERY_MS = 1500;

Preferences prefs;
float mvAt7 = NAN;
float mvAt4 = NAN;
uint32_t previousReport = 0;
String command;

float readMilliVolts() {
  float sum = 0;
  for (int i = 0; i < SAMPLES; ++i) {
    sum += (float)analogReadMilliVolts(PH_PIN);
    delay(SAMPLE_DELAY_MS);
  }
  return sum / (float)SAMPLES;
}

bool isCalibrated() {
  return isfinite(mvAt4) && isfinite(mvAt7) &&
    fabsf(mvAt4 - mvAt7) >= 30.0f;
}

void showStatus() {
  Serial.print("STATUS pH7_mV=");
  Serial.print(mvAt7, 1);
  Serial.print(" pH4_mV=");
  Serial.print(mvAt4, 1);
  Serial.print(" calibrated=");
  Serial.println(isCalibrated() ? "true" : "false");
}

void handleCommand(String line) {
  line.trim();
  line.toUpperCase();
  if (line == "STATUS") {
    showStatus();
  } else if (line == "CAL7" || line == "CAL4") {
    const float mv = readMilliVolts();
    if (!isfinite(mv) || mv < 10.0f || mv > 3270.0f) {
      Serial.println("ERROR: ADC voltage invalid; check wiring and power.");
      return;
    }
    if (line == "CAL7") {
      mvAt7 = mv;
      prefs.putFloat("mv7", mv);
    } else {
      mvAt4 = mv;
      prefs.putFloat("mv4", mv);
    }
    Serial.print("Calibration stored for "); Serial.print(line);
    Serial.print(" at "); Serial.print(mv, 1); Serial.println(" mV");
    showStatus();
  } else if (line == "CLEAR") {
    prefs.clear();
    mvAt7 = NAN; mvAt4 = NAN;
    Serial.println("Calibration cleared. Repeat CAL7 and CAL4.");
  } else if (line.length()) {
    Serial.println("Use CAL7, CAL4, STATUS, or CLEAR");
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(PH_PIN, INPUT);
  analogReadResolution(12);
  prefs.begin("leafcare-ph", false);
  mvAt7 = prefs.getFloat("mv7", NAN);
  mvAt4 = prefs.getFloat("mv4", NAN);
  delay(500);
  Serial.println("LeafCare AI pH probe ready. Calibrate with CAL7 then CAL4.");
  showStatus();
}

void loop() {
  while (Serial.available()) {
    const char c = (char)Serial.read();
    if (c == '\n' || c == '\r') {
      if (command.length()) {
        handleCommand(command);
        command = "";
      }
    } else if (command.length() < 30 && c >= 32 && c < 127) {
      command += c;
    }
  }

  if (millis() - previousReport < REPORT_EVERY_MS) return;
  previousReport = millis();

  if (!isCalibrated()) {
    Serial.println("STATUS: CALIBRATION_REQUIRED");
    return;
  }
  const float voltage = readMilliVolts();
  // Linear two-point mapping between the measured pH 4 and pH 7 buffers.
  const float pH = 7.0f + (voltage - mvAt7) * (4.0f - 7.0f) / (mvAt4 - mvAt7);

  if (!isfinite(pH) || pH < 0.0f || pH > 14.0f) {
    Serial.println("STATUS: INVALID_READING");
    return;
  }

  Serial.print("{\"ph\":");
  Serial.print(pH, 2);
  Serial.println(",\"calibrated\":true}");
}
