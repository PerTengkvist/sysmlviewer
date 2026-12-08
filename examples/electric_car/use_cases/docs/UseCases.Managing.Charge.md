# Charge

The driver connects a home or fast charger. The car and the charger negotiate a session, the battery takes energy and the state of charge is reported until the driver unplugs.

## Relations

- Refined by `ChargeSequence`.
- Refined by `EndChargeSequence`.
- Realized by (derived): `Charging`, `DriverFeedback`, `chargeConnection`, `chargeSession`, `energyStorage`, `driverInformation`.
- Pursues requirement `ChargeTime`.
- Refines `ChargeAtHome`.
- Refines `ChargeAway`.
