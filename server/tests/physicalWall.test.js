import test from "node:test";

import assert from "node:assert/strict";

import {
    DEFAULT_PHYSICAL_WALL_OPTIONS,
    generatePhysicalWalls
} from "../services/physicalWallService.js";

import {
    generateWalls
} from "../services/wallGenerationService.js";

import {
    validateGeneratedLayout
} from "../services/layoutValidationService.js";


// ==========================================
// TEST CONSTANTS
// ==========================================

const EPSILON = 0.000001;

const mockValidationReport = {
    isValid: true,
    status: "valid",
    errors: [],
    warnings: []
};


// ==========================================
// GEOMETRY HELPERS
// ==========================================

const point = (x, y) => ({ x, y });


const rectangle = (x, y, width, height) => [

    point(x, y),

    point(x + width, y),

    point(x + width, y + height),

    point(x, y + height)
];


const createSpace = (
    id,
    boundary,
    spaceType = "bedroom"
) => ({

    id,

    name: id,

    spaceType,

    boundary,

    notes: ""
});


const createFloor = (
    spaces,
    floorIndex = 0,
    floorHeight = 10
) => ({

    floorIndex,

    name: `Floor ${floorIndex}`,

    floorHeight,

    spaces
});


const createLayout = (
    spaces,
    unit = "ft",
    floorHeight = 10
) => ({

    schemaVersion: "1.0",

    unit,

    floors: [
        createFloor(spaces, 0, floorHeight)
    ],

    designNotes: [],

    assumptions: []
});


// ==========================================
// BLUEPRINT FIXTURE
// ==========================================

const createBlueprint = (unit = "ft") => ({

    buildingType: "residential",

    plot: {

        boundary: rectangle(0, 0, 40, 40),

        unit,

        roadEdgeIndex: 0
    },

    setbacks: [

        { edgeIndex: 0, distance: 3 },

        { edgeIndex: 1, distance: 3 },

        { edgeIndex: 2, distance: 3 },

        { edgeIndex: 3, distance: 3 }
    ],

    geometry: {

        plotArea: 1600,

        buildableArea: 1156,

        setbackArea: 444,

        buildablePercentage: 72.25,

        buildableRegions: [

            {

                boundary: rectangle(3, 3, 34, 34),

                holes: [],

                area: 1156
            }
        ]
    },

    feasibilityReport: {

        isValid: true,

        isFeasible: true,

        status: "feasible"
    },

    requirements: {

        floors: 1,

        totalOccupancy: 4,

        spaces: [

            {

                spaceType: "bedroom",

                quantity: 2,

                capacity: 2,

                minimumArea: 100,

                preferredFloor: 0,

                notes: ""
            }
        ]
    }
});


// ==========================================
// LAYOUT FIXTURES
// ==========================================

const createSingleRoomLayout = () =>

    createLayout([

        createSpace(

            "room-1",

            rectangle(5, 5, 10, 10)
        )
    ]);


const createAdjacentRoomLayout = () =>

    createLayout([

        createSpace(

            "room-1",

            rectangle(5, 5, 10, 10)
        ),

        createSpace(

            "room-2",

            rectangle(15, 5, 10, 10)
        )
    ]);


const createFourRoomLayout = () =>

    createLayout([

        createSpace(

            "room-1",

            rectangle(5, 5, 10, 10)
        ),

        createSpace(

            "room-2",

            rectangle(15, 5, 10, 10)
        ),

        createSpace(

            "room-3",

            rectangle(5, 15, 10, 10)
        ),

        createSpace(

            "room-4",

            rectangle(15, 15, 10, 10)
        )
    ]);


// ==========================================
// ASSERTION HELPERS
// ==========================================

const approximatelyEqual = (
    actual,
    expected,
    tolerance = EPSILON
) => {

    assert.ok(

        Number.isFinite(actual),

        `Expected finite number, received ${actual}`
    );

    assert.ok(

        Math.abs(actual - expected) <= tolerance,

        `Expected ${expected}, received ${actual}`
    );
};


