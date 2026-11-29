import test from "node:test";

import assert from "node:assert/strict";

import {
    validateGeneratedLayout
} from "../services/layoutValidationService.js";

import {
    generateWalls
} from "../services/wallGenerationService.js";

import {
    classifyWalls
} from "../services/wallClassificationService.js";

import {
    generatePhysicalWalls,
    DEFAULT_PHYSICAL_WALL_OPTIONS
} from "../services/physicalWallService.js";


// ==========================================
// TEST HELPERS
// ==========================================

const EPSILON = 0.00001;


const approximatelyEqual = (actual, expected) => {

    assert.ok(
        Number.isFinite(actual) &&
        Math.abs(actual - expected) <= EPSILON,

        `Expected ${expected}, received ${actual}`
    );
};


const rectangle = (x1, y1, x2, y2) => [

    { x: x1, y: y1 },

    { x: x2, y: y1 },

    { x: x2, y: y2 },

    { x: x1, y: y2 }
];


const createSpace = (id, boundary) => ({

    id,

    name: id,

    spaceType: "bedroom",

    boundary,

    notes: ""
});


const createBlueprint = ({

    unit = "ft",

    floorCount = 1,

    boundary = rectangle(0, 0, 40, 40)

} = {}) => {

    const area = Math.abs(

        boundary.reduce((total, point, index) => {

            const next =
                boundary[(index + 1) % boundary.length];

            return total +
                point.x * next.y -
                next.x * point.y;

        }, 0) / 2
    );


    return {

        buildingType: "residential",

        plot: {

            unit,

            boundary,

            roadEdgeIndex: 0
        },

        geometry: {

            plotArea: area,

            buildableArea: area,

            setbackArea: 0,

            buildablePercentage: 100,

            buildableRegions: [

                {

                    boundary,

                    holes: [],

                    area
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

                    minimumArea: 1
                }
            ]
        },

        feasibilityReport: {

            isValid: true,

            isFeasible: true
        }
    };
};


const createLayout = ({

    unit = "ft",

    spaces = [

        createSpace(
            "bedroom-1",
            rectangle(5, 5, 15, 15)
        ),

        createSpace(
            "bedroom-2",
            rectangle(15, 5, 25, 15)
        )
    ],

    floorHeight = 10,

    floorCount = 1

} = {}) => ({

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

                id: `${space.id}-floor-${floorIndex}`
            }))
        })
    ),

    designNotes: [],

    assumptions: []
});


const createFixture = ({

    blueprintOptions = {},

    layoutOptions = {}

} = {}) => {

    const blueprint =
        createBlueprint(blueprintOptions);

    const generatedLayout =
        createLayout(layoutOptions);


    // Real geometric validation.

    const validationReport =
        validateGeneratedLayout({

            blueprint,

            generatedLayout
        });


    assert.equal(

        validationReport.isValid,

        true,

        JSON.stringify(validationReport.errors)
    );


    // Real wall centreline generation.

    const wallGenerationReport =
        generateWalls({

            generatedLayout,

            validationReport
        });


    assert.equal(

        wallGenerationReport.isSuccessful,

        true,

        JSON.stringify(wallGenerationReport.errors)
    );


    // Real architectural classification.

    const wallClassificationReport =
        classifyWalls({

            generatedLayout,

            validationReport,

            wallGenerationReport
        });


    assert.equal(

        wallClassificationReport.isSuccessful,

        true,

        JSON.stringify(wallClassificationReport.errors)
    );


    return {

        blueprint,

        generatedLayout,

        validationReport,

        wallGenerationReport,

        wallClassificationReport
    };
};


const runPhysicalGeneration = (

    fixture,

    customOptions = {}

) => generatePhysicalWalls({

    blueprint: fixture.blueprint,

    wallClassificationReport:
        fixture.wallClassificationReport,

    customOptions
});


const getWalls = report =>

    report.floors.flatMap(floor => floor.walls);


const assertSuccessful = report => {

    assert.equal(

        report.isSuccessful,

        true,

        JSON.stringify(report.errors)
    );
};


const assertFailed = report => {

    assert.equal(report.isSuccessful, false);

    assert.ok(report.errors.length > 0);

    assert.equal(
        report.isReadyForMaterialEstimation,
        false
    );
};


