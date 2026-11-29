
import polygonClipping from "polygon-clipping";

import {
    finalizeWallGeometry
} from "./wallGeometryService.js";


// ==========================================
// DEFAULT CONFIGURATION
// All dimensions are expressed in feet.
// ==========================================

const DEFAULT_OPENING_OPTIONS = Object.freeze({

    entranceWidth: 3.5,

    interiorDoorWidth: 3,

    bathroomDoorWidth: 2.5,

    doorHeight: 7,

    windowWidth: 4,

    windowHeight: 4,

    windowSillHeight: 3,

    bathroomWindowWidth: 2,

    bathroomWindowHeight: 2,

    bathroomWindowSillHeight: 5,

    minimumEndClearance: 0.75,

    minimumOpeningSeparation: 0.75,

    minimumHeadClearance: 0.5
});


const EPSILON = 0.000001;

const round = value =>
    Number(value.toFixed(9));


const normalizeType = value =>
    String(value ?? "")
        .trim()
        .toLowerCase()
        .replace(/[\s-]+/g, "_");


const BATHROOM_TYPES = new Set([

    "bathroom",

    "toilet",

    "washroom",

    "restroom",

    "wc"
]);


const CIRCULATION_TYPES = new Set([

    "corridor",

    "hallway",

    "passage",

    "passageway",

    "circulation",

    "foyer",

    "lobby"
]);


const STAIR_TYPES = new Set([

    "staircase",

    "stairs",

    "stairwell"
]);


const PRIVATE_TYPES = new Set([

    "bedroom",

    "master_bedroom",

    "guest_bedroom",

    "bathroom",

    "toilet",

    "washroom",

    "restroom",

    "wc",

    "storage",

    "store",

    "closet"
]);


const WINDOW_EXEMPT_TYPES = new Set([

    "corridor",

    "hallway",

    "passage",

    "passageway",

    "circulation",

    "storage",

    "store",

    "closet",

    "shaft",

    "utility_shaft",

    "staircase",

    "stairs",

    "stairwell",

    "elevator",

    "lift"
]);


const isBathroom = space =>
    BATHROOM_TYPES.has(
        normalizeType(space.spaceType)
    );


const isPrivate = space =>
    PRIVATE_TYPES.has(
        normalizeType(space.spaceType)
    );


// ==========================================
// OPTIONS
// ==========================================

const prepareOptions = (
    customOptions,
    unit
) => {

    if (
        !customOptions ||
        typeof customOptions !== "object" ||
        Array.isArray(customOptions)
    ) {

        throw new Error(
            "Opening options must be an object."
        );
    }

    for (const key of Object.keys(customOptions)) {

        if (
            !Object.hasOwn(
                DEFAULT_OPENING_OPTIONS,
                key
            )
        ) {

            throw new Error(
                `Unsupported opening option: ${key}`
            );
        }
    }

    const options = {

        ...DEFAULT_OPENING_OPTIONS,

        ...customOptions
    };

    const factor = unit === "m"
        ? 0.3048
        : 1;

    for (const [key, value] of Object.entries(options)) {

        if (
            !Number.isFinite(value) ||
            value <= 0
        ) {

            throw new Error(
                `Invalid opening option: ${key}`
            );
        }

        options[key] = value * factor;
    }

    return options;
};


// ==========================================
// POLYGON HELPERS
// ==========================================

const closeRing = boundary => {

    const ring = boundary.map(
        point => [point.x, point.y]
    );

    ring.push([...ring[0]]);

    return ring;
};


const regionPolygon = region => [

    closeRing(region.boundary),

    ...(region.holes ?? []).map(closeRing)
];


const ringArea = ring => {

    const [ox, oy] = ring[0];

    let area = 0;

    for (let i = 0; i < ring.length - 1; i++) {

        const a = ring[i];

        const b = ring[i + 1];

        area +=
            (a[0] - ox) * (b[1] - oy) -
            (b[0] - ox) * (a[1] - oy);
    }

    return Math.abs(area / 2);
};


