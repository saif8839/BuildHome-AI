import test from "node:test";
import assert from "node:assert/strict";

import {
    compareLayoutCandidates,
    evaluateOptimizationEligibility
} from "../services/layoutOptimizationService.js";

import {
    DEFAULT_QUALITY_OPTIONS
} from "../services/layoutQualityService.js";


// ==========================================
// TEST FIXTURES
// ==========================================

const createFloor = (
    floorIndex,
    occupiedArea,
    circulationArea,
    qualityScore = 60
) => ({

    floorIndex,

    name: `Floor ${floorIndex}`,

    occupiedArea,

    horizontalCirculationArea: circulationArea,

    horizontalCirculationPercentage:
        (circulationArea / occupiedArea) * 100,

    qualityScore,

    classificationIssueCount: 0,

    roomProportionIssueCount: 0,

    theoreticalAreaSavings: Math.max(
        0,
        circulationArea - occupiedArea * 0.1
    )
});


const createCandidate = floors => {

    const occupiedArea = floors.reduce(
        (total, floor) => total + floor.occupiedArea,
        0
    );

    const circulationArea = floors.reduce(
        (total, floor) =>
            total + floor.horizontalCirculationArea,
        0
    );

    const qualityScore = floors.reduce(
        (total, floor) =>
            total + floor.qualityScore * floor.occupiedArea,
        0
    ) / occupiedArea;

    return {

        generatedLayout: {

            schemaVersion: "1.0",

            unit: "ft",

            floors: floors.map(floor => ({

                floorIndex: floor.floorIndex,

                name: floor.name
            }))
        },

        validationReport: {

            isValid: true,

            status: "valid",

            errors: [],

            warnings: []
        },

        qualityReport: {

            isSuccessful: true,

            qualityScore,

            floorAnalysis: floors,

            options: {
                ...DEFAULT_QUALITY_OPTIONS
            },

            summary: {

                totalOccupiedArea: occupiedArea,

                totalHorizontalCirculationArea:
                    circulationArea,

                horizontalCirculationPercentage:
                    (circulationArea / occupiedArea) * 100,

                totalClassificationIssues: 0,

                totalRoomProportionIssues: 0
            }
        }
    };
};


const compare = (originalFloors, optimizedFloors) => {

    return compareLayoutCandidates({

        originalCandidate:
            createCandidate(originalFloors),

        optimizedCandidate:
            createCandidate(optimizedFloors)
    });
};


// ==========================================
// ABSOLUTE CIRCULATION PROTECTION TESTS
// ==========================================

test("Rejects percentage improvement without actual area reduction", () => {

    const result = compare(

        [createFloor(0, 800, 240, 60)],

        [createFloor(0, 1000, 240, 72)]
    );

    assert.equal(result.acceptOptimized, false);

    assert.equal(result.selectedCandidate, "original");

    assert.equal(
        result.reason,
        "no_absolute_circulation_improvement"
    );

    assert.equal(
        result.comparison.circulationAreaImprovement,
        0
    );
});


test("Rejects increased hallway area despite lower circulation percentage", () => {

    const result = compare(

        [createFloor(0, 800, 240, 60)],

        [createFloor(0, 1200, 260, 76)]
    );

    assert.equal(result.acceptOptimized, false);

    assert.equal(
        result.reason,
        "circulation_area_regression"
    );

    assert.equal(
        result.comparison.circulationAreaImprovement,
        -20
    );
});


test("Accepts genuine horizontal circulation reduction", () => {

    const result = compare(

        [createFloor(0, 800, 240, 60)],

        [createFloor(0, 800, 120, 90)]
    );

    assert.equal(result.acceptOptimized, true);

    assert.equal(result.selectedCandidate, "optimized");

    assert.equal(
        result.comparison.circulationAreaImprovement,
        120
    );
});


test("Rejects quality score improvement with unchanged hallway area", () => {

    const result = compare(

        [createFloor(0, 800, 240, 55)],

        [createFloor(0, 800, 240, 60)]
    );

    assert.equal(result.acceptOptimized, false);

    assert.equal(
        result.reason,
        "no_absolute_circulation_improvement"
    );
});


test("Preserves unchanged candidate rejection reason", () => {

    const result = compare(

        [createFloor(0, 800, 240, 60)],

        [createFloor(0, 800, 240, 60)]
    );

    assert.equal(result.acceptOptimized, false);

    assert.equal(
        result.reason,
        "insufficient_improvement"
    );
});


test("Rejects absolute circulation regression on an individual floor", () => {

    const result = compare(

        [
            createFloor(0, 800, 240, 60),
            createFloor(1, 800, 200, 70)
        ],

        [
            createFloor(0, 800, 120, 90),
            createFloor(1, 1000, 220, 76)
        ]
    );

    assert.equal(result.acceptOptimized, false);

    assert.equal(
        result.reason,
        "floor_circulation_area_regression"
    );

    assert.equal(
        result.comparison.circulationAreaImprovement,
        100
    );
});


test("Accepts genuine circulation improvement across multiple floors", () => {

    const result = compare(

        [
            createFloor(0, 800, 240, 60),
            createFloor(1, 800, 200, 70)
        ],

        [
            createFloor(0, 800, 120, 90),
            createFloor(1, 800, 100, 95)
        ]
    );

    assert.equal(result.acceptOptimized, true);

    assert.equal(
        result.comparison.circulationAreaImprovement,
        220
    );
});


test("Allows an unchanged efficient floor when another floor improves", () => {

    const result = compare(

        [
            createFloor(0, 800, 240, 60),
            createFloor(1, 800, 80, 100)
        ],

        [
            createFloor(0, 800, 120, 90),
            createFloor(1, 800, 80, 100)
        ]
    );

    assert.equal(result.acceptOptimized, true);

    assert.equal(
        result.comparison.circulationAreaImprovement,
        120
    );
});


