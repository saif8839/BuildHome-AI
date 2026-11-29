import test from "node:test";

import assert from "node:assert/strict";

import { performance } from "node:perf_hooks";

import {
    generateWalls,
    DEFAULT_WALL_OPTIONS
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

    unit = "ft"

) => ({

    schemaVersion: "1.0",

    unit,

    floors: [

        createFloor(spaces)
    ],

    designNotes: [],

    assumptions: []
});


const createAdjacentRooms = (

    gap = 0

) => createLayout([

    createSpace(

        "room-1",

        rectangle(0, 0, 10, 10)
    ),

    createSpace(

        "room-2",

        rectangle(10 + gap, 0, 10, 10)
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


const assertSuccessful = (result) => {

    assert.equal(

        result.isSuccessful,

        true,

        JSON.stringify(result.errors)
    );

    assert.deepEqual(result.errors, []);

    assert.ok(result.summary);
};


const assertFailed = (result) => {

    assert.equal(result.isSuccessful, false);

    assert.equal(

        result.status,

        "wall_generation_failed"
    );

    assert.ok(result.errors.length > 0);

    assert.deepEqual(result.floors, []);

    assert.equal(result.summary, null);
};


const generate = (

    generatedLayout,

    customOptions = {}

) => generateWalls({

    generatedLayout,

    validationReport: mockValidationReport,

    customOptions
});


const getWalls = (result) =>

    result.floors.flatMap(

        floor => floor.walls
    );


const getSharedWalls = (result) =>

    getWalls(result).filter(

        wall => wall.classification === "shared"
    );


// ==========================================
// SECTION 1
// GEOMETRIC TOLERANCE AND PRECISION
// ==========================================


// TEST 1

test("1. Recognizes nearly coincident walls within tolerance", () => {

    const gap = 0.00000025;

    const layout = createAdjacentRooms(gap);

    const result = generate(layout);

    assertSuccessful(result);

    assert.equal(result.summary.totalSharedWalls, 1);

    assert.equal(result.summary.totalWalls, 7);

    approximatelyEqual(

        result.summary.totalWallLength,

        70
    );
});


// TEST 2

test("2. Preserves separate walls outside geometric tolerance", () => {

    const gap = 0.000002;

    const layout = createAdjacentRooms(gap);

    const result = generate(layout);

    assertSuccessful(result);

    assert.equal(result.summary.totalSharedWalls, 0);

    assert.equal(result.summary.totalWalls, 8);

    approximatelyEqual(

        result.summary.totalWallLength,

        80
    );
});


// TEST 3

test("3. Supports configurable geometric tolerance", () => {

    const layout = createAdjacentRooms(0.0001);

    const defaultResult = generate(layout);

    const customResult = generate(

        layout,

        { tolerance: 0.001 }
    );

    assertSuccessful(defaultResult);

    assertSuccessful(customResult);

    assert.equal(

        defaultResult.summary.totalSharedWalls,

        0
    );

    assert.equal(

        customResult.summary.totalSharedWalls,

        1
    );

    assert.equal(

        customResult.options.tolerance,

        0.001
    );
});


// TEST 4

test("4. Rejects edges shorter than configured wall tolerance", () => {

    const layout = createLayout([

        createSpace("short-edge-room", [

            point(0, 0),

            point(0.001, 0),

            point(10, 0),

            point(10, 10),

            point(0, 10)
        ])
    ]);

    const result = generate(

        layout,

        { tolerance: 0.01 }
    );

    assertFailed(result);
});


// TEST 5

test("5. Does not modify default tolerance after custom generation", () => {

    const originalTolerance =

        DEFAULT_WALL_OPTIONS.tolerance;

    const layout = createAdjacentRooms();

    const result = generate(

        layout,

        { tolerance: 0.001 }
    );

    assertSuccessful(result);

    assert.equal(

        DEFAULT_WALL_OPTIONS.tolerance,

        originalTolerance
    );

    assert.equal(

        DEFAULT_WALL_OPTIONS.tolerance,

        EPSILON
    );
});


// ==========================================
// SECTION 2
// COMPLEX WALL BOUNDARIES
// ==========================================


// TEST 6

test("6. Handles subdivided collinear shared boundaries", () => {

    const layout = createLayout([

        createSpace(

            "room-1",

            rectangle(0, 0, 10, 10)
        ),

        createSpace("room-2", [

            point(10, 0),

            point(20, 0),

            point(20, 10),

            point(10, 10),

            point(10, 5)
        ])
    ]);

    const result = generate(layout);

    assertSuccessful(result);

    assert.equal(result.summary.totalSharedWalls, 2);

    assert.equal(result.summary.totalWalls, 8);

    approximatelyEqual(

        result.summary.totalSharedWallLength,

        10
    );

    approximatelyEqual(

        result.summary.totalWallLength,

        70
    );
});


// TEST 7

test("7. Handles four rooms meeting at one central junction", () => {

    const layout = createLayout([

        createSpace("room-1", rectangle(0, 0, 10, 10)),

        createSpace("room-2", rectangle(10, 0, 10, 10)),

        createSpace("room-3", rectangle(0, 10, 10, 10)),

        createSpace("room-4", rectangle(10, 10, 10, 10))
    ]);

    const result = generate(layout);

    assertSuccessful(result);

    assert.equal(result.summary.totalRawEdges, 16);

    assert.equal(result.summary.totalWalls, 12);

    assert.equal(result.summary.totalSharedWalls, 4);

    assert.equal(result.summary.totalUnsharedWalls, 8);

    approximatelyEqual(

        result.summary.totalWallLength,

        120
    );

    approximatelyEqual(

        result.summary.totalSharedWallLength,

        40
    );
});


// TEST 8

test("8. Handles three rooms sharing a long boundary", () => {

    const layout = createLayout([

        createSpace(

            "main-room",

            rectangle(0, 0, 30, 10)
        ),

        createSpace(

            "room-1",

            rectangle(0, 10, 10, 10)
        ),

        createSpace(

            "room-2",

            rectangle(10, 10, 10, 10)
        ),

        createSpace(

            "room-3",

            rectangle(20, 10, 10, 10)
        )
    ]);

    const result = generate(layout);

    assertSuccessful(result);

    assert.equal(result.summary.totalSharedWalls, 5);

    approximatelyEqual(

        result.summary.totalSharedWallLength,

        50
    );

    approximatelyEqual(

        result.summary.totalRawEdgeLength,

        200
    );

    approximatelyEqual(

        result.summary.totalWallLength,

        150
    );
});


// TEST 9

test("9. Splits a wall at a touching polygon vertex", () => {

    const layout = createLayout([

        createSpace(

            "rectangle-room",

            rectangle(0, 0, 10, 10)
        ),

        createSpace("triangle-room", [

            point(10, 5),

            point(15, 2),

            point(15, 8)
        ])
    ]);

    const result = generate(layout);

    assertSuccessful(result);

    assert.equal(result.summary.totalSharedWalls, 0);

    assert.equal(result.summary.totalWalls, 8);


    const verticalWalls = getWalls(result).filter(

        wall =>

            wall.start.x === 10 &&

            wall.end.x === 10
    );

    assert.equal(verticalWalls.length, 2);

    approximatelyEqual(

        verticalWalls.reduce(

            (total, wall) => total + wall.length,

            0
        ),

        10
    );
});


// TEST 10

test("10. Detects multiple shared boundaries around an L-shaped room", () => {

    const layout = createLayout([

        createSpace("l-shaped-room", [

            point(0, 0),

            point(20, 0),

            point(20, 10),

            point(10, 10),

            point(10, 20),

            point(0, 20)
        ]),

        createSpace(

            "corner-room",

            rectangle(10, 10, 10, 10)
        )
    ]);

    const result = generate(layout);

    assertSuccessful(result);

    assert.equal(result.summary.totalSharedWalls, 2);

    approximatelyEqual(

        result.summary.totalSharedWallLength,

        20
    );

    approximatelyEqual(

        result.summary.totalWallLength,

        100
    );
});


// ==========================================
// SECTION 3
// AMBIGUOUS WALL DETECTION
// ==========================================


// TEST 11

test("11. Reports ambiguous walls associated with three spaces", () => {

    // Deliberately invalid overlapping layout.
    // The mocked validation report is used to
    // exercise defensive wall classification.

    const layout = createLayout([

        createSpace("room-1", rectangle(0, 0, 10, 10)),

        createSpace("room-2", rectangle(0, 0, 10, 10)),

        createSpace("room-3", rectangle(0, 0, 10, 10))
    ]);

    const result = generate(layout);

    assertSuccessful(result);

    assert.equal(

        result.status,

        "generated_with_warnings"
    );

    assert.equal(result.summary.totalAmbiguousWalls, 4);

    assert.equal(result.summary.totalSharedWalls, 0);

    assert.equal(result.warnings.length, 4);

    approximatelyEqual(

        result.summary.totalAmbiguousWallLength,

        40
    );


    for (const warning of result.warnings) {

        assert.equal(

            warning.code,

            "AMBIGUOUS_WALL"
        );
    }
});


// TEST 12

test("12. Preserves all room associations for ambiguous walls", () => {

    const layout = createLayout([

        createSpace("room-a", rectangle(0, 0, 10, 10)),

        createSpace("room-b", rectangle(0, 0, 10, 10)),

        createSpace("room-c", rectangle(0, 0, 10, 10))
    ]);

    const result = generate(layout);

    assertSuccessful(result);


    for (const wall of getWalls(result)) {

        assert.equal(

            wall.classification,

            "ambiguous"
        );

        assert.deepEqual(

            wall.spaceIds,

            ["room-a", "room-b", "room-c"]
        );

        assert.equal(wall.sources.length, 3);
    }

    approximatelyEqual(

        result.summary.totalDuplicateLengthRemoved,

        80
    );
});


// ==========================================
// SECTION 4
// COORDINATE INDEPENDENCE
// ==========================================


// TEST 13

test("13. Supports negative room coordinates", () => {

    const layout = createLayout([

        createSpace(

            "negative-room",

            rectangle(-20, -15, 10, 10)
        )
    ]);

    const result = generate(layout);

    assertSuccessful(result);

    assert.equal(result.summary.totalWalls, 4);

    approximatelyEqual(

        result.summary.totalWallLength,

        40
    );


    for (const wall of getWalls(result)) {

        assert.ok(wall.start.x < 0);

        assert.ok(wall.start.y < 0);

        assert.ok(wall.end.x < 0);

        assert.ok(wall.end.y < 0);
    }
});


// TEST 14

test("14. Preserves wall statistics after coordinate translation", () => {

    const original = createAdjacentRooms();

    const translated = structuredClone(original);


    for (const floor of translated.floors) {

        for (const space of floor.spaces) {

            for (const vertex of space.boundary) {

                vertex.x += 125.5;

                vertex.y -= 87.25;
            }
        }
    }


    const originalResult = generate(original);

    const translatedResult = generate(translated);

    assertSuccessful(originalResult);

    assertSuccessful(translatedResult);

    assert.deepEqual(

        translatedResult.summary,

        originalResult.summary
    );
});


// TEST 15

test("15. Preserves wall lengths after rotating a layout", () => {

    const original = createAdjacentRooms();

    const rotated = structuredClone(original);

    const angle = Math.PI / 4;


    for (const floor of rotated.floors) {

        for (const space of floor.spaces) {

            space.boundary = space.boundary.map(

                ({ x, y }) => ({

                    x:

                        x * Math.cos(angle) -

                        y * Math.sin(angle),

                    y:

                        x * Math.sin(angle) +

                        y * Math.cos(angle)
                })
            );
        }
    }


    const result = generate(rotated);

    assertSuccessful(result);

    assert.equal(result.summary.totalWalls, 7);

    assert.equal(result.summary.totalSharedWalls, 1);

    approximatelyEqual(

        result.summary.totalWallLength,

        70
    );
});


// ==========================================
// SECTION 5
// REAL LAYOUT VALIDATION INTEGRATION
// ==========================================


// A conceptual 40 x 40 ft plot with
// 3 ft setbacks on every edge.
//
// Buildable region:
// x = 3 to 37
// y = 3 to 37
//
// Buildable area = 1156 sq ft.


const createBlueprint = () => ({

    buildingType: "residential",

    plot: {

        boundary: rectangle(0, 0, 40, 40),

        unit: "ft",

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


const createValidatedLayout = () => createLayout([

    createSpace(

        "bedroom-1",

        rectangle(5, 5, 10, 10)
    ),

    createSpace(

        "bedroom-2",

        rectangle(15, 5, 10, 10)
    )
]);


const runRealValidation = (

    generatedLayout,

    blueprint = createBlueprint()

) => validateGeneratedLayout({

    blueprint,

    generatedLayout
});


// TEST 16

test("16. Generates walls from a genuinely validated layout", () => {

    const generatedLayout = createValidatedLayout();

    const validationReport = runRealValidation(

        generatedLayout
    );

    assert.equal(

        validationReport.isValid,

        true,

        JSON.stringify(validationReport.errors)
    );


    const result = generateWalls({

        generatedLayout,

        validationReport
    });

    assertSuccessful(result);

    assert.equal(result.summary.totalWalls, 7);

    assert.equal(result.summary.totalSharedWalls, 1);

    approximatelyEqual(

        result.summary.totalWallLength,

        70
    );
});


// TEST 17

test("17. Blocks wall generation when actual validation detects overlapping rooms", () => {

    const generatedLayout = createLayout([

        createSpace(

            "bedroom-1",

            rectangle(5, 5, 10, 10)
        ),

        createSpace(

            "bedroom-2",

            rectangle(10, 5, 10, 10)
        )
    ]);

    const validationReport = runRealValidation(

        generatedLayout
    );

    assert.equal(validationReport.isValid, false);


    const result = generateWalls({

        generatedLayout,

        validationReport
    });

    assertFailed(result);
});


// TEST 18

test("18. Blocks wall generation for rooms outside the buildable region", () => {

    const generatedLayout = createLayout([

        createSpace(

            "bedroom-1",

            rectangle(5, 5, 10, 10)
        ),

        createSpace(

            "bedroom-2",

            rectangle(30, 5, 10, 10)
        )
    ]);

    const validationReport = runRealValidation(

        generatedLayout
    );

    assert.equal(validationReport.isValid, false);


    const result = generateWalls({

        generatedLayout,

        validationReport
    });

    assertFailed(result);
});


// TEST 19

test("19. Blocks wall generation when required rooms are missing", () => {

    const generatedLayout = createLayout([

        createSpace(

            "bedroom-1",

            rectangle(5, 5, 10, 10)
        )
    ]);

    const validationReport = runRealValidation(

        generatedLayout
    );

    assert.equal(validationReport.isValid, false);


    const result = generateWalls({

        generatedLayout,

        validationReport
    });

    assertFailed(result);
});


// TEST 20

test("20. Preserves the original layout and real validation report", () => {

    const generatedLayout = createValidatedLayout();

    const validationReport = runRealValidation(

        generatedLayout
    );

    assert.equal(

        validationReport.isValid,

        true,

        JSON.stringify(validationReport.errors)
    );


    const originalLayout = structuredClone(

        generatedLayout
    );

    const originalReport = structuredClone(

        validationReport
    );


    const result = generateWalls({

        generatedLayout,

        validationReport
    });

    assertSuccessful(result);

    assert.deepEqual(

        generatedLayout,

        originalLayout
    );

    assert.deepEqual(

        validationReport,

        originalReport
    );
});


// ==========================================
// SECTION 6
// LARGE LAYOUT AND MATHEMATICAL CONSISTENCY
// ==========================================


// GRID LAYOUT GENERATOR

const createGridLayout = (

    columns,

    rows,

    roomSize = 10

) => {

    const spaces = [];


    for (let row = 0; row < rows; row++) {

        for (

            let column = 0;

            column < columns;

            column++

        ) {

            spaces.push(

                createSpace(

                    `room-${row}-${column}`,

                    rectangle(

                        column * roomSize,

                        row * roomSize,

                        roomSize,

                        roomSize
                    )
                )
            );
        }
    }


    return createLayout(spaces);
};


// TEST 21

test("21. Calculates a 25-room grid accurately", () => {

    const layout = createGridLayout(5, 5);

    const result = generate(layout);

    assertSuccessful(result);

    assert.equal(result.summary.totalSpaces, 25);

    assert.equal(result.summary.totalRawEdges, 100);

    assert.equal(result.summary.totalWalls, 60);

    assert.equal(result.summary.totalSharedWalls, 40);

    assert.equal(result.summary.totalUnsharedWalls, 20);

    approximatelyEqual(

        result.summary.totalWallLength,

        600
    );

    approximatelyEqual(

        result.summary.totalDuplicateLengthRemoved,

        400
    );
});


// TEST 22

test("22. Processes a 100-room building accurately", () => {

    const layout = createGridLayout(10, 10);

    const startedAt = performance.now();

    const result = generate(layout);

    const durationMs =

        performance.now() - startedAt;


    assertSuccessful(result);

    assert.equal(result.summary.totalSpaces, 100);

    assert.equal(result.summary.totalRawEdges, 400);

    assert.equal(result.summary.totalWalls, 220);

    assert.equal(result.summary.totalSharedWalls, 180);

    assert.equal(result.summary.totalUnsharedWalls, 40);

    approximatelyEqual(

        result.summary.totalWallLength,

        2200
    );

    console.log(

        `100-room wall generation: ${durationMs.toFixed(2)} ms`
    );
});


// TEST 23

test("23. Processes a 400-room layout without duplicate wall counting", () => {

    const layout = createGridLayout(20, 20);

    const startedAt = performance.now();

    const result = generate(layout);

    const durationMs =

        performance.now() - startedAt;


    assertSuccessful(result);

    assert.equal(result.summary.totalSpaces, 400);

    assert.equal(result.summary.totalRawEdges, 1600);

    assert.equal(result.summary.totalWalls, 840);

    assert.equal(result.summary.totalSharedWalls, 760);

    assert.equal(result.summary.totalUnsharedWalls, 80);

    approximatelyEqual(

        result.summary.totalWallLength,

        8400
    );

    approximatelyEqual(

        result.summary.totalDuplicateLengthRemoved,

        7600
    );

    console.log(

        `400-room wall generation: ${durationMs.toFixed(2)} ms`
    );
});


// TEST 24

test("24. Preserves wall length conservation across a complex grid", () => {

    const layout = createGridLayout(8, 6, 7.5);

    const result = generate(layout);

    assertSuccessful(result);

    const summary = result.summary;


    approximatelyEqual(

        summary.totalRawEdgeLength,

        summary.totalWallLength +

        summary.totalDuplicateLengthRemoved
    );


    approximatelyEqual(

        summary.totalWallLength,

        summary.totalSharedWallLength +

        summary.totalUnsharedWallLength +

        summary.totalAmbiguousWallLength
    );


    approximatelyEqual(

        summary.totalDuplicateLengthRemoved,

        summary.totalSharedWallLength
    );


    const walls = getWalls(result);


    for (const wall of walls) {

        assert.ok(wall.length > 0);

        assert.ok(Number.isFinite(wall.length));

        approximatelyEqual(

            wall.length,

            Math.hypot(

                wall.end.x - wall.start.x,

                wall.end.y - wall.start.y
            )
        );
    }


    const wallIds = walls.map(wall => wall.id);

    assert.equal(

        new Set(wallIds).size,

        wallIds.length
    );
});


// TEST 25

test("25. Preserves geometric wall statistics when room order changes", () => {

    const layout = createGridLayout(5, 5);

    const reversed = structuredClone(layout);

    reversed.floors[0].spaces.reverse();


    const originalResult = generate(layout);

    const reversedResult = generate(reversed);

    assertSuccessful(originalResult);

    assertSuccessful(reversedResult);


    assert.deepEqual(

        originalResult.summary,

        reversedResult.summary
    );


    const normalizeWalls = (result) =>

        getWalls(result).map(wall => ({

            id: wall.id,

            start: wall.start,

            end: wall.end,

            length: wall.length,

            classification: wall.classification,

            spaceIds: wall.spaceIds
        }));


    assert.deepEqual(

        normalizeWalls(originalResult),

        normalizeWalls(reversedResult)
    );
});