const assertSuccessful = result => {

    assert.equal(

        result.isSuccessful,

        true,

        JSON.stringify(result.errors)
    );

    assert.deepEqual(result.errors, []);

    assert.ok(result.summary);
};


const assertFailed = result => {

    assert.equal(result.isSuccessful, false);

    assert.equal(

        result.status,

        "physical_wall_generation_failed"
    );

    assert.ok(result.errors.length > 0);

    assert.deepEqual(result.floors, []);

    assert.equal(result.summary, null);

    assert.equal(result.isComplete, false);

    assert.equal(

        result.isReadyForMaterialEstimation,

        false
    );
};


const extractWalls = (
    generatedLayout,
    validationReport = mockValidationReport
) => {

    const report = generateWalls({

        generatedLayout,

        validationReport
    });

    assert.equal(

        report.isSuccessful,

        true,

        JSON.stringify(report.errors)
    );

    return report;
};


const generate = (
    generatedLayout,
    customOptions = {},
    blueprint = createBlueprint(generatedLayout.unit)
) => {

    const wallGenerationReport =

        extractWalls(generatedLayout);

    return generatePhysicalWalls({

        blueprint,

        wallGenerationReport,

        customOptions
    });
};


const getWalls = result =>

    result.floors.flatMap(

        floor => floor.walls
    );


const getInteriorWalls = result =>

    getWalls(result).filter(

        wall => wall.wallType === "interior"
    );


const getExteriorWalls = result =>

    getWalls(result).filter(

        wall => wall.wallType === "exterior"
    );


const getUnresolvedWalls = result =>

    getWalls(result).filter(

        wall => wall.wallType === "unresolved"
    );


const createInput = () => ({

    blueprint: createBlueprint(),

    wallGenerationReport:

        extractWalls(createAdjacentRoomLayout())
});


const exteriorOptions = {

    unsharedWallPolicy: "assume_exterior"
};


// ==========================================
// SECTION 1
// INPUT AND CONFIGURATION VALIDATION
// ==========================================


// TEST 1

test("1. Exposes immutable default physical wall options", () => {

    assert.equal(

        Object.isFrozen(DEFAULT_PHYSICAL_WALL_OPTIONS),

        true
    );

    assert.equal(

        DEFAULT_PHYSICAL_WALL_OPTIONS.exteriorThicknessInches,

        9
    );

    assert.equal(

        DEFAULT_PHYSICAL_WALL_OPTIONS.interiorThicknessInches,

        4.5
    );

    assert.equal(

        DEFAULT_PHYSICAL_WALL_OPTIONS.tolerance,

        EPSILON
    );

    assert.equal(

        DEFAULT_PHYSICAL_WALL_OPTIONS.unsharedWallPolicy,

        "unresolved"
    );
});


// TEST 2

test("2. Rejects missing or invalid service input", () => {

    for (const input of [

        undefined,

        null,

        [],

        "invalid",

        123

    ]) {

        assertFailed(generatePhysicalWalls(input));
    }
});


// TEST 3

test("3. Rejects missing wall generation report", () => {

    const result = generatePhysicalWalls({

        blueprint: createBlueprint()
    });

    assertFailed(result);
});


// TEST 4

test("4. Rejects unsuccessful wall generation reports", () => {

    const input = createInput();

    input.wallGenerationReport.isSuccessful = false;

    assertFailed(generatePhysicalWalls(input));
});


// TEST 5

test("5. Rejects unsupported measurement units", () => {

    const input = createInput();

    input.wallGenerationReport.unit = "cm";

    assertFailed(generatePhysicalWalls(input));
});


// TEST 6

test("6. Rejects inconsistent blueprint and wall units", () => {

    const input = createInput();

    input.blueprint.plot.unit = "m";

    assertFailed(generatePhysicalWalls(input));
});


// TEST 7

