import test from "node:test";
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";

import {
    DEFAULT_WALL_CLASSIFICATION_OPTIONS,
    classifyWalls
} from "../services/wallClassificationService.js";

import {
    generateWalls
} from "../services/wallGenerationService.js";


// ==========================================
// TEST HELPERS
// ==========================================

const EPSILON = 0.000001;

const rectangle = (x, y, width, height) => [
    { x, y },
    { x: x + width, y },
    { x: x + width, y: y + height },
    { x, y: y + height }
];

const createSpace = (id, boundary) => ({
    id,
    name: id,
    spaceType: "bedroom",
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

const createLayout = (spaces, unit = "ft") => ({
    schemaVersion: "1.0",
    unit,
    floors: [
        createFloor(spaces)
    ],
    designNotes: [],
    assumptions: []
});

const createValidationReport = () => ({
    isValid: true,
    status: "valid",
    errors: [],
    warnings: []
});

const createInput = (
    generatedLayout,
    customOptions = {}
) => {

    const validationReport =
        createValidationReport();

    const wallGenerationReport = generateWalls({
        generatedLayout,
        validationReport
    });

    assert.equal(
        wallGenerationReport.isSuccessful,
        true,
        JSON.stringify(wallGenerationReport.errors)
    );

    return {
        generatedLayout,
        validationReport,
        wallGenerationReport,
        customOptions
    };
};

const classifyLayout = (
    layout,
    customOptions = {}
) => classifyWalls(
    createInput(layout, customOptions)
);

const assertSuccessful = result => {

    assert.equal(
        result.isSuccessful,
        true,
        JSON.stringify(result.errors)
    );
};

const approximatelyEqual = (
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
        `Expected ${actual} to equal ${expected}`
    );
};

const getWalls = result =>
    result.floors.flatMap(
        floor => floor.walls
    );

const getWallsByType = (result, wallType) =>
    getWalls(result).filter(
        wall =>
            wall.architecturalClassification.wallType
            === wallType
    );

const singleRoomLayout = () => createLayout([
    createSpace(
        "room-1",
        rectangle(0, 0, 10, 10)
    )
]);

const adjacentRoomLayout = () => createLayout([
    createSpace(
        "room-1",
        rectangle(0, 0, 10, 10)
    ),
    createSpace(
        "room-2",
        rectangle(10, 0, 10, 10)
    )
]);

const courtyardSpaces = (
    offsetX = 0,
    offsetY = 0,
    prefix = "court"
) => [

    createSpace(
        `${prefix}-bottom`,
        rectangle(offsetX, offsetY, 30, 10)
    ),

    createSpace(
        `${prefix}-top`,
        rectangle(offsetX, offsetY + 20, 30, 10)
    ),

    createSpace(
        `${prefix}-left`,
        rectangle(offsetX, offsetY + 10, 10, 10)
    ),

    createSpace(
        `${prefix}-right`,
        rectangle(offsetX + 20, offsetY + 10, 10, 10)
    )
];

const createGridLayout = (
    rows,
    columns,
    roomSize = 10
) => {

    const spaces = [];

    for (let row = 0; row < rows; row++) {

        for (let column = 0; column < columns; column++) {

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

const assertSummaryConsistency = result => {

    assertSuccessful(result);

    const summary = result.summary;

    assert.equal(
        summary.totalWalls,
        summary.totalExteriorWalls +
        summary.totalInteriorWalls +
        summary.totalVoidFacingWalls +
        summary.totalUnresolvedWalls
    );

    approximatelyEqual(
        summary.totalWallLength,
        summary.exteriorWallLength +
        summary.interiorWallLength +
        summary.voidFacingWallLength +
        summary.unresolvedWallLength
    );

    assert.equal(
        summary.totalWalls,
        getWalls(result).length
    );
};

const assertGridStatistics = (
    result,
    rows,
    columns,
    roomSize
) => {

    assertSuccessful(result);

    const expectedExteriorWalls =
        2 * rows + 2 * columns;

    const expectedInteriorWalls =
        rows * (columns - 1) +
        columns * (rows - 1);

    assert.equal(
        result.summary.totalExteriorWalls,
        expectedExteriorWalls
    );

    assert.equal(
        result.summary.totalInteriorWalls,
        expectedInteriorWalls
    );

    assert.equal(
        result.summary.totalUnresolvedWalls,
        0
    );

    assert.equal(
        result.summary.totalEnclosedVoids,
        0
    );

    approximatelyEqual(
        result.summary.exteriorWallLength,
        expectedExteriorWalls * roomSize
    );

    approximatelyEqual(
        result.summary.interiorWallLength,
        expectedInteriorWalls * roomSize
    );

    approximatelyEqual(
        result.summary.totalFootprintArea,
        rows * columns * roomSize * roomSize
    );

    assertSummaryConsistency(result);
};


// ==========================================
// NUMERICAL PRECISION
// ==========================================

test("1. Classifies decimal-coordinate room boundaries accurately", () => {

    const layout = createLayout([
        createSpace(
            "decimal-room",
            rectangle(0.25, 0.75, 10.5, 8.25)
        )
    ]);

    const result = classifyLayout(layout);

    assertSuccessful(result);

    assert.equal(
        result.summary.totalExteriorWalls,
        4
    );

    approximatelyEqual(
        result.summary.exteriorWallLength,
        37.5
    );

    approximatelyEqual(
        result.summary.totalFootprintArea,
        86.625
    );
});


test("2. Supports negative room coordinates", () => {

    const layout = createLayout([
        createSpace(
            "room-1",
            rectangle(-20, -10, 10, 10)
        ),
        createSpace(
            "room-2",
            rectangle(-10, -10, 10, 10)
        )
    ]);

    const result = classifyLayout(layout);

    assertSuccessful(result);

    assert.equal(
        result.summary.totalInteriorWalls,
        1
    );

    approximatelyEqual(
        result.summary.exteriorWallLength,
        60
    );

    approximatelyEqual(
        result.summary.totalFootprintArea,
        200
    );
});


test("3. Preserves classification after coordinate translation", () => {

    const original = adjacentRoomLayout();

    const translated = structuredClone(original);

    for (const floor of translated.floors) {

        for (const space of floor.spaces) {

            for (const point of space.boundary) {

                point.x += 1000;
                point.y -= 500;
            }
        }
    }

    const first = classifyLayout(original);

    const second = classifyLayout(translated);

    assertSuccessful(first);

    assertSuccessful(second);

    assert.deepEqual(
        first.summary,
        second.summary
    );
});


test("4. Preserves wall statistics after layout rotation", () => {

    const original = adjacentRoomLayout();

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

    const first = classifyLayout(original);

    const second = classifyLayout(rotated);

    assertSuccessful(first);

    assertSuccessful(second);

    assert.equal(
        first.summary.totalInteriorWalls,
        second.summary.totalInteriorWalls
    );

    assert.equal(
        first.summary.totalExteriorWalls,
        second.summary.totalExteriorWalls
    );

    approximatelyEqual(
        first.summary.totalWallLength,
        second.summary.totalWallLength,
        0.00001
    );

    approximatelyEqual(
        first.summary.totalFootprintArea,
        second.summary.totalFootprintArea,
        0.00001
    );
});


test("5. Preserves classification with reversed polygon winding", () => {

    const original = adjacentRoomLayout();

    const reversed = structuredClone(original);

    for (const space of reversed.floors[0].spaces) {

        space.boundary.reverse();
    }

    const first = classifyLayout(original);

    const second = classifyLayout(reversed);

    assertSuccessful(first);

    assertSuccessful(second);

    assert.deepEqual(
        first.summary,
        second.summary
    );
});


test("6. Preserves genuinely separate near-coincident boundaries", () => {

    const gap = 0.0001;

    const layout = createLayout([
        createSpace(
            "room-1",
            rectangle(0, 0, 10, 10)
        ),
        createSpace(
            "room-2",
            rectangle(10 + gap, 0, 10, 10)
        )
    ]);

    const result = classifyLayout(layout);

    assertSuccessful(result);

    assert.equal(
        result.summary.totalInteriorWalls,
        0
    );

    assert.equal(
        result.summary.totalExteriorWalls,
        8
    );

    assert.equal(
        result.summary.totalFootprintRegions,
        2
    );
});


test("7. Does not falsely resolve a shared wall across a tiny real gap", () => {

    const layout = createLayout([
        createSpace(
            "room-1",
            rectangle(0, 0, 10, 10)
        ),
        createSpace(
            "room-2",
            rectangle(10.0000005, 0, 10, 10)
        )
    ]);

    const input = createInput(layout);

    const result = classifyWalls(input);

    if (!result.isSuccessful) {

        assert.ok(result.errors.length > 0);

        return;
    }

    assert.equal(
        result.summary.totalInteriorWalls,
        0,
        "A real gap must not become a confirmed interior partition."
    );
});


// ==========================================
// COMPLEX SHARED BOUNDARIES
// ==========================================

test("8. Classifies partially shared room boundaries", () => {

    const layout = createLayout([
        createSpace(
            "large-room",
            rectangle(0, 0, 20, 10)
        ),
        createSpace(
            "small-room",
            rectangle(20, 0, 10, 5)
        )
    ]);

    const result = classifyLayout(layout);

    assertSuccessful(result);

    assert.equal(
        result.summary.totalInteriorWalls,
        1
    );

    approximatelyEqual(
        result.summary.interiorWallLength,
        5
    );

    approximatelyEqual(
        result.summary.exteriorWallLength,
        80
    );

    approximatelyEqual(
        result.summary.totalFootprintArea,
        250
    );
});


test("9. Classifies three rooms sharing a subdivided boundary", () => {

    const layout = createLayout([
        createSpace(
            "large-room",
            rectangle(0, 0, 10, 30)
        ),
        createSpace(
            "small-room-1",
            rectangle(10, 0, 10, 10)
        ),
        createSpace(
            "small-room-2",
            rectangle(10, 10, 10, 10)
        ),
        createSpace(
            "small-room-3",
            rectangle(10, 20, 10, 10)
        )
    ]);

    const result = classifyLayout(layout);

    assertSuccessful(result);

    assert.equal(
        result.summary.totalInteriorWalls,
        5
    );

    approximatelyEqual(
        result.summary.interiorWallLength,
        50
    );

    approximatelyEqual(
        result.summary.exteriorWallLength,
        100
    );
});


test("10. Classifies four rooms meeting at a central junction", () => {

    const result = classifyLayout(
        createGridLayout(2, 2)
    );

    assertGridStatistics(
        result,
        2,
        2,
        10
    );
});


test("11. Does not classify corner-only contact as an interior wall", () => {

    const layout = createLayout([
        createSpace(
            "room-1",
            rectangle(0, 0, 10, 10)
        ),
        createSpace(
            "room-2",
            rectangle(10, 10, 10, 10)
        )
    ]);

    const result = classifyLayout(layout);

    assertSuccessful(result);

    assert.equal(
        result.summary.totalInteriorWalls,
        0
    );

    assert.equal(
        result.summary.totalExteriorWalls,
        8
    );

    approximatelyEqual(
        result.summary.exteriorWallLength,
        80
    );
});


// ==========================================
// REPORT INTEGRITY AND COMPLETENESS
// ==========================================

test("12. Rejects duplicate geometric walls with different IDs", () => {

    const input = createInput(
        singleRoomLayout()
    );

    const walls =
        input.wallGenerationReport.floors[0].walls;

    const duplicate =
        structuredClone(walls[0]);

    duplicate.id = "duplicate-geometric-wall";

    walls.push(duplicate);

    const result = classifyWalls(input);

    assert.equal(
        result.isSuccessful,
        false,
        "Duplicate wall geometry must not be counted twice."
    );
});


test("13. Rejects a missing exterior wall segment", () => {

    const input = createInput(
        singleRoomLayout()
    );

    input.wallGenerationReport
        .floors[0]
        .walls.pop();

    const result = classifyWalls(input);

    assert.equal(
        result.isSuccessful,
        false,
        "An incomplete wall report must not pass classification."
    );
});


test("14. Rejects a missing shared interior wall", () => {

    const input = createInput(
        adjacentRoomLayout()
    );

    const floor =
        input.wallGenerationReport.floors[0];

    const sharedWall = floor.walls.find(
        wall => wall.classification === "shared"
    );

    assert.ok(sharedWall);

    floor.walls = floor.walls.filter(
        wall => wall.id !== sharedWall.id
    );

    const result = classifyWalls(input);

    assert.equal(
        result.isSuccessful,
        false,
        "Missing interior partitions must be detected."
    );
});


test("15. Rejects an incomplete wall covering only part of a required boundary", () => {

    const input = createInput(
        singleRoomLayout()
    );

    const wall =
        input.wallGenerationReport.floors[0].walls[0];

    wall.end = {

        x:
            (wall.start.x + wall.end.x) / 2,

        y:
            (wall.start.y + wall.end.y) / 2
    };

    wall.length = Math.hypot(
        wall.end.x - wall.start.x,
        wall.end.y - wall.start.y
    );

    const result = classifyWalls(input);

    assert.equal(
        result.isSuccessful,
        false,
        "Partial coverage must not replace a complete required wall."
    );
});


test("16. Rejects a shared wall with a missing room association", () => {

    const input = createInput(
        adjacentRoomLayout()
    );

    const wall =
        input.wallGenerationReport
            .floors[0]
            .walls.find(
                item =>
                    item.classification === "shared"
            );

    assert.ok(wall);

    wall.spaceIds = [
        wall.spaceIds[0]
    ];

    const result = classifyWalls(input);

    assert.equal(
        result.isSuccessful,
        false
    );
});


test("17. Rejects an ambiguous wall produced by overlapping rooms", () => {

    const layout = createLayout([
        createSpace(
            "room-1",
            rectangle(0, 0, 10, 10)
        ),
        createSpace(
            "room-2",
            rectangle(10, 0, 10, 10)
        ),
        createSpace(
            "room-3",
            rectangle(10, 0, 10, 10)
        )
    ]);

    const input = createInput(layout);

    const result = classifyWalls(input);

    assert.equal(
        result.isSuccessful,
        false
    );
});


// ==========================================
// COMPLEX FOOTPRINTS AND ENCLOSED VOIDS
// ==========================================

test("18. Does not mistake an open U-shaped footprint for an enclosed void", () => {

    const layout = createLayout([
        createSpace(
            "bottom",
            rectangle(0, 0, 30, 10)
        ),
        createSpace(
            "left",
            rectangle(0, 10, 10, 20)
        ),
        createSpace(
            "right",
            rectangle(20, 10, 10, 20)
        )
    ]);

    const result = classifyLayout(layout);

    assertSuccessful(result);

    assert.equal(
        result.summary.totalEnclosedVoids,
        0
    );

    assert.equal(
        result.summary.totalVoidFacingWalls,
        0
    );

    approximatelyEqual(
        result.summary.totalFootprintArea,
        700
    );

    approximatelyEqual(
        result.summary.exteriorWallLength,
        160
    );

    approximatelyEqual(
        result.summary.interiorWallLength,
        20
    );
});


test("19. Detects two enclosed voids within a connected footprint", () => {

    const layout = createLayout([
        createSpace(
            "bottom",
            rectangle(0, 0, 50, 10)
        ),
        createSpace(
            "top",
            rectangle(0, 20, 50, 10)
        ),
        createSpace(
            "left",
            rectangle(0, 10, 10, 10)
        ),
        createSpace(
            "middle",
            rectangle(20, 10, 10, 10)
        ),
        createSpace(
            "right",
            rectangle(40, 10, 10, 10)
        )
    ]);

    const result = classifyLayout(layout);

    assertSuccessful(result);

    assert.equal(
        result.summary.totalFootprintRegions,
        1
    );

    assert.equal(
        result.summary.totalEnclosedVoids,
        2
    );

    assert.equal(
        result.summary.totalVoidFacingWalls,
        8
    );

    approximatelyEqual(
        result.summary.totalEnclosedVoidArea,
        200
    );

    approximatelyEqual(
        result.summary.totalFootprintArea,
        1300
    );

    approximatelyEqual(
        result.summary.voidFacingWallLength,
        80
    );

    approximatelyEqual(
        result.summary.exteriorWallLength,
        160
    );
});


test("20. Detects enclosed voids across disconnected footprint regions", () => {

    const layout = createLayout([

        ...courtyardSpaces(
            0,
            0,
            "first"
        ),

        ...courtyardSpaces(
            50,
            0,
            "second"
        )
    ]);

    const result = classifyLayout(layout);

    assertSuccessful(result);

    assert.equal(
        result.summary.totalFootprintRegions,
        2
    );

    assert.equal(
        result.summary.totalEnclosedVoids,
        2
    );

    assert.equal(
        result.summary.totalVoidFacingWalls,
        8
    );

    approximatelyEqual(
        result.summary.totalEnclosedVoidArea,
        200
    );

    approximatelyEqual(
        result.summary.totalFootprintArea,
        1600
    );

    assertSummaryConsistency(result);
});


test("21. Does not falsely classify a nested footprint as an interior partition", () => {

    const layout = createLayout([

        ...courtyardSpaces(),

        createSpace(
            "nested-room",
            rectangle(12, 12, 6, 6)
        )
    ]);

    const result = classifyLayout(layout);

    assertSuccessful(result);

    assert.equal(
        result.summary.totalFootprintRegions,
        2
    );

    approximatelyEqual(
        result.summary.totalFootprintArea,
        836
    );

    const nestedWalls = getWalls(result).filter(
        wall =>
            wall.spaceIds.includes("nested-room")
    );

    assert.equal(
        nestedWalls.length,
        4
    );

    for (const wall of nestedWalls) {

        assert.notEqual(
            wall.architecturalClassification.wallType,
            "interior"
        );

        assert.equal(
            wall.architecturalClassification
                .isStructurallyVerified,
            false
        );
    }
});


// ==========================================
// PERFORMANCE AND SCALABILITY
// ==========================================

test("22. Accurately classifies a 25-room building", () => {

    const result = classifyLayout(
        createGridLayout(5, 5)
    );

    assertGridStatistics(
        result,
        5,
        5,
        10
    );

    assert.equal(
        result.summary.totalWalls,
        60
    );
});


test("23. Accurately classifies a 100-room building", () => {

    const input = createInput(
        createGridLayout(10, 10)
    );

    const startedAt = performance.now();

    const result = classifyWalls(input);

    const duration =
        performance.now() - startedAt;

    console.log(
        `100-room wall classification: ${duration.toFixed(2)} ms`
    );

    assertGridStatistics(
        result,
        10,
        10,
        10
    );

    assert.equal(
        result.summary.totalWalls,
        220
    );
});


test("24. Accurately classifies a 400-room building", () => {

    const input = createInput(
        createGridLayout(20, 20)
    );

    const startedAt = performance.now();

    const result = classifyWalls(input);

    const duration =
        performance.now() - startedAt;

    console.log(
        `400-room wall classification: ${duration.toFixed(2)} ms`
    );

    assertGridStatistics(
        result,
        20,
        20,
        10
    );

    assert.equal(
        result.summary.totalWalls,
        840
    );

    assert.equal(
        result.summary.totalExteriorWalls,
        80
    );

    assert.equal(
        result.summary.totalInteriorWalls,
        760
    );
});


test("25. Preserves classification statistics when room order changes", () => {

    const original =
        createGridLayout(5, 5);

    const reordered =
        structuredClone(original);

    reordered.floors[0].spaces.reverse();

    const first =
        classifyLayout(original);

    const second =
        classifyLayout(reordered);

    assertSuccessful(first);

    assertSuccessful(second);

    assert.deepEqual(
        first.summary,
        second.summary
    );

    assertSummaryConsistency(first);

    assertSummaryConsistency(second);

    assert.equal(
        first.isReadyForMaterialEstimation,
        false
    );

    assert.equal(
        second.isReadyForMaterialEstimation,
        false
    );

    assert.equal(
        DEFAULT_WALL_CLASSIFICATION_OPTIONS.tolerance,
        EPSILON
    );
});