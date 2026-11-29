import {
    validatePolygonBoundary
} from "./plotGeometryService.js";


// ==========================================
// DEFAULT WALL GENERATION OPTIONS
// ==========================================

const DEFAULT_WALL_OPTIONS = Object.freeze({

    tolerance: 0.000001
});


// ==========================================
// GEOMETRY UTILITIES
// ==========================================

const subtract = (a, b) => ({

    x: a.x - b.x,

    y: a.y - b.y
});


const dot = (a, b) =>

    a.x * b.x + a.y * b.y;


const cross = (a, b) =>

    a.x * b.y - a.y * b.x;


const distance = (a, b) =>

    Math.hypot(
        b.x - a.x,
        b.y - a.y
    );


const interpolate = (start, end, t) => ({

    x: start.x + (end.x - start.x) * t,

    y: start.y + (end.y - start.y) * t
});


const clonePoint = (point) => ({

    x: point.x,

    y: point.y
});


const round = (value) =>

    Number(value.toFixed(6));


// ==========================================
// POINT COMPARISON
// ==========================================

const pointsEqual = (a, b, tolerance) =>

    distance(a, b) <= tolerance;


// ==========================================
// SEGMENT COMPARISON
// ==========================================

const segmentsEqual = (

    first,

    second,

    tolerance

) => {

    const sameDirection =

        pointsEqual(
            first.start,
            second.start,
            tolerance
        ) &&

        pointsEqual(
            first.end,
            second.end,
            tolerance
        );


    const oppositeDirection =

        pointsEqual(
            first.start,
            second.end,
            tolerance
        ) &&

        pointsEqual(
            first.end,
            second.start,
            tolerance
        );


    return sameDirection || oppositeDirection;
};


// ==========================================
// CANONICAL SEGMENT DIRECTION
// ==========================================

// Store segment endpoints consistently,
// regardless of polygon winding direction.

const canonicalizeSegment = (start, end) => {

    const shouldReverse =

        start.x > end.x ||

        (
            start.x === end.x &&
            start.y > end.y
        );


    return shouldReverse

        ? {
            start: clonePoint(end),
            end: clonePoint(start)
        }

        : {
            start: clonePoint(start),
            end: clonePoint(end)
        };
};


// ==========================================
// POINT ON SEGMENT
// ==========================================

const getPointParameter = (

    point,

    segment,

    tolerance

) => {

    const direction = subtract(

        segment.end,

        segment.start
    );


    const relative = subtract(

        point,

        segment.start
    );


    const length = Math.hypot(

        direction.x,

        direction.y
    );


    if (length <= tolerance) {

        return null;
    }


    // Perpendicular distance from the
    // point to the segment's supporting line.

    const perpendicularDistance =

        Math.abs(
            cross(direction, relative)
        ) / length;


    if (perpendicularDistance > tolerance) {

        return null;
    }


    const parameter =

        dot(relative, direction) /

        dot(direction, direction);


    const parameterTolerance =

        tolerance / length;


    if (

        parameter < -parameterTolerance ||

        parameter > 1 + parameterTolerance

    ) {

        return null;
    }


    return Math.max(

        0,

        Math.min(1, parameter)
    );
};


// ==========================================
// EXTRACT RAW ROOM EDGES
// ==========================================

const extractRoomEdges = (

    floor,

    tolerance

) => {

    const edges = [];


    for (const space of floor.spaces) {

        const boundary = space.boundary;


        for (

            let index = 0;

            index < boundary.length;

            index++

        ) {

            const start = boundary[index];


            const end = boundary[

                (index + 1) % boundary.length
            ];


            const length = distance(start, end);


            if (length <= tolerance) {

                throw new Error(

                    `Space ${space.id} contains an edge shorter than the wall tolerance.`
                );
            }


            edges.push({

                start: clonePoint(start),

                end: clonePoint(end),

                length,

                floorIndex: floor.floorIndex,

                spaceId: space.id,

                spaceName: space.name,

                spaceType: space.spaceType,

                sourceEdgeIndex: index
            });
        }
    }


    return edges;
};


// ==========================================
// FIND SEGMENT SPLIT PARAMETERS
// ==========================================

// Every endpoint lying on an existing edge
// becomes a potential split point.
//
// This handles partial shared boundaries,
// T-junctions and collinear diagonal edges.

