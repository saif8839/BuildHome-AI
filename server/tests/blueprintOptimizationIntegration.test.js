import test from "node:test";
import assert from "node:assert/strict";

import {
    generateValidatedBlueprint
} from "../services/blueprintGenerationService.js";

import {
    DEFAULT_QUALITY_OPTIONS
} from "../services/layoutQualityService.js";


// ==========================================
// TEST CONFIGURATION
// ==========================================

const blueprint = {
    plot: {},
    geometry: {},
    requirements: {},
    feasibilityReport: {
        isValid: true,
        isFeasible: true
    }
};


const enabledOptions = {
    maxAttempts: 2,
    maxNetworkRetries: 1,
    initialRetryDelayMs: 0,

    optimization: {
        enabled: true
    }
};


// ==========================================
// TEST FIXTURES
// ==========================================

const createLayout = (
    name,
    circulationArea = 300,
    occupiedArea = 1000
) => ({
    schemaVersion: "1.0",
    unit: "ft",

    floors: [{
        floorIndex: 0,
        name: "Ground Floor",
        floorHeight: 10,

        spaces: [{
            id: "corridor-1",
            name: "Corridor",
            spaceType: "corridor",

            boundary: [
                { x: 0, y: 0 },
                { x: circulationArea / 10, y: 0 },
                { x: circulationArea / 10, y: 10 },
                { x: 0, y: 10 }
            ],

            notes: ""
        }]
    }],

    designNotes: [name],
    assumptions: [],

    // Synthetic metrics for orchestration testing.
    testMetrics: {
        circulationArea,
        occupiedArea
    }
});


const originalLayout = createLayout(
    "original",
    300,
    1000
);


const improvedLayout = createLayout(
    "optimized",
    100,
    1000
);


const inferiorLayout = createLayout(
    "inferior",
    350,
    1000
);


const efficientLayout = createLayout(
    "efficient",
    100,
    1000
);


const moderateLayout = createLayout(
    "moderate",
    180,
    1000
);


// ==========================================
// MOCK VALIDATION REPORT
// ==========================================

const createValidationReport = (
    isValid = true
) => ({
    isValid,

    status: isValid
        ? "valid"
        : "invalid",

    errors: isValid
        ? []
        : ["Mock geometric validation error."],

    warnings: [],

    floorAnalysis: [],
    spaceAnalysis: [],
    requirementAnalysis: []
});


// ==========================================
// MOCK QUALITY REPORT
// ==========================================

const createQualityReport = layout => {

    const {
        circulationArea,
        occupiedArea
    } = layout.testMetrics;

    const percentage =
        circulationArea / occupiedArea * 100;

    const penalty = Math.min(
        40,
        Math.max(0, percentage - 10) * 2
    );

    const qualityScore = 100 - penalty;

    return {

        isSuccessful: true,

        status: percentage > 20
            ? "needs_improvement"
            : "evaluated",

        qualityScore,

        qualityGrade: qualityScore >= 90
            ? "excellent"
            : "needs_improvement",

        errors: [],

        warnings: percentage > 20
            ? [{
                code: "EXCESSIVE_HORIZONTAL_CIRCULATION",
                severity: "high",
                floorIndex: 0,
                message: "Excessive circulation."
            }]
            : [],

        recommendations: percentage > 20
            ? [{
                code: "OPTIMIZE_CIRCULATION",
                floorIndex: 0,
                message: "Reduce circulation area."
            }]
            : [],

        floorAnalysis: [{
            floorIndex: 0,

            name: "Ground Floor",

            occupiedArea,

            horizontalCirculationArea:
                circulationArea,

            horizontalCirculationPercentage:
                percentage,

            qualityScore,

            classificationIssueCount: 0,

            roomProportionIssueCount: 0,

            theoreticalAreaSavings: Math.max(
                0,
                circulationArea -
                    occupiedArea * 0.10
            )
        }],

        spaceAnalysis: [],

        summary: {

            horizontalCirculationPercentage:
                percentage,

            totalHorizontalCirculationArea:
                circulationArea,

            totalClassificationIssues: 0,

            totalRoomProportionIssues: 0
        },

        options: {
            ...DEFAULT_QUALITY_OPTIONS
        }
    };
};


