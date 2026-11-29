import test from "node:test";
import assert from "node:assert/strict";

import {
    generateBlueprintLayout,
    validateGeneratedLayoutSchema
} from "../services/aiGenerationService.js";

import {
    geminiLayoutSchema
} from "../schemas/generatedLayoutSchema.js";


// ==========================================
// TEST FIXTURES
// ==========================================

const rectangle = (x, y, width, height) => [

    { x, y },

    { x: x + width, y },

    { x: x + width, y: y + height },

    { x, y: y + height }
];


const createBlueprint = () => ({

    buildingType: "residential",

    plot: {

        unit: "ft",

        boundary: rectangle(0, 0, 30, 50),

        roadEdgeIndex: 0
    },

    setbacks: [],

    geometry: {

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

        occupancy: 4,

        spaces: [

            {

                spaceType: "bedroom",

                quantity: 1,

                minimumArea: 120
            }
        ]
    },

    vastu: {

        enabled: false
    }
});


const createLayout = () => ({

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

                    spaceType: "bedroom",

                    name: "Bedroom",

                    boundary: rectangle(0, 0, 12, 12),

                    notes: ""
                }
            ]
        }
    ],

    designNotes: [],

    assumptions: []
});


const createCorrection = () => ({

    previousLayout: createLayout(),

    errors: [

        "Duplicate space IDs detected."
    ],

    warnings: []
});


const createOptimization = () => ({

    previousLayout: createLayout(),

    severeFloors: [

        {

            floorIndex: 0,

            name: "Ground Floor",

            occupiedArea: 800,

            horizontalCirculationArea: 240,

            horizontalCirculationPercentage: 30,

            qualityScore: 60,

            theoreticalAreaSavings: 160
        }
    ],

    warnings: [

        {

            code: "EXCESSIVE_HORIZONTAL_CIRCULATION",

            severity: "high",

            floorIndex: 0,

            message: "Excessive hallway area."
        }
    ],

    recommendations: [

        {

            code: "OPTIMIZE_CIRCULATION",

            floorIndex: 0,

            message: "Reduce unnecessary hallway area.",

            targetCirculationPercentage: 10,

            theoreticalAreaSavings: 160
        }
    ],

    targetCirculationPercentage: 10
});


const createResponse = (
    layout = createLayout()
) => ({

    text: JSON.stringify(layout),

    candidates: [

        {

            finishReason: "STOP"
        }
    ],

    usageMetadata: {

        promptTokenCount: 1000,

        candidatesTokenCount: 500,

        thoughtsTokenCount: 300,

        totalTokenCount: 1800
    }
});


// ==========================================
// MOCK GEMINI CLIENT
// ==========================================

const createMock = (
    response = createResponse(),
    error = null
) => {

    const requests = [];

    const initialization = {

        clientCalls: 0,

        modelCalls: 0
    };

    const dependencies = {

        getAIClient: () => {

            initialization.clientCalls++;

            return {

                models: {

                    generateContent: async request => {

                        requests.push(request);

                        if (error) {

                            throw error;
                        }

                        return response;
                    }
                }
            };
        },

        getAIModel: () => {

            initialization.modelCalls++;

            return "mock-gemini-model";
        }
    };

    return {

        dependencies,

        requests,

        initialization
    };
};


// ==========================================
// GENERATION MODE TESTS
// ==========================================

test("Generates an initial layout using mocked Gemini", async () => {

    const mock = createMock();

    const result = await generateBlueprintLayout(

        createBlueprint(),

        {},

        mock.dependencies
    );

    assert.equal(mock.requests.length, 1);

    assert.deepEqual(
        result.generatedLayout,
        createLayout()
    );

    assert.equal(
        result.schemaValidation.isValid,
        true
    );

    assert.equal(
        result.metadata.generationType,
        "initial"
    );
});


test("Forwards geometric correction feedback to Gemini", async () => {

    const mock = createMock();

    const result = await generateBlueprintLayout(

        createBlueprint(),

        {

            correction: createCorrection()
        },

        mock.dependencies
    );

    assert.equal(mock.requests.length, 1);

    assert.equal(
        result.metadata.generationType,
        "correction"
    );

    assert.ok(
        mock.requests[0].contents.includes(
            "Duplicate space IDs detected."
        )
    );
});


test("Forwards quality optimization feedback to Gemini", async () => {

    const mock = createMock();

    const result = await generateBlueprintLayout(

        createBlueprint(),

        {

            optimization: createOptimization()
        },

        mock.dependencies
    );

    assert.equal(mock.requests.length, 1);

    assert.equal(
        result.metadata.generationType,
        "optimization"
    );

    assert.ok(
        mock.requests[0].contents.includes(
            "Excessive hallway area."
        )
    );

    assert.ok(
        mock.requests[0].contents.includes(
            "Reduce unnecessary hallway area."
        )
    );
});


