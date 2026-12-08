# Brake

The driver presses the brake pedal and the car slows, blending regeneration and friction, with the brake lamps lit.

## Relations

- Refined by `BrakeSequence`.
- Realized by (derived): `SpeedControl`, `Lighting`, `torqueArbitration`, `regenBlending`, `frictionBraking`, `indicatorControl`, `lampDrive`.
- Pursues requirement `BrakingDistance`.
- Included by `Drive`.
- Extended by `EmergencyStop`.
- Refines `ControlSpeed`.