const findClassifiedWall = (fixture, wallType) => {

    const wall = getWalls(

        fixture.wallClassificationReport

    ).find(

        wall =>

            wall.architecturalClassification.wallType ===
                wallType
    );


    assert.ok(
        wall,
        `Expected a ${wallType} wall`
    );

    return wall;
};


// ==========================================
// ENCLOSED VOID FIXTURE
// ==========================================

const createVoidFixture = () => createFixture({

    layoutOptions: {

        spaces: [

            createSpace(
                "south",
                rectangle(5, 5, 25, 10)
            ),

            createSpace(
                "north",
                rectangle(5, 20, 25, 25)
            ),

            createSpace(
                "west",
                rectangle(5, 10, 10, 20)
            ),

            createSpace(
                "east",
                rectangle(20, 10, 25, 20)
            )
        ]
    }
});


// ==========================================
// 1. REPORT VALIDATION
// ==========================================

test(
    "1. Accepts a successful architectural classification report",
    () => {

        const fixture = createFixture();

        const result =
            runPhysicalGeneration(fixture);

        assertSuccessful(result);

        assert.equal(result.isComplete, true);

        assert.equal(getWalls(result).length, 7);
    }
);


test(
    "2. Rejects a null architectural classification report",
    () => {

        const fixture = createFixture();

        const result = generatePhysicalWalls({

            blueprint: fixture.blueprint,

            wallClassificationReport: null
        });

        assertFailed(result);
    }
);


test(
    "3. Rejects unsuccessful architectural classification reports",
    () => {

        const fixture = createFixture();

        fixture.wallClassificationReport.isSuccessful =
            false;

        const result =
            runPhysicalGeneration(fixture);

        assertFailed(result);
    }
);


test(
    "4. Rejects classification reports without floors",
    () => {

        const fixture = createFixture();

        fixture.wallClassificationReport.floors = [];

        const result =
            runPhysicalGeneration(fixture);

        assertFailed(result);
    }
);


test(
    "5. Rejects classification reports containing unclassified walls",
    () => {

        const fixture = createFixture();

        delete fixture.wallClassificationReport
            .floors[0]
            .walls[0]
            .architecturalClassification;

        const result =
            runPhysicalGeneration(fixture);

        assertFailed(result);
    }
);


test(
    "6. Preserves legacy wall generation compatibility",
    () => {

        const fixture = createFixture();

        const result = generatePhysicalWalls({

            blueprint: fixture.blueprint,

            wallGenerationReport:
                fixture.wallGenerationReport
        });

        assertSuccessful(result);

        assert.equal(result.isComplete, false);


        const walls = getWalls(result);

        assert.equal(

            walls.filter(
                wall => wall.wallType === "interior"
            ).length,

            1
        );

        assert.equal(

            walls.filter(
                wall => wall.wallType === "unresolved"
            ).length,

            6
        );
    }
);


// ==========================================
// 2. CLASSIFICATION AND THICKNESS
// ==========================================

test(
    "7. Assigns nine-inch thickness to classified exterior walls",
    () => {

        const fixture = createFixture();

        const result =
            runPhysicalGeneration(fixture);

        assertSuccessful(result);


        const exteriorWalls = getWalls(result)
            .filter(
                wall => wall.wallType === "exterior"
            );

        assert.equal(exteriorWalls.length, 6);


        for (const wall of exteriorWalls) {

            approximatelyEqual(
                wall.thickness,
                0.75
            );

            assert.equal(wall.isAssumed, false);

            assert.equal(

                wall.classificationSource,

                "outer_footprint_boundary"
            );
        }
    }
);


test(
    "8. Assigns four-and-a-half-inch thickness to classified interior walls",
    () => {

        const fixture = createFixture();

        const result =
            runPhysicalGeneration(fixture);

        assertSuccessful(result);


        const interiorWalls = getWalls(result)
            .filter(
                wall => wall.wallType === "interior"
            );

        assert.equal(interiorWalls.length, 1);

        approximatelyEqual(
            interiorWalls[0].thickness,
            0.375
        );

        assert.equal(
            interiorWalls[0].isAssumed,
            false
        );

        assert.equal(

            interiorWalls[0].classificationSource,

            "shared_internal_boundary"
        );
    }
);


