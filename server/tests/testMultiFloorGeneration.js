
import {
    calculateBuildableArea
} from "../services/buildableAreaService.js";

import {
    calculateSpaceFeasibility
} from "../services/spaceFeasibilityService.js";

import {
    generateValidatedBlueprint
} from "../services/blueprintGenerationService.js";


// ==========================================
// PLOT CONFIGURATION
// ==========================================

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


const setbacks = [

    { edgeIndex: 0, distance: 5 },

    { edgeIndex: 1, distance: 3 },

    { edgeIndex: 2, distance: 3 },

    { edgeIndex: 3, distance: 3 }
];


// ==========================================
// MULTI-FLOOR REQUIREMENTS
// ==========================================

const requirements = {

    floors: 3,

    totalOccupancy: 6,

    spaces: [

        // Ground floor

        {
            spaceType: "living room",
            quantity: 1,
            minimumArea: 200,
            preferredFloor: 0
        },
        {
            spaceType: "kitchen",
            quantity: 1,
            minimumArea: 120,
            preferredFloor: 0
        },
        {
            spaceType: "dining room",
            quantity: 1,
            minimumArea: 120,
            preferredFloor: 0
        },
        {
            spaceType: "bathroom",
            quantity: 1,
            minimumArea: 50,
            preferredFloor: 0
        },
        {
            spaceType: "staircase",
            quantity: 1,
            minimumArea: 100,
            preferredFloor: 0
        },


        // First floor

        {
            spaceType: "bedroom",
            quantity: 2,
            minimumArea: 150,
            preferredFloor: 1
        },
        {
            spaceType: "bathroom",
            quantity: 2,
            minimumArea: 50,
            preferredFloor: 1
        },
        {
            spaceType: "staircase",
            quantity: 1,
            minimumArea: 100,
            preferredFloor: 1
        },


        // Second floor

        {
            spaceType: "bedroom",
            quantity: 1,
            minimumArea: 150,
            preferredFloor: 2
        },
        {
            spaceType: "study room",
            quantity: 1,
            minimumArea: 120,
            preferredFloor: 2
        },
        {
            spaceType: "bathroom",
            quantity: 1,
            minimumArea: 50,
            preferredFloor: 2
        },
        {
            spaceType: "staircase",
            quantity: 1,
            minimumArea: 100,
            preferredFloor: 2
        }
    ],

    specialRequirements: [

        "Generate exactly three floors.",

        "Ground floor index must be 0.",

        "First floor index must be 1.",

        "Second floor index must be 2.",

        "Place requested rooms on their preferred floors.",

        "Provide a staircase on every floor.",

        "Keep staircase footprints vertically aligned.",

        "Use identical staircase coordinates on all floors.",

        "Provide circulation between rooms and staircases.",

        "Ensure good natural lighting and ventilation.",

        "Reserve sufficient space for walls and infrastructure."

    ].join(" ")
};


// ==========================================
// POLYGON COORDINATE COMPARISON
// ==========================================

const EPSILON = 1e-6;


const arePointsEqual = (first, second) => {

    return (

        Math.abs(first.x - second.x) <= EPSILON &&

        Math.abs(first.y - second.y) <= EPSILON
    );
};


const areBoundariesEqual = (first, second) => {

    if (

        !Array.isArray(first) ||

        !Array.isArray(second) ||

        first.length !== second.length ||

        first.length < 3

    ) {

        return false;
    }


    const count = first.length;


    // Accept different starting vertices and
    // clockwise or counterclockwise ordering.

    for (let offset = 0; offset < count; offset++) {

        for (const direction of [1, -1]) {

            const matches = first.every((point, index) => {

                const secondIndex = (

                    offset + direction * index + count

                ) % count;


                return arePointsEqual(

                    point,

                    second[secondIndex]
                );
            });


            if (matches) {

                return true;
            }
        }
    }


    return false;
};


// ==========================================
// STAIRCASE ALIGNMENT ANALYSIS
// ==========================================

