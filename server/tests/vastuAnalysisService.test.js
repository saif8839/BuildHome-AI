
import test from "node:test";

import assert from "node:assert/strict";

import {

    generateVastuZones,

    generateVastuReport

} from "../services/vastuAnalysisService.js";


// ==========================================
// TEST FIXTURES
// ==========================================

const rectangle = (
    minX,
    minY,
    maxX,
    maxY
) => [

    { x: minX, y: minY },

    { x: maxX, y: minY },

    { x: maxX, y: maxY },

    { x: minX, y: maxY }

];


const createSpace = (
    id,
    spaceType,
    minX,
    minY,
    maxX,
    maxY
) => ({

    id,

    name: id,

    spaceType,

    usableRegions: [

        {

            boundary: rectangle(

                minX,

                minY,

                maxX,

                maxY

            ),

            holes: []

        }

    ]

});


const createFixture = () => ({

    blueprint: {

        plot: {

            unit: "ft"

        },

        vastu: {

            enabled: true,

            priority: "balanced",

            spacePreferences: []

        }

    },

    architecturalBlueprint: {

        unit: "ft",

        floors: [

            {

                floorIndex: 0,

                wallRegions: [],

                spaces: [

                    createSpace(
                        "guest_1",
                        "guest_bedroom",
                        0, 20, 10, 30
                    ),

                    createSpace(
                        "puja_1",
                        "puja_room",
                        20, 20, 30, 30
                    ),

                    createSpace(
                        "bedroom_1",
                        "bedroom",
                        0, 0, 10, 10
                    ),

                    createSpace(
                        "kitchen_1",
                        "kitchen",
                        20, 0, 30, 10
                    ),

                    createSpace(
                        "courtyard_1",
                        "courtyard",
                        10, 10, 20, 20
                    )

                ]

            }

        ]

    }

});


const getRoom = (report, id) =>

    report.floors[0].roomAnalysis.find(
        room => room.spaceId === id
    );


// ==========================================
// TEST 1
// ==========================================

test(
    "1. Disabled Vastu returns null",
    () => {

        const fixture = createFixture();

        fixture.blueprint.vastu.enabled = false;

        assert.equal(

            generateVastuReport(fixture),

            null

        );

    }
);


// ==========================================
// TEST 2
// ==========================================

test(
    "2. Missing Vastu preferences return null",
    () => {

        const fixture = createFixture();

        delete fixture.blueprint.vastu;

        assert.equal(

            generateVastuReport(fixture),

            null

        );

    }
);


// ==========================================
// TEST 3
// ==========================================

test(
    "3. Enabled Vastu generates nine zones",
    () => {

        const report =
            generateVastuReport(createFixture());

        assert.equal(report.isSuccessful, true);

        assert.equal(report.mandalaType, "3x3");

        assert.equal(
            report.floors[0].zones.length,
            9
        );

        const totalArea =

            report.floors[0].zones.reduce(

                (total, zone) =>
                    total + zone.area,

                0

            );

        assert.equal(totalArea, 900);

    }
);


// ==========================================
// TEST 4
// ==========================================

test(
    "4. Southeast kitchen is associated with Agni",
    () => {

        const report =
            generateVastuReport(createFixture());

        const room = getRoom(
            report,
            "kitchen_1"
        );

        assert.equal(
            room.actualDirection,
            "southeast"
        );

        assert.equal(room.zoneName, "Agni");

        assert.equal(room.isAligned, true);

        assert.equal(
            room.preferredPercentage,
            100
        );

    }
);


// ==========================================
// TEST 5
// ==========================================

test(
    "5. Northwest guest bedroom is associated with Vayu",
    () => {

        const report =
            generateVastuReport(createFixture());

        const room = getRoom(
            report,
            "guest_1"
        );

        assert.equal(
            room.actualDirection,
            "northwest"
        );

        assert.equal(room.zoneName, "Vayu");

        assert.equal(room.isAligned, true);

    }
);


// ==========================================
// TEST 6
// ==========================================

test(
    "6. Northeast puja room is associated with Ishanya",
    () => {

        const report =
            generateVastuReport(createFixture());

        const room = getRoom(
            report,
            "puja_1"
        );

        assert.equal(
            room.actualDirection,
            "northeast"
        );

        assert.equal(room.zoneName, "Ishanya");

        assert.equal(room.isAligned, true);

    }
);


// ==========================================
// TEST 7
// ==========================================