test(
    "9. Converts classified exterior thickness to metres",
    () => {

        const fixture = createFixture({

            blueprintOptions: {

                unit: "m"
            },

            layoutOptions: {

                unit: "m",

                floorHeight: 3
            }
        });


        const result =
            runPhysicalGeneration(fixture);

        assertSuccessful(result);

        assert.equal(result.unit, "m");


        const exteriorWalls = getWalls(result)
            .filter(
                wall => wall.wallType === "exterior"
            );

        assert.equal(exteriorWalls.length, 6);


        for (const wall of exteriorWalls) {

            approximatelyEqual(
                wall.thickness,
                0.2286
            );
        }
    }
);


test(
    "10. Converts classified interior thickness to metres",
    () => {

        const fixture = createFixture({

            blueprintOptions: {

                unit: "m"
            },

            layoutOptions: {

                unit: "m",

                floorHeight: 3
            }
        });


        const result =
            runPhysicalGeneration(fixture);

        assertSuccessful(result);


        const interiorWall = getWalls(result)
            .find(
                wall => wall.wallType === "interior"
            );

        assert.ok(interiorWall);

        approximatelyEqual(
            interiorWall.thickness,
            0.1143
        );
    }
);


test(
    "11. Supports custom classified wall thicknesses",
    () => {

        const fixture = createFixture();

        const result = runPhysicalGeneration(

            fixture,

            {

                exteriorThicknessInches: 12,

                interiorThicknessInches: 6
            }
        );

        assertSuccessful(result);


        for (const wall of getWalls(result)) {

            const expectedThickness =

                wall.wallType === "exterior"

                    ? 1

                    : 0.5;


            approximatelyEqual(

                wall.thickness,

                expectedThickness
            );
        }


        assert.equal(

            DEFAULT_PHYSICAL_WALL_OPTIONS
                .exteriorThicknessInches,

            9
        );

        assert.equal(

            DEFAULT_PHYSICAL_WALL_OPTIONS
                .interiorThicknessInches,

            4.5
        );
    }
);


test(
    "12. Prioritizes architectural classification over legacy assumptions",
    () => {

        const fixture = createFixture();

        const result = generatePhysicalWalls({

            blueprint: fixture.blueprint,

            wallGenerationReport:
                fixture.wallGenerationReport,

            wallClassificationReport:
                fixture.wallClassificationReport,

            customOptions: {

                unsharedWallPolicy:
                    "assume_exterior"
            }
        });

        assertSuccessful(result);

        assert.equal(result.isComplete, true);


        for (const wall of getWalls(result)) {

            assert.equal(wall.isAssumed, false);
        }


        assert.equal(

            result.warnings.some(

                warning =>

                    warning.code ===
                        "ASSUMED_EXTERIOR_WALL"
            ),

            false
        );
    }
);


// ==========================================
// 3. CLASSIFICATION EVIDENCE VALIDATION
// ==========================================

test(
    "13. Rejects unsupported architectural wall types",
    () => {

        const fixture = createFixture();

        const wall =
            findClassifiedWall(fixture, "exterior");

        wall.architecturalClassification.wallType =
            "unknown_type";

        assertFailed(
            runPhysicalGeneration(fixture)
        );
    }
);


test(
    "14. Rejects missing architectural classification evidence",
    () => {

        const fixture = createFixture();

        const wall =
            findClassifiedWall(fixture, "exterior");

        delete wall.architecturalClassification
            .evidence;

        assertFailed(
            runPhysicalGeneration(fixture)
        );
    }
);


test(
    "15. Rejects inconsistent geometric resolution",
    () => {

        const fixture = createFixture();

        const wall =
            findClassifiedWall(fixture, "exterior");

        wall.architecturalClassification
            .isGeometricallyResolved = false;

        assertFailed(
            runPhysicalGeneration(fixture)
        );
    }
);


test(
    "16. Rejects unsupported structural verification claims",
    () => {

        const fixture = createFixture();

        const wall =
            findClassifiedWall(fixture, "interior");

        wall.architecturalClassification
            .isStructurallyVerified = true;

        assertFailed(
            runPhysicalGeneration(fixture)
        );
    }
);


test(
    "17. Rejects inconsistent source space counts",
    () => {

        const fixture = createFixture();

        const wall =
            findClassifiedWall(fixture, "interior");

        wall.architecturalClassification
            .evidence
            .sourceSpaceCount = 1;

        assertFailed(
            runPhysicalGeneration(fixture)
        );
    }
);