test("Rejects simultaneous correction and optimization", async () => {

    const mock = createMock();

    await assert.rejects(

        () => generateBlueprintLayout(

            createBlueprint(),

            {

                correction: createCorrection(),

                optimization: createOptimization()
            },

            mock.dependencies
        ),

        /Correction and optimization modes/
    );

    assert.equal(mock.requests.length, 0);

    assert.equal(
        mock.initialization.clientCalls,
        0
    );
});


test("Rejects invalid blueprint before initializing Gemini", async () => {

    const mock = createMock();

    await assert.rejects(

        () => generateBlueprintLayout(

            null,

            {},

            mock.dependencies
        ),

        /blueprint/i
    );

    assert.equal(mock.requests.length, 0);

    assert.equal(
        mock.initialization.clientCalls,
        0
    );
});


test("Rejects invalid optimization feedback before calling Gemini", async () => {

    const mock = createMock();

    await assert.rejects(

        () => generateBlueprintLayout(

            createBlueprint(),

            {

                optimization: {}
            },

            mock.dependencies
        )
    );

    assert.equal(mock.requests.length, 0);

    assert.equal(
        mock.initialization.clientCalls,
        0
    );
});


// ==========================================
// GEMINI REQUEST CONFIGURATION
// ==========================================

test("Uses the configured AI model", async () => {

    const mock = createMock();

    await generateBlueprintLayout(

        createBlueprint(),

        {},

        mock.dependencies
    );

    assert.equal(

        mock.requests[0].model,

        "mock-gemini-model"
    );

    assert.equal(
        mock.initialization.modelCalls,
        1
    );
});


test("Requests structured JSON using Gemini schema", async () => {

    const mock = createMock();

    await generateBlueprintLayout(

        createBlueprint(),

        {},

        mock.dependencies
    );

    const config = mock.requests[0].config;

    assert.equal(

        config.responseMimeType,

        "application/json"
    );

    assert.deepEqual(

        config.responseJsonSchema,

        geminiLayoutSchema
    );

    assert.equal(

        typeof config.systemInstruction,

        "string"
    );

    assert.ok(
        config.systemInstruction.length > 0
    );
});


test("Preserves the system instruction across all generation modes", async () => {

    const mock = createMock();

    const blueprint = createBlueprint();

    await generateBlueprintLayout(

        blueprint,

        {},

        mock.dependencies
    );

    await generateBlueprintLayout(

        blueprint,

        {

            correction: createCorrection()
        },

        mock.dependencies
    );

    await generateBlueprintLayout(

        blueprint,

        {

            optimization: createOptimization()
        },

        mock.dependencies
    );

    assert.equal(mock.requests.length, 3);

    const systemInstruction =

        mock.requests[0].config.systemInstruction;

    for (const request of mock.requests) {

        assert.equal(

            request.config.systemInstruction,

            systemInstruction
        );
    }
});


// ==========================================
// RESPONSE PARSING TESTS
// ==========================================

test("Rejects an empty Gemini response", async () => {

    const mock = createMock({

        ...createResponse(),

        text: ""
    });

    await assert.rejects(

        () => generateBlueprintLayout(

            createBlueprint(),

            {},

            mock.dependencies
        ),

        /empty response/i
    );
});


test("Rejects a whitespace-only Gemini response", async () => {

    const mock = createMock({

        ...createResponse(),

        text: "   "
    });

    await assert.rejects(

        () => generateBlueprintLayout(

            createBlueprint(),

            {},

            mock.dependencies
        ),

        /empty response/i
    );
});


test("Rejects malformed JSON returned by Gemini", async () => {

    const mock = createMock({

        ...createResponse(),

        text: "{ invalid json"
    });

    await assert.rejects(

        () => generateBlueprintLayout(

            createBlueprint(),

            {},

            mock.dependencies
        ),

        /invalid JSON/i
    );
});


test("Rejects incomplete generation caused by token limits", async () => {

    const mock = createMock({

        ...createResponse(),

        candidates: [

            {

                finishReason: "MAX_TOKENS"
            }
        ]
    });

    await assert.rejects(

        () => generateBlueprintLayout(

            createBlueprint(),

            {},

            mock.dependencies
        ),

        /MAX_TOKENS/
    );
});


test("Rejects generation blocked by safety filters", async () => {

    const mock = createMock({

        ...createResponse(),

        candidates: [

            {

                finishReason: "SAFETY"
            }
        ]
    });

    await assert.rejects(

        () => generateBlueprintLayout(

            createBlueprint(),

            {},

            mock.dependencies
        ),

        /SAFETY/
    );
});


// ==========================================
// SCHEMA VALIDATION TESTS
// ==========================================

