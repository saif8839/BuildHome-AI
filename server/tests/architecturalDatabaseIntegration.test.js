
import test, {
    before,
    after,
    beforeEach
} from "node:test";

import assert from "node:assert/strict";
import mongoose from "mongoose";
import dotenv from "dotenv";
import dns from "node:dns";
import fs from "node:fs";

import { randomUUID } from "node:crypto";

import Blueprint from "../models/blueprintModel.js";
import User from "../models/userModel.js";

import {
    createGenerationHandlers
} from "../controllers/blueprintController.js";

import {
    generateArchitecturalBlueprint
} from "../services/architecturalBlueprintService.js";

import {
    validateGeneratedLayout
} from "../services/layoutValidationService.js";

import {
    analyzeLayoutQuality
} from "../services/layoutQualityService.js";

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

const USER_ID = new mongoose.Types.ObjectId();

let connection = null;
let TestBlueprint = null;
let TestUser = null;
let isolationVerified = false;


// ==========================================
// REAL FAILED BLUEPRINT FIXTURE
// ==========================================

const savedResponse = JSON.parse(
    fs.readFileSync(
        new URL(
            "../../failedArchitecturalResult.json",
            import.meta.url
        ),
        "utf8"
    )
);

const savedBlueprint =
    savedResponse.blueprint ?? savedResponse;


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
        "Isolated architectural test database:",
        TEST_DATABASE_NAME
    );
});


// ==========================================
// RESET TEST COLLECTIONS
// ==========================================

beforeEach(async () => {

    verifyIsolation();

    assert.equal(TestBlueprint.db, connection);
    assert.equal(TestUser.db, connection);

    await TestBlueprint.deleteMany({});
    await TestUser.deleteMany({});

    await TestUser.create({
        _id: USER_ID,
        name: "Architectural Test User",
        email: "architecture-test@example.com",
        password: "test-only-password",
        phone: "9000000001",
        role: "user",
        isActive: true,
        credits: 25
    });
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
                "Temporary architectural test database removed."
            );
        }

    } finally {

        await connection.close();

        console.log(
            "Architectural test database connection closed."
        );
    }
});


// ==========================================
// RESPONSE MOCK
// ==========================================

const createResponse = () => ({

    statusCode: null,
    body: null,

    status(code) {
        this.statusCode = code;
        return this;
    },

    json(body) {
        this.body = body;
        return this;
    }
});


// ==========================================
// DATABASE HELPERS
// ==========================================

const getBalance = async () => {

    verifyIsolation();

    const user = await TestUser
        .findById(USER_ID)
        .lean();

    assert.ok(user);

    return user.credits;
};


const createStoredBlueprint = async (
    vastuEnabled = true
) => {

    verifyIsolation();

    const source = structuredClone(savedBlueprint);

    return TestBlueprint.create({

        user: USER_ID,

        title: "Architectural Recovery Integration",

        buildingType: source.buildingType,

        plot: source.plot,

        setbacks: source.setbacks,

        geometry: source.geometry,

        feasibilityReport:
            source.feasibilityReport,

        requirements: source.requirements,

        vastu: {
            ...source.vastu,
            enabled: vastuEnabled
        },

        preferences: source.preferences,

        jurisdiction: source.jurisdiction
    });
};


// ==========================================
// CONTROLLER HARNESS
// ==========================================

const createHarness = async ({
    vastuEnabled = true,
    generateArchitecture = generateArchitecturalBlueprint
} = {}) => {

    const blueprint =
        await createStoredBlueprint(vastuEnabled);

    const originalLayout =
        structuredClone(savedBlueprint.generatedLayout);

    const originalValidation =
        validateGeneratedLayout({

            blueprint: blueprint.toObject(),

            generatedLayout: originalLayout
        });

    assert.equal(originalValidation.isValid, true);

    const originalQuality =
        analyzeLayoutQuality({

            blueprint: blueprint.toObject(),

            generatedLayout: originalLayout,

            validationReport: originalValidation
        });

    const metadata = {
        provider: "mock",
        totalRequests: 1
    };

    const attempts = [
        {
            attempt: 1,
            status: "valid"
        }
    ];

    const optimizationReport = {
        attempted: false,
        status: "quality_acceptable"
    };

    const calls = {
        generate: 0,
        architecture: 0
    };

    const handlers = createGenerationHandlers({

        model: TestBlueprint,

        userModel: TestUser,

        async generate() {

            calls.generate++;

            assert.equal(await getBalance(), 22);

            const reserved = await TestBlueprint
                .findById(blueprint._id)
                .lean();

            assert.equal(
                reserved.creditStatus,
                "reserved"
            );

            assert.equal(
                reserved.status,
                "generating"
            );

            return {

                isSuccessful: true,

                status: "valid",

                generatedLayout:
                    structuredClone(originalLayout),

                validationReport:
                    structuredClone(originalValidation),

                qualityReport:
                    structuredClone(originalQuality),

                optimizationReport:
                    structuredClone(optimizationReport),

                metadata:
                    structuredClone(metadata),

                attempts:
                    structuredClone(attempts)
            };
        },

        async generateArchitecture(input) {

            calls.architecture++;

            return generateArchitecture(input);
        }
    });

    const request = {
        user: {
            _id: USER_ID,
            isActive: true
        },

        params: {
            id: blueprint._id.toString()
        },

        body: {}
    };

    return {

        calls,
        originalLayout,
        originalValidation,
        originalQuality,
        optimizationReport,
        metadata,
        attempts,

        async getStored() {

            return TestBlueprint
                .findById(blueprint._id)
                .lean();
        },

        async generate() {

            const res = createResponse();

            await handlers.generateBlueprint(
                request,
                res
            );

            return res;
        },

        async retrieve() {

            const res = createResponse();

            await handlers.getBlueprint(
                request,
                res
            );

            return res;
        },

        async unlock3D() {

            const res = createResponse();

            await handlers.unlock3DVisualization(
                request,
                res
            );

            return res;
        }
    };
};


