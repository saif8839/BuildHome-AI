import { processArchitecturalLayout } from "../services/architecturalProcessingService.js";

import mongoose from "mongoose";
import User from "../models/userModel.js";
import Blueprint from "../models/blueprintModel.js";

import {
    reserveBlueprintCredits,
    finalizeBlueprintCredits,
    refundBlueprintCredits,
    unlockBlueprint3D
} from "../services/blueprintCreditService.js";

import {
    calculateSpaceFeasibility
} from "../services/spaceFeasibilityService.js";

import {
    calculateBuildableArea
} from "../services/buildableAreaService.js";

import {
    generateValidatedBlueprint
} from "../services/blueprintGenerationService.js";

import {
    generateArchitecturalBlueprint
} from "../services/architecturalBlueprintService.js";


// ==========================================
// CREATE BLUEPRINT
// ==========================================

const createBlueprint = async (req, res) => {

    // 1. Validate request body

    if (
        !req.body ||
        typeof req.body !== "object" ||
        Array.isArray(req.body)
    ) {
        return res.status(400).json({
            message: "Request body must be a valid object."
        });
    }

    // 2. Extract blueprint details

    const {
        title,
        buildingType,
        plot,
        setbacks,
        requirements,
        vastu,
        preferences,
        jurisdiction
    } = req.body;

    // 3. Validate required fields

    if (!buildingType || !plot || !requirements) {
        return res.status(400).json({
            message: "Building type, plot details and requirements are required."
        });
    }

    // 4. Validate plot object

    if (
        typeof plot !== "object" ||
        plot === null ||
        Array.isArray(plot)
    ) {
        return res.status(400).json({
            message: "Plot must be a valid object."
        });
    }

    // 5. Validate building type

    const allowedBuildingTypes = [
        "residential",
        "educational",
        "office",
        "commercial",
        "healthcare",
        "hospitality",
        "industrial",
        "mixed_use",
        "other"
    ];

    if (!allowedBuildingTypes.includes(buildingType)) {
        return res.status(400).json({
            message: "Invalid building type."
        });
    }

    // 6. Validate plot structure

    if (
        !Array.isArray(plot.boundary) ||
        !Number.isInteger(plot.roadEdgeIndex) ||
        (
            plot.unit !== undefined &&
            !["ft", "m"].includes(plot.unit)
        )
    ) {
        return res.status(400).json({
            message: "Please provide valid plot boundary, road edge and measurement unit."
        });
    }

    // 7. Validate setbacks array

    if (
        setbacks !== undefined &&
        !Array.isArray(setbacks)
    ) {
        return res.status(400).json({
            message: "Setbacks must be provided as an array."
        });
    }

    // 8. Calculate buildable geometry

    const geometryResult = calculateBuildableArea({
        boundary: plot.boundary,
        roadEdgeIndex: plot.roadEdgeIndex,
        setbacks: setbacks ?? []
    });

    if (!geometryResult.isValid) {
        return res.status(400).json({
            message: "Invalid plot or buildable geometry.",
            errors: geometryResult.errors
        });
    }

    // 9. Validate requirements object

    if (
        typeof requirements !== "object" ||
        requirements === null ||
        Array.isArray(requirements)
    ) {
        return res.status(400).json({
            message: "Requirements must be a valid object."
        });
    }

    // Validate floors

    if (
        requirements.floors !== undefined &&
        (
            !Number.isInteger(requirements.floors) ||
            requirements.floors < 1 ||
            requirements.floors > 100
        )
    ) {
        return res.status(400).json({
            message: "Floors must be an integer between 1 and 100."
        });
    }

    // Validate occupancy

    if (
        requirements.totalOccupancy !== undefined &&
        (
            !Number.isInteger(requirements.totalOccupancy) ||
            requirements.totalOccupancy < 0
        )
    ) {
        return res.status(400).json({
            message: "Total occupancy must be a non-negative integer."
        });
    }

    // Validate spaces array

    if (
        requirements.spaces !== undefined &&
        !Array.isArray(requirements.spaces)
    ) {
        return res.status(400).json({
            message: "Spaces must be provided as an array."
        });
    }

    const totalFloors = requirements.floors ?? 1;

    // Validate individual spaces

    if (requirements.spaces) {

        for (
            const [index, space]
            of requirements.spaces.entries()
        ) {

            if (
                typeof space !== "object" ||
                space === null ||
                Array.isArray(space)
            ) {
                return res.status(400).json({
                    message: `Space at index ${index} must be a valid object.`
                });
            }

            // Validate spaceType

            if (
                typeof space.spaceType !== "string" ||
                !space.spaceType.trim() ||
                space.spaceType.trim().length > 100
            ) {
                return res.status(400).json({
                    message: `Space at index ${index} must have a valid spaceType of at most 100 characters.`
                });
            }

            // Validate quantity

            if (
                !Number.isInteger(space.quantity) ||
                space.quantity < 1 ||
                space.quantity > 200
            ) {
                return res.status(400).json({
                    message: `Quantity for space at index ${index} must be between 1 and 200.`
                });
            }

            // Validate capacity

            if (
                space.capacity !== undefined &&
                (
                    !Number.isInteger(space.capacity) ||
                    space.capacity < 1
                )
            ) {
                return res.status(400).json({
                    message: `Capacity for space at index ${index} must be a positive integer.`
                });
            }

            // Validate minimum area

            if (
                space.minimumArea !== undefined &&
                (
                    typeof space.minimumArea !== "number" ||
                    !Number.isFinite(space.minimumArea) ||
                    space.minimumArea < 0
                )
            ) {
                return res.status(400).json({
                    message: `Minimum area for space at index ${index} must be a non-negative number.`
                });
            }

            // Validate preferred floor

            if (
                space.preferredFloor !== undefined &&
                (
                    !Number.isInteger(space.preferredFloor) ||
                    space.preferredFloor < 0 ||
                    space.preferredFloor >= totalFloors
                )
            ) {
                return res.status(400).json({
                    message: `Preferred floor for space at index ${index} must be within the building's floor range.`
                });
            }

            // Validate notes

            if (
                space.notes !== undefined &&
                (
                    typeof space.notes !== "string" ||
                    space.notes.length > 500
                )
            ) {
                return res.status(400).json({
                    message: `Notes for space at index ${index} must be a string of at most 500 characters.`
                });
            }
        }
    }

    // Validate special requirements

    if (
        requirements.specialRequirements !== undefined &&
        (
            typeof requirements.specialRequirements !== "string" ||
            requirements.specialRequirements.length > 2000
        )
    ) {
        return res.status(400).json({
            message: "Special requirements must be a string of at most 2000 characters."
        });
    }

    // 10. Validate Vastu object

    if (
        vastu !== undefined &&
        (
            typeof vastu !== "object" ||
            vastu === null ||
            Array.isArray(vastu)
        )
    ) {
        return res.status(400).json({
            message: "Vastu preferences must be a valid object."
        });
    }

    if (vastu) {

        // Validate enabled

        if (
            vastu.enabled !== undefined &&
            typeof vastu.enabled !== "boolean"
        ) {
            return res.status(400).json({
                message: "Vastu enabled must be a boolean."
            });
        }

        // Validate priority

        const allowedPriorities = [
            "flexible",
            "balanced",
            "high"
        ];

        if (
            vastu.priority !== undefined &&
            !allowedPriorities.includes(vastu.priority)
        ) {
            return res.status(400).json({
                message: "Invalid Vastu priority."
            });
        }

        // Validate spacePreferences array

        if (
            vastu.spacePreferences !== undefined &&
            !Array.isArray(vastu.spacePreferences)
        ) {
            return res.status(400).json({
                message: "Vastu spacePreferences must be an array."
            });
        }

        // Validate individual Vastu preferences

        if (vastu.spacePreferences) {

            const allowedDirections = [
                "north",
                "northeast",
                "east",
                "southeast",
                "south",
                "southwest",
                "west",
                "northwest"
            ];

            for (
                const [index, preference]
                of vastu.spacePreferences.entries()
            ) {

                if (
                    typeof preference !== "object" ||
                    preference === null ||
                    Array.isArray(preference)
                ) {
                    return res.status(400).json({
                        message: `Vastu preference at index ${index} must be a valid object.`
                    });
                }

                if (
                    typeof preference.spaceType !== "string" ||
                    !preference.spaceType.trim() ||
                    preference.spaceType.trim().length > 100
                ) {
                    return res.status(400).json({
                        message: `Vastu preference at index ${index} must have a valid spaceType of at most 100 characters.`
                    });
                }

                if (
                    !allowedDirections.includes(
                        preference.preferredDirection
                    )
                ) {
                    return res.status(400).json({
                        message: `Invalid preferred direction at Vastu preference index ${index}.`
                    });
                }
            }
        }
    }

    // 11. Validate general preferences

    if (
        preferences !== undefined &&
        (
            typeof preferences !== "string" ||
            !preferences.trim() ||
            preferences.length > 1000
        )
    ) {
        return res.status(400).json({
            message: "Preferences must be a non-empty string of at most 1000 characters."
        });
    }

    // 12. Validate title

    if (
        title !== undefined &&
        (
            typeof title !== "string" ||
            !title.trim() ||
            title.trim().length > 100
        )
    ) {
        return res.status(400).json({
            message: "Title must be a non-empty string of at most 100 characters."
        });
    }

    // 13. Validate jurisdiction object

    if (
        jurisdiction !== undefined &&
        (
            typeof jurisdiction !== "object" ||
            jurisdiction === null ||
            Array.isArray(jurisdiction)
        )
    ) {
        return res.status(400).json({
            message: "Jurisdiction must be a valid object."
        });
    }

    if (jurisdiction) {

        const jurisdictionFields = [
            "country",
            "state",
            "city"
        ];

        for (const field of jurisdictionFields) {

            if (
                jurisdiction[field] !== undefined &&
                (
                    typeof jurisdiction[field] !== "string" ||
                    !jurisdiction[field].trim() ||
                    jurisdiction[field].trim().length > 100
                )
            ) {
                return res.status(400).json({
                    message: `${field} must be a non-empty string of at most 100 characters.`
                });
            }
        }
    }

    // ======================================
    // CALCULATE PRELIMINARY SPACE FEASIBILITY
    // ======================================

    const feasibilityReport = calculateSpaceFeasibility({

        geometry: geometryResult,

        requirements,

        unit: plot.unit ?? "ft"

    }, {

        infrastructureAllowance: 0.25

    });

    if (!feasibilityReport.isValid) {
        return res.status(400).json({
            message: "Invalid feasibility input.",
            errors: feasibilityReport.errors
        });
    }

    if (feasibilityReport.isFeasible === false) {
        return res.status(422).json({
            message: "Requested spaces exceed available building capacity.",
            feasibilityReport
        });
    }

    // 14. Create blueprint document

    const blueprint = await Blueprint.create({

        user: req.user._id,

        title: title?.trim(),

        buildingType,

        plot,

        setbacks: setbacks ?? [],

        geometry: {

            plotArea: geometryResult.plotArea,

            buildableArea: geometryResult.buildableArea,

            setbackArea: geometryResult.setbackArea,

            buildablePercentage: Math.min(
                100,
                geometryResult.buildablePercentage
            ),

            buildableRegions:
                geometryResult.buildableRegions

        },

        feasibilityReport,

        requirements,

        vastu,

        preferences: preferences?.trim(),

        jurisdiction

    });

    // 15. Send response

    return res.status(201).json({
        message: "Blueprint created successfully.",
        blueprint
    });

};