const geometryArea = geometry =>
    geometry.reduce((total, polygon) => {

        return total +

            ringArea(polygon[0]) -

            polygon.slice(1).reduce(

                (sum, ring) =>
                    sum + ringArea(ring),

                0
            );

    }, 0);


const toRegions = geometry =>
    geometry.map(polygon => ({

        boundary: polygon[0]
            .slice(0, -1)
            .map(([x, y]) => ({ x, y })),

        holes: polygon
            .slice(1)
            .map(ring =>
                ring
                    .slice(0, -1)
                    .map(([x, y]) => ({ x, y }))
            ),

        area: round(
            geometryArea([polygon])
        )
    }));


// ==========================================
// WALL COORDINATES
// ==========================================

const pointAlongWall = (wall, offset) => {

    const ratio = offset / wall.length;

    return {

        x: round(
            wall.start.x +
            (wall.end.x - wall.start.x) * ratio
        ),

        y: round(
            wall.start.y +
            (wall.end.y - wall.start.y) * ratio
        )
    };
};


const createOpeningBoundary = (
    wall,
    startOffset,
    endOffset
) => {

    const start = pointAlongWall(
        wall,
        startOffset
    );

    const end = pointAlongWall(
        wall,
        endOffset
    );

    const ux =
        (wall.end.x - wall.start.x) /
        wall.length;

    const uy =
        (wall.end.y - wall.start.y) /
        wall.length;

    const halfThickness =
        wall.thickness / 2;

    const nx = -uy * halfThickness;

    const ny = ux * halfThickness;

    return [

        {
            x: round(start.x + nx),
            y: round(start.y + ny)
        },

        {
            x: round(end.x + nx),
            y: round(end.y + ny)
        },

        {
            x: round(end.x - nx),
            y: round(end.y - ny)
        },

        {
            x: round(start.x - nx),
            y: round(start.y - ny)
        }
    ];
};


// ==========================================
// OPENING POSITION SELECTION
// ==========================================

const findAvailableInterval = (
    wall,
    width,
    options
) => {

    const minimum = options.minimumEndClearance;

    const maximum =
        wall.length - options.minimumEndClearance;

    if (
        maximum - minimum + EPSILON < width
    ) {

        return null;
    }

    const occupied = [...wall.openings].sort(

        (a, b) =>
            a.startOffset - b.startOffset
    );

    const available = [];

    let cursor = minimum;

    for (const opening of occupied) {

        const gapEnd = Math.min(

            maximum,

            opening.startOffset -
            options.minimumOpeningSeparation
        );

        if (gapEnd - cursor + EPSILON >= width) {

            available.push({

                start: cursor,

                end: gapEnd
            });
        }

        cursor = Math.max(

            cursor,

            opening.endOffset +
            options.minimumOpeningSeparation
        );
    }

    if (maximum - cursor + EPSILON >= width) {

        available.push({

            start: cursor,

            end: maximum
        });
    }

    if (!available.length) {

        return null;
    }

    available.sort(

        (a, b) =>

            (b.end - b.start) -
            (a.end - a.start) ||

            a.start - b.start
    );

    const interval = available[0];

    const startOffset =

        interval.start +

        (interval.end - interval.start - width) / 2;

    return {

        startOffset,

        endOffset: startOffset + width
    };
};


// ==========================================
// OPENING CREATION
// ==========================================

const createOpening = ({
    wall,
    type,
    subtype,
    width,
    height,
    sillHeight,
    floorHeight,
    options,
    connectedSpaceIds
}) => {

    if (
        sillHeight + height +
        options.minimumHeadClearance >

        floorHeight + EPSILON
    ) {

        return null;
    }

    const interval = findAvailableInterval(

        wall,

        width,

        options
    );

    if (!interval) {

        return null;
    }

    const {
        startOffset,
        endOffset
    } = interval;

    const boundary = createOpeningBoundary(

        wall,

        startOffset,

        endOffset
    );

    const opening = {

        id: `${wall.id}-opening-${wall.openings.length + 1}`,

        wallId: wall.id,

        floorIndex: wall.floorIndex,

        type,

        subtype,

        width: round(width),

        height: round(height),

        sillHeight: round(sillHeight),

        headHeight: round(sillHeight + height),

        wallThickness: wall.thickness,

        startOffset: round(startOffset),

        endOffset: round(endOffset),

        start: pointAlongWall(
            wall,
            startOffset
        ),

        end: pointAlongWall(
            wall,
            endOffset
        ),

        center: pointAlongWall(

            wall,

            (startOffset + endOffset) / 2
        ),

        boundary,

        connectedSpaceIds: [
            ...connectedSpaceIds
        ],

        connectsToExterior:

            type === "door" &&
            wall.wallType === "exterior",

        isStructurallyVerified: false
    };

    wall.openings.push(opening);

    return opening;
};


