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

**Bad reading**:
A single temperature sample far from its neighbours, which the boiler cannot physically produce.
_Avoid_: glitch, spike, noise

**Read failure**:
A temperature sample the sensor sends but the firmware rejects, so no value arrives for that sample.
_Avoid_: dropout, bad reading

**Loop stall**:
A PID pass that starts clearly later than planned because something else held the main loop.
_Avoid_: lag, hiccup
