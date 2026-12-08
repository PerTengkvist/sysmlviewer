# Unlock

The driver presses unlock on the key fob. The car authenticates the credential, releases the latches, flashes the indicators and wakes the cabin. A key the car does not recognise is rejected and the car stays locked.

## Relations

- Refined by `UnlockSequence`.
- Refined by `UnlockDeniedSequence`.
- Realized by (derived): `Security`, `authenticate`, `wakeUp`, `lockControl`.
- Pursues requirement `AccessControl`.
- Refines `ParkAndLeave`.