test(
    "7. Southwest bedroom is associated with Nairitya",
    () => {

        const report =
            generateVastuReport(createFixture());

        const room = getRoom(
            report,
            "bedroom_1"
        );

        assert.equal(
            room.actualDirection,
            "southwest"
        );

        assert.equal(room.zoneName, "Nairitya");

        assert.equal(room.isAligned, true);

    }
);


// ==========================================
// TEST 8
// ==========================================

test(
    "8. Central courtyard remains unoccupied",
    () => {

        const report =
            generateVastuReport(createFixture());

        const center =
            report.floors[0].brahmasthan;

        assert.equal(center.name, "Brahmasthan");

        assert.equal(center.isOpen, true);

        assert.equal(center.area, 100);

        assert.equal(
            center.occupiedPercentage,
            0
        );

        assert.equal(
            center.isOpenToSkyVerified,
            false
        );

    }
);


// ==========================================
// TEST 9
// ==========================================

test(
    "9. Occupied Brahmasthan is detected",
    () => {

        const fixture = createFixture();

        fixture.architecturalBlueprint
            .floors[0].spaces.push(

                createSpace(
                    "living_1",
                    "living_room",
                    10, 10, 20, 20
                )

            );

        const report =
            generateVastuReport(fixture);

        const center =
            report.floors[0].brahmasthan;

        assert.equal(center.isOpen, false);

        assert.equal(
            center.occupiedPercentage,
            100
        );

        assert.equal(
            center.status,
            "occupied"
        );

    }
);


// ==========================================
// TEST 10
// ==========================================

test(
    "10. Partial Brahmasthan occupancy is calculated",
    () => {

        const fixture = createFixture();

        fixture.architecturalBlueprint
            .floors[0].spaces.push(

                createSpace(
                    "storage_1",
                    "storage",
                    10, 10, 15, 20
                )

            );

        const report =
            generateVastuReport(fixture);

        const center =
            report.floors[0].brahmasthan;

        assert.equal(
            center.occupiedPercentage,
            50
        );

        assert.equal(
            center.status,
            "partially_occupied"
        );

    }
);


// ==========================================
// TEST 11
// ==========================================

test(
    "11. Physical walls count toward central occupancy",
    () => {

        const fixture = createFixture();

        fixture.architecturalBlueprint
            .floors[0].wallRegions.push({

                boundary:
                    rectangle(10, 10, 11, 20),

                holes: []

            });

        const report =
            generateVastuReport(fixture);

        const center =
            report.floors[0].brahmasthan;

        assert.equal(center.wallArea, 10);

        assert.equal(
            center.occupiedPercentage,
            10
        );

        assert.equal(center.isOpen, false);

    }
);


// ==========================================
// TEST 12
// ==========================================

test(
    "12. Custom room preferences override defaults",
    () => {

        const fixture = createFixture();

        fixture.blueprint.vastu.spacePreferences = [

            {

                spaceType: "kitchen",

                preferredDirection: "northwest"

            }

        ];

        const report =
            generateVastuReport(fixture);

        const room = getRoom(
            report,
            "kitchen_1"
        );

        assert.equal(room.isAligned, false);

        assert.equal(
            room.preferredPercentage,
            0
        );

        assert.deepEqual(

            room.preferredDirections,

            ["northwest"]

        );

    }
);


// ==========================================
// TEST 13
// ==========================================

test(
    "13. Room overlap across multiple zones is calculated",
    () => {

        const fixture = createFixture();

        fixture.architecturalBlueprint
            .floors[0].spaces.push(

                createSpace(
                    "test_room",
                    "office",
                    15, 0, 25, 10
                )

            );

        const report =
            generateVastuReport(fixture);

        const room = getRoom(
            report,
            "test_room"
        );

        assert.equal(room.overlaps.length, 2);

        assert.equal(
            room.overlaps[0].percentage,
            50
        );

        assert.equal(
            room.overlaps[1].percentage,
            50
        );

    }
);


// ==========================================
// TEST 14
// ==========================================

test(
    "14. Rooms without preferences remain unscored",
    () => {

        const fixture = createFixture();

        fixture.architecturalBlueprint
            .floors[0].spaces.push(

                createSpace(
                    "utility_1",
                    "utility",
                    0, 10, 10, 20
                )

            );

        const report =
            generateVastuReport(fixture);

        const room = getRoom(
            report,
            "utility_1"
        );

        assert.equal(room.isAligned, null);

        assert.equal(
            room.preferredPercentage,
            null
        );

        assert.equal(room.zoneName, "Varuna");

    }
);


// ==========================================
// TEST 15
// ==========================================