// ==========================================
// 1. REAL RECOVERY AND CREDIT FINALIZATION
// ==========================================

test("1. Recovers and persists real geometry for exactly three credits", async () => {

    const harness = await createHarness();

    assert.equal(await getBalance(), 25);

    const res = await harness.generate();

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.creditsDeducted, 3);

    const stored = await harness.getStored();

    assert.equal(stored.status, "completed");
    assert.equal(stored.creditStatus, "charged");
    assert.equal(stored.creditsCharged, 3);
    assert.equal(stored.creditReservedAt, null);
    assert.equal(stored.is3DUnlocked, false);
    assert.equal(stored.errorMessage, null);

    assert.equal(await getBalance(), 22);

    assert.equal(
        stored.architecturalReport
            .recoveryReport.recovered,
        true
    );

    assert.equal(
        stored.architecturalReport
            .isReadyForBlueprint,
        true
    );

    assert.notDeepEqual(
        stored.generatedLayout,
        harness.originalLayout
    );

    assert.equal(harness.calls.generate, 1);

    console.log(
        "Persisted recovery:",
        stored.architecturalReport
            .recoveryReport.correction
    );
});


// ==========================================
// 2. FINAL GEOMETRY AND REPORT CONSISTENCY
// ==========================================

test("2. Persists mutually consistent recovered geometry and reports", async () => {

    const harness = await createHarness({
        vastuEnabled: false
    });

    const res = await harness.generate();

    assert.equal(res.statusCode, 200);

    const stored = await harness.getStored();

    const validation =
        validateGeneratedLayout({

            blueprint: stored,

            generatedLayout: stored.generatedLayout
        });

    const quality =
        analyzeLayoutQuality({

            blueprint: stored,

            generatedLayout: stored.generatedLayout,

            validationReport: validation
        });

    assert.equal(validation.isValid, true);
    assert.equal(quality.isSuccessful, true);

    assert.deepEqual(
        stored.validationReport,
        validation
    );

    assert.deepEqual(
        stored.qualityReport,
        quality
    );

    const architecture =
        await generateArchitecturalBlueprint({

            blueprint: stored,

            generatedLayout: stored.generatedLayout
        });

    assert.deepEqual(
        stored.architecturalReport.blueprint,
        architecture.blueprint
    );

    assert.deepEqual(
        stored.generationMetadata,
        harness.metadata
    );

    assert.deepEqual(
        stored.generationAttempts,
        harness.attempts
    );

    assert.deepEqual(
        stored.optimizationReport,
        {
            ...harness.optimizationReport,
            appliesToFinalLayout: false,
            supersededByArchitecturalRecovery: true
        }
    );
});


// ==========================================
// 3. VASTU PERSISTENCE
// ==========================================

test("3. Persists Vastu analysis for the corrected architectural geometry", async () => {

    const harness = await createHarness({
        vastuEnabled: true
    });

    const res = await harness.generate();

    assert.equal(res.statusCode, 200);

    const stored = await harness.getStored();

    const architecture =
        stored.architecturalReport.blueprint;

    const vastuReport =
        architecture.vastuReport;

    assert.equal(vastuReport.enabled, true);
    assert.equal(vastuReport.isSuccessful, true);

    assert.equal(
        vastuReport.floors.length,
        architecture.floors.length
    );

    assert.equal(
        vastuReport.floors[0].zones.length,
        9
    );

    assert.equal(
        vastuReport.floors[0].roomAnalysis.length,
        architecture.floors[0].spaces.length
    );

    const retrieved = await harness.retrieve();

    assert.equal(retrieved.statusCode, 200);

    assert.deepEqual(
        retrieved.body.blueprint
            .architecturalReport.blueprint.vastuReport,
        vastuReport
    );

    assert.equal(harness.calls.generate, 1);
    assert.equal(harness.calls.architecture, 1);
    assert.equal(await getBalance(), 22);
});


