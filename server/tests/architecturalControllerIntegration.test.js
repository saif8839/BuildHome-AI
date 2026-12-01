
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import {
    createGenerationHandlers
} from "../controllers/blueprintController.js";

import {
    validateGeneratedLayout
} from "../services/layoutValidationService.js";

import {
    analyzeLayoutQuality
} from "../services/layoutQualityService.js";

import {
    generateArchitecturalBlueprint
} from "../services/architecturalBlueprintService.js";


// ==========================================
// REAL BLUEPRINT FIXTURE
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

const BLUEPRINT_ID = "507f1f77bcf86cd799439012";
const USER_ID = "507f1f77bcf86cd799439011";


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
// CONTROLLER TEST HARNESS
// ==========================================

const createHarness = ({
    vastuEnabled = false,
    generateArchitecture = generateArchitecturalBlueprint,
    invalidLayout = false
} = {}) => {

    const blueprint = structuredClone(savedBlueprint);

    blueprint._id = BLUEPRINT_ID;
    blueprint.user = USER_ID;
    blueprint.status = "draft";
    blueprint.creditStatus = "none";
    blueprint.creditsCharged = 0;
    blueprint.creditReservedAt = null;
    blueprint.is3DUnlocked = false;

    blueprint.vastu = {
        ...blueprint.vastu,
        enabled: vastuEnabled
    };

    const originalLayout =
        structuredClone(blueprint.generatedLayout);

    const originalValidation =
        validateGeneratedLayout({
            blueprint,
            generatedLayout: originalLayout
        });

    assert.equal(originalValidation.isValid, true);

    const originalQuality =
        analyzeLayoutQuality({
            blueprint,
            generatedLayout: originalLayout,
            validationReport: originalValidation
        });

    const optimizationReport = {
        attempted: false,
        status: "quality_acceptable"
    };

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

    let stored = {
        ...blueprint,
        generatedLayout: null,
        validationReport: null,
        qualityReport: null,
        optimizationReport: null,
        architecturalReport: null,
        generationMetadata: null,
        generationAttempts: [],
        errorMessage: null
    };

    let balance = 25;

    const calls = {
        generate: 0,
        architecture: 0,
        reserve: 0,
        finalize: 0,
        refund: 0
    };

    const events = [];

    const asDocument = value => ({
        ...structuredClone(value),

        toObject() {
            return structuredClone(value);
        }
    });

    const model = {

        async findOne(filter) {

            if (
                filter._id !== BLUEPRINT_ID ||
                filter.user !== USER_ID
            ) {
                return null;
            }

            return asDocument(stored);
        }
    };

    const handlers = createGenerationHandlers({

        model,

        userModel: {},

        async generate() {

            calls.generate++;
            events.push("generate");

            assert.equal(balance, 22);
            assert.equal(stored.status, "generating");

            return {
                isSuccessful: !invalidLayout,

                status: invalidLayout
                    ? "invalid"
                    : "valid",

                generatedLayout:
                    structuredClone(originalLayout),

                validationReport: invalidLayout

                    ? {
                        ...originalValidation,
                        isValid: false
                    }

                    : structuredClone(originalValidation),

                qualityReport:
                    structuredClone(originalQuality),

                optimizationReport:
                    structuredClone(optimizationReport),

                metadata: structuredClone(metadata),

                attempts: structuredClone(attempts)
            };
        },

        async generateArchitecture(input) {

            calls.architecture++;
            events.push("architecture");

            return generateArchitecture(input);
        },

        async reserveCredits({ blueprintId, userId }) {

            calls.reserve++;
            events.push("reserve");

            assert.equal(blueprintId, BLUEPRINT_ID);
            assert.equal(userId, USER_ID);
            assert.equal(stored.status, "draft");

            balance -= 3;

            stored = {
                ...stored,
                status: "generating",
                creditStatus: "reserved",
                creditReservedAt: new Date(),
                creditsCharged: 0
            };

            return asDocument(stored);
        },

        async finalizeCredits({
            blueprintId,
            userId,
            creditReservedAt,
            persistenceData
        }) {

            calls.finalize++;
            events.push("finalize");

            assert.equal(blueprintId, BLUEPRINT_ID);
            assert.equal(userId, USER_ID);

            assert.deepEqual(
                creditReservedAt,
                stored.creditReservedAt
            );

            assert.equal(stored.creditStatus, "reserved");

            assert.equal(
                persistenceData.validationReport.isValid,
                true
            );

            assert.ok(
                persistenceData.generatedLayout
            );

            assert.ok(
                Array.isArray(
                    persistenceData.generatedLayout.floors
                )
            );

            assert.ok(
                persistenceData.generatedLayout.floors.length > 0
            );

            assert.ok(
                persistenceData.generatedLayout.floors.every(
                    floor =>
                        Array.isArray(floor.spaces) &&
                        floor.spaces.length > 0
                )
            );

            assert.notEqual(
                persistenceData.architecturalReport?.status,
                "architectural_blueprint_failed"
            );

            stored = {
                ...stored,
                ...structuredClone(persistenceData),
                status: "completed",
                creditStatus: "charged",
                creditsCharged: 3,
                creditReservedAt: null,
                is3DUnlocked: false
            };

            return asDocument(stored);
        },

        async refundCredits({
            blueprintId,
            userId,
            creditReservedAt,
            persistenceData
        }) {

            calls.refund++;
            events.push("refund");

            assert.equal(blueprintId, BLUEPRINT_ID);
            assert.equal(userId, USER_ID);

            assert.deepEqual(
                creditReservedAt,
                stored.creditReservedAt
            );

            assert.equal(stored.creditStatus, "reserved");

            balance += 3;

            stored = {
                ...stored,
                ...structuredClone(persistenceData),
                status: "failed",
                creditStatus: "refunded",
                creditsCharged: 0,
                creditReservedAt: null,
                is3DUnlocked: false
            };

            return asDocument(stored);
        },

        async unlock3D() {
            assert.fail("Unexpected 3D unlock call.");
        }
    });

    const request = {
        user: {
            _id: USER_ID,
            isActive: true
        },
        params: {
            id: BLUEPRINT_ID
        },
        body: {}
    };

    return {

        calls,
        events,
        originalLayout,
        originalValidation,
        originalQuality,
        optimizationReport,
        metadata,
        attempts,

        getStored() {
            return structuredClone(stored);
        },

        getBalance() {
            return balance;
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
        }
    };
};


