import test from "node:test";

import assert from "node:assert/strict";

import {
    DEFAULT_QUALITY_OPTIONS
} from "../services/layoutQualityService.js";

import {
    DEFAULT_OPTIMIZATION_OPTIONS,
    evaluateOptimizationEligibility,
    compareLayoutCandidates
} from "../services/layoutOptimizationService.js";


// ==========================================
// TEST HELPERS
// ==========================================

const createQualityReport = (
    percentages = [30],
    overrides = {}
) => {

    const floorAnalysis = percentages.map(
        (percentage, floorIndex) => ({

            floorIndex,

            name: `Floor ${floorIndex}`,

            occupiedArea: 1000,

            horizontalCirculationArea:
                percentage * 10,

            horizontalCirculationPercentage:
                percentage,

            qualityScore:
                100 - Math.min(
                    40,
                    Math.max(0, percentage - 10) * 2
                ),

            classificationIssueCount: 0,

            roomProportionIssueCount: 0,

            theoreticalAreaSavings:
                Math.max(0, percentage - 10) * 10
        })
    );

    const average = values =>
        values.reduce(
            (total, value) => total + value,
            0
        ) / values.length;

    return {

        isSuccessful: true,

        qualityScore: average(
            floorAnalysis.map(
                floor => floor.qualityScore
            )
        ),

        floorAnalysis,

        summary: {

            horizontalCirculationPercentage:
                average(percentages),

            totalClassificationIssues: 0,

            totalRoomProportionIssues: 0
        },

        options: {
            ...DEFAULT_QUALITY_OPTIONS
        },

        ...overrides
    };
};


const createCandidate = (
    percentages = [30]
) => ({

    generatedLayout: {

        floors: percentages.map(
            (_, floorIndex) => ({
                floorIndex
            })
        )
    },

    validationReport: {
        isValid: true
    },

    qualityReport:
        createQualityReport(percentages)
});


const evaluate = (overrides = {}) => {

    return evaluateOptimizationEligibility({

        validationReport: {
            isValid: true
        },

        qualityReport:
            createQualityReport([30]),

        remainingGenerationAttempts: 1,

        optimizationAttemptsUsed: 0,

        customOptions: {
            enabled: true
        },

        ...overrides
    });
};


const compare = (
    originalCandidate,
    optimizedCandidate,
    customOptions = {}
) => {

    return compareLayoutCandidates({

        originalCandidate,

        optimizedCandidate,

        customOptions
    });
};


// ==========================================
// DEFAULT CONFIGURATION
// ==========================================

test("Exports correct optimization defaults", () => {

    assert.deepEqual(
        DEFAULT_OPTIMIZATION_OPTIONS,
        {
            enabled: false,
            maxOptimizationAttempts: 1,
            minimumQualityScoreImprovement: 2,
            minimumCirculationImprovement: 2,
            severeCirculationPercentage: 20
        }
    );

    assert.equal(
        Object.isFrozen(
            DEFAULT_OPTIMIZATION_OPTIONS
        ),
        true
    );
});


// ==========================================
// OPTIMIZATION ELIGIBILITY TESTS
// ==========================================

test("Disables automatic optimization by default", () => {

    const result = evaluate({
        customOptions: {}
    });

    assert.equal(result.isEligible, false);

    assert.equal(
        result.reason,
        "optimization_disabled"
    );
});


test("Rejects invalid optimization configuration", () => {

    const result = evaluate({

        customOptions: {
            enabled: true,
            maxOptimizationAttempts: 2
        }
    });

    assert.equal(result.isEligible, false);

    assert.equal(
        result.reason,
        "invalid_options"
    );

    assert.ok(result.errors.length > 0);
});


test("Rejects geometrically invalid layouts", () => {

    const result = evaluate({

        validationReport: {
            isValid: false
        }
    });

    assert.equal(result.isEligible, false);

    assert.equal(
        result.reason,
        "invalid_geometry"
    );
});


test("Rejects unsuccessful quality reports", () => {

    const result = evaluate({

        qualityReport: {
            isSuccessful: false
        }
    });

    assert.equal(result.isEligible, false);

    assert.equal(
        result.reason,
        "quality_not_available"
    );
});