// ==========================================
// MOCK AI RESPONSE
// ==========================================

const createGenerationResult = (
    layout,
    model = "mock-original-model",
    usage = {
        inputTokens: 100,
        outputTokens: 50,
        thinkingTokens: 25,
        totalTokens: 175
    }
) => ({
    generatedLayout: structuredClone(layout),

    metadata: {
        provider: "mock",
        model,
        usage
    }
});


// ==========================================
// MOCK DEPENDENCIES
// ==========================================

const createDependencies = (
    responses,
    overrides = {}
) => {

    const calls = [];

    let responseIndex = 0;

    const dependencies = {

        generate: async (
            inputBlueprint,
            options
        ) => {

            calls.push({
                blueprint: inputBlueprint,
                options: structuredClone(options)
            });

            if (responseIndex >= responses.length) {
                throw new Error(
                    "Unexpected additional AI request."
                );
            }

            const response =
                responses[responseIndex++];

            if (response instanceof Error) {
                throw response;
            }

            if (typeof response === "function") {
                return response(
                    inputBlueprint,
                    options
                );
            }

            return structuredClone(response);
        },

        validate: async () =>
            createValidationReport(true),

        correct: async ({ generatedLayout }) => ({
            isCorrected: false,
            status: "not_corrected",
            generatedLayout,
            corrections: []
        }),

        analyzeQuality: async ({
            generatedLayout
        }) => createQualityReport(generatedLayout),

        sleep: async () => {},

        ...overrides
    };

    return {
        dependencies,
        calls
    };
};


// ==========================================
// ASSERTION HELPERS
// ==========================================

const assertOriginalSelected = result => {

    assert.equal(
        result.isSuccessful,
        true
    );

    assert.equal(
        result.optimizationReport.selectedCandidate,
        "original"
    );

    assert.equal(
        result.validationReport.isValid,
        true
    );

    assert.equal(
        result.failure,
        null
    );
};


const createProviderError = (
    message,
    status
) => {

    const error = new Error(message);

    error.status = status;

    return error;
};


// ==========================================
// TEST 1
// ==========================================

test(
    "Optimization is disabled by default",
    async () => {

        const { dependencies, calls } =
            createDependencies([
                createGenerationResult(originalLayout)
            ]);

        const result =
            await generateValidatedBlueprint(
                blueprint,
                {},
                dependencies
            );

        assertOriginalSelected(result);

        assert.equal(calls.length, 1);

        assert.equal(
            result.optimizationReport.enabled,
            false
        );

        assert.equal(
            result.optimizationReport.attempted,
            false
        );

        assert.equal(
            result.optimizationReport.eligibility.reason,
            "optimization_disabled"
        );
    }
);


// ==========================================
// TEST 2
// ==========================================

test(
    "Efficient layouts skip optimization",
    async () => {

        const { dependencies, calls } =
            createDependencies([
                createGenerationResult(efficientLayout)
            ]);

        const result =
            await generateValidatedBlueprint(
                blueprint,
                enabledOptions,
                dependencies
            );

        assertOriginalSelected(result);

        assert.equal(calls.length, 1);

        assert.equal(
            result.optimizationReport.eligibility.reason,
            "quality_acceptable"
        );
    }
);


// ==========================================
// TEST 3
// ==========================================

test(
    "Moderate circulation skips optimization",
    async () => {

        const { dependencies, calls } =
            createDependencies([
                createGenerationResult(moderateLayout)
            ]);

        const result =
            await generateValidatedBlueprint(
                blueprint,
                enabledOptions,
                dependencies
            );

        assertOriginalSelected(result);

        assert.equal(calls.length, 1);

        assert.equal(
            result.optimizationReport.attempted,
            false
        );
    }
);


