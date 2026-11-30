
import polygonClipping from "polygon-clipping";


// ==========================================
// VASTU ZONE DEFINITIONS
// ==========================================

const VASTU_ZONES = Object.freeze([

    {
        direction: "northwest",
        name: "Vayu",
        association: "Vayu",
        element: "Air",
        column: 0,
        row: 2,
        color: "#60a5fa"
    },

    {
        direction: "north",
        name: "Kubera",
        association: "Kubera",
        element: null,
        column: 1,
        row: 2,
        color: "#22c55e"
    },

    {
        direction: "northeast",
        name: "Ishanya",
        association: "Ishana",
        element: "Water",
        column: 2,
        row: 2,
        color: "#38bdf8"
    },

    {
        direction: "west",
        name: "Varuna",
        association: "Varuna",
        element: null,
        column: 0,
        row: 1,
        color: "#818cf8"
    },

    {
        direction: "center",
        name: "Brahmasthan",
        association: "Brahma",
        element: "Space",
        column: 1,
        row: 1,
        color: "#eab308"
    },

    {
        direction: "east",
        name: "Indra",
        association: "Indra",
        element: null,
        column: 2,
        row: 1,
        color: "#34d399"
    },

    {
        direction: "southwest",
        name: "Nairitya",
        association: "Nirriti",
        element: "Earth",
        column: 0,
        row: 0,
        color: "#a16207"
    },

    {
        direction: "south",
        name: "Yama",
        association: "Yama",
        element: null,
        column: 1,
        row: 0,
        color: "#94a3b8"
    },

    {
        direction: "southeast",
        name: "Agni",
        association: "Agni",
        element: "Fire",
        column: 2,
        row: 0,
        color: "#ef4444"
    }

]);


const AREA_TOLERANCE = 0.000001;


const DEFAULT_PREFERENCES = Object.freeze({

    kitchen: ["southeast", "northwest"],

    bedroom: ["southwest", "south", "west"],

    master_bedroom: ["southwest"],

    guest_bedroom: ["northwest"],

    living_room: ["north", "east", "northeast"],

    puja_room: ["northeast"],

    prayer_room: ["northeast"],

    study: ["north", "east", "northeast"],

    dining_room: ["west", "east"],

    bathroom: ["west", "northwest"],

    courtyard: ["center"],

    open_space: ["center"]

});


const OPEN_SPACE_TYPES = new Set([

    "courtyard",

    "open_courtyard",

    "open_space",

    "atrium"

]);


// ==========================================
// GEOMETRY HELPERS
// ==========================================

const round = value =>
    Number(value.toFixed(6));


const normalize = value =>
    String(value ?? "")
        .trim()
        .toLowerCase()
        .replace(/[\s-]+/g, "_");


const normalizeDirection = value => {

    const direction = normalize(value)
        .replace(/_/g, "");

    const aliases = {

        n: "north",
        s: "south",
        e: "east",
        w: "west",

        ne: "northeast",
        nw: "northwest",
        se: "southeast",
        sw: "southwest",

        centre: "center",
        central: "center"

    };

    return aliases[direction] ?? direction;

};


const toRing = boundary => {

    if (
        !Array.isArray(boundary) ||
        boundary.length < 3
    ) {

        throw new Error(
            "Invalid Vastu polygon boundary."
        );

    }

    const ring = boundary.map(point => {

        if (
            !Number.isFinite(point.x) ||
            !Number.isFinite(point.y)
        ) {

            throw new Error(
                "Invalid Vastu polygon coordinate."
            );

        }

        return [point.x, point.y];

    });

    const first = ring[0];

    const last = ring[ring.length - 1];

    if (
        first[0] !== last[0] ||
        first[1] !== last[1]
    ) {

        ring.push([...first]);

    }

    return ring;

};


const regionPolygon = region => [

    toRing(region.boundary),

    ...(region.holes ?? []).map(toRing)

];


const ringArea = ring => {

    let area = 0;

    for (
        let i = 0;
        i < ring.length - 1;
        i++
    ) {

        area +=

            ring[i][0] * ring[i + 1][1] -

            ring[i + 1][0] * ring[i][1];

    }

    return Math.abs(area) / 2;

};


