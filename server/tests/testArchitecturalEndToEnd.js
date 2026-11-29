import "dotenv/config";

import dns from "node:dns";

import mongoose from "mongoose";

dns.setServers([
    "8.8.8.8",
    "8.8.4.4"
]);
import assert from "node:assert/strict";

import { randomUUID } from "node:crypto";

import { writeFile } from "node:fs/promises";

import Blueprint from "../models/blueprintModel.js";

import {
    calculateBuildableArea
} from "../services/buildableAreaService.js";

import {
    calculateSpaceFeasibility
} from "../services/spaceFeasibilityService.js";

import {
    generateValidatedBlueprint
} from "../services/blueprintGenerationService.js";

import {
    createGenerationHandlers
} from "../controllers/blueprintController.js";


// ==========================================
// TEST CONFIGURATION
// ==========================================

const plot = {

    boundary: [
        { x: 0, y: 0 },
        { x: 40, y: 0 },
        { x: 40, y: 60 },
        { x: 0, y: 60 }
    ],

    unit: "ft",

    roadEdgeIndex: 0
};


const setbacks = [

    { edgeIndex: 0, distance: 5 },

    { edgeIndex: 1, distance: 3 },

    { edgeIndex: 2, distance: 3 },

    { edgeIndex: 3, distance: 3 }
];


const requirements = {

    floors: 1,

    totalOccupancy: 4,

    spaces: [

        {
            spaceType: "bedroom",
            quantity: 2,
            minimumArea: 120
        },

        {
            spaceType: "living room",
            quantity: 1,
            minimumArea: 180
        },

        {
            spaceType: "kitchen",
            quantity: 1,
            minimumArea: 100
        },

        {
            spaceType: "bathroom",
            quantity: 2,
            minimumArea: 40
        }
    ]
};


// ==========================================
// CONTROLLER RESPONSE HELPER
// ==========================================

const createResponse = () => ({

    statusCode: 200,

    body: null,

    status(code) {

        this.statusCode = code;

        return this;
    },

    json(data) {

        this.body = data;

        return this;
    }
});


// ==========================================
// LIVE END-TO-END TEST
// ==========================================

