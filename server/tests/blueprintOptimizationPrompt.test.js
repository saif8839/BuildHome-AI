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

// ==========================================
// ARCHITECTURAL PROMPT REGRESSION TESTS
// ==========================================

const extractArchitecturalInstructions = (result) => {

    assert.ok(
        result.systemPrompt,
        "System prompt is missing."
    );

    const match = result.systemPrompt.match(

        /6A\. ARCHITECTURAL GEOMETRY AND OPENING READINESS([\s\S]*?)7\. VASTU PREFERENCES/

    );

    assert.ok(
        match,
        "Architectural instructions are missing."
    );

    // Normalize whitespace to avoid failures caused
    // solely by line wrapping or line endings.

    return match[1]
        .replace(/\s+/g, " ")
        .trim();

};


const assertArchitecturalInstructions = (
    instructions,
    expectedPatterns
) => {

    for (const pattern of expectedPatterns) {

        assert.match(
            instructions,
            pattern,
            `Missing architectural instruction: ${pattern}`
        );

    }

};


// ==========================================
// TEST 22
// ==========================================

test("22. Includes physical wall thickness and buildable boundary clearance", () => {

    const result = buildBlueprintPrompt(
        createBlueprint()
    );

    const instructions =
        extractArchitecturalInstructions(result);

    assertArchitecturalInstructions(

        instructions,

        [

            /PHYSICAL WALL THICKNESS/,

            /conceptual wall centerlines/i,

            /exterior wall thickness is 0\.75 ft or 0\.2286 m/i,

            /interior wall thickness is 0\.375 ft or 0\.1143 m/i,

            /at least 0\.375 ft or 0\.1143 m inside the buildable region boundary/i,

            /including excluded holes/i,

            /full physical wall geometry remains inside the permitted buildable region/i,

            /coincident boundary segments/i,

            /Do not create artificial gaps/i

        ]

    );

});


// ==========================================
// TEST 23
// ==========================================

test("23. Preserves minimum net usable room area after physical wall generation", () => {

    const result = buildBlueprintPrompt(
        createBlueprint()
    );

    const instructions =
        extractArchitecturalInstructions(result);

    assertArchitecturalInstructions(

        instructions,

        [

            /NET USABLE ROOM AREA/,

            /Required minimum room areas must remain satisfied after accounting for physical wall thickness/i,

            /Gross polygon area is not equivalent to net usable room area/i,

            /Provide sufficient dimensional margins/i,

            /below the requested minimum/i,

            /Consider both usable room dimensions and area/i,

            /Do not reduce required room sizes merely to improve circulation efficiency/i

        ]

    );

});


// ==========================================
// TEST 24
// ==========================================

test("24. Includes door dimensions and minimum supporting wall lengths", () => {

    const result = buildBlueprintPrompt(
        createBlueprint()
    );

    const instructions =
        extractArchitecturalInstructions(result);

    assertArchitecturalInstructions(

        instructions,

        [

            /DOOR OPENING REQUIREMENTS/,

            /standard interior door width is 3 ft or 0\.9144 m/i,

            /bathroom door width is 2\.5 ft or 0\.762 m/i,

            /main entrance width is 3\.5 ft or 1\.0668 m/i,

            /minimum clearance of 0\.75 ft or 0\.2286 m at both ends/i,

            /standard interior door therefore requires a continuous shared wall segment of at least 4\.5 ft or 1\.3716 m/i,

            /bathroom door requires a continuous shared wall segment of at least 4 ft or 1\.2192 m/i,

            /main entrance requires a continuous exterior wall segment of at least 5 ft or 1\.524 m/i,

            /Evaluate actual continuous shared wall segments/i,

            /Corner contact alone does not provide a valid connection/i,

            /Do not rely on disconnected short wall segments/i,

            /Allow sufficient wall length for multiple openings/i

        ]

    );

});


// ==========================================
// TEST 25
// ==========================================

