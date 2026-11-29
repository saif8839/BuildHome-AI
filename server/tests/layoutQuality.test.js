import test from "node:test";

import assert from "node:assert/strict";

import {
    DEFAULT_QUALITY_OPTIONS,
    analyzeLayoutQuality
} from "../services/layoutQualityService.js";

import {
    validatePolygonBoundary
} from "../services/plotGeometryService.js";


// ==========================================
// TEST HELPERS
// ==========================================

const rectangle = (x, y, width, length) => [

    { x, y },

    { x: x + width, y },

    { x: x + width, y: y + length },

    { x, y: y + length }
];


const createSpace = (

    id,
    spaceType,
    name,
    x,
    y,
    width,
    length

) => ({

    id,

    spaceType,

    name,

    boundary: rectangle(
        x,
        y,
        width,
        length
    ),

    notes: ""
});


const createFloor = (

    spaces,

    floorIndex = 0

) => ({

    floorIndex,

    name: `Floor ${floorIndex}`,

    floorHeight: 10,

    spaces
});


const createLayout = floors => ({

    schemaVersion: "1.0",

    unit: "ft",

    floors,

    designNotes: [],

    assumptions: []
});


// Construct a mock successful geometry report.
//
// These tests isolate quality analysis from
// the existing geometric validation service.

const createValidationReport = (

    generatedLayout,

    buildableArea = 1200

) => {

    const floorAnalysis = [];

    const spaceAnalysis = [];


    for (const floor of generatedLayout.floors) {

        let occupiedArea = 0;


        for (const space of floor.spaces) {

            const geometry =
                validatePolygonBoundary(
                    space.boundary
                );


            assert.equal(
                geometry.isValid,
                true,
                `Invalid fixture: ${space.id}`
            );


            occupiedArea += geometry.area;


            spaceAnalysis.push({

                id: space.id,

                name: space.name,

                spaceType: space.spaceType,

                floorIndex: floor.floorIndex,

                area: geometry.area,

                isInsideBuildableRegion: true,

                isValid: true
            });
        }


        floorAnalysis.push({

            floorIndex: floor.floorIndex,

            name: floor.name,

            spaceCount: floor.spaces.length,

            buildableArea,

            totalSpaceArea: occupiedArea,

            occupiedArea,

            remainingArea:
                buildableArea - occupiedArea,

            utilizationPercentage:

                occupiedArea /
                buildableArea * 100
        });
    }


    return {

        isValid: true,

        status: "valid",

        errors: [],

        warnings: [],

        floorAnalysis,

        spaceAnalysis,

        requirementAnalysis: []
    };
};


const analyze = (

    generatedLayout,

    customOptions = {},

    buildableArea = 1200

) => {

    return analyzeLayoutQuality({

        generatedLayout,

        validationReport:

            createValidationReport(

                generatedLayout,

                buildableArea
            ),

        customOptions
    });
};


const approximatelyEqual = (

    actual,

    expected,

    tolerance = 0.0001

) => {

    assert.ok(

        Math.abs(actual - expected)
            <= tolerance,

        `Expected ${expected}, received ${actual}`
    );
};


// Create a simple 1000 sq ft floor with
// a configurable circulation percentage.

const createCirculationLayout = percentage => {

    const hallwayWidth = (50 * percentage) / 100;


    const spaces = [

        createSpace(

            "living_1",

            "living room",

            "Living Room",

            0,

            0,

            50 - hallwayWidth,

            20
        )
    ];


    if (percentage > 0) {

        spaces.push(

            createSpace(

                "hall_1",

                "corridor",

                "Hallway",

                50 - hallwayWidth,

                0,

                hallwayWidth,

                20
            )
        );
    }


    return createLayout([

        createFloor(spaces)
    ]);
};


// ==========================================
// PREVIOUS REAL AI GENERATED LAYOUTS
// ==========================================

// Original rectangular single-floor result.

const createOriginalSingleFloorLayout = () => {

    return createLayout([

        createFloor([

            createSpace(
                "living_1", "living room",
                "Living Room", 3, 5, 14, 13
            ),

            createSpace(
                "kitchen_1", "kitchen",
                "Kitchen", 17, 5, 10, 13
            ),

            createSpace(
                "bath_1", "bathroom",
                "Bathroom 1", 3, 18, 8, 6
            ),

            createSpace(
                "hall_1", "corridor",
                "Hallway", 11, 18, 8, 6
            ),

            createSpace(
                "bath_2", "bathroom",
                "Bathroom 2", 19, 18, 8, 6
            ),

            createSpace(
                "bed_1", "bedroom",
                "Master Bedroom", 3, 24, 12, 14
            ),

            createSpace(
                "bed_2", "bedroom",
                "Bedroom 2", 15, 24, 12, 14
            )
        ])
    ]);
};


