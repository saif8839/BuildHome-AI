import {
    generateArchitecturalBlueprint
} from "./architecturalBlueprintService.js";

import {
    recoverArchitecturalLayout
} from "./architecturalRecoveryService.js";

import {
    correctWallBoundaryLayout
} from "./wallBoundaryRecoveryService.js";

import {
    validateGeneratedLayout
} from "./layoutValidationService.js";

import {
    analyzeLayoutQuality
} from "./layoutQualityService.js";

import {
    generateVastuReport
} from "./vastuAnalysisService.js";


// ==========================================
// ARCHITECTURAL READINESS
// ==========================================

const isArchitectureReady = report =>

    report?.isSuccessful === true &&

    report?.isRenderable === true &&

    report?.isReadyForBlueprint === true;


// ==========================================
// SAFE ARCHITECTURAL FAILURE REPORT
// ==========================================

const createFailureReport = () => ({

    isSuccessful: false,

    status: "architectural_blueprint_failed",

    schemaVersion: "1.0",

    isRenderable: false,

    isReadyForBlueprint: false,

    isStructurallyVerified: false,

    isBuildingCodeVerified: false,

    errors: [
        "Unable to complete architectural blueprint processing."
    ],

    warnings: [],

    blueprint: null,

    summary: null

});


// ==========================================
// ARCHITECTURAL REPORT VALIDATION
// ==========================================

const isValidArchitecturalReport = report =>

    report !== null &&

    typeof report === "object" &&

    typeof report.isSuccessful === "boolean" &&

    typeof report.isRenderable === "boolean" &&

    typeof report.isReadyForBlueprint === "boolean";


// ==========================================
// RECOVERY FAILURE DETECTION
// ==========================================

const hasWallBoundaryFailure = report =>

    report?.status === "wall_geometry_not_ready" &&

    Array.isArray(report.warnings) &&

    report.warnings.some(warning =>

        warning?.code ===
            "WALL_OUTSIDE_BUILDABLE_REGION" ||

        warning?.code ===
            "FINALIZED_WALL_OUTSIDE_BUILDABLE_REGION"

    );


const hasUsableAreaFailure = report =>

    report?.status === "wall_geometry_not_ready" &&

    Array.isArray(report.warnings) &&

    report.warnings.some(warning =>

        warning?.code ===
            "INSUFFICIENT_USABLE_ROOM_AREA"

    );


// ==========================================
// RECOVERY RESULT VALIDATION
// ==========================================

const isAcceptedRecovery = recovery =>

    recovery?.isSuccessful === true &&

    recovery?.recovered === true &&

    recovery.generatedLayout != null &&

    recovery.validationReport?.isValid === true &&

    recovery.qualityReport?.isSuccessful === true &&

    isArchitectureReady(
        recovery.architecturalReport
    );


// ==========================================
// MAIN ARCHITECTURAL PROCESSING SERVICE
// ==========================================