test("25. Protects hallway connectivity and prevents private room circulation", () => {

    const result = buildBlueprintPrompt(
        createBlueprint()
    );

    const instructions =
        extractArchitecturalInstructions(result);

    assertArchitecturalInstructions(

        instructions,

        [

            /CONNECTED ROOM ACCESS/,

            /continuous access network from the main entrance to every space/i,

            /exterior wall of a public or circulation space/i,

            /Connect rooms through sufficiently long shared walls/i,

            /Public spaces and dedicated circulation spaces should provide access to private rooms/i,

            /Never rely on bedrooms, bathrooms, toilets or other private rooms as passageways/i,

            /Avoid isolated rooms and disconnected circulation networks/i,

            /Prefer hallway widths of at least 5 ft or 1\.524 m/i,

            /A 4 ft shared wall is insufficient for a standard 3 ft door/i,

            /Do not sacrifice door placement or connectivity merely to reduce the circulation percentage/i,

            /connected access routes from the staircase spaces to every room/i

        ]

    );

});


// ==========================================
// TEST 26
// ==========================================

test("26. Includes exterior window requirements and staircase alignment", () => {

    const result = buildBlueprintPrompt(
        createBlueprint()
    );

    const instructions =
        extractArchitecturalInstructions(result);

    assertArchitecturalInstructions(

        instructions,

        [

            /EXTERIOR WINDOW REQUIREMENTS/,

            /Bedrooms, living rooms, kitchens and bathrooms should have suitable exterior wall connections/i,

            /standard window width is 4 ft or 1\.2192 m/i,

            /bathroom window width is 2 ft or 0\.6096 m/i,

            /standard window requires a continuous exterior wall segment of at least 5\.5 ft or 1\.6764 m/i,

            /bathroom window requires a continuous exterior wall segment of at least 3\.5 ft or 1\.0668 m/i,

            /Do not rely on interior shared walls for exterior window placement/i,

            /competition between doors and windows/i,

            /MULTI-FLOOR CONNECTIVITY/,

            /Align corresponding staircase footprints across adjacent floors/i,

            /Maintain at least 90 percent overlap/i,

            /corresponding usable staircase footprints in both directions/i,

            /Ensure each staircase connects to the circulation network/i,

            /not structural verification/i

        ]

    );

});


// ==========================================
// TEST 27
// ==========================================

test("27. Preserves architectural instructions across all AI generation modes", () => {

    const blueprint = createBlueprint();

    const blueprintSnapshot =
        structuredClone(blueprint);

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

    const initialInstructions =
        extractArchitecturalInstructions(initial);

    const correctionInstructions =
        extractArchitecturalInstructions(correction);

    const optimizationInstructions =
        extractArchitecturalInstructions(optimization);

    assert.equal(

        initialInstructions,

        correctionInstructions

    );

    assert.equal(

        initialInstructions,

        optimizationInstructions

    );

    for (const instructions of [

        initialInstructions,

        correctionInstructions,

        optimizationInstructions

    ]) {

        assertArchitecturalInstructions(

            instructions,

            [

                /PHYSICAL WALL THICKNESS/,

                /NET USABLE ROOM AREA/,

                /DOOR OPENING REQUIREMENTS/,

                /CONNECTED ROOM ACCESS/,

                /EXTERIOR WINDOW REQUIREMENTS/,

                /MULTI-FLOOR CONNECTIVITY/,

                /FINAL ARCHITECTURAL SELF-CHECK/,

                /Preserve these architectural requirements during initial generation, correction and optimization/i,

                /Never mix feet and metres/i,

                /not verified building regulations/i,

                /Do not generate additional wall, door or window properties outside the supplied output schema/i,

                /backend independently generates and validates physical architectural elements/i,

                /without claiming architectural readiness/i

            ]

        );

    }

    assert.match(

        initial.userPrompt,

        /Generate a conceptual building layout/

    );

    assert.match(

        correction.userPrompt,

        /CORRECTION DATA:/

    );

    assert.match(

        optimization.userPrompt,

        /OPTIMIZATION DATA:/

    );

    assert.deepEqual(

        blueprint,

        blueprintSnapshot

    );

});