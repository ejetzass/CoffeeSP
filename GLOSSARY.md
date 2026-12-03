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

**Program**:
Home Connect's word for something the machine can start on request from another system: one Brew mode, Purge or Steam Mode. Used only for the list other systems see.
_Avoid_: recipe, drink

**Program Phase**:
The step a running Program is in, such as pre-brewing, brewing or steaming, in Home Connect's words.
_Avoid_: stage, step

**Ready**:
The boiler is close enough to the active target to brew, or to steam in Steam Mode.
_Avoid_: idle, at temperature

**Heating**:
The boiler is outside the ready band, too cold or too hot, so the machine is not ready.
_Avoid_: warming up, recovering

**Standby**:
The heater is off on purpose, but the controller, display and network stay on. Turning the machine off from another system means Standby.
_Avoid_: off, power off, sleep

**Operation State**:
The short, fixed word that says what the whole machine is doing, made for other systems to read. Its words are Home Connect's operation-state words, such as ready, run, finished or error. Its "ready" means the selected Program can start now: for a Brew mode the boiler is Ready, for Steam Mode the heater only needs to be on.
_Avoid_: status, status text, mode

**Status Code**:
The two-letter code that says exactly which step or fault the machine is in, for diagnosis by people who know the machine.
_Avoid_: operation state, error code

**Program Progress**:
How far the running Program is, as a percentage. It is 100 when the Program has finished and 0 when nothing runs. A Program without a planned time shows 0 while it runs, and Steam Mode has none.
_Avoid_: progress bar, percent done

**Coffee Counter**:
The number of finished coffees. It counts only Brew modes that ran to the end, not an aborted shot, Purge or Continuous Brew.
_Avoid_: shot count, brew count
