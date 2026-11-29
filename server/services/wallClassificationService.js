import polygonClipping from "polygon-clipping";

import {
    validatePolygonBoundary
} from "./plotGeometryService.js";


// ==========================================
// DEFAULT CONFIGURATION
// ==========================================

const DEFAULT_WALL_CLASSIFICATION_OPTIONS = Object.freeze({

    tolerance: 0.000001
});


// ==========================================
// GENERAL HELPERS
// ==========================================

const isObject = value =>

    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value);


const isValidPoint = point =>

    isObject(point) &&
    Number.isFinite(point.x) &&
    Number.isFinite(point.y);


const round = value =>

    Number(value.toFixed(9));


const distance = (first, second) =>

    Math.hypot(

        second.x - first.x,

        second.y - first.y
    );


const validateOptions = customOptions => {

    if (!isObject(customOptions)) {

        throw new Error(

            "Wall classification options must be an object."
        );
    }


    const options = {

        ...DEFAULT_WALL_CLASSIFICATION_OPTIONS,

        ...customOptions
    };


    if (

        typeof options.tolerance !== "number" ||

        !Number.isFinite(options.tolerance) ||

        options.tolerance <= 0

    ) {

        throw new Error(

            "Tolerance must be a positive finite number."
        );
    }


    return options;
};


// ==========================================
// POLYGON CONVERSION
// ==========================================

