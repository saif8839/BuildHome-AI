
import test from "node:test";

import assert from "node:assert/strict";

import {

    buildBlueprintPrompt

} from "../services/blueprintPromptService.js";

import {

    WALL_AWARE_PLANNING_RULES,

    VASTU_PLANNING_RULES,

    VASTU_DISABLED_RULES

} from "../services/architecturalPromptService.js";


// ==========================================
// BLUEPRINT FIXTURE
// ==========================================

const createBlueprint = (enabled = false) => ({

    buildingType: "residential",

    plot: {

        unit: "ft",

        roadEdgeIndex: 0,

        boundary: [

            { x: 0, y: 0 },

            { x: 30, y: 0 },

            { x: 30, y: 50 },

            { x: 0, y: 50 }

        ]

    },

    geometry: {

        plotArea: 1500,

        buildableArea: 1008,

        buildableRegions: [

            {

                boundary: [

                    { x: 3, y: 5 },

                    { x: 27, y: 5 },

                    { x: 27, y: 47 },

                    { x: 3, y: 47 }

                ],

                holes: []

            }

        ]

    },

    requirements: {

        floors: 1,

        totalOccupancy: 2,

        spaces: [

            {

                spaceType: "bedroom",

                quantity: 1,

                minimumArea: 120

            }

        ]

    },

    vastu: {

        enabled,

        priority: "balanced",

        spacePreferences: [

            {

                spaceType: "bedroom",

                preferredDirections: [

                    "south-west"

                ]

            }

        ]

    },

    feasibilityReport: {

        isValid: true,

        isFeasible: true

    }

});


// ==========================================
// PREVIOUS LAYOUT FIXTURE
// ==========================================

const createPreviousLayout = () => ({

    schemaVersion: "1.0",

    unit: "ft",

    floors: [

        {

            floorIndex: 0,

            name: "Ground Floor",

            floorHeight: 10,

            spaces: [

                {

                    id: "bedroom_1",

                    spaceType: "bedroom",

                    name: "Bedroom",

                    boundary: [

                        { x: 5, y: 7 },

                        { x: 15, y: 7 },

                        { x: 15, y: 21 },

                        { x: 5, y: 21 }

                    ],

                    notes: ""

                }

            ]

        }

    ],

    assumptions: [],

    designNotes: []

});


// ==========================================
// GENERATION MODES
// ==========================================

const createCorrection = () => ({

    previousLayout: createPreviousLayout(),

    errors: [

        "Required room area is insufficient."

    ],

    warnings: []

});


const createOptimization = () => ({

    previousLayout: createPreviousLayout(),

    severeFloors: [

        {

            floorIndex: 0,

            horizontalCirculationArea: 250,

            horizontalCirculationPercentage: 30,

            qualityScore: 65,

            theoreticalAreaSavings: 100

        }

    ],

    targetCirculationPercentage: 15,

    warnings: [],

    recommendations: []

});


// ==========================================
// INITIAL GENERATION TESTS
// ==========================================

test("1. Initial generation includes wall-aware rules", () => {

    const result = buildBlueprintPrompt(

        createBlueprint()

    );

    assert.ok(result.systemPrompt.includes(

        WALL_AWARE_PLANNING_RULES.trim()

    ));

});


test("2. Initial generation includes enabled Vastu rules", () => {

    const result = buildBlueprintPrompt(

        createBlueprint(true)

    );

    assert.ok(result.systemPrompt.includes(

        VASTU_PLANNING_RULES.trim()

    ));

});


test("3. Initial generation excludes disabled Vastu rules", () => {

    const result = buildBlueprintPrompt(

        createBlueprint(false)

    );

    assert.ok(result.systemPrompt.includes(

        VASTU_DISABLED_RULES.trim()

    ));

    assert.ok(!result.systemPrompt.includes(

        VASTU_PLANNING_RULES.trim()

    ));

});


// ==========================================
// CORRECTION MODE TESTS
// ==========================================

