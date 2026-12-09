// Control nodes in action flows: fork, join, merge and decide, with guarded branches.
// Wash is a plain action flow. WashCar is a use case whose flow has the same nodes; its two
// system steps are realized by a function flow with a fork (the fork is not a step, so
// nothing asks for it to be traced). WashFlowView, WashUseCaseView and WashRealization
// draw them.
package ControlNodes {
  action def Wash {
    action spray; action sweep; action inspect; action dry;
    first start;
    then fork;                 // Wash::fork1, start -> fork1
      then spray;              // fork1 -> spray (a branch)
      then sweep;              // fork1 -> sweep
    first spray then rinsed;   // rinsed is a join, declared below
    first sweep then rinsed;
    join rinsed;
    then merge again;          // rinsed -> again
    then inspect;              // again -> inspect
    then decide clean;         // inspect -> clean
      if spotless then dry;    // guarded branch
      else again;              // loops back to the merge
    first dry then done;
  }

  view WashFlowView : ActionFlowView {
    expose Wash;
  }

  actor def Owner;

  use case def <'UC-W1'> WashCar {
    actor owner : Owner { perform startWash; }
    action startWash;
    action spray;
    action sweep;
    first start;
    then startWash;
    then merge retry;
    then fork;                 // WashCar::fork1
      then spray;
      then sweep;
    first spray then rinsed;
    first sweep then rinsed;
    join rinsed;
    then decide clean;
      if spotless then done;
      else retry;
  }

  view WashUseCaseView : UseCaseView {
    expose ControlNodes::WashCar;
  }

  part def Washer {
    part nozzle { perform rinseFlow.spray; }
    part brush { perform rinseFlow.sweep; }
    action rinseFlow {
      action spray;
      action sweep;
      first start;
      then fork;
        then spray;
        then sweep;
      first spray then joined;
      first sweep then joined;
      join joined;
      then done;
    }
  }

  #refine dependency from Washer::rinseFlow::spray to WashCar::spray;
  #refine dependency from Washer::rinseFlow::sweep to WashCar::sweep;

  view WashRealization : ActionFlowView {
    expose ControlNodes::WashCar;
  }
}
