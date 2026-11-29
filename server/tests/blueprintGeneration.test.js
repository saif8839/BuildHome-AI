
import test from "node:test";

import assert from "node:assert/strict";

import {
    generateValidatedBlueprint,
    DEFAULT_GENERATION_OPTIONS
} from "../services/blueprintGenerationService.js";


// ========================================
// TEST HELPERS
// ========================================


// Create a rectangular polygon.
const rectangle = (x, y, width, height) => [

    { x, y },

    { x: x + width, y },

    { x: x + width, y: y + height },

    { x, y: y + height }
];


// Create a sample blueprint.
const createBlueprint = () => ({

    buildingType: "residential",

    plot: {

        unit: "ft",

        boundary: rectangle(0, 0, 30, 50),

        roadEdgeIndex: 0
    },

    geometry: {

        buildableArea: 1008,

        buildableRegions: [

            {
                boundary: rectangle(3, 5, 24, 42),

                holes: [],

                area: 1008
            }
        ]
    },

    requirements: {

        floors: 1,

        spaces: [

            {
                spaceType: "bedroom",

                quantity: 2,

                minimumArea: 120
            },

            {
                spaceType: "kitchen",

                quantity: 1,

                minimumArea: 100
            }
        ]
    },

    feasibilityReport: {

        isValid: true,

        isFeasible: true,

        infrastructureAllowance: 0.25
    }
});


// Create a sample space.
const createSpace = (
    id,
    spaceType,
    boundary
) => ({

    id,

    spaceType,

    name: id,

    boundary,

    notes: ""
});


// Create a valid generated layout.
const createValidLayout = () => ({

    schemaVersion: "1.0",

    unit: "ft",

    floors: [

        {
            floorIndex: 0,

            name: "Ground Floor",

            floorHeight: 10,

            spaces: [

                createSpace(
                    "bedroom-1",
                    "bedroom",
                    rectangle(3, 5, 10, 14)
                ),

                createSpace(
                    "bedroom-2",
                    "bedroom",
                    rectangle(3, 19, 10, 14)
                ),

                createSpace(
                    "kitchen-1",
                    "kitchen",
                    rectangle(17, 5, 10, 12)
                )
            ]
        }
    ],

    designNotes: [],

    assumptions: []
});


// Create a layout containing overlapping rooms.
const createInvalidLayout = () => {

    const layout = createValidLayout();

    layout.floors[0].spaces[1].boundary =
        rectangle(3, 15, 10, 14);

    return layout;
};


// Simulate an AI generation response.
const createGenerationResponse = (
    layout,
    usage = {}
) => ({

    generatedLayout: layout,

    metadata: {

        provider: "mock",

        model: "mock-model",

        usage: {

            inputTokens: 1000,

            outputTokens: 500,

            thinkingTokens: 200,

            totalTokens: 1700,

            ...usage
        }
    }
});


// Create a mock API error.
const createAPIError = (status, message) => {

    const error = new Error(message);

    error.status = status;

    return error;
};


// Create a mock generation function.
const createMockGenerator = (responses) => {

    const calls = [];

    const generate = async (
        blueprint,
        options
    ) => {

        const index = calls.length;

        calls.push({

            blueprint,

            options
        });


        if (index >= responses.length) {

            throw new Error(
                "Unexpected extra generation request."
            );
        }


        const response = responses[index];


        if (response instanceof Error) {

            throw response;
        }


        return response;
    };


    return {

        generate,

        calls
    };
};


// Execute orchestration without real API requests.
const executeGeneration = async (

    responses,

    blueprint = createBlueprint(),

    options = {}

) => {

    const mock = createMockGenerator(responses);

    const delays = [];


    const result = await generateValidatedBlueprint(

        blueprint,

        options,

        {

            generate: mock.generate,

            sleep: async milliseconds => {

                delays.push(milliseconds);
            }
        }
    );


    return {

        result,

        calls: mock.calls,

        delays
    };
};


// ========================================
// TEST 1: SUCCESSFUL INITIAL GENERATION
// ========================================

test("Accepts a valid layout on the first attempt", async () => {

    const { result, calls } =
        await executeGeneration([

            createGenerationResponse(
                createValidLayout()
            )
        ]);


    assert.equal(result.isSuccessful, true);

    assert.equal(result.status, "valid");

    assert.equal(result.metadata.totalAttempts, 1);

    assert.equal(result.metadata.totalRequests, 1);

    assert.equal(calls.length, 1);

    assert.equal(calls[0].options.correction, null);

    assert.equal(
        calls[0].options.allowInvalidSchema,
        true
    );

    assert.equal(result.validationReport.isValid, true);
});