// ==========================================
// ENTRANCE PREFERENCE
// ==========================================

const entrancePriority = space => {

    const type = normalizeType(space.spaceType);

    if (type === "foyer") return 0;

    if (type === "living_room") return 1;

    if (type === "living") return 1;

    if (type === "lobby") return 2;

    if (CIRCULATION_TYPES.has(type)) return 3;

    if (type === "dining_room") return 4;

    if (type === "hall") return 4;

    if (isPrivate(space)) return 100;

    if (STAIR_TYPES.has(type)) return 100;

    return 10;
};


// ==========================================
// ROOM CONNECTIVITY
// ==========================================

const connectionPriority = (a, b) => {

    const aType = normalizeType(a.spaceType);

    const bType = normalizeType(b.spaceType);

    if (
        CIRCULATION_TYPES.has(aType) ||
        CIRCULATION_TYPES.has(bType)
    ) {

        return 0;
    }

    if (
        aType === "living_room" ||
        bType === "living_room" ||
        aType === "living" ||
        bType === "living"
    ) {

        return 1;
    }

    return 2;
};


const generateDoors = ({
    floor,
    walls,
    spaces,
    options,
    warnings
}) => {

    const spaceMap = new Map(

        spaces.map(space => [
            space.id,
            space
        ])
    );

    const reachable = new Set();

    let entrance = null;

    // Ground floor: create an exterior entrance.

    if (floor.floorIndex === 0) {

        const candidates = walls.filter(wall =>

            wall.wallType === "exterior" &&

            wall.spaceIds.length === 1
        ).map(wall => ({

            wall,

            space: spaceMap.get(wall.spaceIds[0])
        })).filter(candidate =>

            candidate.space &&

            entrancePriority(candidate.space) < 100
        );

        // Prefer public spaces and longer walls.

        candidates.sort((a, b) =>

            entrancePriority(a.space) -
            entrancePriority(b.space) ||

            b.wall.length - a.wall.length ||

            a.wall.id.localeCompare(b.wall.id)
        );

        // Fallback for a single-room building.

        if (!candidates.length && spaces.length === 1) {

            for (const wall of walls) {

                if (
                    wall.wallType === "exterior" &&

                    wall.spaceIds.length === 1 &&

                    !isBathroom(spaces[0])
                ) {

                    candidates.push({

                        wall,

                        space: spaces[0]
                    });
                }
            }

            candidates.sort((a, b) =>

                b.wall.length - a.wall.length ||

                a.wall.id.localeCompare(b.wall.id)
            );
        }

        for (const candidate of candidates) {

            entrance = createOpening({

                wall: candidate.wall,

                type: "door",

                subtype: "main_entrance",

                width: options.entranceWidth,

                height: options.doorHeight,

                sillHeight: 0,

                floorHeight: floor.floorHeight,

                options,

                connectedSpaceIds: [
                    candidate.space.id
                ]
            });

            if (entrance) {

                reachable.add(candidate.space.id);

                break;
            }
        }

        if (!entrance) {

            warnings.push({

                code: "MISSING_MAIN_ENTRANCE",

                floorIndex: floor.floorIndex,

                message:
                    "No suitable exterior entrance could be generated."
            });
        }

    } else {

        // Upper floors use staircase spaces as
        // provisional access roots.

        for (const space of spaces) {

            if (
                STAIR_TYPES.has(
                    normalizeType(space.spaceType)
                )
            ) {

                reachable.add(space.id);
            }
        }

        if (!reachable.size) {

            warnings.push({

                code: "MISSING_STAIRCASE_ACCESS",

                floorIndex: floor.floorIndex,

                message:
                    "Upper floor has no staircase access space."
            });
        }
    }

    const candidates = walls.filter(wall =>

        wall.wallType === "interior" &&

        wall.spaceIds.length === 2
    ).map(wall => ({

        wall,

        a: spaceMap.get(wall.spaceIds[0]),

        b: spaceMap.get(wall.spaceIds[1])
    })).filter(candidate =>

        candidate.a && candidate.b
    );

    candidates.sort((a, b) =>

        connectionPriority(a.a, a.b) -
        connectionPriority(b.a, b.b) ||

        b.wall.length - a.wall.length ||

        a.wall.id.localeCompare(b.wall.id)
    );

    const attemptedWalls = new Set();

    let changed = true;

    while (changed) {

        changed = false;

        for (const candidate of candidates) {

            const {
                wall,
                a,
                b
            } = candidate;

            if (attemptedWalls.has(wall.id)) {

                continue;
            }

            const aReachable = reachable.has(a.id);

            const bReachable = reachable.has(b.id);

            // Only connect an accessible space
            // to an inaccessible space.

            if (aReachable === bReachable) {

                continue;
            }

            const source = aReachable ? a : b;

            const destination = aReachable ? b : a;

            // Do not use bedrooms, bathrooms
            // or storage rooms as public corridors.

            if (isPrivate(source)) {

                continue;
            }

            attemptedWalls.add(wall.id);

            const bathroomDoor =

                isBathroom(a) ||

                isBathroom(b);

            const opening = createOpening({

                wall,

                type: "door",

                subtype: bathroomDoor

                    ? "bathroom_door"

                    : "interior_door",

                width: bathroomDoor

                    ? options.bathroomDoorWidth

                    : options.interiorDoorWidth,

                height: options.doorHeight,

                sillHeight: 0,

                floorHeight: floor.floorHeight,

                options,

                connectedSpaceIds: [

                    a.id,

                    b.id
                ]
            });

            if (opening) {

                reachable.add(destination.id);

                changed = true;
            }
        }
    }

    const inaccessibleSpaceIds = spaces

        .filter(space => !reachable.has(space.id))

        .map(space => space.id);

    for (const spaceId of inaccessibleSpaceIds) {

        warnings.push({

            code: "INACCESSIBLE_SPACE",

            floorIndex: floor.floorIndex,

            spaceId,

            message:
                "No valid door access route was generated."
        });
    }

    return {

        entranceId: entrance?.id ?? null,

        accessibleSpaceIds: [...reachable].sort(),

        inaccessibleSpaceIds,

        isConnected:

            inaccessibleSpaceIds.length === 0 &&

            reachable.size > 0
    };
};