const geometryArea = geometry =>

    geometry.reduce((total, polygon) => {

        const outerArea =
            ringArea(polygon[0]);

        const holesArea =
            polygon.slice(1).reduce(

                (sum, ring) =>
                    sum + ringArea(ring),

                0

            );

        return total +
            Math.max(0, outerArea - holesArea);

    }, 0);


const unionGeometries = geometries => {

    const validGeometries =
        geometries.filter(
            geometry => geometry.length > 0
        );

    if (validGeometries.length === 0) {

        return [];

    }

    return polygonClipping.union(
        ...validGeometries
    );

};


const intersectGeometries = (first, second) => {

    if (
        first.length === 0 ||
        second.length === 0
    ) {

        return [];

    }

    return polygonClipping.intersection(
        first,
        second
    );

};


const toBoundary = ring =>
    ring.slice(0, -1).map(
        ([x, y]) => ({
            x: round(x),
            y: round(y)
        })
    );


const toRegions = geometry =>

    geometry.map(polygon => ({

        boundary: toBoundary(polygon[0]),

        holes: polygon.slice(1).map(toBoundary)

    }));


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


const getBounds = geometry => {

    const points = geometry.flat(2);

    if (points.length === 0) {

        throw new Error(
            "Vastu reference geometry is empty."
        );

    }

    return {

        minX: Math.min(
            ...points.map(point => point[0])
        ),

        maxX: Math.max(
            ...points.map(point => point[0])
        ),

        minY: Math.min(
            ...points.map(point => point[1])
        ),

        maxY: Math.max(
            ...points.map(point => point[1])
        )

    };

};


const getSpaceGeometry = space => {

    if (
        Array.isArray(space.usableRegions) &&
        space.usableRegions.length > 0
    ) {

        return unionGeometries(

            space.usableRegions.map(
                region => [regionPolygon(region)]
            )

        );

    }

    if (Array.isArray(space.boundary)) {

        return [regionPolygon(space)];

    }

    throw new Error(
        `Missing geometry for space: ${space.id}`
    );

};


const getWallGeometry = floor => {

    if (!Array.isArray(floor.wallRegions)) {

        return [];

    }

    return unionGeometries(

        floor.wallRegions.map(
            region => [regionPolygon(region)]
        )

    );

};


// ==========================================
// GENERATE VASTU ZONES
// ==========================================

const generateVastuZones = referenceGeometry => {

    const bounds = getBounds(referenceGeometry);

    const width =
        bounds.maxX - bounds.minX;

    const height =
        bounds.maxY - bounds.minY;

    if (
        width <= AREA_TOLERANCE ||
        height <= AREA_TOLERANCE
    ) {

        throw new Error(
            "Invalid Vastu reference dimensions."
        );

    }

    const cellWidth = width / 3;

    const cellHeight = height / 3;

    return VASTU_ZONES.map(definition => {

        const minX =

            bounds.minX +

            definition.column * cellWidth;

        const minY =

            bounds.minY +

            definition.row * cellHeight;

        const boundary = rectangle(

            minX,

            minY,

            minX + cellWidth,

            minY + cellHeight

        );

        const geometry =
            [[toRing(boundary)]];

        const clippedGeometry =
            intersectGeometries(

                geometry,

                referenceGeometry

            );

        return {

            direction: definition.direction,

            name: definition.name,

            association: definition.association,

            element: definition.element,

            color: definition.color,

            boundary,

            regions: toRegions(clippedGeometry),

            area: round(
                geometryArea(clippedGeometry)
            ),

            labelPosition: {

                x: round(minX + cellWidth / 2),

                y: round(minY + cellHeight / 2)

            },

            geometry: clippedGeometry

        };

    });

};


// ==========================================
// RESOLVE ROOM PREFERENCES
// ==========================================

const getPreferredDirections = (
    spaceType,
    preferences
) => {

    const type = normalize(spaceType);

    const customDirections = preferences

        .filter(
            preference =>
                normalize(preference.spaceType) === type
        )

        .map(
            preference =>
                normalizeDirection(
                    preference.preferredDirection
                )
        )

        .filter(
            direction =>
                VASTU_ZONES.some(
                    zone => zone.direction === direction
                )
        );

    if (customDirections.length > 0) {

        return [...new Set(customDirections)];

    }

    return DEFAULT_PREFERENCES[type] ?? [];

};