// ==========================================
// 1. REAL RECOVERY THROUGH CONTROLLER
// ==========================================

test("1. Recovers the real failed layout and completes generation", async () => {

    const harness = createHarness();

    const res = await harness.generate();
    const stored = harness.getStored();

    assert.equal(res.statusCode, 200);
    assert.equal(stored.status, "completed");

    assert.equal(
        stored.architecturalReport.recoveryReport.recovered,
        true
    );

    assert.equal(
        stored.architecturalReport.recoveryReport.status,
        "recovered"
    );

    assert.notDeepEqual(
        stored.generatedLayout,
        harness.originalLayout
    );

    assert.equal(
        stored.architecturalReport.isReadyForBlueprint,
        true
    );

    assert.equal(harness.calls.generate, 1);
    assert.equal(harness.calls.finalize, 1);
    assert.equal(harness.calls.refund, 0);

    console.log(
        "Accepted correction:",
        stored.architecturalReport.recoveryReport.correction
    );
});


// ==========================================
// 2. FINAL REPORT CONSISTENCY
// ==========================================

test("2. Persists validation and quality for the recovered layout", async () => {

    const harness = createHarness();

    const res = await harness.generate();

    assert.equal(res.statusCode, 200);

    const stored = harness.getStored();

    const validation = validateGeneratedLayout({
        blueprint: stored,
        generatedLayout: stored.generatedLayout
    });

    const quality = analyzeLayoutQuality({
        blueprint: stored,
        generatedLayout: stored.generatedLayout,
        validationReport: validation
    });

    assert.equal(validation.isValid, true);

    assert.deepEqual(
        stored.validationReport,
        validation
    );

    assert.deepEqual(
        stored.qualityReport,
        quality
    );

    assert.equal(
        stored.qualityReport.isSuccessful,
        true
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
});


// ==========================================
// 3. CREDIT FINALIZATION
// ==========================================

test("3. Charges exactly three credits after successful recovery", async () => {

    const harness = createHarness();

    assert.equal(harness.getBalance(), 25);

    const res = await harness.generate();
    const stored = harness.getStored();

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.creditsDeducted, 3);
    assert.equal(harness.getBalance(), 22);

    assert.equal(stored.creditStatus, "charged");
    assert.equal(stored.creditsCharged, 3);
    assert.equal(stored.creditReservedAt, null);
    assert.equal(stored.is3DUnlocked, false);

    assert.deepEqual(
        harness.events,
        [
            "reserve",
            "generate",
            "architecture",
            "finalize"
        ]
    );
});