test("7. Rejects missing buildable geometry", () => {

    const input = createInput();

    input.blueprint.geometry = null;

    assertFailed(generatePhysicalWalls(input));
});


// TEST 8

test("8. Rejects empty floor and wall collections", () => {

    const inputWithoutFloors = createInput();

    inputWithoutFloors.wallGenerationReport.floors = [];

    assertFailed(

        generatePhysicalWalls(inputWithoutFloors)
    );


    const inputWithoutWalls = createInput();

    inputWithoutWalls.wallGenerationReport

        .floors[0].walls = [];

    assertFailed(

        generatePhysicalWalls(inputWithoutWalls)
    );
});


// TEST 9

test("9. Rejects invalid wall thickness configuration", () => {

    for (const value of [

        0,

        -1,

        Infinity,

        NaN,

        "9",

        null

    ]) {

        assertFailed(

            generate(

                createAdjacentRoomLayout(),

                { exteriorThicknessInches: value }
            )
        );

        assertFailed(

            generate(

                createAdjacentRoomLayout(),

                { interiorThicknessInches: value }
            )
        );
    }
});


// TEST 10

test("10. Rejects invalid tolerance and wall policies", () => {

    for (const tolerance of [

        0,

        -1,

        Infinity,

        NaN,

        "0.001"

    ]) {

        assertFailed(

            generate(

                createAdjacentRoomLayout(),

                { tolerance }
            )
        );
    }


    assertFailed(

        generate(

            createAdjacentRoomLayout(),

            { unsharedWallPolicy: "unknown" }
        )
    );


    assertFailed(

        generate(

            createAdjacentRoomLayout(),

            null
        )
    );
});


// TEST 11

test("11. Rejects duplicate floor and wall IDs", () => {

    const duplicateFloorInput = createInput();

    const report = duplicateFloorInput.wallGenerationReport;

    report.floors.push(

        structuredClone(report.floors[0])
    );

    assertFailed(

        generatePhysicalWalls(duplicateFloorInput)
    );


    const duplicateWallInput = createInput();

    const walls = duplicateWallInput

        .wallGenerationReport.floors[0].walls;

    walls.push(structuredClone(walls[0]));

    assertFailed(

        generatePhysicalWalls(duplicateWallInput)
    );
});


// TEST 12

test("12. Rejects inconsistent wall geometry and existing openings", () => {

    const mutations = [

        wall => {

            wall.length += 5;
        },

        wall => {

            wall.height = 0;
        },

        wall => {

            wall.start.x = Infinity;
        },

        wall => {

            wall.floorIndex = 99;
        },

        wall => {

            wall.spaceIds = [];
        },

        wall => {

            wall.classification = "invalid";
        },

        wall => {

            wall.openings = [

                { id: "door-1" }
            ];
        },

        wall => {

            wall.end = structuredClone(wall.start);
        }
    ];


    for (const mutate of mutations) {

        const input = createInput();

        mutate(

            input.wallGenerationReport.floors[0].walls[0]
        );

        assertFailed(generatePhysicalWalls(input));
    }
});


// ==========================================
// SECTION 2
// WALL CLASSIFICATION
// ==========================================


// TEST 13

test("13. Classifies shared walls as interior walls", () => {

    const result = generate(

        createAdjacentRoomLayout()
    );

    assertSuccessful(result);

    const interiorWalls = getInteriorWalls(result);

    assert.equal(interiorWalls.length, 1);

    assert.equal(

        interiorWalls[0].classificationSource,

        "shared_boundary"
    );

    assert.equal(interiorWalls[0].isAssumed, false);

    assert.equal(result.summary.totalInteriorWalls, 1);
});


// TEST 14