// Optimized rectangular single-floor result.

const createOptimizedSingleFloorLayout = () => {

    return createLayout([

        createFloor([

            createSpace(
                "living_1", "living room",
                "Living Room", 3, 5, 14, 14
            ),

            createSpace(
                "kitchen_1", "kitchen",
                "Kitchen", 17, 5, 10, 10
            ),

            createSpace(
                "bath_1", "bathroom",
                "Bathroom 1", 17, 15, 10, 4
            ),

            createSpace(
                "hall_1", "corridor",
                "Hallway", 3, 19, 16, 8
            ),

            createSpace(
                "bath_2", "bathroom",
                "Bathroom 2", 19, 19, 8, 8
            ),

            createSpace(
                "bed_1", "bedroom",
                "Master Bedroom", 3, 27, 12, 20
            ),

            createSpace(
                "bed_2", "bedroom",
                "Bedroom 2", 15, 27, 12, 20
            )
        ])
    ]);
};


// Actual irregular L-shaped generation result.

const createIrregularLayout = () => {

    return createLayout([

        createFloor([

            createSpace(
                "bed_1", "bedroom",
                "Master Bedroom", 3, 5, 9, 14
            ),

            createSpace(
                "living_1", "living room",
                "Living Room", 12, 5, 13, 14
            ),

            createSpace(
                "kitchen_1", "kitchen",
                "Kitchen", 25, 5, 12, 9
            ),

            createSpace(
                "bath_1", "bathroom",
                "Bathroom 1", 25, 14, 12, 5
            ),

            {
                id: "corridor_1",

                spaceType: "corridor",

                name: "Central Hallway",

                boundary: [

                    { x: 3, y: 19 },

                    { x: 37, y: 19 },

                    { x: 37, y: 25 },

                    { x: 16, y: 25 },

                    { x: 16, y: 46 },

                    { x: 12, y: 46 },

                    { x: 12, y: 25 },

                    { x: 3, y: 25 }
                ],

                notes: ""
            },

            createSpace(
                "bath_2", "bathroom",
                "Bathroom 2", 3, 25, 9, 5
            ),

            createSpace(
                "bed_2", "bedroom",
                "Bedroom 2", 3, 30, 9, 16
            )
        ])
    ]);
};


// ==========================================
// 1. DEFAULT CONFIGURATION
// ==========================================

test("exports correct default quality options", () => {

    assert.equal(

        DEFAULT_QUALITY_OPTIONS
            .targetCirculationPercentage,

        10
    );


    assert.equal(

        DEFAULT_QUALITY_OPTIONS
            .maxCirculationPercentage,

        15
    );


    assert.equal(

        DEFAULT_QUALITY_OPTIONS
            .severeCirculationPercentage,

        20
    );


    assert.equal(

        DEFAULT_QUALITY_OPTIONS
            .maxRoomAspectRatio,

        2.5
    );


    assert.equal(

        Object.isFrozen(
            DEFAULT_QUALITY_OPTIONS
        ),

        true
    );
});


// ==========================================
// 2. EFFICIENT CIRCULATION
// ==========================================

test("accepts efficient circulation within target", () => {

    const result = analyze(

        createCirculationLayout(8)
    );


    assert.equal(result.isSuccessful, true);

    assert.equal(result.status, "evaluated");

    assert.equal(result.qualityScore, 100);

    assert.equal(result.warnings.length, 0);


    assert.equal(

        result.floorAnalysis[0]
            .circulationStatus,

        "within_target"
    );


    approximatelyEqual(

        result.summary
            .horizontalCirculationPercentage,

        8
    );
});


// ==========================================
// 3. ACCEPTABLE CIRCULATION
// ==========================================

test("accepts circulation between target and warning threshold", () => {

    const result = analyze(

        createCirculationLayout(12)
    );


    assert.equal(result.isSuccessful, true);

    assert.equal(result.warnings.length, 0);

    assert.equal(result.qualityScore, 96);


    assert.equal(

        result.floorAnalysis[0]
            .circulationStatus,

        "acceptable"
    );
});


// ==========================================
// 4. EXCESSIVE CIRCULATION WARNING
// ==========================================