// ==========================================
// ANALYZE ROOM PLACEMENT
// ==========================================

const analyzeRoomVastuPlacement = ({

    space,

    zones,

    preferences = []

}) => {

    const geometry = getSpaceGeometry(space);

    const area = geometryArea(geometry);

    if (area <= AREA_TOLERANCE) {

        throw new Error(
            `Invalid usable area for space: ${space.id}`
        );

    }

    const overlaps = zones.map(zone => {

        const overlapArea = geometryArea(

            intersectGeometries(

                geometry,

                zone.geometry

            )

        );

        return {

            direction: zone.direction,

            zoneName: zone.name,

            association: zone.association,

            area: round(overlapArea),

            percentage: round(
                overlapArea / area * 100
            )

        };

    })

        .filter(
            overlap =>
                overlap.area > AREA_TOLERANCE
        )

        .sort(
            (a, b) => b.area - a.area
        );

    const dominantZone =
        overlaps[0] ?? null;

    const preferredDirections =
        getPreferredDirections(

            space.spaceType,

            preferences

        );

    const preferredArea = overlaps

        .filter(
            overlap =>
                preferredDirections.includes(
                    overlap.direction
                )
        )

        .reduce(
            (total, overlap) =>
                total + overlap.area,

            0
        );

    const preferredPercentage =

        preferredDirections.length > 0

            ? round(
                Math.min(
                    100,
                    preferredArea / area * 100
                )
            )

            : null;

    return {

        spaceId: space.id,

        spaceType: space.spaceType,

        name: space.name ?? space.spaceType,

        usableArea: round(area),

        actualDirection:
            dominantZone?.direction ?? null,

        zoneName:
            dominantZone?.zoneName ?? null,

        association:
            dominantZone?.association ?? null,

        preferredDirections,

        preferredPercentage,

        isAligned:

            preferredPercentage === null

                ? null

                : preferredPercentage >= 50,

        overlaps

    };

};


// ==========================================
// ANALYZE BRAHMASTHAN
// ==========================================

const analyzeBrahmasthan = ({

    floor,

    zones

}) => {

    const center = zones.find(
        zone => zone.direction === "center"
    );

    const totalArea =
        geometryArea(center.geometry);

    const occupiedSpaces = [];

    const occupiedGeometries = [];

    for (const space of floor.spaces ?? []) {

        if (
            OPEN_SPACE_TYPES.has(
                normalize(space.spaceType)
            )
        ) {

            continue;

        }

        const overlap = intersectGeometries(

            getSpaceGeometry(space),

            center.geometry

        );

        const overlapArea =
            geometryArea(overlap);

        if (overlapArea > AREA_TOLERANCE) {

            occupiedGeometries.push(overlap);

            occupiedSpaces.push({

                spaceId: space.id,

                name: space.name ??
                    space.spaceType,

                spaceType: space.spaceType,

                occupiedArea: round(overlapArea)

            });

        }

    }

    const wallOverlap = intersectGeometries(

        getWallGeometry(floor),

        center.geometry

    );

    occupiedGeometries.push(wallOverlap);

    const occupiedGeometry =
        unionGeometries(occupiedGeometries);

    const occupiedArea = Math.min(

        totalArea,

        geometryArea(occupiedGeometry)

    );

    const unoccupiedArea =
        Math.max(0, totalArea - occupiedArea);

    const occupiedPercentage =

        totalArea > AREA_TOLERANCE

            ? round(
                occupiedArea / totalArea * 100
            )

            : null;

    return {

        name: "Brahmasthan",

        association: "Brahma",

        direction: "center",

        area: round(totalArea),

        occupiedArea: round(occupiedArea),

        unoccupiedArea: round(unoccupiedArea),

        occupiedPercentage,

        wallArea: round(
            geometryArea(wallOverlap)
        ),

        isOpen:

            totalArea > AREA_TOLERANCE &&

            occupiedArea <= AREA_TOLERANCE,

        status:

            totalArea <= AREA_TOLERANCE

                ? "not_applicable"

                : occupiedArea <= AREA_TOLERANCE

                    ? "unoccupied"

                    : unoccupiedArea <= AREA_TOLERANCE

                        ? "occupied"

                        : "partially_occupied",

        occupiedSpaces,

        regions: center.regions,

        isOpenToSkyVerified: false,

        interpretation:
            "Plan-level occupancy analysis only."

    };

};