// ==========================================
// 4. VASTU ENABLED
// ==========================================

test("4. Persists Vastu analysis for the recovered architecture", async () => {

    const harness = createHarness({
        vastuEnabled: true
    });

    const res = await harness.generate();

    assert.equal(res.statusCode, 200);

    const stored = harness.getStored();

    const architecture =
        stored.architecturalReport.blueprint;

    const vastuReport = architecture.vastuReport;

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

    assert.equal(
        stored.architecturalReport.recoveryReport.recovered,
        true
    );

    assert.deepEqual(
        res.body.blueprint.architecturalReport
            .blueprint.vastuReport,
        vastuReport
    );
});


// ==========================================
// 5. VASTU DISABLED
// ==========================================

test("5. Omits Vastu analysis when disabled", async () => {

    const harness = createHarness({
        vastuEnabled: false
    });

    const res = await harness.generate();

    assert.equal(res.statusCode, 200);

    const stored = harness.getStored();

    assert.equal(
        Object.hasOwn(
            stored.architecturalReport.blueprint,
            "vastuReport"
        ),
        false
    );
});


// ==========================================
// 6. HISTORICAL AI METADATA
// ==========================================

test("6. Preserves AI history and marks superseded optimization", async () => {

    const harness = createHarness();

    const res = await harness.generate();

    assert.equal(res.statusCode, 200);

    const stored = harness.getStored();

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

    assert.equal(harness.calls.generate, 1);
});


// ==========================================
// 7. UNSUPPORTED ARCHITECTURAL FAILURE
// ==========================================

test("7. Charges three credits for valid conceptual layouts when architecture cannot be recovered", async () => {

    const harness = createHarness({

        async generateArchitecture() {

            return {
                isSuccessful: false,
                status: "opening_generation_failed",
                isRenderable: false,
                isReadyForBlueprint: false,
                warnings: [],
                errors: ["Simulated opening failure."],
                blueprint: null
            };
        }
    });

    const res = await harness.generate();
    const stored = harness.getStored();

    assert.equal(res.statusCode, 200);

    assert.equal(res.body.creditsDeducted, 3);

    assert.equal(res.body.reusedExistingLayout, false);

    assert.equal(
        res.body.message,
        "Blueprint generated successfully. Architectural review is required."
    );

    assert.equal(stored.status, "completed");
    assert.equal(stored.creditStatus, "charged");
    assert.equal(stored.creditsCharged, 3);

    assert.equal(stored.creditReservedAt, null);
    assert.equal(stored.is3DUnlocked, false);
    assert.equal(stored.errorMessage, null);

    assert.equal(harness.getBalance(), 22);
    assert.equal(harness.calls.generate, 1);
    assert.equal(harness.calls.finalize, 1);
    assert.equal(harness.calls.refund, 0);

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
        stored.architecturalReport.recoveryReport.status,
        "unsupported_failure"
    );

    assert.equal(
        stored.architecturalReport.recoveryReport.attempted,
        false
    );

});