// ==========================================
// WINDOW GENERATION
// ==========================================

const generateWindows = ({
    floor,
    walls,
    spaces,
    options,
    warnings
}) => {

    const spacesWithoutWindows = [];

    for (const space of spaces) {

        const type = normalizeType(space.spaceType);

        if (WINDOW_EXEMPT_TYPES.has(type)) {

            continue;
        }

        const bathroom = isBathroom(space);

        const candidates = walls.filter(wall =>

            wall.wallType === "exterior" &&

            wall.spaceIds.length === 1 &&

            wall.spaceIds.includes(space.id)
        );

        candidates.sort((a, b) =>

            b.length - a.length ||

            a.id.localeCompare(b.id)
        );
        let window = null;

        for (const wall of candidates) {

            window = createOpening({

                wall,

                type: "window",

                subtype: bathroom

                    ? "bathroom_window"

                    : "standard_window",

                width: bathroom

                    ? options.bathroomWindowWidth

                    : options.windowWidth,

                height: bathroom

                    ? options.bathroomWindowHeight

                    : options.windowHeight,

                sillHeight: bathroom

                    ? options.bathroomWindowSillHeight

                    : options.windowSillHeight,

                floorHeight: floor.floorHeight,

                options,

                connectedSpaceIds: [
                    space.id
                ]
            });

            if (window) {

                break;
            }
        }

        if (!window) {

            spacesWithoutWindows.push(space.id);

            warnings.push({

                code: "MISSING_EXTERIOR_WINDOW",

                floorIndex: floor.floorIndex,

                spaceId: space.id,

                message:
                    "No suitable exterior window could be generated."
            });
        }
    }

    return spacesWithoutWindows;
};


