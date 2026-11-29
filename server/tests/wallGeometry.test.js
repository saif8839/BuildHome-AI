
import test from "node:test";

import assert from "node:assert/strict";

import {
    finalizeWallGeometry
} from "../services/wallGeometryService.js";


// ==========================================
// FIXTURES
// ==========================================

const rectangle = (x1, y1, x2, y2) => [

    { x: x1, y: y1 },
    { x: x2, y: y1 },
    { x: x2, y: y2 },
    { x: x1, y: y2 }
];


const room = (id, boundary) => ({

    id,

    name: id,

    spaceType: "bedroom",

    boundary,

    notes: ""
});


const fixture = ({

    unit = "ft",

    floorCount = 1,

    minimumArea = 1,

    spaces = [

        room(
            "bedroom",
            rectangle(5, 5, 15, 15)
        )
    ]

} = {}) => {

    const boundary = rectangle(0, 0, 40, 40);

    return {

        blueprint: {

            buildingType: "residential",

            plot: {

                unit,

                boundary,

                roadEdgeIndex: 0
            },

            geometry: {

                plotArea: 1600,

                buildableArea: 1600,

                setbackArea: 0,

                buildablePercentage: 100,

                buildableRegions: [

                    {
                        boundary,

                        holes: [],

                        area: 1600
                    }
                ]
            },

            requirements: {

                floors: floorCount,

                totalOccupancy: 2,

                spaces: [

                    {
                        spaceType: "bedroom",

                        quantity: 1,

                        minimumArea
                    }
                ]
            },

            feasibilityReport: {

                isValid: true,

                isFeasible: true
            }
        },

        generatedLayout: {

            schemaVersion: "1.0",

            unit,

            floors: Array.from(

                { length: floorCount },

                (_, floorIndex) => ({

                    floorIndex,

                    name: `Floor ${floorIndex}`,

                    floorHeight: unit === "ft"
                        ? 10
                        : 3,

                    spaces: spaces.map(space => ({

                        ...structuredClone(space),

                        id: `${space.id}-${floorIndex}`
                    }))
                })
            ),

            designNotes: [],

            assumptions: []
        }
    };
};


const successful = result => {

    assert.equal(

        result.isSuccessful,

        true,

        JSON.stringify(result.errors)
    );
};


const near = (actual, expected) => {

    assert.ok(

        Math.abs(actual - expected) < 0.00001,

        `Expected ${expected}, received ${actual}`
    );
};


// ==========================================
// TESTS
// ==========================================

test("1. Finalizes a valid rectangular room", () => {

    const result = finalizeWallGeometry(fixture());

    successful(result);

    assert.equal(result.isReadyForOpenings, true);

    assert.equal(result.status, "finalized");

    assert.equal(result.floors[0].walls.length, 4);
});


test("2. Closes ordinary exterior corner gaps", () => {

    const result = finalizeWallGeometry(fixture());

    successful(result);

    const floor = result.floors[0];

    assert.equal(floor.wallRegions.length, 1);

    assert.equal(
        floor.wallRegions[0].holes.length,
        1
    );

    near(floor.summary.totalWallArea, 30);
});


test("3. Calculates net usable room area", () => {

    const result = finalizeWallGeometry(fixture());

    successful(result);

    const space = result.floors[0].spaces[0];

    near(space.originalArea, 100);

    near(space.usableArea, 85.5625);

    near(space.wallOccupiedArea, 14.4375);

    assert.equal(space.isUsable, true);
});


test("4. Handles shared interior walls", () => {

    const result = finalizeWallGeometry(fixture({

        spaces: [

            room(
                "first",
                rectangle(5, 5, 15, 15)
            ),

            room(
                "second",
                rectangle(15, 5, 25, 15)
            )
        ]
    }));

    successful(result);

    assert.equal(result.isReadyForOpenings, true);

    const floor = result.floors[0];

    assert.equal(floor.walls.length, 7);

    assert.equal(floor.wallRegions.length, 1);

    assert.equal(
        floor.wallRegions[0].holes.length,
        2
    );

    for (const space of floor.spaces) {

        near(space.usableArea, 87.296875);
    }
});


test("5. Rejects insufficient net usable room area", () => {

    const result = finalizeWallGeometry(fixture({

        minimumArea: 100
    }));

    successful(result);

    assert.equal(
        result.satisfiesUsableRequirements,
        false
    );

    assert.equal(result.isReadyForOpenings, false);

    assert.ok(result.warnings.some(

        warning => warning.code ===
            "INSUFFICIENT_USABLE_ROOM_AREA"
    ));
});


test("6. Detects walls extending outside buildable geometry", () => {

    const result = finalizeWallGeometry(fixture({

        spaces: [

            room(
                "boundary-room",
                rectangle(0, 5, 10, 15)
            )
        ]
    }));

    successful(result);

    assert.equal(
        result.isInsideBuildableRegion,
        false
    );

    assert.equal(result.isReadyForOpenings, false);

    assert.ok(
        result.floors[0].outsideBuildableArea > 0
    );
});


test("7. Keeps enclosed void-facing walls unresolved", () => {

    const result = finalizeWallGeometry(fixture({

        spaces: [

            room(
                "south",
                rectangle(5, 5, 25, 10)
            ),

            room(
                "north",
                rectangle(5, 20, 25, 25)
            ),

            room(
                "west",
                rectangle(5, 10, 10, 20)
            ),

            room(
                "east",
                rectangle(20, 10, 25, 20)
            )
        ]
    }));

    successful(result);

    assert.equal(result.isComplete, false);

    assert.equal(result.isReadyForOpenings, false);

    assert.equal(
        result.summary.totalUsableSpaceArea,
        null
    );
});


test("8. Does not connect separate buildings", () => {

    const result = finalizeWallGeometry(fixture({

        spaces: [

            room(
                "first",
                rectangle(5, 5, 15, 15)
            ),

            room(
                "second",
                rectangle(20, 20, 30, 30)
            )
        ]
    }));

    successful(result);

    assert.equal(
        result.floors[0].wallRegions.length,
        2
    );
});


test("9. Supports metric measurement units", () => {

    const result = finalizeWallGeometry(fixture({

        unit: "m"
    }));

    successful(result);

    assert.equal(result.unit, "m");

    assert.equal(result.areaUnit, "m2");

    near(

        result.floors[0].spaces[0].usableArea,

        (10 - 0.2286) ** 2
    );
});


test("10. Processes multiple floors independently", () => {

    const result = finalizeWallGeometry(fixture({

        floorCount: 2
    }));

    successful(result);

    assert.equal(result.floors.length, 2);

    assert.equal(result.summary.totalWalls, 8);

    near(
        result.summary.totalUsableSpaceArea,
        171.125
    );
});


test("11. Rejects invalid overlapping room layouts", () => {

    const result = finalizeWallGeometry(fixture({

        spaces: [

            room(
                "first",
                rectangle(5, 5, 15, 15)
            ),

            room(
                "second",
                rectangle(10, 10, 20, 20)
            )
        ]
    }));

    assert.equal(result.isSuccessful, false);

    assert.equal(result.isReadyForOpenings, false);
});


test("12. Preserves inputs and produces deterministic results", () => {

    const input = fixture();

    const original = structuredClone(input);

    const first = finalizeWallGeometry(input);

    const second = finalizeWallGeometry(input);

    successful(first);

    successful(second);

    assert.deepEqual(input, original);

    assert.deepEqual(first, second);

    assert.equal(first.isStructurallyVerified, false);
});