const analyzeStaircaseAlignment = generatedLayout => {

    const floors = [...generatedLayout.floors]

        .sort((first, second) =>

            first.floorIndex - second.floorIndex
        );


    const staircaseAnalysis = floors.map(floor => ({

        floorIndex: floor.floorIndex,

        name: floor.name,

        staircases: floor.spaces

            .filter(space =>

                space.spaceType.trim().toLowerCase()

                === "staircase"
            )

            .map(space => ({

                id: space.id,

                name: space.name,

                boundary: space.boundary
            }))
    }));


    const warnings = [];


    const referenceFloor = staircaseAnalysis.find(

        floor => floor.floorIndex === 0
    );


    const referenceStaircase =

        referenceFloor?.staircases[0];


    if (!referenceStaircase) {

        warnings.push(

            "No reference staircase found on the ground floor."
        );
    }


    for (const floor of staircaseAnalysis) {

        if (floor.staircases.length !== 1) {

            warnings.push(

                `Floor ${floor.floorIndex} contains ` +

                `${floor.staircases.length} staircases; ` +

                "this test expects exactly one."
            );

            continue;
        }


        if (!referenceStaircase) {

            continue;
        }


        const staircase = floor.staircases[0];


        if (

            !areBoundariesEqual(

                referenceStaircase.boundary,

                staircase.boundary
            )

        ) {

            warnings.push(

                `Staircase on floor ${floor.floorIndex} ` +

                "does not match the ground-floor staircase coordinates."
            );
        }
    }


    return {

        isAligned: warnings.length === 0,

        referenceFloor: 0,

        totalFloors: floors.length,

        totalStaircases: staircaseAnalysis.reduce(

            (total, floor) =>

                total + floor.staircases.length,

            0
        ),

        warnings,

        floors: staircaseAnalysis
    };
};


// ==========================================
// MULTI-FLOOR INTEGRATION TEST
// ==========================================

