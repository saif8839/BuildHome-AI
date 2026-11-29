
import test from "node:test";

import assert from "node:assert/strict";

import {
    generateOpenings,
    DEFAULT_OPENING_OPTIONS
} from "../services/openingGenerationService.js";


// ==========================================
// FIXTURES
// ==========================================

const rectangle = (x1, y1, x2, y2) => [

    { x: x1, y: y1 },

    { x: x2, y: y1 },

    { x: x2, y: y2 },

    { x: x1, y: y2 }
];


const room = (
    id,
    spaceType,
    boundary
) => ({

    id,

    name: id,

    spaceType,

    boundary,

    notes: ""
});


const fixture = ({

    unit = "ft",

    floorCount = 1,

    floorHeight = unit === "ft" ? 10 : 3,

    spaces = [

        room(
            "living",
            "living_room",
            rectangle(5, 5, 20, 20)
        ),

        room(
            "bedroom",
            "bedroom",
            rectangle(20, 5, 35, 20)
        )
    ]

} = {}) => {

    const boundary = rectangle(0, 0, 50, 50);

    return {

        blueprint: {

            buildingType: "residential",

            plot: {

                unit,

                boundary,

                roadEdgeIndex: 0
            },

            geometry: {

                plotArea: 2500,

                buildableArea: 2500,

                setbackArea: 0,

                buildablePercentage: 100,

                buildableRegions: [

                    {

                        boundary,

                        holes: [],

                        area: 2500
                    }
                ]
            },

            requirements: {

                floors: floorCount,

                totalOccupancy: 2,

                spaces: [

                    {

                        spaceType: spaces[0].spaceType,

                        quantity: 1,

                        minimumArea: 1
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

                    floorHeight,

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

        Number.isFinite(actual) &&

        Math.abs(actual - expected) < 0.00001,

        `Expected ${expected}, received ${actual}`
    );
};


const getOpenings = result =>

    result.floors.flatMap(
        floor => floor.openings
    );


// ==========================================
// TESTS
// ==========================================

test("1. Generates a complete single-floor opening layout", () => {

    const result = generateOpenings(fixture());

    successful(result);

    assert.equal(result.isReadyForBlueprint, true);

    assert.equal(result.summary.totalDoors, 2);

    assert.equal(result.summary.totalWindows, 2);

    assert.equal(result.summary.totalOpenings, 4);
});


test("2. Generates an exterior main entrance", () => {

    const result = generateOpenings(fixture());

    successful(result);

    const entrance = getOpenings(result).find(

        opening => opening.subtype === "main_entrance"
    );

    assert.ok(entrance);

    assert.equal(entrance.connectsToExterior, true);

    assert.deepEqual(
        entrance.connectedSpaceIds,
        ["living-0"]
    );

    near(entrance.width, 3.5);

    near(entrance.height, 7);
});


test("3. Generates an interior door connecting rooms", () => {

    const result = generateOpenings(fixture());

    successful(result);

    const door = getOpenings(result).find(

        opening => opening.subtype === "interior_door"
    );

    assert.ok(door);

    near(door.width, 3);

    assert.equal(
        door.connectedSpaceIds.length,
        2
    );

    assert.equal(door.connectsToExterior, false);

    assert.equal(result.isConnected, true);
});


test("4. Generates bathroom-specific doors and windows", () => {

    const result = generateOpenings(fixture({

        spaces: [

            room(
                "living",
                "living_room",
                rectangle(5, 5, 20, 20)
            ),

            room(
                "bathroom",
                "bathroom",
                rectangle(20, 5, 28, 13)
            )
        ]
    }));

    successful(result);

    const openings = getOpenings(result);

    const door = openings.find(

        opening => opening.subtype === "bathroom_door"
    );

    const window = openings.find(

        opening => opening.subtype === "bathroom_window"
    );

    assert.ok(door);

    assert.ok(window);

    near(door.width, 2.5);

    near(window.width, 2);

    near(window.height, 2);

    near(window.sillHeight, 5);
});


test("5. Places windows only on exterior walls", () => {

    const result = generateOpenings(fixture());

    successful(result);

    for (const floor of result.floors) {

        for (const wall of floor.walls) {

            for (const opening of wall.openings) {

                if (opening.type === "window") {

                    assert.equal(
                        wall.wallType,
                        "exterior"
                    );

                    near(opening.width, 4);

                    near(opening.height, 4);
                }
            }
        }
    }
});


test("6. Preserves wall-end clearance and opening separation", () => {

    const result = generateOpenings(fixture());

    successful(result);

    for (const floor of result.floors) {

        for (const wall of floor.walls) {

            const openings = [...wall.openings].sort(

                (a, b) =>
                    a.startOffset - b.startOffset
            );

            for (let i = 0; i < openings.length; i++) {

                const opening = openings[i];

                assert.ok(

                    opening.startOffset >=
                        0.75 - 0.000001
                );

                assert.ok(

                    opening.endOffset <=
                        wall.length - 0.75 + 0.000001
                );

                if (i > 0) {

                    assert.ok(

                        opening.startOffset -
                        openings[i - 1].endOffset >=

                        0.75 - 0.000001
                    );
                }
            }
        }
    }
});


test("7. Reports inaccessible disconnected rooms", () => {

    const result = generateOpenings(fixture({

        spaces: [

            room(
                "living",
                "living_room",
                rectangle(5, 5, 15, 15)
            ),

            room(
                "bedroom",
                "bedroom",
                rectangle(25, 25, 35, 35)
            )
        ]
    }));

    successful(result);

    assert.equal(result.isConnected, false);

    assert.equal(result.isReadyForBlueprint, false);

    assert.ok(

        result.floors[0]
            .connectivity
            .inaccessibleSpaceIds
            .includes("bedroom-0")
    );
});


test("8. Does not place oversized openings on short walls", () => {

    const result = generateOpenings(fixture({

        spaces: [

            room(
                "living",
                "living_room",
                rectangle(5, 5, 9, 9)
            )
        ]
    }));

    successful(result);

    assert.equal(result.summary.totalDoors, 0);

    assert.equal(result.summary.totalWindows, 0);

    assert.equal(result.isReadyForBlueprint, false);
});


test("9. Rejects openings that exceed floor height", () => {

    const result = generateOpenings(fixture({

        floorHeight: 6
    }));

    successful(result);

    assert.equal(result.summary.totalDoors, 0);

    assert.equal(result.isReadyForBlueprint, false);
});


test("10. Supports metric dimensions", () => {

    const result = generateOpenings(fixture({

        unit: "m"
    }));

    successful(result);

    const entrance = getOpenings(result).find(

        opening => opening.subtype === "main_entrance"
    );

    assert.ok(entrance);

    near(entrance.width, 1.0668);

    near(entrance.height, 2.1336);

    assert.equal(result.unit, "m");
});


test("11. Supports custom dimensions without changing defaults", () => {

    const result = generateOpenings({

        ...fixture(),

        customOptions: {

            entranceWidth: 4,

            interiorDoorWidth: 3.5
        }
    });

    successful(result);

    const openings = getOpenings(result);

    near(

        openings.find(
            opening => opening.subtype === "main_entrance"
        ).width,

        4
    );

    near(

        openings.find(
            opening => opening.subtype === "interior_door"
        ).width,

        3.5
    );

    assert.equal(

        DEFAULT_OPENING_OPTIONS.entranceWidth,

        3.5
    );
});


test("12. Rejects invalid opening options", () => {

    const result = generateOpenings({

        ...fixture(),

        customOptions: {

            entranceWidth: -1
        }
    });

    assert.equal(result.isSuccessful, false);

    assert.equal(result.isReadyForBlueprint, false);
});


test("13. Blocks openings when wall geometry is invalid", () => {

    const result = generateOpenings(fixture({

        spaces: [

            room(
                "living",
                "living_room",
                rectangle(0, 5, 15, 20)
            )
        ]
    }));

    assert.equal(result.isSuccessful, false);

    assert.equal(

        result.status,

        "wall_geometry_not_ready"
    );

    assert.equal(result.isReadyForBlueprint, false);
});


test("14. Requires vertical access validation for multiple floors", () => {

    const result = generateOpenings(fixture({

        floorCount: 2
    }));

    successful(result);

    assert.equal(result.floors.length, 2);

    assert.equal(

        result.requiresVerticalAccessValidation,

        true
    );

    assert.equal(result.isReadyForBlueprint, false);

    assert.ok(result.warnings.some(

        warning => warning.code ===
            "MISSING_STAIRCASE_ACCESS"
    ));
});


test("15. Produces renderable opening coordinates", () => {

    const result = generateOpenings(fixture());

    successful(result);

    for (const opening of getOpenings(result)) {

        assert.equal(opening.boundary.length, 4);

        near(

            Math.hypot(

                opening.end.x - opening.start.x,

                opening.end.y - opening.start.y
            ),

            opening.width
        );

        assert.ok(Number.isFinite(opening.center.x));

        assert.ok(Number.isFinite(opening.center.y));
    }

    assert.ok(

        result.floors[0].wallRegionsWithDoors.length > 0
    );
});


test("16. Preserves inputs and produces deterministic results", () => {

    const input = fixture();

    const original = structuredClone(input);

    const first = generateOpenings(input);

    const second = generateOpenings(input);

    successful(first);

    successful(second);

    assert.deepEqual(input, original);

    assert.deepEqual(first, second);

    assert.equal(first.isStructurallyVerified, false);
});
