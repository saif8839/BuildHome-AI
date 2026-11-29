import polygonClipping from "polygon-clipping";


// ==========================================
// DEFAULT CONFIGURATION
// ==========================================

const DEFAULT_PHYSICAL_WALL_OPTIONS = Object.freeze({

    exteriorThicknessInches: 9,

    interiorThicknessInches: 4.5,

    tolerance: 0.000001,

    unsharedWallPolicy: "unresolved"
});


// ==========================================
// GENERAL HELPERS
// ==========================================

const isObject = value =>

    value !== null &&

    typeof value === "object" &&

    !Array.isArray(value);


const isPositiveNumber = value =>

    typeof value === "number" &&

    Number.isFinite(value) &&

    value > 0;


const isValidPoint = point =>

    isObject(point) &&

    Number.isFinite(point.x) &&

    Number.isFinite(point.y);


const round = value =>

    Number(value.toFixed(9));


const convertInchesToLayoutUnit = (

    inches,

    unit

) => {

    if (unit === "ft") {

        return inches / 12;
    }

    if (unit === "m") {

        return inches * 0.0254;
    }

    throw new Error(

        `Unsupported measurement unit: ${unit}`
    );
};


// ==========================================
// OPTIONS VALIDATION
// ==========================================

const validateOptions = customOptions => {

    if (!isObject(customOptions)) {

        throw new Error(

            "Physical wall options must be an object."
        );
    }


    const options = {

        ...DEFAULT_PHYSICAL_WALL_OPTIONS,

        ...customOptions
    };


    for (const key of [

        "exteriorThicknessInches",

        "interiorThicknessInches",

        "tolerance"

    ]) {

        if (!isPositiveNumber(options[key])) {

            throw new Error(

                `${key} must be a positive finite number.`
            );
        }
    }


    if (![

        "unresolved",

        "assume_exterior"

    ].includes(options.unsharedWallPolicy)) {

        throw new Error(

            "Invalid unshared wall policy."
        );
    }


    return options;
};


// ==========================================
// POLYGON AREA CALCULATIONS
// ==========================================

const calculateRingArea = ring => {

    if (!Array.isArray(ring) || ring.length < 3) {

        return 0;
    }


    const originX = ring[0][0];

    const originY = ring[0][1];

    let signedArea = 0;


    for (let index = 0; index < ring.length; index++) {

        const current = ring[index];

        const next = ring[(index + 1) % ring.length];


        signedArea +=

            (current[0] - originX) *

            (next[1] - originY) -

            (next[0] - originX) *

            (current[1] - originY);
    }


    return Math.abs(signedArea) / 2;
};


const calculateMultiPolygonArea = multiPolygon => {

    let totalArea = 0;


    for (const polygon of multiPolygon) {

        if (!polygon.length) {

            continue;
        }


        const exteriorArea =

            calculateRingArea(polygon[0]);


        const holesArea = polygon

            .slice(1)

            .reduce(

                (total, ring) =>

                    total + calculateRingArea(ring),

                0
            );


        totalArea += exteriorArea - holesArea;
    }


    return Math.max(0, totalArea);
};


// ==========================================
// POLYGON FORMAT CONVERSION
// ==========================================