// ==========================================
// SERVER-CONTROLLED GENERATION CONFIGURATION
// ==========================================

const generationOptions = Object.freeze({

    maxAttempts: 2,

    maxNetworkRetries: 0,

    initialRetryDelayMs: 1000,

    optimization: Object.freeze({

        enabled: true,

        maxOptimizationAttempts: 1,

        minimumQualityScoreImprovement: 2,

        minimumCirculationImprovement: 2,

        severeCirculationPercentage: 20

    })

});


// ==========================================
// SAFE ARCHITECTURAL PROCESSING
// ==========================================

const buildArchitecturalReport = async ({
    blueprint,
    generatedLayout,
    generateArchitecture
}) => {

    try {

        const report = await generateArchitecture({

            blueprint: structuredClone(blueprint),

            generatedLayout: structuredClone(
                generatedLayout
            )

        });

        if (
            !report ||
            typeof report !== "object" ||
            typeof report.isSuccessful !== "boolean" ||
            typeof report.isRenderable !== "boolean" ||
            typeof report.isReadyForBlueprint !== "boolean"
        ) {
            throw new Error(
                "Invalid architectural report."
            );
        }

        return report;

    } catch (error) {

        console.error(
            "Architectural blueprint processing failed:",
            {
                errorName: error?.name ?? "Error"
            }
        );

        return {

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

        };

    }

};


