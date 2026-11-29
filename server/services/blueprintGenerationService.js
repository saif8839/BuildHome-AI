import {
    generateBlueprintLayout
} from "./aiGenerationService.js";

import {
    validateGeneratedLayout
} from "./layoutValidationService.js";

import {
    correctGeneratedLayout
} from "./layoutCorrectionService.js";

import {
    analyzeLayoutQuality
} from "./layoutQualityService.js";

import {
    DEFAULT_OPTIMIZATION_OPTIONS,
    evaluateOptimizationEligibility,
    compareLayoutCandidates
} from "./layoutOptimizationService.js";


// --------------------------------------------------
// DEFAULT GENERATION CONFIGURATION
// --------------------------------------------------

const DEFAULT_GENERATION_OPTIONS = Object.freeze({
    maxAttempts: 2,
    maxNetworkRetries: 1,
    initialRetryDelayMs: 1000,
    optimization: DEFAULT_OPTIMIZATION_OPTIONS
});


// --------------------------------------------------
// HELPER FUNCTIONS
// --------------------------------------------------

const sleep = (milliseconds) => {
    return new Promise(resolve => {
        setTimeout(resolve, milliseconds);
    });
};


// Identify temporary network and provider failures.

const isRetryableGenerationError = (error) => {

    const status = Number(
        error?.status ??
        error?.statusCode ??
        error?.response?.status ??
        NaN
    );

    const retryableStatuses = new Set([
        408,
        500,
        502,
        503,
        504
    ]);

    if (Number.isFinite(status)) {
        return retryableStatuses.has(status);
    }

    const retryableCodes = new Set([
        "ETIMEDOUT",
        "ECONNRESET",
        "ECONNREFUSED",
        "EAI_AGAIN",
        "UND_ERR_CONNECT_TIMEOUT",
        "UND_ERR_HEADERS_TIMEOUT",
        "UND_ERR_BODY_TIMEOUT",
        "UND_ERR_SOCKET"
    ]);

    const nestedErrors =
        Array.isArray(error?.cause?.errors)
            ? error.cause.errors
            : [];

    const errorCodes = [
        error?.code,
        error?.cause?.code,
        ...nestedErrors.map(item => item?.code)
    ];

    if (
        errorCodes.some(
            code => retryableCodes.has(code)
        )
    ) {
        return true;
    }

    return (
        error?.name === "TypeError" &&
        error?.message?.toLowerCase() === "fetch failed" &&
        !error?.cause
    );
};


// Create an empty token usage summary.

const createUsageSummary = () => {
    return {
        inputTokens: 0,
        outputTokens: 0,
        thinkingTokens: 0,
        totalTokens: 0
    };
};


// Accumulate token usage across AI attempts.

const accumulateUsage = (totalUsage, usage) => {

    for (const key of Object.keys(totalUsage)) {

        const value = usage?.[key];

        if (
            Number.isFinite(value) &&
            value >= 0
        ) {
            totalUsage[key] += value;
        }
    }
};


// Validate generation configuration.

const validateOptions = (options) => {

    if (
        !Number.isInteger(options.maxAttempts) ||
        options.maxAttempts < 1 ||
        options.maxAttempts > 10
    ) {
        throw new Error(
            "maxAttempts must be an integer between 1 and 10."
        );
    }

    if (
        !Number.isInteger(options.maxNetworkRetries) ||
        options.maxNetworkRetries < 0 ||
        options.maxNetworkRetries > 5
    ) {
        throw new Error(
            "maxNetworkRetries must be an integer between 0 and 5."
        );
    }

    if (
        !Number.isFinite(options.initialRetryDelayMs) ||
        options.initialRetryDelayMs < 0 ||
        options.initialRetryDelayMs > 60000
    ) {
        throw new Error(
            "initialRetryDelayMs must be between 0 and 60000."
        );
    }
};


// --------------------------------------------------
// MAIN GENERATION ORCHESTRATOR
// --------------------------------------------------