// ==========================================
// 4. PAID CONCEPTUAL BLUEPRINT AND 3D UNLOCK
// ==========================================

test("4. Charges actual MongoDB credits for conceptual 2D and 3D visualization", async () => {

    const harness = await createHarness({

        async generateArchitecture() {

            return {
                isSuccessful: false,
                status: "opening_generation_failed",
                isRenderable: false,
                isReadyForBlueprint: false,
                warnings: [],
                errors: [
                    "Simulated opening generation failure."
                ],
                blueprint: null
            };
        }
    });

    assert.equal(await getBalance(), 25);


    // ======================================
    // GENERATE CONCEPTUAL BLUEPRINT
    // ======================================

    const res = await harness.generate();

    assert.equal(res.statusCode, 200);

    assert.equal(res.body.creditsDeducted, 3);

    assert.equal(res.body.reusedExistingLayout, false);

    assert.equal(
        res.body.message,
        "Blueprint generated successfully. Architectural review is required."
    );

    const stored = await harness.getStored();

    assert.equal(stored.status, "completed");
    assert.equal(stored.creditStatus, "charged");
    assert.equal(stored.creditsCharged, 3);
    assert.equal(stored.creditReservedAt, null);
    assert.equal(stored.is3DUnlocked, false);
    assert.equal(stored.errorMessage, null);

    assert.equal(await getBalance(), 22);

    assert.deepEqual(
        stored.generatedLayout,
        harness.originalLayout
    );

    assert.deepEqual(
        stored.validationReport,
        harness.originalValidation
    );

    assert.equal(
        stored.validationReport.isValid,
        true
    );

    assert.equal(
        stored.architecturalReport.isSuccessful,
        false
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
        stored.architecturalReport.status,
        "opening_generation_failed"
    );

    assert.equal(
        stored.architecturalReport.blueprint,
        null
    );

    assert.equal(
        stored.architecturalReport
            .recoveryReport.status,
        "unsupported_failure"
    );

    assert.equal(
        stored.architecturalReport
            .recoveryReport.attempted,
        false
    );


    // ======================================
    // UNLOCK CONCEPTUAL 3D
    // ======================================

    const unlock = await harness.unlock3D();

    assert.equal(unlock.statusCode, 200);

    assert.equal(unlock.body.is3DUnlocked, true);

    assert.equal(unlock.body.alreadyUnlocked, false);

    assert.equal(unlock.body.creditsDeducted, 2);

    assert.equal(unlock.body.creditsCharged, 5);

    assert.equal(unlock.body.remainingCredits, 20);

    assert.equal(await getBalance(), 20);

    const afterUnlock = await harness.getStored();

    assert.equal(afterUnlock.status, "completed");

    assert.equal(afterUnlock.creditStatus, "charged");

    assert.equal(afterUnlock.creditsCharged, 5);

    assert.equal(afterUnlock.is3DUnlocked, true);

    assert.equal(afterUnlock.creditReservedAt, null);

    assert.deepEqual(
        afterUnlock.generatedLayout,
        stored.generatedLayout
    );

    assert.deepEqual(
        afterUnlock.validationReport,
        stored.validationReport
    );

    assert.deepEqual(
        afterUnlock.architecturalReport,
        stored.architecturalReport
    );


    // ======================================
    // REPEATED UNLOCK MUST BE FREE
    // ======================================

    const repeated = await harness.unlock3D();

    assert.equal(repeated.statusCode, 200);

    assert.equal(repeated.body.is3DUnlocked, true);

    assert.equal(repeated.body.alreadyUnlocked, true);

    assert.equal(repeated.body.creditsDeducted, 0);

    assert.equal(repeated.body.creditsCharged, 5);

    assert.equal(repeated.body.remainingCredits, 20);

    assert.equal(await getBalance(), 20);

    assert.equal(harness.calls.generate, 1);

    assert.equal(harness.calls.architecture, 1);

    assert.deepEqual(
        await harness.getStored(),
        afterUnlock
    );

});


// ==========================================
// 5. ARCHITECTURAL EXCEPTION REFUND
// ==========================================