test(
    "18. Rejects invalid boundary coverage lengths",
    () => {

        const invalidValues = [

            -1,

            NaN,

            Infinity,

            100000
        ];


        for (const invalidValue of invalidValues) {

            const fixture = createFixture();

            const wall =
                findClassifiedWall(
                    fixture,
                    "exterior"
                );

            wall.architecturalClassification
                .evidence
                .exteriorBoundaryLength =
                    invalidValue;

            assertFailed(
                runPhysicalGeneration(fixture)
            );
        }
    }
);


test(
    "19. Rejects insufficient exterior boundary coverage",
    () => {

        const fixture = createFixture();

        const wall =
            findClassifiedWall(fixture, "exterior");

        wall.architecturalClassification
            .evidence
            .exteriorBoundaryLength =
                wall.length / 2;

        assertFailed(
            runPhysicalGeneration(fixture)
        );
    }
);


test(
    "20. Rejects conflicting interior classification evidence",
    () => {

        const fixture = createFixture();

        const wall =
            findClassifiedWall(fixture, "interior");

        wall.architecturalClassification
            .evidence
            .exteriorBoundaryLength =
                wall.length;

        assertFailed(
            runPhysicalGeneration(fixture)
        );
    }
);


// ==========================================
// 4. ENCLOSED VOID PROTECTION
// ==========================================

test(
    "21. Leaves enclosed void-facing walls physically unresolved",
    () => {

        const fixture = createVoidFixture();

        const result =
            runPhysicalGeneration(fixture);

        assertSuccessful(result);


        const voidWalls = getWalls(result)
            .filter(

                wall =>

                    wall.architecturalClassification
                        .wallType === "void_facing"
            );


        assert.equal(voidWalls.length, 4);

        assert.equal(result.isComplete, false);

        assert.equal(
            result.status,
            "partially_generated"
        );


        for (const wall of voidWalls) {

            assert.equal(
                wall.wallType,
                "unresolved"
            );

            assert.equal(wall.thickness, null);

            assert.equal(wall.boundary, null);

            assert.equal(wall.grossVolume, null);

            assert.equal(wall.isAssumed, false);
        }
    }
);


test(
    "22. Prevents legacy exterior assumptions from overriding void protection",
    () => {

        const fixture = createVoidFixture();

        const result = runPhysicalGeneration(

            fixture,

            {

                unsharedWallPolicy:
                    "assume_exterior"
            }
        );

        assertSuccessful(result);


        const voidWalls = getWalls(result)
            .filter(

                wall =>

                    wall.architecturalClassification
                        .wallType === "void_facing"
            );


        assert.equal(voidWalls.length, 4);


        for (const wall of voidWalls) {

            assert.equal(wall.thickness, null);

            assert.equal(wall.isAssumed, false);
        }
    }
);


test(
    "23. Produces specific warnings for unconfirmed void-facing walls",
    () => {

        const fixture = createVoidFixture();

        const result =
            runPhysicalGeneration(fixture);

        assertSuccessful(result);


        const voidWarnings = result.warnings
            .filter(

                warning =>

                    warning.code ===
                        "UNCONFIRMED_VOID_FACING_WALL"
            );


        assert.equal(voidWarnings.length, 4);


        const voidWalls = getWalls(result)
            .filter(

                wall =>

                    wall.architecturalClassification
                        .wallType === "void_facing"
            );


        assert.deepEqual(

            voidWarnings
                .map(warning => warning.wallId)
                .sort(),

            voidWalls
                .map(wall => wall.id)
                .sort()
        );
    }
);


// ==========================================
// 5. PHYSICAL GEOMETRY
// ==========================================

test(
    "24. Generates physical footprints and gross volumes for classified walls",
    () => {

        const fixture = createFixture();

        const result =
            runPhysicalGeneration(fixture);

        assertSuccessful(result);


        for (const wall of getWalls(result)) {

            assert.equal(
                wall.boundary.length,
                4
            );

            approximatelyEqual(

                wall.grossFootprintArea,

                wall.length * wall.thickness
            );

            approximatelyEqual(

                wall.grossVolume,

                wall.length *
                wall.thickness *
                wall.height
            );

            assert.equal(
                wall.isInsideBuildableRegion,
                true
            );
        }
    }
);


