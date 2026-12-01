import User from "../models/userModel.js";

import test, {
    before,
    after,
    beforeEach
} from "node:test";

import assert from "node:assert/strict";

import mongoose from "mongoose";
import dotenv from "dotenv";
import dns from "node:dns";

import { randomUUID } from "node:crypto";

import Blueprint from "../models/blueprintModel.js";

import {
    createGenerationHandlers
} from "../controllers/blueprintController.js";

dotenv.config();

dns.setServers([
    "8.8.8.8",
    "8.8.4.4"
]);


// ==========================================
// ISOLATED DATABASE CONFIGURATION
// ==========================================

const TEST_DATABASE_NAME =
    `buildhome_test_${randomUUID().replace(/-/g, "").slice(0, 20)}`;
const USER_ID =
    new mongoose.Types.ObjectId();

const OTHER_USER_ID =
    new mongoose.Types.ObjectId();

let connection = null;

let TestBlueprint = null;

let TestUser = null;

let isolationVerified = false;


// ==========================================
// DATABASE SAFETY GUARD
// ==========================================

const verifyIsolation = () => {

    assert.ok(connection);

    assert.equal(connection.readyState, 1);

    assert.equal(
        connection.name,
        TEST_DATABASE_NAME
    );

    assert.equal(
        connection.db.databaseName,
        TEST_DATABASE_NAME
    );

    assert.match(
        connection.name,
        /^buildhome_test_[a-f0-9]{20}$/
    );
};


// ==========================================
// DATABASE SETUP
// ==========================================

before(async () => {

    assert.ok(
        process.env.MONGO_URI,
        "MONGO_URI is required."
    );

    connection = mongoose.createConnection(

        process.env.MONGO_URI,

        {
            dbName: TEST_DATABASE_NAME,

            serverSelectionTimeoutMS: 15000,

            connectTimeoutMS: 15000,

            autoIndex: false,

            autoCreate: false
        }
    );

    await connection.asPromise();

    verifyIsolation();

    isolationVerified = true;


    // Compile the actual production schema
    // on the isolated database connection.

    TestBlueprint = connection.model(

        "Blueprint",

        Blueprint.schema.clone()
    );

    await TestBlueprint.createCollection();

    await TestBlueprint.createIndexes();

    TestUser = connection.model(

        "User",

        User.schema.clone()

    );

    await TestUser.createCollection();

    await TestUser.createIndexes();

    console.log(
        "Isolated test database connected:",
        TEST_DATABASE_NAME
    );
});


// ==========================================
// RESET TEST COLLECTION
// ==========================================


beforeEach(async () => {

    verifyIsolation();

    assert.equal(TestBlueprint.db, connection);

    assert.equal(TestUser.db, connection);

    await TestBlueprint.deleteMany({});

    await TestUser.deleteMany({});

    await TestUser.create([

        {

            _id: USER_ID,

            name: "Blueprint Test User",

            email: "blueprint-test@example.com",

            password: "test-only-password",

            phone: "9000000001",

            role: "user",

            isActive: true,

            credits: 25

        },

        {

            _id: OTHER_USER_ID,

            name: "Other Test User",

            email: "other-test@example.com",

            password: "test-only-password",

            phone: "9000000002",

            role: "user",

            isActive: true,

            credits: 25

        }

    ]);

});


// ==========================================
// DATABASE CLEANUP
// ==========================================

after(async () => {

    if (!connection) {

        return;
    }

    try {

        if (isolationVerified) {

            verifyIsolation();

            await connection.dropDatabase();

            console.log(
                "Temporary test database removed."
            );
        }

    } finally {

        await connection.close();

        console.log(
            "Test database connection closed."
        );
    }
});


// ==========================================
// BLUEPRINT FIXTURE
// ==========================================

const createBlueprintFixture = (
    overrides = {}
) => ({

    user: USER_ID,

    title: "Database Integration Blueprint",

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

    setbacks: [

        { edgeIndex: 0, distance: 5 },

        { edgeIndex: 1, distance: 3 },

        { edgeIndex: 2, distance: 3 },

        { edgeIndex: 3, distance: 3 }
    ],

    geometry: {

        plotArea: 1500,

        buildableArea: 1008,

        setbackArea: 492,

        buildablePercentage: 67.2,

        buildableRegions: [

            {
                boundary: [
                    { x: 3, y: 5 },
                    { x: 27, y: 5 },
                    { x: 27, y: 47 },
                    { x: 3, y: 47 }
                ],

                holes: [],

                area: 1008
            }
        ]
    },

    feasibilityReport: {

        isValid: true,

        isFeasible: true,

        status: "feasible",

        errors: [],

        warnings: []
    },

    requirements: {

        floors: 1,

        totalOccupancy: 2,

        spaces: [

            {
                spaceType: "bedroom",

                quantity: 1,

                minimumArea: 120,

                preferredFloor: 0
            }
        ]
    },

    ...overrides
});