// ==========================================
// OPENING VALIDATION
// ==========================================

const validateOpenings = ({
    floor,
    walls,
    options
}) => {

    const errors = [];

    const usedIds = new Set();

    for (const wall of walls) {

        const openings = [...wall.openings].sort(

            (a, b) =>
                a.startOffset - b.startOffset
        );

        for (let i = 0; i < openings.length; i++) {

            const opening = openings[i];

            if (usedIds.has(opening.id)) {

                errors.push(
                    `Duplicate opening ID: ${opening.id}`
                );
            }

            usedIds.add(opening.id);

            if (
                opening.startOffset <
                options.minimumEndClearance - EPSILON ||

                opening.endOffset >
                wall.length -
                options.minimumEndClearance +
                EPSILON
            ) {

                errors.push(
                    `Opening ${opening.id} exceeds wall clearance.`
                );
            }

            if (
                opening.width <= 0 ||

                opening.height <= 0 ||

                Math.abs(

                    opening.endOffset -
                    opening.startOffset -
                    opening.width

                ) > EPSILON
            ) {

                errors.push(
                    `Opening ${opening.id} has invalid dimensions.`
                );
            }

            if (
                opening.headHeight +
                options.minimumHeadClearance >

                floor.floorHeight + EPSILON
            ) {

                errors.push(
                    `Opening ${opening.id} exceeds floor height.`
                );
            }

            if (
                opening.type === "window" &&

                wall.wallType !== "exterior"
            ) {

                errors.push(
                    `Window ${opening.id} is not on an exterior wall.`
                );
            }

            if (i > 0) {

                const previous = openings[i - 1];

                if (
                    opening.startOffset -
                    previous.endOffset <

                    options.minimumOpeningSeparation -
                    EPSILON
                ) {

                    errors.push(
                        `Openings overlap or lack clearance on wall ${wall.id}.`
                    );
                }
            }
        }
    }

    return errors;
};


// ==========================================
// RENDERABLE FLOOR GEOMETRY
// ==========================================

const createWallRegionsWithDoors = (
    floor,
    openings
) => {

    const originalGeometry =
        floor.wallRegions.map(regionPolygon);

    const doorPolygons = openings

        .filter(opening => opening.type === "door")

        .map(opening => [

            closeRing(opening.boundary)
        ]);

    if (!doorPolygons.length) {

        return structuredClone(floor.wallRegions);
    }

    const geometry = polygonClipping.difference(

        originalGeometry,

        ...doorPolygons
    );

    return toRegions(geometry);
};


// ==========================================
// FLOOR GENERATION
// ==========================================

const generateFloorOpenings = ({
    floor,
    options,
    warnings
}) => {

    const walls = floor.walls.map(wall => ({

        ...structuredClone(wall),

        openings: []
    }));

    const spaces = structuredClone(floor.spaces);

    const connectivity = generateDoors({

        floor,

        walls,

        spaces,

        options,

        warnings
    });

    const spacesWithoutWindows = generateWindows({

        floor,

        walls,

        spaces,

        options,

        warnings
    });

    const errors = validateOpenings({

        floor,

        walls,

        options
    });

    if (errors.length) {

        throw new Error(errors.join("; "));
    }

    const openings = walls.flatMap(
        wall => wall.openings
    );

    return {

        ...structuredClone(floor),

        walls,

        spaces,

        openings,

        connectivity,

        spacesWithoutWindows,

        wallRegionsWithDoors:

            createWallRegionsWithDoors(
                floor,
                openings
            ),

        openingSummary: {

            totalOpenings: openings.length,

            totalDoors: openings.filter(

                opening => opening.type === "door"

            ).length,

            totalWindows: openings.filter(

                opening => opening.type === "window"

            ).length,

            totalInaccessibleSpaces:

                connectivity.inaccessibleSpaceIds.length,

            totalSpacesWithoutWindows:

                spacesWithoutWindows.length
        }
    };
};