test("warns when circulation exceeds 15 percent", () => {

    const result = analyze(

        createCirculationLayout(18)
    );


    assert.equal(result.isSuccessful, true);

    assert.equal(result.qualityScore, 84);


    assert.equal(

        result.status,

        "evaluated_with_warnings"
    );


    assert.equal(

        result.floorAnalysis[0]
            .circulationStatus,

        "needs_improvement"
    );


    assert.ok(

        result.warnings.some(

            warning =>

                warning.code ===
                    "EXCESSIVE_HORIZONTAL_CIRCULATION"

                &&

                warning.severity === "warning"
        )
    );
});


// ==========================================
// 5. SEVERE CIRCULATION INEFFICIENCY
// ==========================================

test("flags severe circulation inefficiency", () => {

    const result = analyze(

        createCirculationLayout(35)
    );


    assert.equal(result.isSuccessful, true);

    assert.equal(result.qualityScore, 60);

    assert.equal(result.status, "needs_improvement");


    assert.equal(

        result.floorAnalysis[0]
            .circulationStatus,

        "excessive"
    );


    assert.ok(

        result.warnings.some(

            warning =>

                warning.severity === "high"
        )
    );


    assert.equal(

        result.floorAnalysis[0]
            .theoreticalAreaSavings,

        250
    );
});


// ==========================================
// 6. ORIGINAL SINGLE-FLOOR FIXTURE
// ==========================================

test("evaluates original single-floor AI layout", () => {

    const result = analyze(

        createOriginalSingleFloorLayout(),

        {},

        1008
    );


    assert.equal(result.isSuccessful, true);

    assert.equal(result.qualityScore, 100);


    assert.equal(

        result.summary.totalOccupiedArea,

        792
    );


    assert.equal(

        result.summary
            .totalHorizontalCirculationArea,

        48
    );


    approximatelyEqual(

        result.summary
            .horizontalCirculationPercentage,

        48 / 792 * 100
    );
});


// ==========================================
// 7. OPTIMIZED SINGLE-FLOOR FIXTURE
// ==========================================

test("evaluates optimized single-floor AI layout", () => {

    const result = analyze(

        createOptimizedSingleFloorLayout(),

        {},

        1008
    );


    assert.equal(result.isSuccessful, true);


    assert.equal(

        result.summary.totalOccupiedArea,

        1008
    );


    assert.equal(

        result.summary
            .totalHorizontalCirculationArea,

        128
    );


    approximatelyEqual(

        result.summary
            .horizontalCirculationPercentage,

        128 / 1008 * 100
    );


    approximatelyEqual(

        result.qualityScore,

        94.6031746
    );
});


// ==========================================
// 8. ACTUAL IRREGULAR PLOT FIXTURE
// ==========================================

test("detects excessive hallway in actual irregular AI layout", () => {

    const result = analyze(

        createIrregularLayout(),

        {},

        1029.9257336331968
    );


    assert.equal(result.isSuccessful, true);

    assert.equal(result.qualityScore, 60);

    assert.equal(result.status, "needs_improvement");


    assert.equal(

        result.qualityGrade,

        "needs_improvement"
    );


    assert.equal(

        result.summary.totalOccupiedArea,

        953
    );


    assert.equal(

        result.summary
            .totalHorizontalCirculationArea,

        288
    );


    assert.equal(

        result.summary.totalOtherSpaceArea,

        665
    );


    approximatelyEqual(

        result.summary
            .horizontalCirculationPercentage,

        288 / 953 * 100
    );


    approximatelyEqual(

        result.floorAnalysis[0]
            .theoreticalAreaSavings,

        192.7
    );


    assert.equal(

        result.summary
            .totalRoomProportionIssues,

        0
    );


    assert.equal(

        result.summary
            .totalClassificationIssues,

        0
    );
});


// ==========================================
// 9. SEPARATE STAIRCASE CLASSIFICATION
// ==========================================

test("does not count staircases as horizontal circulation", () => {

    const layout = createLayout([

        createFloor([

            createSpace(
                "living_1", "living room",
                "Living Room", 0, 0, 20, 20
            ),

            createSpace(
                "stairs_1", "staircase",
                "Staircase", 20, 0, 10, 10
            ),

            createSpace(
                "hall_1", "corridor",
                "Hallway", 20, 10, 10, 5
            )
        ])
    ]);


    const result = analyze(layout);


    assert.equal(result.isSuccessful, true);


    assert.equal(

        result.summary
            .totalHorizontalCirculationArea,

        50
    );


    assert.equal(

        result.summary
            .totalVerticalCirculationArea,

        100
    );


    assert.equal(

        result.qualityScore,

        100
    );
});


// ==========================================
// 10. POSSIBLE MISCLASSIFICATION
// ==========================================

