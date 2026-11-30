
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import {
    processArchitecturalLayout
} from "../services/architecturalProcessingService.js";

import {
    validateGeneratedLayout
} from "../services/layoutValidationService.js";

import {
    analyzeLayoutQuality
} from "../services/layoutQualityService.js";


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

const createInput = (enabled = true) => {

    const blueprint =
        structuredClone(savedBlueprint);

    blueprint.vastu = {

        ...blueprint.vastu,

        enabled

    };

    const generatedLayout =
        structuredClone(blueprint.generatedLayout);

    const validationReport =
        validateGeneratedLayout({

            blueprint,

            generatedLayout

        });

    assert.equal(validationReport.isValid, true);

    const qualityReport = analyzeLayoutQuality({

        blueprint,

        generatedLayout,

        validationReport

    });

    return {

        blueprint,

        generatedLayout,

        validationReport,

        qualityReport

    };

};


// ==========================================
// MOCK ARCHITECTURAL REPORTS
// ==========================================

const createReadyReport = () => ({

    isSuccessful: true,

    status: "completed",

    isRenderable: true,

    isReadyForBlueprint: true,

    isStructurallyVerified: false,

    isBuildingCodeVerified: false,

    warnings: [],

    errors: [],

    blueprint: {

        unit: "ft",

        floors: [

            {

                floorIndex: 0,

                spaces: [],

                walls: []

            }

        ]

    }

});


const createFailedReport = () => ({

    isSuccessful: false,

    status: "wall_geometry_not_ready",

    isRenderable: false,

    isReadyForBlueprint: false,

    warnings: [

        {

            code: "INSUFFICIENT_USABLE_ROOM_AREA",

            spaceType: "bedroom",

            minimumArea: 120

        }

    ],

    errors: [],

    blueprint: null

});


const unexpectedCall = () => {

    assert.fail("Unexpected service call.");

};


// ==========================================
// REAL ARCHITECTURAL INTEGRATION TESTS
// ==========================================

test("1. Recovers the real failed blueprint", async () => {

    const result = await processArchitecturalLayout(

        createInput(false)

    );

    assert.equal(result.isSuccessful, true);

    assert.equal(result.status, "recovered");

    assert.equal(
        result.recoveryReport.attempted,
        true
    );

    assert.equal(
        result.recoveryReport.recovered,
        true
    );

    assert.equal(
        result.architecturalReport.isReadyForBlueprint,
        true
    );

    console.log(
        "\nAccepted recovery:",
        result.recoveryReport.correction
    );

});


test("2. Returns corrected layout and updated reports", async () => {

    const input = createInput(false);

    const result =
        await processArchitecturalLayout(input);

    assert.equal(result.isSuccessful, true);

    assert.notDeepEqual(

        result.generatedLayout,

        input.generatedLayout

    );

    assert.equal(
        result.validationReport.isValid,
        true
    );

    assert.equal(
        result.qualityReport.isSuccessful,
        true
    );

    const freshValidation =
        validateGeneratedLayout({

            blueprint: input.blueprint,

            generatedLayout: result.generatedLayout

        });

    assert.deepEqual(

        result.validationReport,

        freshValidation

    );

    const freshQuality = analyzeLayoutQuality({

        blueprint: input.blueprint,

        generatedLayout: result.generatedLayout,

        validationReport: freshValidation

    });

    assert.equal(

        result.qualityReport.qualityScore,

        freshQuality.qualityScore

    );

});


test("3. Generates real Vastu analysis after recovery", async () => {

    const result = await processArchitecturalLayout(

        createInput(true)

    );

    assert.equal(result.isSuccessful, true);

    assert.equal(
        result.recoveryReport.recovered,
        true
    );

    const vastuReport =

        result.architecturalReport
            .blueprint.vastuReport;

    assert.equal(vastuReport.enabled, true);

    assert.equal(vastuReport.isSuccessful, true);

    assert.equal(vastuReport.floors.length, 1);

    assert.equal(

        vastuReport.floors[0].zones.length,

        9

    );

    assert.equal(

        vastuReport.floors[0].roomAnalysis.length,

        result.generatedLayout.floors[0].spaces.length

    );

    assert.ok(
        vastuReport.floors[0].brahmasthan
    );

    console.log(

        "\nVastu summary:",

        vastuReport.floors[0].summary

    );

    console.table(

        vastuReport.floors[0].roomAnalysis.map(

            room => ({

                room: room.name,

                direction: room.actualDirection,

                zone: room.zoneName,

                preferred: room.preferredDirections.join(", "),

                aligned: room.isAligned

            })

        )

    );

});