// ========================================
// TEST 2: WARNINGS DO NOT TRIGGER RETRIES
// ========================================

test("Accepts valid layouts with warnings without retrying", async () => {

    const blueprint = createBlueprint();

    blueprint.requirements.spaces = [];


    const layout = createValidLayout();

    layout.floors[0].spaces = [

        createSpace(
            "hall-1",
            "hall",
            rectangle(3, 5, 24, 42)
        )
    ];


    const { result, calls } =
        await executeGeneration(

            [createGenerationResponse(layout)],

            blueprint
        );


    assert.equal(result.isSuccessful, true);

    assert.equal(result.status, "valid_with_warnings");

    assert.ok(result.validationReport.warnings.length > 0);

    assert.equal(calls.length, 1);
});


// ========================================
// TEST 3: GEOMETRY CORRECTION
// ========================================

test("Corrects an overlapping layout on the second attempt", async () => {

    const invalidLayout = createInvalidLayout();

    const validLayout = createValidLayout();


    const { result, calls } =
        await executeGeneration([

            createGenerationResponse(invalidLayout),

            createGenerationResponse(validLayout)
        ]);


    assert.equal(result.isSuccessful, true);

    assert.equal(result.metadata.totalAttempts, 2);

    assert.equal(calls.length, 2);

    assert.equal(result.attempts[0].status, "invalid");

    assert.equal(result.attempts[1].status, "valid");

    assert.equal(result.attempts[1].type, "correction");


    assert.deepEqual(

        calls[1].options.correction.previousLayout,

        invalidLayout
    );


    assert.ok(

        calls[1].options.correction.errors.some(

            error => /overlap/i.test(error)
        )
    );


    assert.deepEqual(

        result.generatedLayout,

        validLayout
    );
});


// ========================================
// TEST 4: SCHEMA CORRECTION
// ========================================

test("Corrects a schema-invalid layout", async () => {

    const invalidLayout = createValidLayout();

    delete invalidLayout.schemaVersion;


    const { result, calls } =
        await executeGeneration([

            createGenerationResponse(invalidLayout),

            createGenerationResponse(
                createValidLayout()
            )
        ]);


    assert.equal(result.isSuccessful, true);

    assert.equal(calls.length, 2);


    assert.ok(

        calls[1].options.correction.errors.some(

            error => /schemaVersion/i.test(error)
        )
    );
});


// ========================================
// TEST 5: EXHAUSTED CORRECTION ATTEMPTS
// ========================================

test("Rejects the layout when both generation attempts are invalid", async () => {

    const { result, calls } =
        await executeGeneration([

            createGenerationResponse(
                createInvalidLayout()
            ),

            createGenerationResponse(
                createInvalidLayout()
            )
        ]);


    assert.equal(result.isSuccessful, false);

    assert.equal(result.status, "attempts_exhausted");

    assert.equal(result.generatedLayout, null);

    assert.equal(result.metadata.totalAttempts, 2);

    assert.equal(calls.length, 2);

    assert.equal(result.validationReport.isValid, false);
});


// ========================================
// TEST 6: TEMPORARY NETWORK FAILURE
// ========================================

test("Retries a temporary network failure once", async () => {

    const networkError = new TypeError("fetch failed");

    networkError.cause = {

        code: "ECONNRESET"
    };


    const { result, calls, delays } =
        await executeGeneration([

            networkError,

            createGenerationResponse(
                createValidLayout()
            )
        ]);


    assert.equal(result.isSuccessful, true);

    assert.equal(result.metadata.totalAttempts, 1);

    assert.equal(result.metadata.totalNetworkRetries, 1);

    assert.equal(calls.length, 2);

    assert.deepEqual(delays, [1000]);
});


// ========================================
// TEST 7: PERSISTENT NETWORK FAILURE
// ========================================

test("Stops after the allowed network retry fails", async () => {

    const { result, calls, delays } =
        await executeGeneration([

            createAPIError(503, "Service unavailable"),

            createAPIError(503, "Service unavailable")
        ]);


    assert.equal(result.isSuccessful, false);

    assert.equal(result.status, "generation_failed");

    assert.equal(result.generatedLayout, null);

    assert.equal(calls.length, 2);

    assert.equal(result.metadata.totalNetworkRetries, 1);

    assert.deepEqual(delays, [1000]);
});


// ========================================
// TEST 8: QUOTA EXHAUSTION
// ========================================

