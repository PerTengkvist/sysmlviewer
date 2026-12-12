# SysML v2 Cheatsheet

Short syntax reminders with examples.

## Packages

```sysml
package VehicleModel {
  // members…
}
```

### Imports

```sysml
package App {
  private import Lib::Sub::*;   // p is now visible as `p`
  part a;
  dependency from a to p;       // → Lib::Sub::p
}
```

`import X::*` brings in the members of `X`, `import X::**` `X` and everything below it (`import X::*::**` leaves `X` out), and `import X::Name` one member. Own names shadow imported ones, a `public import` is passed on to whoever imports the package, and a name that two imports give different elements is reported as ambiguous. The same rules apply to the type in `part p : T;`: `T` must be declared in the same or an enclosing package, or imported; a definition with the same name in some unrelated package is not used. You get a warning instead: `type 'T' is not visible from 'id' (Other::T exists; add an import or qualify the name)`, or `type reference 'T' is ambiguous: …` when two imports both give a `T`.

## Parts

```sysml
part def Engine;
part engine : Engine;
```

## Attributes

```sysml
part def Battery {
  attribute capacity : Real;
  attribute _icon = "user";
}
```

## Part icons

Viewer-only attributes (hidden from the attribute list on the diagram):

| Attribute | Placement |
|---|---|
| `_icon` | Header / title row |
| `_icon_body` | Centered in the part body (blackbox). When child parts are visible (whitebox), same as `_icon` in the header. Scales with the part up to 150% of the normal body-icon size. |

### Lucide (default)

