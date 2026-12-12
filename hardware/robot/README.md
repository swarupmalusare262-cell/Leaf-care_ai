# LeafCare AI Robot prototype

## Architecture and scope

A classic ESP32 DevKit reads a calibrated soil-pH amplifier and a capacitive
soil-moisture sensor; local firmware can operate low-voltage pump drivers.
A Raspberry Pi or other Linux computer receives the serial readings and uses
a USB plant camera, then uploads telemetry and the latest JPEG snapshot to
the authenticated LeafCare AI account. The cloud does **not** control the
pumps; a network failure cannot prolong a pump pulse.

This is a reference prototype. It has not been wired, compiled on Arduino IDE,
calibrated, or tested on physical equipment. Start with LEDs instead of pumps.
No autonomous driving or obstacle avoidance is included.

## 1. Hardware

- Classic ESP32 DevKit and Raspberry Pi (or Linux mini PC), USB cable.
- Calibratable capacitive soil moisture sensor, powered/conditioned within
  the ADC voltage ratings. ADC1 GPIO35.
- Soil-rated pH electrode/amplifier, ADC1 GPIO34. A standard glass liquid
  pH electrode requires a suitable soil/water preparation; do not insert
  an ordinary water electrode into dry soil. Never connect a bare electrode
  or a 5 V signal directly to ESP32 ADC.
- USB camera aimed only at plants.
- Normally-off, active-high, low-voltage water and dosing pump drivers
  (GPIO25 and GPIO26). Use rated drivers, independent fused supply, flyback
  protection, external pull-downs and a hardwired emergency power cutoff.
  Never connect a pump directly to a GPIO or work with mains voltage.
- Fail-open, local interlocks: arm GPIO27; water tank ready GPIO32;
  separate fertilizer enable GPIO33; fertilizer tank ready GPIO23.
  Each input must be verified with the wiring and firmware. An open or
  disconnected input inhibits its associated pump.
- Use a hardware watchdog/time-limit and independent dry-run/overflow
  protection; software alone cannot guarantee safety. Do not leave a
  prototype unattended.

## 2. Firmware and calibration

Open [leafcare_robot_esp32/leafcare_robot_esp32.ino](leafcare_robot_esp32/leafcare_robot_esp32.ino)
in Arduino IDE with the classic ESP32 board selected. By default all
calibration constants are invalid, automatic irrigation is false, and
pump times are zero. Calibrate the pH amplifier against fresh pH 7 and 4
buffers and record stable millivolt values. For a soil moisture sensor,
measure and record dry/wet reference endpoints in the actual soil type
and installation. The reported 0–100% value is a **relative calibrated
index**, not absolute volumetric water content.

Use site/crop-specific irrigation thresholds obtained by measurement and
agronomic guidance. Do not assume that any particular percentage means
every plant needs water. Verify sensor faults, polarity, relay OFF at
boot, physical stop, float switches, and pulse limits using LEDs and
then water-only bench tests. Establish pump flow with a measured
collection volume and duration. Only then may the local operator set
the threshold, pulse duration and AUTO_WATER=true. Reference limits:
5 s maximum water pulse, 2 s maximum feed pulse, 10 minute cooldown,
three water activations per boot, one feed activation per boot. These
are conservative prototype limits, not recommended crop doses. Restarting
resets firmware counters; do not use rebooting to bypass limits.

Firmware requires three consecutive dry samples, valid calibrated moisture,
arm and tank readiness before a water activation. It stops at a local
time limit or unsafe input. STOP over USB latches software stop until
reboot; the independent physical stop is the primary safety mechanism.

## 3. Pair and run the gateway

In LeafCare, sign in to your farmer account, open **Robot Control Centre**,
then choose **Pair robot / rotate key**. Save the one-time token privately.
Rotating a key clears previous robot data and revokes the old key. Unpairing
clears uploaded data, but does NOT stop local automation.

On Raspberry Pi/Linux with Python 3.10+ and an available USB serial port:

```bash
cd hardware/robot
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
read -rsp "Robot token: " LEAFCARE_ROBOT_TOKEN; export LEAFCARE_ROBOT_TOKEN; echo
python gateway.py --port /dev/ttyUSB0 --camera 0
```

Use the actual serial device (sometimes /dev/ttyACM0). Configure OS serial
permissions if necessary. Close Arduino Serial Monitor. Use --no-camera for
sensor-only operation. If OpenCV wheels are unavailable on your Pi, install
a compatible OS OpenCV package or use sensor-only mode. The gateway posts
telemetry about every 30 seconds and a snapshot about every 60 seconds,
subject to network latency. This is a periodic snapshot feed, not video.
Render free-tier sleeping and outages may delay uploads. Re-pairing or
disconnecting cloud services is NOT a pump stop.

The dashboard displays pH, relative moisture, latest snapshot, local
interlocks, actuator outputs and activation counts. It keeps the latest
120 telemetry rows and one photo per account. The table shows the latest
30 readings. Click **Analyze latest plant photo** to load it into the
existing disease scanner and select the correct crop. The existing model
coverage limitations still apply. Only authorized plant imagery should
be captured.

## 4. Fertilizer: approved plan ONLY

A pH sensor, moisture sensor or leaf image cannot determine N/P/K
requirements or a safe dose. Obtain a crop-specific soil-test recommendation,
for example from a KVK or qualified agronomist. Confirm product, formulation,
soil conditions, approved application timing, target volume and calibrated
pump flow. Never automatically mix or prescribe chemicals from a photo.

The reference firmware has the fertilizer pump disabled (FEED_MS=0).
After supervised water-only tests, the local operator may set FEED_MS to
the calibrated duration matching an independently approved plan within the
hard prototype cap. Use a separate physical fertilizer enable switch and
tank float. A local plan may schedule a **one-time** request, with an
explicit timezone-aware valid window, approval identity and soil-test
reference. No example approval or active dose is provided. Create a private
JSON file with keys plan_id, approved (true only after real approval),
approved_by, soil_test_reference, not_before_utc, not_after_utc. Run the
gateway with --feed-plan /path/to/private-plan.json only after approval and
physical setup. It waits for the locally reported ready interlocks; a
persistent local attempt ledger prevents automatic repeats, including
ambiguous failures. The firmware also limits one feed activation per boot.
If an attempt fails, investigate physically before planning any new dose.
The output count is **not** confirmation of flow, delivered volume or
nutrient uptake. A flow meter/independent feedback is needed for verified
dispensing. No chemical quantity is calculated by the website.

## References

- Soil-specific sensor calibration and irrigation scheduling:
  https://extension.umn.edu/natural-resources/conservation/agricultural-soil-and-water/irrigation/soil-moisture-sensors-for-irrigation-scheduling
- Soil testing and crop-specific fertilizer recommendations:
  https://extension.psu.edu/soil-testing


## 5. Dashboard screening and data export

Choose the actual crop in Robot Control Centre, then enable automatic screening if you consent to sending plant photos to the existing AI model. A visible dashboard tab screens fresh new snapshots no more often than every five minutes in that page session. It stops when the tab is left or hidden; it is not a 24-hour server-side AI job. Results are saved in existing scan history. Unsupported crops and model failures do not generate confident diagnoses. Neither analysis nor CSV export can actuate equipment.

Download CSV exports the latest 120 saved readings in UTC, including the reported pump activation counts (not measured delivery volume). Unpairing or rotating a key clears these records; download first if needed.

## 6. Commissioning checklist

- Confirm exact board, sensor voltage ranges, probe type, driver polarity and wiring.
- Compile and flash the firmware with pumps physically disconnected.
- Calibrate pH and relative moisture; validate against independent measurements.
- Test telemetry and camera from the actual Pi, including loss of network.
- Check emergency cutoff and float switches, then test with LEDs before any pump.
- Measure water-only flow under supervision; commission only with an approved crop-specific threshold and nutrient plan.
- Verify actual pump delivery independently. No autonomous driving is provided: mobility and obstacle protection require a separate design matched to the chassis and motor drivers.