// ==========================================
// GENERATE COMPLETE VASTU REPORT
// ==========================================

const generateVastuReport = ({

    blueprint,

    architecturalBlueprint

} = {}) => {

    if (blueprint?.vastu?.enabled !== true) {

        return null;

    }

    try {

        const floors =
            architecturalBlueprint?.floors;

        if (
            !Array.isArray(floors) ||
            floors.length === 0
        ) {

            throw new Error(
                "Architectural floors are required."
            );

        }

        const preferences =
            blueprint.vastu.spacePreferences ?? [];

        // Use a consistent reference envelope
        // across all floors.

        const buildingGeometry =
            unionGeometries(

                floors.flatMap(floor => [

                    ...(floor.spaces ?? []).map(
                        getSpaceGeometry
                    ),

                    getWallGeometry(floor)

                ])

            );

        if (
            geometryArea(buildingGeometry) <=
            AREA_TOLERANCE
        ) {

            throw new Error(
                "Building geometry is empty."
            );

        }

        const referenceBounds =
            getBounds(buildingGeometry);

        // Keep the complete rectangular envelope
        // so central courtyards and voids remain
        // visible in the Mandala.

        const referenceBoundary = rectangle(

            referenceBounds.minX,

            referenceBounds.minY,

            referenceBounds.maxX,

            referenceBounds.maxY

        );

        const referenceGeometry = [

            [toRing(referenceBoundary)]

        ];

        const zones =
            generateVastuZones(referenceGeometry);

        const publicZones = zones.map(
            ({ geometry, ...zone }) => zone
        );

        const floorReports = floors.map(floor => {

            const roomAnalysis =

                (floor.spaces ?? []).map(
                    space =>
                        analyzeRoomVastuPlacement({

                            space,

                            zones,

                            preferences

                        })
                );

            const brahmasthan =
                analyzeBrahmasthan({

                    floor,

                    zones

                });

            const evaluatedRooms =
                roomAnalysis.filter(
                    room => room.isAligned !== null
                );

            const alignedRooms =
                evaluatedRooms.filter(
                    room => room.isAligned
                );

            return {

                floorIndex: floor.floorIndex,

                zones: structuredClone(publicZones),

                roomAnalysis,

                brahmasthan,

                summary: {

                    totalRooms:
                        roomAnalysis.length,

                    evaluatedRooms:
                        evaluatedRooms.length,

                    alignedRooms:
                        alignedRooms.length,

                    misalignedRooms:

                        evaluatedRooms.length -

                        alignedRooms.length

                }

            };

        });

        return {

            enabled: true,

            isSuccessful: true,

            status: "completed",

            schemaVersion: "1.0",

            mandalaType: "3x3",

            priority:
                blueprint.vastu.priority ?? "balanced",

            unit:
                architecturalBlueprint.unit ??
                blueprint.plot?.unit ??
                null,

            coordinateSystem: {

                xAxis: "east",

                yAxis: "north",

                zAxis: "up"

            },

            referenceType:
                "building_bounding_envelope",

            referenceBoundary,

            floors: floorReports,

            errors: [],

            limitations: [

                "Simplified traditional nine-zone Vastu analysis.",

                "Directional alignment uses room area overlap.",

                "North follows the architectural coordinate convention.",

                "Central openness does not verify open-to-sky conditions.",

                "Vastu analysis is not structural or building code certification."

            ]

        };

    } catch (error) {

        return {

            enabled: true,

            isSuccessful: false,

            status: "vastu_analysis_failed",

            schemaVersion: "1.0",

            floors: [],

            errors: [error.message]

        };

    }

};


export {

    generateVastuZones,

    analyzeRoomVastuPlacement,

    analyzeBrahmasthan,

    generateVastuReport

};


export default generateVastuReport;
