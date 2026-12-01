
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
    BLUEPRINT_CREDIT_COST,
    VISUALIZATION_CREDIT_COST,
    CREDIT_RESERVATION_TIMEOUT_MS,
    reserveBlueprintCredits,
    finalizeBlueprintCredits,
    refundBlueprintCredits,
    recoverExpiredBlueprintReservations,
    unlockBlueprint3D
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
        "Isolated credit test database:",
        TEST_DATABASE_NAME
    );

});


// ==========================================
// RESET COLLECTIONS
// ==========================================

beforeEach(async () => {

    verifyIsolation();

    assert.equal(TestBlueprint.db, connection);
    assert.equal(TestUser.db, connection);

    await TestBlueprint.deleteMany({});
    await TestUser.deleteMany({});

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
                "Temporary credit test database removed."
            );

        }

    } finally {

        await connection.close();

        console.log(
            "Credit test database connection closed."
        );

    }

});


// ==========================================
// USER FIXTURE
// ==========================================

const createUser = async (overrides = {}) => {

    verifyIsolation();

    const id = randomUUID();

    return TestUser.create({

        name: "Credit Test User",
        email: `${id}@example.com`,
        password: "test-only-password",
        phone: id,
        role: "user",
        isActive: true,
        credits: 25,

        ...overrides

    });

};


// ==========================================
// BLUEPRINT FIXTURE
// ==========================================

