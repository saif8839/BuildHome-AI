import test from "node:test";
import assert from "node:assert/strict";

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

const createLayout = (floors, unit = "ft") => ({
    schemaVersion: "1.0",
    unit,
    floors,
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

const singleRoomLayout = () => createLayout([
    createFloor([
        createSpace(
            "room-1",
            rectangle(0, 0, 10, 10)
        )
    ])
]);

const adjacentRoomLayout = () => createLayout([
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

const courtyardLayout = () => createLayout([
    createFloor([
        createSpace(
            "bottom",
            rectangle(0, 0, 30, 10)
        ),
        createSpace(
            "top",
            rectangle(0, 20, 30, 10)
        ),
        createSpace(
            "left",
            rectangle(0, 10, 10, 10)
        ),
        createSpace(
            "right",
            rectangle(20, 10, 10, 10)
        )
    ])
]);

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

const assertFailed = result => {

    assert.equal(result.isSuccessful, false);

    assert.equal(
        result.status,
        "wall_classification_failed"
    );

    assert.equal(result.isComplete, false);

    assert.equal(result.summary, null);

    assert.ok(result.errors.length > 0);
};

const getWalls = result =>
    result.floors.flatMap(floor => floor.walls);

const getWallsByType = (result, wallType) =>
    getWalls(result).filter(
        wall =>
            wall.architecturalClassification.wallType
            === wallType
    );

const approximatelyEqual = (
    actual,
    expected,
    tolerance = 0.000001
) => {

    assert.ok(
        Math.abs(actual - expected) <= tolerance,
        `Expected ${actual} to equal ${expected}`
    );
};


// ==========================================
// CONFIGURATION AND INPUT VALIDATION
// ==========================================

test("1. Exposes immutable default classification options", () => {

    assert.ok(
        Object.isFrozen(
            DEFAULT_WALL_CLASSIFICATION_OPTIONS
        )
    );

    assert.equal(
        DEFAULT_WALL_CLASSIFICATION_OPTIONS.tolerance,
        0.000001
    );
});


test("2. Rejects missing and invalid service inputs", () => {

    for (const input of [
        undefined,
        null,
        [],
        "invalid",
        123
    ]) {

        assertFailed(classifyWalls(input));
    }
});


test("3. Rejects missing generated layout", () => {

    const input = createInput(singleRoomLayout());

    delete input.generatedLayout;

    assertFailed(classifyWalls(input));
});


test("4. Rejects missing and invalid validation reports", () => {

    const input = createInput(singleRoomLayout());

    for (const validationReport of [
        undefined,
        null,
        {},
        { isValid: false }
    ]) {

        assertFailed(classifyWalls({
            ...input,
            validationReport
        }));
    }
});


test("5. Rejects unsuccessful wall generation reports", () => {

    const input = createInput(singleRoomLayout());

    for (const wallGenerationReport of [
        undefined,
        null,
        {},
        { isSuccessful: false }
    ]) {

        assertFailed(classifyWalls({
            ...input,
            wallGenerationReport
        }));
    }
});


test("6. Rejects unsupported layout schema versions", () => {

    const input = createInput(singleRoomLayout());

    input.generatedLayout.schemaVersion = "2.0";

    assertFailed(classifyWalls(input));
});


test("7. Rejects unsupported measurement units", () => {

    const input = createInput(singleRoomLayout());

    input.generatedLayout.unit = "cm";

    assertFailed(classifyWalls(input));
});


test("8. Rejects inconsistent layout and wall units", () => {

    const input = createInput(singleRoomLayout());

    input.wallGenerationReport.unit = "m";

    assertFailed(classifyWalls(input));
});


test("9. Rejects invalid custom options and tolerances", () => {

    const input = createInput(singleRoomLayout());

    for (const customOptions of [
        null,
        [],
        "invalid",
        { tolerance: 0 },
        { tolerance: -1 },
        { tolerance: Infinity },
        { tolerance: NaN },
        { tolerance: "0.001" }
    ]) {

        assertFailed(classifyWalls({
            ...input,
            customOptions
        }));
    }
});


test("10. Supports custom tolerance without changing defaults", () => {

    const result = classifyLayout(
        singleRoomLayout(),
        { tolerance: 0.00001 }
    );

    assertSuccessful(result);

    assert.equal(
        result.options.tolerance,
        0.00001
    );

    assert.equal(
        DEFAULT_WALL_CLASSIFICATION_OPTIONS.tolerance,
        0.000001
    );
});


// ==========================================
// FLOOR AND WALL VALIDATION
// ==========================================

test("11. Rejects mismatched floor counts", () => {

    const input = createInput(singleRoomLayout());

    input.wallGenerationReport.floors = [];

    assertFailed(classifyWalls(input));
});


test("12. Rejects duplicate floor indexes", () => {

    const input = createInput(singleRoomLayout());

    input.generatedLayout.floors.push(
        structuredClone(
            input.generatedLayout.floors[0]
        )
    );

    assertFailed(classifyWalls(input));
});


test("13. Rejects duplicate wall IDs", () => {

    const input = createInput(singleRoomLayout());

    const walls =
        input.wallGenerationReport.floors[0].walls;

    walls.push(structuredClone(walls[0]));

    assertFailed(classifyWalls(input));
});


test("14. Rejects walls referencing unknown spaces", () => {

    const input = createInput(singleRoomLayout());

    input.wallGenerationReport
        .floors[0]
        .walls[0]
        .spaceIds = ["unknown-room"];

    assertFailed(classifyWalls(input));
});


test("15. Rejects inconsistent wall lengths", () => {

    const input = createInput(singleRoomLayout());

    input.wallGenerationReport
        .floors[0]
        .walls[0]
        .length += 5;

    assertFailed(classifyWalls(input));
});


test("16. Rejects walls outside their source space boundary", () => {

    const input = createInput(singleRoomLayout());

    const wall =
        input.wallGenerationReport.floors[0].walls[0];

    wall.start.x += 100;
    wall.end.x += 100;

    assertFailed(classifyWalls(input));
});


test("17. Rejects inconsistent source wall classification", () => {

    const input = createInput(singleRoomLayout());

    input.wallGenerationReport
        .floors[0]
        .walls[0]
        .classification = "shared";

    assertFailed(classifyWalls(input));
});


test("18. Rejects overlapping source room polygons", () => {

    const input = createInput(adjacentRoomLayout());

    input.generatedLayout.floors[0]
        .spaces[1].boundary =
            rectangle(5, 0, 10, 10);

    const result = classifyWalls(input);

    assertFailed(result);

    assert.ok(
        result.errors.some(
            error => /overlapping/i.test(error)
        )
    );
});


// ==========================================
// EXTERIOR AND INTERIOR CLASSIFICATION
// ==========================================

test("19. Classifies all four single-room walls as exterior", () => {

    const result = classifyLayout(
        singleRoomLayout()
    );

    assertSuccessful(result);

    assert.equal(result.isComplete, true);

    assert.equal(
        result.summary.totalExteriorWalls,
        4
    );

    assert.equal(
        result.summary.totalInteriorWalls,
        0
    );

    assert.equal(
        result.summary.totalUnresolvedWalls,
        0
    );

    approximatelyEqual(
        result.summary.exteriorWallLength,
        40
    );

    approximatelyEqual(
        result.summary.totalFootprintArea,
        100
    );
});


test("20. Identifies a shared interior partition", () => {

    const result = classifyLayout(
        adjacentRoomLayout()
    );

    assertSuccessful(result);

    assert.equal(
        result.summary.totalInteriorWalls,
        1
    );

    assert.equal(
        result.summary.totalExteriorWalls,
        6
    );

    approximatelyEqual(
        result.summary.interiorWallLength,
        10
    );

    approximatelyEqual(
        result.summary.exteriorWallLength,
        60
    );

    approximatelyEqual(
        result.summary.totalWallLength,
        70
    );

    approximatelyEqual(
        result.summary.totalFootprintArea,
        200
    );
});


test("21. Preserves source wall classifications and IDs", () => {

    const input = createInput(adjacentRoomLayout());

    const result = classifyWalls(input);

    assertSuccessful(result);

    const originalWalls =
        input.wallGenerationReport.floors[0].walls;

    for (const wall of getWalls(result)) {

        const original = originalWalls.find(
            item => item.id === wall.id
        );

        assert.ok(original);

        assert.equal(
            wall.classification,
            original.classification
        );

        assert.deepEqual(
            wall.spaceIds,
            original.spaceIds
        );

        assert.deepEqual(
            wall.start,
            original.start
        );

        assert.deepEqual(
            wall.end,
            original.end
        );
    }
});


test("22. Provides geometric classification evidence", () => {

    const result = classifyLayout(
        adjacentRoomLayout()
    );

    assertSuccessful(result);

    for (const wall of getWallsByType(
        result,
        "exterior"
    )) {

        const classification =
            wall.architecturalClassification;

        assert.equal(
            classification.classificationSource,
            "outer_footprint_boundary"
        );

        assert.equal(
            classification.confidence,
            "geometric"
        );

        assert.equal(
            classification.isGeometricallyResolved,
            true
        );

        approximatelyEqual(
            classification.evidence
                .exteriorCoveragePercentage,
            100
        );

        assert.equal(
            classification.isStructurallyVerified,
            false
        );
    }

    const interiorWall =
        getWallsByType(result, "interior")[0];

    approximatelyEqual(
        interiorWall.architecturalClassification
            .evidence.exteriorCoveragePercentage,
        0
    );
});


test("23. Handles disconnected building footprint regions", () => {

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

    const result = classifyLayout(layout);

    assertSuccessful(result);

    assert.equal(
        result.summary.totalFootprintRegions,
        2
    );

    assert.equal(
        result.summary.totalExteriorWalls,
        8
    );

    approximatelyEqual(
        result.summary.exteriorWallLength,
        80
    );

    assert.ok(
        result.warnings.some(
            warning =>
                warning.code ===
                "DISCONNECTED_FOOTPRINT_REGIONS"
        )
    );
});


test("24. Classifies an irregular L-shaped footprint", () => {

    const layout = createLayout([
        createFloor([
            createSpace("l-shaped-room", [
                { x: 0, y: 0 },
                { x: 20, y: 0 },
                { x: 20, y: 10 },
                { x: 10, y: 10 },
                { x: 10, y: 20 },
                { x: 0, y: 20 }
            ])
        ])
    ]);

    const result = classifyLayout(layout);

    assertSuccessful(result);

    assert.equal(
        result.summary.totalExteriorWalls,
        6
    );

    approximatelyEqual(
        result.summary.exteriorWallLength,
        80
    );

    approximatelyEqual(
        result.summary.totalFootprintArea,
        300
    );
});


test("25. Classifies diagonal exterior walls correctly", () => {

    const layout = createLayout([
        createFloor([
            createSpace("triangle", [
                { x: 0, y: 0 },
                { x: 3, y: 0 },
                { x: 0, y: 4 }
            ])
        ])
    ]);

    const result = classifyLayout(layout);

    assertSuccessful(result);

    assert.equal(
        result.summary.totalExteriorWalls,
        3
    );

    approximatelyEqual(
        result.summary.exteriorWallLength,
        12
    );

    approximatelyEqual(
        result.summary.totalFootprintArea,
        6
    );
});


// ==========================================
// ENCLOSED VOID CLASSIFICATION
// ==========================================

test("26. Detects an enclosed void and its facing walls", () => {

    const result = classifyLayout(
        courtyardLayout()
    );

    assertSuccessful(result);

    assert.equal(
        result.summary.totalEnclosedVoids,
        1
    );

    assert.equal(
        result.summary.totalVoidFacingWalls,
        4
    );

    approximatelyEqual(
        result.summary.totalEnclosedVoidArea,
        100
    );

    approximatelyEqual(
        result.summary.voidFacingWallLength,
        40
    );

    approximatelyEqual(
        result.summary.totalFootprintArea,
        800
    );

    approximatelyEqual(
        result.summary.exteriorWallLength,
        120
    );

    approximatelyEqual(
        result.summary.interiorWallLength,
        40
    );
});


test("27. Does not automatically confirm enclosed voids as courtyards", () => {

    const result = classifyLayout(
        courtyardLayout()
    );

    assertSuccessful(result);

    const enclosedVoid =
        result.floors[0].enclosedVoids[0];

    assert.equal(
        enclosedVoid.isConfirmedCourtyard,
        false
    );

    assert.equal(
        enclosedVoid.classification,
        "enclosed_unallocated_region"
    );

    assert.ok(
        result.warnings.some(
            warning =>
                warning.code ===
                "UNCONFIRMED_ENCLOSED_VOID"
        )
    );

    assert.equal(
        result.status,
        "classified_with_warnings"
    );
});


// ==========================================
// MULTI-FLOOR AND REPORT CONSISTENCY
// ==========================================

test("28. Classifies multiple floors independently in metres", () => {

    const layout = createLayout([
        createFloor([
            createSpace(
                "upper-room",
                rectangle(0, 0, 5, 5)
            )
        ], 1, 3.5),

        createFloor([
            createSpace(
                "ground-room",
                rectangle(0, 0, 5, 5)
            )
        ], 0, 3)
    ], "m");

    const result = classifyLayout(layout);

    assertSuccessful(result);

    assert.equal(result.unit, "m");

    assert.equal(result.areaUnit, "m2");

    assert.equal(result.summary.totalFloors, 2);

    assert.equal(result.summary.totalExteriorWalls, 8);

    assert.equal(result.summary.totalInteriorWalls, 0);

    assert.equal(result.floors[0].floorIndex, 0);

    assert.equal(result.floors[1].floorIndex, 1);

    assert.equal(result.floors[0].floorHeight, 3);

    assert.equal(result.floors[1].floorHeight, 3.5);

    approximatelyEqual(
        result.summary.totalFootprintArea,
        50
    );

    approximatelyEqual(
        result.summary.totalWallLength,
        40
    );
});


test("29. Preserves original inputs and produces deterministic results", () => {

    const input = createInput(courtyardLayout());

    const original = structuredClone(input);

    const first = classifyWalls(input);

    const second = classifyWalls(input);

    assertSuccessful(first);

    assertSuccessful(second);

    assert.deepEqual(first, second);

    assert.deepEqual(input, original);
});


test("30. Maintains summary consistency and blocks premature material estimation", () => {

    const result = classifyLayout(
        courtyardLayout()
    );

    assertSuccessful(result);

    const summary = result.summary;

    assert.equal(
        summary.totalWalls,

        summary.totalInteriorWalls +
        summary.totalExteriorWalls +
        summary.totalVoidFacingWalls +
        summary.totalUnresolvedWalls
    );

    approximatelyEqual(
        summary.totalWallLength,

        summary.interiorWallLength +
        summary.exteriorWallLength +
        summary.voidFacingWallLength +
        summary.unresolvedWallLength
    );

    assert.equal(
        result.isStructurallyVerified,
        false
    );

    assert.equal(
        result.isReadyForMaterialEstimation,
        false
    );
});