test("Rejects missing quality reports", () => {

    const result = evaluate({
        qualityReport: null
    });

    assert.equal(result.isEligible, false);

    assert.equal(
        result.reason,
        "quality_not_available"
    );
});


test("Rejects invalid attempt budgets", () => {

    const result = evaluate({
        remainingGenerationAttempts: -1
    });

    assert.equal(result.isEligible, false);

    assert.equal(
        result.reason,
        "invalid_attempt_budget"
    );
});


test("Respects exhausted generation attempt budget", () => {

    const result = evaluate({
        remainingGenerationAttempts: 0
    });

    assert.equal(result.isEligible, false);

    assert.equal(
        result.reason,
        "generation_budget_exhausted"
    );
});


test("Respects exhausted optimization attempt budget", () => {

    const result = evaluate({
        optimizationAttemptsUsed: 1
    });

    assert.equal(result.isEligible, false);

    assert.equal(
        result.reason,
        "optimization_budget_exhausted"
    );
});


test("Accepts efficient circulation without optimization", () => {

    const result = evaluate({

        qualityReport:
            createQualityReport([8])
    });

    assert.equal(result.isEligible, false);

    assert.equal(
        result.reason,
        "quality_acceptable"
    );
});


test("Does not optimize moderate circulation warnings", () => {

    const result = evaluate({

        qualityReport:
            createQualityReport([18])
    });

    assert.equal(result.isEligible, false);
});


test("Does not optimize exactly 20 percent circulation", () => {

    const result = evaluate({

        qualityReport:
            createQualityReport([20])
    });

    assert.equal(result.isEligible, false);
});


test("Identifies severe circulation inefficiency", () => {

    const result = evaluate({

        qualityReport:
            createQualityReport([30.22])
    });

    assert.equal(result.isEligible, true);

    assert.equal(
        result.reason,
        "severe_circulation"
    );

    assert.equal(
        result.severeFloors.length,
        1
    );

    assert.equal(
        result.severeFloors[0]
            .horizontalCirculationPercentage,
        30.22
    );
});


test("Detects inefficient individual floors despite acceptable average", () => {

    const result = evaluate({

        qualityReport:
            createQualityReport([5, 30])
    });

    assert.equal(result.isEligible, true);

    assert.equal(
        result.severeFloors.length,
        1
    );

    assert.equal(
        result.severeFloors[0].floorIndex,
        1
    );
});


test("Supports configurable severe circulation threshold", () => {

    const result = evaluate({

        qualityReport:
            createQualityReport([25]),

        customOptions: {
            enabled: true,
            severeCirculationPercentage: 30
        }
    });

    assert.equal(result.isEligible, false);
});


// ==========================================
// CANDIDATE COMPARISON TESTS
// ==========================================

test("Rejects invalid original candidate", () => {

    const original = createCandidate([30]);

    original.validationReport.isValid = false;

    const result = compare(
        original,
        createCandidate([10])
    );

    assert.equal(result.acceptOptimized, false);

    assert.equal(result.selectedCandidate, null);

    assert.equal(
        result.reason,
        "invalid_original_candidate"
    );
});


test("Preserves original when optimized geometry is invalid", () => {

    const optimized = createCandidate([10]);

    optimized.validationReport.isValid = false;

    const result = compare(
        createCandidate([30]),
        optimized
    );

    assert.equal(result.acceptOptimized, false);

    assert.equal(
        result.selectedCandidate,
        "original"
    );

    assert.equal(
        result.reason,
        "invalid_optimized_geometry"
    );
});


test("Preserves original when optimized quality analysis fails", () => {

    const optimized = createCandidate([10]);

    optimized.qualityReport.isSuccessful = false;

    const result = compare(
        createCandidate([30]),
        optimized
    );

    assert.equal(result.acceptOptimized, false);

    assert.equal(
        result.reason,
        "invalid_optimized_quality"
    );
});


test("Rejects incompatible quality evaluation settings", () => {

    const optimized = createCandidate([10]);

    optimized.qualityReport.options
        .targetCirculationPercentage = 8;

    const result = compare(
        createCandidate([30]),
        optimized
    );

    assert.equal(result.acceptOptimized, false);

    assert.equal(
        result.reason,
        "incompatible_quality_options"
    );
});