test("Accepts a schema-valid generated layout", () => {

    const result =

        validateGeneratedLayoutSchema(
            createLayout()
        );

    assert.equal(result.isValid, true);

    assert.deepEqual(result.errors, []);
});


test("Rejects a schema-invalid generated layout", () => {

    const layout = createLayout();

    delete layout.floors[0].spaces[0].id;

    const result =

        validateGeneratedLayoutSchema(layout);

    assert.equal(result.isValid, false);

    assert.ok(result.errors.length > 0);
});


test("Rejects schema-invalid Gemini output by default", async () => {

    const layout = createLayout();

    delete layout.floors[0].spaces[0].id;

    const mock = createMock(

        createResponse(layout)
    );

    await assert.rejects(

        () => generateBlueprintLayout(

            createBlueprint(),

            {},

            mock.dependencies
        ),

        /schema validation failed/i
    );
});


test("Returns schema-invalid output when explicitly permitted", async () => {

    const layout = createLayout();

    delete layout.floors[0].spaces[0].id;

    const mock = createMock(

        createResponse(layout)
    );

    const result = await generateBlueprintLayout(

        createBlueprint(),

        {

            allowInvalidSchema: true
        },

        mock.dependencies
    );

    assert.equal(

        result.schemaValidation.isValid,

        false
    );

    assert.ok(

        result.schemaValidation.errors.length > 0
    );

    assert.deepEqual(

        result.generatedLayout,

        layout
    );
});


// ==========================================
// METADATA AND TOKEN USAGE TESTS
// ==========================================

test("Returns correct provider and generation metadata", async () => {

    const mock = createMock();

    const result = await generateBlueprintLayout(

        createBlueprint(),

        {},

        mock.dependencies
    );

    assert.equal(

        result.metadata.provider,

        "gemini"
    );

    assert.equal(

        result.metadata.model,

        "mock-gemini-model"
    );

    assert.equal(

        result.metadata.finishReason,

        "STOP"
    );

    assert.ok(

        Number.isFinite(

            Date.parse(result.metadata.generatedAt)
        )
    );
});


test("Records Gemini token usage accurately", async () => {

    const mock = createMock();

    const result = await generateBlueprintLayout(

        createBlueprint(),

        {},

        mock.dependencies
    );

    assert.deepEqual(

        result.metadata.usage,

        {

            inputTokens: 1000,

            outputTokens: 500,

            thinkingTokens: 300,

            totalTokens: 1800
        }
    );
});


test("Handles missing token usage metadata", async () => {

    const response = createResponse();

    delete response.usageMetadata;

    const mock = createMock(response);

    const result = await generateBlueprintLayout(

        createBlueprint(),

        {},

        mock.dependencies
    );

    assert.deepEqual(

        result.metadata.usage,

        {

            inputTokens: 0,

            outputTokens: 0,

            thinkingTokens: 0,

            totalTokens: 0
        }
    );
});


test("Handles partially available token usage metadata", async () => {

    const mock = createMock({

        ...createResponse(),

        usageMetadata: {

            promptTokenCount: 1000,

            totalTokenCount: 1000
        }
    });

    const result = await generateBlueprintLayout(

        createBlueprint(),

        {},

        mock.dependencies
    );

    assert.deepEqual(

        result.metadata.usage,

        {

            inputTokens: 1000,

            outputTokens: 0,

            thinkingTokens: 0,

            totalTokens: 1000
        }
    );
});


// ==========================================
// ERROR PROPAGATION TESTS
// ==========================================

test("Propagates temporary Gemini network errors", async () => {

    const error = new Error("fetch failed");

    error.code = "ECONNRESET";

    const mock = createMock(null, error);

    await assert.rejects(

        () => generateBlueprintLayout(

            createBlueprint(),

            {},

            mock.dependencies
        ),

        receivedError => receivedError === error
    );

    assert.equal(mock.requests.length, 1);
});


test("Propagates Gemini quota exhaustion without retrying", async () => {

    const error = new Error("Quota exhausted");

    error.status = 429;

    const mock = createMock(null, error);

    await assert.rejects(

        () => generateBlueprintLayout(

            createBlueprint(),

            {},

            mock.dependencies
        ),

        receivedError => receivedError === error
    );

    assert.equal(mock.requests.length, 1);
});


test("Does not mutate blueprint or optimization feedback", async () => {

    const blueprint = createBlueprint();

    const optimization = createOptimization();

    const originalBlueprint =

        structuredClone(blueprint);

    const originalOptimization =

        structuredClone(optimization);

    const mock = createMock();

    await generateBlueprintLayout(

        blueprint,

        { optimization },

        mock.dependencies
    );

    assert.deepEqual(

        blueprint,

        originalBlueprint
    );

    assert.deepEqual(

        optimization,

        originalOptimization
    );
});