const runTest = async () => {

    let connection = null;

    const databaseName =
        "buildhome_live_test_" +
        randomUUID().replace(/-/g, "").slice(0, 16);

    let generationCalls = 0;

    try {

        console.log(
            "\n========== LIVE ARCHITECTURAL TEST ==========\n"
        );


        // ==================================
        // STEP 1: BUILDABLE GEOMETRY
        // ==================================

        console.log(
            "STEP 1: Calculating buildable geometry"
        );

        const geometry = calculateBuildableArea({

            boundary: plot.boundary,

            roadEdgeIndex: plot.roadEdgeIndex,

            setbacks
        });

        assert.equal(

            geometry.isValid,

            true,

            JSON.stringify(geometry.errors)
        );

        console.log({

            plotArea: geometry.plotArea,

            buildableArea: geometry.buildableArea,

            setbackArea: geometry.setbackArea,

            buildableRegions:
                geometry.buildableRegions.length
        });


        // ==================================
        // STEP 2: SPACE FEASIBILITY
        // ==================================

        console.log(
            "\nSTEP 2: Checking space feasibility"
        );

        const feasibilityReport =
            calculateSpaceFeasibility({

                geometry,

                requirements,

                unit: plot.unit
            });

        assert.equal(
            feasibilityReport.isValid,
            true
        );

        assert.notEqual(
            feasibilityReport.isFeasible,
            false
        );

        console.log(
            JSON.stringify(
                feasibilityReport,
                null,
                2
            )
        );


        // ==================================
        // STEP 3: ISOLATED MONGODB DATABASE
        // ==================================

        console.log(
            "\nSTEP 3: Connecting isolated test database"
        );

        if (!process.env.MONGO_URI) {

            throw new Error(
                "MONGO_URI is missing from .env"
            );
        }

        connection = mongoose.createConnection(

            process.env.MONGO_URI,

            {
                dbName: databaseName,

                serverSelectionTimeoutMS: 15000
            }
        );

        await connection.asPromise();

        assert.equal(
            connection.name,
            databaseName
        );

        console.log(
            "Connected:",
            connection.name
        );

        const TestBlueprint = connection.model(

            "Blueprint",

            Blueprint.schema.clone()
        );


        // ==================================
        // STEP 4: CREATE BLUEPRINT DOCUMENT
        // ==================================

        console.log(
            "\nSTEP 4: Creating blueprint document"
        );

        const userId =
            new mongoose.Types.ObjectId();

        const blueprint =
            await TestBlueprint.create({

                user: userId,

                title:
                    "Live Architectural Verification",

                buildingType: "residential",

                plot,

                setbacks,

                geometry: {

                    plotArea:
                        geometry.plotArea,

                    buildableArea:
                        geometry.buildableArea,

                    setbackArea:
                        geometry.setbackArea,

                    buildablePercentage:
                        geometry.buildablePercentage,

                    buildableRegions:
                        geometry.buildableRegions
                },

                requirements,

                feasibilityReport,

                vastu: {

                    enabled: false,

                    priority: "balanced"
                },

                preferences: [

                    "Design a practical single-floor house.",

                    "Leave sufficient clearance between exterior room boundaries and the buildable boundary for physical wall thickness.",

                    "Provide room areas larger than the minimum requirements to accommodate wall thickness and preserve net usable area.",

                    "Provide shared walls between accessible rooms for interior doors.",

                    "Ensure bedrooms, living rooms, kitchens and bathrooms have suitable exterior walls for windows.",

                    "Provide direct access through public spaces or circulation areas.",

                    "Do not use bedrooms or bathrooms as circulation routes.",

                    "Prefer simple rectangular room geometry.",

                    "Do not fill the entire buildable area unnecessarily."

                ].join(" "),

                jurisdiction: {

                    country: "India",

                    state: "Madhya Pradesh",

                    city: "Rewa"
                },

                status: "draft"
            });

        console.log({

            blueprintId:
                blueprint._id.toString(),

            status: blueprint.status
        });


        // ==================================
        // STEP 5: REAL GENERATION HANDLERS
        // ==================================

        const handlers =
            createGenerationHandlers({

                model: TestBlueprint,

                generate: async input => {

                    generationCalls++;

                    console.log(
                        "\nCalling real Gemini generation..."
                    );

                    return generateValidatedBlueprint(

                        input,

                        {
                            maxAttempts: 1,

                            maxNetworkRetries: 0,

                            initialRetryDelayMs: 0,

                            optimization: {

                                enabled: false
                            }
                        }
                    );
                }
            });


        const request = {

            user: {

                _id: userId,

                id: userId.toString()
            },

            params: {

                id: blueprint._id.toString()
            },

            body: {}
        };


        // ==================================
        // STEP 6: COMPLETE GENERATION PIPELINE
        // ==================================

        console.log(
            "\nSTEP 5: Running complete generation pipeline"
        );

        const generationResponse =
            createResponse();

        console.time("Live generation duration");

        await handlers.generateBlueprint(

            request,

            generationResponse
        );

        console.timeEnd(
            "Live generation duration"
        );

        console.log({

            httpStatus:
                generationResponse.statusCode,

            message:
                generationResponse.body?.message,

            generationCalls
        });


        // ==================================
        // STEP 7: READ PERSISTED RESULTS
        // ==================================

        console.log(
            "\nSTEP 6: Reading persisted blueprint"
        );

        const stored =
            await TestBlueprint.findById(
                blueprint._id
            ).lean();

        assert.ok(stored);

        console.log(
            "\n========== GENERATION METADATA =========="
        );

        console.log(
            JSON.stringify(
                stored.generationMetadata,
                null,
                2
            )
        );

        console.log(
            "\n========== VALIDATION REPORT =========="
        );

        console.log(
            JSON.stringify(
                stored.validationReport,
                null,
                2
            )
        );


        // Save diagnostics even when generation fails.

        await writeFile(

            "liveArchitecturalResult.json",

            JSON.stringify({

                httpStatus:
                    generationResponse.statusCode,

                responseMessage:
                    generationResponse.body?.message,

                blueprint: stored

            }, null, 2),

            "utf8"
        );

        console.log(
            "\nResult saved to liveArchitecturalResult.json"
        );


        if (generationResponse.statusCode !== 200) {

            console.error(
                "\nGENERATION FAILED"
            );

            console.error(
                JSON.stringify(
                    generationResponse.body,
                    null,
                    2
                )
            );

            console.error(
                JSON.stringify(
                    stored.generationAttempts,
                    null,
                    2
                )
            );

            process.exitCode = 1;

            return;
        }

        assert.equal(
            stored.status,
            "completed"
        );

        assert.equal(
            stored.validationReport.isValid,
            true
        );

        assert.ok(
            stored.generatedLayout
        );


        // ==================================
        // STEP 8: ARCHITECTURAL REPORT
        // ==================================

        console.log(
            "\n========== ARCHITECTURAL REPORT =========="
        );

        const architecture =
            stored.architecturalReport;

        assert.ok(
            architecture,
            "Architectural report was not persisted."
        );

        console.log(
            JSON.stringify({

                isSuccessful:
                    architecture.isSuccessful,

                status:
                    architecture.status,

                schemaVersion:
                    architecture.schemaVersion,

                isRenderable:
                    architecture.isRenderable,

                isReadyForBlueprint:
                    architecture.isReadyForBlueprint,

                isStructurallyVerified:
                    architecture.isStructurallyVerified,

                isBuildingCodeVerified:
                    architecture.isBuildingCodeVerified,

                errors:
                    architecture.errors,

                warnings:
                    architecture.warnings,

                readiness:
                    architecture.readiness,

                summary:
                    architecture.summary

            }, null, 2)
        );


        // ==================================
        // STEP 9: FLOOR GEOMETRY SUMMARY
        // ==================================

        if (architecture.isRenderable) {

            console.log(
                "\n========== FLOOR GEOMETRY =========="
            );

            for (
                const floor of
                architecture.blueprint.floors
            ) {

                console.log({

                    floorIndex:
                        floor.floorIndex,

                    floorHeight:
                        floor.floorHeight,

                    baseElevation:
                        floor.baseElevation,

                    topElevation:
                        floor.topElevation,

                    totalWalls:
                        floor.walls.length,

                    totalSpaces:
                        floor.spaces.length,

                    totalOpenings:
                        floor.openings.length
                });

                console.table(

                    floor.spaces.map(space => ({

                        id: space.id,

                        name: space.name,

                        type: space.spaceType,

                        usableArea:
                            space.usableArea
                    }))
                );

                console.table(

                    floor.openings.map(opening => ({

                        id: opening.id,

                        type: opening.type,

                        subtype: opening.subtype,

                        width: opening.width,

                        height: opening.height,

                        sillHeight:
                            opening.sillHeight
                    }))
                );
            }
        }


        // ==================================
        // STEP 10: API RETRIEVAL
        // ==================================

        console.log(
            "\nSTEP 7: Verifying blueprint retrieval"
        );

        const retrievalResponse =
            createResponse();

        await handlers.getBlueprint(

            request,

            retrievalResponse
        );

        assert.equal(
            retrievalResponse.statusCode,
            200
        );

        assert.deepEqual(

            retrievalResponse.body.blueprint
                .architecturalReport,

            stored.architecturalReport
        );

        assert.equal(
            generationCalls,
            1
        );

        console.log(
            "Blueprint retrieval successful."
        );


        // ==================================
        // STEP 11: SAVED BLUEPRINT REUSE
        // ==================================

        console.log(
            "\nSTEP 8: Verifying completed blueprint reuse"
        );

        const reuseResponse =
            createResponse();

        await handlers.generateBlueprint(

            request,

            reuseResponse
        );

        assert.equal(
            reuseResponse.statusCode,
            200
        );

        assert.equal(
            reuseResponse.body.reusedExistingLayout,
            true
        );

        assert.equal(
            generationCalls,
            1
        );

        assert.deepEqual(

            reuseResponse.body.blueprint
                .architecturalReport,

            stored.architecturalReport
        );

        console.log(
            "Saved blueprint reused without another AI call."
        );


        // ==================================
        // STEP 12: FINAL SUMMARY
        // ==================================

        console.log(
            "\n========== FINAL LIVE TEST SUMMARY =========="
        );

        console.log({

            layoutGenerated: true,

            layoutValidated: true,

            databasePersistence: true,

            retrievalSuccessful: true,

            blueprintReuseSuccessful: true,

            architecturalProcessingSuccessful:
                architecture.isSuccessful,

            renderable:
                architecture.isRenderable,

            readyForBlueprint:
                architecture.isReadyForBlueprint,

            generationCalls,

            totalAIRequests:
                stored.generationMetadata?.totalRequests,

            totalTokens:
                stored.generationMetadata?.usage?.totalTokens,

            resultFile:
                "liveArchitecturalResult.json"
        });


        if (!architecture.isRenderable) {

            console.error(
                "\nARCHITECTURAL GEOMETRY NOT RENDERABLE"
            );

            process.exitCode = 1;

        } else if (!architecture.isReadyForBlueprint) {

            console.warn(
                "\nRENDERABLE BLUEPRINT REQUIRES ARCHITECTURAL REVIEW"
            );

            process.exitCode = 2;

        } else {

            console.log(
                "\nLIVE ARCHITECTURAL END-TO-END TEST PASSED"
            );
        }


    } catch (error) {

        console.error(
            "\nLIVE END-TO-END TEST FAILED"
        );

        console.error(
            error.message
        );

        console.error(
            error.stack
        );

        process.exitCode = 1;


    } finally {

        // ==================================
        // SAFE TEST DATABASE CLEANUP
        // ==================================

        if (connection) {

            try {

                if (

                    connection.readyState === 1 &&

                    connection.name === databaseName &&
                    /^buildhome_live_test_[a-f0-9]{16}$/
                        .test(databaseName)

                ) {

                    await connection.dropDatabase();

                    console.log(
                        "\nTemporary live test database removed."
                    );
                }

            } catch (cleanupError) {

                console.error(

                    "Database cleanup failed:",

                    cleanupError.message
                );

                process.exitCode = 1;

            } finally {

                await connection.close();

                console.log(
                    "Test database connection closed."
                );
            }
        }
    }
};


await runTest();