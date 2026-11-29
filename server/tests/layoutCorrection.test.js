
import test from "node:test";
import assert from "node:assert/strict";

import {
    correctGeneratedLayout
} from "../services/layoutCorrectionService.js";


// --------------------------------------------------
// TEST HELPERS
// --------------------------------------------------

const rectangle = (x, y, width, height) => {

    return [
        { x, y },
        { x: x + width, y },
        { x: x + width, y: y + height },
        { x, y: y + height }
    ];
};


const createSpace = (id, spaceType, boundary) => {

    return {
        id,
        spaceType,
        name: id,
        boundary,
        notes: ""
    };
};


const createFloor = (floorIndex, spaces) => {

    return {
        floorIndex,
        name: `Floor ${floorIndex}`,
        floorHeight: 10,
        spaces
    };
};


const createBlueprint = () => {

    return {

        buildingType: "residential",

        plot: {
            unit: "ft",
            boundary: rectangle(0, 0, 30, 50),
            roadEdgeIndex: 0
        },

        geometry: {

            buildableArea: 1008,

            buildableRegions: [
                {
                    boundary: rectangle(3, 5, 24, 42),
                    holes: [],
                    area: 1008
                }
            ]
        },

        requirements: {

            floors: 1,

            spaces: [
                {
                    spaceType: "bedroom",
                    quantity: 2,
                    minimumArea: 120
                },
                {
                    spaceType: "kitchen",
                    quantity: 1,
                    minimumArea: 100
                }
            ]
        },

        feasibilityReport: {
            isValid: true,
            isFeasible: true,
            infrastructureAllowance: 0.25
        }
    };
};


const createLayout = () => {

    return {

        schemaVersion: "1.0",

        unit: "ft",

        floors: [

            createFloor(0, [

                createSpace(
                    "bedroom-1",
                    "bedroom",
                    rectangle(3, 5, 10, 14)
                ),

                createSpace(
                    "bedroom-2",
                    "bedroom",
                    rectangle(3, 19, 10, 14)
                ),

                createSpace(
                    "kitchen-1",
                    "kitchen",
                    rectangle(17, 5, 10, 12)
                )
            ])
        ],

        designNotes: [],

        assumptions: []
    };
};


const executeCorrection = (
    generatedLayout,
    blueprint = createBlueprint()
) => {

    return correctGeneratedLayout({

        blueprint,

        generatedLayout
    });
};


const getSpaces = (layout) => {

    return layout.floors.flatMap(
        floor => floor.spaces
    );
};


const assertUniqueIds = (layout) => {

    const ids = getSpaces(layout).map(
        space => space.id
    );

    assert.equal(
        new Set(ids).size,
        ids.length
    );

    for (const id of ids) {

        assert.equal(typeof id, "string");

        assert.ok(id.trim().length > 0);
    }
};


// --------------------------------------------------
// TEST 1: ALREADY VALID LAYOUT
// --------------------------------------------------

test("Leaves an already valid layout unchanged", () => {

    const layout = createLayout();

    const result = executeCorrection(layout);

    assert.equal(result.isValid, true);

    assert.equal(result.isCorrected, false);

    assert.equal(result.status, "not_required");

    assert.equal(result.corrections.length, 0);

    assert.deepEqual(result.generatedLayout, layout);
});


// --------------------------------------------------
// TEST 2: DUPLICATE SPACE IDS
// --------------------------------------------------

test("Corrects duplicate space IDs", () => {

    const layout = createLayout();

    layout.floors[0].spaces[1].id = "bedroom-1";

    const result = executeCorrection(layout);

    assert.equal(result.originalValidation.isValid, false);

    assert.equal(result.isCorrected, true);

    assert.equal(result.isValid, true);

    assert.equal(result.status, "corrected");

    assertUniqueIds(result.generatedLayout);

    assert.equal(
        result.generatedLayout.floors[0].spaces[0].id,
        "bedroom-1"
    );

    assert.ok(
        result.corrections.some(
            correction =>
                correction.type ===
                "duplicate_space_id_replaced"
        )
    );
});


// --------------------------------------------------
// TEST 3: EMPTY SPACE ID
// --------------------------------------------------

test("Corrects an empty space ID", () => {

    const layout = createLayout();

    layout.floors[0].spaces[0].id = "";

    const result = executeCorrection(layout);

    assert.equal(result.isCorrected, true);

    assert.equal(result.isValid, true);

    assertUniqueIds(result.generatedLayout);
});


// --------------------------------------------------
// TEST 4: WHITESPACE-ONLY SPACE ID
// --------------------------------------------------

test("Corrects a whitespace-only space ID", () => {

    const layout = createLayout();

    layout.floors[0].spaces[0].id = "   ";

    const result = executeCorrection(layout);

    assert.equal(result.isCorrected, true);

    assert.equal(result.isValid, true);

    assertUniqueIds(result.generatedLayout);
});