test("5. Restores actual credits after architectural processing throws", async () => {

    const harness = await createHarness({

        async generateArchitecture() {

            throw new Error(
                "Simulated architectural exception."
            );
        }
    });

    const res = await harness.generate();

    assert.equal(res.statusCode, 500);
    assert.equal(res.body.creditsRefunded, 3);

    const stored = await harness.getStored();

    assert.equal(stored.status, "failed");
    assert.equal(stored.creditStatus, "refunded");
    assert.equal(stored.creditsCharged, 0);
    assert.equal(stored.creditReservedAt, null);

    assert.equal(stored.is3DUnlocked, false);

    assert.equal(stored.validationReport.isValid, true);

    assert.equal(await getBalance(), 25);

    assert.equal(
        stored.architecturalReport.status,
        "architectural_blueprint_failed"
    );

    assert.deepEqual(
        stored.generatedLayout,
        harness.originalLayout
    );

    assert.deepEqual(
        stored.validationReport,
        harness.originalValidation
    );

    // Refunded failed blueprints must not unlock 3D.

    const unlock = await harness.unlock3D();

    assert.equal(unlock.statusCode, 409);

    assert.equal(await getBalance(), 25);

    const afterUnlock = await harness.getStored();

    assert.equal(afterUnlock.status, "failed");

    assert.equal(afterUnlock.creditStatus, "refunded");

    assert.equal(afterUnlock.creditsCharged, 0);

    assert.equal(afterUnlock.is3DUnlocked, false);
});


// ==========================================
// 6. FREE REUSE OF RECOVERED BLUEPRINT
// ==========================================

test("6. Reuses persisted recovered geometry without additional charges", async () => {

    const harness = await createHarness();

    const first = await harness.generate();

    assert.equal(first.statusCode, 200);

    const beforeReuse = await harness.getStored();

    const second = await harness.generate();

    assert.equal(second.statusCode, 200);

    assert.equal(
        second.body.reusedExistingLayout,
        true
    );

    assert.equal(second.body.creditsDeducted, 0);

    assert.equal(await getBalance(), 22);

    assert.equal(harness.calls.generate, 1);
    assert.equal(harness.calls.architecture, 1);

    assert.deepEqual(
        await harness.getStored(),
        beforeReuse
    );
});


// ==========================================
// 7. RECOVERED BLUEPRINT 3D UNLOCK
// ==========================================

test("7. Unlocks recovered architecture in 3D for a total of five credits", async () => {

    const harness = await createHarness();

    const generated = await harness.generate();

    assert.equal(generated.statusCode, 200);
    assert.equal(await getBalance(), 22);

    const beforeUnlock = await harness.getStored();

    const unlocked = await harness.unlock3D();

    assert.equal(unlocked.statusCode, 200);
    assert.equal(unlocked.body.is3DUnlocked, true);
    assert.equal(unlocked.body.creditsDeducted, 2);
    assert.equal(unlocked.body.creditsCharged, 5);
    assert.equal(unlocked.body.remainingCredits, 20);

    assert.equal(await getBalance(), 20);

    const stored = await harness.getStored();

    assert.equal(stored.status, "completed");
    assert.equal(stored.creditStatus, "charged");
    assert.equal(stored.creditsCharged, 5);
    assert.equal(stored.is3DUnlocked, true);

    for (const field of [
        "generatedLayout",
        "validationReport",
        "qualityReport",
        "optimizationReport",
        "architecturalReport",
        "generationMetadata",
        "generationAttempts"
    ]) {

        assert.deepEqual(
            stored[field],
            beforeUnlock[field],
            `${field} changed during 3D unlocking.`
        );
    }

    const repeated = await harness.unlock3D();

    assert.equal(repeated.statusCode, 200);
    assert.equal(repeated.body.alreadyUnlocked, true);
    assert.equal(repeated.body.creditsDeducted, 0);

    assert.equal(await getBalance(), 20);
    assert.equal(harness.calls.generate, 1);
    assert.equal(harness.calls.architecture, 1);
});


// ==========================================
// 8. CONCURRENT 3D UNLOCK
// ==========================================

test("8. Concurrent 3D unlocks of recovered architecture charge only once", async () => {

    const harness = await createHarness();

    const generated = await harness.generate();

    assert.equal(generated.statusCode, 200);

    const results = await Promise.all([
        harness.unlock3D(),
        harness.unlock3D()
    ]);

    for (const res of results) {

        assert.equal(res.statusCode, 200);
        assert.equal(res.body.is3DUnlocked, true);
    }

    const deductions = results
        .map(res => res.body.creditsDeducted)
        .sort((a, b) => a - b);

    assert.deepEqual(deductions, [0, 2]);

    assert.equal(await getBalance(), 20);

    const stored = await harness.getStored();

    assert.equal(stored.is3DUnlocked, true);
    assert.equal(stored.creditsCharged, 5);

    assert.equal(
        stored.architecturalReport
            .recoveryReport.recovered,
        true
    );

    assert.equal(harness.calls.generate, 1);
    assert.equal(harness.calls.architecture, 1);
});