const testMultiFloorGeneration = async () => {

    try {

        console.log(

            "\n========== MULTI-FLOOR GENERATION TEST ==========\n"
        );


        // ==========================================
        // STEP 1: BUILDABLE GEOMETRY
        // ==========================================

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


        // ==========================================
        // STEP 2: SPACE FEASIBILITY
        // ==========================================

        console.log(

            "\nCalculating multi-floor feasibility..."
        );


        console.time("Feasibility calculation time");


        const feasibilityReport =

            calculateSpaceFeasibility({

                geometry,

                requirements,

                unit: plot.unit
            });


        console.timeEnd("Feasibility calculation time");


        console.log(

            "\n========== FEASIBILITY REPORT ==========\n"
        );


        console.log(

            JSON.stringify(feasibilityReport, null, 2)
        );


        if (

            !feasibilityReport.isValid ||

            feasibilityReport.isFeasible === false

        ) {

            throw new Error(

                `Blueprint feasibility failed: ${

                    JSON.stringify(feasibilityReport.errors)
                }`
            );
        }


        if (feasibilityReport.warnings.length > 0) {

            console.warn("\nFeasibility warnings:");


            for (const warning of feasibilityReport.warnings) {

                console.warn(`- ${warning}`);
            }
        }


        // ==========================================
        // STEP 3: PREPARE BLUEPRINT
        // ==========================================

        const blueprint = {

            title: "My Three Storey Dream House",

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

                "Modern G+2 residential building with vertically aligned staircases and good natural lighting.",

            jurisdiction: {

                country: "India",

                state: "Madhya Pradesh",

                city: "Rewa"
            }
        };


        // ==========================================
        // STEP 4: OPTIMIZED AI GENERATION
        // ==========================================

        const generationOptions = {

            maxAttempts: 2,

            maxNetworkRetries: 1,

            initialRetryDelayMs: 1000
        };


        console.log(

            "\nStarting optimized multi-floor generation..."
        );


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


        // ==========================================
        // STEP 5: GENERATION ATTEMPTS
        // ==========================================

        console.log(

            "\n========== GENERATION ATTEMPTS ==========\n"
        );


        for (const attempt of result.attempts) {

            console.log(

                JSON.stringify(attempt, null, 2)
            );
        }


        // ==========================================
        // STEP 6: GENERATION METADATA
        // ==========================================

        console.log(

            "\n========== GENERATION METADATA ==========\n"
        );


        console.log(

            JSON.stringify(result.metadata, null, 2)
        );


        // ==========================================
        // STEP 7: VALIDATION REPORT
        // ==========================================

        console.log(

            "\n========== VALIDATION REPORT ==========\n"
        );


        console.log(

            JSON.stringify(result.validationReport, null, 2)
        );


        // ==========================================
        // STEP 8: HANDLE FAILURE
        // ==========================================

        if (!result.isSuccessful) {

            console.error(

                "\nMULTI-FLOOR GENERATION FAILED"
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


        const generatedLayout = result.generatedLayout;

        const validationReport = result.validationReport;


        // ==========================================
        // STEP 9: GENERATED LAYOUT
        // ==========================================

        console.log(

            "\n========== GENERATED LAYOUT ==========\n"
        );


        console.log(

            JSON.stringify(generatedLayout, null, 2)
        );


        // ==========================================
        // STEP 10: FLOOR SUMMARY
        // ==========================================

        console.log(

            "\n========== FLOOR-WISE SUMMARY ==========\n"
        );


        console.table(

            validationReport.floorAnalysis.map(floor => ({

                floorIndex: floor.floorIndex,

                name: floor.name,

                spaces: floor.spaceCount,

                buildableArea: floor.buildableArea,

                occupiedArea: floor.occupiedArea,

                nonCirculationArea: floor.nonCirculationArea,

                estimatedUsableArea: floor.estimatedUsableArea,

                remainingArea: floor.remainingArea,

                utilization:

                    `${floor.utilizationPercentage}%`
            }))
        );


        // ==========================================
        // STEP 11: ROOM SUMMARY
        // ==========================================

        console.log(

            "\n========== ROOM SUMMARY ==========\n"
        );


        console.table(

            validationReport.spaceAnalysis.map(space => ({

                id: space.id,

                name: space.name,

                type: space.spaceType,

                floor: space.floorIndex,

                area: space.area,

                insideBuildableRegion:

                    space.isInsideBuildableRegion,

                valid: space.isValid
            }))
        );


        // ==========================================
        // STEP 12: REQUIREMENT SUMMARY
        // ==========================================

        console.log(

            "\n========== REQUIREMENT SUMMARY ==========\n"
        );


        console.table(

            validationReport.requirementAnalysis.map(

                requirement => ({

                    type: requirement.spaceType,

                    preferredFloor:

                        requirement.preferredFloor,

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


        // ==========================================
        // STEP 13: STAIRCASE ALIGNMENT
        // ==========================================

        console.log(

            "\n========== STAIRCASE ALIGNMENT ==========\n"
        );


        const staircaseReport =

            analyzeStaircaseAlignment(generatedLayout);


        console.log(

            JSON.stringify(staircaseReport, null, 2)
        );


        if (!staircaseReport.isAligned) {

            console.warn(

                "\nSTAIRCASE ALIGNMENT WARNINGS:"
            );


            for (const warning of staircaseReport.warnings) {

                console.warn(`- ${warning}`);
            }

        } else {

            console.log(

                "\nSTAIRCASE COORDINATES MATCH ACROSS ALL FLOORS"
            );
        }


        // ==========================================
        // STEP 14: FINAL GENERATION SUMMARY
        // ==========================================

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

            expectedFloors:

                requirements.floors,

            generatedFloors:

                generatedLayout.floors.length,

            totalSpaces:

                validationReport.spaceAnalysis.length,

            satisfiedRequirements:

                validationReport.requirementAnalysis.filter(

                    requirement => requirement.isSatisfied

                ).length,

            totalRequirements:

                requirements.spaces.length,

            totalErrors:

                validationReport.errors.length,

            totalWarnings:

                validationReport.warnings.length,

            staircasesAligned:

                staircaseReport.isAligned,

            totalStaircases:

                staircaseReport.totalStaircases,

            staircaseWarnings:

                staircaseReport.warnings.length,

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


        // ==========================================
        // STEP 15: FINAL RESULT
        // ==========================================

        if (

            validationReport.warnings.length > 0 ||

            !staircaseReport.isAligned

        ) {

            console.warn(

                "\nMULTI-FLOOR BLUEPRINT GENERATED WITH WARNINGS"
            );

        } else {

            console.log(

                "\nMULTI-FLOOR BLUEPRINT PASSED CURRENT VALIDATION CHECKS"
            );
        }


    } catch (error) {

        console.error(

            "\nMULTI-FLOOR BLUEPRINT GENERATION TEST FAILED"
        );


        console.error("Status:", error.status);

        console.error("Error:", error.message);


        process.exitCode = 1;
    }
};


await testMultiFloorGeneration();
