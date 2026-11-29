
import test from "node:test";

import assert from "node:assert/strict";

import {

    DEFAULT_ARCHITECTURAL_OPTIONS,

    generateArchitecturalBlueprint

} from "../services/architecturalBlueprintService.js";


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


const standardRooms = () => [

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
];


const roomsWithStaircase = () => [

    ...standardRooms(),

    room(

        "stairs",

        "staircase",

        rectangle(5, 20, 15, 30)
    )
];


const fixture = ({

    unit = "ft",

    floorCount = 1,

    spaces = standardRooms(),

    floorSpaces = null

} = {}) => {

    const boundary =
        rectangle(0, 0, 50, 50);

    return {

        blueprint: {

            buildingType: "residential",

            plot: {

                unit,

                boundary,

                roadEdgeIndex: 0,

                setbacks: []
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

                totalOccupancy: 4,

                spaces: [

                    {

                        spaceType: "living_room",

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

                    floorHeight:

                        unit === "ft" ? 10 : 3,

                    spaces: (

                        floorSpaces?.[floorIndex] ??
                        spaces

                    ).map(space => ({

                        ...structuredClone(space),

                        id: `${space.id}-${floorIndex}`
                    }))
                })
            ),

            designNotes: [

                "Conceptual residential layout."
            ],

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


// ==========================================
// TESTS
// ==========================================

test("1. Generates a complete single-floor architectural blueprint", () => {

    const result =
        generateArchitecturalBlueprint(fixture());

    successful(result);

    assert.equal(
        result.isRenderable,
        true
    );

    assert.equal(
        result.isReadyForBlueprint,
        true
    );

    assert.equal(

        result.status,

        "architectural_blueprint_ready"
    );

    assert.equal(
        result.summary.totalDoors,
        2
    );

    assert.equal(
        result.summary.totalWindows,
        2
    );
});


test("2. Provides standardized render-ready geometry", () => {

    const result =
        generateArchitecturalBlueprint(fixture());

    successful(result);

    const blueprint = result.blueprint;

    const floor = blueprint.floors[0];

    assert.equal(
        blueprint.schemaVersion,
        "1.0"
    );

    assert.equal(
        blueprint.plot.boundary.length,
        4
    );

    assert.ok(
        blueprint.buildableGeometry.regions.length
    );

    assert.ok(floor.walls.length);

    assert.ok(floor.wallRegions.length);

    assert.ok(floor.wallRegionsWithDoors.length);

    assert.ok(floor.spaces.length);

    assert.ok(floor.openings.length);

    assert.equal(
        blueprint.coordinateSystem.zAxis,
        "up"
    );
});


test("3. Calculates floor and opening elevations", () => {

    const result =
        generateArchitecturalBlueprint(fixture({

            floorCount: 2,

            spaces: roomsWithStaircase()
        }));

    successful(result);

    const [ground, upper] =
        result.blueprint.floors;

    assert.equal(
        ground.baseElevation,
        0
    );

    assert.equal(
        ground.topElevation,
        10
    );

    assert.equal(
        upper.baseElevation,
        10
    );

    assert.equal(
        upper.topElevation,
        20
    );

    assert.equal(
        result.summary.totalBuildingHeight,
        20
    );

    for (const opening of upper.openings) {

        assert.equal(

            opening.baseElevation,

            10 + opening.sillHeight
        );

        assert.equal(

            opening.topElevation,

            10 + opening.headHeight
        );
    }
});


test("4. Accepts aligned staircases across adjacent floors", () => {

    const result =
        generateArchitecturalBlueprint(fixture({

            floorCount: 2,

            spaces: roomsWithStaircase()
        }));

    successful(result);

    const verticalAccess =
        result.blueprint.verticalAccess;

    assert.equal(
        verticalAccess.isRequired,
        true
    );

    assert.equal(
        verticalAccess.isValid,
        true
    );

    assert.equal(
        verticalAccess.connections.length,
        1
    );

    assert.equal(

        verticalAccess.connections[0]
            .alignmentPercentage,

        100
    );

    assert.equal(
        result.isReadyForBlueprint,
        true
    );
});


test("5. Rejects missing staircase access on multi-floor buildings", () => {

    const result =
        generateArchitecturalBlueprint(fixture({

            floorCount: 2
        }));

    successful(result);

    assert.equal(
        result.isRenderable,
        true
    );

    assert.equal(
        result.isReadyForBlueprint,
        false
    );

    assert.equal(

        result.blueprint.verticalAccess.isValid,

        false
    );

    assert.ok(result.warnings.some(

        warning => warning.code ===
            "STAIRCASE_ALIGNMENT_FAILED"
    ));
});


test("6. Rejects misaligned staircase geometry", () => {

    const upperRooms = [

        ...standardRooms(),

        room(

            "stairs",

            "staircase",

            rectangle(25, 20, 35, 30)
        )
    ];

    const result =
        generateArchitecturalBlueprint(fixture({

            floorCount: 2,

            floorSpaces: [

                roomsWithStaircase(),

                upperRooms
            ]
        }));

    successful(result);

    assert.equal(

        result.blueprint.verticalAccess.isValid,

        false
    );

    assert.equal(
        result.isReadyForBlueprint,
        false
    );
});


test("7. Validates access across three floors", () => {

    const result =
        generateArchitecturalBlueprint(fixture({

            floorCount: 3,

            spaces: roomsWithStaircase()
        }));

    successful(result);

    assert.equal(

        result.summary.totalStaircaseConnections,

        2
    );

    assert.equal(

        result.blueprint
            .buildingConnectivity
            .isConnected,

        true
    );

    assert.equal(

        result.summary.totalInaccessibleSpaces,

        0
    );

    assert.equal(
        result.isReadyForBlueprint,
        true
    );
});


test("8. Rejects inaccessible rooms while preserving preview geometry", () => {

    const result =
        generateArchitecturalBlueprint(fixture({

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

    assert.equal(
        result.isRenderable,
        true
    );

    assert.equal(
        result.isReadyForBlueprint,
        false
    );

    assert.equal(

        result.readiness.hasBuildingConnectivity,

        false
    );

    assert.ok(

        result.blueprint
            .buildingConnectivity
            .inaccessibleSpaceIds
            .includes("bedroom-0")
    );
});


test("9. Rejects invalid physical wall geometry", () => {

    const result =
        generateArchitecturalBlueprint(fixture({

            spaces: [

                room(

                    "living",

                    "living_room",

                    rectangle(0, 5, 15, 20)
                )
            ]
        }));

    assert.equal(
        result.isSuccessful,
        false
    );

    assert.equal(
        result.isRenderable,
        false
    );

    assert.equal(
        result.isReadyForBlueprint,
        false
    );

    assert.equal(
        result.blueprint,
        null
    );
});


test("10. Blocks readiness when required windows cannot fit", () => {

    const result =
        generateArchitecturalBlueprint({

            ...fixture(),

            openingOptions: {

                windowWidth: 100
            }
        });

    successful(result);

    assert.equal(

        result.readiness.hasRequiredWindows,

        false
    );

    assert.equal(
        result.isReadyForBlueprint,
        false
    );

    assert.equal(
        result.summary.totalWindows,
        0
    );
});


test("11. Supports metric blueprint geometry", () => {

    const result =
        generateArchitecturalBlueprint(fixture({

            unit: "m"
        }));

    successful(result);

    assert.equal(
        result.unit,
        "m"
    );

    assert.equal(
        result.areaUnit,
        "m2"
    );

    assert.equal(
        result.summary.totalBuildingHeight,
        3
    );

    assert.equal(
        result.isReadyForBlueprint,
        true
    );
});


test("12. Rejects invalid architectural options", () => {

    const result =
        generateArchitecturalBlueprint({

            ...fixture(),

            customOptions: {

                minimumStaircaseOverlapPercentage: 110
            }
        });

    assert.equal(
        result.isSuccessful,
        false
    );

    assert.match(

        result.errors[0],

        /staircase overlap percentage/i
    );

    assert.equal(

        DEFAULT_ARCHITECTURAL_OPTIONS
            .minimumStaircaseOverlapPercentage,

        90
    );
});


test("13. Preserves original inputs and produces deterministic output", () => {

    const input = fixture();

    const original = structuredClone(input);

    const first =
        generateArchitecturalBlueprint(input);

    const second =
        generateArchitecturalBlueprint(input);

    successful(first);

    successful(second);

    assert.deepEqual(input, original);

    assert.deepEqual(first, second);
});


test("14. Never claims structural or regulatory verification", () => {

    const result =
        generateArchitecturalBlueprint(fixture());

    successful(result);

    assert.equal(
        result.isStructurallyVerified,
        false
    );

    assert.equal(
        result.isBuildingCodeVerified,
        false
    );

    assert.ok(
        result.blueprint.limitations.length > 0
    );
});


test("15. Does not treat disconnected upper staircases as exterior access", () => {

    const upperRooms = [

        ...standardRooms(),

        room(

            "stairs",

            "staircase",

            rectangle(25, 25, 35, 35)
        )
    ];

    const result =
        generateArchitecturalBlueprint(fixture({

            floorCount: 2,

            floorSpaces: [

                roomsWithStaircase(),

                upperRooms
            ]
        }));

    successful(result);

    assert.equal(

        result.blueprint
            .buildingConnectivity
            .isConnected,

        false
    );

    assert.ok(

        result.blueprint
            .buildingConnectivity
            .inaccessibleSpaceIds
            .includes("stairs-1")
    );

    assert.equal(
        result.isReadyForBlueprint,
        false
    );
});



// ==========================================
// ARCHITECTURAL CONNECTIVITY REGRESSION TESTS
// ==========================================

const createHallwayRegressionFixture = ({

    hallwayWidth = 4,

    unit = "ft"

} = {}) => {

    const hallwayRight = 23;

    const hallwayLeft =
        hallwayRight - hallwayWidth;

    const scale =
        unit === "m" ? 0.3048 : 1;

    const scaledRectangle = (
        x1, y1, x2, y2
    ) => rectangle(

        x1 * scale,

        y1 * scale,

        x2 * scale,

        y2 * scale

    );

    const input = fixture({

        unit,

        spaces: [

            room(
                "living",
                "living_room",
                scaledRectangle(5, 5, 23, 19)
            ),

            room(
                "kitchen",
                "kitchen",
                scaledRectangle(23, 5, 35, 19)
            ),

            room(
                "bedroom_1",
                "bedroom",
                scaledRectangle(
                    5, 19, hallwayLeft, 31
                )
            ),

            room(
                "hallway",
                "hallway",
                scaledRectangle(
                    hallwayLeft, 19, 23, 31
                )
            ),

            room(
                "bathroom_1",
                "bathroom",
                scaledRectangle(23, 19, 35, 25)
            ),

            room(
                "bathroom_2",
                "bathroom",
                scaledRectangle(23, 25, 35, 31)
            ),

            room(
                "bedroom_2",
                "bedroom",
                scaledRectangle(5, 31, 23, 45)
            )

        ]

    });

    const plotBoundary = scaledRectangle(
        0, 0, 50, 50
    );

    const plotArea =
        2500 * scale * scale;

    input.blueprint.plot.boundary =
        plotBoundary;

    input.blueprint.geometry.plotArea =
        plotArea;

    input.blueprint.geometry.buildableArea =
        plotArea;

    input.blueprint.geometry.buildableRegions = [

        {

            boundary: structuredClone(
                plotBoundary
            ),

            holes: [],

            area: plotArea

        }

    ];

    input.blueprint.requirements.spaces = [

        {

            spaceType: "living_room",

            quantity: 1,

            minimumArea: 180 * scale * scale

        },

        {

            spaceType: "kitchen",

            quantity: 1,

            minimumArea: 100 * scale * scale

        },

        {

            spaceType: "bedroom",

            quantity: 2,

            minimumArea: 120 * scale * scale

        },

        {

            spaceType: "bathroom",

            quantity: 2,

            minimumArea: 40 * scale * scale

        }

    ];

    input.generatedLayout.floors[0].floorHeight =
        10 * scale;

    return input;

};


const findConnectingDoor = (
    result,
    firstSpaceId,
    secondSpaceId
) => {

    return result.blueprint.floors[0]
        .openings.find(opening =>

            opening.type === "door" &&

            opening.connectedSpaceIds.includes(
                firstSpaceId
            ) &&

            opening.connectedSpaceIds.includes(
                secondSpaceId
            )

        );

};


// ==========================================
// TEST 16
// ==========================================

test("16. Rejects a standard door connection on a 4 ft shared wall", () => {

    const result = generateArchitecturalBlueprint(

        createHallwayRegressionFixture({

            hallwayWidth: 4

        })

    );

    successful(result);

    assert.equal(
        result.isRenderable,
        true
    );

    assert.equal(
        result.isReadyForBlueprint,
        false
    );

    assert.equal(
        result.readiness.hasFloorConnectivity,
        false
    );

    assert.equal(
        result.readiness.hasBuildingConnectivity,
        false
    );

    assert.equal(
        result.readiness.hasRequiredWindows,
        true
    );

    assert.equal(

        findConnectingDoor(
            result,
            "living-0",
            "hallway-0"
        ),

        undefined

    );

    assert.deepEqual(

        [
            ...result.blueprint
                .buildingConnectivity
                .inaccessibleSpaceIds
        ].sort(),

        [
            "bathroom_2-0",
            "bedroom_2-0",
            "hallway-0"
        ].sort()

    );

    assert.equal(
        result.summary.totalInaccessibleSpaces,
        3
    );

    assert.ok(

        result.warnings.some(warning =>

            warning.code === "INACCESSIBLE_SPACE" &&

            warning.spaceId === "hallway-0"

        )

    );

});


// ==========================================
// TEST 17
// ==========================================

test("17. Accepts a standard door connection on a 4.5 ft shared wall", () => {

    const result = generateArchitecturalBlueprint(

        createHallwayRegressionFixture({

            hallwayWidth: 4.5

        })

    );

    successful(result);

    const door = findConnectingDoor(

        result,

        "living-0",

        "hallway-0"

    );

    assert.ok(
        door,
        "Expected a door on the 4.5 ft shared wall."
    );

    assert.ok(

        Math.abs(door.width - 3) < 0.000001

    );

    const wall = result.blueprint.floors[0]
        .walls.find(item => item.id === door.wallId);

    assert.ok(wall);

    assert.ok(

        Math.abs(wall.length - 4.5) < 0.000001

    );

    assert.ok(

        door.startOffset >= 0.75 - 0.000001

    );

    assert.ok(

        wall.length - door.endOffset >=
            0.75 - 0.000001

    );

    assert.equal(
        result.summary.totalInaccessibleSpaces,
        0
    );

    assert.equal(
        result.isReadyForBlueprint,
        true
    );

});


// ==========================================
// TEST 18
// ==========================================

test("18. Resolves live hallway connectivity regression using a 5 ft hallway", () => {

    const originalInput =
        createHallwayRegressionFixture({

            hallwayWidth: 4

        });

    const correctedInput =
        createHallwayRegressionFixture({

            hallwayWidth: 5

        });

    const originalSnapshot =
        structuredClone(originalInput);

    const original = generateArchitecturalBlueprint(
        originalInput
    );

    const corrected = generateArchitecturalBlueprint(
        correctedInput
    );

    successful(original);

    successful(corrected);

    assert.equal(
        original.isReadyForBlueprint,
        false
    );

    assert.equal(
        original.summary.totalInaccessibleSpaces,
        3
    );

    assert.equal(
        corrected.isReadyForBlueprint,
        true
    );

    assert.equal(
        corrected.isRenderable,
        true
    );

    assert.equal(
        corrected.status,
        "architectural_blueprint_ready"
    );

    assert.equal(
        corrected.summary.totalSpaces,
        7
    );

    assert.equal(
        corrected.summary.totalDoors,
        7
    );

    assert.equal(
        corrected.summary.totalWindows,
        6
    );

    assert.equal(
        corrected.summary.totalInaccessibleSpaces,
        0
    );

    assert.equal(
        corrected.summary.totalSpacesWithoutWindows,
        0
    );

    assert.equal(
        corrected.errors.length,
        0
    );

    assert.equal(
        corrected.warnings.length,
        0
    );

    assert.equal(
        corrected.readiness.hasFloorConnectivity,
        true
    );

    assert.equal(
        corrected.readiness.hasBuildingConnectivity,
        true
    );

    assert.equal(
        corrected.readiness.hasRequiredWindows,
        true
    );

    assert.ok(

        findConnectingDoor(
            corrected,
            "living-0",
            "hallway-0"
        )

    );

    assert.ok(

        findConnectingDoor(
            corrected,
            "hallway-0",
            "bedroom_2-0"
        )

    );

    assert.deepEqual(

        originalInput,

        originalSnapshot

    );

});


// ==========================================
// TEST 19
// ==========================================

test("19. Preserves required net usable room areas after hallway correction", () => {

    const originalInput =
        createHallwayRegressionFixture({

            hallwayWidth: 4

        });

    const correctedInput =
        createHallwayRegressionFixture({

            hallwayWidth: 5

        });

    const original = generateArchitecturalBlueprint(
        originalInput
    );

    const corrected = generateArchitecturalBlueprint(
        correctedInput
    );

    successful(original);

    successful(corrected);

    assert.equal(
        corrected.isReadyForBlueprint,
        true
    );

    assert.ok(

        Math.abs(

            original.summary.totalUsableSpaceArea -

            corrected.summary.totalUsableSpaceArea

        ) < 0.000001,

        "Hallway correction changed total usable area."

    );

    const spaces =
        corrected.blueprint.floors[0].spaces;

    const requirements = [

        { id: "living-0", minimumArea: 180 },

        { id: "kitchen-0", minimumArea: 100 },

        { id: "bedroom_1-0", minimumArea: 120 },

        { id: "bedroom_2-0", minimumArea: 120 },

        { id: "bathroom_1-0", minimumArea: 40 },

        { id: "bathroom_2-0", minimumArea: 40 }

    ];

    for (const requirement of requirements) {

        const space = spaces.find(

            item => item.id === requirement.id

        );

        assert.ok(

            space,

            `Missing space: ${requirement.id}`

        );

        assert.ok(

            Array.isArray(space.usableRegions) &&

            space.usableRegions.length > 0

        );

        const usableArea = space.usableRegions.reduce(

            (total, region) => total + region.area,

            0

        );

        assert.ok(

            Number.isFinite(usableArea),

            `Invalid usable area: ${requirement.id}`

        );

        assert.ok(

            usableArea >=
                requirement.minimumArea - 0.000001,

            `${requirement.id} has insufficient usable area.`

        );

    }

});


// ==========================================
// TEST 20
// ==========================================

test("20. Enforces equivalent hallway connectivity constraints in metric layouts", () => {

    const original = generateArchitecturalBlueprint(

        createHallwayRegressionFixture({

            hallwayWidth: 4,

            unit: "m"

        })

    );

    const corrected = generateArchitecturalBlueprint(

        createHallwayRegressionFixture({

            hallwayWidth: 5,

            unit: "m"

        })

    );

    successful(original);

    successful(corrected);

    assert.equal(
        original.unit,
        "m"
    );

    assert.equal(
        corrected.unit,
        "m"
    );

    assert.equal(
        corrected.areaUnit,
        "m2"
    );

    assert.equal(
        original.isReadyForBlueprint,
        false
    );

    assert.equal(
        original.summary.totalInaccessibleSpaces,
        3
    );

    assert.equal(
        corrected.isReadyForBlueprint,
        true
    );

    assert.equal(
        corrected.summary.totalInaccessibleSpaces,
        0
    );

    assert.equal(
        corrected.summary.totalDoors,
        7
    );

    assert.equal(
        corrected.summary.totalWindows,
        6
    );

    const door = findConnectingDoor(

        corrected,

        "living-0",

        "hallway-0"

    );

    assert.ok(door);

    assert.ok(

        Math.abs(door.width - 0.9144) < 0.000001

    );

    const wall = corrected.blueprint.floors[0]
        .walls.find(item => item.id === door.wallId);

    assert.ok(wall);

    assert.ok(

        Math.abs(wall.length - 1.524) < 0.000001

    );

    assert.ok(

        door.startOffset >= 0.2286 - 0.000001

    );

    assert.ok(

        wall.length - door.endOffset >=
            0.2286 - 0.000001

    );

    assert.equal(
        corrected.isStructurallyVerified,
        false
    );

    assert.equal(
        corrected.isBuildingCodeVerified,
        false
    );

});