test("14. Leaves unshared walls unresolved by default", () => {

    const result = generate(

        createSingleRoomLayout()
    );

    assertSuccessful(result);

    assert.equal(

        result.status,

        "partially_generated"
    );

    assert.equal(result.isComplete, false);

    assert.equal(result.summary.totalUnresolvedWalls, 4);

    assert.equal(result.summary.totalPhysicalWalls, 0);

    assert.equal(result.summary.uniqueFootprintArea, 0);

    assert.equal(result.summary.uniqueWallVolume, 0);


    for (const wall of getUnresolvedWalls(result)) {

        assert.equal(wall.thickness, null);

        assert.equal(wall.boundary, null);

        assert.equal(wall.grossFootprintArea, null);

        assert.equal(wall.grossVolume, null);

        assert.equal(wall.isInsideBuildableRegion, null);
    }
});


// TEST 15

test("15. Supports explicit provisional exterior classification", () => {

    const result = generate(

        createSingleRoomLayout(),

        exteriorOptions
    );

    assertSuccessful(result);

    assert.equal(

        result.status,

        "generated_with_warnings"
    );

    assert.equal(result.isComplete, true);

    assert.equal(result.summary.totalExteriorWalls, 4);

    assert.equal(result.summary.totalAssumedWalls, 4);

    assert.equal(result.summary.totalUnresolvedWalls, 0);


    for (const wall of getExteriorWalls(result)) {

        assert.equal(wall.isAssumed, true);

        assert.equal(

            wall.classificationSource,

            "exterior_assumption"
        );
    }
});


// TEST 16

test("16. Leaves ambiguous walls unresolved even with exterior assumptions", () => {

    // Deliberately overlapping rooms.
    // This fixture bypasses actual layout validation
    // to test defensive wall classification.

    const layout = createLayout([

        createSpace(

            "room-1",

            rectangle(5, 5, 10, 10)
        ),

        createSpace(

            "room-2",

            rectangle(5, 5, 10, 10)
        ),

        createSpace(

            "room-3",

            rectangle(5, 5, 10, 10)
        )
    ]);


    const result = generate(

        layout,

        exteriorOptions
    );

    assertSuccessful(result);

    assert.equal(result.summary.totalUnresolvedWalls, 4);

    assert.equal(result.summary.totalExteriorWalls, 0);

    assert.equal(result.summary.totalPhysicalWalls, 0);


    for (const wall of getWalls(result)) {

        assert.equal(

            wall.classificationSource,

            "ambiguous_boundary"
        );

        assert.equal(wall.thickness, null);
    }
});


// TEST 17

test("17. Preserves interior and exterior classifications in mixed layouts", () => {

    const result = generate(

        createAdjacentRoomLayout(),

        exteriorOptions
    );

    assertSuccessful(result);

    assert.equal(result.summary.totalWalls, 7);

    assert.equal(result.summary.totalInteriorWalls, 1);

    assert.equal(result.summary.totalExteriorWalls, 6);

    assert.equal(result.summary.totalPhysicalWalls, 7);

    assert.equal(result.summary.totalAssumedWalls, 6);

    assert.equal(result.summary.totalUnresolvedWalls, 0);
});


// TEST 18

test("18. Produces warnings for unresolved and assumed walls", () => {

    const unresolvedResult = generate(

        createAdjacentRoomLayout()
    );

    const assumedResult = generate(

        createAdjacentRoomLayout(),

        exteriorOptions
    );

    assertSuccessful(unresolvedResult);

    assertSuccessful(assumedResult);


    assert.equal(

        unresolvedResult.warnings.filter(

            warning =>

                warning.code === "UNRESOLVED_WALL_TYPE"

        ).length,

        6
    );


    assert.equal(

        assumedResult.warnings.filter(

            warning =>

                warning.code === "ASSUMED_EXTERIOR_WALL"

        ).length,

        6
    );
});


// ==========================================
// SECTION 3
// THICKNESS AND UNIT CONVERSION
// ==========================================


// TEST 19

test("19. Converts exterior wall thickness to feet correctly", () => {

    const result = generate(

        createSingleRoomLayout(),

        exteriorOptions
    );

    assertSuccessful(result);


    for (const wall of getExteriorWalls(result)) {

        approximatelyEqual(wall.thickness, 0.75);
    }

    assert.equal(result.unit, "ft");

    assert.equal(result.areaUnit, "ft2");

    assert.equal(result.volumeUnit, "ft3");
});


