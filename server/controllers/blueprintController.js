import mongoose from "mongoose";

import Blueprint from "../models/blueprintModel.js";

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


    // 8. Validate plot and calculate buildable geometry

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

                // Validate preference object

                if (
                    typeof preference !== "object" ||
                    preference === null ||
                    Array.isArray(preference)
                ) {
                    return res.status(400).json({
                        message: `Vastu preference at index ${index} must be a valid object.`
                    });
                }


                // Validate spaceType

                if (
                    typeof preference.spaceType !== "string" ||
                    !preference.spaceType.trim() ||
                    preference.spaceType.trim().length > 100
                ) {
                    return res.status(400).json({
                        message: `Vastu preference at index ${index} must have a valid spaceType of at most 100 characters.`
                    });
                }


                // Validate preferred direction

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


    // Validate jurisdiction fields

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


    // Reject invalid feasibility inputs.

    if (!feasibilityReport.isValid) {
        return res.status(400).json({
            message: "Invalid feasibility input.",
            errors: feasibilityReport.errors
        });
    }


    // Reject physically infeasible requirements.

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

// Architectural processing is independent of AI
// generation and does not consume Gemini credits.
//
// Preserve the valid AI layout even if architectural
// processing fails.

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

// Production uses the real Mongoose model and
// generation services.
//
// Tests can provide mocked dependencies without
// accessing MongoDB or consuming Gemini credits.