test("Rejects candidates with different floor counts", () => {

    const result = compare(
        createCandidate([30, 25]),
        createCandidate([10])
    );

    assert.equal(result.acceptOptimized, false);

    assert.equal(
        result.reason,
        "incompatible_floor_analysis"
    );
});


test("Accepts meaningful quality improvement", () => {

    const result = compare(
        createCandidate([30]),
        createCandidate([15])
    );

    assert.equal(result.acceptOptimized, true);

    assert.equal(
        result.selectedCandidate,
        "optimized"
    );

    assert.equal(
        result.reason,
        "quality_improved"
    );

    assert.equal(
        result.comparison.qualityScoreImprovement,
        30
    );

    assert.equal(
        result.comparison.circulationImprovement,
        15
    );
});


test("Accepts circulation improvement despite capped quality score", () => {

    const result = compare(
        createCandidate([45]),
        createCandidate([35])
    );

    assert.equal(result.acceptOptimized, true);

    assert.equal(
        result.comparison.qualityScoreImprovement,
        0
    );

    assert.equal(
        result.comparison.circulationImprovement,
        10
    );
});


test("Rejects lower quality score", () => {

    const result = compare(
        createCandidate([15]),
        createCandidate([30])
    );

    assert.equal(result.acceptOptimized, false);

    assert.equal(
        result.reason,
        "quality_score_regression"
    );
});


test("Rejects increased circulation despite unchanged score", () => {

    const result = compare(
        createCandidate([35]),
        createCandidate([45])
    );

    assert.equal(result.acceptOptimized, false);

    assert.equal(
        result.reason,
        "circulation_regression"
    );
});


test("Rejects unchanged quality and circulation", () => {

    const result = compare(
        createCandidate([30]),
        createCandidate([30])
    );

    assert.equal(result.acceptOptimized, false);

    assert.equal(
        result.reason,
        "insufficient_improvement"
    );
});


test("Rejects insignificant improvement", () => {

    const result = compare(
        createCandidate([30]),
        createCandidate([29.5])
    );

    assert.equal(result.acceptOptimized, false);

    assert.equal(
        result.reason,
        "insufficient_improvement"
    );
});


test("Rejects improvement that worsens another floor", () => {

    const result = compare(
        createCandidate([30, 10]),
        createCandidate([10, 15])
    );

    assert.equal(result.acceptOptimized, false);

    assert.equal(
        result.reason,
        "floor_quality_regression"
    );
});


test("Rejects additional classification issues", () => {

    const optimized = createCandidate([15]);

    optimized.qualityReport.summary
        .totalClassificationIssues = 1;

    optimized.qualityReport.floorAnalysis[0]
        .classificationIssueCount = 1;

    const result = compare(
        createCandidate([30]),
        optimized
    );

    assert.equal(result.acceptOptimized, false);

    assert.equal(
        result.reason,
        "classification_regression"
    );
});


test("Rejects additional room proportion issues", () => {

    const optimized = createCandidate([15]);

    optimized.qualityReport.summary
        .totalRoomProportionIssues = 1;

    optimized.qualityReport.floorAnalysis[0]
        .roomProportionIssueCount = 1;

    const result = compare(
        createCandidate([30]),
        optimized
    );

    assert.equal(result.acceptOptimized, false);

    assert.equal(
        result.reason,
        "room_proportion_regression"
    );
});


test("Accepts reduction in severely inefficient floors", () => {

    const result = compare(
        createCandidate([20.1]),
        createCandidate([19.9])
    );

    assert.equal(result.acceptOptimized, true);

    assert.equal(
        result.comparison.originalSevereFloorCount,
        1
    );

    assert.equal(
        result.comparison.optimizedSevereFloorCount,
        0
    );
});


test("Supports custom minimum improvement thresholds", () => {

    const result = compare(
        createCandidate([35]),
        createCandidate([34]),
        {
            minimumCirculationImprovement: 1
        }
    );

    assert.equal(result.acceptOptimized, true);
});


test("Does not mutate original or optimized candidates", () => {

    const original = createCandidate([30]);

    const optimized = createCandidate([15]);

    const originalSnapshot =
        structuredClone(original);

    const optimizedSnapshot =
        structuredClone(optimized);

    compare(original, optimized);

    assert.deepEqual(
        original,
        originalSnapshot
    );

    assert.deepEqual(
        optimized,
        optimizedSnapshot
    );
});