// TEST 20

test("20. Converts interior wall thickness to feet correctly", () => {

    const result = generate(

        createAdjacentRoomLayout()
    );

    assertSuccessful(result);

    const wall = getInteriorWalls(result)[0];

    approximatelyEqual(wall.thickness, 0.375);
});


// TEST 21

test("21. Converts exterior wall thickness to metres correctly", () => {

    const layout = createLayout([

        createSpace(

            "room-1",

            rectangle(5, 5, 10, 10)
        )

    ], "m", 3);


    const result = generate(

        layout,

        exteriorOptions
    );

    assertSuccessful(result);


    for (const wall of getExteriorWalls(result)) {

        approximatelyEqual(wall.thickness, 0.2286);
    }

    assert.equal(result.unit, "m");

    assert.equal(result.areaUnit, "m2");

    assert.equal(result.volumeUnit, "m3");
});


// TEST 22

test("22. Converts interior wall thickness to metres correctly", () => {

    const layout = createAdjacentRoomLayout();

    layout.unit = "m";

    layout.floors[0].floorHeight = 3;


    const result = generate(layout);

    assertSuccessful(result);

    approximatelyEqual(

        getInteriorWalls(result)[0].thickness,

        0.1143
    );
});


// TEST 23

test("23. Supports custom exterior and interior thicknesses", () => {

    const result = generate(

        createAdjacentRoomLayout(),

        {

            exteriorThicknessInches: 12,

            interiorThicknessInches: 6,

            unsharedWallPolicy: "assume_exterior"
        }
    );

    assertSuccessful(result);


    for (const wall of getExteriorWalls(result)) {

        approximatelyEqual(wall.thickness, 1);
    }


    for (const wall of getInteriorWalls(result)) {

        approximatelyEqual(wall.thickness, 0.5);
    }
});


// TEST 24

test("24. Preserves default options after custom thickness generation", () => {

    const original = {

        ...DEFAULT_PHYSICAL_WALL_OPTIONS
    };


    const result = generate(

        createAdjacentRoomLayout(),

        {

            exteriorThicknessInches: 12,

            interiorThicknessInches: 6,

            unsharedWallPolicy: "assume_exterior"
        }
    );

    assertSuccessful(result);

    assert.deepEqual(

        DEFAULT_PHYSICAL_WALL_OPTIONS,

        original
    );

    assert.equal(

        result.options.exteriorThicknessInches,

        12
    );

    assert.equal(

        result.options.interiorThicknessInches,

        6
    );
});


// ==========================================
// SECTION 4
// PHYSICAL GEOMETRY AND VOLUME
// ==========================================


// TEST 25

test("25. Generates valid four-vertex wall footprints", () => {

    const result = generate(

        createSingleRoomLayout(),

        exteriorOptions
    );

    assertSuccessful(result);


    for (const wall of getWalls(result)) {

        assert.equal(wall.boundary.length, 4);


        for (const vertex of wall.boundary) {

            assert.ok(Number.isFinite(vertex.x));

            assert.ok(Number.isFinite(vertex.y));
        }


        const uniqueVertices = new Set(

            wall.boundary.map(

                vertex => `${vertex.x},${vertex.y}`
            )
        );

        assert.equal(uniqueVertices.size, 4);
    }
});


// TEST 26

test("26. Distributes thickness equally around the wall centreline", () => {

    const result = generate(

        createAdjacentRoomLayout()
    );

    assertSuccessful(result);

    const wall = getInteriorWalls(result)[0];


    const minimumX = Math.min(

        ...wall.boundary.map(vertex => vertex.x)
    );


    const maximumX = Math.max(

        ...wall.boundary.map(vertex => vertex.x)
    );


    approximatelyEqual(minimumX, 14.8125);

    approximatelyEqual(maximumX, 15.1875);

    approximatelyEqual(

        maximumX - minimumX,

        0.375
    );

    approximatelyEqual(

        (minimumX + maximumX) / 2,

        15
    );
});


