
import {
    generateArchitecturalBlueprint
} from "./architecturalBlueprintService.js";

import {
    recoverArchitecturalLayout
} from "./architecturalRecoveryService.js";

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
    // 3. ATTEMPT BOUNDED LOCAL RECOVERY
    // ======================================

    const hasUsableAreaFailure =

        architecturalReport.status ===
            "wall_geometry_not_ready" &&

        Array.isArray(
            architecturalReport.warnings
        ) &&

        architecturalReport.warnings.some(

            warning =>

                warning?.code ===
                "INSUFFICIENT_USABLE_ROOM_AREA"

        );

    if (

        !isArchitectureReady(
            architecturalReport
        ) &&

        hasUsableAreaFailure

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

            // Only accept a fully validated
            // and architecturally ready result.

            const recoveryAccepted =

                recovery?.isSuccessful === true &&

                recovery?.recovered === true &&

                recovery.generatedLayout != null &&

                recovery.validationReport
                    ?.isValid === true &&

                recovery.qualityReport
                    ?.isSuccessful === true &&

                isArchitectureReady(
                    recovery.architecturalReport
                );

            if (recoveryAccepted) {

                finalLayout =
                    recovery.generatedLayout;

                finalValidationReport =
                    recovery.validationReport;

                finalQualityReport =
                    recovery.qualityReport;

                architecturalReport =
                    recovery.architecturalReport;

                recoveryReport.recovered = true;

                recoveryReport.status =
                    "recovered";

                recoveryReport.correction =

                    recovery.correction != null

                        ? structuredClone(
                            recovery.correction
                        )

                        : null;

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
    // 4. VERIFY FINAL ARCHITECTURE
    // ======================================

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
    // 5. OPTIONAL VASTU ANALYSIS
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

        // Vastu is advisory.
        // Its failure must not invalidate
        // otherwise ready architectural geometry.

        architecturalReport = {

            ...architecturalReport,

            blueprint: {

                ...architecturalReport.blueprint,

                vastuReport

            }

        };

    }

    // ======================================
    // 6. RETURN FINAL PROCESSING RESULT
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