test("Does not retry quota exhaustion or rate limits", async () => {

    const { result, calls, delays } =
        await executeGeneration([

            createAPIError(429, "Quota exceeded")
        ]);


    assert.equal(result.isSuccessful, false);

    assert.equal(result.status, "generation_failed");

    assert.equal(result.failure.retryable, false);

    assert.equal(calls.length, 1);

    assert.equal(delays.length, 0);
});


// ========================================
// TEST 9: AUTHENTICATION FAILURE
// ========================================

test("Does not retry authentication failures", async () => {

    const { result, calls } =
        await executeGeneration([

            createAPIError(401, "Unauthorized")
        ]);


    assert.equal(result.isSuccessful, false);

    assert.equal(result.failure.retryable, false);

    assert.equal(calls.length, 1);
});


// ========================================
// TEST 10: INVALID BLUEPRINT INPUT
// ========================================

test("Rejects invalid blueprint input without calling AI", async () => {

    const { result, calls } =
        await executeGeneration([], {});


    assert.equal(result.isSuccessful, false);

    assert.equal(result.status, "invalid_blueprint");

    assert.equal(calls.length, 0);

    assert.equal(result.metadata.totalRequests, 0);
});


// ========================================
// TEST 11: INFEASIBLE BLUEPRINT
// ========================================

test("Rejects explicitly infeasible blueprints", async () => {

    const blueprint = createBlueprint();

    blueprint.feasibilityReport.isFeasible = false;


    const { result, calls } =
        await executeGeneration([], blueprint);


    assert.equal(result.isSuccessful, false);

    assert.equal(result.status, "invalid_blueprint");

    assert.equal(calls.length, 0);
});


// ========================================
// TEST 12: MULTI-FLOOR COMPATIBILITY
// ========================================

test("Allows preliminary multi-floor feasibility warnings", async () => {

    const blueprint = createBlueprint();

    blueprint.requirements.floors = 2;

    blueprint.feasibilityReport.isFeasible = null;

    blueprint.feasibilityReport.status = "warning";


    const layout = createValidLayout();

    layout.floors.push({

        floorIndex: 1,

        name: "First Floor",

        floorHeight: 10,

        spaces: [

            createSpace(

                "study-1",

                "study room",

                rectangle(3, 5, 10, 12)
            )
        ]
    });


    const { result, calls } =
        await executeGeneration(

            [createGenerationResponse(layout)],

            blueprint
        );


    assert.equal(result.isSuccessful, true);

    assert.equal(calls.length, 1);

    assert.equal(result.generatedLayout.floors.length, 2);
});


// ========================================
// TEST 13: TOKEN USAGE AGGREGATION
// ========================================

test("Accumulates token usage across generation attempts", async () => {

    const { result } =
        await executeGeneration([

            createGenerationResponse(
                createInvalidLayout()
            ),

            createGenerationResponse(

                createValidLayout(),

                {

                    inputTokens: 1500,

                    outputTokens: 600,

                    thinkingTokens: 300,

                    totalTokens: 2400
                }
            )
        ]);


    assert.equal(result.isSuccessful, true);


    assert.deepEqual(

        result.metadata.usage,

        {

            inputTokens: 2500,

            outputTokens: 1100,

            thinkingTokens: 500,

            totalTokens: 4100
        }
    );
});


// ========================================
// TEST 14: MAXIMUM REQUEST LIMIT
// ========================================

test("Enforces the default maximum of four service-level requests", async () => {

    assert.equal(
        DEFAULT_GENERATION_OPTIONS.maxAttempts,
        2
    );

    assert.equal(
        DEFAULT_GENERATION_OPTIONS.maxNetworkRetries,
        1
    );


    const { result, calls, delays } =
        await executeGeneration([

            createAPIError(503, "Temporary failure"),

            createGenerationResponse(
                createInvalidLayout()
            ),

            createAPIError(503, "Temporary failure"),

            createGenerationResponse(
                createInvalidLayout()
            )
        ]);


    assert.equal(result.isSuccessful, false);

    assert.equal(result.status, "attempts_exhausted");

    assert.equal(result.metadata.totalAttempts, 2);

    assert.equal(result.metadata.totalRequests, 4);

    assert.equal(result.metadata.totalNetworkRetries, 2);

    assert.equal(calls.length, 4);

    assert.deepEqual(delays, [1000, 1000]);
});


// ========================================
// TEST 15: INVALID RETRY CONFIGURATION
// ========================================

test("Rejects invalid retry configuration before generation", async () => {

    const mock = createMockGenerator([]);


    await assert.rejects(

        generateValidatedBlueprint(

            createBlueprint(),

            {
                maxAttempts: 0
            },

            {
                generate: mock.generate
            }
        ),

        /maxAttempts/
    );


    assert.equal(mock.calls.length, 0);
});


