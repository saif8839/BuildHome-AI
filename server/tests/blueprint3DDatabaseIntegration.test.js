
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
import User from "../models/userModel.js";

import {
    createGenerationHandlers
} from "../controllers/blueprintController.js";

import {
    BLUEPRINT_CREDIT_COST,
    VISUALIZATION_CREDIT_COST
} from "../services/blueprintCreditService.js";

dotenv.config();

dns.setServers([
    "8.8.8.8",
    "8.8.4.4"
]);


// ==========================================
// ISOLATED DATABASE CONFIGURATION
// ==========================================

const TEST_DATABASE_NAME =
    `buildhome_test_${randomUUID()
        .replace(/-/g, "")
        .slice(0, 20)}`;

const USER_ID =
    new mongoose.Types.ObjectId();

const OTHER_USER_ID =
    new mongoose.Types.ObjectId();

const TOTAL_CREDIT_COST =
    BLUEPRINT_CREDIT_COST +
    VISUALIZATION_CREDIT_COST;

let connection = null;

let TestBlueprint = null;

let TestUser = null;

let isolationVerified = false;


// ==========================================
// DATABASE SAFETY GUARD
// ==========================================

const verifyIsolation = () => {

    assert.ok(connection);

    assert.equal(
        connection.readyState,
        1
    );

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

    TestBlueprint = connection.model(
        "Blueprint",
        Blueprint.schema.clone()
    );

    TestUser = connection.model(
        "User",
        User.schema.clone()
    );

    await TestBlueprint.createCollection();

    await TestUser.createCollection();

    await TestBlueprint.createIndexes();

    await TestUser.createIndexes();

    console.log(
        "Isolated 3D integration database:",
        TEST_DATABASE_NAME
    );

});


// ==========================================
// RESET TEST COLLECTIONS
// ==========================================

beforeEach(async () => {

    verifyIsolation();

    assert.equal(
        TestBlueprint.db,
        connection
    );

    assert.equal(
        TestUser.db,
        connection
    );

    await TestBlueprint.deleteMany({});

    await TestUser.deleteMany({});

    await TestUser.create([
        {
            _id: USER_ID,

            name: "3D Blueprint Test User",

            email: "3d-test@example.com",

            password: "test-only-password",

            phone: "9000000001",

            role: "user",

            isActive: true,

            credits: 25
        },
        {
            _id: OTHER_USER_ID,

            name: "Other Test User",

            email: "other-3d-test@example.com",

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
                "Temporary 3D integration database removed."
            );

        }

    } finally {

        await connection.close();

        console.log(
            "3D integration database connection closed."
        );

    }

});


// ==========================================
// BLUEPRINT FIXTURE
// ==========================================