const createGenerationHandlers = ({

    model = Blueprint,

    generate = generateValidatedBlueprint,

    generateArchitecture = generateArchitecturalBlueprint

} = {}) => {


    // ======================================
    // GENERATE BLUEPRINT
    // ======================================

    const generateBlueprint = async (req, res) => {

        let lockedBlueprint = null;

        let generationResult = null;


        try {

            // ==============================
            // 1. VERIFY AUTHENTICATION
            // ==============================

            const userId = req.user?._id;

            if (!userId) {
                return res.status(401).json({
                    message: "Authentication required."
                });
            }


            // ==============================
            // 2. VALIDATE BLUEPRINT ID
            // ==============================

            const blueprintId = req.params.id;

            if (
                typeof blueprintId !== "string" ||
                !mongoose.isObjectIdOrHexString(
                    blueprintId
                )
            ) {
                return res.status(400).json({
                    message: "Invalid blueprint ID."
                });
            }


            // ==============================
            // 3. VERIFY BLUEPRINT OWNERSHIP
            // ==============================

            const blueprint = await model.findOne({
                _id: blueprintId,
                user: userId
            });

            if (!blueprint) {
                return res.status(404).json({
                    message: "Blueprint not found."
                });
            }


            // ==============================
            // 4. PREVENT UNNECESSARY
            //    REGENERATION
            // ==============================

            if (blueprint.status === "completed") {

                if (
                    !blueprint.generatedLayout ||
                    blueprint.validationReport?.isValid
                    !== true
                ) {
                    return res.status(409).json({
                        message:
                            "Completed blueprint contains inconsistent generation data."
                    });
                }


                // Reuse the saved architectural report
                // when available.

                if (blueprint.architecturalReport != null) {

                    return res.status(200).json({

                        message:
                            "Blueprint has already been generated.",

                        reusedExistingLayout: true,

                        blueprint
                    });
                }


                // Older completed blueprints may not
                // have an architectural report.
                //
                // Process the saved layout without
                // requesting another AI generation.

                const architecturalReport =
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
                                architecturalReport
                            }
                        },

                        {
                            returnDocument: "after",

                            runValidators: true
                        }
                    );


                // Another concurrent request may have
                // already saved the architectural report.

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

                    blueprint: savedBlueprint
                });
            }


            // ==============================
            // 5. PREVENT DUPLICATE GENERATION
            // ==============================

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


            // ==============================
            // 6. VERIFY GENERATION
            //    PREREQUISITES
            // ==============================

            if (
                !blueprint.plot ||

                !blueprint.geometry ||

                !blueprint.requirements ||

                !Array.isArray(
                    blueprint.geometry.buildableRegions
                ) ||

                blueprint.geometry.buildableRegions.length
                === 0
            ) {
                return res.status(422).json({

                    message:
                        "Blueprint does not contain valid generation prerequisites."
                });
            }


            if (
                blueprint.feasibilityReport?.isValid
                !== true ||

                blueprint.feasibilityReport?.isFeasible
                === false
            ) {
                return res.status(422).json({

                    message:
                        "Blueprint feasibility requirements are not satisfied.",

                    feasibilityReport:
                        blueprint.feasibilityReport
                });
            }


            // ==============================
            // 7. ACQUIRE ATOMIC GENERATION LOCK
            // ==============================

            // Only one concurrent request can change
            // the blueprint from draft/failed
            // to generating.

            lockedBlueprint =
                await model.findOneAndUpdate(

                    {
                        _id: blueprintId,

                        user: userId,

                        status: {
                            $in: ["draft", "failed"]
                        }
                    },

                    {
                        $set: {

                            status: "generating",

                            errorMessage: null,

                            generatedLayout: null,

                            validationReport: null,

                            qualityReport: null,

                            optimizationReport: null,

                            architecturalReport: null,

                            generationMetadata: null,

                            generationAttempts: []
                        }
                    },

                    {
                        returnDocument: "after",

                        runValidators: true
                    }
                );


            if (!lockedBlueprint) {
                return res.status(409).json({

                    message:
                        "Blueprint status changed. Retrieve its current status before trying again."
                });
            }


            // ==============================
            // 8. EXECUTE GENERATION PIPELINE
            // ==============================

            // Uses the injected generation dependency.

            generationResult =
                await generate(

                    lockedBlueprint.toObject(),

                    generationOptions
                );


            // ==============================
            // 9. VERIFY SELECTED BLUEPRINT
            // ==============================

            const generationSuccessful =

                generationResult.isSuccessful === true &&

                generationResult.generatedLayout != null &&

                generationResult.validationReport?.isValid
                === true;


            // ==============================
            // ARCHITECTURAL BLUEPRINT
            // PROCESSING
            // ==============================

            // Only process the final validated layout.
            // No additional AI requests are made.

            const architecturalReport =
                generationSuccessful

                    ? await buildArchitecturalReport({

                        blueprint: lockedBlueprint.toObject(),

                        generatedLayout:
                            generationResult.generatedLayout,

                        generateArchitecture
                    })

                    : null;


            // ==============================
            // 10. PREPARE PERSISTENCE DATA
            // ==============================

            // Never persist an invalid generated layout
            // as the final selected blueprint.
            //
            // Architectural readiness is independent
            // of successful AI layout generation.

            const persistenceData = {

                status: generationSuccessful
                    ? "completed"
                    : "failed",

                generatedLayout: generationSuccessful
                    ? generationResult.generatedLayout
                    : null,

                validationReport:
                    generationResult.validationReport
                    ?? null,

                qualityReport:
                    generationResult.qualityReport
                    ?? null,

                optimizationReport:
                    generationResult.optimizationReport
                    ?? null,

                architecturalReport,

                generationMetadata:
                    generationResult.metadata
                    ?? null,

                generationAttempts:
                    Array.isArray(
                        generationResult.attempts
                    )
                        ? generationResult.attempts
                        : [],

                errorMessage: generationSuccessful
                    ? null
                    : "Blueprint generation did not produce a valid layout."
            };


            // ==============================
            // 11. SAVE GENERATION RESULT
            // ==============================

            const updatedBlueprint =
                await model.findOneAndUpdate(

                    {
                        _id: lockedBlueprint._id,

                        user: userId,

                        status: "generating"
                    },

                    {
                        $set: persistenceData
                    },

                    {
                        returnDocument: "after",

                        runValidators: true
                    }
                );


            if (!updatedBlueprint) {

                throw new Error(
                    "Unable to persist blueprint generation result."
                );
            }


            // Generation has finished and the result
            // has been persisted successfully.

            lockedBlueprint = null;


            // ==============================
            // 12. HANDLE GENERATION FAILURE
            // ==============================

            if (!generationSuccessful) {

                const retryable =
                    generationResult.failure?.retryable
                    === true;


                let responseStatus = 502;


                if (retryable) {

                    responseStatus = 503;

                } else if (
                    generationResult.validationReport
                        ?.isValid === false
                ) {

                    responseStatus = 422;
                }


                return res.status(responseStatus).json({

                    message: retryable

                        ? "AI generation is temporarily unavailable. Please try again later."

                        : "Unable to generate a valid blueprint.",

                    status: updatedBlueprint.status,

                    generationStatus:
                        generationResult.status,

                    retryable,

                    blueprintId: updatedBlueprint._id
                });
            }


            // ==============================
            // 13. RETURN SUCCESSFUL BLUEPRINT
            // ==============================

            return res.status(200).json({

                message:
                    architecturalReport?.isReadyForBlueprint
                    === true

                        ? "Architectural blueprint generated successfully."

                        : "Layout generated successfully. Architectural review is required.",

                reusedExistingLayout: false,

                blueprint: updatedBlueprint
            });


        } catch (error) {

            // ==============================
            // 14. HANDLE UNEXPECTED FAILURES
            // ==============================

            console.error(
                "Blueprint generation controller failed:",

                {
                    blueprintId: req.params?.id,

                    errorName: error.name,

                    status: error.status ?? null
                }
            );


            // Release the generation lock when possible.
            // Preserve available diagnostic information.

            if (lockedBlueprint) {

                try {

                    await model.findOneAndUpdate(

                        {
                            _id: lockedBlueprint._id,

                            user: req.user?._id,

                            status: "generating"
                        },

                        {
                            $set: {

                                status: "failed",

                                generatedLayout: null,

                                validationReport:
                                    generationResult
                                        ?.validationReport
                                    ?? null,

                                qualityReport:
                                    generationResult
                                        ?.qualityReport
                                    ?? null,

                                optimizationReport:
                                    generationResult
                                        ?.optimizationReport
                                    ?? null,

                                architecturalReport: null,

                                generationMetadata:
                                    generationResult
                                        ?.metadata
                                    ?? null,

                                generationAttempts:

                                    Array.isArray(
                                        generationResult
                                            ?.attempts
                                    )

                                        ? generationResult
                                            .attempts

                                        : [],

                                errorMessage:
                                    "An unexpected error interrupted blueprint generation."
                            }
                        },

                        {
                            runValidators: true
                        }
                    );

                } catch (persistenceError) {

                    console.error(

                        "Unable to release blueprint generation lock:",

                        {
                            blueprintId:
                                lockedBlueprint._id,

                            errorName:
                                persistenceError.name
                        }
                    );
                }
            }


            return res.status(500).json({

                message:
                    "An unexpected error occurred during blueprint generation."
            });
        }
    };


    // ======================================
    // GET BLUEPRINT BY ID
    // ======================================

    const getBlueprint = async (req, res) => {

        try {

            // ==============================
            // 1. VERIFY AUTHENTICATION
            // ==============================

            const userId = req.user?._id;

            if (!userId) {

                return res.status(401).json({

                    message: "Authentication required."
                });
            }


            // ==============================
            // 2. VALIDATE BLUEPRINT ID
            // ==============================

            const blueprintId = req.params.id;

            if (
                typeof blueprintId !== "string" ||

                !mongoose.isObjectIdOrHexString(
                    blueprintId
                )
            ) {

                return res.status(400).json({

                    message: "Invalid blueprint ID."
                });
            }


            // ==============================
            // 3. RETRIEVE OWNED BLUEPRINT
            // ==============================

            const blueprint = await model.findOne({

                _id: blueprintId,

                user: userId
            });


            if (!blueprint) {

                return res.status(404).json({

                    message: "Blueprint not found."
                });
            }


            // ==============================
            // 4. RETURN SAVED BLUEPRINT
            // ==============================

            // Return saved layout, architectural geometry,
            // readiness reports and generation metadata.
            //
            // No AI or architectural processing is
            // performed during retrieval.

            return res.status(200).json({

                message:
                    "Blueprint retrieved successfully.",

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

                message:
                    "Unable to retrieve blueprint."
            });
        }
    };


    // ======================================
    // RETURN INJECTABLE HANDLERS
    // ======================================

    return {

        generateBlueprint,

        getBlueprint
    };
};


// ==========================================
// INITIALIZE PRODUCTION CONTROLLER
// ==========================================

// Without custom dependencies, the factory uses
// the real Blueprint model and generation services.

const {

    generateBlueprint,

    getBlueprint

} = createGenerationHandlers();


// ==========================================
// EXPORT BLUEPRINT CONTROLLER
// ==========================================

const blueprintController = {

    createBlueprint,

    generateBlueprint,

    getBlueprint
};


// Named export for offline controller testing.

export {

    createGenerationHandlers
};


// Default export for existing Express routes.

export default blueprintController;