// --------------------------------------------------
// LOCAL CORRECTION INTEGRATION TESTS
// --------------------------------------------------


// TEST 16: VALID LAYOUT BYPASSES LOCAL CORRECTION

test("Skips local correction for an already valid layout", async () => {

    const layout = createValidLayout();

    const { result, calls } = await executeGeneration([

        createGenerationResponse(layout)
    ]);

    assert.equal(result.isSuccessful, true);

    assert.equal(calls.length, 1);

    assert.equal(
        result.metadata.totalLocalCorrectionRuns,
        0
    );

    assert.equal(
        result.metadata.totalLocalCorrections,
        0
    );

    assert.equal(
        result.metadata.locallyRecoveredAttempts,
        0
    );

    assert.equal(
        result.attempts[0].localCorrection.attempted,
        false
    );
});


// TEST 17: DUPLICATE IDS WITHOUT AI RETRY

test("Repairs duplicate IDs without another AI request", async () => {

    const layout = createValidLayout();

    layout.floors[0].spaces[1].id =
        layout.floors[0].spaces[0].id;

    const { result, calls } = await executeGeneration([

        createGenerationResponse(layout)
    ]);

    assert.equal(result.isSuccessful, true);

    assert.equal(result.validationReport.isValid, true);

    assert.equal(calls.length, 1);

    assert.equal(result.metadata.totalAttempts, 1);

    assert.equal(result.metadata.totalRequests, 1);

    assert.equal(
        result.metadata.totalLocalCorrectionRuns,
        1
    );

    assert.equal(
        result.metadata.totalLocalCorrections,
        1
    );

    assert.equal(
        result.metadata.locallyRecoveredAttempts,
        1
    );

    assert.equal(
        result.attempts[0].localCorrection.status,
        "corrected"
    );

    const ids = result.generatedLayout.floors[0]
        .spaces.map(space => space.id);

    assert.equal(new Set(ids).size, ids.length);

    assert.ok(
        result.attempts[0].originalErrors.length > 0
    );

    assert.equal(
        result.attempts[0].errors.length,
        0
    );
});


// TEST 18: MISSING ID WITHOUT AI RETRY

test("Repairs a missing space ID without another AI request", async () => {

    const layout = createValidLayout();

    delete layout.floors[0].spaces[0].id;

    const { result, calls } = await executeGeneration([

        createGenerationResponse(layout)
    ]);

    assert.equal(result.isSuccessful, true);

    assert.equal(calls.length, 1);

    assert.equal(
        result.metadata.locallyRecoveredAttempts,
        1
    );

    const correctedId =
        result.generatedLayout.floors[0].spaces[0].id;

    assert.equal(typeof correctedId, "string");

    assert.ok(correctedId.trim().length > 0);

    assert.ok(

        result.attempts[0].localCorrection.corrections.some(

            correction =>
                correction.type ===
                "invalid_space_id_replaced"
        )
    );
});


// TEST 19: REPEATED CLOSING VERTEX

test("Repairs polygon formatting without another AI request", async () => {

    const layout = createValidLayout();

    const boundary =
        layout.floors[0].spaces[0].boundary;

    const originalBoundary =
        structuredClone(boundary);

    boundary.push({ ...boundary[0] });

    const { result, calls } = await executeGeneration([

        createGenerationResponse(layout)
    ]);

    assert.equal(result.isSuccessful, true);

    assert.equal(calls.length, 1);

    assert.equal(
        result.metadata.locallyRecoveredAttempts,
        1
    );

    assert.deepEqual(

        result.generatedLayout.floors[0]
            .spaces[0].boundary,

        originalBoundary
    );

    assert.equal(
        layout.floors[0].spaces[0].boundary.length,
        5
    );
});


// TEST 20: MULTIPLE LOCAL CORRECTIONS

test("Repairs multiple errors using only one AI request", async () => {

    const layout = createValidLayout();

    const spaces = layout.floors[0].spaces;

    spaces[1].id = spaces[0].id;

    spaces[2].id = "";

    spaces[0].boundary.push({

        ...spaces[0].boundary[0]
    });

    const { result, calls } = await executeGeneration([

        createGenerationResponse(layout)
    ]);

    assert.equal(result.isSuccessful, true);

    assert.equal(calls.length, 1);

    assert.equal(
        result.metadata.totalLocalCorrections,
        3
    );

    assert.equal(
        result.metadata.totalLocalCorrectionRuns,
        1
    );

    assert.equal(
        result.metadata.locallyRecoveredAttempts,
        1
    );

    assert.equal(result.validationReport.isValid, true);
});


