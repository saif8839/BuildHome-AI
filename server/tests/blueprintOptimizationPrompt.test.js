import test from "node:test";
import assert from "node:assert/strict";

import {
    buildBlueprintPrompt
} from "../services/blueprintPromptService.js";

import {
    DEFAULT_QUALITY_OPTIONS
} from "../services/layoutQualityService.js";


// ==========================================
// TEST FIXTURES
// ==========================================

const rectangle = (x1, y1, x2, y2) => [

    { x: x1, y: y1 },
    { x: x2, y: y1 },
    { x: x2, y: y2 },
    { x: x1, y: y2 }
];


const createBlueprint = () => ({

    buildingType: "residential",

    plot: {

        unit: "ft",

        roadEdgeIndex: 0,

        boundary: rectangle(0, 0, 30, 50)
    },

    setbacks: [],

    geometry: {

        isValid: true,

        plotArea: 1500,

        buildableArea: 1500,

        buildableRegions: [

            {
                boundary: rectangle(0, 0, 30, 50),

                holes: [],

                area: 1500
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
            },

            {
                spaceType: "living room",
                quantity: 1,
                minimumArea: 180
            }
        ]
    },

    vastu: {
        enabled: false
    },

    preferences:
        "Natural lighting and ventilation."
});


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
                    id: "bedroom-1",

                    name: "Bedroom",

                    spaceType: "bedroom",

                    boundary:
                        rectangle(0, 0, 15, 20),

                    notes: ""
                },

                {
                    id: "living-1",

                    name: "Living Room",

                    spaceType: "living room",

                    boundary:
                        rectangle(15, 0, 30, 20),

                    notes: ""
                },

                {
                    id: "corridor-1",

                    name: "Corridor",

                    spaceType: "corridor",

                    boundary:
                        rectangle(0, 20, 30, 30),

                    notes: ""
                }
            ]
        }
    ],

    designNotes: [],

    assumptions: []
});


const createOptimization = () => ({

    previousLayout:
        createPreviousLayout(),

    severeFloors: [

        {
            floorIndex: 0,

            horizontalCirculationArea: 300,

            horizontalCirculationPercentage:
                33.333333,

            qualityScore: 60,

            theoreticalAreaSavings: 210
        }
    ],

    warnings: [

        {
            code: "EXCESSIVE_HORIZONTAL_CIRCULATION",

            severity: "high",

            floorIndex: 0,

            message:
                "Ground floor has excessive circulation."
        }
    ],

    recommendations: [

        {
            code: "OPTIMIZE_CIRCULATION",

            floorIndex: 0,

            message:
                "Reduce unnecessary corridor area."
        }
    ]
});


const createCorrection = () => ({

    previousLayout:
        createPreviousLayout(),

    errors: [
        "Spaces overlap on floor 0."
    ],

    warnings: []
});


const buildOptimization = (
    overrides = {}
) => {

    return buildBlueprintPrompt(

        createBlueprint(),

        {
            optimization: {

                ...createOptimization(),

                ...overrides
            }
        }
    );
};


// Extract the actual JSON optimization payload.

const extractOptimizationData = prompt => {

    const match = prompt.match(

        /OPTIMIZATION DATA:\s*([\s\S]*?)\s*END OF OPTIMIZATION DATA\./
    );

    assert.ok(
        match,
        "Optimization data block is missing."
    );

    return JSON.parse(match[1]);
};


// ==========================================
// OPTIMIZATION PROMPT TESTS
// ==========================================

test("Builds quality optimization prompt", () => {

    const result = buildOptimization();

    assert.ok(result.systemPrompt);

    assert.ok(result.userPrompt);

    assert.match(

        result.userPrompt,

        /This is a quality optimization task/
    );
});


test("Preserves original blueprint requirements", () => {

    const result = buildOptimization();

    const match = result.userPrompt.match(

        /ORIGINAL BLUEPRINT DATA:\s*([\s\S]*?)\s*END OF ORIGINAL BLUEPRINT DATA\./
    );

    assert.ok(match);

    const data = JSON.parse(match[1]);

    assert.deepEqual(

        data.requirements,

        createBlueprint().requirements
    );

    assert.deepEqual(

        data.plot,

        createBlueprint().plot
    );
});


test("Includes complete previous layout", () => {

    const result = buildOptimization();

    const data = extractOptimizationData(
        result.userPrompt
    );

    assert.deepEqual(

        data.previousLayout,

        createPreviousLayout()
    );
});


test("Includes severe floor quality metrics", () => {

    const result = buildOptimization();

    const data = extractOptimizationData(
        result.userPrompt
    );

    assert.deepEqual(

        data.severeFloors,

        createOptimization().severeFloors
    );
});


test("Includes quality warnings and recommendations", () => {

    const result = buildOptimization();

    const data = extractOptimizationData(
        result.userPrompt
    );

    assert.deepEqual(

        data.qualityWarnings,

        createOptimization().warnings
    );

    assert.deepEqual(

        data.qualityRecommendations,

        createOptimization().recommendations
    );
});


test("Uses default circulation target", () => {

    const result = buildOptimization();

    const data = extractOptimizationData(
        result.userPrompt
    );

    assert.equal(

        data.targetCirculationPercentage,

        DEFAULT_QUALITY_OPTIONS
            .targetCirculationPercentage
    );
});