// ==========================================
// TEST 4
// ==========================================

test(
    "Severe circulation triggers optimization",
    async () => {

        const { dependencies, calls } =
            createDependencies([
                createGenerationResult(originalLayout),
                createGenerationResult(improvedLayout)
            ]);

        const result =
            await generateValidatedBlueprint(
                blueprint,
                enabledOptions,
                dependencies
            );

        assert.equal(result.isSuccessful, true);

        assert.equal(calls.length, 2);

        assert.equal(
            result.optimizationReport.attempted,
            true
        );

        assert.equal(
            result.optimizationReport.attemptsUsed,
            1
        );

        assert.equal(
            result.attempts[1].type,
            "optimization"
        );
    }
);


// ==========================================
// TEST 5
// ==========================================

test(
    "Accepts a genuinely improved optimized candidate",
    async () => {

        const { dependencies } =
            createDependencies([
                createGenerationResult(originalLayout),
                createGenerationResult(improvedLayout)
            ]);

        const result =
            await generateValidatedBlueprint(
                blueprint,
                enabledOptions,
                dependencies
            );

        assert.equal(result.isSuccessful, true);

        assert.equal(
            result.optimizationReport.status,
            "accepted"
        );

        assert.equal(
            result.optimizationReport.selectedCandidate,
            "optimized"
        );

        assert.deepEqual(
            result.generatedLayout,
            improvedLayout
        );

        assert.equal(
            result.qualityReport.qualityScore,
            100
        );

        assert.equal(
            result.optimizationReport
                .comparison
                .acceptOptimized,
            true
        );
    }
);


// ==========================================
// TEST 6
// ==========================================

test(
    "Rejects an inferior optimized candidate",
    async () => {

        const { dependencies } =
            createDependencies([
                createGenerationResult(originalLayout),
                createGenerationResult(inferiorLayout)
            ]);

        const result =
            await generateValidatedBlueprint(
                blueprint,
                enabledOptions,
                dependencies
            );

        assertOriginalSelected(result);

        assert.equal(
            result.optimizationReport.status,
            "rejected"
        );

        assert.deepEqual(
            result.generatedLayout,
            originalLayout
        );

        assert.equal(
            result.qualityReport.qualityScore,
            60
        );
    }
);


// ==========================================
// TEST 7
// ==========================================

test(
    "Invalid optimized geometry preserves original",
    async () => {

        const { dependencies, calls } =
            createDependencies(
                [
                    createGenerationResult(originalLayout),
                    createGenerationResult(improvedLayout)
                ],
                {
                    validate: async ({
                        generatedLayout
                    }) => createValidationReport(
                        generatedLayout.designNotes[0]
                            !== "optimized"
                    )
                }
            );

        const result =
            await generateValidatedBlueprint(
                blueprint,
                enabledOptions,
                dependencies
            );

        assertOriginalSelected(result);

        assert.equal(calls.length, 2);

        assert.deepEqual(
            result.generatedLayout,
            originalLayout
        );

        assert.equal(
            result.optimizationReport.comparison.reason,
            "invalid_optimized_geometry"
        );
    }
);


// ==========================================
// TEST 8
// ==========================================

test(
    "Optimization network failure preserves original",
    async () => {

        const { dependencies, calls } =
            createDependencies([
                createGenerationResult(originalLayout),
                createProviderError("Unavailable", 503),
                createProviderError("Unavailable", 503)
            ]);

        const result =
            await generateValidatedBlueprint(
                blueprint,
                enabledOptions,
                dependencies
            );

        assertOriginalSelected(result);

        assert.equal(calls.length, 3);

        assert.equal(
            result.metadata.totalNetworkRetries,
            1
        );

        assert.equal(
            result.optimizationReport.status,
            "failed"
        );
    }
);


// ==========================================
// TEST 9
// ==========================================