test(
    "25. Generates physical walls for an irregular L-shaped room",
    () => {

        const fixture = createFixture({

            layoutOptions: {

                spaces: [

                    createSpace(

                        "irregular-room",

                        [

                            { x: 5, y: 5 },

                            { x: 25, y: 5 },

                            { x: 25, y: 15 },

                            { x: 15, y: 15 },

                            { x: 15, y: 25 },

                            { x: 5, y: 25 }
                        ]
                    )
                ]
            }
        });


        const result =
            runPhysicalGeneration(fixture);

        assertSuccessful(result);

        assert.equal(result.isComplete, true);


        const walls = getWalls(result);

        assert.equal(walls.length, 6);


        for (const wall of walls) {

            assert.equal(
                wall.wallType,
                "exterior"
            );

            approximatelyEqual(
                wall.thickness,
                0.75
            );
        }


        approximatelyEqual(

            walls.reduce(

                (total, wall) =>
                    total + wall.length,

                0
            ),

            80
        );
    }
);


test(
    "26. Detects setback violations after architectural thickness assignment",
    () => {

        const fixture = createFixture({

            layoutOptions: {

                spaces: [

                    createSpace(

                        "boundary-room",

                        rectangle(0, 5, 10, 15)
                    )
                ]
            }
        });


        const result =
            runPhysicalGeneration(fixture);

        assertSuccessful(result);


        assert.equal(

            result.status,

            "requires_geometry_correction"
        );


        const outsideWalls = getWalls(result)
            .filter(

                wall =>

                    wall.isInsideBuildableRegion ===
                        false
            );


        assert.ok(outsideWalls.length > 0);


        for (const wall of outsideWalls) {

            assert.ok(
                wall.outsideBuildableArea > 0
            );

            assert.equal(
                wall.boundary.length,
                4
            );
        }


        assert.ok(

            result.warnings.some(

                warning =>

                    warning.code ===
                        "WALL_OUTSIDE_BUILDABLE_REGION"
            )
        );
    }
);


test(
    "27. Generates classified physical walls independently on multiple floors",
    () => {

        const fixture = createFixture({

            blueprintOptions: {

                floorCount: 2
            },

            layoutOptions: {

                floorCount: 2
            }
        });


        const result =
            runPhysicalGeneration(fixture);

        assertSuccessful(result);

        assert.equal(result.floors.length, 2);


        const walls = getWalls(result);

        assert.equal(walls.length, 14);


        assert.equal(

            new Set(
                walls.map(wall => wall.id)
            ).size,

            14
        );


        for (const floor of result.floors) {

            assert.equal(floor.walls.length, 7);


            assert.equal(

                floor.walls.filter(

                    wall =>

                        wall.wallType === "interior"

                ).length,

                1
            );
        }
    }
);


// ==========================================
// 6. IMMUTABILITY AND SAFEGUARDS
// ==========================================

test(
    "28. Preserves all original pipeline inputs",
    () => {

        const fixture = createFixture();

        const original =
            structuredClone(fixture);


        const result =
            runPhysicalGeneration(fixture);

        assertSuccessful(result);


        assert.deepEqual(

            fixture,

            original
        );
    }
);


test(
    "29. Produces deterministic integrated physical wall reports",
    () => {

        const fixture = createFixture();

        const first =
            runPhysicalGeneration(fixture);

        const second =
            runPhysicalGeneration(fixture);


        assertSuccessful(first);

        assertSuccessful(second);


        assert.deepEqual(

            first,

            second
        );
    }
);


test(
    "30. Preserves wall statistics and prevents premature material estimation",
    () => {

        const fixture = createFixture();

        const result =
            runPhysicalGeneration(fixture);

        assertSuccessful(result);

        assert.equal(result.isComplete, true);


        assert.equal(

            result.isReadyForMaterialEstimation,

            false
        );


        const walls = getWalls(result);

        assert.equal(

            result.summary.totalWalls,

            walls.length
        );


        assert.equal(

            result.summary.totalUnresolvedWalls,

            0
        );


        const exteriorWalls = walls.filter(

            wall => wall.wallType === "exterior"
        );

        const interiorWalls = walls.filter(

            wall => wall.wallType === "interior"
        );


        assert.equal(exteriorWalls.length, 6);

        assert.equal(interiorWalls.length, 1);


        approximatelyEqual(

            exteriorWalls.reduce(

                (total, wall) =>
                    total + wall.length,

                0
            ),

            60
        );


        approximatelyEqual(

            interiorWalls.reduce(

                (total, wall) =>
                    total + wall.length,

                0
            ),

            10
        );


        for (const wall of walls) {

            assert.equal(

                wall.architecturalClassification
                    .isStructurallyVerified,

                false
            );

            assert.equal(
                wall.openings.length,
                0
            );
        }
    }
);