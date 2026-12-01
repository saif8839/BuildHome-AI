import mongoose from "mongoose";
import Blueprint from "../models/blueprintModel.js";
import User from "../models/userModel.js";


const BLUEPRINT_CREDIT_COST = 3;

const VISUALIZATION_CREDIT_COST = 2;

const CREDIT_RESERVATION_TIMEOUT_MS = 30 * 60 * 1000;


// ==========================================
// VALID GENERATED LAYOUT CHECK
// ==========================================

const hasValidGeneratedLayout = (blueprint) => {

    const layout = blueprint?.generatedLayout;

    return (

        blueprint?.validationReport?.isValid === true &&

        layout != null &&

        Array.isArray(layout.floors) &&

        layout.floors.length > 0 &&

        layout.floors.every(floor =>

            Array.isArray(floor?.spaces) &&

            floor.spaces.length > 0

        )

    );

};


// ==========================================
// RESERVE CREDITS AND ACQUIRE GENERATION LOCK
// ==========================================

const reserveBlueprintCredits = async ({
    blueprintId,
    userId,
    model = Blueprint,
    userModel = User
}) => {

    const session = await model.db.startSession();

    let lockedBlueprint = null;

    try {

        await session.withTransaction(async () => {

            lockedBlueprint = await model.findOneAndUpdate(
                {
                    _id: blueprintId,
                    user: userId,

                    status: {
                        $in: ["draft", "failed"]
                    },

                    creditStatus: {
                        $nin: ["reserved", "charged"]
                    }
                },
                {
                    $set: {
                        status: "generating",
                        creditStatus: "reserved",
                        creditReservedAt: new Date(),
                        creditsCharged: 0,
                        is3DUnlocked: false,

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
                    runValidators: true,
                    session
                }
            );

            if (!lockedBlueprint) {

                const error = new Error(
                    "Blueprint is not available for generation."
                );

                error.statusCode = 409;

                throw error;
            }

            const updatedUser = await userModel.findOneAndUpdate(
                {
                    _id: userId,
                    isActive: true,

                    credits: {
                        $gte: BLUEPRINT_CREDIT_COST
                    }
                },
                {
                    $inc: {
                        credits: -BLUEPRINT_CREDIT_COST
                    }
                },
                {
                    returnDocument: "after",
                    session
                }
            );

            if (!updatedUser) {

                const error = new Error(
                    "Insufficient credits or inactive account."
                );

                error.statusCode = 402;

                throw error;
            }

            if (!Number.isSafeInteger(updatedUser.credits)) {

                const error = new Error(
                    "Invalid user credit balance."
                );

                error.statusCode = 409;

                throw error;
            }

        });

        return lockedBlueprint;

    } finally {

        await session.endSession();

    }

};


// ==========================================
// FINALIZE SUCCESSFUL BLUEPRINT CREDIT DEDUCTION
// ==========================================

const finalizeBlueprintCredits = async ({
    blueprintId,
    userId,
    creditReservedAt,
    persistenceData,
    model = Blueprint
}) => {

    // Architectural readiness is advisory.
    // A valid generated layout is sufficient
    // for successful generation credit finalization.

    if (!hasValidGeneratedLayout(persistenceData)) {

        const error = new Error(
            "Blueprint is not ready for credit finalization."
        );

        error.statusCode = 409;

        throw error;
    }

    if (
        !(creditReservedAt instanceof Date) ||
        !Number.isFinite(creditReservedAt.getTime())
    ) {

        const error = new Error(
            "Invalid credit reservation timestamp."
        );

        error.statusCode = 409;

        throw error;
    }

    const updatedBlueprint = await model.findOneAndUpdate(
        {
            _id: blueprintId,
            user: userId,
            status: "generating",
            creditStatus: "reserved",
            creditReservedAt,
            creditsCharged: 0
        },
        {
            $set: {
                ...persistenceData,

                status: "completed",
                creditStatus: "charged",
                creditsCharged: BLUEPRINT_CREDIT_COST,
                creditReservedAt: null,
                is3DUnlocked: false,
                errorMessage: null
            }
        },
        {
            returnDocument: "after",
            runValidators: true
        }
    );

    if (!updatedBlueprint) {

        const error = new Error(
            "Unable to finalize blueprint credits."
        );

        error.statusCode = 409;

        throw error;
    }

    return updatedBlueprint;

};


// ==========================================
// REFUND RESERVED BLUEPRINT CREDITS
// ==========================================

const refundBlueprintCredits = async ({
    blueprintId,
    userId,
    creditReservedAt,
    persistenceData = {},
    model = Blueprint,
    userModel = User
}) => {

    if (
        !(creditReservedAt instanceof Date) ||
        !Number.isFinite(creditReservedAt.getTime())
    ) {

        const error = new Error(
            "Invalid credit reservation timestamp."
        );

        error.statusCode = 409;

        throw error;
    }

    const session = await model.db.startSession();

    let refundedBlueprint = null;

    try {

        await session.withTransaction(async () => {

            refundedBlueprint = await model.findOneAndUpdate(
                {
                    _id: blueprintId,
                    user: userId,
                    status: "generating",
                    creditStatus: "reserved",
                    creditReservedAt,
                    creditsCharged: 0
                },
                {
                    $set: {
                        ...persistenceData,

                        status: "failed",
                        creditStatus: "refunded",
                        creditsCharged: 0,
                        creditReservedAt: null,
                        is3DUnlocked: false,

                        errorMessage:
                            persistenceData.errorMessage ||
                            "Blueprint generation failed. Credits refunded."
                    }
                },
                {
                    returnDocument: "after",
                    runValidators: true,
                    session
                }
            );

            if (!refundedBlueprint) {

                const error = new Error(
                    "No matching active credit reservation found."
                );

                error.statusCode = 409;

                throw error;
            }

            const updatedUser = await userModel.findOneAndUpdate(
                {
                    _id: userId,

                    credits: {
                        $gte: 0,
                        $lte: Number.MAX_SAFE_INTEGER -
                            BLUEPRINT_CREDIT_COST
                    }
                },
                {
                    $inc: {
                        credits: BLUEPRINT_CREDIT_COST
                    }
                },
                {
                    returnDocument: "after",
                    session
                }
            );

            if (
                !updatedUser ||
                !Number.isSafeInteger(updatedUser.credits)
            ) {

                const error = new Error(
                    "Unable to refund blueprint credits."
                );

                error.statusCode = 409;

                throw error;
            }

        });

        return refundedBlueprint;

    } finally {

        await session.endSession();

    }

};


// ==========================================
// RECOVER EXPIRED BLUEPRINT CREDIT RESERVATIONS
// ==========================================

const recoverExpiredBlueprintReservations = async ({
    model = Blueprint,
    userModel = User
} = {}) => {

    const expirationTime = new Date(
        Date.now() - CREDIT_RESERVATION_TIMEOUT_MS
    );

    const expiredBlueprints = await model.find({
        status: "generating",
        creditStatus: "reserved",
        creditsCharged: 0,

        creditReservedAt: {
            $ne: null,
            $lte: expirationTime
        }

    }).select("_id user creditReservedAt");

    const result = {
        totalExpired: expiredBlueprints.length,
        recovered: 0,
        skipped: 0,
        failed: 0
    };

    for (const blueprint of expiredBlueprints) {

        try {

            await refundBlueprintCredits({
                blueprintId: blueprint._id,
                userId: blueprint.user,
                creditReservedAt: blueprint.creditReservedAt,

                persistenceData: {
                    errorMessage:
                        "Blueprint generation timed out. Credits refunded."
                },

                model,
                userModel
            });

            result.recovered++;

        } catch (error) {

            if (
                error.statusCode === 409 &&
                error.message ===
                    "No matching active credit reservation found."
            ) {

                result.skipped++;

            } else {

                result.failed++;

                console.error(
                    "Blueprint credit recovery failed:",
                    {
                        blueprintId: blueprint._id.toString(),
                        errorName: error.name
                    }
                );

            }

        }

    }

    return result;

};


// ==========================================
// UNLOCK 3D BLUEPRINT VISUALIZATION
// ==========================================

const unlockBlueprint3D = async ({
    blueprintId,
    userId,
    model = Blueprint,
    userModel = User
}) => {

    const createError = (message, statusCode) => {

        const error = new Error(message);

        error.statusCode = statusCode;

        return error;

    };


    // Validate identifiers.

    if (!mongoose.isObjectIdOrHexString(userId)) {

        throw createError(
            "Authentication required.",
            401
        );

    }

    if (!mongoose.isObjectIdOrHexString(blueprintId)) {

        throw createError(
            "Invalid blueprint ID.",
            400
        );

    }


    // Both models must use the same database connection.

    if (
        !model.db ||
        model.db !== userModel.db
    ) {

        throw createError(
            "Blueprint and user models must share a database connection.",
            500
        );

    }


    const session = await model.db.startSession();

    let result = null;

    try {

        await session.withTransaction(async () => {

            // Reset the result if MongoDB retries the transaction.

            result = null;


            // Find the blueprint and verify ownership.

            const blueprint = await model.findOne({
                _id: blueprintId,
                user: userId
            }).session(session);

            if (!blueprint) {

                throw createError(
                    "Blueprint not found.",
                    404
                );

            }


            // Verify the current user account.

            const user = await userModel.findById(
                userId
            ).session(session);

            if (!user) {

                throw createError(
                    "User account not found.",
                    404
                );

            }

            if (user.isActive !== true) {

                throw createError(
                    "Your account is inactive.",
                    403
                );

            }

            if (
                !Number.isSafeInteger(user.credits) ||
                user.credits < 0
            ) {

                throw createError(
                    "Invalid user credit balance.",
                    409
                );

            }


            // Verify that 2D generation has completed.

            if (blueprint.status !== "completed") {

                throw createError(
                    "Complete blueprint generation before unlocking 3D visualization.",
                    409
                );

            }


            // Both conceptual and architectural layouts
            // are eligible for paid 3D visualization.
            // Architectural warnings do not prevent access.

            if (!hasValidGeneratedLayout(blueprint)) {

                throw createError(
                    "Blueprint does not contain a valid layout for 3D visualization.",
                    422
                );

            }


            const totalCreditCost =
                BLUEPRINT_CREDIT_COST +
                VISUALIZATION_CREDIT_COST;


            // Return existing access without another deduction.

            if (blueprint.is3DUnlocked === true) {

                if (
                    blueprint.creditStatus !== "charged" ||
                    blueprint.creditsCharged !== totalCreditCost ||
                    blueprint.creditReservedAt != null
                ) {

                    throw createError(
                        "Blueprint credit information is inconsistent.",
                        409
                    );

                }

                result = {

                    blueprint,

                    is3DUnlocked: true,

                    alreadyUnlocked: true,

                    creditsDeducted: 0,

                    creditsCharged: blueprint.creditsCharged,

                    remainingCredits: user.credits

                };

                return;

            }


            // Verify successful payment for 2D generation.

            if (
                blueprint.creditStatus !== "charged" ||
                blueprint.creditsCharged !== BLUEPRINT_CREDIT_COST ||
                blueprint.creditReservedAt != null ||
                blueprint.is3DUnlocked !== false
            ) {

                throw createError(
                    "Blueprint generation credits have not been finalized.",
                    409
                );

            }


            // Verify sufficient credits for the 3D unlock.

            if (user.credits < VISUALIZATION_CREDIT_COST) {

                throw createError(
                    "Insufficient credits to unlock 3D visualization.",
                    402
                );

            }


            // Atomically unlock the blueprint.
            // The conditional update prevents duplicate unlocking.

            const updatedBlueprint = await model.findOneAndUpdate(
                {
                    _id: blueprintId,

                    user: userId,

                    status: "completed",

                    creditStatus: "charged",

                    creditsCharged: BLUEPRINT_CREDIT_COST,

                    creditReservedAt: null,

                    is3DUnlocked: false,

                    generatedLayout: {
                        $ne: null
                    },

                    "validationReport.isValid": true,

                    "generatedLayout.floors.0": {
                        $exists: true
                    },

                    "generatedLayout.floors.0.spaces.0": {
                        $exists: true
                    }

                },
                {
                    $set: {

                        is3DUnlocked: true,

                        creditsCharged: totalCreditCost

                    }
                },
                {
                    returnDocument: "after",

                    runValidators: true,

                    session
                }
            );

            if (!updatedBlueprint) {

                throw createError(
                    "Blueprint is no longer available for 3D unlocking.",
                    409
                );

            }


            // Deduct exactly two credits in the same transaction.

            const updatedUser = await userModel.findOneAndUpdate(
                {
                    _id: userId,

                    isActive: true,

                    credits: {

                        $gte: VISUALIZATION_CREDIT_COST,

                        $lte: Number.MAX_SAFE_INTEGER

                    }
                },
                {
                    $inc: {

                        credits: -VISUALIZATION_CREDIT_COST

                    }
                },
                {
                    returnDocument: "after",

                    session
                }
            );

            if (!updatedUser) {

                throw createError(
                    "Insufficient credits or inactive account.",
                    402
                );

            }

            if (
                !Number.isSafeInteger(updatedUser.credits) ||
                updatedUser.credits < 0
            ) {

                throw createError(
                    "Invalid user credit balance.",
                    409
                );

            }


            // Return the committed unlock information.

            result = {

                blueprint: updatedBlueprint,

                is3DUnlocked: true,

                alreadyUnlocked: false,

                creditsDeducted: VISUALIZATION_CREDIT_COST,

                creditsCharged: updatedBlueprint.creditsCharged,

                remainingCredits: updatedUser.credits

            };

        });

        return result;

    } finally {

        await session.endSession();

    }

};


// ==========================================
// EXPORTS
// ==========================================

export {

    BLUEPRINT_CREDIT_COST,

    VISUALIZATION_CREDIT_COST,

    CREDIT_RESERVATION_TIMEOUT_MS,

    reserveBlueprintCredits,

    finalizeBlueprintCredits,

    refundBlueprintCredits,

    recoverExpiredBlueprintReservations,

    unlockBlueprint3D

};