test(
    "Optimization quota exhaustion preserves original",
    async () => {

        const { dependencies, calls } =
            createDependencies([
                createGenerationResult(originalLayout),
                createProviderError("Quota exhausted", 429)
            ]);

        const result =
            await generateValidatedBlueprint(
                blueprint,
                enabledOptions,
                dependencies
            );

        assertOriginalSelected(result);

        assert.equal(calls.length, 2);

        assert.equal(
            result.metadata.totalNetworkRetries,
            0
        );

        assert.equal(
            result.optimizationReport.failure.message,
            "Quota exhausted"
        );
    }
);


// ==========================================
// TEST 10
// ==========================================

test(
    "Optimization authentication failure preserves original",
    async () => {

        const { dependencies, calls } =
            createDependencies([
                createGenerationResult(originalLayout),
                createProviderError("Unauthorized", 401)
            ]);

        const result =
            await generateValidatedBlueprint(
                blueprint,
                enabledOptions,
                dependencies
            );

        assertOriginalSelected(result);

        assert.equal(calls.length, 2);

        assert.equal(
            result.metadata.totalNetworkRetries,
            0
        );

        assert.equal(
            result.optimizationReport.status,
            "failed"
        );
    }
);


// ==========================================
// TEST 11
// ==========================================

test(
    "Optimization quality analysis failure preserves original",
    async () => {

        const { dependencies } =
            createDependencies(
                [
                    createGenerationResult(originalLayout),
                    createGenerationResult(improvedLayout)
                ],
                {
                    analyzeQuality: async ({
                        generatedLayout
                    }) => {

                        if (
                            generatedLayout.designNotes[0]
                                === "optimized"
                        ) {
                            throw new Error(
                                "Quality analysis failed."
                            );
                        }

                        return createQualityReport(
                            generatedLayout
                        );
                    }
                }
            );

        const result =
            await generateValidatedBlueprint(
                blueprint,
                enabledOptions,
                dependencies
            );

        assertOriginalSelected(result);

        assert.equal(
            result.qualityReport.isSuccessful,
            true
        );

        assert.equal(
            result.optimizationReport.status,
            "rejected"
        );
    }
);


// ==========================================
// TEST 12
// ==========================================

test(
    "Candidate comparison failure preserves original",
    async () => {

        const { dependencies } =
            createDependencies(
                [
                    createGenerationResult(originalLayout),
                    createGenerationResult(improvedLayout)
                ],
                {
                    compareCandidates: async () => {
                        throw new Error(
                            "Comparison failed."
                        );
                    }
                }
            );

        const result =
            await generateValidatedBlueprint(
                blueprint,
                enabledOptions,
                dependencies
            );

        assertOriginalSelected(result);

        assert.equal(
            result.optimizationReport.status,
            "failed"
        );

        assert.equal(
            result.optimizationReport.failure.message,
            "Comparison failed."
        );
    }
);


// ==========================================
// TEST 13
// ==========================================

test(
    "Eligibility evaluation failure preserves valid layout",
    async () => {

        const { dependencies, calls } =
            createDependencies(
                [
                    createGenerationResult(originalLayout)
                ],
                {
                    evaluateOptimization: async () => {
                        throw new Error(
                            "Eligibility failed."
                        );
                    }
                }
            );

        const result =
            await generateValidatedBlueprint(
                blueprint,
                enabledOptions,
                dependencies
            );

        assertOriginalSelected(result);

        assert.equal(calls.length, 1);

        assert.equal(
            result.optimizationReport.status,
            "failed"
        );
    }
);


// ==========================================
// TEST 14
// ==========================================

test(
    "Generation budget exhaustion prevents optimization",
    async () => {

        const { dependencies, calls } =
            createDependencies([
                createGenerationResult(originalLayout)
            ]);

        const result =
            await generateValidatedBlueprint(
                blueprint,
                {
                    ...enabledOptions,
                    maxAttempts: 1
                },
                dependencies
            );

        assertOriginalSelected(result);

        assert.equal(calls.length, 1);

        assert.equal(
            result.optimizationReport.eligibility.reason,
            "generation_budget_exhausted"
        );
    }
);


