import {
    DEFAULT_QUALITY_OPTIONS
} from "./layoutQualityService.js";


// ==========================================
// DEFAULT OPTIMIZATION CONFIGURATION
// ==========================================

const DEFAULT_OPTIMIZATION_OPTIONS = Object.freeze({

    enabled: false,

    maxOptimizationAttempts: 1,

    minimumQualityScoreImprovement: 2,

    minimumCirculationImprovement: 2,

    severeCirculationPercentage:
        DEFAULT_QUALITY_OPTIONS.severeCirculationPercentage
});


const EPSILON = 1e-6;


// ==========================================
// GENERAL UTILITIES
// ==========================================

const roundValue = value => {

    return Number(value.toFixed(6));
};


const isPercentage = value => {

    return (

        Number.isFinite(value) &&

        value >= 0 &&

        value <= 100
    );
};


// ==========================================
// VALIDATE OPTIMIZATION OPTIONS
// ==========================================

const validateOptimizationOptions = options => {

    const errors = [];


    if (typeof options.enabled !== "boolean") {

        errors.push(
            "enabled must be a boolean."
        );
    }


    if (

        !Number.isInteger(
            options.maxOptimizationAttempts
        ) ||

        options.maxOptimizationAttempts < 0 ||

        options.maxOptimizationAttempts > 1

    ) {

        errors.push(

            "maxOptimizationAttempts must be 0 or 1."
        );
    }


    for (const key of [

        "minimumQualityScoreImprovement",

        "minimumCirculationImprovement",

        "severeCirculationPercentage"

    ]) {

        if (!isPercentage(options[key])) {

            errors.push(

                `Invalid optimization option: ${key}.`
            );
        }
    }


    return errors;
};


// ==========================================
// VALIDATE QUALITY REPORT
// ==========================================

const isUsableQualityReport = report => {

    if (

        report?.isSuccessful !== true ||

        !isPercentage(report.qualityScore) ||

        !Array.isArray(report.floorAnalysis) ||

        report.floorAnalysis.length === 0 ||

        !report.summary

    ) {

        return false;
    }


    const floorIndexes = new Set();


    for (const floor of report.floorAnalysis) {

        if (

            !floor ||

            !Number.isInteger(floor.floorIndex) ||

            floor.floorIndex < 0 ||

            floorIndexes.has(floor.floorIndex) ||

            !isPercentage(
                floor.horizontalCirculationPercentage
            ) ||

            // Validate absolute occupied area.

            !Number.isFinite(floor.occupiedArea) ||

            floor.occupiedArea <= 0 ||

            // Validate absolute circulation area.

            !Number.isFinite(
                floor.horizontalCirculationArea
            ) ||

            floor.horizontalCirculationArea < 0 ||

            floor.horizontalCirculationArea >
                floor.occupiedArea + EPSILON ||

            !isPercentage(floor.qualityScore) ||

            !Number.isInteger(
                floor.classificationIssueCount
            ) ||

            floor.classificationIssueCount < 0 ||

            !Number.isInteger(
                floor.roomProportionIssueCount
            ) ||

            floor.roomProportionIssueCount < 0

        ) {

            return false;
        }


        floorIndexes.add(floor.floorIndex);
    }


    return (

        isPercentage(

            report.summary
                .horizontalCirculationPercentage
        ) &&

        Number.isInteger(

            report.summary
                .totalClassificationIssues
        ) &&

        report.summary.totalClassificationIssues >= 0 &&

        Number.isInteger(

            report.summary
                .totalRoomProportionIssues
        ) &&

        report.summary.totalRoomProportionIssues >= 0
    );
};


// ==========================================
// IDENTIFY SEVERE CIRCULATION FLOORS
// ==========================================

