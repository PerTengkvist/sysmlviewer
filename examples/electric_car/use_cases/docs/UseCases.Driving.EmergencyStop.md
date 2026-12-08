# EmergencyStop

The driver brakes hard from speed. Extends Brake with maximum deceleration, anti-lock modulation and hazard lights.

## Relations

- Refined by `EmergencyStopSequence`.
- Realized by (derived): `SpeedControl`, `Lighting`, `frictionBraking`, `torqueArbitration`, `regenBlending`, `indicatorControl`, `lampDrive`.
- Pursues requirement `BrakingDistance`.
- Extends `Brake`.
- Refines `ControlSpeed`.
