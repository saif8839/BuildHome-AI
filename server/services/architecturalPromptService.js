
const WALL_AWARE_PLANNING_RULES = `
ADDITIONAL ARCHITECTURAL PLANNING RULES

1. WALL-AWARE ROOM DIMENSIONS

Treat room polygon boundaries as wall centerlines.

Default physical wall thickness:

- Exterior walls: 0.75 ft or 0.2286 m.
- Interior walls: 0.375 ft or 0.1143 m.

Each wall occupies half its thickness on
each side of its centerline.

For rectangular rooms, estimate usable dimensions:

usableWidth = grossWidth
    - leftWallThickness / 2
    - rightWallThickness / 2

usableLength = grossLength
    - bottomWallThickness / 2
    - topWallThickness / 2

estimatedUsableArea = usableWidth * usableLength

Use actual expected wall classifications
when calculating these deductions.

When wall classifications are uncertain,
use the conservative preliminary estimate:

For feet:

estimatedUsableArea =
    (grossWidth - 0.75) *
    (grossLength - 0.75)

For metres:

estimatedUsableArea =
    (grossWidth - 0.2286) *
    (grossLength - 0.2286)

Both usable dimensions must remain positive.

Never treat gross polygon area as usable area.


2. MINIMUM ROOM AREA

Every required room must individually satisfy
its requested minimum usable area.

Where space permits, target a usable area
approximately 5 percent above the required
minimum to accommodate geometric detailing.

This additional margin is a planning preference,
not a mandatory validation requirement.

Example using feet:

Required bedroom usable area: 120 square feet.

A room measuring 9 by 14 feet has a gross
area of 126 square feet.

However, the conservative usable area estimate is:

(9 - 0.75) * (14 - 0.75)
= 109.3125 square feet.

This is insufficient.

A room measuring 10 by 14.5 feet has
a gross area of 145 square feet.

Its conservative usable area estimate is:

(10 - 0.75) * (14.5 - 0.75)
= 127.1875 square feet.

This provides a better planning margin.

These examples are illustrative dimensions,
not mandatory room sizes.

Adapt dimensions to the actual plot,
requirements and available buildable area.

For irregular rooms, account for wall deductions
along all boundary segments and corners.

Do not rely solely on bounding-box area
for irregular room polygons.


3. CLEAR CIRCULATION WIDTH

Evaluate actual clear corridor width after
deducting physical wall thickness.

Prefer at least 4 ft or 1.2192 m of clear
width for primary residential circulation
where practical.

Prefer at least 5 ft or 1.524 m of gross
width where standard door openings must
fit across corridor ends.

For main entrance supporting walls,
provide at least 5 ft or 1.524 m of
continuous exterior wall length.

Prefer additional clearance beyond these
minimum opening-support dimensions.

Do not confuse gross corridor width with
clear usable corridor width.

Avoid narrow bottlenecks at room entrances,
corridor intersections and staircase access.

Do not reduce necessary circulation width
merely to improve room area or quality scores.

These are conceptual planning targets,
not verified accessibility regulations.


4. ROOM ACCESSIBILITY

Plan the access network before assigning
final room coordinates.

Every required room must connect to a
practical circulation route.

Prefer direct access from public spaces
or dedicated circulation spaces.

Never require movement through unrelated
private bedrooms or bathrooms.

Check continuous shared wall lengths:

- Standard interior door: at least
  4.5 ft or 1.3716 m.

- Bathroom door: at least
  4 ft or 1.2192 m.

- Main entrance: at least
  5 ft or 1.524 m.

Provide longer supporting segments
wherever practical.

Corner contact alone is not sufficient.

Preserve space for door operation
and practical movement.


5. NATURAL LIGHT AND VENTILATION

Reserve suitable exterior wall segments
for rooms requiring windows.

Standard window supporting wall:

At least 5.5 ft or 1.6764 m.

Bathroom window supporting wall:

At least 3.5 ft or 1.0668 m.

Consider competition between doors
and windows on exterior walls.

Avoid enclosed rooms without suitable
exterior window opportunities.

Do not invent window openings in
interior shared walls.


6. MULTI-FLOOR PLANNING

Preserve aligned staircase footprints
across adjacent floors.

Prefer identical staircase coordinates
and dimensions wherever practical.

Maintain at least 90 percent overlap
of corresponding usable staircase
footprints in both directions.

Provide accessible circulation routes
to staircase spaces on every floor.

Do not sacrifice vertical connectivity
to improve room area or circulation scores.


7. FINAL ARCHITECTURAL REVIEW

Before returning the layout, verify:

- Required room quantities.
- Estimated minimum usable room areas.
- Physical wall clearance from setbacks.
- Practical clear circulation widths.
- Continuous door-supporting wall segments.
- Connected access to every room.
- Exterior window opportunities.
- Staircase alignment across floors.

Preserve these requirements during initial
generation, correction and optimization.

Do not add wall, door, window or annotation
properties outside the generated layout schema.

The backend independently generates and
validates the final architectural geometry.

Do not claim architectural readiness,
structural safety or building-code compliance.
`;