// ==========================================
// ABSOLUTE AREA METADATA TESTS
// ==========================================

test("Returns building-level absolute circulation metrics", () => {

    const result = compare(

        [createFloor(0, 800, 240, 60)],

        [createFloor(0, 800, 120, 90)]
    );

    assert.equal(
        result.comparison.originalCirculationArea,
        240
    );

    assert.equal(
        result.comparison.optimizedCirculationArea,
        120
    );

    assert.equal(
        result.comparison.circulationAreaImprovement,
        120
    );
});


test("Returns individual floor absolute circulation metrics", () => {

    const result = compare(

        [createFloor(0, 800, 240, 60)],

        [createFloor(0, 800, 120, 90)]
    );

    const floor = result.comparison.floorComparisons[0];

    assert.equal(floor.floorIndex, 0);

    assert.equal(floor.originalCirculationArea, 240);

    assert.equal(floor.optimizedCirculationArea, 120);

    assert.equal(floor.circulationAreaImprovement, 120);
});


// ==========================================
// INVALID AREA METRIC TESTS
// ==========================================

test("Rejects original candidate with missing circulation area", () => {

    const original = createCandidate([
        createFloor(0, 800, 240, 60)
    ]);

    const optimized = createCandidate([
        createFloor(0, 800, 120, 90)
    ]);

    delete original.qualityReport
        .floorAnalysis[0].horizontalCirculationArea;

    const result = compareLayoutCandidates({

        originalCandidate: original,

        optimizedCandidate: optimized
    });

    assert.equal(result.acceptOptimized, false);

    assert.equal(
        result.reason,
        "invalid_original_candidate"
    );
});


test("Rejects optimized candidate with negative circulation area", () => {

    const original = createCandidate([
        createFloor(0, 800, 240, 60)
    ]);

    const optimized = createCandidate([
        createFloor(0, 800, 120, 90)
    ]);

    optimized.qualityReport.floorAnalysis[0]
        .horizontalCirculationArea = -10;

    const result = compareLayoutCandidates({

        originalCandidate: original,

        optimizedCandidate: optimized
    });

    assert.equal(result.acceptOptimized, false);

    assert.equal(
        result.reason,
        "invalid_optimized_quality"
    );
});


test("Rejects circulation area exceeding occupied area", () => {

    const original = createCandidate([
        createFloor(0, 800, 240, 60)
    ]);

    const optimized = createCandidate([
        createFloor(0, 800, 120, 90)
    ]);

    optimized.qualityReport.floorAnalysis[0]
        .horizontalCirculationArea = 900;

    const result = compareLayoutCandidates({

        originalCandidate: original,

        optimizedCandidate: optimized
    });

    assert.equal(result.acceptOptimized, false);

    assert.equal(
        result.reason,
        "invalid_optimized_quality"
    );
});


test("Rejects invalid occupied area metrics", () => {

    for (const value of [
        0,
        -100,
        NaN,
        Infinity,
        undefined,
        "800"
    ]) {

        const original = createCandidate([
            createFloor(0, 800, 240, 60)
        ]);

        const optimized = createCandidate([
            createFloor(0, 800, 120, 90)
        ]);

        optimized.qualityReport.floorAnalysis[0]
            .occupiedArea = value;

        const result = compareLayoutCandidates({

            originalCandidate: original,

            optimizedCandidate: optimized
        });

        assert.equal(result.acceptOptimized, false);

        assert.equal(
            result.reason,
            "invalid_optimized_quality"
        );
    }
});


test("Rejects non-finite circulation area metrics", () => {

    for (const value of [
        NaN,
        Infinity,
        -Infinity,
        undefined,
        "120"
    ]) {

        const original = createCandidate([
            createFloor(0, 800, 240, 60)
        ]);

        const optimized = createCandidate([
            createFloor(0, 800, 120, 90)
        ]);

        optimized.qualityReport.floorAnalysis[0]
            .horizontalCirculationArea = value;

        const result = compareLayoutCandidates({

            originalCandidate: original,

            optimizedCandidate: optimized
        });

        assert.equal(result.acceptOptimized, false);

        assert.equal(
            result.reason,
            "invalid_optimized_quality"
        );
    }
});


test("Rejects optimization eligibility when absolute area metrics are invalid", () => {

    const candidate = createCandidate([
        createFloor(0, 800, 240, 60)
    ]);

    candidate.qualityReport.floorAnalysis[0]
        .horizontalCirculationArea = -20;

    const result = evaluateOptimizationEligibility({

        validationReport:
            candidate.validationReport,

        qualityReport:
            candidate.qualityReport,

        remainingGenerationAttempts: 1,

        optimizationAttemptsUsed: 0,

        customOptions: {
            enabled: true
        }
    });

    assert.equal(result.isEligible, false);

    assert.equal(
        result.reason,
        "quality_not_available"
    );
});


// ==========================================
// IRREGULAR PLOT SCENARIO
// ==========================================

test("Rejects artificial improvement in irregular plot scenario", () => {

    const result = compare(

        [createFloor(0, 953, 288, 60)],

        [createFloor(0, 1029, 288, 64)]
    );

    assert.equal(result.acceptOptimized, false);

    assert.equal(
        result.reason,
        "no_absolute_circulation_improvement"
    );
});


test("Accepts genuine hallway reduction in irregular plot scenario", () => {

    const result = compare(

        [createFloor(0, 953, 288, 60)],

        [createFloor(0, 953, 120, 94)]
    );

    assert.equal(result.acceptOptimized, true);

    assert.equal(
        result.comparison.circulationAreaImprovement,
        168
    );
});