test("4. Vastu analysis uses final corrected room areas", async () => {

    const result = await processArchitecturalLayout(

        createInput(true)

    );

    assert.equal(result.isSuccessful, true);

    const architecture =

        result.architecturalReport.blueprint;

    const vastuFloor =

        architecture.vastuReport.floors[0];

    for (const room of vastuFloor.roomAnalysis) {

        const architecturalSpace =

            architecture.floors[0].spaces.find(

                space => space.id === room.spaceId

            );

        assert.ok(architecturalSpace);

        assert.ok(

            Math.abs(

                room.usableArea -

                architecturalSpace.usableArea

            ) < 0.001,

            `Usable area mismatch: ${room.spaceId}`

        );

    }

});


test("5. Disabled Vastu adds no report", async () => {

    let vastuCalls = 0;

    const result = await processArchitecturalLayout({

        ...createInput(false),

        analyzeVastu: () => {

            vastuCalls++;

            return null;

        }

    });

    assert.equal(result.isSuccessful, true);

    assert.equal(vastuCalls, 0);

    assert.equal(

        Object.hasOwn(

            result.architecturalReport.blueprint,

            "vastuReport"

        ),

        false

    );

});


test("6. Processing preserves original input data", async () => {

    const input = createInput(true);

    const snapshot = structuredClone(input);

    await processArchitecturalLayout(input);

    assert.deepEqual(input, snapshot);

});


// ==========================================
// READY ARCHITECTURE TESTS
// ==========================================

test("7. Already ready architecture skips recovery", async () => {

    const input = createInput(false);

    let recoveryCalls = 0;

    const result = await processArchitecturalLayout({

        ...input,

        generateArchitecture: createReadyReport,

        recoverArchitecture: () => {

            recoveryCalls++;

            return null;

        }

    });

    assert.equal(result.isSuccessful, true);

    assert.equal(result.status, "completed");

    assert.equal(recoveryCalls, 0);

    assert.equal(

        result.recoveryReport.status,

        "not_required"

    );

    assert.deepEqual(

        result.generatedLayout,

        input.generatedLayout

    );

});


test("8. A genuinely recovered layout needs no further recovery", async () => {

    const input = createInput(false);

    const first =
        await processArchitecturalLayout(input);

    assert.equal(first.isSuccessful, true);

    const second = await processArchitecturalLayout({

        ...input,

        generatedLayout: first.generatedLayout,

        validationReport: first.validationReport,

        qualityReport: first.qualityReport

    });

    assert.equal(second.isSuccessful, true);

    assert.equal(

        second.recoveryReport.attempted,

        false

    );

    assert.deepEqual(

        second.generatedLayout,

        first.generatedLayout

    );

});


// ==========================================
// FAILURE HANDLING TESTS
// ==========================================

test("9. Unsuccessful recovery preserves original layout", async () => {

    const input = createInput(false);

    const result = await processArchitecturalLayout({

        ...input,

        generateArchitecture: createFailedReport,

        recoverArchitecture: () => ({

            isSuccessful: false,

            recovered: false,

            status: "recovery_exhausted",

            attempts: [

                { status: "rejected" }

            ]

        })

    });

    assert.equal(result.isSuccessful, false);

    assert.equal(

        result.status,

        "architecture_not_ready"

    );

    assert.equal(

        result.recoveryReport.attempted,

        true

    );

    assert.equal(

        result.recoveryReport.recovered,

        false

    );

    assert.equal(

        result.recoveryReport.status,

        "recovery_exhausted"

    );

    assert.deepEqual(

        result.generatedLayout,

        input.generatedLayout

    );

});


test("10. Unsupported architectural failures skip recovery", async () => {

    let recoveryCalls = 0;

    const result = await processArchitecturalLayout({

        ...createInput(false),

        generateArchitecture: () => ({

            ...createFailedReport(),

            status: "opening_generation_failed",

            warnings: []

        }),

        recoverArchitecture: () => {

            recoveryCalls++;

            return null;

        }

    });

    assert.equal(result.isSuccessful, false);

    assert.equal(recoveryCalls, 0);

    assert.equal(

        result.recoveryReport.status,

        "unsupported_failure"

    );

});


