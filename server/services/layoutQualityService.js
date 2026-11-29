import {
    validatePolygonBoundary
} from "./plotGeometryService.js";


// ==========================================
// DEFAULT QUALITY CONFIGURATION
// ==========================================

const DEFAULT_QUALITY_OPTIONS = Object.freeze({

    targetCirculationPercentage: 10,

    maxCirculationPercentage: 15,

    severeCirculationPercentage: 20,

    targetRoomAspectRatio: 2,

    maxRoomAspectRatio: 2.5,

    circulationPenaltyPerPercent: 2,

    maxCirculationPenalty: 40,

    roomProportionPenalty: 5,

    classificationPenalty: 5,

    maxClassificationPenalty: 15,

    maxRoomProportionPenalty: 25
});


const EPSILON = 1e-6;


// ==========================================
// SPACE CLASSIFICATION
// ==========================================

const HORIZONTAL_CIRCULATION_TYPES = new Set([

    "corridor",
    "hallway",
    "passage",
    "passageway",
    "circulation",
    "lobby",
    "foyer"
]);


const VERTICAL_CIRCULATION_TYPES = new Set([

    "staircase",
    "stairs",
    "stairwell",
    "elevator",
    "lift"
]);


const ROOM_PROPORTION_TYPES = new Set([

    "bedroom",
    "living room",
    "dining room",
    "kitchen",
    "study room",
    "study",
    "family room",
    "family lounge",
    "office",
    "guest room"
]);


// ==========================================
// GENERAL UTILITIES
// ==========================================

const normalizeText = value => {

    return String(value ?? "")

        .trim()

        .toLowerCase()

        .replace(/[_-]+/g, " ")

        .replace(/\s+/g, " ");
};


const roundValue = value => {

    return Number(value.toFixed(6));
};


const clamp = (value, minimum, maximum) => {

    return Math.min(

        maximum,

        Math.max(minimum, value)
    );
};


// ==========================================
// VALIDATE QUALITY OPTIONS
// ==========================================

const validateQualityOptions = options => {

    const errors = [];


    for (
        const key of Object.keys(
            DEFAULT_QUALITY_OPTIONS
        )
    ) {

        if (

            !Number.isFinite(options[key]) ||

            options[key] < 0

        ) {

            errors.push(
                `Invalid quality option: ${key}.`
            );
        }
    }


    if (

        options.targetCirculationPercentage >

        options.maxCirculationPercentage ||

        options.maxCirculationPercentage >

        options.severeCirculationPercentage ||

        options.severeCirculationPercentage > 100

    ) {

        errors.push(
            "Circulation thresholds must be ordered between 0 and 100."
        );
    }


    if (

        options.targetRoomAspectRatio < 1 ||

        options.maxRoomAspectRatio <

        options.targetRoomAspectRatio

    ) {

        errors.push(
            "Invalid room aspect ratio thresholds."
        );
    }


    return errors;
};


// ==========================================
// CLASSIFY SPACE
// ==========================================

const classifySpace = spaceType => {

    const normalizedType =
        normalizeText(spaceType);


    if (
        HORIZONTAL_CIRCULATION_TYPES.has(
            normalizedType
        )
    ) {

        return "horizontal_circulation";
    }


    if (
        VERTICAL_CIRCULATION_TYPES.has(
            normalizedType
        )
    ) {

        return "vertical_circulation";
    }


    return "other";
};


// ==========================================
// DETECT POSSIBLE MISCLASSIFICATION
// ==========================================

const detectClassificationIssue = space => {

    const category =
        classifySpace(space.spaceType);


    if (
        category !== "horizontal_circulation"
    ) {

        return null;
    }


    const name =
        normalizeText(space.name);


    const roomNamePattern =

        /\b(lounge|bedroom|kitchen|dining|study|office|storage|utility|bathroom|terrace)\b/;


    if (roomNamePattern.test(name)) {

        return {

            code: "POSSIBLE_SPACE_MISCLASSIFICATION",

            message:

                `${space.name} is classified as ` +

                `"${space.spaceType}" but its name ` +

                "suggests another space function."
        };
    }


    return null;
};


// ==========================================
// CALCULATE RECTANGULAR ROOM DIMENSIONS
// ==========================================