const generateValidatedBlueprint = async (
    blueprint,
    customOptions = {},
    dependencies = {}
) => {

    // --------------------------------------------------
    // MERGE GENERATION AND OPTIMIZATION CONFIGURATION
    // --------------------------------------------------

    const options = {
        ...DEFAULT_GENERATION_OPTIONS,
        ...customOptions,

        optimization: {
            ...DEFAULT_OPTIMIZATION_OPTIONS,
            ...customOptions.optimization
        }
    };

    validateOptions(options);
    if (customOptions.optimization !== undefined &&
        (!customOptions.optimization || typeof customOptions.optimization !== "object" || Array.isArray(customOptions.optimization))) {
        throw new Error("optimization must be an object.");
    }
    const configCheck = evaluateOptimizationEligibility({ customOptions: options.optimization });
    if (configCheck.reason === "invalid_options") {
        throw new Error(configCheck.errors.join(" "));
    }


    // --------------------------------------------------
    // DEPENDENCY INJECTION
    // --------------------------------------------------

    // Allows automated testing without real Gemini requests.

    const generate =
        dependencies.generate ??
        generateBlueprintLayout;

    const validate =
        dependencies.validate ??
        validateGeneratedLayout;

    const correct =
        dependencies.correct ??
        correctGeneratedLayout;

    const analyzeQuality =
        dependencies.analyzeQuality ??
        analyzeLayoutQuality;

    const evaluateOptimization =
        dependencies.evaluateOptimization ??
        evaluateOptimizationEligibility;

    const compareCandidates =
        dependencies.compareCandidates ??
        compareLayoutCandidates;

    const wait =
        dependencies.sleep ??
        sleep;


    // --------------------------------------------------
    // GENERATION TRACKING
    // --------------------------------------------------

    const startedAt = Date.now();

    const attempts = [];

    const totalUsage = createUsageSummary();

    let totalRequests = 0;

    let totalNetworkRetries = 0;

    let totalLocalCorrectionRuns = 0;

    let totalLocalCorrections = 0;

    let locallyRecoveredAttempts = 0;


    // --------------------------------------------------
    // CORRECTION AND OPTIMIZATION STATE
    // --------------------------------------------------

    let correction = null;

    let optimization = null;

    let originalCandidate = null;

    let optimizationAttemptsUsed = 0;

    let optimizationReport = {

        enabled: options.optimization.enabled,

        attempted: false,

        attemptsUsed: 0,

        status: "not_attempted",

        eligibility: null,

        comparison: null,

        selectedCandidate: null,

        failure: null
    };


    // --------------------------------------------------
    // RESULT TRACKING
    // --------------------------------------------------

    let lastValidationReport = null;

    let qualityReport = null;

    let lastMetadata = null;


    // --------------------------------------------------
    // BUILD FINAL RESULT
    // --------------------------------------------------

    const createResult = ({
        isSuccessful,
        status,
        generatedLayout = null,
        failure = null
    }) => {

        return {

            isSuccessful,

            status,

            generatedLayout,

            validationReport: lastValidationReport,

            qualityReport,

            optimizationReport,

            failure,

            attempts,

            metadata: {

                provider:
                    lastMetadata?.provider ?? null,

                model:
                    lastMetadata?.model ?? null,

                totalAttempts:
                    attempts.length,

                totalRequests,

                totalNetworkRetries,

                totalLocalCorrectionRuns,

                totalLocalCorrections,

                locallyRecoveredAttempts,

                usage: {
                    ...totalUsage
                },

                durationMs:
                    Date.now() - startedAt,

                completedAt:
                    new Date().toISOString()
            }
        };
    };


    // Restore the selected layout and its matching reports together.
    const returnOriginal = (status, failure = null) => {
        lastValidationReport = originalCandidate.validationReport;
        qualityReport = originalCandidate.qualityReport;
        lastMetadata = originalCandidate.metadata;
        optimizationReport.status = status;
        optimizationReport.selectedCandidate = "original";
        optimizationReport.failure = failure;
        return createResult({
            isSuccessful: true,
            status: lastValidationReport.status,
            generatedLayout: originalCandidate.generatedLayout
        });
    };

    // --------------------------------------------------
    // VALIDATE BLUEPRINT INPUT
    // --------------------------------------------------

    if (
        !blueprint?.plot ||
        !blueprint?.geometry ||
        !blueprint?.requirements ||
        blueprint.feasibilityReport?.isValid === false ||
        blueprint.feasibilityReport?.isFeasible === false
    ) {

        return createResult({

            isSuccessful: false,

            status: "invalid_blueprint",

            failure: {
                message:
                    "Blueprint is invalid or infeasible."
            }
        });
    }


    // --------------------------------------------------
    // GENERATION ATTEMPT LOOP
    // --------------------------------------------------

    for (
        let attemptNumber = 1;
        attemptNumber <= options.maxAttempts;
        attemptNumber++
    ) {

        const attemptStartedAt = Date.now();

        const attempt = {

            attemptNumber,

            type: optimization ? "optimization" : correction
                ? "correction"
                : "initial",

            status: "processing",

            requests: 0,

            networkRetries: 0,

            durationMs: 0,

            errors: [],

            warnings: [],

            networkErrors: [],

            originalErrors: [],

            originalWarnings: [],

            localCorrection: {

                attempted: false,

                isCorrected: false,

                isValid: null,

                status: "not_attempted",

                corrections: [],

                durationMs: 0,

                error: null
            },

            usage: createUsageSummary()
        };

        attempts.push(attempt);

        let generationResult;
        try {


            // --------------------------------------------------
            // NETWORK RETRY LOOP
            // --------------------------------------------------

            for (
                let retry = 0;
                retry <= options.maxNetworkRetries;
                retry++
            ) {

                totalRequests++;

                attempt.requests++;

                try {

                    generationResult = await generate(
                        blueprint,
                        {
                            correction,
                            ...(optimization ? { optimization: structuredClone(optimization) } : {}),
                            allowInvalidSchema: true
                        }
                    );

                    break;

                } catch (error) {

                    const retryable =
                        isRetryableGenerationError(error);

                    attempt.networkErrors.push({

                        message: error.message,

                        status:
                            error.status ??
                            error.statusCode ??
                            error.response?.status ??
                            null,

                        code:
                            error.cause?.code ??
                            error.code ??
                            null,

                        retryable
                    });

                    const canRetry =
                        retryable &&
                        retry < options.maxNetworkRetries;

                    if (!canRetry) {

                        attempt.status =
                            "generation_failed";

                        attempt.errors.push(
                            error.message
                        );

                        attempt.durationMs =
                            Date.now() - attemptStartedAt;

                        if (originalCandidate) {
                            return returnOriginal("failed", { message: error.message, retryable });
                        }
                        return createResult({

                            isSuccessful: false,

                            status: "generation_failed",

                            failure: {
                                message: error.message,
                                retryable
                            }
                        });
                    }

                    const delay =
                        options.initialRetryDelayMs *
                        Math.pow(2, retry);

                    attempt.networkRetries++;

                    totalNetworkRetries++;

                    await wait(delay);
                }
            }


            // --------------------------------------------------
            // RECORD AI USAGE
            // --------------------------------------------------

            lastMetadata =
                generationResult.metadata ?? null;

            accumulateUsage(
                attempt.usage,
                generationResult.metadata?.usage
            );

            accumulateUsage(
                totalUsage,
                generationResult.metadata?.usage
            );


            // Keep a separate candidate so that local
            // corrections do not overwrite the original
            // AI generation result.

            let candidateLayout =
                generationResult.generatedLayout;


            // --------------------------------------------------
            // INITIAL LAYOUT VALIDATION
            // --------------------------------------------------

            try {

                lastValidationReport = await validate({

                    blueprint,

                    generatedLayout: candidateLayout
                });

            } catch (error) {

                attempt.status =
                    "validation_failed";

                attempt.errors.push(
                    error.message
                );

                attempt.durationMs =
                    Date.now() - attemptStartedAt;

                if (originalCandidate) {
                    return returnOriginal("failed", { message: error.message });
                }
                return createResult({

                    isSuccessful: false,

                    status: "validation_failed",

                    failure: {
                        message: error.message
                    }
                });
            }


            // Preserve the original validation results
            // for debugging and auditing.

            attempt.originalErrors = [
                ...lastValidationReport.errors
            ];

            attempt.originalWarnings = [
                ...lastValidationReport.warnings
            ];


            // --------------------------------------------------
            // DETERMINISTIC LOCAL CORRECTION
            // --------------------------------------------------

            if (lastValidationReport.isValid !== true) {

                const localCorrectionStartedAt =
                    Date.now();

                attempt.localCorrection.attempted = true;

                totalLocalCorrectionRuns++;

                try {

                    const localResult = await correct({

                        blueprint,

                        generatedLayout: candidateLayout
                    });

                    attempt.localCorrection.status =
                        localResult.status;


                    // Independently validate any locally
                    // modified candidate before accepting it.

                    if (localResult.isCorrected === true) {

                        const correctedValidation =
                            await validate({

                                blueprint,

                                generatedLayout:
                                    localResult.generatedLayout
                            });

                        const appliedCorrections = [
                            ...localResult.corrections
                        ];


                        // Adopt the corrected candidate only
                        // after validation has completed.

                        candidateLayout =
                            localResult.generatedLayout;

                        lastValidationReport =
                            correctedValidation;

                        attempt.localCorrection.isCorrected =
                            true;

                        attempt.localCorrection.corrections =
                            appliedCorrections;

                        totalLocalCorrections +=
                            appliedCorrections.length;

                        attempt.localCorrection.status =
                            correctedValidation.isValid === true
                                ? "corrected"
                                : "partially_corrected";

                        if (
                            correctedValidation.isValid === true
                        ) {
                            locallyRecoveredAttempts++;
                        }
                    }

                    attempt.localCorrection.isValid =
                        lastValidationReport.isValid === true;

                } catch (error) {

                    // Local correction failure must not crash
                    // the entire generation pipeline.

                    attempt.localCorrection.status =
                        "correction_failed";

                    attempt.localCorrection.error =
                        error.message;

                    attempt.localCorrection.isValid =
                        lastValidationReport.isValid === true;
                }

                attempt.localCorrection.durationMs =
                    Date.now() - localCorrectionStartedAt;
            }


            // --------------------------------------------------
            // FINAL ATTEMPT VALIDATION RESULT
            // --------------------------------------------------

            attempt.errors = [
                ...lastValidationReport.errors
            ];

            attempt.warnings = [
                ...lastValidationReport.warnings
            ];

            attempt.durationMs =
                Date.now() - attemptStartedAt;


            // --------------------------------------------------
            // ACCEPT VALID LAYOUT AND ANALYZE QUALITY
            // --------------------------------------------------

            if (lastValidationReport.isValid === true) {

                attempt.status =
                    lastValidationReport.status;

                const qualityStartedAt = Date.now();

                try {

                    qualityReport = await analyzeQuality({

                        generatedLayout:
                            candidateLayout,

                        validationReport:
                            lastValidationReport
                    });

                    if (
                        !qualityReport ||
                        typeof qualityReport.isSuccessful
                        !== "boolean"
                    ) {
                        throw new Error(
                            "Invalid quality analysis response."
                        );
                    }

                } catch (error) {

                    // Quality analysis is non-blocking.
                    // A quality service failure must not discard
                    // an otherwise geometrically valid blueprint.

                    qualityReport = {

                        isSuccessful: false,

                        status: "not_evaluated",

                        qualityScore: null,

                        qualityGrade: null,

                        errors: [
                            `Layout quality analysis failed: ${error?.message ?? String(error)
                            }`
                        ],

                        warnings: [],

                        recommendations: [],

                        floorAnalysis: [],

                        spaceAnalysis: [],

                        summary: null
                    };
                }


                // --------------------------------------------------
                // RECORD QUALITY ANALYSIS
                // --------------------------------------------------

                attempt.qualityAnalysis = {

                    attempted: true,

                    isSuccessful:
                        qualityReport.isSuccessful,

                    status:
                        qualityReport.status,

                    qualityScore:
                        qualityReport.qualityScore,

                    qualityGrade:
                        qualityReport.qualityGrade,

                    warningCount:
                        Array.isArray(qualityReport.warnings)
                            ? qualityReport.warnings.length
                            : 0,

                    durationMs:
                        Date.now() - qualityStartedAt
                };


                // Include quality analysis in attempt duration.

                attempt.durationMs =
                    Date.now() - attemptStartedAt;


                // --------------------------------------------------
                // OPTIMIZATION INTEGRATION POINT
                // --------------------------------------------------
                if (originalCandidate) {
                    try {
                        const decision = await compareCandidates({
                            originalCandidate: structuredClone(originalCandidate),
                            optimizedCandidate: {
                                generatedLayout: candidateLayout,
                                validationReport: lastValidationReport,
                                qualityReport
                            },
                            customOptions: options.optimization
                        });
                        optimizationReport.comparison = decision;
                        if (decision?.acceptOptimized !== true || qualityReport.isSuccessful !== true) {
                            return returnOriginal("rejected");
                        }
                        optimizationReport.status = "accepted";
                        optimizationReport.selectedCandidate = "optimized";
                    } catch (error) {
                        return returnOriginal("failed", { message: error?.message ?? String(error) });
                    }
                } else {
                    optimizationReport.selectedCandidate = "original";
                    try {
                        const eligibility = await evaluateOptimization({
                            validationReport: lastValidationReport,
                            qualityReport,
                            remainingGenerationAttempts: options.maxAttempts - attemptNumber,
                            optimizationAttemptsUsed,
                            customOptions: options.optimization
                        });
                        optimizationReport.eligibility = eligibility;
                        if (options.optimization.enabled && eligibility?.isEligible === true &&
                            qualityReport.isSuccessful === true &&
                            attemptNumber < options.maxAttempts &&
                            optimizationAttemptsUsed < options.optimization.maxOptimizationAttempts) {
                            const backup = structuredClone({
                                generatedLayout: candidateLayout,
                                validationReport: lastValidationReport,
                                qualityReport,
                                metadata: lastMetadata
                            });
                            const feedback = structuredClone({
                                previousLayout: candidateLayout,
                                severeFloors: eligibility.severeFloors,
                                targetCirculationPercentage: qualityReport.options?.targetCirculationPercentage ?? 10,
                                warnings: qualityReport.warnings ?? [],
                                recommendations: qualityReport.recommendations ?? []
                            });
                            originalCandidate = backup;
                            optimization = feedback;
                            correction = null;
                            optimizationAttemptsUsed++;
                            optimizationReport.attempted = true;
                            optimizationReport.attemptsUsed = optimizationAttemptsUsed;
                            optimizationReport.status = "processing";
                            continue;
                        }
                        optimizationReport.status = "not_attempted";
                    } catch (error) {
                        optimizationReport.status = "failed";
                        optimizationReport.failure = { message: error?.message ?? String(error) };
                    }
                }

                return createResult({

                    isSuccessful: true,

                    status:
                        lastValidationReport.status,

                    generatedLayout:
                        candidateLayout
                });
            }


            // --------------------------------------------------
            // PREPARE NEXT AI CORRECTION ATTEMPT
            // --------------------------------------------------

            attempt.status = "invalid";
            if (originalCandidate) {
                optimizationReport.comparison = {
                    acceptOptimized: false,
                    reason: "invalid_optimized_geometry"
                };
                return returnOriginal("rejected");
            }


            // Send the locally corrected candidate and
            // remaining errors instead of the original
            // uncorrected AI response.

            correction = {

                previousLayout:
                    candidateLayout,

                errors: [
                    ...lastValidationReport.errors
                ],

                warnings: [
                    ...lastValidationReport.warnings
                ]
            };
        } catch (error) {
            if (!originalCandidate) throw error;
            attempt.status = "optimization_failed";
            attempt.errors.push(error?.message ?? String(error));
            attempt.durationMs = Date.now() - attemptStartedAt;
            return returnOriginal("failed", { message: error?.message ?? String(error) });
        }
    }

    if (originalCandidate) return returnOriginal("rejected");

    // --------------------------------------------------
    // ALL GENERATION ATTEMPTS EXHAUSTED
    // --------------------------------------------------

    return createResult({

        isSuccessful: false,

        status: "attempts_exhausted",

        failure: {
            message:
                "Unable to generate a valid blueprint within the allowed attempts."
        }
    });
};


// --------------------------------------------------
// EXPORTS
// --------------------------------------------------

export {

    DEFAULT_GENERATION_OPTIONS,

    isRetryableGenerationError,

    generateValidatedBlueprint
};