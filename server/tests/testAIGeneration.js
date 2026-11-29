
import {
    calculateBuildableArea
} from "../services/buildableAreaService.js";

import {
    calculateSpaceFeasibility
} from "../services/spaceFeasibilityService.js";

import {
    generateValidatedBlueprint
} from "../services/blueprintGenerationService.js";


// --------------------------------------------------
// SAMPLE PLOT
// --------------------------------------------------

const plot = {

    boundary: [
        { x: 0, y: 0 },
        { x: 30, y: 0 },
        { x: 30, y: 50 },
        { x: 0, y: 50 }
    ],

    unit: "ft",

    roadEdgeIndex: 0
};


// --------------------------------------------------
// SETBACK REQUIREMENTS
// --------------------------------------------------

const setbacks = [

    { edgeIndex: 0, distance: 5 },

    { edgeIndex: 1, distance: 3 },

    { edgeIndex: 2, distance: 3 },

    { edgeIndex: 3, distance: 3 }
];


// --------------------------------------------------
// USER REQUIREMENTS
// --------------------------------------------------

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
    ],

    specialRequirements:
        "Provide good natural lighting and ventilation."
};


// --------------------------------------------------
// REAL AI GENERATION TEST
// --------------------------------------------------

const testAIGeneration = async () => {

    try {

        console.log(
            "\n========== SINGLE FLOOR GENERATION TEST ==========\n"
        );


        // --------------------------------------------------
        // STEP 1: CALCULATE BUILDABLE GEOMETRY
        // --------------------------------------------------

        console.log("Calculating buildable geometry...");

        console.time("Geometry calculation time");


        const geometry = calculateBuildableArea({

            boundary: plot.boundary,

            roadEdgeIndex: plot.roadEdgeIndex,

            setbacks
        });


        console.timeEnd("Geometry calculation time");


        if (!geometry.isValid) {

            throw new Error(
                JSON.stringify(geometry.errors)
            );
        }


        console.log({

            plotArea: geometry.plotArea,

            buildableArea: geometry.buildableArea,

            setbackArea: geometry.setbackArea,

            buildablePercentage:
                geometry.buildablePercentage,

            totalBuildableRegions:
                geometry.buildableRegions.length
        });


        // --------------------------------------------------
        // STEP 2: CALCULATE SPACE FEASIBILITY
        // --------------------------------------------------

        console.log("\nCalculating space feasibility...");

        console.time("Feasibility calculation time");


        const feasibilityReport =
            calculateSpaceFeasibility({

                geometry,

                requirements,

                unit: plot.unit
            });


        console.timeEnd("Feasibility calculation time");


        if (

            !feasibilityReport.isValid ||

            feasibilityReport.isFeasible === false

        ) {

            throw new Error(
                JSON.stringify(feasibilityReport.errors)
            );
        }


        console.log(
            JSON.stringify(feasibilityReport, null, 2)
        );


        // --------------------------------------------------
        // STEP 3: PREPARE BLUEPRINT INPUT
        // --------------------------------------------------

        const blueprint = {

            title: "My Dream House",

            buildingType: "residential",

            plot,

            setbacks,

            geometry,

            requirements,

            feasibilityReport,

            vastu: {

                enabled: true,

                priority: "balanced",

                spacePreferences: [

                    {
                        spaceType: "kitchen",
                        preferredDirection: "southeast"
                    },

                    {
                        spaceType: "bedroom",
                        preferredDirection: "southwest"
                    }
                ]
            },

            preferences:
                "Modern house with good natural lighting and ventilation.",

            jurisdiction: {

                country: "India",

                state: "Madhya Pradesh",

                city: "Rewa"
            }
        };


        // --------------------------------------------------
        // STEP 4: OPTIMIZED GENERATION PIPELINE
        // --------------------------------------------------

        console.log(
            "\nStarting optimized AI blueprint generation...\n"
        );


        const generationOptions = {

            maxAttempts: 2,

            maxNetworkRetries: 1,

            initialRetryDelayMs: 1000
        };


        console.log(
            "Generation configuration:",
            generationOptions
        );


        console.time("Total generation pipeline time");


        const result = await generateValidatedBlueprint(

            blueprint,

            generationOptions
        );


        console.timeEnd("Total generation pipeline time");


        // --------------------------------------------------
        // STEP 5: GENERATION ATTEMPT REPORT
        // --------------------------------------------------

        console.log(
            "\n========== GENERATION ATTEMPTS ==========\n"
        );


        for (const attempt of result.attempts) {

            console.log(
                JSON.stringify(attempt, null, 2)
            );
        }


        // --------------------------------------------------
        // STEP 6: GENERATION METADATA
        // --------------------------------------------------

        console.log(
            "\n========== GENERATION METADATA ==========\n"
        );


        console.log(
            JSON.stringify(result.metadata, null, 2)
        );


        // --------------------------------------------------
        // STEP 7: VALIDATION REPORT
        // --------------------------------------------------

        console.log(
            "\n========== VALIDATION REPORT ==========\n"
        );


        console.log(
            JSON.stringify(result.validationReport, null, 2)
        );


        // --------------------------------------------------
        // STEP 8: HANDLE GENERATION FAILURE
        // --------------------------------------------------

        if (!result.isSuccessful) {

            console.error(
                "\n========== GENERATION FAILED ==========\n"
            );


            console.error("Status:", result.status);

            console.error("Failure:", result.failure);

            console.error(
                "Total requests:",
                result.metadata.totalRequests
            );


            process.exitCode = 1;

            return;
        }


        // --------------------------------------------------
        // STEP 9: GENERATED LAYOUT
        // --------------------------------------------------

        console.log(
            "\n========== GENERATED LAYOUT ==========\n"
        );


        console.log(
            JSON.stringify(result.generatedLayout, null, 2)
        );


        // --------------------------------------------------
        // STEP 10: FLOOR SUMMARY
        // --------------------------------------------------

        console.log(
            "\n========== FLOOR SUMMARY ==========\n"
        );


        console.table(
            result.validationReport.floorAnalysis
        );


        // --------------------------------------------------
        // STEP 11: ROOM SUMMARY
        // --------------------------------------------------

        console.log(
            "\n========== ROOM SUMMARY ==========\n"
        );


        console.table(

            result.validationReport.spaceAnalysis.map(

                space => ({

                    id: space.id,

                    name: space.name,

                    type: space.spaceType,

                    floor: space.floorIndex,

                    area: space.area,

                    insideBuildableRegion:
                        space.isInsideBuildableRegion,

                    valid: space.isValid
                })
            )
        );


        // --------------------------------------------------
        // STEP 12: REQUIREMENT SUMMARY
        // --------------------------------------------------

        console.log(
            "\n========== REQUIREMENT SUMMARY ==========\n"
        );


        console.table(

            result.validationReport.requirementAnalysis.map(

                requirement => ({

                    type: requirement.spaceType,

                    required:
                        requirement.requiredQuantity,

                    satisfied:
                        requirement.satisfiedQuantity,

                    missing:
                        requirement.missingQuantity,

                    minimumArea:
                        requirement.minimumArea,

                    isSatisfied:
                        requirement.isSatisfied
                })
            )
        );


        // --------------------------------------------------
        // STEP 13: FINAL GENERATION SUMMARY
        // --------------------------------------------------

        console.log(
            "\n========== FINAL GENERATION SUMMARY ==========\n"
        );


        console.log({

            isSuccessful:
                result.isSuccessful,

            status:
                result.status,

            provider:
                result.metadata.provider,

            model:
                result.metadata.model,

            totalFloors:
                result.generatedLayout.floors.length,

            totalSpaces:
                result.generatedLayout.floors.reduce(

                    (total, floor) =>
                        total + floor.spaces.length,

                    0
                ),

            totalErrors:
                result.validationReport.errors.length,

            totalWarnings:
                result.validationReport.warnings.length,

            totalAttempts:
                result.metadata.totalAttempts,

            totalRequests:
                result.metadata.totalRequests,

            totalNetworkRetries:
                result.metadata.totalNetworkRetries,

            totalLocalCorrectionRuns:
                result.metadata.totalLocalCorrectionRuns,

            totalLocalCorrections:
                result.metadata.totalLocalCorrections,

            locallyRecoveredAttempts:
                result.metadata.locallyRecoveredAttempts,

            inputTokens:
                result.metadata.usage.inputTokens,

            outputTokens:
                result.metadata.usage.outputTokens,

            thinkingTokens:
                result.metadata.usage.thinkingTokens,

            totalTokens:
                result.metadata.usage.totalTokens,

            durationMs:
                result.metadata.durationMs
        });


        // --------------------------------------------------
        // STEP 14: FINAL RESULT
        // --------------------------------------------------

        if (result.validationReport.warnings.length > 0) {

            console.warn(
                "\nAI BLUEPRINT GENERATED SUCCESSFULLY WITH WARNINGS"
            );

        } else {

            console.log(
                "\nAI BLUEPRINT GENERATED AND VALIDATED SUCCESSFULLY"
            );
        }


    } catch (error) {

        console.error(
            "\nAI BLUEPRINT GENERATION TEST FAILED"
        );

        console.error("Status:", error.status);

        console.error("Error:", error.message);

        process.exitCode = 1;
    }
};


await testAIGeneration();
