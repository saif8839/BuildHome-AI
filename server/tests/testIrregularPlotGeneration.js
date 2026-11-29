import assert from "node:assert/strict";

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
// IRREGULAR PLOT CONFIGURATION
// ==========================================

const plot = {
    boundary: [
        { x: 0, y: 0 },
        { x: 40, y: 0 },
        { x: 40, y: 30 },
        { x: 20, y: 30 },
        { x: 20, y: 50 },
        { x: 0, y: 50 }
    ],

    unit: "ft",

    roadEdgeIndex: 0
};


// ==========================================
// SETBACK CONFIGURATION
// ==========================================

const setbacks = [
    { edgeIndex: 0, distance: 5 },
    { edgeIndex: 1, distance: 3 },
    { edgeIndex: 2, distance: 3 },
    { edgeIndex: 3, distance: 3 },
    { edgeIndex: 4, distance: 3 },
    { edgeIndex: 5, distance: 3 }
];


// ==========================================
// BUILDING REQUIREMENTS
// ==========================================

const requirements = {
    floors: 1,

    totalOccupancy: 4,

    spaces: [
        {
            spaceType: "living room",
            quantity: 1,
            minimumArea: 180,
            preferredFloor: 0
        },
        {
            spaceType: "bedroom",
            quantity: 2,
            minimumArea: 120,
            preferredFloor: 0
        },
        {
            spaceType: "kitchen",
            quantity: 1,
            minimumArea: 100,
            preferredFloor: 0
        },
        {
            spaceType: "bathroom",
            quantity: 2,
            minimumArea: 40,
            preferredFloor: 0
        }
    ],

    specialRequirements: [

        "Generate a single-floor residential house.",

        "Respect the irregular L-shaped buildable boundary.",

        "Do not treat the plot as a rectangular plot.",

        "Do not place any space inside the excluded corner.",

        "Do not allow room polygons to cross the concave boundary.",

        "Provide practical circulation between rooms.",

        "Prefer simple rectangular room shapes where possible.",

        "Use irregular room shapes only when necessary.",

        "Ensure good natural lighting and ventilation.",

        "Avoid unnecessarily large circulation spaces.",

        "Reserve sufficient space for walls and infrastructure."

    ].join(" ")
};


// ==========================================
// CONTROLLED LIVE GENERATION CONFIGURATION
// ==========================================

const generationOptions = {

    maxAttempts: 2,

    // Disable network retries to control credit usage.
    maxNetworkRetries: 0,

    initialRetryDelayMs: 0,

    optimization: {

        enabled: true,

        maxOptimizationAttempts: 1,

        minimumQualityScoreImprovement: 2,

        minimumCirculationImprovement: 2,

        severeCirculationPercentage: 20
    }
};


const MAXIMUM_REQUESTS = 2;

const EPSILON = 0.000001;


// ==========================================
// HISTORICAL IRREGULAR PLOT BASELINE
// ==========================================

const historicalBaseline = {

    buildableArea: 1029.9257336331968,

    occupiedArea: 953,

    horizontalCirculationArea: 288,

    horizontalCirculationPercentage:
        288 / 953 * 100,

    qualityScore: 60
};


// ==========================================
// DISPLAY HELPERS
// ==========================================

const printSection = title => {

    console.log(
        `\n========== ${title} ==========\n`
    );
};


const printJSON = (title, data) => {

    printSection(title);

    console.log(
        JSON.stringify(data, null, 2)
    );
};


const round = value => {

    return Number.isFinite(value)
        ? Number(value.toFixed(2))
        : null;
};


// ==========================================
// MAIN LIVE TEST
// ==========================================