const closeRing = boundary => {

    const ring = boundary.map(

        point => [point.x, point.y]
    );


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


// ==========================================
// AREA CALCULATIONS
// ==========================================

const calculateRingArea = ring => {

    if (!Array.isArray(ring) || ring.length < 3) {

        return 0;
    }


    const originX = ring[0][0];

    const originY = ring[0][1];

    let area = 0;


    for (let index = 0; index < ring.length; index++) {

        const current = ring[index];

        const next = ring[(index + 1) % ring.length];


        area +=

            (current[0] - originX) *

            (next[1] - originY) -

            (next[0] - originX) *

            (current[1] - originY);
    }


    return Math.abs(area) / 2;
};


const calculatePolygonArea = polygon => {

    const exteriorArea =

        calculateRingArea(polygon[0]);


    const holesArea = polygon

        .slice(1)

        .reduce(

            (total, ring) =>

                total + calculateRingArea(ring),

            0
        );


    return Math.max(

        0,

        exteriorArea - holesArea
    );
};


// ==========================================
// BUILDING FOOTPRINT GENERATION
// ==========================================

const createFloorFootprint = (

    floor,

    usedSpaceIds

) => {

    if (

        !Array.isArray(floor.spaces) ||

        floor.spaces.length === 0

    ) {

        throw new Error(

            `Floor ${floor.floorIndex} contains no spaces.`
        );
    }


    const polygons = [];

    const spaceMap = new Map();

    let totalSpaceArea = 0;


    for (const space of floor.spaces) {

        if (

            !isObject(space) ||

            typeof space.id !== "string" ||

            !space.id.trim()

        ) {

            throw new Error(

                "Every space must have a valid ID."
            );
        }


        if (usedSpaceIds.has(space.id)) {

            throw new Error(

                `Duplicate space ID: ${space.id}`
            );
        }


        usedSpaceIds.add(space.id);


        const validation = validatePolygonBoundary(

            space.boundary
        );


        if (!validation.isValid) {

            throw new Error(

                `Space ${space.id} has invalid polygon geometry.`
            );
        }


        totalSpaceArea += validation.area;


        const ring = closeRing(space.boundary);


        polygons.push([ring]);


        spaceMap.set(space.id, {

            id: space.id,

            boundary: space.boundary
        });
    }


    const footprint = polygonClipping.union(

        ...polygons
    );


    const footprintArea = footprint.reduce(

        (total, polygon) =>

            total + calculatePolygonArea(polygon),

        0
    );


    if (

        !Number.isFinite(footprintArea) ||

        footprintArea <= 0

    ) {

        throw new Error(

            `Floor ${floor.floorIndex} has no valid footprint.`
        );
    }


    return {

        footprint,

        footprintArea,

        totalSpaceArea,

        spaceMap
    };
};


// ==========================================
// RING EDGE EXTRACTION
// ==========================================

const extractRingEdges = ring => {

    const edges = [];


    for (let index = 0; index < ring.length - 1; index++) {

        const current = ring[index];

        const next = ring[index + 1];


        edges.push({

            start: {

                x: current[0],

                y: current[1]
            },

            end: {

                x: next[0],

                y: next[1]
            }
        });
    }


    return edges;
};


// ==========================================
// FOOTPRINT BOUNDARY INDEX
// ==========================================

const createBoundaryIndex = (

    footprint,

    floorIndex

) => {

    const exteriorEdges = [];

    const voidEdges = [];

    const regions = [];

    const enclosedVoids = [];


    footprint.forEach((polygon, regionIndex) => {

        const regionId =

            `floor-${floorIndex}-region-${regionIndex + 1}`;


        const exteriorRing = polygon[0];


        for (const edge of extractRingEdges(exteriorRing)) {

            exteriorEdges.push({

                ...edge,

                regionId
            });
        }


        const holes = polygon.slice(1);


        holes.forEach((ring, holeIndex) => {

            const voidId =

                `${regionId}-void-${holeIndex + 1}`;


            const area = calculateRingArea(ring);


            enclosedVoids.push({

                id: voidId,

                regionId,

                floorIndex,

                boundary: toOpenBoundary(ring),

                area: round(area),

                classification: "enclosed_unallocated_region",

                isConfirmedCourtyard: false
            });


            for (const edge of extractRingEdges(ring)) {

                voidEdges.push({

                    ...edge,

                    regionId,

                    voidId
                });
            }
        });


        regions.push({

            id: regionId,

            boundary: toOpenBoundary(exteriorRing),

            holes: holes.map(toOpenBoundary),

            area: round(

                calculatePolygonArea(polygon)
            )
        });
    });


    return {

        exteriorEdges,

        voidEdges,

        regions,

        enclosedVoids
    };
};


// ==========================================
// COLLINEAR SEGMENT OVERLAP
// ==========================================

const calculateOverlapInterval = (

    wall,

    edge,

    tolerance

) => {

    const dx = wall.end.x - wall.start.x;

    const dy = wall.end.y - wall.start.y;

    const length = Math.hypot(dx, dy);


    if (length <= tolerance) {

        return null;
    }


    const unitX = dx / length;

    const unitY = dy / length;


    const startX = edge.start.x - wall.start.x;

    const startY = edge.start.y - wall.start.y;

    const endX = edge.end.x - wall.start.x;

    const endY = edge.end.y - wall.start.y;


    // Perpendicular distance from the wall line.

    const startDistance = Math.abs(

        startX * unitY - startY * unitX
    );


    const endDistance = Math.abs(

        endX * unitY - endY * unitX
    );


    if (

        startDistance > tolerance ||

        endDistance > tolerance

    ) {

        return null;
    }


    // Project both edge endpoints onto the wall.

    const startProjection =

        startX * unitX + startY * unitY;


    const endProjection =

        endX * unitX + endY * unitY;


    const overlapStart = Math.max(

        0,

        Math.min(startProjection, endProjection)
    );


    const overlapEnd = Math.min(

        length,

        Math.max(startProjection, endProjection)
    );


    if (overlapEnd <= overlapStart) {

        return null;
    }


    return {

        start: overlapStart,

        end: overlapEnd
    };
};


// ==========================================
// INTERVAL MERGING
// ==========================================

const mergeIntervals = intervals => {

    if (intervals.length === 0) {

        return [];
    }


    const sorted = intervals

        .map(interval => ({ ...interval }))

        .sort(

            (first, second) =>

                first.start - second.start
        );


    const merged = [sorted[0]];


    for (let index = 1; index < sorted.length; index++) {

        const current = sorted[index];

        const previous = merged[merged.length - 1];


        if (current.start <= previous.end) {

            previous.end = Math.max(

                previous.end,

                current.end
            );

        } else {

            merged.push(current);
        }
    }


    return merged;
};


// ==========================================
// BOUNDARY COVERAGE
// ==========================================

const calculateBoundaryCoverage = (

    wall,

    edges,

    tolerance

) => {

    const intervals = [];

    const regionIds = new Set();

    const voidIds = new Set();


    for (const edge of edges) {

        const interval = calculateOverlapInterval(

            wall,

            edge,

            tolerance
        );


        if (!interval) {

            continue;
        }


        intervals.push(interval);


        if (edge.regionId) {

            regionIds.add(edge.regionId);
        }


        if (edge.voidId) {

            voidIds.add(edge.voidId);
        }
    }


    const merged = mergeIntervals(intervals);


    const coveredLength = merged.reduce(

        (total, interval) =>

            total + interval.end - interval.start,

        0
    );


    return {

        coveredLength,

        regionIds: [...regionIds].sort(),

        voidIds: [...voidIds].sort()
    };
};


// ==========================================
// SOURCE SPACE BOUNDARY VALIDATION
// ==========================================

const validateSourceSpaceBoundary = (

    wall,

    space,

    tolerance

) => {

    const edges = extractRingEdges(

        closeRing(space.boundary)
    );


    const coverage = calculateBoundaryCoverage(

        wall,

        edges,

        tolerance
    );


    const length = distance(

        wall.start,

        wall.end
    );


    return (

        length - coverage.coveredLength <= tolerance
    );
};

// ==========================================
// WALL GEOMETRY INTEGRITY VALIDATION
// ==========================================

const validateDuplicateWallGeometry = ({
    walls,
    floorIndex,
    tolerance
}) => {

    for (let firstIndex = 0; firstIndex < walls.length; firstIndex++) {

        const firstWall = walls[firstIndex];

        for (
            let secondIndex = firstIndex + 1;
            secondIndex < walls.length;
            secondIndex++
        ) {

            const secondWall = walls[secondIndex];

            // Quickly exclude walls whose bounding boxes
            // cannot overlap.

            if (
                Math.max(firstWall.start.x, firstWall.end.x) + tolerance <
                    Math.min(secondWall.start.x, secondWall.end.x) ||

                Math.max(secondWall.start.x, secondWall.end.x) + tolerance <
                    Math.min(firstWall.start.x, firstWall.end.x) ||

                Math.max(firstWall.start.y, firstWall.end.y) + tolerance <
                    Math.min(secondWall.start.y, secondWall.end.y) ||

                Math.max(secondWall.start.y, secondWall.end.y) + tolerance <
                    Math.min(firstWall.start.y, firstWall.end.y)
            ) {

                continue;
            }

            // Use a stricter numerical tolerance here so
            // genuinely separate, nearly coincident walls
            // are not automatically treated as duplicates.

            const coordinateScale = Math.max(
                1,
                Math.abs(firstWall.start.x),
                Math.abs(firstWall.start.y),
                Math.abs(firstWall.end.x),
                Math.abs(firstWall.end.y),
                Math.abs(secondWall.start.x),
                Math.abs(secondWall.start.y),
                Math.abs(secondWall.end.x),
                Math.abs(secondWall.end.y)
            );

            const geometryTolerance = Math.min(
                tolerance,
                Math.max(
                    tolerance * 0.000001,
                    Number.EPSILON * coordinateScale * 32
                )
            );

            const overlap = calculateOverlapInterval(
                firstWall,
                secondWall,
                geometryTolerance
            );

            if (!overlap) {

                continue;
            }

            const overlapLength =
                overlap.end - overlap.start;

            // Endpoint-only contact is permitted.
            // Positive overlapping geometry is not.

            if (overlapLength > tolerance) {

                throw new Error(
                    `Floor ${floorIndex} contains duplicate or overlapping wall geometry between ${firstWall.id} and ${secondWall.id}.`
                );
            }
        }
    }
};


// ==========================================
// SPACE WALL COVERAGE VALIDATION
// ==========================================

const validateCompleteSpaceWallCoverage = ({
    walls,
    spaceMap,
    floorIndex,
    tolerance
}) => {

    // Index walls by their associated spaces.
    // Shared walls belong to both source spaces.

    const wallsBySpace = new Map();

    for (const spaceId of spaceMap.keys()) {

        wallsBySpace.set(spaceId, []);
    }

    for (const wall of walls) {

        for (const spaceId of wall.spaceIds) {

            const associatedWalls =
                wallsBySpace.get(spaceId);

            if (!associatedWalls) {

                throw new Error(
                    `Wall ${wall.id} references unknown space ${spaceId}.`
                );
            }

            associatedWalls.push(wall);
        }
    }

    // Independently verify every original room edge.

    for (const [spaceId, space] of spaceMap) {

        const associatedWalls =
            wallsBySpace.get(spaceId);

        if (associatedWalls.length === 0) {

            throw new Error(
                `Floor ${floorIndex} has missing walls for space ${spaceId}.`
            );
        }

        const sourceEdges = extractRingEdges(
            closeRing(space.boundary)
        );

        for (
            let edgeIndex = 0;
            edgeIndex < sourceEdges.length;
            edgeIndex++
        ) {

            const sourceEdge = sourceEdges[edgeIndex];

            const requiredLength = distance(
                sourceEdge.start,
                sourceEdge.end
            );

            if (requiredLength <= tolerance) {

                throw new Error(
                    `Space ${spaceId} contains a boundary edge shorter than or equal to the classification tolerance.`
                );
            }

            const coverage = calculateBoundaryCoverage(
                sourceEdge,
                associatedWalls,
                tolerance
            );

            const uncoveredLength = Math.max(
                0,
                requiredLength - coverage.coveredLength
            );

            if (uncoveredLength > tolerance) {

                throw new Error(
                    `Floor ${floorIndex} has incomplete wall coverage for space ${spaceId}, boundary edge ${edgeIndex}. Missing length: ${round(uncoveredLength)}.`
                );
            }
        }
    }
};


// ==========================================
// COMPLETE FLOOR WALL INTEGRITY VALIDATION
// ==========================================

const validateFloorWallIntegrity = ({
    walls,
    spaceMap,
    floorIndex,
    tolerance
}) => {

    validateDuplicateWallGeometry({

        walls,

        floorIndex,

        tolerance
    });

    validateCompleteSpaceWallCoverage({

        walls,

        spaceMap,

        floorIndex,

        tolerance
    });
};

// ==========================================
// WALL INPUT VALIDATION
// ==========================================

const validateWall = ({

    wall,

    floorIndex,

    spaceMap,

    usedWallIds,

    tolerance

}) => {

    if (

        !isObject(wall) ||

        typeof wall.id !== "string" ||

        !wall.id.trim()

    ) {

        throw new Error("Invalid wall ID.");
    }


    if (usedWallIds.has(wall.id)) {

        throw new Error(

            `Duplicate wall ID: ${wall.id}`
        );
    }


    usedWallIds.add(wall.id);


    if (wall.floorIndex !== floorIndex) {

        throw new Error(

            `Wall ${wall.id} belongs to an incorrect floor.`
        );
    }


    if (

        !isValidPoint(wall.start) ||

        !isValidPoint(wall.end)

    ) {

        throw new Error(

            `Wall ${wall.id} has invalid coordinates.`
        );
    }


    const actualLength = distance(

        wall.start,

        wall.end
    );


    if (

        !Number.isFinite(actualLength) ||

        actualLength <= tolerance ||

        !Number.isFinite(wall.length) ||

        wall.length <= 0 ||

        Math.abs(actualLength - wall.length) > tolerance

    ) {

        throw new Error(

            `Wall ${wall.id} has inconsistent length.`
        );
    }


    if (

        !Array.isArray(wall.spaceIds) ||

        wall.spaceIds.length === 0 ||

        new Set(wall.spaceIds).size !==

            wall.spaceIds.length

    ) {

        throw new Error(

            `Wall ${wall.id} has invalid space associations.`
        );
    }


    for (const spaceId of wall.spaceIds) {

        const space = spaceMap.get(spaceId);


        if (!space) {

            throw new Error(

                `Wall ${wall.id} references unknown space ${spaceId}.`
            );
        }


        if (

            !validateSourceSpaceBoundary(

                wall,

                space,

                tolerance
            )

        ) {

            throw new Error(

                `Wall ${wall.id} does not match the boundary of space ${spaceId}.`
            );
        }
    }


    const expectedClassification =

        wall.spaceIds.length === 1

            ? "unshared"

            : wall.spaceIds.length === 2

                ? "shared"

                : "ambiguous";


    if (

        wall.classification !== expectedClassification

    ) {

        throw new Error(

            `Wall ${wall.id} has inconsistent source classification.`
        );
    }
};


// ==========================================
// INDIVIDUAL WALL CLASSIFICATION
// ==========================================

const classifyWall = ({

    wall,

    boundaryIndex,

    tolerance

}) => {

    const actualLength = distance(

        wall.start,

        wall.end
    );


    const exteriorCoverage =

        calculateBoundaryCoverage(

            wall,

            boundaryIndex.exteriorEdges,

            tolerance
        );


    const voidCoverage =

        calculateBoundaryCoverage(

            wall,

            boundaryIndex.voidEdges,

            tolerance
        );


    const exteriorLength = Math.min(

        actualLength,

        exteriorCoverage.coveredLength
    );


    const voidLength = Math.min(

        actualLength,

        voidCoverage.coveredLength
    );


    const fullyExterior =

        actualLength - exteriorLength <= tolerance;


    const fullyVoidFacing =

        actualLength - voidLength <= tolerance;


    const touchesExterior =

        exteriorLength > tolerance;


    const touchesVoid =

        voidLength > tolerance;


    let wallType = "unresolved";

    let classificationSource = "insufficient_evidence";

    let confidence = "unresolved";


    // Ambiguous source boundaries must never be
    // automatically converted into physical walls.

    if (wall.classification === "ambiguous") {

        classificationSource = "ambiguous_source_boundary";


    } else if (wall.classification === "shared") {

        // A genuine shared partition should not
        // coincide with the exposed union perimeter.

        if (!touchesExterior && !touchesVoid) {

            wallType = "interior";

            classificationSource = "shared_internal_boundary";

            confidence = "geometric";


        } else {

            classificationSource = "conflicting_shared_boundary";
        }


    } else if (wall.classification === "unshared") {

        if (

            fullyExterior &&

            !touchesVoid

        ) {

            wallType = "exterior";

            classificationSource = "outer_footprint_boundary";

            confidence = "geometric";


        } else if (

            fullyVoidFacing &&

            !touchesExterior

        ) {

            wallType = "void_facing";

            classificationSource = "enclosed_void_boundary";

            confidence = "geometric";


        } else if (touchesExterior || touchesVoid) {

            classificationSource = "partial_or_mixed_boundary";


        } else {

            classificationSource = "unmatched_unshared_boundary";
        }
    }


    return {

        ...structuredClone(wall),

        architecturalClassification: {

            wallType,

            classificationSource,

            confidence,

            isGeometricallyResolved:

                wallType !== "unresolved",

            isStructurallyVerified: false,

            evidence: {

                exteriorBoundaryLength:

                    round(exteriorLength),

                voidBoundaryLength:

                    round(voidLength),

                exteriorCoveragePercentage:

                    round(

                        exteriorLength / actualLength * 100
                    ),

                voidCoveragePercentage:

                    round(

                        voidLength / actualLength * 100
                    ),

                exteriorRegionIds:

                    exteriorCoverage.regionIds,

                enclosedVoidIds:

                    voidCoverage.voidIds,

                sourceSpaceCount:

                    wall.spaceIds.length
            }
        }
    };
};


// ==========================================
// CLASSIFICATION WARNINGS
// ==========================================

const createWallWarning = wall => {

    const classification =

        wall.architecturalClassification;


    if (classification.wallType === "unresolved") {

        return {

            code: "UNRESOLVED_ARCHITECTURAL_WALL",

            floorIndex: wall.floorIndex,

            wallId: wall.id,

            reason: classification.classificationSource,

            message:

                "Wall classification requires additional geometric evidence."
        };
    }


    if (classification.wallType === "void_facing") {

        return {

            code: "UNCONFIRMED_ENCLOSED_VOID",

            floorIndex: wall.floorIndex,

            wallId: wall.id,

            message:

                "Wall faces an enclosed unallocated region. Courtyard use is not confirmed."
        };
    }


    return null;
};


// ==========================================
// FLOOR SUMMARY
// ==========================================

const createFloorSummary = ({

    walls,

    footprintArea,

    regions,

    enclosedVoids

}) => {

    const summary = {

        totalWalls: walls.length,

        totalInteriorWalls: 0,

        totalExteriorWalls: 0,

        totalVoidFacingWalls: 0,

        totalUnresolvedWalls: 0,

        totalWallLength: 0,

        interiorWallLength: 0,

        exteriorWallLength: 0,

        voidFacingWallLength: 0,

        unresolvedWallLength: 0,

        footprintArea: round(footprintArea),

        totalFootprintRegions: regions.length,

        totalEnclosedVoids: enclosedVoids.length,

        totalEnclosedVoidArea: 0
    };


    for (const wall of walls) {

        const type =

            wall.architecturalClassification.wallType;


        const length = distance(

            wall.start,

            wall.end
        );


        summary.totalWallLength += length;


        if (type === "interior") {

            summary.totalInteriorWalls++;

            summary.interiorWallLength += length;


        } else if (type === "exterior") {

            summary.totalExteriorWalls++;

            summary.exteriorWallLength += length;


        } else if (type === "void_facing") {

            summary.totalVoidFacingWalls++;

            summary.voidFacingWallLength += length;


        } else {

            summary.totalUnresolvedWalls++;

            summary.unresolvedWallLength += length;
        }
    }


    summary.totalEnclosedVoidArea =

        enclosedVoids.reduce(

            (total, region) => total + region.area,

            0
        );


    for (const key of Object.keys(summary)) {

        summary[key] = round(summary[key]);
    }


    return summary;
};


// ==========================================
// FLOOR CLASSIFICATION
// ==========================================

const classifyFloor = ({

    layoutFloor,

    wallFloor,

    options,

    usedSpaceIds,

    usedWallIds,

    warnings

}) => {

    const floorIndex = layoutFloor.floorIndex;


    if (

        !Array.isArray(wallFloor.walls) ||

        wallFloor.walls.length === 0

    ) {

        throw new Error(

            `Floor ${floorIndex} contains no extracted walls.`
        );
    }


    const {

        footprint,

        footprintArea,

        totalSpaceArea,

        spaceMap

    } = createFloorFootprint(

        layoutFloor,

        usedSpaceIds
    );


    // The union area must not be materially smaller
    // than the sum of the source room areas.
    // Otherwise the source rooms overlap.

    const areaTolerance = Math.max(

        options.tolerance ** 2,

        Number.EPSILON *

        Math.max(totalSpaceArea, footprintArea) *

        64
    );


    if (

        totalSpaceArea - footprintArea > areaTolerance

    ) {

        throw new Error(

            `Floor ${floorIndex} contains overlapping source spaces.`
        );
    }


    const boundaryIndex = createBoundaryIndex(

        footprint,

        floorIndex
    );


    const walls = [];


    for (const wall of wallFloor.walls) {

        validateWall({

            wall,

            floorIndex,

            spaceMap,

            usedWallIds,

            tolerance: options.tolerance
        });


        const classifiedWall = classifyWall({

            wall,

            boundaryIndex,

            tolerance: options.tolerance
        });


        walls.push(classifiedWall);


        const warning = createWallWarning(

            classifiedWall
        );


        if (warning) {

            warnings.push(warning);
        }
    }

    // ==========================================
// VERIFY COMPLETE FLOOR WALL INTEGRITY
// ==========================================

validateFloorWallIntegrity({

    walls,

    spaceMap,

    floorIndex,

    tolerance: options.tolerance
});

    if (boundaryIndex.regions.length > 1) {

        warnings.push({

            code: "DISCONNECTED_FOOTPRINT_REGIONS",

            floorIndex,

            regionCount: boundaryIndex.regions.length,

            message:

                "The floor contains multiple disconnected footprint regions."
        });
    }


    const summary = createFloorSummary({

        walls,

        footprintArea,

        regions: boundaryIndex.regions,

        enclosedVoids: boundaryIndex.enclosedVoids
    });


    return {

        floorIndex,

        name: layoutFloor.name ?? `Floor ${floorIndex}`,

        floorHeight: layoutFloor.floorHeight,

        walls,

        footprintRegions: boundaryIndex.regions,

        enclosedVoids: boundaryIndex.enclosedVoids,

        summary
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

        totalVoidFacingWalls: 0,

        totalUnresolvedWalls: 0,

        totalWallLength: 0,

        interiorWallLength: 0,

        exteriorWallLength: 0,

        voidFacingWallLength: 0,

        unresolvedWallLength: 0,

        totalFootprintArea: 0,

        totalFootprintRegions: 0,

        totalEnclosedVoids: 0,

        totalEnclosedVoidArea: 0
    };


    for (const floor of floors) {

        for (const key of Object.keys(summary)) {

            if (key === "totalFloors") {

                continue;
            }


            if (key === "totalFootprintArea") {

                summary[key] += floor.summary.footprintArea;

            } else {

                summary[key] += floor.summary[key];
            }
        }
    }


    for (const key of Object.keys(summary)) {

        summary[key] = round(summary[key]);
    }


    return summary;
};


// ==========================================
// FLOOR INDEX VALIDATION
// ==========================================

const createFloorMap = (floors, label) => {

    if (!Array.isArray(floors) || floors.length === 0) {

        throw new Error(

            `${label} must contain at least one floor.`
        );
    }


    const floorMap = new Map();


    for (const floor of floors) {

        if (

            !isObject(floor) ||

            !Number.isInteger(floor.floorIndex) ||

            floor.floorIndex < 0

        ) {

            throw new Error(

                `${label} contains an invalid floor index.`
            );
        }


        if (floorMap.has(floor.floorIndex)) {

            throw new Error(

                `${label} contains duplicate floor indexes.`
            );
        }


        floorMap.set(

            floor.floorIndex,

            floor
        );
    }


    return floorMap;
};


// ==========================================
// MAIN WALL CLASSIFICATION SERVICE
// ==========================================

const classifyWalls = (input = {}) => {

    let options = null;

    let unit = null;


    try {

        if (!isObject(input)) {

            throw new Error(

                "Wall classification input must be an object."
            );
        }


        const {

            generatedLayout,

            validationReport,

            wallGenerationReport,

            customOptions = {}

        } = input;


        options = validateOptions(customOptions);


        if (!isObject(generatedLayout)) {

            throw new Error(

                "Generated layout is required."
            );
        }


        if (generatedLayout.schemaVersion !== "1.0") {

            throw new Error(

                "Unsupported layout schema version."
            );
        }


        if (validationReport?.isValid !== true) {

            throw new Error(

                "A valid layout validation report is required."
            );
        }


        if (wallGenerationReport?.isSuccessful !== true) {

            throw new Error(

                "A successful wall generation report is required."
            );
        }


        unit = generatedLayout.unit;


        if (!["ft", "m"].includes(unit)) {

            throw new Error(

                "Unsupported measurement unit."
            );
        }


        if (wallGenerationReport.unit !== unit) {

            throw new Error(

                "Layout and wall measurement units do not match."
            );
        }


        const layoutFloorMap = createFloorMap(

            generatedLayout.floors,

            "Generated layout"
        );


        const wallFloorMap = createFloorMap(

            wallGenerationReport.floors,

            "Wall generation report"
        );


        if (layoutFloorMap.size !== wallFloorMap.size) {

            throw new Error(

                "Layout and wall floor counts do not match."
            );
        }


        const usedSpaceIds = new Set();

        const usedWallIds = new Set();

        const warnings = [];

        const floors = [];


        for (const [floorIndex, layoutFloor] of layoutFloorMap) {

            const wallFloor = wallFloorMap.get(floorIndex);


            if (!wallFloor) {

                throw new Error(

                    `Missing extracted walls for floor ${floorIndex}.`
                );
            }


            if (

                !Number.isFinite(layoutFloor.floorHeight) ||

                layoutFloor.floorHeight <= 0

            ) {

                throw new Error(

                    `Floor ${floorIndex} has an invalid height.`
                );
            }


            floors.push(

                classifyFloor({

                    layoutFloor,

                    wallFloor,

                    options,

                    usedSpaceIds,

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


        let status = "classified";


        if (!isComplete) {

            status = "partially_classified";

        } else if (warnings.length > 0) {

            status = "classified_with_warnings";
        }


        return {

            isSuccessful: true,

            status,

            unit,

            areaUnit: unit === "ft" ? "ft2" : "m2",

            isComplete,

            isStructurallyVerified: false,

            isReadyForMaterialEstimation: false,

            errors: [],

            warnings,

            floors,

            summary,

            options
        };


    } catch (error) {

        return {

            isSuccessful: false,

            status: "wall_classification_failed",

            unit,

            areaUnit: null,

            isComplete: false,

            isStructurallyVerified: false,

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

    DEFAULT_WALL_CLASSIFICATION_OPTIONS,

    classifyWalls
};