// TEST 21: PARTIAL CORRECTION BEFORE AI RETRY

test("Sends the partially corrected layout to the next AI attempt", async () => {

    const invalidLayout = createValidLayout();

    const spaces = invalidLayout.floors[0].spaces;

    spaces[1].id = spaces[0].id;

    spaces[1].boundary =
        rectangle(3, 15, 10, 14);

    const validLayout = createValidLayout();

    const { result, calls } = await executeGeneration([

        createGenerationResponse(invalidLayout),

        createGenerationResponse(validLayout)
    ]);

    assert.equal(result.isSuccessful, true);

    assert.equal(calls.length, 2);

    assert.equal(
        result.attempts[0].localCorrection.status,
        "partially_corrected"
    );

    const correction = calls[1].options.correction;

    assert.ok(correction);

    const correctedSpaces =
        correction.previousLayout.floors[0].spaces;

    const ids = correctedSpaces.map(space => space.id);

    assert.equal(new Set(ids).size, ids.length);

    assert.ok(

        correction.errors.some(
            error => /overlap/i.test(error)
        )
    );

    assert.ok(

        !correction.errors.some(
            error => /duplicate/i.test(error)
        )
    );

    assert.equal(
        result.metadata.totalLocalCorrections,
        1
    );

    assert.equal(
        result.metadata.locallyRecoveredAttempts,
        0
    );
});


// TEST 22: UNCORRECTABLE GEOMETRY

test("Uses AI correction when local correction cannot resolve overlap", async () => {

    const invalidLayout = createValidLayout();

    invalidLayout.floors[0].spaces[1].boundary =
        rectangle(3, 15, 10, 14);

    const { result, calls } = await executeGeneration([

        createGenerationResponse(invalidLayout),

        createGenerationResponse(createValidLayout())
    ]);

    assert.equal(result.isSuccessful, true);

    assert.equal(calls.length, 2);

    assert.equal(
        result.attempts[0].localCorrection.status,
        "not_correctable"
    );

    assert.equal(
        result.metadata.totalLocalCorrectionRuns,
        1
    );

    assert.equal(
        result.metadata.totalLocalCorrections,
        0
    );

    assert.deepEqual(

        calls[1].options.correction.previousLayout,

        invalidLayout
    );
});


// TEST 23: LOCAL CORRECTION FAILURE

test("Continues with AI correction if the local correction service throws", async () => {

    const invalidLayout = createValidLayout();

    invalidLayout.floors[0].spaces[1].boundary =
        rectangle(3, 15, 10, 14);

    const mock = createMockGenerator([

        createGenerationResponse(invalidLayout),

        createGenerationResponse(createValidLayout())
    ]);

    const result = await generateValidatedBlueprint(

        createBlueprint(),

        {},

        {

            generate: mock.generate,

            correct: () => {

                throw new Error(
                    "Simulated local correction failure"
                );
            },

            sleep: async () => {}
        }
    );

    assert.equal(result.isSuccessful, true);

    assert.equal(mock.calls.length, 2);

    assert.equal(
        result.attempts[0].localCorrection.status,
        "correction_failed"
    );

    assert.equal(

        result.attempts[0].localCorrection.error,

        "Simulated local correction failure"
    );

    assert.deepEqual(

        mock.calls[1].options.correction.previousLayout,

        invalidLayout
    );
});


// TEST 24: LOCAL CORRECTION ON SECOND AI ATTEMPT

test("Repairs a locally correctable error on the second AI attempt", async () => {

    const firstLayout = createValidLayout();

    firstLayout.floors[0].spaces[1].boundary =
        rectangle(3, 15, 10, 14);

    const secondLayout = createValidLayout();

    secondLayout.floors[0].spaces[1].id =
        secondLayout.floors[0].spaces[0].id;

    const { result, calls } = await executeGeneration([

        createGenerationResponse(firstLayout),

        createGenerationResponse(secondLayout)
    ]);

    assert.equal(result.isSuccessful, true);

    assert.equal(calls.length, 2);

    assert.equal(result.metadata.totalAttempts, 2);

    assert.equal(
        result.metadata.totalLocalCorrectionRuns,
        2
    );

    assert.equal(
        result.metadata.locallyRecoveredAttempts,
        1
    );

    assert.equal(
        result.attempts[0].localCorrection.status,
        "not_correctable"
    );

    assert.equal(
        result.attempts[1].localCorrection.status,
        "corrected"
    );

    assert.equal(result.validationReport.isValid, true);
});


// TEST 25: INDEPENDENT REVALIDATION