// --------------------------------------------------
// TEST 5: MISSING SPACE ID
// --------------------------------------------------

test("Corrects a missing space ID", () => {

    const layout = createLayout();

    delete layout.floors[0].spaces[0].id;

    const result = executeCorrection(layout);

    assert.equal(result.originalValidation.isValid, false);

    assert.equal(result.isCorrected, true);

    assert.equal(result.isValid, true);

    assertUniqueIds(result.generatedLayout);
});


// --------------------------------------------------
// TEST 6: GENERATED ID COLLISION
// --------------------------------------------------

test("Avoids collisions with existing space IDs", () => {

    const layout = createLayout();

    layout.floors[0].spaces[0].id = "";

    layout.floors[0].spaces[1].id = "floor-0-space-1";

    const result = executeCorrection(layout);

    assert.equal(result.isValid, true);

    assertUniqueIds(result.generatedLayout);

    assert.equal(
        result.generatedLayout.floors[0].spaces[0].id,
        "floor-0-space-1-1"
    );

    assert.equal(
        result.generatedLayout.floors[0].spaces[1].id,
        "floor-0-space-1"
    );
});


// --------------------------------------------------
// TEST 7: REPEATED CLOSING VERTEX
// --------------------------------------------------

test("Removes a repeated closing polygon vertex", () => {

    const layout = createLayout();

    const boundary =
        layout.floors[0].spaces[0].boundary;

    const originalBoundary = structuredClone(boundary);

    boundary.push({ ...boundary[0] });

    const result = executeCorrection(layout);

    assert.equal(result.isCorrected, true);

    assert.equal(result.isValid, true);

    assert.deepEqual(
        result.generatedLayout.floors[0].spaces[0].boundary,
        originalBoundary
    );

    assert.ok(
        result.corrections.some(
            correction =>
                correction.type === "closing_vertex_removed"
        )
    );
});


// --------------------------------------------------
// TEST 8: CONSECUTIVE DUPLICATE VERTICES
// --------------------------------------------------

test("Removes consecutive duplicate polygon vertices", () => {

    const layout = createLayout();

    const boundary =
        layout.floors[0].spaces[0].boundary;

    const originalBoundary = structuredClone(boundary);

    boundary.splice(1, 0, { ...boundary[0] });

    const result = executeCorrection(layout);

    assert.equal(result.isCorrected, true);

    assert.equal(result.isValid, true);

    assert.deepEqual(
        result.generatedLayout.floors[0].spaces[0].boundary,
        originalBoundary
    );

    assert.ok(
        result.corrections.some(
            correction =>
                correction.type ===
                "duplicate_vertices_removed"
        )
    );
});


// --------------------------------------------------
// TEST 9: VALID CLOCKWISE POLYGON
// --------------------------------------------------

test("Accepts an already valid clockwise polygon", () => {

    const layout = createLayout();

    layout.floors[0].spaces[0].boundary.reverse();

    const originalLayout = structuredClone(layout);

    const result = executeCorrection(layout);

    assert.equal(result.isValid, true);

    assert.equal(result.isCorrected, false);

    assert.equal(result.status, "not_required");

    assert.deepEqual(
        result.generatedLayout,
        originalLayout
    );
});


// --------------------------------------------------
// TEST 10: MULTIPLE CORRECTABLE ERRORS
// --------------------------------------------------

test("Repairs multiple correctable errors together", () => {

    const layout = createLayout();

    const spaces = layout.floors[0].spaces;

    spaces[1].id = spaces[0].id;

    spaces[2].id = "";

    spaces[0].boundary.push({
        ...spaces[0].boundary[0]
    });

    spaces[1].boundary.splice(
        1,
        0,
        { ...spaces[1].boundary[0] }
    );

    const result = executeCorrection(layout);

    assert.equal(result.isCorrected, true);

    assert.equal(result.isValid, true);

    assert.equal(result.status, "corrected");

    assert.ok(result.corrections.length >= 4);

    assertUniqueIds(result.generatedLayout);
});


// --------------------------------------------------
// TEST 11: OVERLAPPING ROOMS
// --------------------------------------------------

test("Does not attempt to move overlapping rooms", () => {

    const layout = createLayout();

    layout.floors[0].spaces[1].boundary =
        rectangle(3, 15, 10, 14);

    const result = executeCorrection(layout);

    assert.equal(result.isCorrected, false);

    assert.equal(result.isValid, false);

    assert.equal(result.status, "not_correctable");

    assert.ok(
        result.validationReport.errors.some(
            error => /overlap/i.test(error)
        )
    );

    assert.deepEqual(result.generatedLayout, layout);
});