const processArchitecturalLayout = async ({

    blueprint,

    generatedLayout,

    validationReport,

    qualityReport = null,

    generateArchitecture =
        generateArchitecturalBlueprint,

    recoverArchitecture =
        recoverArchitecturalLayout,

    recoverBoundary =
        correctWallBoundaryLayout,

    analyzeVastu =
        generateVastuReport

} = {}) => {

    let finalLayout = generatedLayout ?? null;

    let finalValidationReport =
        validationReport ?? null;

    let finalQualityReport =
        qualityReport ?? null;

    let architecturalReport = null;

    const recoveryReport = {

        attempted: false,

        recovered: false,

        status: "not_attempted",

        correction: null,

        attempts: []

    };

    const finish = status => ({

        isSuccessful:
            finalValidationReport?.isValid === true &&
            isArchitectureReady(architecturalReport),

        status,

        generatedLayout: finalLayout,

        validationReport: finalValidationReport,

        qualityReport: finalQualityReport,

        architecturalReport,

        recoveryReport

    });


    // ======================================
    // ACCEPT A FULLY VALID RECOVERY
    // ======================================

    const acceptRecovery = recovery => {

        const correction =

            recovery.correction != null

                ? structuredClone(
                    recovery.correction
                )

                : null;

        finalLayout =
            recovery.generatedLayout;

        finalValidationReport =
            recovery.validationReport;

        finalQualityReport =
            recovery.qualityReport;

        architecturalReport =
            recovery.architecturalReport;

        recoveryReport.recovered = true;

        recoveryReport.status = "recovered";

        recoveryReport.correction = correction;

    };


    // ======================================
    // 1. VERIFY INPUT
    // ======================================

    if (

        !blueprint ||

        typeof blueprint !== "object" ||

        !generatedLayout ||

        validationReport?.isValid !== true

    ) {

        return finish("invalid_input");

    }


    // ======================================
    // 2. GENERATE ORIGINAL ARCHITECTURE
    // ======================================

    try {

        architecturalReport =
            await generateArchitecture({

                blueprint:
                    structuredClone(blueprint),

                generatedLayout:
                    structuredClone(finalLayout)

            });

        if (
            !isValidArchitecturalReport(
                architecturalReport
            )
        ) {

            throw new Error(
                "Invalid architectural report."
            );

        }

    } catch (error) {

        console.error(
            "Architectural blueprint processing failed:",
            {
                errorName: error?.name ?? "Error"
            }
        );

        architecturalReport =
            createFailureReport();

        return finish(
            "architectural_blueprint_failed"
        );

    }


    // ======================================
    // 3. ATTEMPT WALL BOUNDARY RECOVERY
    // ======================================

    if (

        !isArchitectureReady(
            architecturalReport
        ) &&

        hasWallBoundaryFailure(
            architecturalReport
        )

    ) {

        recoveryReport.attempted = true;

        const boundaryAttempt = {

            type: "wall_boundary_clearance",

            status: "started",

            correction: null

        };

        recoveryReport.attempts.push(
            boundaryAttempt
        );

        try {

            const boundaryRecovery =
                await recoverBoundary({

                    blueprint:
                        structuredClone(blueprint),

                    generatedLayout:
                        structuredClone(finalLayout)

                });

            boundaryAttempt.status =

                boundaryRecovery?.status ??
                "invalid_boundary_recovery_result";

            recoveryReport.status =
                boundaryAttempt.status;

            if (

                boundaryRecovery?.isSuccessful === true &&

                boundaryRecovery?.corrected === true &&

                boundaryRecovery.generatedLayout != null

            ) {

                boundaryAttempt.correction =

                    boundaryRecovery.correction != null

                        ? structuredClone(
                            boundaryRecovery.correction
                        )

                        : null;

                const candidateLayout =
                    boundaryRecovery.generatedLayout;

                const candidateValidation =
                    validateGeneratedLayout({

                        blueprint:
                            structuredClone(blueprint),

                        generatedLayout:
                            structuredClone(candidateLayout)

                    });

                if (
                    candidateValidation?.isValid !== true
                ) {

                    boundaryAttempt.status =
                        "layout_validation_failed";

                    boundaryAttempt.errors =
                        candidateValidation?.errors ?? [];

                    recoveryReport.status =
                        boundaryAttempt.status;

                } else {

                    const candidateQuality =
                        analyzeLayoutQuality({

                            blueprint:
                                structuredClone(blueprint),

                            generatedLayout:
                                structuredClone(candidateLayout),

                            validationReport:
                                structuredClone(
                                    candidateValidation
                                )

                        });

                    if (

                        candidateQuality?.isSuccessful !== true ||

                        !Number.isFinite(
                            candidateQuality.qualityScore
                        )

                    ) {

                        boundaryAttempt.status =
                            "quality_analysis_failed";

                        recoveryReport.status =
                            boundaryAttempt.status;

                    } else {

                        const candidateArchitecture =
                            await generateArchitecture({

                                blueprint:
                                    structuredClone(blueprint),

                                generatedLayout:
                                    structuredClone(
                                        candidateLayout
                                    )

                            });

                        if (

                            !isValidArchitecturalReport(
                                candidateArchitecture
                            )

                        ) {

                            throw new Error(
                                "Invalid boundary recovery architectural report."
                            );

                        }

                        let candidateRecovery = {

                            isSuccessful:
                                isArchitectureReady(
                                    candidateArchitecture
                                ),

                            recovered:
                                isArchitectureReady(
                                    candidateArchitecture
                                ),

                            generatedLayout:
                                candidateLayout,

                            validationReport:
                                candidateValidation,

                            qualityReport:
                                candidateQuality,

                            architecturalReport:
                                candidateArchitecture,

                            correction:
                                boundaryRecovery.correction

                        };


                        // ==========================
                        // REUSE EXISTING AREA RECOVERY
                        // ==========================

                        if (

                            !isArchitectureReady(
                                candidateArchitecture
                            ) &&

                            !hasWallBoundaryFailure(
                                candidateArchitecture
                            ) &&

                            hasUsableAreaFailure(
                                candidateArchitecture
                            )

                        ) {

                            const areaRecovery =
                                await recoverArchitecture({

                                    blueprint:
                                        structuredClone(
                                            blueprint
                                        ),

                                    generatedLayout:
                                        structuredClone(
                                            candidateLayout
                                        )

                                });

                            if (

                                Array.isArray(
                                    areaRecovery?.attempts
                                )

                            ) {

                                recoveryReport.attempts.push(

                                    ...structuredClone(
                                        areaRecovery.attempts
                                    )

                                );

                            }

                            if (
                                isAcceptedRecovery(
                                    areaRecovery
                                )
                            ) {

                                candidateRecovery = {

                                    ...areaRecovery,

                                    correction: {

                                        type:
                                            "boundary_and_usable_area",

                                        boundary:
                                            boundaryRecovery.correction,

                                        usableArea:
                                            areaRecovery.correction ?? null

                                    }

                                };

                            } else {

                                candidateRecovery = null;

                                boundaryAttempt.status =

                                    areaRecovery?.isSuccessful === true

                                        ? "invalid_recovery_result"

                                        : areaRecovery?.status ??
                                            "area_recovery_failed";

                                recoveryReport.status =
                                    boundaryAttempt.status;

                            }

                        }


                        // ==========================
                        // VERIFY FINAL CANDIDATE
                        // ==========================

                        if (
                            isAcceptedRecovery(
                                candidateRecovery
                            )
                        ) {

                            const originalQuality =

                                finalQualityReport
                                    ?.isSuccessful === true &&

                                Number.isFinite(
                                    finalQualityReport.qualityScore
                                )

                                    ? finalQualityReport

                                    : analyzeLayoutQuality({

                                        blueprint:
                                            structuredClone(
                                                blueprint
                                            ),

                                        generatedLayout:
                                            structuredClone(
                                                finalLayout
                                            ),

                                        validationReport:
                                            structuredClone(
                                                finalValidationReport
                                            )

                                    });

                            const qualityScoreLoss =

                                originalQuality?.qualityScore -

                                candidateRecovery
                                    .qualityReport.qualityScore;

                            if (

                                originalQuality?.isSuccessful !== true ||

                                !Number.isFinite(
                                    qualityScoreLoss
                                )

                            ) {

                                boundaryAttempt.status =
                                    "quality_analysis_failed";

                                recoveryReport.status =
                                    boundaryAttempt.status;

                            } else if (
                                qualityScoreLoss > 5
                            ) {

                                boundaryAttempt.status =
                                    "quality_score_loss_exceeded";

                                boundaryAttempt.qualityScoreLoss =
                                    qualityScoreLoss;

                                recoveryReport.status =
                                    boundaryAttempt.status;

                            } else {

                                acceptRecovery(
                                    candidateRecovery
                                );

                                boundaryAttempt.status =
                                    "recovered";

                                boundaryAttempt.qualityScoreLoss =
                                    qualityScoreLoss;

                            }

                        } else if (
                            candidateRecovery !== null
                        ) {

                            boundaryAttempt.status =

                                candidateArchitecture.status ??
                                "architecture_not_ready";

                            recoveryReport.status =
                                boundaryAttempt.status;

                        }

                    }

                }

            } else if (
                boundaryRecovery?.isSuccessful === true
            ) {

                boundaryAttempt.status =
                    "invalid_boundary_recovery_result";

                recoveryReport.status =
                    boundaryAttempt.status;

            }

        } catch (error) {

            boundaryAttempt.status =
                "boundary_recovery_failed";

            recoveryReport.status =
                "boundary_recovery_failed";

            console.error(
                "Wall boundary recovery failed:",
                {
                    errorName:
                        error?.name ?? "Error"
                }
            );

        }

    }


    // ======================================
    // 4. EXISTING USABLE AREA RECOVERY
    // ======================================

    else if (

        !isArchitectureReady(
            architecturalReport
        ) &&

        hasUsableAreaFailure(
            architecturalReport
        )

    ) {

        recoveryReport.attempted = true;

        try {

            const recovery =
                await recoverArchitecture({

                    blueprint:
                        structuredClone(blueprint),

                    generatedLayout:
                        structuredClone(finalLayout)

                });

            recoveryReport.status =

                recovery?.status ??
                "invalid_recovery_result";

            recoveryReport.attempts =

                Array.isArray(recovery?.attempts)

                    ? structuredClone(
                        recovery.attempts
                    )

                    : [];

            if (
                isAcceptedRecovery(recovery)
            ) {

                acceptRecovery(recovery);

            } else if (
                recovery?.isSuccessful === true
            ) {

                recoveryReport.status =
                    "invalid_recovery_result";

            }

        } catch (error) {

            recoveryReport.status =
                "recovery_failed";

            console.error(
                "Architectural recovery failed:",
                {
                    errorName:
                        error?.name ?? "Error"
                }
            );

        }

    } else {

        recoveryReport.status =

            isArchitectureReady(
                architecturalReport
            )

                ? "not_required"

                : "unsupported_failure";

    }


    // ======================================
    // 5. VERIFY FINAL ARCHITECTURE
    // ======================================

    // Failed recovery does not replace the
    // original validated layout or its reports.
    //
    // The original layout remains available
    // for conceptual visualization.

    if (
        !isArchitectureReady(
            architecturalReport
        )
    ) {

        return finish(
            "architecture_not_ready"
        );

    }


    // ======================================
    // 6. OPTIONAL VASTU ANALYSIS
    // ======================================

    if (blueprint.vastu?.enabled === true) {

        let vastuReport;

        try {

            vastuReport = await analyzeVastu({

                blueprint:
                    structuredClone(blueprint),

                architecturalBlueprint:
                    structuredClone(
                        architecturalReport.blueprint
                    )

            });

            if (

                !vastuReport ||

                vastuReport.enabled !== true ||

                typeof vastuReport.isSuccessful
                    !== "boolean"

            ) {

                throw new Error(
                    "Invalid Vastu analysis report."
                );

            }

        } catch (error) {

            vastuReport = {

                enabled: true,

                isSuccessful: false,

                status: "vastu_analysis_failed",

                schemaVersion: "1.0",

                floors: [],

                errors: [
                    "Unable to complete Vastu analysis."
                ]

            };

        }

        // Vastu remains advisory.

        architecturalReport = {

            ...architecturalReport,

            blueprint: {

                ...architecturalReport.blueprint,

                vastuReport

            }

        };

    }


    // ======================================
    // 7. RETURN FINAL PROCESSING RESULT
    // ======================================

    return finish(

        recoveryReport.recovered

            ? "recovered"

            : "completed"

    );

};


export {

    processArchitecturalLayout

};


export default processArchitecturalLayout;