test("detects lounge incorrectly declared as corridor", () => {

    const layout = createLayout([

        createFloor([

            createSpace(
                "living_1", "living room",
                "Living Room", 0, 0, 20, 20
            ),

            createSpace(
                "lounge_1", "corridor",
                "Family Lounge", 20, 0, 10, 10
            )
        ])
    ]);


    const result = analyze(layout);


    assert.equal(result.isSuccessful, true);


    assert.equal(

        result.summary.totalClassificationIssues,

        1
    );


    assert.ok(

        result.warnings.some(

            warning =>

                warning.code ===
                    "POSSIBLE_SPACE_MISCLASSIFICATION"
        )
    );


    assert.equal(

        result.floorAnalysis[0]
            .penalties.classification,

        5
    );
});


// ==========================================
// 11. POOR RECTANGULAR ROOM PROPORTIONS
// ==========================================

test("detects excessively long rectangular bedroom", () => {

    const layout = createLayout([

        createFloor([

            createSpace(
                "bed_1", "bedroom",
                "Bedroom", 0, 0, 5, 30
            )
        ])
    ]);


    const result = analyze(layout);


    assert.equal(result.isSuccessful, true);


    assert.equal(

        result.spaceAnalysis[0]
            .dimensions.aspectRatio,

        6
    );


    assert.equal(

        result.summary
            .totalRoomProportionIssues,

        1
    );


    assert.equal(result.qualityScore, 95);


    assert.ok(

        result.warnings.some(

            warning =>

                warning.code ===
                    "POOR_ROOM_PROPORTIONS"
        )
    );
});


// ==========================================
// 12. IRREGULAR ROOM PROPORTIONS
// ==========================================

test("does not apply rectangular aspect ratio to irregular rooms", () => {

    const layout = createLayout([

        createFloor([

            {
                id: "living_1",

                spaceType: "living room",

                name: "Irregular Living Room",

                boundary: [

                    { x: 0, y: 0 },

                    { x: 20, y: 0 },

                    { x: 20, y: 10 },

                    { x: 10, y: 10 },

                    { x: 10, y: 20 },

                    { x: 0, y: 20 }
                ],

                notes: ""
            }
        ])
    ]);


    const result = analyze(layout);


    assert.equal(result.isSuccessful, true);


    assert.equal(

        result.spaceAnalysis[0]
            .dimensions.isAxisAlignedRectangle,

        false
    );


    assert.equal(

        result.spaceAnalysis[0]
            .dimensions.aspectRatio,

        null
    );


    assert.equal(

        result.spaceAnalysis[0]
            .proportionCheckPerformed,

        false
    );


    assert.equal(

        result.summary
            .totalRoomProportionIssues,

        0
    );
});


// ==========================================
// 13. ROTATED ROOM PROPORTIONS
// ==========================================

test("does not misinterpret rotated rectangle dimensions", () => {

    const layout = createLayout([

        createFloor([

            {
                id: "bed_1",

                spaceType: "bedroom",

                name: "Rotated Bedroom",

                boundary: [

                    { x: 10, y: 0 },

                    { x: 20, y: 10 },

                    { x: 10, y: 20 },

                    { x: 0, y: 10 }
                ],

                notes: ""
            }
        ])
    ]);


    const result = analyze(layout);


    assert.equal(result.isSuccessful, true);


    assert.equal(

        result.spaceAnalysis[0]
            .dimensions.aspectRatio,

        null
    );


    assert.equal(

        result.spaceAnalysis[0]
            .proportionCheckPerformed,

        false
    );
});


// ==========================================
// 14. MULTIPLE-FLOOR ANALYSIS
// ==========================================

test("evaluates each floor independently", () => {

    const layout = createLayout([

        createFloor([

            createSpace(
                "living_1", "living room",
                "Living Room", 0, 0, 20, 20
            ),

            createSpace(
                "hall_1", "corridor",
                "Hallway", 20, 0, 5, 10
            )

        ], 0),

        createFloor([

            createSpace(
                "bed_1", "bedroom",
                "Bedroom", 0, 0, 15, 20
            ),

            createSpace(
                "hall_2", "corridor",
                "Hallway", 15, 0, 10, 20
            )

        ], 1)
    ]);


    const result = analyze(layout);


    assert.equal(result.isSuccessful, true);

    assert.equal(result.summary.totalFloors, 2);

    assert.equal(result.floorAnalysis.length, 2);


    assert.equal(

        result.floorAnalysis[0]
            .circulationStatus,

        "acceptable"
    );


    assert.equal(

        result.floorAnalysis[1]
            .circulationStatus,

        "excessive"
    );


    assert.equal(

        result.summary
            .totalHorizontalCirculationArea,

        250
    );
});