// --------------------------------------------------
// TEST 12: MISSING REQUIRED ROOM
// --------------------------------------------------

test("Does not invent missing required rooms", () => {

    const layout = createLayout();

    layout.floors[0].spaces.splice(1, 1);

    const result = executeCorrection(layout);

    assert.equal(result.isCorrected, false);

    assert.equal(result.isValid, false);

    assert.equal(result.status, "not_correctable");

    assert.equal(
        result.generatedLayout.floors[0].spaces.length,
        2
    );
});


// --------------------------------------------------
// TEST 13: INSUFFICIENT ROOM AREA
// --------------------------------------------------

test("Does not resize undersized rooms", () => {

    const layout = createLayout();

    layout.floors[0].spaces[0].boundary =
        rectangle(3, 5, 5, 5);

    const result = executeCorrection(layout);

    assert.equal(result.isCorrected, false);

    assert.equal(result.isValid, false);

    assert.equal(result.status, "not_correctable");

    assert.deepEqual(result.generatedLayout, layout);
});


// --------------------------------------------------
// TEST 14: ROOM OUTSIDE BUILDABLE REGION
// --------------------------------------------------

test("Does not move rooms outside the buildable region", () => {

    const layout = createLayout();

    layout.floors[0].spaces[0].boundary =
        rectangle(0, 5, 10, 14);

    const result = executeCorrection(layout);

    assert.equal(result.isCorrected, false);

    assert.equal(result.isValid, false);

    assert.equal(result.status, "not_correctable");

    assert.deepEqual(result.generatedLayout, layout);
});


// --------------------------------------------------
// TEST 15: PARTIAL CORRECTION
// --------------------------------------------------

test("Repairs supported errors while retaining unresolved errors", () => {

    const layout = createLayout();

    const spaces = layout.floors[0].spaces;

    spaces[1].id = spaces[0].id;

    spaces[1].boundary =
        rectangle(3, 15, 10, 14);

    const result = executeCorrection(layout);

    assert.equal(result.isCorrected, true);

    assert.equal(result.isValid, false);

    assert.equal(result.status, "partially_corrected");

    assertUniqueIds(result.generatedLayout);

    assert.ok(
        result.validationReport.errors.some(
            error => /overlap/i.test(error)
        )
    );

    assert.deepEqual(
        result.generatedLayout.floors[0].spaces[1].boundary,
        spaces[1].boundary
    );
});


// --------------------------------------------------
// TEST 16: ORIGINAL LAYOUT IMMUTABILITY
// --------------------------------------------------

test("Does not mutate the original generated layout", () => {

    const layout = createLayout();

    layout.floors[0].spaces[1].id = "bedroom-1";

    const boundary =
        layout.floors[0].spaces[0].boundary;

    boundary.push({ ...boundary[0] });

    const originalLayout = structuredClone(layout);

    const result = executeCorrection(layout);

    assert.equal(result.isValid, true);

    assert.equal(result.isCorrected, true);

    assert.deepEqual(layout, originalLayout);

    assert.notEqual(result.generatedLayout, layout);

    assert.notDeepEqual(
        result.generatedLayout,
        originalLayout
    );
});


// --------------------------------------------------
// TEST 17: DUPLICATE IDS ACROSS FLOORS
// --------------------------------------------------

test("Corrects duplicate space IDs across different floors", () => {

    const blueprint = createBlueprint();

    blueprint.requirements.floors = 2;

    blueprint.feasibilityReport.isFeasible = null;

    const layout = createLayout();

    layout.floors.push(

        createFloor(1, [

            createSpace(
                "bedroom-1",
                "study",
                rectangle(3, 5, 10, 12)
            )
        ])
    );

    const result = executeCorrection(layout, blueprint);

    assert.equal(result.isCorrected, true);

    assert.equal(result.isValid, true);

    assertUniqueIds(result.generatedLayout);

    assert.equal(
        result.generatedLayout.floors.length,
        2
    );

    assert.equal(
        result.generatedLayout.floors[1].floorIndex,
        1
    );
});


// --------------------------------------------------
// TEST 18: DEGENERATE POLYGON
// --------------------------------------------------

test("Does not apply corrections that leave a degenerate polygon", () => {

    const layout = createLayout();

    layout.floors[0].spaces[0].boundary = [
        { x: 3, y: 5 },
        { x: 3, y: 5 },
        { x: 13, y: 5 },
        { x: 3, y: 5 }
    ];

    const result = executeCorrection(layout);

    assert.equal(result.isValid, false);

    assert.equal(result.isCorrected, false);

    assert.equal(result.status, "not_correctable");

    assert.equal(result.corrections.length, 0);

    assert.deepEqual(result.generatedLayout, layout);
});