// ==========================================
// TEST 15
// ==========================================

test(
    "Zero optimization attempt budget prevents optimization",
    async () => {

        const { dependencies, calls } =
            createDependencies([
                createGenerationResult(originalLayout)
            ]);

        const result =
            await generateValidatedBlueprint(
                blueprint,
                {
                    ...enabledOptions,

                    optimization: {
                        enabled: true,
                        maxOptimizationAttempts: 0
                    }
                },
                dependencies
            );

        assertOriginalSelected(result);

        assert.equal(calls.length, 1);

        assert.equal(
            result.optimizationReport.eligibility.reason,
            "optimization_budget_exhausted"
        );
    }
);


// ==========================================
// TEST 16
// ==========================================

test(
    "Rejects invalid optimization configuration before AI requests",
    async () => {

        const { dependencies, calls } =
            createDependencies([]);

        const invalidConfigurations = [
            null,
            [],
            "enabled",
            { enabled: "true" },
            { maxOptimizationAttempts: 2 },
            { maxOptimizationAttempts: -1 },
            { minimumQualityScoreImprovement: -5 },
            { minimumCirculationImprovement: 101 },
            { severeCirculationPercentage: NaN }
        ];

        for (
            const optimization of invalidConfigurations
        ) {

            await assert.rejects(
                generateValidatedBlueprint(
                    blueprint,
                    {
                        ...enabledOptions,
                        optimization
                    },
                    dependencies
                )
            );
        }

        assert.equal(calls.length, 0);
    }
);


// ==========================================
// TEST 17
// ==========================================

test(
    "Optimization runs after successful local correction",
    async () => {

        const invalidLayout = createLayout(
            "invalid-original",
            300
        );

        const { dependencies, calls } =
            createDependencies(
                [
                    createGenerationResult(invalidLayout),
                    createGenerationResult(improvedLayout)
                ],
                {
                    validate: async ({
                        generatedLayout
                    }) => createValidationReport(
                        generatedLayout.designNotes[0]
                            !== "invalid-original"
                    ),

                    correct: async () => ({
                        isCorrected: true,
                        status: "corrected",

                        generatedLayout:
                            structuredClone(originalLayout),

                        corrections: [{
                            type: "mock_local_correction"
                        }]
                    })
                }
            );

        const result =
            await generateValidatedBlueprint(
                blueprint,
                enabledOptions,
                dependencies
            );

        assert.equal(result.isSuccessful, true);

        assert.equal(calls.length, 2);

        assert.equal(
            result.metadata.totalLocalCorrectionRuns,
            1
        );

        assert.equal(
            result.metadata.locallyRecoveredAttempts,
            1
        );

        assert.deepEqual(
            calls[1].options.optimization.previousLayout,
            originalLayout
        );

        assert.equal(
            result.optimizationReport.selectedCandidate,
            "optimized"
        );
    }
);


// ==========================================
// TEST 18
// ==========================================

test(
    "Locally corrects optimized candidate before comparison",
    async () => {

        const invalidOptimized = createLayout(
            "invalid-optimized",
            100
        );

        const { dependencies, calls } =
            createDependencies(
                [
                    createGenerationResult(originalLayout),
                    createGenerationResult(invalidOptimized)
                ],
                {
                    validate: async ({
                        generatedLayout
                    }) => createValidationReport(
                        generatedLayout.designNotes[0]
                            !== "invalid-optimized"
                    ),

                    correct: async () => ({
                        isCorrected: true,
                        status: "corrected",

                        generatedLayout:
                            structuredClone(improvedLayout),

                        corrections: [{
                            type: "mock_local_correction"
                        }]
                    })
                }
            );

        const result =
            await generateValidatedBlueprint(
                blueprint,
                enabledOptions,
                dependencies
            );

        assert.equal(result.isSuccessful, true);

        assert.equal(calls.length, 2);

        assert.equal(
            result.attempts[1].localCorrection.isCorrected,
            true
        );

        assert.equal(
            result.optimizationReport.selectedCandidate,
            "optimized"
        );

        assert.deepEqual(
            result.generatedLayout,
            improvedLayout
        );
    }
);