// ==========================================
// 8. ARCHITECTURAL EXCEPTION
// ==========================================

test("8. Refunds credits after architectural processing exception", async () => {

    const harness = createHarness({

        async generateArchitecture() {
            throw new Error(
                "Simulated architectural exception."
            );
        }
    });

    const res = await harness.generate();
    const stored = harness.getStored();

    assert.equal(res.statusCode, 500);
    assert.equal(res.body.creditsRefunded, 3);
    assert.equal(harness.getBalance(), 25);

    assert.equal(stored.status, "failed");

    assert.equal(stored.creditStatus, "refunded");

    assert.equal(stored.creditsCharged, 0);

    assert.equal(stored.validationReport.isValid, true);

    assert.equal(
        stored.architecturalReport.status,
        "architectural_blueprint_failed"
    );

    assert.equal(harness.calls.finalize, 0);
    assert.equal(harness.calls.refund, 1);

    assert.deepEqual(
        stored.generatedLayout,
        harness.originalLayout
    );
});


// ==========================================
// 9. INVALID AI LAYOUT
// ==========================================

test("9. Skips architectural processing for invalid AI layouts", async () => {

    const harness = createHarness({
        invalidLayout: true
    });

    const res = await harness.generate();
    const stored = harness.getStored();

    assert.equal(res.statusCode, 422);
    assert.equal(harness.calls.architecture, 0);
    assert.equal(harness.calls.finalize, 0);
    assert.equal(harness.calls.refund, 1);

    assert.equal(stored.generatedLayout, null);
    assert.equal(stored.architecturalReport, null);
    assert.equal(harness.getBalance(), 25);
});


// ==========================================
// 10. REUSE RECOVERED BLUEPRINT
// ==========================================

test("10. Reuses recovered blueprint without extra credits or AI", async () => {

    const harness = createHarness({
        vastuEnabled: true
    });

    const first = await harness.generate();

    assert.equal(first.statusCode, 200);

    const originalStored = harness.getStored();

    const second = await harness.generate();

    assert.equal(second.statusCode, 200);
    assert.equal(second.body.reusedExistingLayout, true);
    assert.equal(second.body.creditsDeducted, 0);

    assert.equal(harness.getBalance(), 22);
    assert.equal(harness.calls.generate, 1);
    assert.equal(harness.calls.architecture, 1);
    assert.equal(harness.calls.reserve, 1);
    assert.equal(harness.calls.finalize, 1);

    assert.deepEqual(
        harness.getStored(),
        originalStored
    );
});


// ==========================================
// 11. RETRIEVE RECOVERED BLUEPRINT
// ==========================================

test("11. Retrieves recovered geometry and reports without reprocessing", async () => {

    const harness = createHarness({
        vastuEnabled: true
    });

    const generated = await harness.generate();

    assert.equal(generated.statusCode, 200);

    const stored = harness.getStored();

    const res = await harness.retrieve();

    assert.equal(res.statusCode, 200);

    assert.deepEqual(
        res.body.blueprint.generatedLayout,
        stored.generatedLayout
    );

    assert.deepEqual(
        res.body.blueprint.architecturalReport,
        stored.architecturalReport
    );

    assert.deepEqual(
        res.body.blueprint.validationReport,
        stored.validationReport
    );

    assert.deepEqual(
        res.body.blueprint.qualityReport,
        stored.qualityReport
    );

    assert.equal(harness.calls.generate, 1);
    assert.equal(harness.calls.architecture, 1);
    assert.equal(harness.getBalance(), 22);
});