const VASTU_PLANNING_RULES = `
CONDITIONAL VASTU PLANNING RULES

Apply these rules only when vastu.enabled
is explicitly true.

Vastu is a traditional design preference,
not a structural or scientific safety requirement.

Use the original coordinate system:

- Positive X points east.
- Positive Y points north.

Do not rotate or translate the plot
to satisfy directional preferences.

Consider the following traditional
nine-zone planning convention:

NORTH-EAST: ISHANYA

Prefer prayer, meditation, study
or peaceful open spaces.

EAST: INDRA

Prefer living spaces, study spaces
and suitable openings.

SOUTH-EAST: AGNI

Prefer kitchens and cooking-related spaces.

SOUTH: YAMA

Consider bedrooms and other suitable
private spaces.

SOUTH-WEST: NAIRITYA

Prefer the master bedroom and
suitable private spaces.

WEST: VARUNA

Consider dining and other suitable
functional spaces.

NORTH-WEST: VAYU

Consider guest bedrooms and spaces
associated with movement or ventilation.

NORTH: KUBERA

Consider living, study and suitable
financial or work-related spaces.

CENTER: BRAHMASTHAN

Prefer an open, uncluttered central area
where practical.

Avoid unnecessary enclosed service rooms
or heavy obstructions in the central zone.

A central living or circulation area may
be considered when a dedicated courtyard
or open area is not practical.

Do not invent an additional required room
merely to represent Brahmasthan.

Do not omit required spaces to satisfy
central openness.

Follow explicitly supplied directional
preferences over these general defaults.

Respect the supplied Vastu priority.

Never violate:

- Buildable region boundaries.
- Required room quantities.
- Minimum usable room areas.
- Practical room accessibility.
- Door and window placement requirements.
- Staircase connectivity.

When Vastu preferences cannot reasonably
be satisfied, document the compromise
in designNotes.

Do not generate additional Vastu-specific
JSON properties outside the existing schema.

The backend independently analyzes the
final room geometry and generates Vastu
zone annotations for visualization.

Do not invent Vastu compliance scores.

Do not claim that Vastu alignment guarantees
health, wealth, safety or other outcomes.
`;


const VASTU_DISABLED_RULES = `
VASTU IS DISABLED

Do not apply traditional Vastu-specific
directional preferences or zone restrictions.

Do not introduce Vastu annotations,
deity labels or Vastu compliance claims.

Continue normal functional and
architectural layout planning.
`;


// ==========================================
// BUILD ARCHITECTURAL PLANNING PROMPT
// ==========================================

const buildArchitecturalPlanningPrompt = (
    blueprintData
) => {

    if (

        !blueprintData ||

        typeof blueprintData !== "object" ||

        Array.isArray(blueprintData)

    ) {

        throw new Error(

            "Valid blueprint data is required."

        );

    }

    const vastuEnabled =

        blueprintData.vastu?.enabled === true;

    return [

        WALL_AWARE_PLANNING_RULES.trim(),

        vastuEnabled

            ? VASTU_PLANNING_RULES.trim()

            : VASTU_DISABLED_RULES.trim()

    ].join("\n\n");

};


export {

    WALL_AWARE_PLANNING_RULES,

    VASTU_PLANNING_RULES,

    VASTU_DISABLED_RULES,

    buildArchitecturalPlanningPrompt

};


export default buildArchitecturalPlanningPrompt;