const identifySevereFloors = (

    qualityReport,

    options

) => {

    return qualityReport.floorAnalysis

        .filter(floor =>

            floor.horizontalCirculationPercentage >

                options.severeCirculationPercentage +

                EPSILON
        )

        .map(floor => ({

            floorIndex:
                floor.floorIndex,

            name:
                floor.name,

            horizontalCirculationArea:
                floor.horizontalCirculationArea,

            horizontalCirculationPercentage:
                floor.horizontalCirculationPercentage,

            qualityScore:
                floor.qualityScore,

            theoreticalAreaSavings:
                floor.theoreticalAreaSavings
        }));
};


// ==========================================
// OPTIMIZATION ELIGIBILITY
// ==========================================

const evaluateOptimizationEligibility = ({

    validationReport,

    qualityReport,

    remainingGenerationAttempts = 0,

    optimizationAttemptsUsed = 0,

    customOptions = {}

} = {}) => {

    const options = {

        ...DEFAULT_OPTIMIZATION_OPTIONS,

        ...customOptions
    };


    const createDecision = (

        isEligible,

        reason,

        message,

        additionalData = {}

    ) => ({

        isEligible,

        reason,

        message,

        severeFloors: [],

        errors: [],

        options,

        ...additionalData
    });


    // ======================================
    // VALIDATE CONFIGURATION
    // ======================================

    const optionErrors =
        validateOptimizationOptions(options);


    if (optionErrors.length > 0) {

        return createDecision(

            false,

            "invalid_options",

            "Optimization configuration is invalid.",

            {
                errors: optionErrors
            }
        );
    }


    // ======================================
    // CHECK WHETHER OPTIMIZATION IS ENABLED
    // ======================================

    if (!options.enabled) {

        return createDecision(

            false,

            "optimization_disabled",

            "Automatic quality optimization is disabled."
        );
    }


    // ======================================
    // CHECK GEOMETRIC VALIDITY
    // ======================================

    if (validationReport?.isValid !== true) {

        return createDecision(

            false,

            "invalid_geometry",

            "Only geometrically valid layouts can be optimized."
        );
    }


    // ======================================
    // CHECK QUALITY REPORT
    // ======================================

    if (!isUsableQualityReport(qualityReport)) {

        return createDecision(

            false,

            "quality_not_available",

            "A successful quality report is required."
        );
    }


    // ======================================
    // VALIDATE ATTEMPT BUDGET
    // ======================================

    if (

        !Number.isInteger(
            remainingGenerationAttempts
        ) ||

        remainingGenerationAttempts < 0 ||

        !Number.isInteger(
            optimizationAttemptsUsed
        ) ||

        optimizationAttemptsUsed < 0

    ) {

        return createDecision(

            false,

            "invalid_attempt_budget",

            "Optimization attempt budget is invalid."
        );
    }


    // ======================================
    // CHECK GENERATION ATTEMPT LIMIT
    // ======================================

    if (remainingGenerationAttempts === 0) {

        return createDecision(

            false,

            "generation_budget_exhausted",

            "No generation attempts remain."
        );
    }


    // ======================================
    // CHECK OPTIMIZATION ATTEMPT LIMIT
    // ======================================

    if (

        optimizationAttemptsUsed >=

        options.maxOptimizationAttempts

    ) {

        return createDecision(

            false,

            "optimization_budget_exhausted",

            "The optimization attempt limit has been reached."
        );
    }


    // ======================================
    // IDENTIFY INEFFICIENT FLOORS
    // ======================================

    const severeFloors = identifySevereFloors(

        qualityReport,

        options
    );


    if (severeFloors.length === 0) {

        return createDecision(

            false,

            "quality_acceptable",

            "No floor requires severe circulation optimization."
        );
    }


    // ======================================
    // OPTIMIZATION APPROVED
    // ======================================

    return createDecision(

        true,

        "severe_circulation",

        "One or more floors have excessive horizontal circulation.",

        {
            severeFloors
        }
    );
};


// ==========================================
// COMPARE ORIGINAL AND OPTIMIZED CANDIDATES
// ==========================================