// ==========================================
// CREATE REAL DATABASE DOCUMENT
// ==========================================

const createStoredBlueprint = async (
    overrides = {}
) => {

    verifyIsolation();

    return TestBlueprint.create(

        createBlueprintFixture(overrides)
    );
};


// ==========================================
// SUCCESSFUL AI RESULT FIXTURE
// ==========================================

const createSuccessfulResult = (
    overrides = {}
) => ({

    isSuccessful: true,

    status: "valid",

    generatedLayout: {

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
                        boundary: [
                            { x: 5, y: 7 },
                            { x: 19, y: 7 },
                            { x: 19, y: 19 },
                            { x: 5, y: 19 }
                        ],

                        notes: ""
                    }
                ]
            }
        ],

        designNotes: [],

        assumptions: []
    },

    validationReport: {

        isValid: true,

        status: "valid",

        errors: [],

        warnings: []
    },

    qualityReport: {

        isSuccessful: true,

        qualityScore: 100,

        qualityGrade: "excellent"
    },

    optimizationReport: {

        enabled: true,

        attempted: false,

        attemptsUsed: 0,

        status: "not_attempted",

        selectedCandidate: "original"
    },

    metadata: {

        provider: "gemini",

        model: "mock-model",

        totalAttempts: 1,

        totalRequests: 1,

        totalNetworkRetries: 0,

        usage: {

            inputTokens: 100,

            outputTokens: 200,

            thinkingTokens: 50,

            totalTokens: 350
        }
    },

    attempts: [

        {
            attemptNumber: 1,

            type: "initial",

            status: "valid",

            requests: 1
        }
    ],

    failure: null,

    ...overrides
});


// ==========================================
// FAILED AI RESULT FIXTURE
// ==========================================

const createFailedResult = (
    overrides = {}
) => ({

    isSuccessful: false,

    status: "generation_failed",

    generatedLayout: null,

    validationReport: null,

    qualityReport: null,

    optimizationReport: {

        enabled: true,

        attempted: false,

        attemptsUsed: 0,

        status: "not_attempted"
    },

    metadata: {

        totalAttempts: 1,

        totalRequests: 1,

        totalNetworkRetries: 0,

        usage: {

            inputTokens: 0,

            outputTokens: 0,

            thinkingTokens: 0,

            totalTokens: 0
        }
    },

    attempts: [

        {
            attemptNumber: 1,

            type: "initial",

            status: "generation_failed",

            requests: 1
        }
    ],

    failure: {

        message: "Mock Gemini 503 failure",

        retryable: true
    },

    ...overrides
});


// ==========================================
// MOCK EXPRESS REQUEST
// ==========================================

const createRequest = (
    blueprintId,
    userId = USER_ID
) => ({

    user: {
        _id: userId
    },

    params: {
        id: String(blueprintId)
    },

    body: {}
});


// ==========================================
// MOCK EXPRESS RESPONSE
// ==========================================

const createResponse = () => ({

    statusCode: 200,

    body: null,

    status(code) {

        this.statusCode = code;

        return this;
    },

    json(data) {

        this.body = data;

        return this;
    }
});


// ==========================================
// CONTROLLER TEST HARNESS
// ==========================================

const createHarness = ({

    result = createSuccessfulResult(),

    generateImplementation

} = {}) => {

    let generationCalls = 0;

    const handlers = createGenerationHandlers({

        model: TestBlueprint,
        userModel: TestUser,

        generate: async (input, options) => {

            generationCalls++;

            if (generateImplementation) {

                return generateImplementation(
                    input,
                    options
                );
            }

            return structuredClone(result);
        }
    });

    return {

        ...handlers,

        getGenerationCalls() {

            return generationCalls;
        }
    };
};


// ==========================================
// TEST 1 — BLUEPRINT CREATION
// ==========================================

test(
    "1. Creates and retrieves a real blueprint document",
    async () => {

        const blueprint =
            await createStoredBlueprint();

        const stored =
            await TestBlueprint.findById(
                blueprint._id
            );

        assert.ok(stored);

        assert.equal(
            stored.title,
            "Database Integration Blueprint"
        );

        assert.equal(
            String(stored.user),
            String(USER_ID)
        );

        assert.equal(
            stored.geometry.buildableArea,
            1008
        );

        assert.equal(
            stored.requirements.floors,
            1
        );

        assert.ok(stored.createdAt);

        assert.ok(stored.updatedAt);
    }
);


// ==========================================
// TEST 2 — SCHEMA VALIDATION
// ==========================================