test("4. Correction includes wall-aware rules", () => {

    const result = buildBlueprintPrompt(

        createBlueprint(),

        {

            correction: createCorrection()

        }

    );

    assert.ok(result.systemPrompt.includes(

        WALL_AWARE_PLANNING_RULES.trim()

    ));

    assert.ok(result.userPrompt.includes(

        "Required room area is insufficient."

    ));

});


test("5. Correction preserves enabled Vastu rules", () => {

    const result = buildBlueprintPrompt(

        createBlueprint(true),

        {

            correction: createCorrection()

        }

    );

    assert.ok(result.systemPrompt.includes(

        VASTU_PLANNING_RULES.trim()

    ));

});


test("6. Correction respects disabled Vastu", () => {

    const result = buildBlueprintPrompt(

        createBlueprint(false),

        {

            correction: createCorrection()

        }

    );

    assert.ok(!result.systemPrompt.includes(

        VASTU_PLANNING_RULES.trim()

    ));

});


// ==========================================
// OPTIMIZATION MODE TESTS
// ==========================================

test("7. Optimization includes wall-aware rules", () => {

    const result = buildBlueprintPrompt(

        createBlueprint(),

        {

            optimization: createOptimization()

        }

    );

    assert.ok(result.systemPrompt.includes(

        WALL_AWARE_PLANNING_RULES.trim()

    ));

    assert.ok(result.userPrompt.includes(

        "OPTIMIZATION DATA"

    ));

});


test("8. Optimization preserves enabled Vastu rules", () => {

    const result = buildBlueprintPrompt(

        createBlueprint(true),

        {

            optimization: createOptimization()

        }

    );

    assert.ok(result.systemPrompt.includes(

        VASTU_PLANNING_RULES.trim()

    ));

});


test("9. Optimization respects disabled Vastu", () => {

    const result = buildBlueprintPrompt(

        createBlueprint(false),

        {

            optimization: createOptimization()

        }

    );

    assert.ok(!result.systemPrompt.includes(

        VASTU_PLANNING_RULES.trim()

    ));

});


// ==========================================
// REGRESSION TESTS
// ==========================================

test("10. Existing prompt response structure is preserved", () => {

    const result = buildBlueprintPrompt(

        createBlueprint()

    );

    assert.deepEqual(

        Object.keys(result).sort(),

        ["systemPrompt", "userPrompt"]

    );

    assert.equal(

        typeof result.systemPrompt,

        "string"

    );

    assert.equal(

        typeof result.userPrompt,

        "string"

    );

});


test("11. Architectural instructions are not duplicated", () => {

    const result = buildBlueprintPrompt(

        createBlueprint(true)

    );

    const occurrences = result.systemPrompt

        .split(WALL_AWARE_PLANNING_RULES.trim())

        .length - 1;

    assert.equal(occurrences, 1);

});


test("12. Original architectural instructions remain present", () => {

    const result = buildBlueprintPrompt(

        createBlueprint()

    );

    assert.ok(result.systemPrompt.includes(

        "ARCHITECTURAL GEOMETRY AND OPENING READINESS"

    ));

    assert.ok(result.systemPrompt.includes(

        "BUILDABLE GEOMETRY"

    ));

    assert.ok(result.systemPrompt.includes(

        "OUTPUT RULES"

    ));

});


test("13. Missing Vastu configuration defaults to disabled", () => {

    const blueprint = createBlueprint();

    delete blueprint.vastu;

    const result = buildBlueprintPrompt(blueprint);

    assert.ok(result.systemPrompt.includes(

        VASTU_DISABLED_RULES.trim()

    ));

});


test("14. Prompt integration does not mutate inputs", () => {

    const blueprint = createBlueprint(true);

    const correction = createCorrection();

    const snapshot = structuredClone({

        blueprint,

        correction

    });

    buildBlueprintPrompt(

        blueprint,

        { correction }

    );

    assert.deepEqual(

        { blueprint, correction },

        snapshot

    );

});


test("15. Correction and optimization remain mutually exclusive", () => {

    assert.throws(

        () => buildBlueprintPrompt(

            createBlueprint(),

            {

                correction: createCorrection(),

                optimization: createOptimization()

            }

        ),

        /cannot be used together/

    );

});