// ==========================================
// 15. AREA-WEIGHTED QUALITY SCORE
// ==========================================

test("weights floor quality scores by occupied area", () => {

    const layout = createLayout([

        createFloor([

            createSpace(
                "living_1", "living room",
                "Living Room", 0, 0, 20, 20
            )

        ], 0),

        createFloor([

            createSpace(
                "bed_1", "bedroom",
                "Bedroom", 0, 0, 20, 20
            ),

            createSpace(
                "hall_1", "corridor",
                "Hallway", 20, 0, 20, 20
            )

        ], 1)
    ]);


    const result = analyze(layout);


    assert.equal(result.isSuccessful, true);


    assert.equal(

        result.floorAnalysis[0].qualityScore,

        100
    );


    assert.equal(

        result.floorAnalysis[1].qualityScore,

        60
    );


    approximatelyEqual(

        result.qualityScore,

        (100 * 400 + 60 * 800) / 1200
    );
});


// ==========================================
// 16. CUSTOM QUALITY THRESHOLDS
// ==========================================

test("supports configurable circulation thresholds", () => {

    const result = analyze(

        createCirculationLayout(18),

        {
            targetCirculationPercentage: 20,

            maxCirculationPercentage: 25,

            severeCirculationPercentage: 30
        }
    );


    assert.equal(result.isSuccessful, true);

    assert.equal(result.qualityScore, 100);

    assert.equal(result.warnings.length, 0);
});


// ==========================================
// 17. INVALID QUALITY CONFIGURATION
// ==========================================

test("rejects invalid quality thresholds", () => {

    const result = analyze(

        createCirculationLayout(10),

        {
            targetCirculationPercentage: 30,

            maxCirculationPercentage: 15
        }
    );


    assert.equal(result.isSuccessful, false);

    assert.equal(result.status, "not_evaluated");

    assert.equal(result.qualityScore, null);

    assert.ok(result.errors.length > 0);
});


// ==========================================
// 18. MISSING GENERATED LAYOUT
// ==========================================

test("rejects missing generated layout", () => {

    const result = analyzeLayoutQuality();


    assert.equal(result.isSuccessful, false);

    assert.equal(result.qualityScore, null);

    assert.ok(result.errors.length > 0);
});


// ==========================================
// 19. FAILED GEOMETRIC VALIDATION
// ==========================================

test("does not evaluate geometrically invalid layouts", () => {

    const generatedLayout =
        createCirculationLayout(10);


    const validationReport =
        createValidationReport(generatedLayout);


    validationReport.isValid = false;


    const result = analyzeLayoutQuality({

        generatedLayout,

        validationReport
    });


    assert.equal(result.isSuccessful, false);

    assert.equal(result.status, "not_evaluated");

    assert.equal(result.qualityScore, null);
});


// ==========================================
// 20. MISSING FLOOR VALIDATION DATA
// ==========================================

test("rejects missing floor validation data", () => {

    const generatedLayout =
        createCirculationLayout(10);


    const validationReport =
        createValidationReport(generatedLayout);


    validationReport.floorAnalysis = [];


    const result = analyzeLayoutQuality({

        generatedLayout,

        validationReport
    });


    assert.equal(result.isSuccessful, false);

    assert.ok(result.errors.length > 0);
});


// ==========================================
// 21. MISSING SPACE VALIDATION DATA
// ==========================================

test("rejects missing space validation data", () => {

    const generatedLayout =
        createCirculationLayout(10);


    const validationReport =
        createValidationReport(generatedLayout);


    validationReport.spaceAnalysis = [];


    const result = analyzeLayoutQuality({

        generatedLayout,

        validationReport
    });


    assert.equal(result.isSuccessful, false);

    assert.ok(result.errors.length > 0);
});


// ==========================================
// 22. INPUT MUTATION PREVENTION
// ==========================================

test("does not mutate original layout or validation report", () => {

    const generatedLayout =
        createIrregularLayout();


    const validationReport =
        createValidationReport(

            generatedLayout,

            1029.9257336331968
        );


    const originalLayout =
        structuredClone(generatedLayout);


    const originalReport =
        structuredClone(validationReport);


    const result = analyzeLayoutQuality({

        generatedLayout,

        validationReport
    });


    assert.equal(result.isSuccessful, true);


    assert.deepEqual(

        generatedLayout,

        originalLayout
    );


    assert.deepEqual(

        validationReport,

        originalReport
    );
});