// ==========================================
// MAIN SERVICE
// ==========================================

const generateOpenings = (input = {}) => {

    try {

        const {

            blueprint,

            generatedLayout,

            physicalWallOptions = {},

            customOptions = {}

        } = input;

        // Recompute trusted wall geometry instead
        // of accepting arbitrary client wall reports.

        const wallGeometryReport = finalizeWallGeometry({

            blueprint,

            generatedLayout,

            physicalWallOptions
        });

        if (!wallGeometryReport.isSuccessful) {

            throw new Error(

                wallGeometryReport.errors.join("; ")
            );
        }

        if (!wallGeometryReport.isReadyForOpenings) {

            return {

                isSuccessful: false,

                status: "wall_geometry_not_ready",

                isReadyForBlueprint: false,

                isStructurallyVerified: false,

                errors: [

                    "Wall geometry requires correction before generating openings."
                ],

                warnings: structuredClone(

                    wallGeometryReport.warnings
                ),

                floors: [],

                summary: null
            };
        }

        const options = prepareOptions(

            customOptions,

            wallGeometryReport.unit
        );

        const warnings = structuredClone(

            wallGeometryReport.warnings
        );

        const floors = wallGeometryReport.floors.map(

            floor => generateFloorOpenings({

                floor,

                options,

                warnings
            })
        );

        const isConnected = floors.every(

            floor => floor.connectivity.isConnected
        );

        const hasRequiredWindows = floors.every(

            floor =>
                floor.spacesWithoutWindows.length === 0
        );

        const requiresVerticalAccessValidation =

            floors.length > 1;

        if (requiresVerticalAccessValidation) {

            warnings.push({

                code: "VERTICAL_ACCESS_NOT_VERIFIED",

                message:
                    "Staircase alignment between floors requires validation."
            });
        }

        const isReadyForBlueprint =

            isConnected &&

            hasRequiredWindows &&

            !requiresVerticalAccessValidation;

        return {

            isSuccessful: true,

            status: isReadyForBlueprint

                ? "openings_generated"

                : "requires_architectural_review",

            unit: wallGeometryReport.unit,

            areaUnit: wallGeometryReport.areaUnit,

            isConnected,

            hasRequiredWindows,

            requiresVerticalAccessValidation,

            isReadyForBlueprint,

            isStructurallyVerified: false,

            errors: [],

            warnings,

            floors,

            options,

            summary: {

                totalFloors: floors.length,

                totalWalls:

                    wallGeometryReport.summary.totalWalls,

                totalSpaces:

                    wallGeometryReport.summary.totalSpaces,

                totalUsableSpaceArea:

                    wallGeometryReport.summary.totalUsableSpaceArea,

                totalDoors: floors.reduce(

                    (total, floor) =>
                        total + floor.openingSummary.totalDoors,

                    0
                ),

                totalWindows: floors.reduce(

                    (total, floor) =>
                        total + floor.openingSummary.totalWindows,

                    0
                ),

                totalOpenings: floors.reduce(

                    (total, floor) =>
                        total + floor.openingSummary.totalOpenings,

                    0
                ),

                totalInaccessibleSpaces: floors.reduce(

                    (total, floor) =>
                        total +
                        floor.openingSummary.totalInaccessibleSpaces,

                    0
                ),

                totalSpacesWithoutWindows: floors.reduce(

                    (total, floor) =>
                        total +
                        floor.openingSummary.totalSpacesWithoutWindows,

                    0
                )
            }
        };

    } catch (error) {


        return {

            isSuccessful: false,

            status: "opening_generation_failed",

            isReadyForBlueprint: false,

            isStructurallyVerified: false,

            errors: [

                error instanceof Error

                    ? error.message

                    : String(error)
            ],

            warnings: [],

            floors: [],

            summary: null
        };
    }
};


export {

    DEFAULT_OPENING_OPTIONS,

    generateOpenings
};