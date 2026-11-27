# CoffeeSP

ESPHome firmware for an espresso machine on a CleverCoffee board: boiler temperature control, brew and steam modes, and the front display.

## Language

### Temperature control

**PID pass**:
One run of the temperature control loop.
_Avoid_: tick, cycle, loop iteration

**Burst window**:
The fixed time span over which the heater demand becomes SSR on-time.
_Avoid_: time-proportioning window, PWM period

**Recovery**:
The state that brings the boiler back to setpoint after a big drop, by full heat first and then a coast, before the PID takes over.
_Avoid_: warm-up, boost, preheat

**Coast**:
The part of a recovery where the heater stays off on purpose, while heat stored in the element and boiler wall still lifts the temperature.
_Avoid_: cut-off, heater pause

**Bad reading**:
A single temperature sample far from its neighbours, which the boiler cannot physically produce.
_Avoid_: glitch, spike, noise

**Read failure**:
A temperature sample the sensor sends but the firmware rejects, so no value arrives for that sample.
_Avoid_: dropout, bad reading

**Loop stall**:
A PID pass that starts clearly later than planned because something else held the main loop.
_Avoid_: lag, hiccup

### Machine

**Brew mode**:
One of the three ways to pull a shot: Soft Pre-infusion, Pressurized Pre-infusion or Straight.
_Avoid_: program, recipe, drink

**Ready**:
The boiler is close enough to the active target to brew, or to steam in Steam Mode.
_Avoid_: idle, at temperature

**Heating**:
The boiler is outside the ready band, too cold or too hot, so the machine is not ready.
_Avoid_: warming up, recovering

**Operation State**:
The short, fixed word that says what the whole machine is doing, made for other systems to read.
_Avoid_: status, status text, mode
