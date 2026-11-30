
import fs from "node:fs";

import test from "node:test";

import assert from "node:assert/strict";

import {

    recoverArchitecturalLayout

} from "../services/architecturalRecoveryService.js";


// ==========================================
// LOAD REAL FAILED BLUEPRINT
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

const createFixture = () => {

    const blueprint = structuredClone(

        savedResponse.blueprint ?? savedResponse

    );

    return {

        blueprint,

        generatedLayout: structuredClone(

            blueprint.generatedLayout

        )

    };

};


// ==========================================
// TEST 1
// ==========================================

test(

    "1. Recovers the real failed architectural layout",

    () => {

        const result = recoverArchitecturalLayout(

            createFixture()

        );

        assert.equal(

            result.isSuccessful,

            true,

            JSON.stringify(result.attempts)

        );

        assert.equal(result.recovered, true);

        assert.equal(result.status, "recovered");

        assert.equal(

            result.validationReport.isValid,

            true

        );

        assert.equal(

            result.architecturalReport
                .isReadyForBlueprint,

            true

        );

        assert.equal(

            result.architecturalReport.isRenderable,

            true

        );

    }

);


// ==========================================
// TEST 2
// ==========================================

test(

    "2. Recovery preserves original input data",

    () => {

        const fixture = createFixture();

        const snapshot = structuredClone(fixture);

        recoverArchitecturalLayout(fixture);

        assert.deepEqual(fixture, snapshot);

    }

);


// ==========================================
// TEST 3
// ==========================================

test(

    "3. Recovery preserves room identities and quantities",

    () => {

        const fixture = createFixture();

        const result =
            recoverArchitecturalLayout(fixture);

        assert.equal(result.recovered, true);

        const originalRooms =
            fixture.generatedLayout.floors.flatMap(

                floor => floor.spaces.map(

                    space => ({

                        id: space.id,

                        name: space.name,

                        spaceType: space.spaceType

                    })

                )

            );

        const recoveredRooms =
            result.generatedLayout.floors.flatMap(

                floor => floor.spaces.map(

                    space => ({

                        id: space.id,

                        name: space.name,

                        spaceType: space.spaceType

                    })

                )

            );

        assert.deepEqual(

            recoveredRooms,

            originalRooms

        );

    }

);


// ==========================================
// TEST 4
// ==========================================

test(

    "4. Already ready layouts are not modified",

    () => {

        const fixture = createFixture();

        const first =
            recoverArchitecturalLayout(fixture);

        assert.equal(first.recovered, true);

        const second =
            recoverArchitecturalLayout({

                blueprint: fixture.blueprint,

                generatedLayout:
                    first.generatedLayout

            });

        assert.equal(second.isSuccessful, true);

        assert.equal(second.recovered, false);

        assert.equal(second.status, "already_ready");

        assert.equal(second.attempts.length, 0);

        assert.deepEqual(

            second.generatedLayout,

            first.generatedLayout

        );

    }

);


// ==========================================
// TEST 5
// ==========================================

test(

    "5. Recovery respects candidate attempt limits",

    () => {

        const result =
            recoverArchitecturalLayout({

                ...createFixture(),

                customOptions: {

                    maxCandidates: 1

                }

            });

        assert.ok(result.attempts.length <= 1);

        assert.equal(result.recovered, false);

        assert.equal(

            result.status,

            "candidate_limit_reached"

        );

    }

);


// ==========================================
// TEST 6
// ==========================================

test(

    "6. Insufficient adjustment range fails safely",

    () => {

        const fixture = createFixture();

        const result =
            recoverArchitecturalLayout({

                ...fixture,

                customOptions: {

                    maximumShiftFt: 0.1,

                    shiftStepFt: 0.1

                }

            });

        assert.equal(result.recovered, false);

        assert.deepEqual(

            result.generatedLayout,

            fixture.generatedLayout

        );

    }

);


// ==========================================
// TEST 7
// ==========================================

test(

    "7. Invalid original layouts are not recovered",

    () => {

        const fixture = createFixture();

        fixture.generatedLayout.floors[0]
            .spaces[0].boundary = [];

        const result =
            recoverArchitecturalLayout(fixture);

        assert.equal(result.recovered, false);

        assert.equal(

            result.status,

            "invalid_original_layout"

        );

        assert.equal(result.attempts.length, 0);

    }

);


// ==========================================
// TEST 8
// ==========================================

test(

    "8. Invalid recovery options fail safely",

    () => {

        const result =
            recoverArchitecturalLayout({

                ...createFixture(),

                customOptions: {

                    maxCandidates: -1

                }

            });

        assert.equal(result.isSuccessful, false);

        assert.equal(result.status, "recovery_failed");

        assert.ok(result.errors.length > 0);

    }

);


// ==========================================
// TEST 9
// ==========================================

test(

    "9. Recovery produces updated validation and quality reports",

    () => {

        const result =
            recoverArchitecturalLayout(

                createFixture()

            );

        assert.equal(result.recovered, true);

        assert.equal(

            result.validationReport.isValid,

            true

        );

        assert.equal(

            result.qualityReport.isSuccessful,

            true

        );

        assert.ok(

            Number.isFinite(

                result.qualityReport.qualityScore

            )

        );

    }

);


// ==========================================
// TEST 10
// ==========================================

test(

    "10. Recovery records the accepted correction",

    () => {

        const result =
            recoverArchitecturalLayout(

                createFixture()

            );

        assert.equal(result.recovered, true);

        assert.ok(result.correction);

        assert.ok(

            result.correction.shift > 0

        );

        assert.ok(

            result.correction.shift <= 2

        );

        assert.ok(

            result.correction
                .affectedSpaces.length >= 2

        );

        assert.equal(

            result.attempts.at(-1).status,

            "accepted"

        );

        console.log("\nAccepted correction:");

        console.dir(

            result.correction,

            { depth: null }

        );

        console.log("\nRecovery attempts:");

        console.table(

            result.attempts.map(attempt => ({

                side: attempt.side,

                shift: attempt.shift,

                status: attempt.status

            }))

        );

        console.log("\nArchitectural summary:");

        console.dir(

            result.architecturalReport.summary,

            { depth: null }

        );

    }

);


// ==========================================
// TEST 11
// ==========================================

test(

    "11. Repeated recovery is deterministic",

    () => {

        const first =
            recoverArchitecturalLayout(

                createFixture()

            );

        const second =
            recoverArchitecturalLayout(

                createFixture()

            );

        assert.equal(first.recovered, true);

        assert.equal(second.recovered, true);

        assert.deepEqual(

            first.generatedLayout,

            second.generatedLayout

        );

        assert.deepEqual(

            first.correction,

            second.correction

        );

    }

);


// ==========================================
// TEST 12
// ==========================================

test(

    "12. Recovery result is JSON serializable",

    () => {

        const result =
            recoverArchitecturalLayout(

                createFixture()

            );

        assert.equal(result.recovered, true);

        const restored = JSON.parse(

            JSON.stringify(result)

        );

        assert.equal(restored.recovered, true);

        assert.equal(

            restored.architecturalReport
                .isReadyForBlueprint,

            true

        );

    }

);