const getSplitParameters = (

    edge,

    allEdges,

    tolerance

) => {

    const parameters = [0, 1];


    for (const otherEdge of allEdges) {

        if (otherEdge === edge) {

            continue;
        }


        for (const point of [

            otherEdge.start,

            otherEdge.end

        ]) {

            const parameter = getPointParameter(

                point,

                edge,

                tolerance
            );


            if (parameter !== null) {

                parameters.push(parameter);
            }
        }
    }


    parameters.sort((a, b) => a - b);


    const uniqueParameters = [0];


    for (const parameter of parameters) {

        const previous =

            uniqueParameters[
                uniqueParameters.length - 1
            ];


        if (

            (parameter - previous) *

            edge.length > tolerance

        ) {

            uniqueParameters.push(parameter);
        }
    }


    // Preserve the original endpoint.

    const lastIndex =

        uniqueParameters.length - 1;


    if (

        (1 - uniqueParameters[lastIndex]) *

        edge.length <= tolerance

    ) {

        uniqueParameters[lastIndex] = 1;

    } else {

        uniqueParameters.push(1);
    }


    return uniqueParameters;
};


// ==========================================
// SPLIT RAW EDGES INTO ATOMIC SEGMENTS
// ==========================================

const splitRoomEdges = (

    edges,

    tolerance

) => {

    const segments = [];


    for (const edge of edges) {

        const parameters = getSplitParameters(

            edge,

            edges,

            tolerance
        );


        for (

            let index = 0;

            index < parameters.length - 1;

            index++

        ) {

            const start = interpolate(

                edge.start,

                edge.end,

                parameters[index]
            );


            const end = interpolate(

                edge.start,

                edge.end,

                parameters[index + 1]
            );


            const length = distance(start, end);


            if (length <= tolerance) {

                continue;
            }


            const canonical =

                canonicalizeSegment(start, end);


            segments.push({

                ...canonical,

                length,

                floorIndex: edge.floorIndex,

                source: {

                    spaceId: edge.spaceId,

                    spaceName: edge.spaceName,

                    spaceType: edge.spaceType,

                    edgeIndex: edge.sourceEdgeIndex
                }
            });
        }
    }


    return segments;
};


// ==========================================
// MERGE DUPLICATE WALL SEGMENTS
// ==========================================

const mergeDuplicateSegments = (

    segments,

    tolerance

) => {

    const walls = [];


    for (const segment of segments) {

        const existingWall = walls.find(

            (wall) => segmentsEqual(

                wall,

                segment,

                tolerance
            )
        );


        if (existingWall) {

            existingWall.sources.push({

                ...segment.source
            });


            if (

                !existingWall.spaceIds.includes(

                    segment.source.spaceId
                )

            ) {

                existingWall.spaceIds.push(

                    segment.source.spaceId
                );
            }


            continue;
        }


        walls.push({

            start: clonePoint(segment.start),

            end: clonePoint(segment.end),

            length: segment.length,

            floorIndex: segment.floorIndex,

            spaceIds: [

                segment.source.spaceId
            ],

            sources: [

                { ...segment.source }
            ]
        });
    }


    return walls;
};


// ==========================================
// SORT WALL SEGMENTS
// ==========================================

const sortWalls = (walls) =>

    walls.sort((first, second) =>

        first.start.x - second.start.x ||

        first.start.y - second.start.y ||

        first.end.x - second.end.x ||

        first.end.y - second.end.y
    );


// ==========================================
// WALL CLASSIFICATION
// ==========================================

// A shared boundary is an internal wall
// candidate.
//
// An unshared boundary is an exposed wall
// candidate. It is not necessarily a final
// exterior wall.

const classifyWall = (wall) => {

    if (wall.spaceIds.length === 1) {

        return "unshared";
    }


    if (wall.spaceIds.length === 2) {

        return "shared";
    }


    return "ambiguous";
};


// ==========================================
// VALIDATE WALL GENERATION INPUT
// ==========================================