const closeRing = boundary => {

    if (!Array.isArray(boundary) || boundary.length < 3) {

        throw new Error("Invalid polygon boundary.");
    }


    const ring = boundary.map(point => {

        if (!isValidPoint(point)) {

            throw new Error(

                "Polygon contains invalid coordinates."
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


const toOpenBoundary = ring => {

    const boundary = ring.map(

        ([x, y]) => ({ x, y })
    );


    const first = boundary[0];

    const last = boundary[boundary.length - 1];


    if (

        first &&

        last &&

        first.x === last.x &&

        first.y === last.y

    ) {

        boundary.pop();
    }


    return boundary;
};


const serializeMultiPolygon = multiPolygon =>

    multiPolygon.map(polygon => ({

        boundary: toOpenBoundary(polygon[0]),

        holes: polygon

            .slice(1)

            .map(toOpenBoundary),

        area: round(

            calculateMultiPolygonArea([polygon])
        )
    }));


// ==========================================
// BUILDABLE REGION GEOMETRY
// ==========================================

const createBuildableGeometry = blueprint => {

    const regions =

        blueprint?.geometry?.buildableRegions;


    if (

        !Array.isArray(regions) ||

        regions.length === 0

    ) {

        throw new Error(

            "Blueprint buildable regions are required."
        );
    }


    const polygons = regions.map(region => {

        if (!isObject(region)) {

            throw new Error(

                "Invalid buildable region."
            );
        }


        const exterior = closeRing(

            region.boundary
        );


        const holes = region.holes ?? [];


        if (!Array.isArray(holes)) {

            throw new Error(

                "Buildable region holes must be an array."
            );
        }


        return [

            exterior,

            ...holes.map(closeRing)
        ];
    });


    const geometry = polygonClipping.union(

        ...polygons
    );


    if (calculateMultiPolygonArea(geometry) <= 0) {

        throw new Error(

            "Buildable geometry has no positive area."
        );
    }


    return geometry;
};


// ==========================================
// WALL CLASSIFICATION
// ==========================================
const classifyWall = (wall, options) => {

    // ==========================================
    // ARCHITECTURAL CLASSIFICATION
    // ==========================================

    if (wall.architecturalClassification !== undefined) {

        const classification =
            wall.architecturalClassification;

        if (!isObject(classification)) {

            throw new Error(
                `Wall ${wall.id} has invalid architectural classification.`
            );
        }

        const {
            wallType,
            classificationSource,
            confidence,
            isGeometricallyResolved,
            isStructurallyVerified,
            evidence
        } = classification;


        const supportedWallTypes = [

            "interior",

            "exterior",

            "void_facing",

            "unresolved"
        ];


        if (!supportedWallTypes.includes(wallType)) {

            throw new Error(
                `Wall ${wall.id} has an unsupported architectural wall type.`
            );
        }


        if (
            typeof classificationSource !== "string" ||
            !classificationSource.trim() ||
            !isObject(evidence)
        ) {

            throw new Error(
                `Wall ${wall.id} has incomplete classification evidence.`
            );
        }


        if (
            isGeometricallyResolved !==
                (wallType !== "unresolved")
        ) {

            throw new Error(
                `Wall ${wall.id} has inconsistent classification resolution.`
            );
        }


        if (isStructurallyVerified !== false) {

            throw new Error(
                `Wall ${wall.id} contains unsupported structural verification.`
            );
        }


        if (
            evidence.sourceSpaceCount !==
                wall.spaceIds.length
        ) {

            throw new Error(
                `Wall ${wall.id} has inconsistent classification associations.`
            );
        }


        const exteriorLength =
            evidence.exteriorBoundaryLength;

        const voidLength =
            evidence.voidBoundaryLength;


        for (const length of [

            exteriorLength,

            voidLength

        ]) {

            if (
                !Number.isFinite(length) ||
                length < 0 ||
                length > wall.length + options.tolerance
            ) {

                throw new Error(
                    `Wall ${wall.id} has invalid boundary coverage evidence.`
                );
            }
        }


        if (
            wallType !== "unresolved" &&
            confidence !== "geometric"
        ) {

            throw new Error(
                `Wall ${wall.id} lacks geometric classification confidence.`
            );
        }


        // ==========================================
        // CONFIRMED INTERIOR WALL
        // ==========================================

        if (wallType === "interior") {

            if (
                wall.classification !== "shared" ||

                classificationSource !==
                    "shared_internal_boundary" ||

                exteriorLength > options.tolerance ||

                voidLength > options.tolerance
            ) {

                throw new Error(
                    `Wall ${wall.id} has conflicting interior classification.`
                );
            }


            return {

                wallType: "interior",

                classificationSource,

                isAssumed: false
            };
        }


        // ==========================================
        // CONFIRMED EXTERIOR WALL
        // ==========================================

        if (wallType === "exterior") {

            if (
                wall.classification !== "unshared" ||

                classificationSource !==
                    "outer_footprint_boundary" ||

                wall.length - exteriorLength >
                    options.tolerance ||

                voidLength > options.tolerance
            ) {

                throw new Error(
                    `Wall ${wall.id} has conflicting exterior classification.`
                );
            }


            return {

                wallType: "exterior",

                classificationSource,

                isAssumed: false
            };
        }


        // ==========================================
        // ENCLOSED VOID-FACING WALL
        // ==========================================

        if (wallType === "void_facing") {

            if (
                wall.classification !== "unshared" ||

                classificationSource !==
                    "enclosed_void_boundary" ||

                wall.length - voidLength >
                    options.tolerance ||

                exteriorLength > options.tolerance
            ) {

                throw new Error(
                    `Wall ${wall.id} has conflicting enclosed void classification.`
                );
            }


            // An enclosed void is not necessarily
            // a confirmed courtyard.

            return {

                wallType: "unresolved",

                classificationSource:
                    "enclosed_void_requires_confirmation",

                isAssumed: false
            };
        }


        // ==========================================
        // UNRESOLVED ARCHITECTURAL CLASSIFICATION
        // ==========================================

        return {

            wallType: "unresolved",

            classificationSource,

            isAssumed: false
        };
    }


    // ==========================================
    // LEGACY WALL CLASSIFICATION
    // ==========================================

    if (wall.classification === "shared") {

        return {

            wallType: "interior",

            classificationSource: "shared_boundary",

            isAssumed: false
        };
    }


    if (wall.classification === "ambiguous") {

        return {

            wallType: "unresolved",

            classificationSource: "ambiguous_boundary",

            isAssumed: false
        };
    }


    if (wall.classification === "unshared") {

        if (
            options.unsharedWallPolicy ===
                "assume_exterior"
        ) {

            return {

                wallType: "exterior",

                classificationSource: "exterior_assumption",

                isAssumed: true
            };
        }


        return {

            wallType: "unresolved",

            classificationSource: "unshared_boundary",

            isAssumed: false
        };
    }


    throw new Error(
        `Unknown wall classification: ${wall.classification}`
    );
};

// ==========================================
// WALL THICKNESS
// ==========================================

const resolveThickness = (

    wallType,

    unit,

    options

) => {

    if (wallType === "interior") {

        return convertInchesToLayoutUnit(

            options.interiorThicknessInches,

            unit
        );
    }


    if (wallType === "exterior") {

        return convertInchesToLayoutUnit(

            options.exteriorThicknessInches,

            unit
        );
    }


    return null;
};


// ==========================================
// WALL RECTANGLE GENERATION
// ==========================================

const createWallPolygon = (

    start,

    end,

    thickness,

    tolerance

) => {

    const dx = end.x - start.x;

    const dy = end.y - start.y;


    const length = Math.hypot(dx, dy);


    if (

        !Number.isFinite(length) ||

        length <= tolerance

    ) {

        throw new Error(

            "Wall segment is too short or invalid."
        );
    }


    const halfThickness = thickness / 2;


    const normalX = -dy / length;

    const normalY = dx / length;


    const offsetX = normalX * halfThickness;

    const offsetY = normalY * halfThickness;


    return [

        {

            x: start.x + offsetX,

            y: start.y + offsetY
        },

        {

            x: start.x - offsetX,

            y: start.y - offsetY
        },

        {

            x: end.x - offsetX,

            y: end.y - offsetY
        },

        {

            x: end.x + offsetX,

            y: end.y + offsetY
        }
    ];
};


// ==========================================
// WALL INPUT VALIDATION
// ==========================================

const validateWall = (

    wall,

    floor,

    options,

    usedWallIds

) => {

    if (!isObject(wall)) {

        throw new Error("Invalid wall object.");
    }


    if (

        typeof wall.id !== "string" ||

        !wall.id.trim()

    ) {

        throw new Error("Wall ID is required.");
    }


    if (usedWallIds.has(wall.id)) {

        throw new Error(

            `Duplicate wall ID: ${wall.id}`
        );
    }


    usedWallIds.add(wall.id);


    if (wall.floorIndex !== floor.floorIndex) {

        throw new Error(

            `Wall ${wall.id} has an invalid floor index.`
        );
    }


    if (

        !isValidPoint(wall.start) ||

        !isValidPoint(wall.end)

    ) {

        throw new Error(

            `Wall ${wall.id} contains invalid coordinates.`
        );
    }


    if (!isPositiveNumber(wall.height)) {

        throw new Error(

            `Wall ${wall.id} has an invalid height.`
        );
    }


    if (!isPositiveNumber(wall.length)) {

        throw new Error(

            `Wall ${wall.id} has an invalid length.`
        );
    }


    const actualLength = Math.hypot(

        wall.end.x - wall.start.x,

        wall.end.y - wall.start.y
    );


    if (

        actualLength <= options.tolerance ||

        Math.abs(actualLength - wall.length) >

            options.tolerance

    ) {

        throw new Error(

            `Wall ${wall.id} has inconsistent geometry.`
        );
    }


    if (

        !Array.isArray(wall.spaceIds) ||

        wall.spaceIds.length === 0 ||

        wall.spaceIds.some(

            id => typeof id !== "string" || !id.trim()
        ) ||

        new Set(wall.spaceIds).size !==

            wall.spaceIds.length

    ) {

        throw new Error(

            `Wall ${wall.id} has invalid room associations.`
        );
    }


    const expectedClassification =

        wall.spaceIds.length === 1

            ? "unshared"

            : wall.spaceIds.length === 2

                ? "shared"

                : "ambiguous";


    if (

        wall.classification !==

        expectedClassification

    ) {

        throw new Error(

            `Wall ${wall.id} has inconsistent classification.`
        );
    }


    if (

        !Array.isArray(wall.openings) ||

        wall.openings.length > 0

    ) {

        throw new Error(

            `Wall ${wall.id} must not contain existing openings.`
        );
    }
};


// ==========================================
// INDIVIDUAL PHYSICAL WALL GENERATION
// ==========================================

const generatePhysicalWall = ({

    wall,

    unit,

    options,

    buildableGeometry,

    warnings

}) => {

    const classification = classifyWall(

        wall,

        options
    );


    const thickness = resolveThickness(

        classification.wallType,

        unit,

        options
    );


    const physicalWall = {

        ...structuredClone(wall),

        ...classification,

        thickness,

        boundary: null,

        grossFootprintArea: null,

        grossVolume: null,

        isInsideBuildableRegion: null,

        outsideBuildableArea: null
    };


if (thickness === null) {

    const isVoidFacing =

        wall.architecturalClassification?.wallType ===
            "void_facing";


    warnings.push({

        code: isVoidFacing

            ? "UNCONFIRMED_VOID_FACING_WALL"

            : "UNRESOLVED_WALL_TYPE",


        wallId: wall.id,

        floorIndex: wall.floorIndex,


        reason: classification.classificationSource,


        message: isVoidFacing

            ? "Wall faces an enclosed void. Its architectural use must be confirmed before assigning thickness."

            : "Wall thickness cannot be assigned until its type is resolved."
    });


    return {

        wall: physicalWall,

        polygon: null
    };
}


    if (classification.isAssumed) {

        warnings.push({

            code: "ASSUMED_EXTERIOR_WALL",

            wallId: wall.id,

            floorIndex: wall.floorIndex,

            message:

                "Unshared wall is provisionally treated as exterior."
        });
    }


    const boundary = createWallPolygon(

        wall.start,

        wall.end,

        thickness,

        options.tolerance
    );


    const polygon = [closeRing(boundary)];


    const grossFootprintArea =

        calculateMultiPolygonArea([polygon]);


    if (

        !Number.isFinite(grossFootprintArea) ||

        grossFootprintArea <= 0

    ) {

        throw new Error(

            `Wall ${wall.id} has an invalid footprint.`
        );
    }


    const outsideGeometry =

        polygonClipping.difference(

            polygon,

            buildableGeometry
        );


    const outsideArea =

        calculateMultiPolygonArea(

            outsideGeometry
        );


    const isInsideBuildableRegion =

        outsideArea <= options.tolerance ** 2;


    if (!isInsideBuildableRegion) {

        warnings.push({

            code: "WALL_OUTSIDE_BUILDABLE_REGION",

            wallId: wall.id,

            floorIndex: wall.floorIndex,

            outsideArea: round(outsideArea),

            message:

                "Physical wall extends outside the buildable region."
        });
    }


    physicalWall.boundary = boundary;


    physicalWall.grossFootprintArea = round(

        grossFootprintArea
    );


    physicalWall.grossVolume = round(

        grossFootprintArea * wall.height
    );


    physicalWall.isInsideBuildableRegion =

        isInsideBuildableRegion;


    physicalWall.outsideBuildableArea = round(

        outsideArea
    );


    return {

        wall: physicalWall,

        polygon
    };
};


// ==========================================
// FLOOR WALL GENERATION
// ==========================================

const generateFloorWalls = ({

    floor,

    unit,

    options,

    buildableGeometry,

    usedWallIds,

    warnings

}) => {

    if (

        !isObject(floor) ||

        !Number.isInteger(floor.floorIndex) ||

        floor.floorIndex < 0

    ) {

        throw new Error("Invalid floor index.");
    }


    if (

        !Array.isArray(floor.walls) ||

        floor.walls.length === 0

    ) {

        throw new Error(

            `Floor ${floor.floorIndex} contains no walls.`
        );
    }


    const physicalWalls = [];

    const wallPolygons = [];


    for (const wall of floor.walls) {

        validateWall(

            wall,

            floor,

            options,

            usedWallIds
        );


        const result = generatePhysicalWall({

            wall,

            unit,

            options,

            buildableGeometry,

            warnings
        });


        physicalWalls.push(result.wall);


        if (result.polygon) {

            wallPolygons.push(result.polygon);
        }
    }


    // All walls on one floor must have the
    // same height for footprint-based volume
    // calculations to remain mathematically valid.

    const floorHeight = physicalWalls[0].height;


    if (

        physicalWalls.some(

            wall => wall.height !== floorHeight
        )

    ) {

        throw new Error(

            `Floor ${floor.floorIndex} contains inconsistent wall heights.`
        );
    }


    // Union removes overlapping wall footprints.
    // This prevents double-counting junction areas.

    const combinedGeometry =

        wallPolygons.length > 0

            ? polygonClipping.union(...wallPolygons)

            : [];


    const grossFootprintArea = physicalWalls.reduce(

        (total, wall) =>

            total + (wall.grossFootprintArea ?? 0),

        0
    );


    const uniqueFootprintArea =

        calculateMultiPolygonArea(

            combinedGeometry
        );


    const junctionOverlapArea = Math.max(

        0,

        grossFootprintArea - uniqueFootprintArea
    );


    const outsideGeometry =

        combinedGeometry.length > 0

            ? polygonClipping.difference(

                combinedGeometry,

                buildableGeometry
            )

            : [];


    const outsideBuildableArea =

        calculateMultiPolygonArea(

            outsideGeometry
        );


    const interiorWalls = physicalWalls.filter(

        wall => wall.wallType === "interior"
    );


    const exteriorWalls = physicalWalls.filter(

        wall => wall.wallType === "exterior"
    );


    const unresolvedWalls = physicalWalls.filter(

        wall => wall.wallType === "unresolved"
    );


    return {

        floorIndex: floor.floorIndex,

        name: floor.name ?? `Floor ${floor.floorIndex}`,

        floorHeight,

        walls: physicalWalls,

        combinedWallRegions:

            serializeMultiPolygon(combinedGeometry),

        summary: {

            totalWalls: physicalWalls.length,

            totalInteriorWalls: interiorWalls.length,

            totalExteriorWalls: exteriorWalls.length,

            totalUnresolvedWalls: unresolvedWalls.length,

            totalPhysicalWalls: wallPolygons.length,

            totalAssumedWalls: physicalWalls.filter(

                wall => wall.isAssumed

            ).length,

            grossFootprintArea: round(

                grossFootprintArea
            ),

            uniqueFootprintArea: round(

                uniqueFootprintArea
            ),

            junctionOverlapArea: round(

                junctionOverlapArea
            ),

            grossWallVolume: round(

                grossFootprintArea * floorHeight
            ),

            uniqueWallVolume: round(

                uniqueFootprintArea * floorHeight
            ),

            outsideBuildableArea: round(

                outsideBuildableArea
            ),

            isInsideBuildableRegion:

                outsideBuildableArea <=

                options.tolerance ** 2
        }
    };
};


// ==========================================
// BUILDING SUMMARY
// ==========================================

const createBuildingSummary = floors => {

    const summary = {

        totalFloors: floors.length,

        totalWalls: 0,

        totalInteriorWalls: 0,

        totalExteriorWalls: 0,

        totalUnresolvedWalls: 0,

        totalPhysicalWalls: 0,

        totalAssumedWalls: 0,

        grossFootprintArea: 0,

        uniqueFootprintArea: 0,

        junctionOverlapArea: 0,

        grossWallVolume: 0,

        uniqueWallVolume: 0,

        outsideBuildableArea: 0,

        isInsideBuildableRegion: true
    };


    const numericKeys = Object.keys(summary).filter(

        key =>

            key !== "totalFloors" &&

            key !== "isInsideBuildableRegion"
    );


    for (const floor of floors) {

        for (const key of numericKeys) {

            summary[key] += floor.summary[key];
        }


        if (!floor.summary.isInsideBuildableRegion) {

            summary.isInsideBuildableRegion = false;
        }
    }


    for (const key of numericKeys) {

        summary[key] = round(summary[key]);
    }


    return summary;
};


// ==========================================
// MAIN PHYSICAL WALL SERVICE
// ==========================================

const generatePhysicalWalls = (input = {}) => {

    let options = null;

    let unit = null;


    try {

        if (!isObject(input)) {

            throw new Error(

                "Physical wall generation input must be an object."
            );
        }


       const {

    blueprint,

    wallGenerationReport: legacyWallReport,

    wallClassificationReport,

    customOptions = {}

} = input;


// ==========================================
// SELECT WALL REPORT
// ==========================================

const hasClassificationReport =

    wallClassificationReport !== undefined;


if (hasClassificationReport) {

    if (
        !isObject(wallClassificationReport) ||

        wallClassificationReport.isSuccessful !== true
    ) {

        throw new Error(
            "A successful architectural wall classification report is required."
        );
    }


    if (
        !Array.isArray(wallClassificationReport.floors) ||

        wallClassificationReport.floors.length === 0
    ) {

        throw new Error(
            "Architectural wall classification report contains no floors."
        );
    }


    for (const floor of wallClassificationReport.floors) {

        if (
            !isObject(floor) ||

            !Array.isArray(floor.walls) ||

            floor.walls.length === 0
        ) {

            throw new Error(
                "Architectural classification report contains invalid floor walls."
            );
        }


        for (const wall of floor.walls) {

            if (
                !isObject(wall) ||

                !isObject(wall.architecturalClassification)
            ) {

                throw new Error(
                    "Architectural classification report contains an unclassified wall."
                );
            }
        }
    }
}


const wallGenerationReport =

    hasClassificationReport

        ? wallClassificationReport

        : legacyWallReport;

        options = validateOptions(customOptions);


        if (

            !isObject(wallGenerationReport) ||

            wallGenerationReport.isSuccessful !== true

        ) {

            throw new Error(

                "A successful wall generation report is required."
            );
        }


        unit = wallGenerationReport.unit;


        if (!["ft", "m"].includes(unit)) {

            throw new Error(

                "Unsupported wall measurement unit."
            );
        }


        if (blueprint?.plot?.unit !== unit) {

            throw new Error(

                "Blueprint and wall measurement units do not match."
            );
        }


        if (

            !Array.isArray(wallGenerationReport.floors) ||

            wallGenerationReport.floors.length === 0

        ) {

            throw new Error(

                "Wall generation report contains no floors."
            );
        }


        const buildableGeometry =

            createBuildableGeometry(blueprint);


        const warnings = [];

        const usedWallIds = new Set();

        const usedFloorIndexes = new Set();

        const floors = [];


        for (const floor of wallGenerationReport.floors) {

            if (

                usedFloorIndexes.has(floor?.floorIndex)

            ) {

                throw new Error(

                    `Duplicate floor index: ${floor.floorIndex}`
                );
            }


            usedFloorIndexes.add(floor?.floorIndex);


            floors.push(

                generateFloorWalls({

                    floor,

                    unit,

                    options,

                    buildableGeometry,

                    usedWallIds,

                    warnings
                })
            );
        }


        floors.sort(

            (first, second) =>

                first.floorIndex - second.floorIndex
        );


        const summary = createBuildingSummary(floors);


        const isComplete =

            summary.totalUnresolvedWalls === 0;


        // A complete result with assumed exterior
        // classifications is still provisional.

        const isReadyForMaterialEstimation = false;


        let status = "generated";


        if (!summary.isInsideBuildableRegion) {

            status = "requires_geometry_correction";

        } else if (!isComplete) {

            status = "partially_generated";

        } else if (warnings.length > 0) {

            status = "generated_with_warnings";
        }


        return {

            isSuccessful: true,

            status,

            unit,

            areaUnit: unit === "ft" ? "ft2" : "m2",

            volumeUnit: unit === "ft" ? "ft3" : "m3",

            isComplete,

            isReadyForMaterialEstimation,

            errors: [],

            warnings,

            floors,

            summary,

            options
        };


    } catch (error) {

        return {

            isSuccessful: false,

            status: "physical_wall_generation_failed",

            unit,

            areaUnit: null,

            volumeUnit: null,

            isComplete: false,

            isReadyForMaterialEstimation: false,

            errors: [

                error instanceof Error

                    ? error.message

                    : String(error)
            ],

            warnings: [],

            floors: [],

            summary: null,

            options
        };
    }
};


// ==========================================
// EXPORTS
// ==========================================

export {

    DEFAULT_PHYSICAL_WALL_OPTIONS,

    generatePhysicalWalls
};