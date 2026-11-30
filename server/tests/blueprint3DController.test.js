
import test from "node:test";

import assert from "node:assert/strict";

import {
    createGenerationHandlers
} from "../controllers/blueprintController.js";


// ==========================================
// TEST CONSTANTS
// ==========================================

const USER_ID = "507f1f77bcf86cd799439011";

const BLUEPRINT_ID = "507f1f77bcf86cd799439012";

const OTHER_USER_ID = "507f1f77bcf86cd799439013";


// ==========================================
// MOCK REQUEST
// ==========================================

const createRequest = ({

    userId = USER_ID,

    blueprintId = BLUEPRINT_ID,

    isActive = true,

    body = {}

} = {}) => ({

    user: userId

        ? {
            _id: userId,
            isActive
        }

        : undefined,

    params: {
        id: blueprintId
    },

    body

});


// ==========================================
// MOCK RESPONSE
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
// UNLOCKED BLUEPRINT FIXTURE
// ==========================================

const createUnlockedBlueprint = () => ({

    _id: BLUEPRINT_ID,

    user: USER_ID,

    title: "Test 3D Blueprint",

    buildingType: "residential",

    status: "completed",

    creditStatus: "charged",

    creditsCharged: 5,

    creditReservedAt: null,

    is3DUnlocked: true,

    generatedLayout: {

        schemaVersion: "1.0",

        unit: "ft",

        floors: [
            {
                floorIndex: 0,
                floorHeight: 10,
                spaces: []
            }
        ]

    },

    validationReport: {

        isValid: true,

        status: "valid",

        errors: [],

        warnings: []

    },

    architecturalReport: {

        isSuccessful: true,

        isRenderable: true,

        isReadyForBlueprint: true,

        status: "architectural_blueprint_ready",

        schemaVersion: "1.0",

        blueprint: {

            unit: "ft",

            floors: [
                {
                    floorIndex: 0,
                    walls: [],
                    spaces: [],
                    openings: []
                }
            ]

        }

    }

});


// ==========================================
// SUCCESSFUL UNLOCK RESULT
// ==========================================

const createUnlockResult = (
    overrides = {}
) => ({

    is3DUnlocked: true,

    alreadyUnlocked: false,

    creditsDeducted: 2,

    creditsCharged: 5,

    remainingCredits: 20,

    blueprint: createUnlockedBlueprint(),

    ...overrides

});


// ==========================================
// MOCK SERVICE ERROR
// ==========================================

const createServiceError = (
    message,
    statusCode
) => {

    const error = new Error(message);

    error.statusCode = statusCode;

    return error;

};


// ==========================================
// TEST HARNESS
// ==========================================

const createHarness = ({

    unlockImplementation,

    result = createUnlockResult()

} = {}) => {

    const calls = {

        unlock: [],

        generate: [],

        generateArchitecture: [],

        reserve: [],

        finalize: [],

        refund: [],

        database: []

    };


    // ======================================
    // BLOCK REAL DATABASE ACCESS
    // ======================================

    const unexpectedDatabaseCall = async (...args) => {

        calls.database.push(args);

        throw new Error(
            "Unexpected database access during controller test."
        );

    };

    const model = {

        findOne: unexpectedDatabaseCall,

        findOneAndUpdate: unexpectedDatabaseCall,

        findById: unexpectedDatabaseCall,

        updateOne: unexpectedDatabaseCall,

        create: unexpectedDatabaseCall

    };

    const userModel = {

        findOne: unexpectedDatabaseCall,

        findOneAndUpdate: unexpectedDatabaseCall,

        findById: unexpectedDatabaseCall,

        updateOne: unexpectedDatabaseCall

    };


    // ======================================
    // MOCK 3D UNLOCK SERVICE
    // ======================================

    const unlock3D = async args => {

        calls.unlock.push(args);

        if (unlockImplementation) {

            return unlockImplementation(args);

        }

        return structuredClone(result);

    };


    // ======================================
    // BLOCK UNEXPECTED GENERATION AND
    // INDEPENDENT CREDIT OPERATIONS
    // ======================================

    const blockOperation = operation => async (...args) => {

        calls[operation].push(args);

        throw new Error(
            `Unexpected operation: ${operation}`
        );

    };


    // ======================================
    // INITIALIZE CONTROLLER
    // ======================================

    const handlers = createGenerationHandlers({

        model,

        userModel,

        unlock3D,

        generate:
            blockOperation("generate"),

        generateArchitecture:
            blockOperation("generateArchitecture"),

        reserveCredits:
            blockOperation("reserve"),

        finalizeCredits:
            blockOperation("finalize"),

        refundCredits:
            blockOperation("refund")

    });

    return {

        ...handlers,

        model,

        userModel,

        calls

    };

};


