# ChangeGear

The driver selects park, reverse, neutral or drive. The drive controller only accepts the change when it is safe and shows the gear. An unsafe change is refused and the gear stays as it was.

## Relations

- Refined by `ChangeGearSequence`.
- Realized by (derived): `Maneuvrability`, `DriverFeedback`, `gearSelection`, `driverInformation`.
- Pursues requirement `PropulsionModes`.
- Included by `Drive`.
- Refines `DriveToDestination`.