// ==========================================
// TEST 19
// ==========================================

test(
    "Restores original metadata when optimization is rejected",
    async () => {

        const { dependencies } =
            createDependencies([
                createGenerationResult(
                    originalLayout,
                    "original-model"
                ),

                createGenerationResult(
                    inferiorLayout,
                    "optimized-model"
                )
            ]);

        const result =
            await generateValidatedBlueprint(
                blueprint,
                enabledOptions,
                dependencies
            );

        assertOriginalSelected(result);

        assert.equal(
            result.metadata.model,
            "original-model"
        );

        assert.deepEqual(
            result.generatedLayout,
            originalLayout
        );

        assert.equal(
            result.qualityReport.qualityScore,
            60
        );
    }
);


// ==========================================
// TEST 20
// ==========================================

test(
    "Accumulates token usage even when optimization is rejected",
    async () => {

        const { dependencies } =
            createDependencies([
                createGenerationResult(
                    originalLayout,
                    "original-model",
                    {
                        inputTokens: 100,
                        outputTokens: 50,
                        thinkingTokens: 25,
                        totalTokens: 175
                    }
                ),

                createGenerationResult(
                    inferiorLayout,
                    "optimized-model",
                    {
                        inputTokens: 200,
                        outputTokens: 100,
                        thinkingTokens: 50,
                        totalTokens: 350
                    }
                )
            ]);

        const result =
            await generateValidatedBlueprint(
                blueprint,
                enabledOptions,
                dependencies
            );

        assertOriginalSelected(result);

        assert.deepEqual(
            result.metadata.usage,
            {
                inputTokens: 300,
                outputTokens: 150,
                thinkingTokens: 75,
                totalTokens: 525
            }
        );

        assert.equal(
            result.metadata.totalRequests,
            2
        );
    }
);


// ==========================================
// TEST 21
// ==========================================

test(
    "Optimization respects maximum service-level request budget",
    async () => {

        const { dependencies, calls } =
            createDependencies([
                createProviderError("Temporary failure", 503),

                createGenerationResult(originalLayout),

                createProviderError("Temporary failure", 503),

                createGenerationResult(improvedLayout)
            ]);

        const result =
            await generateValidatedBlueprint(
                blueprint,
                enabledOptions,
                dependencies
            );

        assert.equal(result.isSuccessful, true);

        assert.equal(calls.length, 4);

        assert.equal(
            result.metadata.totalRequests,
            4
        );

        assert.equal(
            result.metadata.totalAttempts,
            2
        );

        assert.equal(
            result.metadata.totalNetworkRetries,
            2
        );

        assert.equal(
            result.optimizationReport.attemptsUsed,
            1
        );
    }
);


// ==========================================
// TEST 22
// ==========================================

test(
    "Protects original candidate from optimization feedback mutation",
    async () => {

        const originalSnapshot =
            structuredClone(originalLayout);

        const { dependencies } =
            createDependencies([
                createGenerationResult(originalLayout),

                async (
                    inputBlueprint,
                    options
                ) => {

                    options.optimization
                        .previousLayout
                        .designNotes[0] = "mutated";

                    options.optimization
                        .previousLayout
                        .floors[0]
                        .spaces[0]
                        .boundary[0].x = 999;

                    return createGenerationResult(
                        inferiorLayout
                    );
                }
            ]);

        const result =
            await generateValidatedBlueprint(
                blueprint,
                enabledOptions,
                dependencies
            );

        assertOriginalSelected(result);

        assert.deepEqual(
            result.generatedLayout,
            originalSnapshot
        );

        assert.deepEqual(
            originalLayout,
            originalSnapshot
        );
    }
);