Bare names resolve to [Lucide](https://lucide.dev/icons/):

```sysml
attribute _icon = "battery";
attribute _icon = "zap";
```

### SVG libraries (vendored into the project)

Prefixed names use curated libraries. On first use the SVG is downloaded into
`<project>/icons/<lib>/<name>.svg` and served offline afterwards.

```sysml
attribute _icon = "iconmind/agent";
attribute _icon_body = "iconoven/electric-motor";
attribute _icon_body = "energy/busbar";      // master from Settings (default 20)
attribute _icon_body = "energy/busbar-20";   // Iconify-style name also works
```

| Prefix | Library | Notes |
|---|---|---|
| `iconmind/` | IconMind | AI/agent icons |
| `iconoven/` | IconOven | UI stroke icons (`round` / `sharp` in Settings) |
| `energy/` | Energy Icons | Optical masters `20` / `48` / `20-bold` / `48-bold` in Settings |

Enable/disable libraries and default styles under **Settings → Icon libraries**.

### Where to find icon names

Browse and search open-source sets on [Iconify](https://icon-sets.iconify.design/)
(e.g. query [busbar](https://icon-sets.iconify.design/?query=busbar)).

- **Energy Icons** on Iconify use ids like `energy-icons:busbar-20`. In SysML write
  `energy/busbar` (Settings picks the master) or `energy/busbar-20`.
- **Lucide** names match the site (kebab-case).
- IconMind / IconOven: use the set’s slug after the prefix (`iconmind/…`, `iconoven/…`).

## Views

A diagram is a `view` usage, typed by a standard view:

```sysml
view CarLogicalView : GeneralView {
  expose LogicalArchitecture;
}
```

A `view def` defines a kind of view and is not a diagram itself. A usage takes
its diagram type, `expose` and filters from the definition when it has none of
its own:

```sysml
view def PartsOnly :> GeneralView {
  filter @PartUsage;
}
view carParts : PartsOnly {
  expose LogicalArchitecture;
}
```

`view def X : GeneralView { expose … }` still opens as a diagram when no usage
refers to it, with a warning.

A view can have several `expose` statements; the diagram shows all of them.
An `expose` may name an element in another file. The first `expose` decides
the diagram type for a GeneralView (part or not).

A wildcard sets what the view shows and how deep:

| Statement | Shows |
|---|---|
| `expose P;` | P with its contents down to the **Diagram levels** setting |
| `expose P::*;` | P's direct members only, without P and without their contents |
| `expose P::**;` | P and everything under it, at every depth |
| `expose P::*::**;` | everything under P, without P |

With a wildcard the Diagram levels setting does not apply to the view.
`expose Car::*;` on a part draws Car's parts side by side, without a Car
frame. Wildcards apply in GeneralView, UseCaseView, GridView and TreeView;
sequence, state, action flow and allocation views read them as `expose P;`.
Filter brackets on an expose (`expose P::*[@PartUsage];`) are not
supported; use a `filter` statement instead.

```sysml
view FunctionDomains : GeneralView {
  expose PartDefinitions::*;
}
view AllFunctions : GeneralView {
  expose PartDefinitions::**;
}
```

```sysml
view UseCaseTraceabilityView : UseCaseView {
  expose Driving;
  expose Requirements::PowerModes;
  expose Requirements::DriveToDestination;
  filter @UseCaseUsage or @RequirementUsage or @Dependency;
}
```

## Connections

```sysml
connect engine.powerOut to motor.powerIn;
```

## Interface usages

Typed port-to-port links (shown as edges in GeneralView, like connections):

```sysml
interface def itf_y;
interface x:itf_y connect part1.a to part2.b;
```

In Details, Kind is the interface class (`itf_y`); use **Locate in Model** to jump to the def in the Model tree.

## Dependencies / associations

```sysml
dependency from Drive to Range;
#extend dependency from EmergencyStop to Brake;
```

## Requirements

```sysml
requirement def Acceleration {
  doc /* Reach 100 km/h in under 8 s. */
}
```

## Use cases

```sysml
use case def Drive {
  subject vehicle : ElectricCar;
  actor Driver;
  objective Requirements::Range;
  include use case Accelerate;
}
```

### Requirement traceability

A use case traces to requirements with `objective`, `#refine dependency`,
`#derive dependency` or `satisfy`:

```sysml
#refine dependency from StartVehicle to Requirements::DriveToDestination;
```

- Double-click a use case: the dialog lists its requirements under
  **Requirements**; click one to open it.
- The **Relations** list in Details shows incoming and outgoing relations
  with the element at the other end, so a requirement shows the use cases
  that trace to it.
- A UseCaseView draws the requirements it exposes, with «objective»,
  «refine» and «satisfy» edges. A GeneralView draws them too.
- Every diagram draws a use case as an ellipse with only its name, at the
  same size as in a UseCaseView. Its actors, subject and parts are not drawn
  inside it; a relation to one of them is drawn to the use case.
- The requirement table (GridView) has a **Use cases** column, taken from the
  whole model, so the use cases need not be exposed.

### Realizing a use case

A function step refines the use case step it carries out; the function, its nodes and the
logical parts are derived (see *Use cases and scenarios*):

```sysml
#refine dependency from Functions::Security::startFlow::checkKeyInCabin
                     to UseCases::Driving::StartVehicle::checkKey;
```

Three views show it, all in `examples/diagrams/use_case_realization.sysml`:

- `GridView` exposing use cases (and no requirements): the traceability matrix.
- `AllocationView` exposing a use case, a package of use cases or a function: the chain use
  case | function | function node | logical part.
- `ActionFlowView` exposing one use case: its activity on swimlanes, **Black box** (actors and
  system), **White box** (a lane per function node) or **Logical** (a lane per logical part).
  A step nobody realizes is marked only when the use case has step links.

## Activities

[//]: # (source: examples/diagrams/control_nodes.sysml)
```sysml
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
```

`fork` and `join` are bars across the flow, `merge` and `decide` are diamonds. After a `fork` or a `decide`, each `then x;` is a branch from that node. A branch of a `decide` is `if guard then x;` (drawn `[guard]`) or `else x;`. Close a fork with `first a then j;` where `j` is a `join`. The short form `then if g then a else b;` still works. Anything the parser does not read, such as `then accept x;`, is not dropped silently: the file gets a parse warning with its line number.

## States

[//]: # (source: examples/diagrams/state_transitions.sysml)
```sysml
state def LampModes {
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
```

`entry; then Off;` makes `Off` the initial state, drawn as a filled circle. `entry`, `do` and `exit` inside a state are shown as rows in its box. A transition is `transition name first A accept Trigger if guard do action effect then B;`, and every part after `first A` is optional; it is drawn as `Trigger [guard] / effect`. `accept Timeout then Off;` is a transition without a name from the state declared just before it in the same `state def` or state body (here `On`). The older `transition t from A to B;` is still read but gives a warning.

## Sequences

```sysml
metadata def Reply;
part def Driver;
part def BodyController;
part def Locks;

occurrence def LockSequence {
  ref part Driver : Driver;
  ref part bodyController : BodyController;
  ref part locks : Locks;
  message requestLock from Driver to bodyController;
  message engageLatches from bodyController to locks;
  #Reply message indicateLocked from locks to Driver;
}

view LockSequenceView : SequenceView {
  expose LockSequence;
}
```

The parts of an `occurrence def` that messages use as ends are the lifelines, and messages are drawn in the order written. `ref part` is for a participant that exists outside the scenario, `part` for one that lives only within it. `#Reply` marks an acknowledgement, drawn dashed. The older `interaction def` with `lifeline` still works.