test("Does not trust a false success claim from local correction", async () => {

    const invalidLayout = createValidLayout();

    invalidLayout.floors[0].spaces[1].boundary =
        rectangle(3, 15, 10, 14);

    const mock = createMockGenerator([

        createGenerationResponse(invalidLayout),

        createGenerationResponse(invalidLayout)
    ]);

    const result = await generateValidatedBlueprint(

        createBlueprint(),

        {},

        {

            generate: mock.generate,

            correct: ({ generatedLayout }) => {

                return {

                    isCorrected: true,

                    isValid: true,

                    status: "corrected",

                    generatedLayout:
                        structuredClone(generatedLayout),

                    corrections: [
                        {
                            type: "simulated_correction"
                        }
                    ]
                };
            },

            sleep: async () => {}
        }
    );

    assert.equal(result.isSuccessful, false);

    assert.equal(result.status, "attempts_exhausted");

    assert.equal(result.generatedLayout, null);

    assert.equal(result.validationReport.isValid, false);

    assert.equal(mock.calls.length, 2);

    assert.equal(
        result.metadata.locallyRecoveredAttempts,
        0
    );

    assert.equal(
        result.attempts[0].localCorrection.status,
        "partially_corrected"
    );
});


// TEST 26: GENERATION LIMIT REMAINS ENFORCED

test("Enforces generation limits after unsuccessful local correction", async () => {

    const invalidLayout = createValidLayout();

    invalidLayout.floors[0].spaces[1].boundary =
        rectangle(3, 15, 10, 14);

    const { result, calls } = await executeGeneration(

        [
            createGenerationResponse(invalidLayout)
        ],

        createBlueprint(),

        {
            maxAttempts: 1
        }
    );

    assert.equal(result.isSuccessful, false);

    assert.equal(result.status, "attempts_exhausted");

    assert.equal(result.generatedLayout, null);

    assert.equal(calls.length, 1);

    assert.equal(result.metadata.totalRequests, 1);

    assert.equal(
        result.metadata.totalLocalCorrectionRuns,
        1
    );
});


// TEST 27: TOKEN USAGE ACCOUNTING

test("Does not add AI token usage for deterministic local correction", async () => {

    const layout = createValidLayout();

    layout.floors[0].spaces[1].id =
        layout.floors[0].spaces[0].id;

    const expectedUsage = {

        inputTokens: 1000,

        outputTokens: 500,

        thinkingTokens: 200,

        totalTokens: 1700
    };

    const { result, calls } = await executeGeneration([

        createGenerationResponse(

            layout,

            expectedUsage
        )
    ]);

    assert.equal(result.isSuccessful, true);

    assert.equal(calls.length, 1);

    assert.deepEqual(
        result.metadata.usage,
        expectedUsage
    );

    assert.deepEqual(
        result.attempts[0].usage,
        expectedUsage
    );

    assert.equal(
        result.metadata.locallyRecoveredAttempts,
        1
    );
});

// ========================================
// QUALITY INTEGRATION TEST HELPERS
// ========================================

const executeQualityGeneration = async (

    responses,

    dependencies = {},

    blueprint = createBlueprint(),

    options = {}

) => {

    const mock = createMockGenerator(responses);

    const result = await generateValidatedBlueprint(

        blueprint,

        options,

        {

            ...dependencies,

            generate: mock.generate,

            sleep: async () => {}
        }
    );

    return {

        result,

        calls: mock.calls
    };
};


// Create a geometrically valid layout
// containing excessive horizontal circulation.

const createExcessiveCirculationLayout = () => {

    const layout = createValidLayout();

    layout.floors[0].spaces.push(

        createSpace(

            "corridor-1",

            "corridor",

            rectangle(13, 5, 4, 42)
        )
    );

    return layout;
};


// ========================================
// TEST 28: SUCCESSFUL QUALITY ANALYSIS
// ========================================

test("Returns quality report for a valid generated layout", async () => {

    const { result, calls } =

        await executeQualityGeneration([

            createGenerationResponse(
                createValidLayout()
            )
        ]);

    assert.equal(result.isSuccessful, true);

    assert.equal(result.validationReport.isValid, true);

    assert.ok(result.qualityReport);

    assert.equal(
        result.qualityReport.isSuccessful,
        true
    );

    assert.equal(
        result.qualityReport.status,
        "evaluated"
    );

    assert.equal(
        result.qualityReport.qualityScore,
        100
    );

    assert.equal(
        result.qualityReport.qualityGrade,
        "excellent"
    );

    assert.equal(calls.length, 1);
});