test("11. Rejects false recovery success claims", async () => {

    const input = createInput(false);

    const result = await processArchitecturalLayout({

        ...input,

        generateArchitecture: createFailedReport,

        recoverArchitecture: () => ({

            isSuccessful: true,

            recovered: true,

            generatedLayout: input.generatedLayout,

            validationReport: {

                isValid: false

            },

            qualityReport: {

                isSuccessful: true

            },

            architecturalReport: createReadyReport()

        })

    });

    assert.equal(result.isSuccessful, false);

    assert.equal(

        result.recoveryReport.status,

        "invalid_recovery_result"

    );

});


test("12. Recovery exceptions fail safely", async () => {

    const result = await processArchitecturalLayout({

        ...createInput(false),

        generateArchitecture: createFailedReport,

        recoverArchitecture: () => {

            throw new Error("Simulated recovery failure.");

        }

    });

    assert.equal(result.isSuccessful, false);

    assert.equal(

        result.recoveryReport.status,

        "recovery_failed"

    );

});


test("13. Architectural generation exceptions fail safely", async () => {

    const result = await processArchitecturalLayout({

        ...createInput(false),

        generateArchitecture: () => {

            throw new Error("Simulated architecture failure.");

        }

    });

    assert.equal(result.isSuccessful, false);

    assert.equal(

        result.architecturalReport.status,

        "architectural_blueprint_failed"

    );

});


test("14. Malformed architectural reports are rejected", async () => {

    const result = await processArchitecturalLayout({

        ...createInput(false),

        generateArchitecture: () => ({

            status: "completed"

        })

    });

    assert.equal(result.isSuccessful, false);

    assert.equal(

        result.architecturalReport.isReadyForBlueprint,

        false

    );

});


// ==========================================
// OPTIONAL VASTU FAILURE TESTS
// ==========================================

test("15. Vastu failure does not invalidate ready architecture", async () => {

    const result = await processArchitecturalLayout({

        ...createInput(true),

        generateArchitecture: createReadyReport,

        analyzeVastu: () => {

            throw new Error("Simulated Vastu failure.");

        }

    });

    assert.equal(result.isSuccessful, true);

    assert.equal(

        result.architecturalReport.isReadyForBlueprint,

        true

    );

    const vastuReport =

        result.architecturalReport.blueprint.vastuReport;

    assert.equal(vastuReport.isSuccessful, false);

    assert.equal(

        vastuReport.status,

        "vastu_analysis_failed"

    );

});


test("16. Malformed Vastu reports are handled safely", async () => {

    const result = await processArchitecturalLayout({

        ...createInput(true),

        generateArchitecture: createReadyReport,

        analyzeVastu: () => null

    });

    assert.equal(result.isSuccessful, true);

    assert.equal(

        result.architecturalReport.blueprint
            .vastuReport.isSuccessful,

        false

    );

});


test("17. Vastu is not analyzed for failed architecture", async () => {

    let vastuCalls = 0;

    const result = await processArchitecturalLayout({

        ...createInput(true),

        generateArchitecture: createFailedReport,

        recoverArchitecture: () => ({

            isSuccessful: false,

            recovered: false,

            status: "recovery_exhausted"

        }),

        analyzeVastu: () => {

            vastuCalls++;

            return null;

        }

    });

    assert.equal(result.isSuccessful, false);

    assert.equal(vastuCalls, 0);

});


// ==========================================
// INPUT AND OUTPUT SAFETY
// ==========================================

test("18. Invalid layout input skips architectural processing", async () => {

    let architectureCalls = 0;

    const result = await processArchitecturalLayout({

        ...createInput(false),

        validationReport: {

            isValid: false

        },

        generateArchitecture: () => {

            architectureCalls++;

            return createReadyReport();

        }

    });

    assert.equal(result.isSuccessful, false);

    assert.equal(result.status, "invalid_input");

    assert.equal(architectureCalls, 0);

});


test("19. Complete processing result is JSON serializable", async () => {

    const result = await processArchitecturalLayout(

        createInput(true)

    );

    assert.equal(result.isSuccessful, true);

    const serialized = JSON.stringify(result);

    const parsed = JSON.parse(serialized);

    assert.deepEqual(parsed, result);

});


test("20. Repeated processing produces identical results", async () => {

    const input = createInput(true);

    const first =
        await processArchitecturalLayout(input);

    const second =
        await processArchitecturalLayout(input);

    assert.equal(first.isSuccessful, true);

    assert.equal(second.isSuccessful, true);

    assert.deepEqual(

        first.generatedLayout,

        second.generatedLayout

    );

    assert.deepEqual(

        first.recoveryReport,

        second.recoveryReport

    );

    assert.deepEqual(

        first.architecturalReport.blueprint.vastuReport,

        second.architecturalReport.blueprint.vastuReport

    );

});