test(
    "2. Rejects documents with invalid schema fields",
    async () => {

        await assert.rejects(

            () => createStoredBlueprint({

                buildingType: "invalid-type"
            }),

            error =>
                error.name === "ValidationError"
        );

        await assert.rejects(

            () => createStoredBlueprint({

                status: "invalid-status"
            }),

            error =>
                error.name === "ValidationError"
        );

        assert.equal(

            await TestBlueprint.countDocuments(),

            0
        );
    }
);


// ==========================================
// TEST 3 — DEFAULT VALUES
// ==========================================

test(
    "3. Initializes blueprint generation fields correctly",
    async () => {

        const blueprint =
            await createStoredBlueprint();

        assert.equal(
            blueprint.status,
            "draft"
        );

        assert.equal(
            blueprint.generatedLayout,
            null
        );

        assert.equal(
            blueprint.validationReport,
            null
        );

        assert.equal(
            blueprint.qualityReport,
            null
        );

        assert.equal(
            blueprint.optimizationReport,
            null
        );

        assert.equal(
            blueprint.generationMetadata,
            null
        );

        assert.equal(
            blueprint.generationAttempts.length,
            0
        );

        assert.equal(
            blueprint.errorMessage,
            null
        );
    }
);


// ==========================================
// TEST 4 — SUCCESSFUL GENERATION
// ==========================================

test(
    "4. Generates and persists a completed blueprint",
    async () => {

        const blueprint =
            await createStoredBlueprint();

        const harness = createHarness();

        const res = createResponse();

        await harness.generateBlueprint(

            createRequest(blueprint._id),

            res
        );

        const stored =
            await TestBlueprint.findById(
                blueprint._id
            );

        assert.equal(res.statusCode, 200);

        assert.equal(
            stored.status,
            "completed"
        );

        assert.ok(stored.generatedLayout);

        assert.equal(
            stored.validationReport.isValid,
            true
        );

        assert.equal(
            harness.getGenerationCalls(),
            1
        );
    }
);


// ==========================================
// TEST 5 — REPORT PERSISTENCE
// ==========================================

test(
    "5. Persists all reports and generation metadata",
    async () => {

        const blueprint =
            await createStoredBlueprint();

        const result =
            createSuccessfulResult();

        const harness = createHarness({
            result
        });

        const res = createResponse();

        await harness.generateBlueprint(

            createRequest(blueprint._id),

            res
        );

        assert.equal(res.statusCode, 200);

        const stored =
            await TestBlueprint.findById(
                blueprint._id
            ).lean();

        assert.deepEqual(

            stored.generatedLayout,

            result.generatedLayout
        );

        assert.deepEqual(

            stored.validationReport,

            result.validationReport
        );

        assert.deepEqual(

            stored.qualityReport,

            result.qualityReport
        );

        assert.deepEqual(

            stored.optimizationReport,

            result.optimizationReport
        );

        assert.deepEqual(

            stored.generationMetadata,

            result.metadata
        );

        assert.deepEqual(

            stored.generationAttempts,

            result.attempts
        );

        assert.equal(
            stored.errorMessage,
            null
        );
    }
);


// ==========================================
// TEST 6 — OPTIMIZATION FALLBACK
// ==========================================

test(
    "6. Persists the original layout after rejected optimization",
    async () => {

        const blueprint =
            await createStoredBlueprint();

        const result = createSuccessfulResult({

            optimizationReport: {

                enabled: true,

                attempted: true,

                attemptsUsed: 1,

                status: "rejected",

                selectedCandidate: "original"
            }
        });

        const harness = createHarness({
            result
        });

        const res = createResponse();

        await harness.generateBlueprint(

            createRequest(blueprint._id),

            res
        );

        const stored =
            await TestBlueprint.findById(
                blueprint._id
            ).lean();

        assert.equal(res.statusCode, 200);

        assert.equal(
            stored.status,
            "completed"
        );

        assert.equal(

            stored.optimizationReport.status,

            "rejected"
        );

        assert.deepEqual(

            stored.generatedLayout,

            result.generatedLayout
        );
    }
);


// ==========================================
// TEST 7 — GENERATION OWNERSHIP
// ==========================================

test(
    "7. Prevents generation of another user's blueprint",
    async () => {

        const blueprint =
            await createStoredBlueprint();

        const harness = createHarness();

        const res = createResponse();

        await harness.generateBlueprint(

            createRequest(

                blueprint._id,

                OTHER_USER_ID
            ),

            res
        );

        const stored =
            await TestBlueprint.findById(
                blueprint._id
            );

        assert.equal(res.statusCode, 404);

        assert.equal(
            stored.status,
            "draft"
        );

        assert.equal(
            harness.getGenerationCalls(),
            0
        );
    }
);


// ==========================================
// TEST 8 — RETRIEVAL OWNERSHIP
// ==========================================