// ==========================================
// INJECTABLE GENERATION HANDLER FACTORY
// ==========================================

const createGenerationHandlers = ({

    model = Blueprint,

    userModel = User,

    generate = generateValidatedBlueprint,

    generateArchitecture = generateArchitecturalBlueprint,

    reserveCredits = reserveBlueprintCredits,

    finalizeCredits = finalizeBlueprintCredits,

    refundCredits = refundBlueprintCredits,

    unlock3D = unlockBlueprint3D

} = {}) => {


    // ======================================
    // GENERATE BLUEPRINT
    // ======================================

    const generateBlueprint = async (req, res) => {

        let lockedBlueprint = null;

        let generationResult = null;

        let architecturalReport = null;

        let persistenceData = null;

        try {

            // 1. Verify authentication

            const userId = req.user?._id;

            if (!userId) {
                return res.status(401).json({
                    message: "Authentication required."
                });
            }

            if (req.user.isActive === false) {
                return res.status(403).json({
                    message: "Your account is inactive."
                });
            }

            // 2. Validate blueprint ID

            const blueprintId = req.params.id;

            if (
                typeof blueprintId !== "string" ||
                !mongoose.isObjectIdOrHexString(blueprintId)
            ) {
                return res.status(400).json({
                    message: "Invalid blueprint ID."
                });
            }

            // 3. Verify ownership

            const blueprint = await model.findOne({
                _id: blueprintId,
                user: userId
            });

            if (!blueprint) {
                return res.status(404).json({
                    message: "Blueprint not found."
                });
            }

            // 4. Reuse existing completed blueprint

            if (blueprint.status === "completed") {

                if (
                    !blueprint.generatedLayout ||
                    blueprint.validationReport?.isValid !== true
                ) {
                    return res.status(409).json({
                        message:
                            "Completed blueprint contains inconsistent generation data."
                    });
                }

                if (blueprint.architecturalReport != null) {

                    return res.status(200).json({

                        message:
                            "Blueprint has already been generated.",

                        reusedExistingLayout: true,

                        creditsDeducted: 0,

                        blueprint

                    });

                }

                // Process legacy completed layouts
                // without another AI request.

                const existingArchitecturalReport =
                    await buildArchitecturalReport({

                        blueprint: blueprint.toObject(),

                        generatedLayout:
                            blueprint.generatedLayout,

                        generateArchitecture

                    });

                const updatedBlueprint =
                    await model.findOneAndUpdate(
                        {
                            _id: blueprintId,
                            user: userId,
                            status: "completed",
                            architecturalReport: null
                        },
                        {
                            $set: {
                                architecturalReport:
                                    existingArchitecturalReport
                            }
                        },
                        {
                            returnDocument: "after",
                            runValidators: true
                        }
                    );

                const savedBlueprint =
                    updatedBlueprint ??
                    await model.findOne({
                        _id: blueprintId,
                        user: userId
                    });

                if (
                    !savedBlueprint ||
                    savedBlueprint.status !== "completed" ||
                    savedBlueprint.architecturalReport == null
                ) {
                    return res.status(409).json({
                        message:
                            "Blueprint status changed. Retrieve its current status before trying again."
                    });
                }

                return res.status(200).json({

                    message:
                        "Architectural processing completed for the existing layout.",

                    reusedExistingLayout: true,

                    creditsDeducted: 0,

                    blueprint: savedBlueprint

                });

            }

            // 5. Prevent duplicate generation

            if (
                ["queued", "generating", "validating"]
                    .includes(blueprint.status)
            ) {
                return res.status(409).json({

                    message:
                        "Blueprint generation is already in progress.",

                    status: blueprint.status

                });
            }

            // 6. Verify generation prerequisites

            if (
                !blueprint.plot ||
                !blueprint.geometry ||
                !blueprint.requirements ||
                !Array.isArray(
                    blueprint.geometry.buildableRegions
                ) ||
                blueprint.geometry.buildableRegions.length === 0
            ) {
                return res.status(422).json({
                    message:
                        "Blueprint does not contain valid generation prerequisites."
                });
            }

            if (
                blueprint.feasibilityReport?.isValid !== true ||
                blueprint.feasibilityReport?.isFeasible === false
            ) {
                return res.status(422).json({

                    message:
                        "Blueprint feasibility requirements are not satisfied.",

                    feasibilityReport:
                        blueprint.feasibilityReport

                });
            }

            // 7. Reserve credits and acquire lock

            lockedBlueprint = await reserveCredits({

                blueprintId,

                userId,

                model,

                userModel

            });

            if (!lockedBlueprint) {
                return res.status(409).json({
                    message:
                        "Unable to reserve blueprint generation credits."
                });
            }

            // 8. Execute AI generation pipeline

            generationResult = await generate(

                lockedBlueprint.toObject(),

                generationOptions

            );

            // 9. Verify generated layout

            const generationSuccessful =

                generationResult.isSuccessful === true &&

                generationResult.generatedLayout != null &&

                generationResult.validationReport?.isValid === true;

            // 10. Architectural processing

            const processingResult = generationSuccessful

                ? await processArchitecturalLayout({

                    blueprint: lockedBlueprint.toObject(),

                    generatedLayout:
                        generationResult.generatedLayout,

                    validationReport:
                        generationResult.validationReport,

                    qualityReport:
                        generationResult.qualityReport ?? null,

                    generateArchitecture

                })

                : null;

            architecturalReport =
                processingResult?.architecturalReport ?? null;

            if (architecturalReport && processingResult) {

                architecturalReport = {

                    ...architecturalReport,

                    recoveryReport:
                        processingResult.recoveryReport

                };

            }

            const architectureReady =

                generationSuccessful &&

                processingResult?.isSuccessful === true &&

                processingResult.validationReport?.isValid === true &&

                architecturalReport?.isSuccessful === true &&

                architecturalReport?.isRenderable === true &&

                architecturalReport?.isReadyForBlueprint === true;

            // Architectural readiness is advisory.
            // Valid generated geometry determines completion.

            const layoutReady =

                generationSuccessful &&

                processingResult?.validationReport?.isValid === true &&

                processingResult.generatedLayout != null &&

                Array.isArray(
                    processingResult.generatedLayout.floors
                ) &&

                processingResult.generatedLayout.floors.length > 0 &&

                processingResult.generatedLayout.floors.every(
                    floor =>

                        Array.isArray(floor?.spaces) &&

                        floor.spaces.length > 0
                ) &&

                architecturalReport?.status !==
                    "architectural_blueprint_failed";


            // 11. Prepare persistence data

            persistenceData = {

                generatedLayout: generationSuccessful

                    ? processingResult.generatedLayout

                    : null,

                validationReport:

                    processingResult?.validationReport ??

                    generationResult.validationReport ??

                    null,

                qualityReport:

                    processingResult?.qualityReport ??

                    generationResult.qualityReport ??

                    null,

                optimizationReport:

                    processingResult?.recoveryReport?.recovered === true &&

                    generationResult.optimizationReport != null

                        ? {

                            ...generationResult.optimizationReport,

                            appliesToFinalLayout: false,

                            supersededByArchitecturalRecovery: true

                        }

                        : generationResult.optimizationReport ?? null,

                architecturalReport,

                generationMetadata:
                    generationResult.metadata ?? null,

                generationAttempts:

                    Array.isArray(generationResult.attempts)

                        ? generationResult.attempts

                        : [],

                errorMessage: layoutReady

                    ? null

                    : architecturalReport?.status ===
                        "architectural_blueprint_failed"

                        ? "Architectural processing encountered an unexpected error."

                        : "Blueprint generation did not produce a valid layout."

            };


            // 12. Refund unsuccessful generation

            if (!layoutReady) {

                const refundedBlueprint =
                    await refundCredits({

                        blueprintId: lockedBlueprint._id,

                        userId,

                        creditReservedAt:
                            lockedBlueprint.creditReservedAt,

                        persistenceData,

                        model,

                        userModel

                    });

                lockedBlueprint = null;

                const retryable =

                    !generationSuccessful &&

                    generationResult.failure?.retryable === true;

                let responseStatus = 502;

                if (
                    architecturalReport?.status ===
                        "architectural_blueprint_failed"
                ) {

                    responseStatus = 500;

                } else if (retryable) {

                    responseStatus = 503;

                } else if (
                    generationSuccessful ||
                    generationResult.validationReport?.isValid === false
                ) {

                    responseStatus = 422;

                }

                return res.status(responseStatus).json({

                    message: responseStatus === 500

                        ? "Architectural processing encountered an unexpected error. Credits refunded."

                        : retryable

                            ? "AI generation is temporarily unavailable. Credits refunded."

                            : "Unable to generate a valid blueprint. Credits refunded.",

                    status: refundedBlueprint.status,

                    generationStatus:
                        generationResult.status,

                    retryable,

                    blueprintId: refundedBlueprint._id,

                    creditStatus:
                        refundedBlueprint.creditStatus,

                    creditsCharged:
                        refundedBlueprint.creditsCharged,

                    creditsRefunded: 3

                });

            }

            // 13. Finalize successful generation

            const updatedBlueprint =
                await finalizeCredits({

                    blueprintId: lockedBlueprint._id,

                    userId,

                    creditReservedAt:
                        lockedBlueprint.creditReservedAt,

                    persistenceData,

                    model

                });

            lockedBlueprint = null;

            return res.status(200).json({

                message: architectureReady

                    ? "Architectural blueprint generated successfully."

                    : "Blueprint generated successfully. Architectural review is required.",

                reusedExistingLayout: false,

                creditsDeducted:
                    updatedBlueprint.creditsCharged,

                blueprint: updatedBlueprint

            });

        } catch (error) {

            // 14. Handle unexpected failures

            console.error(
                "Blueprint generation controller failed:",
                {
                    blueprintId: req.params?.id,
                    errorName: error.name,
                    status: error.statusCode ?? null
                }
            );

            let creditsRefunded = 0;

            if (lockedBlueprint) {

                try {

                    await refundCredits({

                        blueprintId: lockedBlueprint._id,

                        userId: req.user?._id,

                        creditReservedAt:
                            lockedBlueprint.creditReservedAt,

                        persistenceData: {

                            ...(persistenceData ?? {

                                generatedLayout: null,

                                validationReport: null,

                                qualityReport: null,

                                optimizationReport: null,

                                architecturalReport: null,

                                generationMetadata:
                                    generationResult?.metadata ?? null,

                                generationAttempts:

                                    Array.isArray(generationResult?.attempts)

                                        ? generationResult.attempts

                                        : []

                            }),

                            errorMessage:
                                "An unexpected error interrupted blueprint generation."

                        },

                        model,

                        userModel

                    });

                    creditsRefunded = 3;

                } catch (refundError) {

                    console.error(
                        "Unable to refund blueprint credits:",
                        {
                            blueprintId: lockedBlueprint._id,
                            errorName: refundError.name
                        }
                    );

                }

            }

            if (
                error.statusCode === 402 ||
                error.statusCode === 409
            ) {
                return res.status(error.statusCode).json({

                    message: error.message,

                    creditsRefunded

                });
            }

            return res.status(500).json({

                message:
                    "An unexpected error occurred during blueprint generation.",

                creditsRefunded

            });

        }

    };


    // ======================================
    // GET BLUEPRINT BY ID
    // ======================================

    const getBlueprint = async (req, res) => {

        try {

            const userId = req.user?._id;

            if (!userId) {
                return res.status(401).json({
                    message: "Authentication required."
                });
            }

            const blueprintId = req.params.id;

            if (
                typeof blueprintId !== "string" ||
                !mongoose.isObjectIdOrHexString(blueprintId)
            ) {
                return res.status(400).json({
                    message: "Invalid blueprint ID."
                });
            }

            const blueprint = await model.findOne({

                _id: blueprintId,

                user: userId

            });

            if (!blueprint) {
                return res.status(404).json({
                    message: "Blueprint not found."
                });
            }

            return res.status(200).json({

                message: "Blueprint retrieved successfully.",

                blueprint

            });

        } catch (error) {

            console.error(
                "Blueprint retrieval failed:",
                {
                    blueprintId: req.params?.id,
                    errorName: error.name
                }
            );

            return res.status(500).json({
                message: "Unable to retrieve blueprint."
            });

        }

    };


    // ======================================
    // UNLOCK 3D BLUEPRINT VISUALIZATION
    // ======================================

    const unlock3DVisualization = async (req, res) => {

        try {

            // 1. Verify authentication

            const userId = req.user?._id;

            if (
                !userId ||
                !mongoose.isObjectIdOrHexString(userId)
            ) {

                return res.status(401).json({
                    message: "Authentication required."
                });

            }

            // 2. Reject inactive accounts

            if (req.user.isActive === false) {

                return res.status(403).json({
                    message: "Your account is inactive."
                });

            }

            // 3. Validate blueprint identifier

            const blueprintId = req.params?.id;

            if (
                typeof blueprintId !== "string" ||
                !mongoose.isObjectIdOrHexString(blueprintId)
            ) {

                return res.status(400).json({
                    message: "Invalid blueprint ID."
                });

            }

            // 4. Execute atomic 3D unlock service
            //
            // The service verifies:
            // - Blueprint ownership
            // - Active user account
            // - Completed generation
            // - Valid generated layout
            // - Finalized 2D credits
            // - Sufficient available credits
            // - Duplicate unlock protection
            //
            // Credit deduction and unlocking occur
            // within the same MongoDB transaction.

            const result = await unlock3D({

                blueprintId,

                userId,

                model,

                userModel

            });

            // 5. Return unlock result

            return res.status(200).json({

                message: result.alreadyUnlocked

                    ? "3D visualization is already unlocked."

                    : "3D visualization unlocked successfully.",

                is3DUnlocked: result.is3DUnlocked,

                alreadyUnlocked: result.alreadyUnlocked,

                creditsDeducted: result.creditsDeducted,

                creditsCharged: result.creditsCharged,

                remainingCredits: result.remainingCredits,

                blueprint: result.blueprint

            });

        } catch (error) {

            // 6. Handle known service errors

            const expectedStatusCodes = [
                400,
                401,
                402,
                403,
                404,
                409,
                422
            ];

            if (
                expectedStatusCodes.includes(
                    error?.statusCode
                )
            ) {

                return res.status(error.statusCode).json({

                    message: error.message

                });

            }

            // 7. Handle unexpected failures
            //
            // The credit service manages transaction
            // rollback. Do not manually refund here,
            // because that could create extra credits.

            console.error(
                "3D blueprint unlock controller failed:",
                {
                    blueprintId: req.params?.id,
                    errorName: error?.name ?? "Error",
                    status: error?.statusCode ?? null
                }
            );

            return res.status(500).json({

                message:
                    "Unable to unlock 3D visualization."

            });

        }

    };


    // ======================================
    // RETURN INJECTABLE HANDLERS
    // ======================================

    return {

        generateBlueprint,

        getBlueprint,

        unlock3DVisualization

    };

};


// ==========================================
// INITIALIZE PRODUCTION CONTROLLER
// ==========================================

const {

    generateBlueprint,

    getBlueprint,

    unlock3DVisualization

} = createGenerationHandlers();


// ==========================================
// EXPORT BLUEPRINT CONTROLLER
// ==========================================

const blueprintController = {

    createBlueprint,

    generateBlueprint,

    getBlueprint,

    unlock3DVisualization

};


// Named export for offline controller testing.

export {

    createGenerationHandlers

};


// Default export for Express routes.

export default blueprintController;