// TEST 27

test("27. Calculates gross exterior wall footprint areas", () => {

    const result = generate(

        createSingleRoomLayout(),

        exteriorOptions
    );

    assertSuccessful(result);


    for (const wall of getExteriorWalls(result)) {

        approximatelyEqual(wall.length, 10);

        approximatelyEqual(

            wall.grossFootprintArea,

            7.5
        );
    }


    approximatelyEqual(

        result.summary.grossFootprintArea,

        30
    );
});


// TEST 28

test("28. Calculates gross interior wall volume correctly", () => {

    const result = generate(

        createAdjacentRoomLayout()
    );

    assertSuccessful(result);

    const wall = getInteriorWalls(result)[0];

    approximatelyEqual(wall.height, 10);

    approximatelyEqual(wall.grossFootprintArea, 3.75);

    approximatelyEqual(wall.grossVolume, 37.5);

    approximatelyEqual(

        result.summary.uniqueWallVolume,

        37.5
    );
});


// TEST 29

test("29. Generates physical geometry for diagonal walls", () => {

    const layout = createLayout([

        createSpace("triangle-room", [

            point(5, 5),

            point(15, 5),

            point(15, 15)
        ])
    ]);


    const result = generate(

        layout,

        exteriorOptions
    );

    assertSuccessful(result);


    const diagonalWall = getWalls(result).find(

        wall =>

            Math.abs(wall.start.x - wall.end.x) > EPSILON &&

            Math.abs(wall.start.y - wall.end.y) > EPSILON
    );


    assert.ok(diagonalWall);

    approximatelyEqual(

        diagonalWall.length,

        Math.sqrt(200)
    );

    approximatelyEqual(

        diagonalWall.grossFootprintArea,

        Math.sqrt(200) * 0.75
    );

    approximatelyEqual(

        diagonalWall.grossVolume,

        Math.sqrt(200) * 0.75 * 10
    );
});


// TEST 30

test("30. Preserves individual floor heights and volume calculations", () => {

    const layout = createSingleRoomLayout();

    layout.floors.push(

        createFloor(

            [

                createSpace(

                    "upper-room",

                    rectangle(5, 5, 10, 10)
                )
            ],

            1,

            12
        )
    );


    const blueprint = createBlueprint();

    blueprint.requirements.floors = 2;


    const result = generate(

        layout,

        exteriorOptions,

        blueprint
    );

    assertSuccessful(result);

    assert.equal(result.summary.totalFloors, 2);

    assert.equal(result.floors[0].floorHeight, 10);

    assert.equal(result.floors[1].floorHeight, 12);


    approximatelyEqual(

        result.floors[0].summary.grossWallVolume,

        300
    );

    approximatelyEqual(

        result.floors[1].summary.grossWallVolume,

        360
    );

    approximatelyEqual(

        result.summary.grossWallVolume,

        660
    );
});


// ==========================================
// SECTION 5
// BUILDABLE REGION PROTECTION
// ==========================================


// TEST 31

test("31. Confirms walls completely inside the buildable region", () => {

    const result = generate(

        createSingleRoomLayout(),

        exteriorOptions
    );

    assertSuccessful(result);

    assert.equal(

        result.summary.isInsideBuildableRegion,

        true
    );

    approximatelyEqual(

        result.summary.outsideBuildableArea,

        0
    );


    for (const wall of getWalls(result)) {

        assert.equal(

            wall.isInsideBuildableRegion,

            true
        );
    }
});


// TEST 32