test("Supports custom circulation target", () => {

    const result = buildOptimization({

        targetCirculationPercentage: 12
    });

    const data = extractOptimizationData(
        result.userPrompt
    );

    assert.equal(

        data.targetCirculationPercentage,

        12
    );

    assert.match(

        result.userPrompt,

        /near or below\s+12%/
    );
});


test("Requests complete optimized layout", () => {

    const result = buildOptimization();

    assert.match(

        result.userPrompt,

        /Return the complete optimized layout/
    );

    assert.match(

        result.userPrompt,

        /Do not return a partial layout/
    );
});


test("Preserves geometric and room requirements", () => {

    const result = buildOptimization();

    assert.match(

        result.userPrompt,

        /PRESERVE GEOMETRIC VALIDITY/
    );

    assert.match(

        result.userPrompt,

        /Preserve minimum individual room areas/
    );

    assert.match(

        result.userPrompt,

        /Preserve all required space types and quantities/
    );
});


test("Protects practical access and vertical circulation", () => {

    const result = buildOptimization();

    assert.match(

        result.userPrompt,

        /Do not create inaccessible or isolated rooms/
    );

    assert.match(

        result.userPrompt,

        /Maintain vertical staircase alignment/
    );
});


test("Discourages artificial quality improvements", () => {

    const result = buildOptimization();

    assert.match(

        result.userPrompt,

        /Do not rename corridors/
    );

    assert.match(

        result.userPrompt,

        /Do not increase total occupied area solely/
    );

    assert.match(

        result.userPrompt,

        /Do not create oversized rooms merely/
    );
});


test("Excludes unnecessary quality report properties", () => {

    const optimization = createOptimization();

    optimization.internalDebugData = {

        marker: "UNNECESSARY_DEBUG_PAYLOAD"
    };

    optimization.severeFloors[0].internalDetails =

        "UNNECESSARY_FLOOR_DETAILS";

    const result = buildBlueprintPrompt(

        createBlueprint(),

        { optimization }
    );

    assert.equal(

        result.userPrompt.includes(
            "UNNECESSARY_DEBUG_PAYLOAD"
        ),

        false
    );

    assert.equal(

        result.userPrompt.includes(
            "UNNECESSARY_FLOOR_DETAILS"
        ),

        false
    );
});


// ==========================================
// INVALID INPUT TESTS
// ==========================================

test("Rejects missing previous layout", () => {

    assert.throws(

        () => buildOptimization({

            previousLayout: null
        }),

        /Valid layout optimization feedback is required/
    );
});


test("Rejects previous layout without floors", () => {

    assert.throws(

        () => buildOptimization({

            previousLayout: {
                floors: []
            }
        }),

        /Valid layout optimization feedback is required/
    );
});


test("Rejects empty severe floor feedback", () => {

    assert.throws(

        () => buildOptimization({

            severeFloors: []
        }),

        /Valid layout optimization feedback is required/
    );
});


test("Rejects invalid circulation targets", () => {

    for (const value of [

        -1,
        101,
        NaN,
        Infinity,
        "10"

    ]) {

        assert.throws(

            () => buildOptimization({

                targetCirculationPercentage: value
            }),

            /Invalid optimization circulation target/
        );
    }
});


test("Rejects simultaneous correction and optimization", () => {

    assert.throws(

        () => buildBlueprintPrompt(

            createBlueprint(),

            {
                correction: createCorrection(),

                optimization: createOptimization()
            }
        ),

        /Correction and optimization modes cannot be used together/
    );
});


// ==========================================
// BACKWARD COMPATIBILITY TESTS
// ==========================================

test("Preserves initial generation mode", () => {

    const result = buildBlueprintPrompt(

        createBlueprint()
    );

    assert.match(

        result.userPrompt,

        /Generate a conceptual building layout/
    );

    assert.equal(

        result.userPrompt.includes(
            "OPTIMIZATION DATA:"
        ),

        false
    );
});


test("Preserves geometric correction mode", () => {

    const result = buildBlueprintPrompt(

        createBlueprint(),

        {
            correction: createCorrection()
        }
    );

    assert.match(

        result.userPrompt,

        /CORRECTION DATA:/
    );

    assert.match(

        result.userPrompt,

        /Resolve every reported validation error/
    );

    assert.equal(

        result.userPrompt.includes(
            "OPTIMIZATION DATA:"
        ),

        false
    );
});


test("Uses identical system prompt across all three modes", () => {

    const blueprint = createBlueprint();

    const initial = buildBlueprintPrompt(
        blueprint
    );

    const correction = buildBlueprintPrompt(

        blueprint,

        {
            correction: createCorrection()
        }
    );

    const optimization = buildBlueprintPrompt(

        blueprint,

        {
            optimization: createOptimization()
        }
    );

    assert.equal(

        initial.systemPrompt,

        correction.systemPrompt
    );

    assert.equal(

        initial.systemPrompt,

        optimization.systemPrompt
    );
});


test("Does not mutate blueprint or optimization feedback", () => {

    const blueprint = createBlueprint();

    const optimization = createOptimization();

    const blueprintSnapshot =
        structuredClone(blueprint);

    const optimizationSnapshot =
        structuredClone(optimization);

    buildBlueprintPrompt(

        blueprint,

        { optimization }
    );

    assert.deepEqual(

        blueprint,

        blueprintSnapshot
    );

    assert.deepEqual(

        optimization,

        optimizationSnapshot
    );
});