// ==========================================
// VERIFY NO UNEXPECTED SIDE EFFECTS
// ==========================================

const assertNoSideEffects = harness => {

    assert.equal(
        harness.calls.generate.length,
        0
    );

    assert.equal(
        harness.calls.generateArchitecture.length,
        0
    );

    assert.equal(
        harness.calls.reserve.length,
        0
    );

    assert.equal(
        harness.calls.finalize.length,
        0
    );

    assert.equal(
        harness.calls.refund.length,
        0
    );

    assert.equal(
        harness.calls.database.length,
        0
    );

};


// ==========================================
// TEST 49: SUCCESSFUL 3D UNLOCK
// ==========================================

test(
    "49. Returns successful 3D unlock response",
    async () => {

        const result = createUnlockResult();

        const harness = createHarness({
            result
        });

        const req = createRequest();

        const res = createResponse();

        await harness.unlock3DVisualization(
            req,
            res
        );

        assert.equal(res.statusCode, 200);

        assert.deepEqual(res.body, {

            message:
                "3D visualization unlocked successfully.",

            is3DUnlocked: true,

            alreadyUnlocked: false,

            creditsDeducted: 2,

            creditsCharged: 5,

            remainingCredits: 20,

            blueprint: result.blueprint

        });

        assert.equal(
            harness.calls.unlock.length,
            1
        );

        const serviceArguments =
            harness.calls.unlock[0];

        assert.equal(
            serviceArguments.blueprintId,
            BLUEPRINT_ID
        );

        assert.equal(
            serviceArguments.userId,
            USER_ID
        );

        assert.strictEqual(
            serviceArguments.model,
            harness.model
        );

        assert.strictEqual(
            serviceArguments.userModel,
            harness.userModel
        );

        assertNoSideEffects(harness);

    }
);


// ==========================================
// TEST 50: REPEATED 3D UNLOCK
// ==========================================

test(
    "50. Returns already unlocked response without additional credits",
    async () => {

        let unlockCount = 0;

        const harness = createHarness({

            unlockImplementation: async () => {

                unlockCount++;

                return createUnlockResult({

                    alreadyUnlocked: unlockCount > 1,

                    creditsDeducted:
                        unlockCount === 1 ? 2 : 0,

                    remainingCredits: 20

                });

            }

        });

        const firstResponse = createResponse();

        const secondResponse = createResponse();

        await harness.unlock3DVisualization(

            createRequest(),

            firstResponse

        );

        await harness.unlock3DVisualization(

            createRequest(),

            secondResponse

        );

        assert.equal(
            firstResponse.statusCode,
            200
        );

        assert.equal(
            firstResponse.body.creditsDeducted,
            2
        );

        assert.equal(
            firstResponse.body.alreadyUnlocked,
            false
        );

        assert.equal(
            secondResponse.statusCode,
            200
        );

        assert.equal(
            secondResponse.body.message,
            "3D visualization is already unlocked."
        );

        assert.equal(
            secondResponse.body.is3DUnlocked,
            true
        );

        assert.equal(
            secondResponse.body.alreadyUnlocked,
            true
        );

        assert.equal(
            secondResponse.body.creditsDeducted,
            0
        );

        assert.equal(
            secondResponse.body.creditsCharged,
            5
        );

        assert.equal(
            secondResponse.body.remainingCredits,
            20
        );

        assert.deepEqual(

            firstResponse.body.blueprint,

            secondResponse.body.blueprint

        );

        assert.equal(
            harness.calls.unlock.length,
            2
        );

        assertNoSideEffects(harness);

    }
);