test(
    "8. Prevents retrieval of another user's blueprint",
    async () => {

        const blueprint =
            await createStoredBlueprint();

        const harness = createHarness();

        const res = createResponse();

        await harness.getBlueprint(

            createRequest(

                blueprint._id,

                OTHER_USER_ID
            ),

            res
        );

        assert.equal(res.statusCode, 404);

        assert.equal(
            harness.getGenerationCalls(),
            0
        );
    }
);


// ==========================================
// TEST 9 — REAL ATOMIC CONCURRENCY
// ==========================================

test(
    "9. MongoDB atomic locking prevents duplicate generation",
    { timeout: 30000 },
    async () => {

        const blueprint =
            await createStoredBlueprint();

        let releaseReads;

        let readCount = 0;

        const readBarrier = new Promise(
            resolve => {
                releaseReads = resolve;
            }
        );


        // Both requests must read the draft
        // document before attempting the lock.
        const synchronizedModel = {

            db: connection,
            async findOne(filter) {

                const snapshot =
                    await TestBlueprint.findOne(
                        filter
                    );

                readCount++;

                if (readCount === 2) {

                    releaseReads();
                }

                await readBarrier;

                return snapshot;
            },

            findOneAndUpdate(...args) {

                // Actual MongoDB conditional update.
                // This operation is not mocked.

                return TestBlueprint.findOneAndUpdate(
                    ...args
                );
            }
        };

        let generationCalls = 0;

        const handlers = createGenerationHandlers({

            model: synchronizedModel,

            userModel: TestUser,

            generate: async () => {

                generationCalls++;

                return createSuccessfulResult();
            }
        });

        const firstResponse =
            createResponse();

        const secondResponse =
            createResponse();

        await Promise.all([

            handlers.generateBlueprint(

                createRequest(blueprint._id),

                firstResponse
            ),

            handlers.generateBlueprint(

                createRequest(blueprint._id),

                secondResponse
            )
        ]);

        const statuses = [

            firstResponse.statusCode,

            secondResponse.statusCode

        ].sort((a, b) => a - b);

        assert.deepEqual(
            statuses,
            [200, 409]
        );

        assert.equal(
            generationCalls,
            1
        );

        const stored =
            await TestBlueprint.findById(
                blueprint._id
            );

        assert.equal(
            stored.status,
            "completed"
        );

        assert.ok(stored.generatedLayout);
    }
);


// ==========================================
// TEST 10 — PROVIDER FAILURE
// ==========================================

test(
    "10. Persists retryable provider failure diagnostics",
    async () => {

        const blueprint =
            await createStoredBlueprint();

        const result =
            createFailedResult();

        const harness = createHarness({
            result
        });

        const res = createResponse();

        await harness.generateBlueprint(

            createRequest(blueprint._id),

            res
        );

        const stored =
            await TestBlueprint.findById(
                blueprint._id
            ).lean();

        assert.equal(res.statusCode, 503);

        assert.equal(
            res.body.retryable,
            true
        );

        assert.equal(
            stored.status,
            "failed"
        );

        assert.equal(
            stored.generatedLayout,
            null
        );

        assert.ok(stored.errorMessage);

        assert.deepEqual(

            stored.generationMetadata,

            result.metadata
        );

        assert.deepEqual(

            stored.generationAttempts,

            result.attempts
        );
    }
);


// ==========================================
// TEST 11 — FAILED GENERATION RETRY
// ==========================================

test(
    "11. Successfully retries a previously failed blueprint",
    async () => {

        const blueprint =
            await createStoredBlueprint();

        const failedHarness = createHarness({

            result: createFailedResult()
        });

        const firstResponse =
            createResponse();

        await failedHarness.generateBlueprint(

            createRequest(blueprint._id),

            firstResponse
        );

        assert.equal(
            firstResponse.statusCode,
            503
        );

        const failed =
            await TestBlueprint.findById(
                blueprint._id
            );

        assert.equal(
            failed.status,
            "failed"
        );

        const successfulHarness =
            createHarness();

        const secondResponse =
            createResponse();

        await successfulHarness.generateBlueprint(

            createRequest(blueprint._id),

            secondResponse
        );

        const stored =
            await TestBlueprint.findById(
                blueprint._id
            );

        assert.equal(
            secondResponse.statusCode,
            200
        );

        assert.equal(
            stored.status,
            "completed"
        );

        assert.equal(
            stored.errorMessage,
            null
        );

        assert.ok(stored.generatedLayout);
    }
);


// ==========================================
// TEST 12 — EXCEPTION RECOVERY
// ==========================================

