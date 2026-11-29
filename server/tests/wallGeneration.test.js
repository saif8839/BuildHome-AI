import test from "node:test";

import assert from "node:assert/strict";

import {
    DEFAULT_WALL_OPTIONS,
    generateWalls
} from "../services/wallGenerationService.js";


// ==========================================
// TEST CONSTANTS
// ==========================================

const EPSILON = 0.000001;

const validValidationReport = {

    isValid: true,

    status: "valid",

    errors: [],

    warnings: []
};


// ==========================================
// TEST HELPERS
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

    floors,

    unit = "ft"

) => ({

    schemaVersion: "1.0",

    unit,

    floors,

    designNotes: [],

    assumptions: []
});


const createSingleRoomLayout = () =>

    createLayout([

        createFloor([

            createSpace(

                "room-1",

                rectangle(0, 0, 10, 10)
            )
        ])
    ]);


const createAdjacentRoomsLayout = () =>

    createLayout([

        createFloor([

            createSpace(

                "room-1",

                rectangle(0, 0, 10, 10)
            ),

            createSpace(

                "room-2",

                rectangle(10, 0, 10, 10)
            )
        ])
    ]);


const runGeneration = (

    generatedLayout,

    customOptions = {}

) => generateWalls({

    generatedLayout,

    validationReport: validValidationReport,

    customOptions
});


