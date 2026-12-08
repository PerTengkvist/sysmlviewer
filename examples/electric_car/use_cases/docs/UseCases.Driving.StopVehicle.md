# StopVehicle

With the car in Park the driver presses the start button again. The car opens the high-voltage contactor, re-arms the immobilizer and shows Off. In any other gear the car stays Ready and asks for park.

## Relations

- Refined by `StopVehicleSequence`.
- Realized by (derived): `Security`, `DriverFeedback`, `immobilizer`, `driverInformation`, `powerControl`.
- Pursues requirement `PowerModes`.
- Included by `Park`.
- Refines `ParkAndLeave`.