test(
    "12. Releases the database generation lock after an unexpected exception",
    async () => {

        const blueprint =
            await createStoredBlueprint();

        const harness = createHarness({

            generateImplementation: async () => {

                const locked =
                    await TestBlueprint.findById(
                        blueprint._id
                    );

                assert.equal(
                    locked.status,
                    "generating"
                );

                throw new Error(
                    "Mock unexpected AI exception"
                );
            }
        });

        const res = createResponse();

        await harness.generateBlueprint(

            createRequest(blueprint._id),

            res
        );

        const stored =
            await TestBlueprint.findById(
                blueprint._id
            );

        assert.equal(res.statusCode, 500);

        assert.equal(
            stored.status,
            "failed"
        );

        assert.equal(
            stored.generatedLayout,
            null
        );

        assert.ok(stored.errorMessage);

        assert.equal(
            harness.getGenerationCalls(),
            1
        );
    }
);


// ==========================================
// TEST 13 — COMPLETED BLUEPRINT REUSE
// ==========================================

test(
    "13. Reuses the persisted completed layout without another AI call",
    async () => {

        const blueprint =
            await createStoredBlueprint();

        const harness = createHarness();

        const firstResponse =
            createResponse();

        await harness.generateBlueprint(

            createRequest(blueprint._id),

            firstResponse
        );

        const secondResponse =
            createResponse();

        await harness.generateBlueprint(

            createRequest(blueprint._id),

            secondResponse
        );

        assert.equal(
            firstResponse.statusCode,
            200
        );

        assert.equal(
            secondResponse.statusCode,
            200
        );

        assert.equal(

            firstResponse.body.reusedExistingLayout,

            false
        );

        assert.equal(

            secondResponse.body.reusedExistingLayout,

            true
        );

        assert.equal(
            harness.getGenerationCalls(),
            1
        );

        assert.deepEqual(

            firstResponse.body.blueprint.generatedLayout,

            secondResponse.body.blueprint.generatedLayout
        );
    }
);


// ==========================================
// TEST 14 — SAVED BLUEPRINT RETRIEVAL
// ==========================================

test(
    "14. Retrieves the saved layout and reports from MongoDB",
    async () => {

        const blueprint =
            await createStoredBlueprint();

        const harness = createHarness();

        const generationResponse =
            createResponse();

        await harness.generateBlueprint(

            createRequest(blueprint._id),

            generationResponse
        );

        assert.equal(
            generationResponse.statusCode,
            200
        );

        const retrievalResponse =
            createResponse();

        await harness.getBlueprint(

            createRequest(blueprint._id),

            retrievalResponse
        );

        assert.equal(
            retrievalResponse.statusCode,
            200
        );

        const retrieved =
            retrievalResponse.body.blueprint;

        assert.equal(
            retrieved.status,
            "completed"
        );

        assert.ok(retrieved.generatedLayout);

        assert.ok(retrieved.validationReport);

        assert.ok(retrieved.qualityReport);

        assert.ok(retrieved.optimizationReport);

        assert.ok(retrieved.generationMetadata);

        assert.equal(
            retrieved.generationAttempts.length,
            1
        );

        assert.equal(
            harness.getGenerationCalls(),
            1
        );
    }
);


// ==========================================
// TEST 15 — INVALID LAYOUT PROTECTION
// ==========================================

test(
    "15. Never persists an invalid layout as completed",
    async () => {

        const blueprint =
            await createStoredBlueprint();

        const result = createSuccessfulResult({

            validationReport: {

                isValid: false,

                status: "invalid",

                errors: [
                    "Mock overlapping rooms"
                ],

                warnings: []
            }
        });

        const harness = createHarness({
            result
        });

        const res = createResponse();

        await harness.generateBlueprint(

            createRequest(blueprint._id),

            res
        );

        const stored =
            await TestBlueprint.findById(
                blueprint._id
            );

        assert.equal(res.statusCode, 422);

        assert.equal(
            stored.status,
            "failed"
        );

        assert.equal(
            stored.generatedLayout,
            null
        );

        assert.equal(
            stored.validationReport.isValid,
            false
        );

        assert.ok(stored.errorMessage);
    }
);

// ==========================================
// ARCHITECTURAL DATABASE INTEGRATION
// ==========================================

const createArchitecturalDatabaseResult = () => {

    const result = createSuccessfulResult();

    result.generatedLayout.floors[0].spaces = [

        {
            id: "bedroom-1",

            spaceType: "bedroom",

            name: "Bedroom",

            boundary: [
                { x: 5, y: 7 },
                { x: 19, y: 7 },
                { x: 19, y: 19 },
                { x: 5, y: 19 }
            ],

            notes: ""
        }
    ];

    return result;
};


// ==========================================
// TEST 16 — ARCHITECTURAL REPORT PERSISTENCE
// ==========================================