const validateWallInput = ({

    generatedLayout,

    validationReport,

    options

}) => {

    const errors = [];


    if (

        typeof options.tolerance !== "number" ||

        !Number.isFinite(options.tolerance) ||

        options.tolerance <= 0

    ) {

        errors.push(

            "Wall tolerance must be a positive finite number."
        );
    }


    if (validationReport?.isValid !== true) {

        errors.push(

            "Wall generation requires a valid layout validation report."
        );
    }


    if (

        !generatedLayout ||

        typeof generatedLayout !== "object" ||

        Array.isArray(generatedLayout)

    ) {

        errors.push(

            "Generated layout must be a valid object."
        );


        return errors;
    }


    if (generatedLayout.schemaVersion !== "1.0") {

        errors.push(

            "Unsupported generated layout schema version."
        );
    }


    if (

        !["ft", "m"].includes(

            generatedLayout.unit
        )

    ) {

        errors.push(

            "Generated layout unit must be ft or m."
        );
    }


    if (

        !Array.isArray(generatedLayout.floors) ||

        generatedLayout.floors.length === 0

    ) {

        errors.push(

            "Generated layout must contain at least one floor."
        );


        return errors;
    }


    const floorIndexes = new Set();

    const spaceIds = new Set();


    for (const floor of generatedLayout.floors) {

        if (

            !floor ||

            typeof floor !== "object" ||

            Array.isArray(floor)

        ) {

            errors.push(

                "Every floor must be a valid object."
            );


            continue;
        }


        if (

            !Number.isInteger(floor.floorIndex) ||

            floor.floorIndex < 0

        ) {

            errors.push(

                "Floor index must be a non-negative integer."
            );
        }


        if (floorIndexes.has(floor.floorIndex)) {

            errors.push(

                `Duplicate floor index: ${floor.floorIndex}.`
            );
        }


        floorIndexes.add(floor.floorIndex);


        if (

            typeof floor.floorHeight !== "number" ||

            !Number.isFinite(floor.floorHeight) ||

            floor.floorHeight <= 0

        ) {

            errors.push(

                `Floor ${floor.floorIndex} must have a positive finite height.`
            );
        }


        if (

            !Array.isArray(floor.spaces) ||

            floor.spaces.length === 0

        ) {

            errors.push(

                `Floor ${floor.floorIndex} must contain at least one space.`
            );


            continue;
        }


        for (const space of floor.spaces) {

            if (

                !space ||

                typeof space !== "object" ||

                Array.isArray(space)

            ) {

                errors.push(

                    `Floor ${floor.floorIndex} contains an invalid space.`
                );


                continue;
            }


            if (

                typeof space.id !== "string" ||

                !space.id.trim()

            ) {

                errors.push(

                    `Floor ${floor.floorIndex} contains a space without a valid ID.`
                );
            }


            if (spaceIds.has(space.id)) {

                errors.push(

                    `Duplicate space ID: ${space.id}.`
                );
            }


            spaceIds.add(space.id);


            if (

                typeof space.name !== "string" ||

                typeof space.spaceType !== "string" ||

                !space.spaceType.trim()

            ) {

                errors.push(

                    `Space ${space.id} has invalid descriptive fields.`
                );
            }


            const polygonValidation =

                validatePolygonBoundary(

                    space.boundary
                );


            if (!polygonValidation.isValid) {

                errors.push(

                    `Space ${space.id} contains an invalid polygon.`
                );
            }
        }
    }


    return errors;
};


// ==========================================
// GENERATE WALLS FOR ONE FLOOR
// ==========================================

const generateFloorWalls = (

    floor,

    options

) => {

    const tolerance = options.tolerance;


    // 1. Extract original polygon edges.

    const rawEdges = extractRoomEdges(

        floor,

        tolerance
    );


    // 2. Split partially shared boundaries.

    const splitSegments = splitRoomEdges(

        rawEdges,

        tolerance
    );


    // 3. Merge duplicate wall segments.

    const uniqueWalls = mergeDuplicateSegments(

        splitSegments,

        tolerance
    );


    // 4. Sort walls for consistent IDs.

    sortWalls(uniqueWalls);


    const warnings = [];


    // 5. Assign wall identifiers and metadata.

    const walls = uniqueWalls.map(

        (wall, index) => {

            const classification =

                classifyWall(wall);


            const id =

                `floor-${floor.floorIndex}-wall-${index + 1}`;


            if (classification === "ambiguous") {

                warnings.push({

                    code: "AMBIGUOUS_WALL",

                    floorIndex: floor.floorIndex,

                    wallId: id,

                    message:

                        "More than two spaces share this wall segment."
                });
            }


            return {

                id,

                floorIndex: floor.floorIndex,

                start: wall.start,

                end: wall.end,

                length: wall.length,

                height: floor.floorHeight,

                classification,

                spaceIds: [...wall.spaceIds].sort(),

                sources: wall.sources,

                thickness: null,

                openings: []
            };
        }
    );


    // 6. Calculate floor-level statistics.

    const sharedWalls = walls.filter(

        (wall) => wall.classification === "shared"
    );


    const unsharedWalls = walls.filter(

        (wall) => wall.classification === "unshared"
    );


    const ambiguousWalls = walls.filter(

        (wall) => wall.classification === "ambiguous"
    );


    const sumLength = (items) =>

        items.reduce(

            (total, item) => total + item.length,

            0
        );


    const totalRawEdgeLength =

        sumLength(rawEdges);


    const totalWallLength =

        sumLength(walls);


    return {

        floorIndex: floor.floorIndex,

        name: floor.name,

        floorHeight: floor.floorHeight,

        walls,

        warnings,

        summary: {

            spaceCount: floor.spaces.length,

            rawEdgeCount: rawEdges.length,

            splitSegmentCount: splitSegments.length,

            wallCount: walls.length,

            sharedWallCount: sharedWalls.length,

            unsharedWallCount: unsharedWalls.length,

            ambiguousWallCount: ambiguousWalls.length,

            totalRawEdgeLength:

                round(totalRawEdgeLength),

            totalWallLength:

                round(totalWallLength),

            sharedWallLength:

                round(sumLength(sharedWalls)),

            unsharedWallLength:

                round(sumLength(unsharedWalls)),

            ambiguousWallLength:

                round(sumLength(ambiguousWalls)),

            duplicateLengthRemoved:

                round(

                    totalRawEdgeLength -

                    totalWallLength
                )
        }
    };
};