test("32. Detects physical walls extending into setbacks", () => {

    const layout = createLayout([

        createSpace(

            "boundary-room",

            rectangle(3, 5, 10, 10)
        )
    ]);


    const result = generate(

        layout,

        exteriorOptions
    );

    assertSuccessful(result);

    assert.equal(

        result.status,

        "requires_geometry_correction"
    );

    assert.equal(

        result.summary.isInsideBuildableRegion,

        false
    );

    assert.ok(

        result.summary.outsideBuildableArea > 0
    );

    assert.ok(

        result.warnings.some(

            warning =>

                warning.code ===

                "WALL_OUTSIDE_BUILDABLE_REGION"
        )
    );

    assert.equal(

        result.isReadyForMaterialEstimation,

        false
    );
});


// TEST 33

test("33. Detects physical wall intrusion into buildable region holes", () => {

    const blueprint = createBlueprint();

    blueprint.geometry.buildableRegions[0].holes = [

        rectangle(15, 5, 5, 10)
    ];

    blueprint.geometry.buildableRegions[0].area = 1106;

    blueprint.geometry.buildableArea = 1106;

    blueprint.geometry.setbackArea = 494;

    blueprint.geometry.buildablePercentage = 69.125;


    const result = generate(

        createSingleRoomLayout(),

        exteriorOptions,

        blueprint
    );

    assertSuccessful(result);

    assert.equal(

        result.summary.isInsideBuildableRegion,

        false
    );

    assert.equal(

        result.status,

        "requires_geometry_correction"
    );

    approximatelyEqual(

        result.summary.outsideBuildableArea,

        3.75
    );
});


// TEST 34

test("34. Preserves original wall geometry instead of silently clipping setbacks", () => {

    const layout = createLayout([

        createSpace(

            "boundary-room",

            rectangle(3, 5, 10, 10)
        )
    ]);


    const result = generate(

        layout,

        exteriorOptions
    );

    assertSuccessful(result);


    const outsideWall = getWalls(result).find(

        wall =>

            wall.start.x === 3 &&

            wall.end.x === 3
    );


    assert.ok(outsideWall);

    assert.equal(

        outsideWall.isInsideBuildableRegion,

        false
    );

    approximatelyEqual(

        outsideWall.grossFootprintArea,

        7.5
    );

    approximatelyEqual(

        outsideWall.outsideBuildableArea,

        3.75
    );

    approximatelyEqual(

        Math.min(

            ...outsideWall.boundary.map(

                vertex => vertex.x
            )
        ),

        2.625
    );
});


// ==========================================
// SECTION 6
// WALL JUNCTION OVERLAP CALCULATIONS
// ==========================================


// TEST 35

test("35. Removes duplicate footprint area at rectangular wall corners", () => {

    const result = generate(

        createSingleRoomLayout(),

        exteriorOptions
    );

    assertSuccessful(result);


    // Four 10 ft walls with 0.75 ft thickness.
    //
    // Gross footprint:
    // 4 * 10 * 0.75 = 30
    //
    // Each corner overlap:
    // 0.375 * 0.375 = 0.140625
    //
    // Total overlap:
    // 4 * 0.140625 = 0.5625
    //
    // Unique footprint:
    // 30 - 0.5625 = 29.4375


    approximatelyEqual(

        result.summary.grossFootprintArea,

        30
    );

    approximatelyEqual(

        result.summary.junctionOverlapArea,

        0.5625
    );

    approximatelyEqual(

        result.summary.uniqueFootprintArea,

        29.4375
    );

    approximatelyEqual(

        result.summary.uniqueWallVolume,

        294.375
    );
});


// TEST 36

test("36. Removes overlap at a four-way interior wall junction", () => {

    const result = generate(

        createFourRoomLayout()
    );

    assertSuccessful(result);

    assert.equal(result.summary.totalInteriorWalls, 4);

    assert.equal(result.summary.totalPhysicalWalls, 4);


    // Four interior wall segments.
    // Each segment is 10 ft long.
    //
    // Gross footprint:
    // 4 * 10 * 0.375 = 15
    //
    // Central junction overlap:
    // 0.375 * 0.375 = 0.140625


    approximatelyEqual(

        result.summary.grossFootprintArea,

        15
    );

    approximatelyEqual(

        result.summary.junctionOverlapArea,

        0.140625
    );

    approximatelyEqual(

        result.summary.uniqueFootprintArea,

        14.859375
    );

    approximatelyEqual(

        result.summary.uniqueWallVolume,

        148.59375
    );
});