test(
    "15. Multiple floors share a consistent Mandala",
    () => {

        const fixture = createFixture();

        fixture.architecturalBlueprint
            .floors.push({

                floorIndex: 1,

                wallRegions: [],

                spaces: [

                    createSpace(
                        "upper_bedroom",
                        "bedroom",
                        0, 0, 10, 10
                    )

                ]

            });

        const report =
            generateVastuReport(fixture);

        assert.equal(report.isSuccessful, true);

        assert.equal(report.floors.length, 2);

        assert.deepEqual(

            report.floors[0].zones,

            report.floors[1].zones

        );

        assert.equal(

            report.floors[1]
                .roomAnalysis[0].zoneName,

            "Nairitya"

        );

    }
);


// ==========================================
// TEST 16
// ==========================================

test(
    "16. Negative coordinates are supported",
    () => {

        const fixture = createFixture();

        for (
            const space of fixture
                .architecturalBlueprint
                .floors[0].spaces
        ) {

            for (
                const region of space.usableRegions
            ) {

                for (
                    const point of region.boundary
                ) {

                    point.x -= 100;

                    point.y -= 100;

                }

            }

        }

        const report =
            generateVastuReport(fixture);

        assert.equal(report.isSuccessful, true);

        assert.equal(

            getRoom(report, "kitchen_1").zoneName,

            "Agni"

        );

    }
);


// ==========================================
// TEST 17
// ==========================================

test(
    "17. Irregular polygon zone clipping works",
    () => {

        const geometry = [

            [

                [

                    [0, 0],

                    [30, 0],

                    [30, 10],

                    [10, 10],

                    [10, 30],

                    [0, 30],

                    [0, 0]

                ]

            ]

        ];

        const zones =
            generateVastuZones(geometry);

        const totalArea = zones.reduce(

            (total, zone) =>
                total + zone.area,

            0

        );

        assert.equal(totalArea, 500);

        const northeast = zones.find(
            zone =>
                zone.direction === "northeast"
        );

        assert.equal(northeast.area, 0);

    }
);


// ==========================================
// TEST 18
// ==========================================

test(
    "18. Polygon holes are excluded from room area",
    () => {

        const fixture = createFixture();

        const kitchen = fixture
            .architecturalBlueprint
            .floors[0].spaces.find(
                space => space.id === "kitchen_1"
            );

        kitchen.usableRegions[0].holes = [

            rectangle(22, 2, 24, 4)

        ];

        const report =
            generateVastuReport(fixture);

        assert.equal(

            getRoom(
                report,
                "kitchen_1"
            ).usableArea,

            96

        );

    }
);


// ==========================================
// TEST 19
// ==========================================

test(
    "19. Missing architectural geometry fails safely",
    () => {

        const fixture = createFixture();

        fixture.architecturalBlueprint.floors = [];

        const report =
            generateVastuReport(fixture);

        assert.equal(report.isSuccessful, false);

        assert.equal(

            report.status,

            "vastu_analysis_failed"

        );

        assert.ok(report.errors.length > 0);

    }
);


// ==========================================
// TEST 20
// ==========================================

test(
    "20. Vastu analysis does not mutate input data",
    () => {

        const fixture = createFixture();

        const snapshot = structuredClone(fixture);

        generateVastuReport(fixture);

        assert.deepEqual(fixture, snapshot);

    }
);


// ==========================================
// TEST 21
// ==========================================

test(
    "21. Overlapping occupancy is not counted twice",
    () => {

        const fixture = createFixture();

        const floor =
            fixture.architecturalBlueprint.floors[0];

        floor.spaces.push(

            createSpace(
                "storage_1",
                "storage",
                10, 10, 15, 20
            ),

            createSpace(
                "storage_2",
                "storage",
                10, 10, 15, 20
            )

        );

        const report =
            generateVastuReport(fixture);

        assert.equal(

            report.floors[0]
                .brahmasthan.occupiedPercentage,

            50

        );

    }
);


// ==========================================
// TEST 22
// ==========================================

test(
    "22. Frontend zone data is JSON serializable",
    () => {

        const report =
            generateVastuReport(createFixture());

        const restored = JSON.parse(
            JSON.stringify(report)
        );

        const zone =
            restored.floors[0].zones[0];

        assert.ok(zone.name);

        assert.ok(zone.color);

        assert.ok(zone.boundary.length === 4);

        assert.ok(zone.labelPosition);

        assert.ok(Array.isArray(zone.regions));

        assert.equal(zone.geometry, undefined);

    }
);