const createStoredBlueprint = async (
    overrides = {}
) => {

    verifyIsolation();

    return TestBlueprint.create({

        user: USER_ID,

        title: "3D Integration Blueprint",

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

};


// ==========================================
// SUCCESSFUL AI GENERATION FIXTURE
// ==========================================

const createSuccessfulResult = () => ({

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

    failure: null

});


// ==========================================
// MOCK EXPRESS REQUEST
// ==========================================

const createRequest = (
    blueprintId,
    userId = USER_ID
) => ({

    user: {

        _id: userId,

        isActive: true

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

const createHarness = () => {

    let generationCalls = 0;

    const handlers = createGenerationHandlers({

        model: TestBlueprint,

        userModel: TestUser,

        // Only AI generation is mocked.
        // Architectural processing and credit
        // services use their production defaults.

        generate: async () => {

            generationCalls++;

            return createSuccessfulResult();

        }

    });

    assert.equal(
        typeof handlers.unlock3DVisualization,
        "function"
    );

    return {

        ...handlers,

        getGenerationCalls() {

            return generationCalls;

        }

    };

};


// ==========================================
// DATABASE HELPERS
// ==========================================

const getBalance = async (
    userId = USER_ID
) => {

    verifyIsolation();

    const user = await TestUser.findById(
        userId
    );

    assert.ok(user);

    return user.credits;

};


const setBalance = async (
    credits,
    userId = USER_ID
) => {

    verifyIsolation();

    const result = await TestUser.updateOne(
        {
            _id: userId
        },
        {
            $set: {
                credits
            }
        }
    );

    assert.equal(
        result.matchedCount,
        1
    );

};


const getStoredBlueprint = async (id) => {

    verifyIsolation();

    const blueprint = await TestBlueprint
        .findById(id)
        .lean();

    assert.ok(blueprint);

    return blueprint;

};


// ==========================================
// CONTROLLER INVOCATION HELPERS
// ==========================================

const generate2D = async (
    harness,
    blueprintId
) => {

    const res = createResponse();

    await harness.generateBlueprint(

        createRequest(blueprintId),

        res

    );

    assert.equal(
        res.statusCode,
        200,
        JSON.stringify(res.body)
    );

    assert.equal(
        res.body.creditsDeducted,
        BLUEPRINT_CREDIT_COST
    );

    assert.equal(
        res.body.blueprint.status,
        "completed"
    );

    assert.equal(
        res.body.blueprint.creditStatus,
        "charged"
    );

    assert.equal(
        res.body.blueprint.creditsCharged,
        BLUEPRINT_CREDIT_COST
    );

    assert.equal(
        res.body.blueprint.is3DUnlocked,
        false
    );

    assert.equal(
        res.body.blueprint.architecturalReport
            .isReadyForBlueprint,
        true
    );

    assert.ok(
        res.body.blueprint.architecturalReport
            .blueprint.floors.length > 0
    );

    return res;

};


const unlock3D = async (
    harness,
    blueprintId,
    userId = USER_ID
) => {

    const res = createResponse();

    await harness.unlock3DVisualization(

        createRequest(
            blueprintId,
            userId
        ),

        res

    );

    return res;

};


const retrieveBlueprint = async (
    harness,
    blueprintId,
    userId = USER_ID
) => {

    const res = createResponse();

    await harness.getBlueprint(

        createRequest(
            blueprintId,
            userId
        ),

        res

    );

    return res;

};


// ==========================================
// TEST 1 — COMPLETE 2D TO 3D WORKFLOW
// ==========================================

test(
    "1. Generates 2D and unlocks 3D for exactly five credits",

    async () => {

        const blueprint =
            await createStoredBlueprint();

        const harness = createHarness();

        assert.equal(
            await getBalance(),
            25
        );

        await generate2D(
            harness,
            blueprint._id
        );

        assert.equal(
            await getBalance(),
            22
        );

        const beforeUnlock =
            await getStoredBlueprint(
                blueprint._id
            );

        const res = await unlock3D(
            harness,
            blueprint._id
        );

        assert.equal(
            res.statusCode,
            200,
            JSON.stringify(res.body)
        );

        assert.equal(
            res.body.creditsDeducted,
            VISUALIZATION_CREDIT_COST
        );

        assert.equal(
            res.body.alreadyUnlocked,
            false
        );

        assert.equal(
            res.body.is3DUnlocked,
            true
        );

        assert.equal(
            res.body.creditsCharged,
            TOTAL_CREDIT_COST
        );

        assert.equal(
            res.body.remainingCredits,
            20
        );

        assert.equal(
            await getBalance(),
            20
        );

        const stored =
            await getStoredBlueprint(
                blueprint._id
            );

        assert.equal(
            stored.status,
            "completed"
        );

        assert.equal(
            stored.creditStatus,
            "charged"
        );

        assert.equal(
            stored.creditsCharged,
            5
        );

        assert.equal(
            stored.creditReservedAt,
            null
        );

        assert.equal(
            stored.is3DUnlocked,
            true
        );

        assert.deepEqual(
            stored.generatedLayout,
            beforeUnlock.generatedLayout
        );

        assert.deepEqual(
            stored.architecturalReport,
            beforeUnlock.architecturalReport
        );

        assert.equal(
            harness.getGenerationCalls(),
            1
        );

    }
);


// ==========================================
// TEST 2 — REPEATED UNLOCK
// ==========================================

test(
    "2. Repeated 3D unlock requests never deduct additional credits",

    async () => {

        // Exactly enough credits for both features.

        await setBalance(5);

        const blueprint =
            await createStoredBlueprint();

        const harness = createHarness();

        await generate2D(
            harness,
            blueprint._id
        );

        assert.equal(
            await getBalance(),
            2
        );

        const first = await unlock3D(
            harness,
            blueprint._id
        );

        assert.equal(first.statusCode, 200);

        assert.equal(
            first.body.creditsDeducted,
            2
        );

        assert.equal(
            first.body.alreadyUnlocked,
            false
        );

        assert.equal(
            await getBalance(),
            0
        );

        const second = await unlock3D(
            harness,
            blueprint._id
        );

        const third = await unlock3D(
            harness,
            blueprint._id
        );

        for (const response of [second, third]) {

            assert.equal(
                response.statusCode,
                200
            );

            assert.equal(
                response.body.creditsDeducted,
                0
            );

            assert.equal(
                response.body.alreadyUnlocked,
                true
            );

            assert.equal(
                response.body.is3DUnlocked,
                true
            );

            assert.equal(
                response.body.creditsCharged,
                5
            );

            assert.equal(
                response.body.remainingCredits,
                0
            );

        }

        assert.equal(
            await getBalance(),
            0
        );

        const stored =
            await getStoredBlueprint(
                blueprint._id
            );

        assert.equal(
            stored.is3DUnlocked,
            true
        );

        assert.equal(
            stored.creditsCharged,
            5
        );

        assert.equal(
            harness.getGenerationCalls(),
            1
        );

    }
);


// ==========================================
// TEST 3 — INSUFFICIENT CREDITS
// ==========================================

test(
    "3. Insufficient 3D credits leave the database unchanged",

    async () => {

        await setBalance(4);

        const blueprint =
            await createStoredBlueprint();

        const harness = createHarness();

        await generate2D(
            harness,
            blueprint._id
        );

        assert.equal(
            await getBalance(),
            1
        );

        const beforeUnlock =
            await getStoredBlueprint(
                blueprint._id
            );

        const res = await unlock3D(
            harness,
            blueprint._id
        );

        assert.equal(
            res.statusCode,
            402
        );

        assert.ok(
            res.body.message
        );

        const afterUnlock =
            await getStoredBlueprint(
                blueprint._id
            );

        assert.deepEqual(
            afterUnlock,
            beforeUnlock
        );

        assert.equal(
            afterUnlock.is3DUnlocked,
            false
        );

        assert.equal(
            afterUnlock.creditsCharged,
            3
        );

        assert.equal(
            await getBalance(),
            1
        );

        assert.equal(
            harness.getGenerationCalls(),
            1
        );

    }
);


// ==========================================
// TEST 4 — OWNERSHIP PROTECTION
// ==========================================

test(
    "4. Another user cannot unlock an owned blueprint",

    async () => {

        const blueprint =
            await createStoredBlueprint();

        const harness = createHarness();

        await generate2D(
            harness,
            blueprint._id
        );

        const beforeUnlock =
            await getStoredBlueprint(
                blueprint._id
            );

        const res = await unlock3D(
            harness,
            blueprint._id,
            OTHER_USER_ID
        );

        assert.equal(
            res.statusCode,
            404
        );

        assert.equal(
            await getBalance(USER_ID),
            22
        );

        assert.equal(
            await getBalance(OTHER_USER_ID),
            25
        );

        const stored =
            await getStoredBlueprint(
                blueprint._id
            );

        assert.deepEqual(
            stored,
            beforeUnlock
        );

        assert.equal(
            stored.is3DUnlocked,
            false
        );

        assert.equal(
            stored.creditsCharged,
            3
        );

        assert.equal(
            harness.getGenerationCalls(),
            1
        );

    }
);


// ==========================================
// TEST 5 — CONCURRENT UNLOCK REQUESTS
// ==========================================

test(
    "5. Concurrent 3D requests deduct credits only once",

    {
        timeout: 60000
    },

    async () => {

        const blueprint =
            await createStoredBlueprint();

        const harness = createHarness();

        await generate2D(
            harness,
            blueprint._id
        );

        assert.equal(
            await getBalance(),
            22
        );

        const responses = await Promise.all([

            unlock3D(
                harness,
                blueprint._id
            ),

            unlock3D(
                harness,
                blueprint._id
            )

        ]);

        for (const response of responses) {

            assert.equal(
                response.statusCode,
                200,
                JSON.stringify(response.body)
            );

            assert.equal(
                response.body.is3DUnlocked,
                true
            );

            assert.equal(
                response.body.creditsCharged,
                5
            );

            assert.equal(
                response.body.remainingCredits,
                20
            );

        }

        const deductions = responses
            .map(
                response =>
                    response.body.creditsDeducted
            )
            .sort(
                (a, b) => a - b
            );

        assert.deepEqual(
            deductions,
            [0, 2]
        );

        const newlyUnlocked = responses.filter(
            response =>
                response.body.alreadyUnlocked === false
        );

        const alreadyUnlocked = responses.filter(
            response =>
                response.body.alreadyUnlocked === true
        );

        assert.equal(
            newlyUnlocked.length,
            1
        );

        assert.equal(
            alreadyUnlocked.length,
            1
        );

        assert.equal(
            await getBalance(),
            20
        );

        const stored =
            await getStoredBlueprint(
                blueprint._id
            );

        assert.equal(
            stored.is3DUnlocked,
            true
        );

        assert.equal(
            stored.creditsCharged,
            5
        );

        assert.equal(
            stored.creditStatus,
            "charged"
        );

        assert.equal(
            harness.getGenerationCalls(),
            1
        );

    }
);


// ==========================================
// TEST 6 — PERSISTENT 3D ACCESS
// ==========================================

test(
    "6. Retrieved blueprint retains its saved 3D unlock status",

    async () => {

        const blueprint =
            await createStoredBlueprint();

        const harness = createHarness();

        await generate2D(
            harness,
            blueprint._id
        );

        const unlockResponse =
            await unlock3D(
                harness,
                blueprint._id
            );

        assert.equal(
            unlockResponse.statusCode,
            200
        );

        // Use a fresh controller instance to verify
        // access is persisted rather than cached.

        const freshHarness = createHarness();

        const retrieval =
            await retrieveBlueprint(
                freshHarness,
                blueprint._id
            );

        assert.equal(
            retrieval.statusCode,
            200
        );

        const retrieved =
            retrieval.body.blueprint;

        assert.equal(
            retrieved.status,
            "completed"
        );

        assert.equal(
            retrieved.is3DUnlocked,
            true
        );

        assert.equal(
            retrieved.creditsCharged,
            5
        );

        assert.equal(
            retrieved.creditStatus,
            "charged"
        );

        assert.equal(
            retrieved.architecturalReport
                .isReadyForBlueprint,
            true
        );

        assert.ok(
            retrieved.architecturalReport
                .blueprint.floors.length > 0
        );

        assert.equal(
            await getBalance(),
            20
        );

        assert.equal(
            freshHarness.getGenerationCalls(),
            0
        );

        const unauthorized =
            await retrieveBlueprint(
                freshHarness,
                blueprint._id,
                OTHER_USER_ID
            );

        assert.equal(
            unauthorized.statusCode,
            404
        );

    }
);


// ==========================================
// TEST 7 — NO ADDITIONAL GENERATION
// ==========================================

test(
    "7. Unlocking 3D preserves all existing generation and architectural data",

    async () => {

        const blueprint =
            await createStoredBlueprint();

        const harness = createHarness();

        await generate2D(
            harness,
            blueprint._id
        );

        const beforeUnlock =
            await getStoredBlueprint(
                blueprint._id
            );

        // Create another controller whose generation
        // functions must never be invoked during unlock.

        let unexpectedGenerationCalls = 0;

        let unexpectedArchitectureCalls = 0;

        const unlockHarness =
            createGenerationHandlers({

                model: TestBlueprint,

                userModel: TestUser,

                generate: async () => {

                    unexpectedGenerationCalls++;

                    throw new Error(
                        "3D unlock must not call AI."
                    );

                },

                generateArchitecture: async () => {

                    unexpectedArchitectureCalls++;

                    throw new Error(
                        "3D unlock must not regenerate architecture."
                    );

                }

            });

        const res = await unlock3D(
            unlockHarness,
            blueprint._id
        );

        assert.equal(
            res.statusCode,
            200,
            JSON.stringify(res.body)
        );

        const afterUnlock =
            await getStoredBlueprint(
                blueprint._id
            );

        const preservedFields = [

            "generatedLayout",

            "validationReport",

            "qualityReport",

            "optimizationReport",

            "architecturalReport",

            "generationMetadata",

            "generationAttempts"

        ];

        for (const field of preservedFields) {

            assert.deepEqual(
                afterUnlock[field],
                beforeUnlock[field],
                `${field} must remain unchanged.`
            );

        }

        assert.equal(
            unexpectedGenerationCalls,
            0
        );

        assert.equal(
            unexpectedArchitectureCalls,
            0
        );

        assert.equal(
            harness.getGenerationCalls(),
            1
        );

        assert.equal(
            await getBalance(),
            20
        );

        assert.equal(
            afterUnlock.is3DUnlocked,
            true
        );

    }
);


// ==========================================
// TEST 8 — INCOMPLETE BLUEPRINT PROTECTION
// ==========================================

test(
    "8. Incomplete blueprints cannot unlock 3D visualization",

    async () => {

        const harness = createHarness();

        const statuses = [

            "draft",

            "queued",

            "generating",

            "validating",

            "failed"

        ];

        for (const status of statuses) {

            const blueprint =
                await createStoredBlueprint({

                    status

                });

            const beforeUnlock =
                await getStoredBlueprint(
                    blueprint._id
                );

            const res = await unlock3D(
                harness,
                blueprint._id
            );

            assert.equal(
                res.statusCode,
                409,
                `Unexpected response for status: ${status}`
            );

            const afterUnlock =
                await getStoredBlueprint(
                    blueprint._id
                );

            assert.deepEqual(
                afterUnlock,
                beforeUnlock
            );

            assert.equal(
                afterUnlock.status,
                status
            );

            assert.equal(
                afterUnlock.is3DUnlocked,
                false
            );

            assert.equal(
                afterUnlock.creditsCharged,
                0
            );

            assert.equal(
                await getBalance(),
                25
            );

        }

        assert.equal(
            harness.getGenerationCalls(),
            0
        );

    }
);