const assertApproximatelyEqual = (

    actual,

    expected,

    tolerance = EPSILON

) => {

    assert.ok(

        Number.isFinite(actual),

        `Expected a finite number, received ${actual}`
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

    assert.ok(result.floors.length > 0);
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


const getSharedWalls = (result, floorIndex = 0) =>

    result.floors

        .find(floor => floor.floorIndex === floorIndex)

        .walls

        .filter(wall => wall.classification === "shared");


// ==========================================
// SECTION 1
// INPUT AND CONFIGURATION VALIDATION
// ==========================================


// ------------------------------------------
// TEST 1
// ------------------------------------------

test("1. Exposes immutable default wall options", () => {

    assert.equal(

        DEFAULT_WALL_OPTIONS.tolerance,

        0.000001
    );

    assert.equal(

        Object.isFrozen(DEFAULT_WALL_OPTIONS),

        true
    );
});


// ------------------------------------------
// TEST 2
// ------------------------------------------

test("2. Rejects missing generated layout", () => {

    const result = runGeneration(undefined);

    assertFailed(result);
});


// ------------------------------------------
// TEST 3
// ------------------------------------------

test("3. Rejects invalid generated layout types", () => {

    for (const layout of [

        null,

        [],

        "invalid",

        123,

        true

    ]) {

        assertFailed(runGeneration(layout));
    }
});


// ------------------------------------------
// TEST 4
// ------------------------------------------

test("4. Rejects missing validation report", () => {

    const result = generateWalls({

        generatedLayout: createSingleRoomLayout()
    });

    assertFailed(result);
});


// ------------------------------------------
// TEST 5
// ------------------------------------------

test("5. Rejects an invalid layout validation report", () => {

    const result = generateWalls({

        generatedLayout: createSingleRoomLayout(),

        validationReport: {

            isValid: false,

            status: "invalid",

            errors: ["Invalid layout"]
        }
    });

    assertFailed(result);
});


// ------------------------------------------
// TEST 6
// ------------------------------------------

test("6. Rejects unsupported layout schema versions", () => {

    const layout = createSingleRoomLayout();

    layout.schemaVersion = "2.0";

    assertFailed(runGeneration(layout));
});


// ------------------------------------------
// TEST 7
// ------------------------------------------

test("7. Rejects unsupported measurement units", () => {

    const layout = createSingleRoomLayout();

    layout.unit = "cm";

    assertFailed(runGeneration(layout));
});


// ------------------------------------------
// TEST 8
// ------------------------------------------

test("8. Rejects layouts without floors", () => {

    assertFailed(

        runGeneration(createLayout([]))
    );

    const layout = createSingleRoomLayout();

    delete layout.floors;

    assertFailed(runGeneration(layout));
});


// ------------------------------------------
// TEST 9
// ------------------------------------------

test("9. Rejects invalid floor indexes", () => {

    for (const floorIndex of [

        -1,

        0.5,

        "0",

        null

    ]) {

        const layout = createSingleRoomLayout();

        layout.floors[0].floorIndex = floorIndex;

        assertFailed(runGeneration(layout));
    }
});


// ------------------------------------------
// TEST 10
// ------------------------------------------

test("10. Rejects duplicate floor indexes", () => {

    const layout = createLayout([

        createFloor([

            createSpace(

                "room-1",

                rectangle(0, 0, 10, 10)
            )

        ], 0),

        createFloor([

            createSpace(

                "room-2",

                rectangle(0, 0, 10, 10)
            )

        ], 0)
    ]);

    assertFailed(runGeneration(layout));
});


// ------------------------------------------
// TEST 11
// ------------------------------------------

test("11. Rejects invalid floor heights", () => {

    for (const floorHeight of [

        0,

        -10,

        Infinity,

        NaN,

        "10"

    ]) {

        const layout = createSingleRoomLayout();

        layout.floors[0].floorHeight = floorHeight;

        assertFailed(runGeneration(layout));
    }
});


// ------------------------------------------
// TEST 12
// ------------------------------------------

test("12. Rejects floors without spaces", () => {

    const layout = createLayout([

        createFloor([])
    ]);

    assertFailed(runGeneration(layout));
});


// ------------------------------------------
// TEST 13
// ------------------------------------------

test("13. Rejects missing and duplicate space IDs", () => {

    const layout = createAdjacentRoomsLayout();

    layout.floors[0].spaces[1].id = "room-1";

    assertFailed(runGeneration(layout));


    const missingIdLayout = createSingleRoomLayout();

    delete missingIdLayout.floors[0].spaces[0].id;

    assertFailed(runGeneration(missingIdLayout));


    const emptyIdLayout = createSingleRoomLayout();

    emptyIdLayout.floors[0].spaces[0].id = " ";

    assertFailed(runGeneration(emptyIdLayout));
});


// ------------------------------------------
// TEST 14
// ------------------------------------------

test("14. Rejects invalid room polygons", () => {

    const invalidBoundaries = [

        [],

        [

            point(0, 0),

            point(10, 0)
        ],

        [

            point(0, 0),

            point(5, 0),

            point(10, 0)
        ],

        [

            point(0, 0),

            point(10, 10),

            point(0, 10),

            point(10, 0)
        ],

        [

            point(0, 0),

            point(Infinity, 0),

            point(10, 10)
        ]
    ];


    for (const boundary of invalidBoundaries) {

        const layout = createLayout([

            createFloor([

                createSpace("invalid-room", boundary)
            ])
        ]);

        assertFailed(runGeneration(layout));
    }
});


// ------------------------------------------
// TEST 15
// ------------------------------------------

test("15. Rejects invalid tolerance and custom options", () => {

    const layout = createSingleRoomLayout();


    for (const tolerance of [

        0,

        -1,

        Infinity,

        NaN,

        "0.001",

        null

    ]) {

        assertFailed(

            runGeneration(layout, { tolerance })
        );
    }


    for (const options of [

        null,

        [],

        "invalid",

        123

    ]) {

        assertFailed(

            runGeneration(layout, options)
        );
    }
});


// ==========================================
// SECTION 2
// BASIC WALL EXTRACTION
// ==========================================


// ------------------------------------------
// TEST 16
// ------------------------------------------

test("16. Extracts four walls from a rectangular room", () => {

    const result = runGeneration(

        createSingleRoomLayout()
    );

    assertSuccessful(result);

    assert.equal(result.summary.totalWalls, 4);

    assert.equal(result.summary.totalRawEdges, 4);

    assert.equal(result.summary.totalSharedWalls, 0);

    assert.equal(result.summary.totalUnsharedWalls, 4);
});


// ------------------------------------------
// TEST 17
// ------------------------------------------

test("17. Calculates rectangular room perimeter correctly", () => {

    const result = runGeneration(

        createSingleRoomLayout()
    );

    assertSuccessful(result);

    assertApproximatelyEqual(

        result.summary.totalWallLength,

        40
    );

    assertApproximatelyEqual(

        result.summary.totalRawEdgeLength,

        40
    );

    assertApproximatelyEqual(

        result.summary.totalDuplicateLengthRemoved,

        0
    );
});


// ------------------------------------------
// TEST 18
// ------------------------------------------

test("18. Preserves room associations and source edges", () => {

    const result = runGeneration(

        createSingleRoomLayout()
    );

    assertSuccessful(result);


    for (const wall of result.floors[0].walls) {

        assert.deepEqual(

            wall.spaceIds,

            ["room-1"]
        );

        assert.equal(wall.sources.length, 1);

        assert.equal(

            wall.sources[0].spaceId,

            "room-1"
        );

        assert.equal(

            wall.sources[0].spaceType,

            "bedroom"
        );

        assert.ok(

            Number.isInteger(wall.sources[0].edgeIndex)
        );
    }
});


// ------------------------------------------
// TEST 19
// ------------------------------------------

test("19. Initializes wall metadata correctly", () => {

    const result = runGeneration(

        createSingleRoomLayout()
    );

    assertSuccessful(result);


    for (const wall of result.floors[0].walls) {

        assert.equal(wall.floorIndex, 0);

        assert.equal(wall.height, 10);

        assert.equal(wall.thickness, null);

        assert.deepEqual(wall.openings, []);

        assert.equal(

            wall.classification,

            "unshared"
        );

        assert.match(

            wall.id,

            /^floor-0-wall-\d+$/
        );
    }
});


// ------------------------------------------
// TEST 20
// ------------------------------------------

test("20. Preserves separate walls for disconnected rooms", () => {

    const layout = createLayout([

        createFloor([

            createSpace(

                "room-1",

                rectangle(0, 0, 10, 10)
            ),

            createSpace(

                "room-2",

                rectangle(20, 0, 10, 10)
            )
        ])
    ]);

    const result = runGeneration(layout);

    assertSuccessful(result);

    assert.equal(result.summary.totalWalls, 8);

    assert.equal(result.summary.totalSharedWalls, 0);

    assertApproximatelyEqual(

        result.summary.totalWallLength,

        80
    );
});


// ==========================================
// SECTION 3
// SHARED WALL DETECTION
// ==========================================


// ------------------------------------------
// TEST 21
// ------------------------------------------

test("21. Removes duplicate walls between adjacent rooms", () => {

    const result = runGeneration(

        createAdjacentRoomsLayout()
    );

    assertSuccessful(result);

    assert.equal(result.summary.totalRawEdges, 8);

    assert.equal(result.summary.totalWalls, 7);

    assert.equal(result.summary.totalSharedWalls, 1);

    assert.equal(result.summary.totalUnsharedWalls, 6);

    assertApproximatelyEqual(

        result.summary.totalWallLength,

        70
    );

    assertApproximatelyEqual(

        result.summary.totalDuplicateLengthRemoved,

        10
    );
});


// ------------------------------------------
// TEST 22
// ------------------------------------------

test("22. Associates a shared wall with both rooms", () => {

    const result = runGeneration(

        createAdjacentRoomsLayout()
    );

    assertSuccessful(result);

    const sharedWalls = getSharedWalls(result);

    assert.equal(sharedWalls.length, 1);

    const wall = sharedWalls[0];

    assert.deepEqual(

        wall.spaceIds,

        ["room-1", "room-2"]
    );

    assert.equal(wall.sources.length, 2);

    assertApproximatelyEqual(wall.length, 10);

    assert.deepEqual(wall.start, point(10, 0));

    assert.deepEqual(wall.end, point(10, 10));
});


// ------------------------------------------
// TEST 23
// ------------------------------------------

test("23. Detects a partially shared wall", () => {

    const layout = createLayout([

        createFloor([

            createSpace(

                "room-1",

                rectangle(0, 0, 20, 10)
            ),

            createSpace(

                "room-2",

                rectangle(5, 10, 10, 10)
            )
        ])
    ]);

    const result = runGeneration(layout);

    assertSuccessful(result);

    const sharedWalls = getSharedWalls(result);

    assert.equal(sharedWalls.length, 1);

    assertApproximatelyEqual(

        sharedWalls[0].length,

        10
    );

    assertApproximatelyEqual(

        result.summary.totalWallLength,

        90
    );

    assertApproximatelyEqual(

        result.summary.totalDuplicateLengthRemoved,

        10
    );

    assert.equal(result.summary.totalWalls, 9);
});


// ------------------------------------------
// TEST 24
// ------------------------------------------

test("24. Preserves unshared portions of a partially shared edge", () => {

    const layout = createLayout([

        createFloor([

            createSpace(

                "room-1",

                rectangle(0, 0, 20, 10)
            ),

            createSpace(

                "room-2",

                rectangle(5, 10, 10, 10)
            )
        ])
    ]);

    const result = runGeneration(layout);

    assertSuccessful(result);


    const horizontalWalls = result.floors[0].walls

        .filter(wall =>

            wall.start.y === 10 &&

            wall.end.y === 10
        )

        .sort((a, b) => a.start.x - b.start.x);


    assert.equal(horizontalWalls.length, 3);

    assert.deepEqual(

        horizontalWalls.map(wall => wall.length),

        [5, 10, 5]
    );

    assert.deepEqual(

        horizontalWalls.map(wall => wall.classification),

        ["unshared", "shared", "unshared"]
    );
});


// ------------------------------------------
// TEST 25
// ------------------------------------------

test("25. Handles multiple rooms sharing one long boundary", () => {

    const layout = createLayout([

        createFloor([

            createSpace(

                "room-1",

                rectangle(0, 0, 20, 10)
            ),

            createSpace(

                "room-2",

                rectangle(0, 10, 10, 10)
            ),

            createSpace(

                "room-3",

                rectangle(10, 10, 10, 10)
            )
        ])
    ]);

    const result = runGeneration(layout);

    assertSuccessful(result);

    assert.equal(result.summary.totalSharedWalls, 3);

    assertApproximatelyEqual(

        result.summary.totalSharedWallLength,

        30
    );

    assertApproximatelyEqual(

        result.summary.totalRawEdgeLength,

        140
    );

    assertApproximatelyEqual(

        result.summary.totalWallLength,

        110
    );
});


// ------------------------------------------
// TEST 26
// ------------------------------------------

test("26. Does not classify corner contact as a shared wall", () => {

    const layout = createLayout([

        createFloor([

            createSpace(

                "room-1",

                rectangle(0, 0, 10, 10)
            ),

            createSpace(

                "room-2",

                rectangle(10, 10, 10, 10)
            )
        ])
    ]);

    const result = runGeneration(layout);

    assertSuccessful(result);

    assert.equal(result.summary.totalSharedWalls, 0);

    assert.equal(result.summary.totalWalls, 8);

    assertApproximatelyEqual(

        result.summary.totalWallLength,

        80
    );
});


// ------------------------------------------
// TEST 27
// ------------------------------------------

test("27. Handles different polygon winding directions", () => {

    const layout = createAdjacentRoomsLayout();

    layout.floors[0].spaces[1].boundary.reverse();

    const result = runGeneration(layout);

    assertSuccessful(result);

    assert.equal(result.summary.totalSharedWalls, 1);

    assert.equal(result.summary.totalWalls, 7);

    assertApproximatelyEqual(

        result.summary.totalWallLength,

        70
    );
});


// ==========================================
// SECTION 4
// IRREGULAR AND DIAGONAL GEOMETRY
// ==========================================


// ------------------------------------------
// TEST 28
// ------------------------------------------

test("28. Extracts walls from a triangular room", () => {

    const layout = createLayout([

        createFloor([

            createSpace("triangle-room", [

                point(0, 0),

                point(3, 0),

                point(3, 4)
            ])
        ])
    ]);

    const result = runGeneration(layout);

    assertSuccessful(result);

    assert.equal(result.summary.totalWalls, 3);

    assertApproximatelyEqual(

        result.summary.totalWallLength,

        12
    );
});


// ------------------------------------------
// TEST 29
// ------------------------------------------

test("29. Detects a fully shared diagonal wall", () => {

    const layout = createLayout([

        createFloor([

            createSpace("triangle-1", [

                point(0, 0),

                point(10, 0),

                point(10, 10)
            ]),

            createSpace("triangle-2", [

                point(0, 0),

                point(10, 10),

                point(0, 10)
            ])
        ])
    ]);

    const result = runGeneration(layout);

    assertSuccessful(result);

    assert.equal(result.summary.totalWalls, 5);

    assert.equal(result.summary.totalSharedWalls, 1);

    assertApproximatelyEqual(

        result.summary.totalSharedWallLength,

        Math.sqrt(200)
    );

    assertApproximatelyEqual(

        result.summary.totalWallLength,

        40 + Math.sqrt(200)
    );
});


// ------------------------------------------
// TEST 30
// ------------------------------------------

test("30. Detects a partially shared diagonal wall", () => {

    const layout = createLayout([

        createFloor([

            createSpace("triangle-1", [

                point(0, 0),

                point(10, 0),

                point(10, 10)
            ]),

            createSpace("triangle-2", [

                point(2, 2),

                point(8, 8),

                point(2, 8)
            ])
        ])
    ]);

    const result = runGeneration(layout);

    assertSuccessful(result);

    const sharedWalls = getSharedWalls(result);

    assert.equal(sharedWalls.length, 1);

    assertApproximatelyEqual(

        sharedWalls[0].length,

        Math.sqrt(72)
    );

    assertApproximatelyEqual(

        result.summary.totalDuplicateLengthRemoved,

        Math.sqrt(72)
    );

    assertApproximatelyEqual(

        result.summary.totalWallLength,

        32 + Math.sqrt(200)
    );
});


// ------------------------------------------
// TEST 31
// ------------------------------------------

test("31. Extracts walls from an L-shaped room", () => {

    const layout = createLayout([

        createFloor([

            createSpace("l-shaped-room", [

                point(0, 0),

                point(20, 0),

                point(20, 10),

                point(10, 10),

                point(10, 20),

                point(0, 20)
            ])
        ])
    ]);

    const result = runGeneration(layout);

    assertSuccessful(result);

    assert.equal(result.summary.totalWalls, 6);

    assertApproximatelyEqual(

        result.summary.totalWallLength,

        80
    );
});


// ==========================================
// SECTION 5
// MULTI-FLOOR AND MEASUREMENT UNITS
// ==========================================


// ------------------------------------------
// TEST 32
// ------------------------------------------

test("32. Processes identical geometry on different floors independently", () => {

    const layout = createLayout([

        createFloor([

            createSpace(

                "ground-room",

                rectangle(0, 0, 10, 10)
            )

        ], 0),

        createFloor([

            createSpace(

                "first-floor-room",

                rectangle(0, 0, 10, 10)
            )

        ], 1)
    ]);

    const result = runGeneration(layout);

    assertSuccessful(result);

    assert.equal(result.summary.totalFloors, 2);

    assert.equal(result.summary.totalWalls, 8);

    assert.equal(result.summary.totalSharedWalls, 0);

    assertApproximatelyEqual(

        result.summary.totalWallLength,

        80
    );
});


// ------------------------------------------
// TEST 33
// ------------------------------------------

test("33. Preserves individual floor heights", () => {

    const layout = createLayout([

        createFloor([

            createSpace(

                "ground-room",

                rectangle(0, 0, 10, 10)
            )

        ], 0, 12),

        createFloor([

            createSpace(

                "first-floor-room",

                rectangle(0, 0, 10, 10)
            )

        ], 1, 9)
    ]);

    const result = runGeneration(layout);

    assertSuccessful(result);


    for (const wall of result.floors[0].walls) {

        assert.equal(wall.height, 12);
    }


    for (const wall of result.floors[1].walls) {

        assert.equal(wall.height, 9);
    }
});


// ------------------------------------------
// TEST 34
// ------------------------------------------

test("34. Supports layouts measured in metres", () => {

    const layout = createLayout([

        createFloor([

            createSpace(

                "metric-room",

                rectangle(0, 0, 4, 5)
            )

        ], 0, 3)

    ], "m");

    const result = runGeneration(layout);

    assertSuccessful(result);

    assert.equal(result.unit, "m");

    assertApproximatelyEqual(

        result.summary.totalWallLength,

        18
    );


    for (const wall of result.floors[0].walls) {

        assert.equal(wall.height, 3);
    }
});


// ------------------------------------------
// TEST 35
// ------------------------------------------

test("35. Sorts floors consistently and generates unique wall IDs", () => {

    const layout = createLayout([

        createFloor([

            createSpace(

                "upper-room",

                rectangle(0, 0, 10, 10)
            )

        ], 1),

        createFloor([

            createSpace(

                "ground-room",

                rectangle(0, 0, 10, 10)
            )

        ], 0)
    ]);

    const result = runGeneration(layout);

    assertSuccessful(result);

    assert.deepEqual(

        result.floors.map(floor => floor.floorIndex),

        [0, 1]
    );


    const wallIds = result.floors.flatMap(

        floor => floor.walls.map(wall => wall.id)
    );

    assert.equal(

        new Set(wallIds).size,

        wallIds.length
    );
});


// ==========================================
// SECTION 6
// DATA INTEGRITY AND NUMERICAL ACCURACY
// ==========================================


// ------------------------------------------
// TEST 36
// ------------------------------------------

test("36. Does not mutate the original generated layout", () => {

    const layout = createAdjacentRoomsLayout();

    const original = structuredClone(layout);

    const result = runGeneration(layout);

    assertSuccessful(result);

    assert.deepEqual(layout, original);


    result.floors[0].walls[0].start.x = 999;

    assert.deepEqual(layout, original);
});


// ------------------------------------------
// TEST 37
// ------------------------------------------

test("37. Produces deterministic results for identical inputs", () => {

    const layout = createAdjacentRoomsLayout();

    const first = runGeneration(layout);

    const second = runGeneration(layout);

    assertSuccessful(first);

    assertSuccessful(second);

    assert.deepEqual(first, second);
});


// ------------------------------------------
// TEST 38
// ------------------------------------------

test("38. Calculates decimal-coordinate wall lengths accurately", () => {

    const layout = createLayout([

        createFloor([

            createSpace(

                "decimal-room",

                rectangle(0.25, 0.75, 10.5, 7.25)
            )
        ])
    ]);

    const result = runGeneration(layout);

    assertSuccessful(result);

    assertApproximatelyEqual(

        result.summary.totalWallLength,

        35.5
    );


    for (const wall of result.floors[0].walls) {

        assert.ok(wall.length > 0);

        assertApproximatelyEqual(

            wall.length,

            Math.hypot(

                wall.end.x - wall.start.x,

                wall.end.y - wall.start.y
            )
        );
    }
});


// ------------------------------------------
// TEST 39
// ------------------------------------------

test("39. Does not merge separate walls beyond the tolerance", () => {

    const layout = createLayout([

        createFloor([

            createSpace(

                "room-1",

                rectangle(0, 0, 10, 10)
            ),

            createSpace(

                "room-2",

                rectangle(10.001, 0, 10, 10)
            )
        ])
    ]);

    const result = runGeneration(layout);

    assertSuccessful(result);

    assert.equal(result.summary.totalSharedWalls, 0);

    assert.equal(result.summary.totalWalls, 8);

    assertApproximatelyEqual(

        result.summary.totalWallLength,

        80
    );
});


// ------------------------------------------
// TEST 40
// ------------------------------------------

test("40. Produces internally consistent building wall statistics", () => {

    const result = runGeneration(

        createAdjacentRoomsLayout()
    );

    assertSuccessful(result);

    const summary = result.summary;


    assert.equal(

        summary.totalWalls,

        summary.totalSharedWalls +

        summary.totalUnsharedWalls +

        summary.totalAmbiguousWalls
    );


    assertApproximatelyEqual(

        summary.totalWallLength,

        summary.totalSharedWallLength +

        summary.totalUnsharedWallLength +

        summary.totalAmbiguousWallLength
    );


    assertApproximatelyEqual(

        summary.totalRawEdgeLength,

        summary.totalWallLength +

        summary.totalDuplicateLengthRemoved
    );


    const calculatedWallLength = result.floors

        .flatMap(floor => floor.walls)

        .reduce(

            (total, wall) => total + wall.length,

            0
        );


    assertApproximatelyEqual(

        calculatedWallLength,

        summary.totalWallLength
    );
});