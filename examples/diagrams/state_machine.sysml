package StateExample {
  state def DoorMachine {
    state Closed;
    state Open;
    state Locked;
    transition unlock first Locked then Closed;
    transition open first Closed then Open;
    transition close first Open then Closed;
    transition lock first Closed then Locked;
  }

  view DoorStateView : StateTransitionView {
    expose DoorMachine;
  }
}