test(
    "16. Persists real architectural geometry in MongoDB",

    async () => {

        const blueprint =
            await createStoredBlueprint();

        assert.equal(
            blueprint.architecturalReport,
            null
        );

        const result =
            createArchitecturalDatabaseResult();

        const harness = createHarness({
            result
        });

        const res = createResponse();

        await harness.generateBlueprint(
            createRequest(blueprint._id),
            res
        );

        assert.equal(res.statusCode, 200);

        const stored =
            await TestBlueprint.findById(
                blueprint._id
            ).lean();

        assert.equal(
            stored.status,
            "completed"
        );

        assert.ok(
            stored.architecturalReport
        );

        const report =
            stored.architecturalReport;

        assert.equal(
            report.isSuccessful,
            true,
            JSON.stringify(report.errors)
        );

        assert.equal(
            report.isRenderable,
            true
        );

        assert.equal(
            report.schemaVersion,
            "1.0"
        );

        assert.equal(
            report.isStructurallyVerified,
            false
        );

        assert.equal(
            report.isBuildingCodeVerified,
            false
        );

        assert.equal(
            report.blueprint.floors.length,
            1
        );

        const floor =
            report.blueprint.floors[0];

        assert.ok(
            floor.walls.length > 0
        );

        assert.ok(
            floor.spaces.length > 0
        );

        assert.ok(
            floor.openings.length > 0
        );

        assert.ok(
            floor.wallRegions.length > 0
        );

        assert.deepEqual(
            stored.generatedLayout,
            result.generatedLayout
        );

        assert.deepEqual(
            report,
            res.body.blueprint.architecturalReport
        );

        assert.equal(
            harness.getGenerationCalls(),
            1
        );
    }
);


// ==========================================
// TEST 17 — ARCHITECTURAL GEOMETRY RETRIEVAL
// ==========================================

test(
    "17. Retrieves persisted architectural geometry without regeneration",

    async () => {

        const blueprint =
            await createStoredBlueprint();

        const harness = createHarness({

            result:
                createArchitecturalDatabaseResult()
        });

        const generationResponse =
            createResponse();

        await harness.generateBlueprint(

            createRequest(blueprint._id),

            generationResponse
        );

        assert.equal(
            generationResponse.statusCode,
            200
        );

        const stored =
            await TestBlueprint.findById(
                blueprint._id
            ).lean();

        assert.ok(
            stored.architecturalReport
        );

        assert.equal(
            stored.architecturalReport.isRenderable,
            true
        );

        let generationCalls = 0;

        let architecturalCalls = 0;

        const retrievalHandlers =
            createGenerationHandlers({

                model: TestBlueprint,

                generate: async () => {

                    generationCalls++;

                    throw new Error(
                        "Retrieval must not call AI."
                    );
                },

                generateArchitecture: async () => {

                    architecturalCalls++;

                    throw new Error(
                        "Retrieval must not regenerate architecture."
                    );
                }
            });

        const retrievalResponse =
            createResponse();

        await retrievalHandlers.getBlueprint(

            createRequest(blueprint._id),

            retrievalResponse
        );

        assert.equal(
            retrievalResponse.statusCode,
            200
        );

        assert.deepEqual(

            retrievalResponse.body.blueprint
                .architecturalReport,

            stored.architecturalReport
        );

        assert.equal(
            generationCalls,
            0
        );

        assert.equal(
            architecturalCalls,
            0
        );

        const afterRetrieval =
            await TestBlueprint.findById(
                blueprint._id
            ).lean();

        assert.deepEqual(

            afterRetrieval.updatedAt,

            stored.updatedAt
        );
    }
);


// ==========================================
// TEST 18 — LEGACY BLUEPRINT BACKFILL
// ==========================================