// ==========================================
// TEST 23
// ==========================================

test(
    "Rejects artificial circulation percentage improvement",
    async () => {

        // Original: 300 / 1000 = 30%.
        // Artificial: 300 / 2000 = 15%.
        //
        // Percentage improves but actual circulation
        // area remains unchanged.

        const artificialLayout = createLayout(
            "artificial-improvement",
            300,
            2000
        );

        const { dependencies } =
            createDependencies([
                createGenerationResult(originalLayout),
                createGenerationResult(artificialLayout)
            ]);

        const result =
            await generateValidatedBlueprint(
                blueprint,
                enabledOptions,
                dependencies
            );

        assertOriginalSelected(result);

        assert.equal(
            result.optimizationReport.comparison.reason,
            "no_absolute_circulation_improvement"
        );

        assert.deepEqual(
            result.generatedLayout,
            originalLayout
        );
    }
);


// ==========================================
// TEST 24
// ==========================================

test(
    "Separates AI correction and optimization modes",
    async () => {

        const invalidLayout = createLayout(
            "invalid-initial",
            300
        );

        const { dependencies, calls } =
            createDependencies(
                [
                    createGenerationResult(invalidLayout),
                    createGenerationResult(originalLayout),
                    createGenerationResult(improvedLayout)
                ],
                {
                    validate: async ({
                        generatedLayout
                    }) => createValidationReport(
                        generatedLayout.designNotes[0]
                            !== "invalid-initial"
                    )
                }
            );

        const result =
            await generateValidatedBlueprint(
                blueprint,
                {
                    ...enabledOptions,
                    maxAttempts: 3
                },
                dependencies
            );

        assert.equal(result.isSuccessful, true);

        assert.equal(calls.length, 3);

        assert.equal(
            result.attempts[0].type,
            "initial"
        );

        assert.equal(
            result.attempts[1].type,
            "correction"
        );

        assert.equal(
            result.attempts[2].type,
            "optimization"
        );

        assert.ok(
            calls[1].options.correction
        );

        assert.equal(
            calls[1].options.optimization,
            undefined
        );

        assert.equal(
            calls[2].options.correction,
            null
        );

        assert.ok(
            calls[2].options.optimization
        );
    }
);


// ==========================================
// TEST 25
// ==========================================

test(
    "Passes accurate optimization feedback to AI",
    async () => {

        const { dependencies, calls } =
            createDependencies([
                createGenerationResult(originalLayout),
                createGenerationResult(improvedLayout)
            ]);

        const result =
            await generateValidatedBlueprint(
                blueprint,
                enabledOptions,
                dependencies
            );

        assert.equal(result.isSuccessful, true);

        assert.equal(calls.length, 2);

        const feedback =
            calls[1].options.optimization;

        assert.deepEqual(
            feedback.previousLayout,
            originalLayout
        );

        assert.equal(
            feedback.severeFloors.length,
            1
        );

        assert.equal(
            feedback.severeFloors[0].floorIndex,
            0
        );

        assert.equal(
            feedback.severeFloors[0]
                .horizontalCirculationArea,
            300
        );

        assert.equal(
            feedback.severeFloors[0]
                .horizontalCirculationPercentage,
            30
        );

        assert.equal(
            feedback.severeFloors[0]
                .theoreticalAreaSavings,
            200
        );

        assert.equal(
            feedback.targetCirculationPercentage,
            10
        );

        assert.equal(
            feedback.warnings[0].code,
            "EXCESSIVE_HORIZONTAL_CIRCULATION"
        );

        assert.equal(
            feedback.recommendations[0].code,
            "OPTIMIZE_CIRCULATION"
        );

        assert.equal(
            calls[1].options.allowInvalidSchema,
            true
        );
    }
);