const calculateRoomDimensions = boundary => {

    const xValues =
        boundary.map(point => point.x);

    const yValues =
        boundary.map(point => point.y);


    const minimumX =
        Math.min(...xValues);

    const maximumX =
        Math.max(...xValues);

    const minimumY =
        Math.min(...yValues);

    const maximumY =
        Math.max(...yValues);


    const width =
        maximumX - minimumX;

    const length =
        maximumY - minimumY;


    const boundingBoxArea =
        width * length;


    const polygonValidation =
        validatePolygonBoundary(boundary);


    if (
        !polygonValidation.isValid ||
        width <= EPSILON ||
        length <= EPSILON
    ) {

        return null;
    }


    const area =
        polygonValidation.area;


    const rectangularity =
        area / boundingBoxArea;


    // Check whether the polygon fills its
    // axis-aligned rectangular bounding box.

    const isAxisAlignedRectangle =

        Math.abs(
            area - boundingBoxArea
        ) <= EPSILON;


    const shorterSide =
        Math.min(width, length);

    const longerSide =
        Math.max(width, length);


    return {

        width:
            roundValue(width),

        length:
            roundValue(length),

        shorterSide:
            roundValue(shorterSide),

        longerSide:
            roundValue(longerSide),

        boundingBoxArea:
            roundValue(boundingBoxArea),

        rectangularity:
            roundValue(rectangularity),

        isAxisAlignedRectangle,

        aspectRatio:
            isAxisAlignedRectangle

                ? roundValue(
                    longerSide / shorterSide
                )

                : null
    };
};


// ==========================================
// CALCULATE CIRCULATION QUALITY
// ==========================================

const evaluateCirculation = (

    circulationPercentage,

    options

) => {

    if (

        circulationPercentage >

        options.severeCirculationPercentage

    ) {

        return "excessive";
    }


    if (

        circulationPercentage >

        options.maxCirculationPercentage

    ) {

        return "needs_improvement";
    }


    if (

        circulationPercentage >

        options.targetCirculationPercentage

    ) {

        return "acceptable";
    }


    return "within_target";
};


// ==========================================
// CALCULATE QUALITY GRADE
// ==========================================

const calculateQualityGrade = score => {

    if (score >= 90) {

        return "excellent";
    }


    if (score >= 80) {

        return "good";
    }


    if (score >= 70) {

        return "acceptable";
    }


    if (score >= 50) {

        return "needs_improvement";
    }


    return "poor";
};


// ==========================================
// MAIN LAYOUT QUALITY ANALYSIS
// ==========================================