test(
    "18. Backfills older MongoDB blueprints without another AI call",

    async () => {

        const result =
            createArchitecturalDatabaseResult();

        const blueprint =
            await createStoredBlueprint({

                status: "completed",

                generatedLayout:
                    result.generatedLayout,

                validationReport:
                    result.validationReport,

                qualityReport:
                    result.qualityReport,

                optimizationReport:
                    result.optimizationReport,

                generationMetadata:
                    result.metadata,

                generationAttempts:
                    result.attempts
            });


        // Simulate an older database document created
        // before architecturalReport was introduced.

        await TestBlueprint.collection.updateOne(

            {
                _id: blueprint._id
            },

            {
                $unset: {
                    architecturalReport: ""
                }
            }
        );

        const legacyDocument =
            await TestBlueprint.collection.findOne({

                _id: blueprint._id
            });

        assert.equal(

            Object.hasOwn(
                legacyDocument,
                "architecturalReport"
            ),

            false
        );

        const harness = createHarness({

            generateImplementation: async () => {

                throw new Error(
                    "Legacy backfill must not call AI."
                );
            }
        });

        const res = createResponse();

        await harness.generateBlueprint(

            createRequest(blueprint._id),

            res
        );

        assert.equal(
            res.statusCode,
            200
        );

        assert.equal(
            res.body.reusedExistingLayout,
            true
        );

        assert.equal(
            harness.getGenerationCalls(),
            0
        );

        const stored =
            await TestBlueprint.findById(
                blueprint._id
            ).lean();

        assert.equal(
            stored.status,
            "completed"
        );

        assert.ok(
            stored.architecturalReport
        );

        assert.equal(
            stored.architecturalReport.isSuccessful,
            true
        );

        assert.equal(
            stored.architecturalReport.isRenderable,
            true
        );

        assert.deepEqual(

            stored.generatedLayout,

            result.generatedLayout
        );

        assert.deepEqual(

            stored.generationMetadata,

            result.metadata
        );

        assert.deepEqual(

            stored.generationAttempts,

            result.attempts
        );


        // Subsequent requests must reuse the report.

        let architecturalCalls = 0;

        const reuseHandlers =
            createGenerationHandlers({

                model: TestBlueprint,

                generate: async () => {

                    throw new Error(
                        "Reuse must not call AI."
                    );
                },

                generateArchitecture: async () => {

                    architecturalCalls++;

                    throw new Error(
                        "Reuse must not regenerate architecture."
                    );
                }
            });

        const secondResponse =
            createResponse();

        await reuseHandlers.generateBlueprint(

            createRequest(blueprint._id),

            secondResponse
        );

        assert.equal(
            secondResponse.statusCode,
            200
        );

        assert.equal(
            secondResponse.body.reusedExistingLayout,
            true
        );

        assert.equal(
            architecturalCalls,
            0
        );

        assert.deepEqual(

            secondResponse.body.blueprint
                .architecturalReport,

            stored.architecturalReport
        );
    }
);


// ==========================================
// TEST 19 — ARCHITECTURAL FAILURE RECOVERY
// ==========================================


test(
    "19. Preserves valid MongoDB layouts and refunds credits when architectural processing fails",

    async () => {

        const blueprint =
            await createStoredBlueprint();

        const result =
            createArchitecturalDatabaseResult();

        let generationCalls = 0;

        let architecturalCalls = 0;

        const handlers =
            createGenerationHandlers({

                model: TestBlueprint,

                userModel: TestUser,

                generate: async () => {

                    generationCalls++;

                    return structuredClone(result);

                },

                generateArchitecture: async () => {

                    architecturalCalls++;

                    throw new Error(
                        "Mock architectural processing failure"
                    );

                }

            });

        const res = createResponse();

        await handlers.generateBlueprint(

            createRequest(blueprint._id),

            res

        );

        assert.equal(res.statusCode, 500);

        const stored =
            await TestBlueprint.findById(
                blueprint._id
            ).lean();

        const storedUser =
            await TestUser.findById(
                USER_ID
            ).lean();

        assert.equal(stored.status, "failed");

        assert.equal(stored.creditStatus, "refunded");

        assert.equal(stored.creditsCharged, 0);

        assert.equal(stored.creditReservedAt, null);

        assert.equal(stored.is3DUnlocked, false);

        assert.equal(storedUser.credits, 25);

        assert.equal(res.body.creditsRefunded, 3);

        assert.ok(stored.errorMessage);

        assert.deepEqual(

            stored.generatedLayout,

            result.generatedLayout

        );

        assert.deepEqual(

            stored.validationReport,

            result.validationReport

        );

        assert.deepEqual(

            stored.generationMetadata,

            result.metadata

        );

        assert.ok(stored.architecturalReport);

        assert.equal(
            stored.architecturalReport.isSuccessful,
            false
        );

        assert.equal(
            stored.architecturalReport.status,
            "architectural_blueprint_failed"
        );

        assert.equal(
            stored.architecturalReport.isRenderable,
            false
        );

        assert.equal(
            stored.architecturalReport.isReadyForBlueprint,
            false
        );

        assert.equal(
            stored.architecturalReport.blueprint,
            null
        );

        assert.ok(
            stored.architecturalReport.errors.length > 0
        );

        assert.equal(generationCalls, 1);

        assert.equal(architecturalCalls, 1);

    }
);


// ==========================================
// DATABASE CREDIT INTEGRATION TESTS
// ==========================================

test(
    "20. Deducts exactly three credits after successful generation",

    async () => {

        const blueprint =
            await createStoredBlueprint();

        const harness = createHarness();

        const res = createResponse();

        await harness.generateBlueprint(
            createRequest(blueprint._id),
            res
        );

        const stored =
            await TestBlueprint.findById(
                blueprint._id
            ).lean();

        const user =
            await TestUser.findById(USER_ID).lean();

        assert.equal(res.statusCode, 200);

        assert.equal(user.credits, 22);

        assert.equal(stored.status, "completed");

        assert.equal(stored.creditStatus, "charged");

        assert.equal(stored.creditsCharged, 3);

        assert.equal(stored.creditReservedAt, null);

        assert.equal(stored.is3DUnlocked, false);

        assert.equal(res.body.creditsDeducted, 3);

        assert.equal(harness.getGenerationCalls(), 1);

    }
);