// ========================================
// TEST 29: EXCESSIVE HALLWAY DETECTION
// ========================================

test("Accepts geometrically valid layout with excessive circulation warning", async () => {

    const { result, calls } =

        await executeQualityGeneration([

            createGenerationResponse(
                createExcessiveCirculationLayout()
            )
        ]);

    assert.equal(result.isSuccessful, true);

    assert.equal(result.validationReport.isValid, true);

    assert.equal(
        result.qualityReport.isSuccessful,
        true
    );

    assert.equal(
        result.qualityReport.status,
        "needs_improvement"
    );

    assert.equal(
        result.qualityReport.summary
            .totalHorizontalCirculationArea,
        168
    );

    assert.ok(
        result.qualityReport.summary
            .horizontalCirculationPercentage > 20
    );

    assert.ok(

        result.qualityReport.warnings.some(

            warning =>

                warning.code ===
                    "EXCESSIVE_HORIZONTAL_CIRCULATION"

                &&

                warning.severity === "high"
        )
    );

    assert.equal(calls.length, 1);

    assert.equal(result.metadata.totalAttempts, 1);

    assert.equal(result.metadata.totalRequests, 1);
});


// ========================================
// TEST 30: SKIP INVALID GEOMETRY
// ========================================

test("Skips quality analysis when geometry remains invalid", async () => {

    let qualityCalls = 0;

    const { result, calls } =

        await executeQualityGeneration(

            [

                createGenerationResponse(
                    createInvalidLayout()
                ),

                createGenerationResponse(
                    createInvalidLayout()
                )
            ],

            {

                analyzeQuality: async () => {

                    qualityCalls++;

                    throw new Error(
                        "Quality analysis should not run."
                    );
                }
            }
        );

    assert.equal(result.isSuccessful, false);

    assert.equal(result.validationReport.isValid, false);

    assert.equal(result.qualityReport, null);

    assert.equal(qualityCalls, 0);

    assert.equal(calls.length, 2);
});


// ========================================
// TEST 31: LOCALLY CORRECTED LAYOUT
// ========================================

test("Evaluates quality after successful local correction", async () => {

    const layout = createValidLayout();

    // Introduce duplicate space IDs.

    layout.floors[0].spaces[1].id =
        layout.floors[0].spaces[0].id;

    const { result, calls } =

        await executeQualityGeneration([

            createGenerationResponse(layout)
        ]);

    assert.equal(result.isSuccessful, true);

    assert.equal(result.validationReport.isValid, true);

    assert.equal(
        result.qualityReport.isSuccessful,
        true
    );

    assert.equal(
        result.qualityReport.qualityScore,
        100
    );

    assert.equal(
        result.metadata.totalLocalCorrectionRuns,
        1
    );

    const generatedIds =

        result.generatedLayout.floors[0]
            .spaces.map(space => space.id);

    const analyzedIds =

        result.qualityReport.spaceAnalysis
            .map(space => space.id);

    assert.equal(

        new Set(generatedIds).size,

        generatedIds.length
    );

    assert.deepEqual(
        analyzedIds,
        generatedIds
    );

    assert.equal(calls.length, 1);
});


// ========================================
// TEST 32: AI-CORRECTED LAYOUT
// ========================================

test("Evaluates quality only after successful AI correction", async () => {

    let qualityCalls = 0;

    let analyzedLayout = null;

    let analyzedValidationReport = null;

    const validLayout = createValidLayout();

    const { result, calls } =

        await executeQualityGeneration(

            [

                createGenerationResponse(
                    createInvalidLayout()
                ),

                createGenerationResponse(
                    validLayout
                )
            ],

            {

                analyzeQuality: async input => {

                    qualityCalls++;

                    analyzedLayout =
                        input.generatedLayout;

                    analyzedValidationReport =
                        input.validationReport;

                    return {

                        isSuccessful: true,

                        status: "evaluated",

                        qualityScore: 100,

                        qualityGrade: "excellent",

                        errors: [],

                        warnings: [],

                        recommendations: []
                    };
                }
            }
        );

    assert.equal(result.isSuccessful, true);

    assert.equal(qualityCalls, 1);

    assert.equal(calls.length, 2);

    assert.deepEqual(
        analyzedLayout,
        validLayout
    );

    assert.equal(
        analyzedValidationReport.isValid,
        true
    );

    assert.equal(
        result.qualityReport.qualityScore,
        100
    );
});


// ========================================
// TEST 33: QUALITY SERVICE EXCEPTION
// ========================================