// ==========================================
// TEST 51: AUTHENTICATION
// ==========================================

test(
    "51. Rejects unauthenticated 3D unlock requests",
    async () => {

        const harness = createHarness();

        const res = createResponse();

        await harness.unlock3DVisualization(

            createRequest({
                userId: null
            }),

            res

        );

        assert.equal(res.statusCode, 401);

        assert.equal(
            res.body.message,
            "Authentication required."
        );

        assert.equal(
            harness.calls.unlock.length,
            0
        );

        assertNoSideEffects(harness);

    }
);


// ==========================================
// TEST 52: INVALID BLUEPRINT ID
// ==========================================

test(
    "52. Rejects invalid 3D unlock blueprint IDs",
    async () => {

        const harness = createHarness();

        const res = createResponse();

        await harness.unlock3DVisualization(

            createRequest({
                blueprintId: "invalid-id"
            }),

            res

        );

        assert.equal(res.statusCode, 400);

        assert.equal(
            res.body.message,
            "Invalid blueprint ID."
        );

        assert.equal(
            harness.calls.unlock.length,
            0
        );

        assertNoSideEffects(harness);

    }
);


// ==========================================
// TEST 53: INSUFFICIENT CREDITS
// ==========================================

test(
    "53. Returns HTTP 402 for insufficient 3D credits",
    async () => {

        const message =
            "Insufficient credits for 3D visualization.";

        const harness = createHarness({

            unlockImplementation: async () => {

                throw createServiceError(
                    message,
                    402
                );

            }

        });

        const res = createResponse();

        await harness.unlock3DVisualization(

            createRequest(),

            res

        );

        assert.equal(res.statusCode, 402);

        assert.deepEqual(
            res.body,
            { message }
        );

        assert.equal(
            harness.calls.unlock.length,
            1
        );

        assertNoSideEffects(harness);

    }
);


// ==========================================
// TEST 54: INACTIVE ACCOUNT
// ==========================================

test(
    "54. Rejects inactive accounts before calling the unlock service",
    async () => {

        const harness = createHarness();

        const res = createResponse();

        await harness.unlock3DVisualization(

            createRequest({
                isActive: false
            }),

            res

        );

        assert.equal(res.statusCode, 403);

        assert.equal(
            res.body.message,
            "Your account is inactive."
        );

        assert.equal(
            harness.calls.unlock.length,
            0
        );

        assertNoSideEffects(harness);

    }
);


// ==========================================
// TEST 55: UNAUTHORIZED BLUEPRINT
// ==========================================

test(
    "55. Returns HTTP 404 for another user's blueprint",
    async () => {

        const message = "Blueprint not found.";

        const harness = createHarness({

            unlockImplementation: async ({
                userId
            }) => {

                if (userId !== USER_ID) {

                    throw createServiceError(
                        message,
                        404
                    );

                }

                return createUnlockResult();

            }

        });

        const res = createResponse();

        await harness.unlock3DVisualization(

            createRequest({
                userId: OTHER_USER_ID
            }),

            res

        );

        assert.equal(res.statusCode, 404);

        assert.deepEqual(
            res.body,
            { message }
        );

        assert.equal(
            harness.calls.unlock.length,
            1
        );

        assert.equal(

            harness.calls.unlock[0].userId,

            OTHER_USER_ID

        );

        assertNoSideEffects(harness);

    }
);


// ==========================================
// TEST 56: INCOMPLETE GENERATION
// ==========================================