const compareLayoutCandidates = ({

    originalCandidate,

    optimizedCandidate,

    customOptions = {}

} = {}) => {

    const options = {

        ...DEFAULT_OPTIMIZATION_OPTIONS,

        ...customOptions
    };


    const createDecision = (

        acceptOptimized,

        reason,

        message,

        additionalData = {}

    ) => ({

        acceptOptimized,

        selectedCandidate:

            acceptOptimized

                ? "optimized"

                : "original",

        reason,

        message,

        comparison: null,

        errors: [],

        ...additionalData
    });


    // ======================================
    // VALIDATE OPTIMIZATION CONFIGURATION
    // ======================================

    const optionErrors =
        validateOptimizationOptions(options);


    if (optionErrors.length > 0) {

        return createDecision(

            false,

            "invalid_options",

            "Optimization configuration is invalid.",

            {
                errors: optionErrors
            }
        );
    }


    // ======================================
    // VALIDATE ORIGINAL CANDIDATE
    // ======================================

    // The original candidate must be a valid fallback.

    if (

        !originalCandidate?.generatedLayout ||

        originalCandidate?.validationReport
            ?.isValid !== true ||

        !isUsableQualityReport(
            originalCandidate?.qualityReport
        )

    ) {

        return createDecision(

            false,

            "invalid_original_candidate",

            "A valid original candidate is required.",

            {
                selectedCandidate: null
            }
        );
    }


    // ======================================
    // VALIDATE OPTIMIZED GEOMETRY
    // ======================================

    // Never replace a valid layout with invalid geometry.

    if (

        !optimizedCandidate?.generatedLayout ||

        optimizedCandidate?.validationReport
            ?.isValid !== true

    ) {

        return createDecision(

            false,

            "invalid_optimized_geometry",

            "The optimized layout failed geometric validation."
        );
    }


    // ======================================
    // VALIDATE OPTIMIZED QUALITY REPORT
    // ======================================

    if (

        !isUsableQualityReport(
            optimizedCandidate.qualityReport
        )

    ) {

        return createDecision(

            false,

            "invalid_optimized_quality",

            "The optimized quality report is unavailable."
        );
    }


    const originalQuality =
        originalCandidate.qualityReport;


    const optimizedQuality =
        optimizedCandidate.qualityReport;


    // ======================================
    // VERIFY MATCHING QUALITY SETTINGS
    // ======================================

    // Compare only reports using the same quality settings.

    const matchingQualityOptions =

        Object.keys(DEFAULT_QUALITY_OPTIONS)

            .every(key =>

                Number.isFinite(
                    originalQuality.options?.[key]
                ) &&

                originalQuality.options[key] ===

                    optimizedQuality.options?.[key]
            );


    if (!matchingQualityOptions) {

        return createDecision(

            false,

            "incompatible_quality_options",

            "Both candidates must use identical quality evaluation settings."
        );
    }


    // ======================================
    // PREPARE FLOOR ANALYSIS
    // ======================================

    const originalFloors =
        originalQuality.floorAnalysis;


    const optimizedFloors =
        optimizedQuality.floorAnalysis;


    // ======================================
    // CALCULATE ABSOLUTE CIRCULATION AREA
    // ======================================

    const originalCirculationArea =

        originalFloors.reduce(

            (total, floor) =>

                total + floor.horizontalCirculationArea,

            0
        );


    const optimizedCirculationArea =

        optimizedFloors.reduce(

            (total, floor) =>

                total + floor.horizontalCirculationArea,

            0
        );


    const circulationAreaImprovement =

        originalCirculationArea -

        optimizedCirculationArea;


    // ======================================
    // VERIFY MATCHING FLOORS
    // ======================================

    const optimizedFloorMap = new Map(

        optimizedFloors.map(floor => [

            floor.floorIndex,

            floor
        ])
    );


    if (

        originalFloors.length !==
            optimizedFloors.length ||

        originalFloors.some(floor =>

            !optimizedFloorMap.has(floor.floorIndex)
        )

    ) {

        return createDecision(

            false,

            "incompatible_floor_analysis",

            "The candidates do not contain matching floors."
        );
    }


    // ======================================
    // CALCULATE IMPROVEMENT METRICS
    // ======================================

    const qualityScoreImprovement =

        optimizedQuality.qualityScore -

        originalQuality.qualityScore;


    const circulationImprovement =

        originalQuality.summary
            .horizontalCirculationPercentage -

        optimizedQuality.summary
            .horizontalCirculationPercentage;


    const originalSevereFloors =
        identifySevereFloors(

            originalQuality,

            options
        );


    const optimizedSevereFloors =
        identifySevereFloors(

            optimizedQuality,

            options
        );


    // ======================================
    // FLOOR-LEVEL CANDIDATE COMPARISON
    // ======================================

    const floorComparisons =

        originalFloors.map(originalFloor => {

            const optimizedFloor =

                optimizedFloorMap.get(
                    originalFloor.floorIndex
                );


            return {

                floorIndex:
                    originalFloor.floorIndex,

                // Absolute circulation area metrics.

                originalCirculationArea:

                    originalFloor
                        .horizontalCirculationArea,

                optimizedCirculationArea:

                    optimizedFloor
                        .horizontalCirculationArea,

                circulationAreaImprovement:

                    roundValue(

                        originalFloor
                            .horizontalCirculationArea -

                        optimizedFloor
                            .horizontalCirculationArea
                    ),

                // Circulation percentage metrics.

                originalCirculationPercentage:

                    originalFloor
                        .horizontalCirculationPercentage,

                optimizedCirculationPercentage:

                    optimizedFloor
                        .horizontalCirculationPercentage,

                circulationImprovement:

                    roundValue(

                        originalFloor
                            .horizontalCirculationPercentage -

                        optimizedFloor
                            .horizontalCirculationPercentage
                    ),

                // Architectural quality metrics.

                qualityScoreImprovement:

                    roundValue(

                        optimizedFloor.qualityScore -

                        originalFloor.qualityScore
                    ),

                classificationIssueIncrease:

                    optimizedFloor.classificationIssueCount -

                    originalFloor.classificationIssueCount,

                roomProportionIssueIncrease:

                    optimizedFloor.roomProportionIssueCount -

                    originalFloor.roomProportionIssueCount
            };
        });


    // ======================================
    // OVERALL CANDIDATE COMPARISON
    // ======================================

    const comparison = {

        originalQualityScore:
            originalQuality.qualityScore,

        optimizedQualityScore:
            optimizedQuality.qualityScore,

        qualityScoreImprovement:
            roundValue(qualityScoreImprovement),

        // Absolute circulation area comparison.

        originalCirculationArea:
            roundValue(originalCirculationArea),

        optimizedCirculationArea:
            roundValue(optimizedCirculationArea),

        circulationAreaImprovement:
            roundValue(circulationAreaImprovement),

        // Circulation percentage comparison.

        originalCirculationPercentage:

            originalQuality.summary
                .horizontalCirculationPercentage,

        optimizedCirculationPercentage:

            optimizedQuality.summary
                .horizontalCirculationPercentage,

        circulationImprovement:
            roundValue(circulationImprovement),

        // Severe circulation comparison.

        originalSevereFloorCount:
            originalSevereFloors.length,

        optimizedSevereFloorCount:
            optimizedSevereFloors.length,

        floorComparisons
    };


    const reject = (reason, message) => {

        return createDecision(

            false,

            reason,

            message,

            {
                comparison
            }
        );
    };


    // ======================================
    // PREVENT QUALITY SCORE REGRESSION
    // ======================================

    if (qualityScoreImprovement < -EPSILON) {

        return reject(

            "quality_score_regression",

            "The optimized layout has a lower quality score."
        );
    }


    // ======================================
    // PREVENT CIRCULATION REGRESSION
    // ======================================

    if (circulationImprovement < -EPSILON) {

        return reject(

            "circulation_regression",

            "Overall horizontal circulation has increased."
        );
    }


    // ======================================
    // PREVENT INDIVIDUAL FLOOR REGRESSION
    // ======================================

    if (

        floorComparisons.some(floor =>

            floor.circulationImprovement < -EPSILON ||

            floor.qualityScoreImprovement < -EPSILON
        )

    ) {

        return reject(

            "floor_quality_regression",

            "Optimization worsened at least one floor."
        );
    }


    // ======================================
    // PREVENT CLASSIFICATION REGRESSION
    // ======================================

    if (

        optimizedQuality.summary.totalClassificationIssues >

            originalQuality.summary.totalClassificationIssues ||

        floorComparisons.some(floor =>

            floor.classificationIssueIncrease > 0
        )

    ) {

        return reject(

            "classification_regression",

            "Optimization introduced additional classification issues."
        );
    }


    // ======================================
    // PREVENT ROOM PROPORTION REGRESSION
    // ======================================

    if (

        optimizedQuality.summary.totalRoomProportionIssues >

            originalQuality.summary.totalRoomProportionIssues ||

        floorComparisons.some(floor =>

            floor.roomProportionIssueIncrease > 0
        )

    ) {

        return reject(

            "room_proportion_regression",

            "Optimization introduced additional room proportion issues."
        );
    }


    // ======================================
    // PREVENT SEVERE CIRCULATION REGRESSION
    // ======================================

    if (

        optimizedSevereFloors.length >

        originalSevereFloors.length

    ) {

        return reject(

            "severe_circulation_regression",

            "More floors now have severe circulation issues."
        );
    }


    // ======================================
    // ABSOLUTE CIRCULATION AREA PROTECTION
    // ======================================

    // Reject increased total horizontal circulation area.

    if (circulationAreaImprovement < -EPSILON) {

        return reject(

            "circulation_area_regression",

            "Total horizontal circulation area has increased."
        );
    }


    // Reject increased circulation area on any floor.

    if (

        floorComparisons.some(floor =>

            floor.circulationAreaImprovement < -EPSILON
        )

    ) {

        return reject(

            "floor_circulation_area_regression",

            "Horizontal circulation area increased on at least one floor."
        );
    }


    // ======================================
    // REQUIRE ACTUAL CIRCULATION REDUCTION
    // ======================================

    // Do not accept a lower circulation percentage
    // caused only by increasing the occupied area.
    //
    // Preserve the existing insufficient_improvement
    // decision for completely unchanged candidates.

    if (

        circulationAreaImprovement <= EPSILON &&

        (

            qualityScoreImprovement > EPSILON ||

            circulationImprovement > EPSILON ||

            optimizedSevereFloors.length <
                originalSevereFloors.length
        )

    ) {

        return reject(

            "no_absolute_circulation_improvement",

            "Optimization did not reduce actual horizontal circulation area."
        );
    }


    // ======================================
    // CHECK MEANINGFUL IMPROVEMENT
    // ======================================

    const hasScoreImprovement =

        qualityScoreImprovement > EPSILON &&

        qualityScoreImprovement + EPSILON >=

            options.minimumQualityScoreImprovement;


    const hasCirculationImprovement =

        circulationImprovement > EPSILON &&

        circulationImprovement + EPSILON >=

            options.minimumCirculationImprovement;


    const hasSevereFloorImprovement =

        optimizedSevereFloors.length <

        originalSevereFloors.length;


    if (

        !hasScoreImprovement &&

        !hasCirculationImprovement &&

        !hasSevereFloorImprovement

    ) {

        return reject(

            "insufficient_improvement",

            "The optimized layout does not provide meaningful improvement."
        );
    }


    // Final protection before accepting the candidate.

    if (circulationAreaImprovement <= EPSILON) {

        return reject(

            "no_absolute_circulation_improvement",

            "Optimization did not reduce actual horizontal circulation area."
        );
    }


    // ======================================
    // ACCEPT OPTIMIZED CANDIDATE
    // ======================================

    return createDecision(

        true,

        "quality_improved",

        "The optimized layout provides measurable quality improvement.",

        {
            comparison
        }
    );
};


// ==========================================
// EXPORTS
// ==========================================

export {

    DEFAULT_OPTIMIZATION_OPTIONS,

    evaluateOptimizationEligibility,

    compareLayoutCandidates
};