const analyzeLayoutQuality = ({

    generatedLayout,

    validationReport,

    customOptions = {}

} = {}) => {

    const options = {

        ...DEFAULT_QUALITY_OPTIONS,

        ...customOptions
    };


    const errors = [];

    const warnings = [];

    const recommendations = [];

    const floorAnalysis = [];

    const spaceAnalysis = [];


    const createFailureReport = () => ({

        isSuccessful: false,

        status: "not_evaluated",

        qualityScore: null,

        qualityGrade: null,

        errors,

        warnings,

        recommendations,

        floorAnalysis,

        spaceAnalysis,

        summary: null,

        options
    });


    // ======================================
    // 1. VALIDATE ANALYSIS INPUT
    // ======================================

    errors.push(

        ...validateQualityOptions(options)
    );


    if (

        !generatedLayout ||

        !Array.isArray(generatedLayout.floors) ||

        generatedLayout.floors.length === 0

    ) {

        errors.push(
            "A generated layout with floors is required."
        );
    }


    if (

        !validationReport ||

        validationReport.isValid !== true ||

        !Array.isArray(
            validationReport.floorAnalysis
        ) ||

        !Array.isArray(
            validationReport.spaceAnalysis
        )

    ) {

        errors.push(
            "A successful geometric validation report is required."
        );
    }


    if (errors.length > 0) {

        return createFailureReport();
    }


    let totalOccupiedArea = 0;

    let totalHorizontalCirculationArea = 0;

    let totalVerticalCirculationArea = 0;

    let totalOtherSpaceArea = 0;

    let totalUnallocatedArea = 0;

    let totalBuildableArea = 0;

    let totalClassificationIssues = 0;

    let totalRoomProportionIssues = 0;

    let weightedQualityScore = 0;


    try {

        // ==================================
        // 2. ANALYZE EACH FLOOR
        // ==================================

        for (
            const floor of generatedLayout.floors
        ) {

            const validatedFloor =

                validationReport.floorAnalysis.find(

                    item =>

                        item.floorIndex ===
                        floor.floorIndex
                );


            if (

                !validatedFloor ||

                !Number.isFinite(
                    validatedFloor.occupiedArea
                ) ||

                validatedFloor.occupiedArea <= 0 ||

                !Number.isFinite(
                    validatedFloor.buildableArea
                ) ||

                validatedFloor.buildableArea <= 0 ||

                !Number.isFinite(
                    validatedFloor.remainingArea
                )

            ) {

                throw new Error(

                    `Missing or invalid validation ` +

                    `data for floor ${floor.floorIndex}.`
                );
            }


            let horizontalCirculationArea = 0;

            let verticalCirculationArea = 0;

            let otherSpaceArea = 0;

            let classificationIssueCount = 0;

            let roomProportionIssueCount = 0;


            // ==============================
            // 3. ANALYZE INDIVIDUAL SPACES
            // ==============================

            for (const space of floor.spaces) {

                const validatedSpace =

                    validationReport.spaceAnalysis.find(

                        item =>

                            item.id === space.id &&

                            item.floorIndex ===
                            floor.floorIndex
                    );


                if (

                    !validatedSpace ||

                    validatedSpace.isValid !== true ||

                    validatedSpace.isInsideBuildableRegion
                        !== true ||

                    !Number.isFinite(
                        validatedSpace.area
                    ) ||

                    validatedSpace.area <= 0

                ) {

                    throw new Error(

                        `Invalid validation data ` +

                        `for space ${space.id}.`
                    );
                }


                const area =
                    validatedSpace.area;


                const category =
                    classifySpace(space.spaceType);


                const dimensions =
                    calculateRoomDimensions(
                        space.boundary
                    );


                if (!dimensions) {

                    throw new Error(

                        `Unable to analyze geometry ` +

                        `for space ${space.id}.`
                    );
                }


                const issues = [];


                // Separate horizontal and
                // vertical circulation.

                if (
                    category ===
                    "horizontal_circulation"
                ) {

                    horizontalCirculationArea += area;

                } else if (

                    category ===
                    "vertical_circulation"

                ) {

                    verticalCirculationArea += area;

                } else {

                    otherSpaceArea += area;
                }


                // Detect possible misclassification.

                const classificationIssue =
                    detectClassificationIssue(space);


                if (classificationIssue) {

                    classificationIssueCount++;

                    issues.push(classificationIssue);

                    warnings.push({

                        ...classificationIssue,

                        floorIndex:
                            floor.floorIndex,

                        spaceId:
                            space.id,

                        severity:
                            "warning"
                    });
                }


                // Evaluate rectangular room proportions.
                // Do not use bounding-box aspect ratios
                // as actual dimensions for irregular rooms.

                const normalizedType =
                    normalizeText(space.spaceType);


                const shouldCheckProportions =

                    ROOM_PROPORTION_TYPES.has(
                        normalizedType
                    ) &&

                    dimensions.isAxisAlignedRectangle;


                if (

                    shouldCheckProportions &&

                    dimensions.aspectRatio >

                    options.maxRoomAspectRatio

                ) {

                    roomProportionIssueCount++;


                    const issue = {

                        code: "POOR_ROOM_PROPORTIONS",

                        message:

                            `${space.name} has an ` +

                            `aspect ratio of ` +

                            `${dimensions.aspectRatio}:1, ` +

                            "which exceeds the preferred limit."
                    };


                    issues.push(issue);


                    warnings.push({

                        ...issue,

                        floorIndex:
                            floor.floorIndex,

                        spaceId:
                            space.id,

                        severity:
                            "warning"
                    });
                }


                spaceAnalysis.push({

                    id:
                        space.id,

                    name:
                        space.name,

                    spaceType:
                        normalizedType,

                    floorIndex:
                        floor.floorIndex,

                    category,

                    area:
                        roundValue(area),

                    dimensions,

                    proportionCheckPerformed:
                        shouldCheckProportions,

                    issues
                });
            }


            // ==============================
            // 4. FLOOR CIRCULATION METRICS
            // ==============================

            const occupiedArea =
                validatedFloor.occupiedArea;


            const horizontalCirculationPercentage =

                horizontalCirculationArea /

                occupiedArea * 100;


            const verticalCirculationPercentage =

                verticalCirculationArea /

                occupiedArea * 100;


            const circulationStatus =

                evaluateCirculation(

                    horizontalCirculationPercentage,

                    options
                );


            const targetCirculationArea =

                occupiedArea *

                options.targetCirculationPercentage /

                100;


            const potentialAreaSavings =

                Math.max(

                    0,

                    horizontalCirculationArea -

                    targetCirculationArea
                );


            // ==============================
            // 5. GENERATE QUALITY WARNINGS
            // ==============================

            if (

                horizontalCirculationPercentage >

                options.maxCirculationPercentage

            ) {

                const severity =

                    circulationStatus === "excessive"

                        ? "high"

                        : "warning";


                warnings.push({

                    code:
                        "EXCESSIVE_HORIZONTAL_CIRCULATION",

                    severity,

                    floorIndex:
                        floor.floorIndex,

                    message:

                        `Floor ${floor.floorIndex} uses ` +

                        `${roundValue(
                            horizontalCirculationPercentage
                        )}% of its occupied area for ` +

                        "horizontal circulation."
                });


                recommendations.push({

                    code:
                        "OPTIMIZE_CIRCULATION",

                    floorIndex:
                        floor.floorIndex,

                    message:

                        "Reduce unnecessary hallway area, " +

                        "improve room adjacency and preserve " +

                        "adequate access to every room.",

                    targetCirculationPercentage:
                        options.targetCirculationPercentage,

                    theoreticalAreaSavings:
                        roundValue(potentialAreaSavings)
                });
            }


            if (classificationIssueCount > 0) {

                recommendations.push({

                    code:
                        "REVIEW_SPACE_CLASSIFICATION",

                    floorIndex:
                        floor.floorIndex,

                    message:

                        "Review spaces whose names suggest " +

                        "a different function from their " +

                        "declared space type."
                });
            }


            if (roomProportionIssueCount > 0) {

                recommendations.push({

                    code:
                        "IMPROVE_ROOM_PROPORTIONS",

                    floorIndex:
                        floor.floorIndex,

                    message:

                        "Review excessively long or narrow " +

                        "rectangular rooms while preserving " +

                        "their required minimum areas."
                });
            }


            // ==============================
            // 6. CALCULATE FLOOR QUALITY SCORE
            // ==============================

            const excessCirculationPercentage =

                Math.max(

                    0,

                    horizontalCirculationPercentage -

                    options.targetCirculationPercentage
                );


            const circulationPenalty =

                Math.min(

                    options.maxCirculationPenalty,

                    excessCirculationPercentage *

                    options.circulationPenaltyPerPercent
                );


            const proportionPenalty =

                Math.min(

                    options.maxRoomProportionPenalty,

                    roomProportionIssueCount *

                    options.roomProportionPenalty
                );


            const classificationPenalty =

                Math.min(

                    options.maxClassificationPenalty,

                    classificationIssueCount *

                    options.classificationPenalty
                );


            const qualityScore =

                clamp(

                    100 -

                    circulationPenalty -

                    proportionPenalty -

                    classificationPenalty,

                    0,

                    100
                );


            // ==============================
            // 7. STORE FLOOR ANALYSIS
            // ==============================

            floorAnalysis.push({

                floorIndex:
                    floor.floorIndex,

                name:
                    floor.name,

                buildableArea:
                    roundValue(
                        validatedFloor.buildableArea
                    ),

                occupiedArea:
                    roundValue(occupiedArea),

                unallocatedArea:
                    roundValue(
                        validatedFloor.remainingArea
                    ),

                horizontalCirculationArea:
                    roundValue(
                        horizontalCirculationArea
                    ),

                horizontalCirculationPercentage:
                    roundValue(
                        horizontalCirculationPercentage
                    ),

                verticalCirculationArea:
                    roundValue(
                        verticalCirculationArea
                    ),

                verticalCirculationPercentage:
                    roundValue(
                        verticalCirculationPercentage
                    ),

                otherSpaceArea:
                    roundValue(otherSpaceArea),

                circulationStatus,

                targetCirculationArea:
                    roundValue(targetCirculationArea),

                theoreticalAreaSavings:
                    roundValue(potentialAreaSavings),

                classificationIssueCount,

                roomProportionIssueCount,

                qualityScore:
                    roundValue(qualityScore),

                qualityGrade:
                    calculateQualityGrade(
                        qualityScore
                    ),

                penalties: {

                    circulation:
                        roundValue(
                            circulationPenalty
                        ),

                    roomProportions:
                        roundValue(
                            proportionPenalty
                        ),

                    classification:
                        roundValue(
                            classificationPenalty
                        )
                }
            });


            // ==============================
            // 8. ACCUMULATE BUILDING METRICS
            // ==============================

            totalOccupiedArea += occupiedArea;

            totalHorizontalCirculationArea +=
                horizontalCirculationArea;

            totalVerticalCirculationArea +=
                verticalCirculationArea;

            totalOtherSpaceArea +=
                otherSpaceArea;

            totalBuildableArea +=
                validatedFloor.buildableArea;

            totalUnallocatedArea +=
                validatedFloor.remainingArea;

            totalClassificationIssues +=
                classificationIssueCount;

            totalRoomProportionIssues +=
                roomProportionIssueCount;

            weightedQualityScore +=

                qualityScore * occupiedArea;
        }


        // ==================================
        // 9. BUILDING QUALITY SUMMARY
        // ==================================

        const qualityScore =

            totalOccupiedArea > 0

                ? weightedQualityScore /
                    totalOccupiedArea

                : 0;


        const horizontalCirculationPercentage =

            totalHorizontalCirculationArea /

            totalOccupiedArea * 100;


        const verticalCirculationPercentage =

            totalVerticalCirculationArea /

            totalOccupiedArea * 100;


        const totalCirculationPercentage =

            horizontalCirculationPercentage +

            verticalCirculationPercentage;


        const hasHighSeverityWarnings =

            warnings.some(

                warning =>
                    warning.severity === "high"
            );


        return {

            isSuccessful: true,

            status:

                hasHighSeverityWarnings

                    ? "needs_improvement"

                    : warnings.length > 0

                        ? "evaluated_with_warnings"

                        : "evaluated",

            qualityScore:
                roundValue(qualityScore),

            qualityGrade:
                calculateQualityGrade(
                    qualityScore
                ),

            errors,

            warnings,

            recommendations,

            floorAnalysis,

            spaceAnalysis,

            summary: {

                totalFloors:
                    generatedLayout.floors.length,

                totalSpaces:
                    spaceAnalysis.length,

                totalBuildableArea:
                    roundValue(totalBuildableArea),

                totalOccupiedArea:
                    roundValue(totalOccupiedArea),

                totalUnallocatedArea:
                    roundValue(totalUnallocatedArea),

                totalHorizontalCirculationArea:
                    roundValue(
                        totalHorizontalCirculationArea
                    ),

                horizontalCirculationPercentage:
                    roundValue(
                        horizontalCirculationPercentage
                    ),

                totalVerticalCirculationArea:
                    roundValue(
                        totalVerticalCirculationArea
                    ),

                verticalCirculationPercentage:
                    roundValue(
                        verticalCirculationPercentage
                    ),

                totalCirculationPercentage:
                    roundValue(
                        totalCirculationPercentage
                    ),

                totalOtherSpaceArea:
                    roundValue(totalOtherSpaceArea),

                totalClassificationIssues,

                totalRoomProportionIssues,

                totalWarnings:
                    warnings.length,

                totalRecommendations:
                    recommendations.length
            },

            options
        };

    } catch (error) {

        errors.push(

            `Layout quality analysis failed: ` +

            error.message
        );

        return createFailureReport();
    }
};


export {

    DEFAULT_QUALITY_OPTIONS,

    analyzeLayoutQuality
};