test(
    "56. Returns HTTP 409 when blueprint generation is incomplete",
    async () => {

        const message =
            "Blueprint generation must be completed before unlocking 3D.";

        const harness = createHarness({

            unlockImplementation: async () => {

                throw createServiceError(
                    message,
                    409
                );

            }

        });

        const res = createResponse();

        await harness.unlock3DVisualization(

            createRequest(),

            res

        );

        assert.equal(res.statusCode, 409);

        assert.deepEqual(
            res.body,
            { message }
        );

        assert.equal(
            harness.calls.unlock.length,
            1
        );

        assertNoSideEffects(harness);

    }
);


// ==========================================
// TEST 57: ARCHITECTURAL READINESS ERROR
// ==========================================

test(
    "57. Preserves architectural readiness service errors",
    async () => {

        const message =
            "Architectural blueprint is not ready for 3D visualization.";

        // Verify both supported conflict and
        // unprocessable-entity error responses.

        for (const statusCode of [409, 422]) {

            const harness = createHarness({

                unlockImplementation: async () => {

                    throw createServiceError(
                        message,
                        statusCode
                    );

                }

            });

            const res = createResponse();

            await harness.unlock3DVisualization(

                createRequest(),

                res

            );

            assert.equal(
                res.statusCode,
                statusCode
            );

            assert.deepEqual(
                res.body,
                { message }
            );

            assert.equal(
                harness.calls.unlock.length,
                1
            );

            assertNoSideEffects(harness);

        }

    }
);


// ==========================================
// TEST 58: UNEXPECTED SERVICE FAILURE
// ==========================================

test(
    "58. Handles unexpected 3D unlock failures without manual refunds",
    async () => {

        const harness = createHarness({

            unlockImplementation: async () => {

                throw new Error(
                    "Simulated database transaction failure."
                );

            }

        });

        const res = createResponse();

        await harness.unlock3DVisualization(

            createRequest(),

            res

        );

        assert.equal(res.statusCode, 500);

        assert.deepEqual(res.body, {

            message:
                "Unable to unlock 3D visualization."

        });

        assert.equal(
            harness.calls.unlock.length,
            1
        );

        assert.equal(
            harness.calls.refund.length,
            0
        );

        assertNoSideEffects(harness);

    }
);


// ==========================================
// TEST 59: NO AI OR ARCHITECTURAL
// REPROCESSING DURING 3D UNLOCK
// ==========================================

test(
    "59. Unlocks 3D without AI generation or architectural reprocessing",
    async () => {

        const result = createUnlockResult();

        const harness = createHarness({
            result
        });

        const req = createRequest({

            body: {

                creditsDeducted: 0,

                creditsCharged: 0,

                remainingCredits: 999999,

                is3DUnlocked: true,

                userId: OTHER_USER_ID,

                blueprintId: "invalid-id",

                regenerate: true,

                maxAttempts: 100

            }

        });

        const res = createResponse();

        await harness.unlock3DVisualization(
            req,
            res
        );

        assert.equal(res.statusCode, 200);

        // Client-supplied credit values must
        // never override the service result.

        assert.equal(
            res.body.creditsDeducted,
            2
        );

        assert.equal(
            res.body.creditsCharged,
            5
        );

        assert.equal(
            res.body.remainingCredits,
            20
        );

        assert.equal(
            harness.calls.unlock.length,
            1
        );

        const serviceArguments =
            harness.calls.unlock[0];

        assert.equal(
            serviceArguments.userId,
            USER_ID
        );

        assert.equal(
            serviceArguments.blueprintId,
            BLUEPRINT_ID
        );

        assert.deepEqual(

            Object.keys(serviceArguments).sort(),

            [
                "blueprintId",
                "model",
                "userId",
                "userModel"
            ].sort()

        );

        assert.deepEqual(

            res.body.blueprint.generatedLayout,

            result.blueprint.generatedLayout

        );

        assert.deepEqual(

            res.body.blueprint.architecturalReport,

            result.blueprint.architecturalReport

        );

        assertNoSideEffects(harness);

    }
);

