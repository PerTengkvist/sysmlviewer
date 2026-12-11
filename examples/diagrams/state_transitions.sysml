// A state machine in SysML v2 form: an initial state, entry/do/exit actions, a full
// transition (trigger, guard and effect) and a target transition. LampStateView draws it.
package StateTransitions {
  attribute def SwitchPressed;
  attribute def Timeout;

  state def LampModes {
    doc /* A lamp. Off is the initial state. Pressing the switch lights the lamp when the power is ok. A timeout switches it off again. */
    entry; then Off;
    state Off;
    state On {
      entry action lightUp;
      do action glow;
      exit action cool;
    }
    transition turnOn first Off accept SwitchPressed if powerOk do action beep then On;
    accept Timeout then Off;
  }

  view LampStateView : StateTransitionView {
    expose LampModes;
  }
}