const testIrregularPlotGeneration = async () => {

    try {

        printSection(
            "LIVE IRREGULAR PLOT OPTIMIZATION TEST"
        );

        console.log({
            maximumServiceLevelRequests:
                MAXIMUM_REQUESTS,

            networkRetries:
                generationOptions.maxNetworkRetries,

            optimizationEnabled:
                generationOptions.optimization.enabled,

            maximumOptimizationAttempts:
                generationOptions.optimization
                    .maxOptimizationAttempts
        });


        // ==================================
        // 1. CALCULATE BUILDABLE GEOMETRY
        // ==================================

        console.time("Geometry calculation time");

        const geometry = calculateBuildableArea({

            boundary: plot.boundary,

            roadEdgeIndex: plot.roadEdgeIndex,

            setbacks
        });

        console.timeEnd(
            "Geometry calculation time"
        );


        assert.equal(
            geometry.isValid,
            true,
            `Geometry calculation failed: ${
                JSON.stringify(geometry.errors)
            }`
        );


        const expectedPlotArea = 1600;

        assert.ok(
            Math.abs(
                geometry.plotArea - expectedPlotArea
            ) <= EPSILON,

            `Unexpected plot area: ${
                geometry.plotArea
            }`
        );


        printJSON("GEOMETRY SUMMARY", {

            plotArea: geometry.plotArea,

            buildableArea: geometry.buildableArea,

            setbackArea: geometry.setbackArea,

            buildablePercentage:
                geometry.buildablePercentage,

            totalBuildableRegions:
                geometry.buildableRegions.length
        });


        printJSON(
            "BUILDABLE REGIONS",
            geometry.buildableRegions
        );


        // ==================================
        // 2. CALCULATE SPACE FEASIBILITY
        // ==================================

        console.time("Feasibility calculation time");

        const feasibilityReport =
            calculateSpaceFeasibility({

                geometry,

                requirements,

                unit: plot.unit
            });

        console.timeEnd(
            "Feasibility calculation time"
        );


        printJSON(
            "FEASIBILITY REPORT",
            feasibilityReport
        );


        assert.equal(
            feasibilityReport.isValid,
            true,
            "Invalid feasibility report."
        );


        assert.notEqual(
            feasibilityReport.isFeasible,
            false,
            `Blueprint is infeasible: ${
                JSON.stringify(
                    feasibilityReport.errors
                )
            }`
        );


        for (
            const warning of feasibilityReport.warnings
        ) {

            console.warn(
                `Feasibility warning: ${warning}`
            );
        }


        // ==================================
        // 3. PREPARE BLUEPRINT
        // ==================================

        const blueprint = {

            title: "Irregular L-Shaped Dream House",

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
                "Modern residential house designed for an irregular L-shaped plot with efficient room placement and natural lighting.",

            jurisdiction: {

                country: "India",

                state: "Madhya Pradesh",

                city: "Rewa"
            }
        };


        // ==================================
        // 4. GENERATE AND OPTIMIZE BLUEPRINT
        // ==================================

        printJSON(
            "GENERATION CONFIGURATION",
            generationOptions
        );


        console.log(
            "\nStarting controlled live Gemini generation..."
        );

        console.log(
            "Maximum service-level AI requests: 2"
        );


        console.time(
            "Total generation pipeline time"
        );


        const result =
            await generateValidatedBlueprint(

                blueprint,

                generationOptions
            );


        console.timeEnd(
            "Total generation pipeline time"
        );


        // ==================================
        // 5. DISPLAY PIPELINE REPORTS
        // ==================================

        printJSON(
            "GENERATION ATTEMPTS",
            result.attempts
        );


        printJSON(
            "GENERATION METADATA",
            result.metadata
        );


        printJSON(
            "VALIDATION REPORT",
            result.validationReport
        );


        printJSON(
            "ARCHITECTURAL QUALITY REPORT",
            result.qualityReport
        );


        printJSON(
            "OPTIMIZATION REPORT",
            result.optimizationReport
        );


        // ==================================
        // 6. VERIFY REQUEST BUDGET
        // ==================================

        const metadata = result.metadata;

        assert.ok(
            metadata.totalRequests <= MAXIMUM_REQUESTS,

            `Request budget exceeded: ${
                metadata.totalRequests
            }`
        );


        assert.equal(
            metadata.totalNetworkRetries,
            0,
            "Unexpected network retry."
        );


        assert.ok(
            metadata.totalAttempts <=
                generationOptions.maxAttempts,

            "Generation attempt budget exceeded."
        );


        const optimizationAttempts =
            result.attempts.filter(
                attempt =>
                    attempt.type === "optimization"
            );


        assert.ok(
            optimizationAttempts.length <= 1,

            "Optimization attempt budget exceeded."
        );


        // ==================================
        // 7. HANDLE GENERATION FAILURE
        // ==================================

        if (
            !result.isSuccessful ||
            !result.generatedLayout ||
            !result.validationReport?.isValid
        ) {

            printJSON(
                "GENERATION FAILURE",
                {
                    status: result.status,

                    failure: result.failure,

                    optimizationReport:
                        result.optimizationReport,

                    usage: metadata.usage
                }
            );

            throw new Error(
                "No valid blueprint was generated."
            );
        }


        const generatedLayout =
            result.generatedLayout;

        const validationReport =
            result.validationReport;

        const qualityReport =
            result.qualityReport;

        const optimizationReport =
            result.optimizationReport;


        // ==================================
        // 8. DISPLAY SELECTED GENERATED LAYOUT
        // ==================================

        printJSON(
            "SELECTED GENERATED LAYOUT",
            generatedLayout
        );


        // ==================================
        // 9. DISPLAY FLOOR SUMMARY
        // ==================================

        printSection("FLOOR SUMMARY");

        console.table(

            validationReport.floorAnalysis.map(
                floor => ({

                    floorIndex: floor.floorIndex,

                    name: floor.name,

                    spaces: floor.spaceCount,

                    buildableArea:
                        round(floor.buildableArea),

                    occupiedArea:
                        round(floor.occupiedArea),

                    nonCirculationArea:
                        round(floor.nonCirculationArea),

                    estimatedUsableArea:
                        round(floor.estimatedUsableArea),

                    remainingArea:
                        round(floor.remainingArea),

                    utilizationPercentage:
                        round(floor.utilizationPercentage)
                })
            )
        );


        // ==================================
        // 10. DISPLAY ROOM SUMMARY
        // ==================================

        printSection("ROOM SUMMARY");

        console.table(

            validationReport.spaceAnalysis.map(
                space => ({

                    id: space.id,

                    name: space.name,

                    type: space.spaceType,

                    floor: space.floorIndex,

                    area: round(space.area),

                    insideBuildableRegion:
                        space.isInsideBuildableRegion,

                    valid: space.isValid
                })
            )
        );


        // ==================================
        // 11. DISPLAY REQUIREMENT SUMMARY
        // ==================================

        printSection("REQUIREMENT SUMMARY");

        console.table(

            validationReport.requirementAnalysis.map(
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


        // ==================================
        // 12. VERIFY IRREGULAR GEOMETRY
        // ==================================

        const allSpacesInsideBuildableRegion =

            validationReport.spaceAnalysis.length > 0 &&

            validationReport.spaceAnalysis.every(
                space =>
                    space.isInsideBuildableRegion === true
            );


        const allSpacesValid =

            validationReport.spaceAnalysis.length > 0 &&

            validationReport.spaceAnalysis.every(
                space => space.isValid === true
            );


        const allRequirementsSatisfied =

            validationReport.requirementAnalysis.length
                === requirements.spaces.length &&

            validationReport.requirementAnalysis.every(
                requirement =>
                    requirement.isSatisfied === true
            );


        printJSON(
            "IRREGULAR GEOMETRY CHECKS",
            {
                expectedPlotArea,

                actualPlotArea: geometry.plotArea,

                buildableArea: geometry.buildableArea,

                buildableRegions:
                    geometry.buildableRegions.length,

                allSpacesInsideBuildableRegion,

                allSpacesValid,

                allRequirementsSatisfied
            }
        );


        assert.equal(
            allSpacesInsideBuildableRegion,
            true,
            "A space is outside the buildable region."
        );


        assert.equal(
            allSpacesValid,
            true,
            "Invalid space geometry detected."
        );


        assert.equal(
            allRequirementsSatisfied,
            true,
            "Required rooms are missing or undersized."
        );


        assert.equal(
            generatedLayout.floors.length,
            requirements.floors,
            "Unexpected floor count."
        );


        assert.equal(
            validationReport.errors.length,
            0,
            "Selected blueprint contains validation errors."
        );


        // ==================================
        // 13. VERIFY QUALITY ANALYSIS
        // ==================================

        assert.ok(
            qualityReport,
            "Missing architectural quality report."
        );


        assert.equal(
            qualityReport.isSuccessful,
            true,
            "Architectural quality analysis failed."
        );


        printSection("FLOOR QUALITY SUMMARY");


        console.table(

            qualityReport.floorAnalysis.map(
                floor => ({

                    floorIndex: floor.floorIndex,

                    name: floor.name,

                    occupiedArea:
                        round(floor.occupiedArea),

                    horizontalCirculationArea:
                        round(
                            floor.horizontalCirculationArea
                        ),

                    horizontalCirculationPercentage:
                        round(
                            floor.horizontalCirculationPercentage
                        ),

                    verticalCirculationArea:
                        round(
                            floor.verticalCirculationArea
                        ),

                    verticalCirculationPercentage:
                        round(
                            floor.verticalCirculationPercentage
                        ),

                    theoreticalAreaSavings:
                        round(
                            floor.theoreticalAreaSavings
                        ),

                    circulationStatus:
                        floor.circulationStatus,

                    qualityScore:
                        round(floor.qualityScore),

                    qualityGrade:
                        floor.qualityGrade
                })
            )
        );


        printJSON(
            "QUALITY WARNINGS",
            qualityReport.warnings
        );


        printJSON(
            "QUALITY RECOMMENDATIONS",
            qualityReport.recommendations
        );


        // ==================================
        // 14. VERIFY OPTIMIZATION REPORT
        // ==================================

        assert.ok(
            optimizationReport,
            "Missing optimization report."
        );


        assert.equal(
            optimizationReport.enabled,
            true,
            "Optimization was not enabled."
        );


        assert.ok(
            optimizationReport.attemptsUsed <= 1,
            "Optimization attempt limit exceeded."
        );


        assert.equal(
            optimizationReport.attemptsUsed,
            optimizationAttempts.length,
            "Optimization attempt count mismatch."
        );


        assert.equal(
            optimizationReport.attempted,
            optimizationAttempts.length > 0,
            "Optimization attempted flag mismatch."
        );


        assert.ok(
            ["original", "optimized"].includes(
                optimizationReport.selectedCandidate
            ),
            "Invalid selected candidate."
        );


        printJSON(
            "OPTIMIZATION DECISION SUMMARY",
            {
                enabled:
                    optimizationReport.enabled,

                attempted:
                    optimizationReport.attempted,

                attemptsUsed:
                    optimizationReport.attemptsUsed,

                status:
                    optimizationReport.status,

                selectedCandidate:
                    optimizationReport.selectedCandidate,

                eligibilityReason:
                    optimizationReport.eligibility?.reason,

                severeFloors:
                    optimizationReport.eligibility
                        ?.severeFloors,

                comparisonReason:
                    optimizationReport.comparison?.reason,

                acceptOptimized:
                    optimizationReport.comparison
                        ?.acceptOptimized,

                failure:
                    optimizationReport.failure
            }
        );


        // ==================================
        // 15. DISPLAY CANDIDATE COMPARISON
        // ==================================

        if (optimizationReport.comparison) {

            printJSON(
                "ORIGINAL VS OPTIMIZED COMPARISON",
                optimizationReport.comparison
            );
        }


        const finalHorizontalCirculationArea =

            qualityReport.floorAnalysis.reduce(
                (total, floor) =>
                    total + floor.horizontalCirculationArea,
                0
            );


        const finalOccupiedArea =

            qualityReport.floorAnalysis.reduce(
                (total, floor) =>
                    total + floor.occupiedArea,
                0
            );


        const finalCirculationPercentage =

            qualityReport.summary
                .horizontalCirculationPercentage;


        assert.ok(
            Number.isFinite(
                finalHorizontalCirculationArea
            ) &&
            finalHorizontalCirculationArea >= 0,

            "Invalid final circulation area."
        );


        assert.ok(
            Number.isFinite(finalOccupiedArea) &&
            finalOccupiedArea > 0,

            "Invalid final occupied area."
        );


        assert.ok(
            Number.isFinite(
                finalCirculationPercentage
            ) &&
            finalCirculationPercentage >= 0 &&
            finalCirculationPercentage <= 100,

            "Invalid final circulation percentage."
        );


        assert.ok(
            Math.abs(

                finalCirculationPercentage -

                finalHorizontalCirculationArea /
                    finalOccupiedArea * 100

            ) <= 0.001,

            "Final circulation metrics are inconsistent."
        );


        // ==================================
        // 16. VERIFY SELECTED CANDIDATE
        // ==================================

        if (
            optimizationReport.selectedCandidate
                === "optimized"
        ) {

            assert.equal(
                optimizationReport.attempted,
                true
            );


            assert.equal(
                optimizationReport.status,
                "accepted"
            );


            assert.equal(
                optimizationReport.comparison
                    ?.acceptOptimized,
                true
            );


            const originalSevereFloor =

                optimizationReport.eligibility
                    ?.severeFloors?.find(
                        floor => floor.floorIndex === 0
                    );


            assert.ok(
                originalSevereFloor,

                "Missing original severe floor metrics."
            );


            // This test uses exactly one floor.
            // Therefore the severe floor area is also
            // the original building circulation area.

            assert.ok(

                finalHorizontalCirculationArea <

                    originalSevereFloor
                        .horizontalCirculationArea -
                    EPSILON,

                "Accepted optimization did not reduce actual hallway area."
            );


            assert.ok(

                finalCirculationPercentage <=

                    originalSevereFloor
                        .horizontalCirculationPercentage +
                    EPSILON,

                "Accepted optimization increased circulation percentage."
            );


            assert.ok(

                qualityReport.qualityScore >=

                    originalSevereFloor.qualityScore -
                    EPSILON,

                "Accepted optimization reduced quality score."
            );


            console.log(
                "\nOPTIMIZED CANDIDATE VERIFIED"
            );

        } else {

            assert.notEqual(
                optimizationReport.comparison
                    ?.acceptOptimized,
                true,

                "Candidate selection contradicts comparison."
            );


            if (optimizationReport.attempted) {

                const originalSevereFloor =

                    optimizationReport.eligibility
                        ?.severeFloors?.find(
                            floor =>
                                floor.floorIndex === 0
                        );


                if (originalSevereFloor) {

                    assert.ok(

                        Math.abs(

                            finalHorizontalCirculationArea -

                            originalSevereFloor
                                .horizontalCirculationArea

                        ) <= EPSILON,

                        "Original circulation area was not restored."
                    );


                    assert.ok(

                        Math.abs(

                            qualityReport.qualityScore -

                            originalSevereFloor.qualityScore

                        ) <= EPSILON,

                        "Original quality score was not restored."
                    );
                }


                console.log(
                    "\nORIGINAL VALID CANDIDATE PRESERVED"
                );

            } else {

                console.log(
                    "\nNO OPTIMIZATION REQUEST WAS REQUIRED OR AVAILABLE"
                );
            }
        }


        assert.equal(
            result.failure,
            null,

            "Successful result contains a generation failure."
        );


        // ==================================
        // 17. HISTORICAL BASELINE COMPARISON
        // ==================================

        printSection(
            "HISTORICAL IRREGULAR PLOT COMPARISON"
        );


        console.table([
            {
                metric: "Buildable area (ft²)",

                previous:
                    round(
                        historicalBaseline.buildableArea
                    ),

                current:
                    round(geometry.buildableArea)
            },
            {
                metric: "Occupied area (ft²)",

                previous:
                    historicalBaseline.occupiedArea,

                current:
                    round(finalOccupiedArea)
            },
            {
                metric: "Horizontal circulation (ft²)",

                previous:
                    historicalBaseline
                        .horizontalCirculationArea,

                current:
                    round(
                        finalHorizontalCirculationArea
                    )
            },
            {
                metric: "Horizontal circulation (%)",

                previous:
                    round(
                        historicalBaseline
                            .horizontalCirculationPercentage
                    ),

                current:
                    round(
                        finalCirculationPercentage
                    )
            },
            {
                metric: "Quality score",

                previous:
                    historicalBaseline.qualityScore,

                current:
                    round(
                        qualityReport.qualityScore
                    )
            }
        ]);


        const historicalAreaReduction =

            historicalBaseline.horizontalCirculationArea -

            finalHorizontalCirculationArea;


        const historicalPercentageReduction =

            historicalBaseline
                .horizontalCirculationPercentage -

            finalCirculationPercentage;


        const historicalQualityImprovement =

            qualityReport.qualityScore -

            historicalBaseline.qualityScore;


        printJSON(
            "HISTORICAL IMPROVEMENT SUMMARY",
            {
                circulationAreaReduction:
                    round(historicalAreaReduction),

                circulationAreaReductionPercent:
                    round(
                        historicalAreaReduction /
                        historicalBaseline
                            .horizontalCirculationArea *
                        100
                    ),

                circulationPercentagePointReduction:
                    round(
                        historicalPercentageReduction
                    ),

                qualityScoreImprovement:
                    round(
                        historicalQualityImprovement
                    )
            }
        );


        // ==================================
        // 18. DISPLAY TOKEN CONSUMPTION
        // ==================================

        printSection("TOKEN USAGE BY ATTEMPT");


        console.table(

            result.attempts.map(
                attempt => ({

                    attempt: attempt.attemptNumber,

                    type: attempt.type,

                    status: attempt.status,

                    requests: attempt.requests,

                    inputTokens:
                        attempt.usage?.inputTokens ?? 0,

                    outputTokens:
                        attempt.usage?.outputTokens ?? 0,

                    thinkingTokens:
                        attempt.usage?.thinkingTokens ?? 0,

                    totalTokens:
                        attempt.usage?.totalTokens ?? 0,

                    durationMs:
                        attempt.durationMs
                })
            )
        );


        printJSON(
            "TOTAL TOKEN CONSUMPTION",
            metadata.usage
        );


        for (
            const key of [
                "inputTokens",
                "outputTokens",
                "thinkingTokens",
                "totalTokens"
            ]
        ) {

            const accumulatedUsage =

                result.attempts.reduce(
                    (total, attempt) =>
                        total +
                        (attempt.usage?.[key] ?? 0),
                    0
                );


            assert.equal(
                metadata.usage[key],

                accumulatedUsage,

                `Token accounting mismatch: ${key}`
            );
        }


        // ==================================
        // 19. FINAL GENERATION SUMMARY
        // ==================================

        printJSON(
            "FINAL GENERATION SUMMARY",
            {
                isSuccessful:
                    result.isSuccessful,

                status:
                    result.status,

                provider:
                    metadata.provider,

                model:
                    metadata.model,

                expectedFloors:
                    requirements.floors,

                generatedFloors:
                    generatedLayout.floors.length,

                totalSpaces:
                    validationReport.spaceAnalysis.length,

                satisfiedRequirements:

                    validationReport.requirementAnalysis
                        .filter(
                            requirement =>
                                requirement.isSatisfied
                        ).length,

                totalRequirements:
                    requirements.spaces.length,

                totalErrors:
                    validationReport.errors.length,

                totalValidationWarnings:
                    validationReport.warnings.length,

                totalQualityWarnings:
                    qualityReport.warnings.length,

                allSpacesInsideBuildableRegion,

                allSpacesValid,

                allRequirementsSatisfied,

                qualityScore:
                    qualityReport.qualityScore,

                qualityGrade:
                    qualityReport.qualityGrade,

                horizontalCirculationArea:
                    round(
                        finalHorizontalCirculationArea
                    ),

                horizontalCirculationPercentage:
                    round(
                        finalCirculationPercentage
                    ),

                optimizationEnabled:
                    optimizationReport.enabled,

                optimizationAttempted:
                    optimizationReport.attempted,

                optimizationStatus:
                    optimizationReport.status,

                optimizationAttemptsUsed:
                    optimizationReport.attemptsUsed,

                selectedCandidate:
                    optimizationReport.selectedCandidate,

                totalAttempts:
                    metadata.totalAttempts,

                totalRequests:
                    metadata.totalRequests,

                totalNetworkRetries:
                    metadata.totalNetworkRetries,

                totalLocalCorrectionRuns:
                    metadata.totalLocalCorrectionRuns,

                totalLocalCorrections:
                    metadata.totalLocalCorrections,

                locallyRecoveredAttempts:
                    metadata.locallyRecoveredAttempts,

                inputTokens:
                    metadata.usage.inputTokens,

                outputTokens:
                    metadata.usage.outputTokens,

                thinkingTokens:
                    metadata.usage.thinkingTokens,

                totalTokens:
                    metadata.usage.totalTokens,

                durationMs:
                    metadata.durationMs
            }
        );


        // ==================================
        // 20. FINAL TEST RESULT
        // ==================================

        printSection("FINAL TEST RESULT");


        if (finalCirculationPercentage > 20) {

            console.warn(
                "WARNING: Severe circulation inefficiency remains."
            );

        } else if (finalCirculationPercentage > 15) {

            console.warn(
                "WARNING: Circulation exceeds the preferred 15% limit."
            );

        } else if (finalCirculationPercentage > 10) {

            console.log(
                "Circulation is within the preferred limit."
            );

        } else {

            console.log(
                "Circulation is within the ideal 10% target."
            );
        }


        if (validationReport.warnings.length > 0) {

            console.warn(
                "Selected blueprint contains geometric validation warnings."
            );
        }


        if (
            optimizationReport.attempted &&
            optimizationReport.selectedCandidate
                === "original"
        ) {

            console.warn(
                "Optimization did not produce an acceptable improvement. Original valid blueprint retained."
            );
        }


        console.log(
            "\nIRREGULAR PLOT PIPELINE PASSED ALL CURRENT TEST ASSERTIONS"
        );


        console.log(
            "This is a conceptual blueprint, not a construction-ready design."
        );


    } catch (error) {

        printSection(
            "IRREGULAR PLOT GENERATION TEST FAILED"
        );


        console.error(
            "Status:",
            error.status ?? null
        );


        console.error(
            "Error:",
            error.message
        );


        console.error(error.stack);


        process.exitCode = 1;
    }
};


await testIrregularPlotGeneration();