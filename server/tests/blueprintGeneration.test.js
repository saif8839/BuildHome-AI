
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