test(
    "21. Rejects insufficient credits without calling AI",

    async () => {

        await TestUser.updateOne(
            { _id: USER_ID },
            { $set: { credits: 2 } }
        );

        const blueprint =
            await createStoredBlueprint();

        const harness = createHarness();

        const res = createResponse();

        await harness.generateBlueprint(
            createRequest(blueprint._id),
            res
        );

        const stored =
            await TestBlueprint.findById(
                blueprint._id
            ).lean();

        const user =
            await TestUser.findById(USER_ID).lean();

        assert.equal(res.statusCode, 402);

        assert.equal(user.credits, 2);

        assert.equal(stored.status, "draft");

        assert.equal(stored.creditStatus, "none");

        assert.equal(stored.creditsCharged, 0);

        assert.equal(stored.creditReservedAt, null);

        assert.equal(harness.getGenerationCalls(), 0);

    }
);


test(
    "22. Restores the actual user balance after provider failure",

    async () => {

        const blueprint =
            await createStoredBlueprint();

        const harness = createHarness({

            result: createFailedResult()

        });

        const res = createResponse();

        await harness.generateBlueprint(
            createRequest(blueprint._id),
            res
        );

        const stored =
            await TestBlueprint.findById(
                blueprint._id
            ).lean();

        const user =
            await TestUser.findById(USER_ID).lean();

        assert.equal(res.statusCode, 503);

        assert.equal(user.credits, 25);

        assert.equal(stored.status, "failed");

        assert.equal(stored.creditStatus, "refunded");

        assert.equal(stored.creditsCharged, 0);

        assert.equal(stored.creditReservedAt, null);

        assert.equal(res.body.creditsRefunded, 3);

        assert.equal(harness.getGenerationCalls(), 1);

    }
);


test(
    "23. Never deducts credits twice for a completed blueprint",

    async () => {

        const blueprint =
            await createStoredBlueprint();

        const harness = createHarness();

        const firstResponse = createResponse();

        const secondResponse = createResponse();

        await harness.generateBlueprint(
            createRequest(blueprint._id),
            firstResponse
        );

        await harness.generateBlueprint(
            createRequest(blueprint._id),
            secondResponse
        );

        const user =
            await TestUser.findById(USER_ID).lean();

        const stored =
            await TestBlueprint.findById(
                blueprint._id
            ).lean();

        assert.equal(firstResponse.statusCode, 200);

        assert.equal(secondResponse.statusCode, 200);

        assert.equal(firstResponse.body.creditsDeducted, 3);

        assert.equal(secondResponse.body.creditsDeducted, 0);

        assert.equal(
            secondResponse.body.reusedExistingLayout,
            true
        );

        assert.equal(user.credits, 22);

        assert.equal(stored.creditsCharged, 3);

        assert.equal(harness.getGenerationCalls(), 1);

    }
);


test(
    "24. Concurrent generation requests deduct credits only once",

    { timeout: 30000 },

    async () => {

        const blueprint =
            await createStoredBlueprint();

        let releaseGeneration;

        let signalStarted;

        const generationGate = new Promise(
            resolve => {
                releaseGeneration = resolve;
            }
        );

        const generationStarted = new Promise(
            resolve => {
                signalStarted = resolve;
            }
        );

        const harness = createHarness({

            generateImplementation: async () => {

                signalStarted();

                await generationGate;

                return createSuccessfulResult();

            }

        });

        const firstResponse = createResponse();

        const secondResponse = createResponse();

        const firstRequest =
            harness.generateBlueprint(
                createRequest(blueprint._id),
                firstResponse
            );

        try {

            await Promise.race([
                generationStarted,
                firstRequest.then(() => {
                    throw new Error(
                        "First request finished before generation started"
                    );
                })
            ]);

            await harness.generateBlueprint(
                createRequest(blueprint._id),
                secondResponse
            );

            assert.equal(secondResponse.statusCode, 409);

            const reservedUser =
                await TestUser.findById(USER_ID).lean();

            assert.equal(reservedUser.credits, 22);

        } finally {

            releaseGeneration();

            await firstRequest;

        }

        const user =
            await TestUser.findById(USER_ID).lean();

        const stored =
            await TestBlueprint.findById(
                blueprint._id
            ).lean();

        assert.equal(firstResponse.statusCode, 200);

        assert.equal(user.credits, 22);

        assert.equal(stored.status, "completed");

        assert.equal(stored.creditStatus, "charged");

        assert.equal(stored.creditsCharged, 3);

        assert.equal(harness.getGenerationCalls(), 1);

    }
);