const createBlueprint = async (
    userId,
    overrides = {}
) => {

    verifyIsolation();

    return TestBlueprint.create({

        user: userId,

        title: "Credit Test Blueprint",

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
// SUCCESSFUL GENERATION FIXTURE
// ==========================================

const createPersistenceData = () => ({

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

        errors: [],

        warnings: []

    },

    architecturalReport: {

        isSuccessful: true,

        isRenderable: true,

        isReadyForBlueprint: true,

        schemaVersion: "1.0",

        status: "architectural_blueprint_ready"

    },

    generationAttempts: [],

    errorMessage: null

});


// ==========================================
// 3D ARCHITECTURAL FIXTURE
// ==========================================

const create3DPersistenceData = () => {

    const data = createPersistenceData();

    data.architecturalReport.blueprint = {

        schemaVersion: "1.0",

        unit: "ft",

        floors: [
            {
                floorIndex: 0,

                name: "Ground Floor",

                floorHeight: 10,

                elevation: 0,

                spaces: [
                    {
                        id: "bedroom-1",

                        name: "Bedroom",

                        spaceType: "bedroom",

                        boundary: [
                            { x: 5, y: 7 },
                            { x: 19, y: 7 },
                            { x: 19, y: 19 },
                            { x: 5, y: 19 }
                        ]
                    }
                ],

                walls: [
                    {
                        id: "wall-1",

                        start: { x: 5, y: 7 },

                        end: { x: 19, y: 7 },

                        thickness: 0.75,

                        height: 10
                    }
                ],

                openings: [],

                wallRegions: []

            }
        ]

    };

    return data;

};


// ==========================================
// SERVICE TEST HELPERS
// ==========================================

const reserve = (
    blueprint,
    userId = blueprint.user
) =>

    reserveBlueprintCredits({

        blueprintId: blueprint._id,

        userId,

        model: TestBlueprint,

        userModel: TestUser

    });


const finalize = (
    blueprint,
    persistenceData = createPersistenceData()
) =>

    finalizeBlueprintCredits({

        blueprintId: blueprint._id,

        userId: blueprint.user,

        creditReservedAt: blueprint.creditReservedAt,

        persistenceData,

        model: TestBlueprint

    });


const refund = (blueprint) =>

    refundBlueprintCredits({

        blueprintId: blueprint._id,

        userId: blueprint.user,

        creditReservedAt: blueprint.creditReservedAt,

        model: TestBlueprint,

        userModel: TestUser

    });


const recover = () =>

    recoverExpiredBlueprintReservations({

        model: TestBlueprint,

        userModel: TestUser

    });


const unlock = (
    blueprint,
    userId = blueprint.user
) =>

    unlockBlueprint3D({

        blueprintId: blueprint._id,

        userId,

        model: TestBlueprint,

        userModel: TestUser

    });


const getBalance = async (userId) => {

    const user = await TestUser.findById(userId);

    assert.ok(user);

    return user.credits;

};


const getBlueprint = (id) =>

    TestBlueprint.findById(id);


const expireReservation = async (blueprint) => {

    const expiredAt = new Date(

        Date.now() -
        CREDIT_RESERVATION_TIMEOUT_MS -
        60000

    );

    return TestBlueprint.findByIdAndUpdate(

        blueprint._id,

        {
            $set: {
                creditReservedAt: expiredAt
            }
        },

        {
            returnDocument: "after"
        }

    );

};


const createCompleted3DBlueprint = async (
    userId
) => {

    const blueprint = await createBlueprint(userId);

    const locked = await reserve(blueprint);

    return finalize(
        locked,
        create3DPersistenceData()
    );

};


// ==========================================
// TEST 1 — CREDIT RESERVATION
// ==========================================

test("1. Reserves exactly three credits", async () => {

    const user = await createUser();

    const blueprint = await createBlueprint(user._id);

    const locked = await reserve(blueprint);

    assert.equal(await getBalance(user._id), 22);

    assert.equal(locked.status, "generating");

    assert.equal(locked.creditStatus, "reserved");

    assert.equal(locked.creditsCharged, 0);

    assert.ok(locked.creditReservedAt instanceof Date);

    assert.equal(locked.is3DUnlocked, false);

});


// ==========================================
// TEST 2 — SUCCESSFUL FINALIZATION
// ==========================================

test("2. Finalizes without deducting again", async () => {

    const user = await createUser();

    const blueprint = await createBlueprint(user._id);

    const locked = await reserve(blueprint);

    const completed = await finalize(locked);

    assert.equal(await getBalance(user._id), 22);

    assert.equal(completed.status, "completed");

    assert.equal(completed.creditStatus, "charged");

    assert.equal(
        completed.creditsCharged,
        BLUEPRINT_CREDIT_COST
    );

    assert.equal(completed.creditReservedAt, null);

    assert.equal(completed.is3DUnlocked, false);

    assert.ok(completed.generatedLayout);

});


// ==========================================
// TEST 3 — DUPLICATE RESERVATION
// ==========================================

test("3. Prevents duplicate reservations", async () => {

    const user = await createUser();

    const blueprint = await createBlueprint(user._id);

    await reserve(blueprint);

    await assert.rejects(

        () => reserve(blueprint),

        error => error.statusCode === 409

    );

    assert.equal(await getBalance(user._id), 22);

});


// ==========================================
// TEST 4 — DUPLICATE FINALIZATION
// ==========================================

test("4. Prevents duplicate finalization", async () => {

    const user = await createUser();

    const blueprint = await createBlueprint(user._id);

    const locked = await reserve(blueprint);

    await finalize(locked);

    await assert.rejects(

        () => finalize(locked),

        error => error.statusCode === 409

    );

    assert.equal(await getBalance(user._id), 22);

});


// ==========================================
// TEST 5 — INSUFFICIENT CREDITS
// ==========================================

test("5. Rejects insufficient credits", async () => {

    const user = await createUser({
        credits: 2
    });

    const blueprint = await createBlueprint(user._id);

    await assert.rejects(

        () => reserve(blueprint),

        error => error.statusCode === 402

    );

    const stored = await getBlueprint(blueprint._id);

    assert.equal(stored.status, "draft");

    assert.equal(stored.creditStatus, "none");

    assert.equal(stored.creditReservedAt, null);

    assert.equal(await getBalance(user._id), 2);

});


// ==========================================
// TEST 6 — SUCCESSFUL REFUND
// ==========================================

test("6. Refunds failed generation", async () => {

    const user = await createUser();

    const blueprint = await createBlueprint(user._id);

    const locked = await reserve(blueprint);

    const refunded = await refund(locked);

    assert.equal(await getBalance(user._id), 25);

    assert.equal(refunded.status, "failed");

    assert.equal(refunded.creditStatus, "refunded");

    assert.equal(refunded.creditsCharged, 0);

    assert.equal(refunded.creditReservedAt, null);

    assert.equal(refunded.is3DUnlocked, false);

});


// ==========================================
// TEST 7 — DUPLICATE REFUND
// ==========================================

test("7. Prevents duplicate refunds", async () => {

    const user = await createUser();

    const blueprint = await createBlueprint(user._id);

    const locked = await reserve(blueprint);

    await refund(locked);

    await assert.rejects(

        () => refund(locked),

        error => error.statusCode === 409

    );

    assert.equal(await getBalance(user._id), 25);

});


// ==========================================
// TEST 8 — REFUND COMPLETED BLUEPRINT
// ==========================================

test("8. Cannot refund charged blueprint", async () => {

    const user = await createUser();

    const blueprint = await createBlueprint(user._id);

    const locked = await reserve(blueprint);

    await finalize(locked);

    await assert.rejects(

        () => refund(locked),

        error => error.statusCode === 409

    );

    assert.equal(await getBalance(user._id), 22);

    const stored = await getBlueprint(blueprint._id);

    assert.equal(stored.creditStatus, "charged");

});


// ==========================================
// TEST 9 — OWNERSHIP PROTECTION
// ==========================================

test("9. Prevents unauthorized reservation", async () => {

    const owner = await createUser();

    const otherUser = await createUser();

    const blueprint = await createBlueprint(owner._id);

    await assert.rejects(

        () => reserve(blueprint, otherUser._id),

        error => error.statusCode === 409

    );

    assert.equal(await getBalance(owner._id), 25);

    assert.equal(await getBalance(otherUser._id), 25);

    const stored = await getBlueprint(blueprint._id);

    assert.equal(stored.status, "draft");

});


// ==========================================
// TEST 10 — CONCURRENT RESERVATIONS
// ==========================================

test(
    "10. Concurrent requests deduct only once",

    { timeout: 60000 },

    async () => {

        const user = await createUser();

        const blueprint = await createBlueprint(user._id);

        const results = await Promise.allSettled([

            reserve(blueprint),

            reserve(blueprint)

        ]);

        const successful = results.filter(
            result => result.status === "fulfilled"
        );

        const rejected = results.filter(
            result => result.status === "rejected"
        );

        assert.equal(successful.length, 1);

        assert.equal(rejected.length, 1);

        assert.equal(
            rejected[0].reason.statusCode,
            409
        );

        assert.equal(await getBalance(user._id), 22);

        const stored = await getBlueprint(blueprint._id);

        assert.equal(stored.creditStatus, "reserved");

    }
);


// ==========================================
// TEST 11 — EXPIRED RESERVATION RECOVERY
// ==========================================

test("11. Recovers expired reservations", async () => {

    const user = await createUser();

    const blueprint = await createBlueprint(user._id);

    const locked = await reserve(blueprint);

    await expireReservation(locked);

    const result = await recover();

    assert.equal(result.totalExpired, 1);

    assert.equal(result.recovered, 1);

    assert.equal(result.failed, 0);

    assert.equal(await getBalance(user._id), 25);

    const stored = await getBlueprint(blueprint._id);

    assert.equal(stored.status, "failed");

    assert.equal(stored.creditStatus, "refunded");

});


// ==========================================
// TEST 12 — ACTIVE RESERVATION PROTECTION
// ==========================================

test("12. Does not refund active reservations", async () => {

    const user = await createUser();

    const blueprint = await createBlueprint(user._id);

    await reserve(blueprint);

    const result = await recover();

    assert.equal(result.totalExpired, 0);

    assert.equal(result.recovered, 0);

    assert.equal(await getBalance(user._id), 22);

    const stored = await getBlueprint(blueprint._id);

    assert.equal(stored.creditStatus, "reserved");

});


// ==========================================
// TEST 13 — STALE FINALIZATION
// ==========================================

test("13. Prevents finalization after recovery", async () => {

    const user = await createUser();

    const blueprint = await createBlueprint(user._id);

    const locked = await reserve(blueprint);

    const expired = await expireReservation(locked);

    await recover();

    await assert.rejects(

        () => finalize(expired),

        error => error.statusCode === 409

    );

    assert.equal(await getBalance(user._id), 25);

    const stored = await getBlueprint(blueprint._id);

    assert.equal(stored.creditStatus, "refunded");

});


// ==========================================
// TEST 14 — INACTIVE ACCOUNT
// ==========================================

test("14. Rejects inactive user reservations", async () => {

    const user = await createUser({
        isActive: false
    });

    const blueprint = await createBlueprint(user._id);

    await assert.rejects(

        () => reserve(blueprint),

        error => error.statusCode === 402

    );

    assert.equal(await getBalance(user._id), 25);

    const stored = await getBlueprint(blueprint._id);

    assert.equal(stored.status, "draft");

});


// ==========================================
// TEST 15 — REFUND TRANSACTION ROLLBACK
// ==========================================

test(
    "15. Rolls back refund when balance update fails",

    async () => {

        const user = await createUser();

        const blueprint = await createBlueprint(user._id);

        const locked = await reserve(blueprint);

        const failingUserModel = {

            async findOneAndUpdate() {

                throw new Error(
                    "Simulated user balance update failure"
                );

            }

        };

        await assert.rejects(

            () => refundBlueprintCredits({

                blueprintId: locked._id,

                userId: user._id,

                creditReservedAt:
                    locked.creditReservedAt,

                model: TestBlueprint,

                userModel: failingUserModel

            }),

            /Simulated user balance update failure/

        );

        const stored = await getBlueprint(blueprint._id);

        assert.equal(stored.status, "generating");

        assert.equal(stored.creditStatus, "reserved");

        assert.equal(await getBalance(user._id), 22);

        await refund(locked);

        assert.equal(await getBalance(user._id), 25);

    }
);


// ==========================================
// 3D VISUALIZATION CREDIT TESTS
// ==========================================


// ==========================================
// TEST 16 — SUCCESSFUL 3D UNLOCK
// ==========================================

test(
    "16. Deducts exactly two credits when unlocking 3D",

    async () => {

        const user = await createUser();

        const blueprint =
            await createCompleted3DBlueprint(user._id);

        assert.equal(await getBalance(user._id), 22);

        assert.equal(blueprint.is3DUnlocked, false);

        const result = await unlock(blueprint);

        const stored = await getBlueprint(blueprint._id);

        assert.equal(
            result.creditsDeducted,
            VISUALIZATION_CREDIT_COST
        );

        assert.equal(result.alreadyUnlocked, false);

        assert.equal(result.is3DUnlocked, true);

        assert.equal(result.creditsCharged, 5);

        assert.equal(result.remainingCredits, 20);

        assert.equal(result.blueprint.is3DUnlocked, true);

        assert.equal(await getBalance(user._id), 20);

        assert.equal(stored.status, "completed");

        assert.equal(stored.creditStatus, "charged");

        assert.equal(stored.creditsCharged, 5);

        assert.equal(stored.creditReservedAt, null);

        assert.equal(stored.is3DUnlocked, true);

        assert.deepEqual(
            stored.generatedLayout,
            blueprint.generatedLayout
        );

        assert.deepEqual(
            stored.architecturalReport,
            blueprint.architecturalReport
        );

    }
);


// ==========================================
// TEST 17 — DUPLICATE 3D UNLOCK
// ==========================================

test(
    "17. Repeated 3D unlock requests never deduct again",

    async () => {

        const user = await createUser();

        const blueprint =
            await createCompleted3DBlueprint(user._id);

        const first = await unlock(blueprint);

        const second = await unlock(blueprint);

        const third = await unlock(blueprint);

        assert.equal(first.creditsDeducted, 2);

        assert.equal(first.alreadyUnlocked, false);

        assert.equal(second.creditsDeducted, 0);

        assert.equal(second.alreadyUnlocked, true);

        assert.equal(third.creditsDeducted, 0);

        assert.equal(third.alreadyUnlocked, true);

        assert.equal(second.remainingCredits, 20);

        assert.equal(third.remainingCredits, 20);

        assert.equal(await getBalance(user._id), 20);

        const stored = await getBlueprint(blueprint._id);

        assert.equal(stored.is3DUnlocked, true);

        assert.equal(stored.creditsCharged, 5);

    }
);


// ==========================================
// TEST 18 — INSUFFICIENT 3D CREDITS
// ==========================================

test(
    "18. Rejects 3D unlocking with insufficient credits",

    async () => {

        const user = await createUser({
            credits: 4
        });

        const blueprint =
            await createCompleted3DBlueprint(user._id);

        assert.equal(await getBalance(user._id), 1);

        await assert.rejects(

            () => unlock(blueprint),

            error => error.statusCode === 402

        );

        const stored = await getBlueprint(blueprint._id);

        assert.equal(await getBalance(user._id), 1);

        assert.equal(stored.status, "completed");

        assert.equal(stored.creditStatus, "charged");

        assert.equal(stored.creditsCharged, 3);

        assert.equal(stored.is3DUnlocked, false);

        assert.equal(stored.creditReservedAt, null);

    }
);


// ==========================================
// TEST 19 — 3D OWNERSHIP PROTECTION
// ==========================================

test(
    "19. Prevents unlocking another user's blueprint",

    async () => {

        const owner = await createUser();

        const otherUser = await createUser();

        const blueprint =
            await createCompleted3DBlueprint(owner._id);

        await assert.rejects(

            () => unlock(blueprint, otherUser._id),

            error => error.statusCode === 404

        );

        const stored = await getBlueprint(blueprint._id);

        assert.equal(await getBalance(owner._id), 22);

        assert.equal(await getBalance(otherUser._id), 25);

        assert.equal(stored.is3DUnlocked, false);

        assert.equal(stored.creditsCharged, 3);

    }
);


// ==========================================
// TEST 20 — INCOMPLETE BLUEPRINT
// ==========================================

test(
    "20. Rejects 3D unlocking before generation completes",

    async () => {

        const user = await createUser();

        const blueprint =
            await createBlueprint(user._id);

        await assert.rejects(

            () => unlock(blueprint),

            error => error.statusCode === 409

        );

        assert.equal(await getBalance(user._id), 25);

        const draft = await getBlueprint(blueprint._id);

        assert.equal(draft.status, "draft");

        assert.equal(draft.is3DUnlocked, false);

        const locked = await reserve(blueprint);

        await assert.rejects(

            () => unlock(locked),

            error => error.statusCode === 409

        );

        const generating =
            await getBlueprint(blueprint._id);

        assert.equal(generating.status, "generating");

        assert.equal(generating.creditStatus, "reserved");

        assert.equal(generating.is3DUnlocked, false);

        assert.equal(await getBalance(user._id), 22);

        await refund(locked);

        const failed =
            await getBlueprint(blueprint._id);

        await assert.rejects(

            () => unlock(failed),

            error => error.statusCode === 409

        );

        assert.equal(await getBalance(user._id), 25);

    }
);


// ==========================================
// TEST 21 — ARCHITECTURAL READINESS
// ==========================================

test(
    "21. Allows 3D unlocking for valid layouts requiring architectural review",

    async (t) => {

        // ======================================
        // 21A. ARCHITECTURE REQUIRES REVIEW
        // ======================================

        await t.test(
            "Unlocks imperfect architecture and charges exactly two credits",

            async () => {

                const user = await createUser();

                const blueprint =
                    await createCompleted3DBlueprint(user._id);

                await TestBlueprint.updateOne(

                    { _id: blueprint._id },

                    {
                        $set: {
                            "architecturalReport.isReadyForBlueprint": false
                        }
                    }

                );

                assert.equal(await getBalance(user._id), 22);

                const result = await unlock(blueprint);

                assert.equal(result.is3DUnlocked, true);

                assert.equal(result.alreadyUnlocked, false);

                assert.equal(result.creditsDeducted, 2);

                assert.equal(result.creditsCharged, 5);

                assert.equal(result.remainingCredits, 20);

                const stored =
                    await getBlueprint(blueprint._id);

                assert.equal(stored.status, "completed");

                assert.equal(stored.creditStatus, "charged");

                assert.equal(stored.is3DUnlocked, true);

                assert.equal(stored.creditsCharged, 5);

                assert.equal(
                    stored.validationReport.isValid,
                    true
                );

                assert.equal(
                    stored.architecturalReport.isReadyForBlueprint,
                    false
                );

                assert.equal(await getBalance(user._id), 20);

                // Repeated unlock must be free.

                const repeated = await unlock(blueprint);

                assert.equal(repeated.is3DUnlocked, true);

                assert.equal(repeated.alreadyUnlocked, true);

                assert.equal(repeated.creditsDeducted, 0);

                assert.equal(repeated.creditsCharged, 5);

                assert.equal(await getBalance(user._id), 20);

            }
        );


        // ======================================
        // 21B. CONCEPTUAL 3D WITHOUT ARCHITECTURE
        // ======================================

        await t.test(
            "Unlocks conceptual 3D without architectural geometry",

            async () => {

                const user = await createUser();

                const blueprint =
                    await createCompleted3DBlueprint(user._id);

                await TestBlueprint.updateOne(

                    { _id: blueprint._id },

                    {
                        $set: {
                            "architecturalReport.isReadyForBlueprint": false,
                            "architecturalReport.isRenderable": false
                        },

                        $unset: {
                            "architecturalReport.blueprint": ""
                        }
                    }

                );

                const result = await unlock(blueprint);

                assert.equal(result.is3DUnlocked, true);

                assert.equal(result.alreadyUnlocked, false);

                assert.equal(result.creditsDeducted, 2);

                assert.equal(result.creditsCharged, 5);

                assert.equal(result.remainingCredits, 20);

                const stored =
                    await getBlueprint(blueprint._id);

                assert.equal(stored.is3DUnlocked, true);

                assert.equal(stored.creditsCharged, 5);

                assert.equal(
                    stored.validationReport.isValid,
                    true
                );

                assert.ok(
                    stored.generatedLayout.floors.length > 0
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
                    undefined
                );

                assert.equal(await getBalance(user._id), 20);

            }
        );


        // ======================================
        // 21C. INVALID GENERATED GEOMETRY
        // ======================================

        await t.test(
            "Rejects 3D unlocking without valid generated geometry",

            async () => {

                const user = await createUser();

                const blueprint =
                    await createCompleted3DBlueprint(user._id);

                // Even a ready architectural report must not
                // bypass generated layout validation.

                await TestBlueprint.updateOne(

                    { _id: blueprint._id },

                    {
                        $set: {
                            "architecturalReport.isReadyForBlueprint": true,

                            "generatedLayout.floors": []
                        }
                    }

                );

                await assert.rejects(

                    () => unlock(blueprint),

                    error => error.statusCode === 422

                );

                const stored =
                    await getBlueprint(blueprint._id);

                assert.equal(stored.is3DUnlocked, false);

                assert.equal(stored.creditsCharged, 3);

                assert.equal(await getBalance(user._id), 22);

            }
        );

    }
);


// ==========================================
// TEST 22 — INACTIVE ACCOUNT
// ==========================================

test(
    "22. Rejects 3D unlocking for inactive accounts",

    async () => {

        const user = await createUser();

        const blueprint =
            await createCompleted3DBlueprint(user._id);

        await TestUser.updateOne(

            { _id: user._id },

            {
                $set: {
                    isActive: false
                }
            }

        );

        await assert.rejects(

            () => unlock(blueprint),

            error => error.statusCode === 403

        );

        const stored = await getBlueprint(blueprint._id);

        assert.equal(stored.is3DUnlocked, false);

        assert.equal(stored.creditsCharged, 3);

        assert.equal(await getBalance(user._id), 22);

    }
);


// ==========================================
// TEST 23 — CONCURRENT 3D UNLOCK
// ==========================================

test(
    "23. Concurrent 3D unlock requests deduct credits only once",

    { timeout: 60000 },

    async () => {

        const user = await createUser();

        const blueprint =
            await createCompleted3DBlueprint(user._id);

        const results = await Promise.all([

            unlock(blueprint),

            unlock(blueprint),

            unlock(blueprint)

        ]);

        const deductions = results.map(
            result => result.creditsDeducted
        ).sort((a, b) => a - b);

        assert.deepEqual(
            deductions,
            [0, 0, 2]
        );

        const newUnlocks = results.filter(
            result => result.alreadyUnlocked === false
        );

        const existingUnlocks = results.filter(
            result => result.alreadyUnlocked === true
        );

        assert.equal(newUnlocks.length, 1);

        assert.equal(existingUnlocks.length, 2);

        assert.ok(
            results.every(
                result => result.is3DUnlocked === true
            )
        );

        assert.ok(
            results.every(
                result => result.remainingCredits === 20
            )
        );

        assert.equal(await getBalance(user._id), 20);

        const stored = await getBlueprint(blueprint._id);

        assert.equal(stored.is3DUnlocked, true);

        assert.equal(stored.creditsCharged, 5);

        assert.equal(stored.creditStatus, "charged");

        assert.equal(stored.status, "completed");

    }
);


// ==========================================
// TEST 24 — 3D TRANSACTION ROLLBACK
// ==========================================

test(
    "24. Rolls back 3D unlock when credit deduction fails",

    async () => {

        const user = await createUser();

        const blueprint =
            await createCompleted3DBlueprint(user._id);

        const failingUserModel = {

            db: connection,

            findById(...args) {

                return TestUser.findById(...args);

            },

            async findOneAndUpdate() {

                throw new Error(
                    "Simulated 3D credit deduction failure"
                );

            }

        };

        await assert.rejects(

            () => unlockBlueprint3D({

                blueprintId: blueprint._id,

                userId: user._id,

                model: TestBlueprint,

                userModel: failingUserModel

            }),

            /Simulated 3D credit deduction failure/

        );

        const stored = await getBlueprint(blueprint._id);

        assert.equal(stored.status, "completed");

        assert.equal(stored.creditStatus, "charged");

        assert.equal(stored.creditsCharged, 3);

        assert.equal(stored.is3DUnlocked, false);

        assert.equal(stored.creditReservedAt, null);

        assert.equal(await getBalance(user._id), 22);

        // Confirm a subsequent valid unlock succeeds.

        const result = await unlock(blueprint);

        assert.equal(result.creditsDeducted, 2);

        assert.equal(result.is3DUnlocked, true);

        assert.equal(result.remainingCredits, 20);

        assert.equal(await getBalance(user._id), 20);

        const afterRetry =
            await getBlueprint(blueprint._id);

        assert.equal(afterRetry.is3DUnlocked, true);

        assert.equal(afterRetry.creditsCharged, 5);

    }
);


// ==========================================
// TEST 25 — LEGACY BLUEPRINT PROTECTION
// ==========================================

test(
    "25. Rejects legacy blueprints without finalized 2D credits",

    async () => {

        const user = await createUser();

        const blueprint = await createBlueprint(

            user._id,

            {

                ...create3DPersistenceData(),

                status: "completed",

                creditStatus: "none",

                creditsCharged: 0,

                creditReservedAt: null,

                is3DUnlocked: false

            }

        );

        await assert.rejects(

            () => unlock(blueprint),

            error => error.statusCode === 409

        );

        const stored = await getBlueprint(blueprint._id);

        assert.equal(stored.status, "completed");

        assert.equal(stored.creditStatus, "none");

        assert.equal(stored.creditsCharged, 0);

        assert.equal(stored.is3DUnlocked, false);

        assert.equal(await getBalance(user._id), 25);

    }
);


// ==========================================
// TEST 26 — EXACT CREDIT BALANCE
// ==========================================

test(
    "26. Unlocks with exactly two credits and allows free reuse",

    async () => {

        const user = await createUser({
            credits: 5
        });

        const blueprint =
            await createCompleted3DBlueprint(user._id);

        assert.equal(await getBalance(user._id), 2);

        const first = await unlock(blueprint);

        assert.equal(first.creditsDeducted, 2);

        assert.equal(first.remainingCredits, 0);

        assert.equal(first.is3DUnlocked, true);

        assert.equal(first.alreadyUnlocked, false);

        assert.equal(await getBalance(user._id), 0);

        const second = await unlock(blueprint);

        assert.equal(second.creditsDeducted, 0);

        assert.equal(second.remainingCredits, 0);

        assert.equal(second.alreadyUnlocked, true);

        assert.equal(second.is3DUnlocked, true);

        assert.equal(await getBalance(user._id), 0);

        const stored = await getBlueprint(blueprint._id);

        assert.equal(stored.is3DUnlocked, true);

        assert.equal(stored.creditsCharged, 5);

    }
);


// ==========================================
// TEST 27 — INVALID BLUEPRINT IDENTIFIER
// ==========================================

test(
    "27. Rejects invalid and nonexistent blueprint identifiers",

    async () => {

        const user = await createUser();

        await assert.rejects(

            () => unlockBlueprint3D({

                blueprintId: "invalid-blueprint-id",

                userId: user._id,

                model: TestBlueprint,

                userModel: TestUser

            }),

            error => error.statusCode === 400

        );

        await assert.rejects(

            () => unlockBlueprint3D({

                blueprintId: new mongoose.Types.ObjectId(),

                userId: user._id,

                model: TestBlueprint,

                userModel: TestUser

            }),

            error => error.statusCode === 404

        );

        assert.equal(await getBalance(user._id), 25);

        assert.equal(
            await TestBlueprint.countDocuments(),
            0
        );

    }
);