// TEST 37

test("37. Maintains consistent combined wall areas and volumes", () => {

    const result = generate(

        createFourRoomLayout(),

        exteriorOptions
    );

    assertSuccessful(result);

    const summary = result.summary;


    assert.ok(

        summary.grossFootprintArea >

        summary.uniqueFootprintArea
    );


    approximatelyEqual(

        summary.grossFootprintArea,

        summary.uniqueFootprintArea +

        summary.junctionOverlapArea
    );


    approximatelyEqual(

        summary.uniqueWallVolume,

        summary.uniqueFootprintArea * 10
    );


    const combinedRegionArea = result.floors[0]

        .combinedWallRegions.reduce(

            (total, region) => total + region.area,

            0
        );


    approximatelyEqual(

        combinedRegionArea,

        summary.uniqueFootprintArea
    );
});


// ==========================================
// SECTION 7
// INTEGRATION AND CONSISTENCY
// ==========================================


// TEST 38

test("38. Integrates real layout validation, wall extraction and physical wall generation", () => {

    const blueprint = createBlueprint();

    const generatedLayout = createAdjacentRoomLayout();


    const validationReport = validateGeneratedLayout({

        blueprint,

        generatedLayout
    });


    assert.equal(

        validationReport.isValid,

        true,

        JSON.stringify(validationReport.errors)
    );


    const wallGenerationReport = extractWalls(

        generatedLayout,

        validationReport
    );


    const result = generatePhysicalWalls({

        blueprint,

        wallGenerationReport,

        customOptions: exteriorOptions
    });


    assertSuccessful(result);

    assert.equal(result.summary.totalWalls, 7);

    assert.equal(result.summary.totalInteriorWalls, 1);

    assert.equal(result.summary.totalExteriorWalls, 6);

    assert.equal(result.summary.totalPhysicalWalls, 7);

    assert.equal(result.isComplete, true);

    assert.equal(

        result.summary.isInsideBuildableRegion,

        true
    );

    assert.equal(

        result.isReadyForMaterialEstimation,

        false
    );
});


// TEST 39

test("39. Preserves original inputs and produces deterministic results", () => {

    const input = createInput();

    input.customOptions = {

        ...exteriorOptions
    };


    const originalInput = structuredClone(input);


    const firstResult = generatePhysicalWalls(input);

    const secondResult = generatePhysicalWalls(input);


    assertSuccessful(firstResult);

    assertSuccessful(secondResult);


    assert.deepEqual(

        input,

        originalInput
    );


    assert.deepEqual(

        firstResult,

        secondResult
    );
});


// TEST 40

test("40. Prevents premature material estimation and preserves summary consistency", () => {

    const layout = createFourRoomLayout();


    const results = [

        generate(layout),

        generate(layout, exteriorOptions)
    ];


    for (const result of results) {

        assertSuccessful(result);

        const summary = result.summary;


        assert.equal(

            result.isReadyForMaterialEstimation,

            false
        );


        assert.equal(

            summary.totalWalls,

            summary.totalInteriorWalls +

            summary.totalExteriorWalls +

            summary.totalUnresolvedWalls
        );


        assert.equal(

            summary.totalPhysicalWalls,

            summary.totalInteriorWalls +

            summary.totalExteriorWalls
        );


        assert.equal(

            result.isComplete,

            summary.totalUnresolvedWalls === 0
        );


        approximatelyEqual(

            summary.grossFootprintArea,

            summary.uniqueFootprintArea +

            summary.junctionOverlapArea
        );


        const wallIds = getWalls(result).map(

            wall => wall.id
        );


        assert.equal(

            new Set(wallIds).size,

            wallIds.length
        );
    }
});