// ==========================================
// CREATE BUILDING WALL SUMMARY
// ==========================================

const createBuildingSummary = (floors) => {

    const sum = (key) =>

        floors.reduce(

            (total, floor) =>

                total + floor.summary[key],

            0
        );


    return {

        totalFloors: floors.length,

        totalSpaces: sum("spaceCount"),

        totalRawEdges: sum("rawEdgeCount"),

        totalSplitSegments: sum("splitSegmentCount"),

        totalWalls: sum("wallCount"),

        totalSharedWalls: sum("sharedWallCount"),

        totalUnsharedWalls: sum("unsharedWallCount"),

        totalAmbiguousWalls: sum("ambiguousWallCount"),

        totalRawEdgeLength:

            round(sum("totalRawEdgeLength")),

        totalWallLength:

            round(sum("totalWallLength")),

        totalSharedWallLength:

            round(sum("sharedWallLength")),

        totalUnsharedWallLength:

            round(sum("unsharedWallLength")),

        totalAmbiguousWallLength:

            round(sum("ambiguousWallLength")),

        totalDuplicateLengthRemoved:

            round(sum("duplicateLengthRemoved"))
    };
};


// ==========================================
// MAIN WALL GENERATION SERVICE
// ==========================================

const generateWalls = ({

    generatedLayout,

    validationReport,

    customOptions = {}

} = {}) => {

    const errors = [];

    const warnings = [];


    const createFailure = () => ({

        isSuccessful: false,

        status: "wall_generation_failed",

        unit: generatedLayout?.unit ?? null,

        errors,

        warnings,

        floors: [],

        summary: null
    });


    if (

        !customOptions ||

        typeof customOptions !== "object" ||

        Array.isArray(customOptions)

    ) {

        errors.push(

            "Custom wall options must be an object."
        );


        return createFailure();
    }


    const options = {

        ...DEFAULT_WALL_OPTIONS,

        ...customOptions
    };


    try {

        // 1. Validate input.

        const inputErrors = validateWallInput({

            generatedLayout,

            validationReport,

            options
        });


        errors.push(...inputErrors);


        if (errors.length > 0) {

            return createFailure();
        }


        // 2. Process each floor independently.

        const orderedFloors = [

            ...generatedLayout.floors

        ].sort(

            (a, b) => a.floorIndex - b.floorIndex
        );


        const floors = orderedFloors.map(

            (floor) => generateFloorWalls(

                floor,

                options
            )
        );


        // 3. Collect wall warnings.

        for (const floor of floors) {

            warnings.push(...floor.warnings);
        }


        // 4. Calculate building statistics.

        const summary =

            createBuildingSummary(floors);


        // 5. Return generated wall segments.

        return {

            isSuccessful: true,

            status: warnings.length > 0

                ? "generated_with_warnings"

                : "generated",

            unit: generatedLayout.unit,

            errors,

            warnings,

            floors,

            summary,

            options
        };


    } catch (error) {

        errors.push(

            error instanceof Error

                ? error.message

                : "Unexpected wall generation error."
        );


        return createFailure();
    }
};


// ==========================================
// EXPORT WALL GENERATION SERVICE
// ==========================================

export {

    DEFAULT_WALL_OPTIONS,

    generateWalls
};