test("Preserves valid blueprint when quality service throws", async () => {

    const layout = createValidLayout();

    const { result, calls } =

        await executeQualityGeneration(

            [

                createGenerationResponse(layout)
            ],

            {

                analyzeQuality: async () => {

                    throw new Error(
                        "Simulated quality service failure."
                    );
                }
            }
        );

    assert.equal(result.isSuccessful, true);

    assert.equal(result.validationReport.isValid, true);

    assert.deepEqual(
        result.generatedLayout,
        layout
    );

    assert.equal(
        result.qualityReport.isSuccessful,
        false
    );

    assert.equal(
        result.qualityReport.status,
        "not_evaluated"
    );

    assert.equal(
        result.qualityReport.qualityScore,
        null
    );

    assert.ok(

        result.qualityReport.errors.some(

            error =>

                /Simulated quality service failure/i
                    .test(error)
        )
    );

    assert.equal(calls.length, 1);
});


// ========================================
// TEST 34: INVALID QUALITY RESPONSE
// ========================================

test("Handles malformed quality analysis responses", async () => {

    for (const response of [

        null,

        undefined,

        {},

        { isSuccessful: "true" }

    ]) {

        const { result, calls } =

            await executeQualityGeneration(

                [

                    createGenerationResponse(
                        createValidLayout()
                    )
                ],

                {

                    analyzeQuality: async () =>
                        response
                }
            );

        assert.equal(result.isSuccessful, true);

        assert.equal(

            result.qualityReport.isSuccessful,

            false
        );

        assert.equal(

            result.qualityReport.status,

            "not_evaluated"
        );

        assert.ok(

            result.qualityReport.errors.some(

                error =>

                    /Invalid quality analysis response/i
                        .test(error)
            )
        );

        assert.equal(calls.length, 1);
    }
});


// ========================================
// TEST 35: UNSUCCESSFUL QUALITY REPORT
// ========================================

test("Does not retry AI when quality analysis reports failure", async () => {

    const failureReport = {

        isSuccessful: false,

        status: "not_evaluated",

        qualityScore: null,

        qualityGrade: null,

        errors: [
            "Simulated analysis failure."
        ],

        warnings: [],

        recommendations: [],

        floorAnalysis: [],

        spaceAnalysis: [],

        summary: null
    };

    const { result, calls } =

        await executeQualityGeneration(

            [

                createGenerationResponse(
                    createValidLayout()
                )
            ],

            {

                analyzeQuality: async () =>
                    failureReport
            }
        );

    assert.equal(result.isSuccessful, true);

    assert.deepEqual(
        result.qualityReport,
        failureReport
    );

    assert.equal(result.metadata.totalAttempts, 1);

    assert.equal(result.metadata.totalRequests, 1);

    assert.equal(calls.length, 1);
});


// ========================================
// TEST 36: QUALITY AUDIT INFORMATION
// ========================================

test("Records quality analysis information in generation attempt", async () => {

    const { result } =

        await executeQualityGeneration([

            createGenerationResponse(
                createExcessiveCirculationLayout()
            )
        ]);

    assert.equal(result.isSuccessful, true);

    const audit =
        result.attempts[0].qualityAnalysis;

    assert.ok(audit);

    assert.equal(audit.attempted, true);

    assert.equal(audit.isSuccessful, true);

    assert.equal(

        audit.status,

        result.qualityReport.status
    );

    assert.equal(

        audit.qualityScore,

        result.qualityReport.qualityScore
    );

    assert.equal(

        audit.qualityGrade,

        result.qualityReport.qualityGrade
    );

    assert.equal(

        audit.warningCount,

        result.qualityReport.warnings.length
    );

    assert.ok(
        Number.isFinite(audit.durationMs)
    );

    assert.ok(audit.durationMs >= 0);

    assert.ok(

        result.attempts[0].durationMs >=
            audit.durationMs
    );
});


// ========================================
// TEST 37: QUALITY ANALYSIS CREDIT SAFETY
// ========================================

test("Does not add AI requests or token usage for quality analysis", async () => {

    const { result, calls } =

        await executeQualityGeneration([

            createGenerationResponse(
                createExcessiveCirculationLayout()
            )
        ]);

    assert.equal(result.isSuccessful, true);

    assert.equal(
        result.qualityReport.isSuccessful,
        true
    );

    assert.equal(calls.length, 1);

    assert.equal(result.metadata.totalRequests, 1);

    assert.equal(result.metadata.totalAttempts, 1);

    assert.equal(result.metadata.totalNetworkRetries, 0);

    assert.deepEqual(

        result.metadata.usage,

        {

            inputTokens: 1000,

            outputTokens: 500,

            thinkingTokens: 200,

            totalTokens: 1700
        }
    );
});