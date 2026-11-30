
import polygonClipping from "polygon-clipping";

import {
    validateGeneratedLayout
} from "./layoutValidationService.js";

import {
    finalizeWallGeometry
} from "./wallGeometryService.js";

import {
    generateArchitecturalBlueprint
} from "./architecturalBlueprintService.js";

import {
    analyzeLayoutQuality
} from "./layoutQualityService.js";


// ==========================================
// RECOVERY OPTIONS
// ==========================================

const EPSILON = 0.000001;

const DEFAULT_RECOVERY_OPTIONS = Object.freeze({

    maxCandidates: 32,

    maximumShiftFt: 2,

    shiftStepFt: 0.5,

    maximumQualityScoreLoss: 5

});

const PROTECTED_SPACE_TYPES = new Set([

    "staircase",

    "stairs",

    "elevator",

    "lift",

    "shaft"

]);


// ==========================================
// GEOMETRY HELPERS
// ==========================================

const round = value =>
    Number(value.toFixed(6));


const equal = (a, b) =>
    Math.abs(a - b) <= EPSILON;


const normalize = value =>
    String(value ?? "")
        .trim()
        .toLowerCase()
        .replace(/[\s-]+/g, "_");


const getRectangle = space => {

    const points = space.boundary;

    if (
        !Array.isArray(points) ||
        points.length !== 4 ||
        (space.holes?.length ?? 0) > 0
    ) {

        return null;

    }

    if (
        points.some(point =>

            !Number.isFinite(point.x) ||

            !Number.isFinite(point.y)

        )
    ) {

        return null;

    }

    const minX = Math.min(
        ...points.map(point => point.x)
    );

    const maxX = Math.max(
        ...points.map(point => point.x)
    );

    const minY = Math.min(
        ...points.map(point => point.y)
    );

    const maxY = Math.max(
        ...points.map(point => point.y)
    );

    if (
        maxX - minX <= EPSILON ||
        maxY - minY <= EPSILON
    ) {

        return null;

    }

    const corners = new Set();

    for (const point of points) {

        const onMinX = equal(point.x, minX);

        const onMaxX = equal(point.x, maxX);

        const onMinY = equal(point.y, minY);

        const onMaxY = equal(point.y, maxY);

        if (
            !(onMinX || onMaxX) ||
            !(onMinY || onMaxY)
        ) {

            return null;

        }

        corners.add(

            `${onMinX ? 0 : 1}:` +

            `${onMinY ? 0 : 1}`

        );

    }

    if (corners.size !== 4) {

        return null;

    }

    for (let i = 0; i < points.length; i++) {

        const a = points[i];

        const b = points[
            (i + 1) % points.length
        ];

        if (
            !equal(a.x, b.x) &&
            !equal(a.y, b.y)
        ) {

            return null;

        }

    }

    return {

        minX,

        maxX,

        minY,

        maxY

    };

};


const toPolygon = boundary => {

    const ring = boundary.map(
        point => [point.x, point.y]
    );

    ring.push([...ring[0]]);

    return [ring];

};


const getFootprint = floor =>

    polygonClipping.union(

        ...floor.spaces.map(

            space => toPolygon(space.boundary)

        )

    );


const ringArea = ring => {

    let area = 0;

    for (let i = 0; i < ring.length - 1; i++) {

        area +=

            ring[i][0] * ring[i + 1][1] -

            ring[i + 1][0] * ring[i][1];

    }

    return Math.abs(area) / 2;

};


const geometryArea = geometry =>

    geometry.reduce((total, polygon) => {

        const outerArea = ringArea(polygon[0]);

        const holesArea = polygon.slice(1).reduce(

            (sum, ring) => sum + ringArea(ring),

            0

        );

        return total + outerArea - holesArea;

    }, 0);


const preservesFootprint = (
    originalFootprint,
    candidateFloor
) => {

    const candidateFootprint =
        getFootprint(candidateFloor);

    const difference = polygonClipping.xor(

        originalFootprint,

        candidateFootprint

    );

    return geometryArea(difference) <= EPSILON;

};


// ==========================================
// ARCHITECTURAL READINESS
// ==========================================

const isArchitectureReady = report =>

    report?.isSuccessful === true &&

    report?.isRenderable === true &&

    report?.isReadyForBlueprint === true;


// ==========================================
// IDENTIFY UNDERSIZED ROOMS
// ==========================================

const findUndersizedRooms = ({

    blueprint,

    wallReport

}) => {

    const warnings = wallReport.warnings.filter(

        warning =>

            warning.code ===
            "INSUFFICIENT_USABLE_ROOM_AREA"

    );

    const rooms = [];

    for (const floor of wallReport.floors) {

        for (const space of floor.spaces) {

            const matchingWarnings =
                warnings.filter(

                    warning =>

                        normalize(warning.spaceType) ===

                        normalize(space.spaceType)

                );

            if (matchingWarnings.length === 0) {

                continue;

            }

            const minimumArea = Math.max(

                ...matchingWarnings.map(
                    warning => warning.minimumArea
                )

            );

            if (
                !Number.isFinite(space.usableArea) ||

                space.usableArea + EPSILON >=
                    minimumArea
            ) {

                continue;

            }

            rooms.push({

                floorIndex: floor.floorIndex,

                spaceId: space.id,

                spaceType: space.spaceType,

                usableArea: space.usableArea,

                minimumArea,

                deficit: round(

                    minimumArea - space.usableArea

                )

            });

        }

    }

    return rooms.sort(

        (a, b) => b.deficit - a.deficit

    );

};


// ==========================================
// FIND MOVABLE SHARED BOUNDARIES
// ==========================================

const getBoundaryMoves = rectangle => [

    {

        axis: "y",

        coordinate: rectangle.maxY,

        direction: 1,

        side: "north"

    },

    {

        axis: "x",

        coordinate: rectangle.maxX,

        direction: 1,

        side: "east"

    },

    {

        axis: "y",

        coordinate: rectangle.minY,

        direction: -1,

        side: "south"

    },

    {

        axis: "x",

        coordinate: rectangle.minX,

        direction: -1,

        side: "west"

    }

];


// ==========================================
// CREATE CANDIDATE LAYOUT
// ==========================================

const createCandidateLayout = ({

    generatedLayout,

    floorIndex,

    move,

    shift

}) => {

    const candidate =
        structuredClone(generatedLayout);

    const floor = candidate.floors.find(

        item => item.floorIndex === floorIndex

    );

    if (!floor) {

        return null;

    }

    const affectedSpaces = [];

    const nextCoordinate = round(

        move.coordinate +

        move.direction * shift

    );

    for (const space of floor.spaces) {

        const affectedPoints =
            space.boundary.filter(

                point => equal(

                    point[move.axis],

                    move.coordinate

                )

            );

        if (affectedPoints.length === 0) {

            continue;

        }

        if (

            PROTECTED_SPACE_TYPES.has(

                normalize(space.spaceType)

            )

        ) {

            return null;

        }

        const originalRectangle =
            getRectangle(space);

        if (!originalRectangle) {

            return null;

        }

        const lowerCoordinate =

            move.axis === "x"

                ? originalRectangle.minX

                : originalRectangle.minY;

        const upperCoordinate =

            move.axis === "x"

                ? originalRectangle.maxX

                : originalRectangle.maxY;

        // Prevent a moved boundary from crossing
        // the opposite side of its rectangle.

        if (

            equal(move.coordinate, lowerCoordinate) &&

            nextCoordinate >=
                upperCoordinate - EPSILON

        ) {

            return null;

        }

        if (

            equal(move.coordinate, upperCoordinate) &&

            nextCoordinate <=
                lowerCoordinate + EPSILON

        ) {

            return null;

        }

        for (const point of affectedPoints) {

            point[move.axis] = nextCoordinate;

        }

        if (!getRectangle(space)) {

            return null;

        }

        affectedSpaces.push(space.id);

    }

    // A shared boundary must affect multiple rooms.

    if (affectedSpaces.length < 2) {

        return null;

    }

    return {

        generatedLayout: candidate,

        affectedSpaces

    };

};


// ==========================================
// MAIN ARCHITECTURAL RECOVERY SERVICE
// ==========================================

const recoverArchitecturalLayout = ({

    blueprint,

    generatedLayout,

    customOptions = {}

} = {}) => {

    const attempts = [];

    let originalArchitecture = null;

    let originalValidation = null;

    let originalQuality = null;

    const finish = (status, extra = {}) => ({

        isSuccessful: false,

        recovered: false,

        status,

        generatedLayout,

        validationReport: originalValidation,

        qualityReport: originalQuality,

        architecturalReport: originalArchitecture,

        attempts,

        ...extra

    });

    try {

        const options = {

            ...DEFAULT_RECOVERY_OPTIONS,

            ...customOptions

        };

        if (

            !Number.isInteger(options.maxCandidates) ||

            options.maxCandidates < 1 ||

            options.maxCandidates > 100 ||

            !Number.isFinite(options.maximumShiftFt) ||

            options.maximumShiftFt <= 0 ||

            options.maximumShiftFt > 2 ||

            !Number.isFinite(options.shiftStepFt) ||

            options.shiftStepFt < 0.1 ||

            options.shiftStepFt >
                options.maximumShiftFt ||

            !Number.isFinite(
                options.maximumQualityScoreLoss
            ) ||

            options.maximumQualityScoreLoss < 0 ||

            options.maximumQualityScoreLoss > 5

        ) {

            throw new Error(
                "Invalid architectural recovery options."
            );

        }

        originalValidation =
            validateGeneratedLayout({

                blueprint,

                generatedLayout

            });

        if (!originalValidation.isValid) {

            return finish("invalid_original_layout");

        }

        originalQuality = analyzeLayoutQuality({

            blueprint,

            generatedLayout,

            validationReport: originalValidation

        });

        originalArchitecture =
            generateArchitecturalBlueprint({

                blueprint,

                generatedLayout

            });

        // Do not modify a blueprint that is already ready.

        if (isArchitectureReady(originalArchitecture)) {

            return finish("already_ready", {

                isSuccessful: true

            });

        }

        const wallReport = finalizeWallGeometry({

            blueprint,

            generatedLayout

        });

        // This first recovery version only targets
        // insufficient usable room area.

        if (

            !wallReport.isSuccessful ||

            !wallReport.isComplete ||

            !wallReport.isInsideBuildableRegion ||

            wallReport.satisfiesUsableRequirements
                !== false

        ) {

            return finish("unsupported_failure");

        }

        const undersizedRooms =
            findUndersizedRooms({

                blueprint,

                wallReport

            });

        if (undersizedRooms.length === 0) {

            return finish("no_recoverable_rooms");

        }

        const unit = generatedLayout.unit;

        if (unit !== "ft" && unit !== "m") {

            return finish("unsupported_unit");

        }

        const unitFactor = unit === "m"

            ? 0.3048

            : 1;

        const testedMoves = new Set();

        const footprints = new Map();

        for (const room of undersizedRooms) {

            const floor =
                generatedLayout.floors.find(

                    item =>

                        item.floorIndex ===
                        room.floorIndex

                );

            if (!floor) {

                continue;

            }

            // MVP: rectangular floors only.
            // Complex geometry is left unchanged.

            if (

                !floor.spaces.every(
                    space => getRectangle(space)
                )

            ) {

                continue;

            }

            const target = floor.spaces.find(

                space => space.id === room.spaceId

            );

            if (!target) {

                continue;

            }

            if (

                PROTECTED_SPACE_TYPES.has(

                    normalize(target.spaceType)

                )

            ) {

                continue;

            }

            const rectangle = getRectangle(target);

            if (!rectangle) {

                continue;

            }

            if (!footprints.has(room.floorIndex)) {

                footprints.set(

                    room.floorIndex,

                    getFootprint(floor)

                );

            }

            const originalFootprint =
                footprints.get(room.floorIndex);

            const moves =
                getBoundaryMoves(rectangle);

            for (

                let shiftFt = options.shiftStepFt;

                shiftFt <=
                    options.maximumShiftFt + EPSILON;

                shiftFt = round(
                    shiftFt + options.shiftStepFt
                )

            ) {

                const shift = round(

                    shiftFt * unitFactor

                );

                for (const move of moves) {

                    if (

                        attempts.length >=
                        options.maxCandidates

                    ) {

                        return finish(
                            "candidate_limit_reached"
                        );

                    }

                    const key = [

                        room.floorIndex,

                        move.axis,

                        round(move.coordinate),

                        move.direction,

                        shift

                    ].join(":");

                    if (testedMoves.has(key)) {

                        continue;

                    }

                    testedMoves.add(key);

                    const attempt = {

                        floorIndex: room.floorIndex,

                        targetSpaceId: room.spaceId,

                        axis: move.axis,

                        side: move.side,

                        originalCoordinate:
                            move.coordinate,

                        shift,

                        unit,

                        status: "started"

                    };

                    attempts.push(attempt);

                    const candidate =
                        createCandidateLayout({

                            generatedLayout,

                            floorIndex: room.floorIndex,

                            move,

                            shift

                        });

                    if (!candidate) {

                        attempt.status =
                            "unsafe_boundary_move";

                        continue;

                    }

                    attempt.affectedSpaces =
                        candidate.affectedSpaces;

                    const candidateFloor =
                        candidate.generatedLayout
                            .floors.find(

                                item =>

                                    item.floorIndex ===
                                    room.floorIndex

                            );

                    if (

                        !preservesFootprint(

                            originalFootprint,

                            candidateFloor

                        )

                    ) {

                        attempt.status =
                            "footprint_changed";

                        continue;

                    }

                    const validationReport =
                        validateGeneratedLayout({

                            blueprint,

                            generatedLayout:
                                candidate.generatedLayout

                        });

                    if (!validationReport.isValid) {

                        attempt.status =
                            "layout_validation_failed";

                        attempt.errors =
                            validationReport.errors;

                        continue;

                    }

                    const architecturalReport =
                        generateArchitecturalBlueprint({

                            blueprint,

                            generatedLayout:
                                candidate.generatedLayout

                        });

                    if (

                        !isArchitectureReady(
                            architecturalReport
                        )

                    ) {

                        attempt.status =
                            architecturalReport.status;

                        continue;

                    }

                    const qualityReport =
                        analyzeLayoutQuality({

                            blueprint,

                            generatedLayout:
                                candidate.generatedLayout,

                            validationReport

                        });

                    if (!qualityReport.isSuccessful) {

                        attempt.status =
                            "quality_analysis_failed";

                        continue;

                    }

                    const qualityLoss =

                        originalQuality.isSuccessful

                            ? round(

                                originalQuality.qualityScore -

                                qualityReport.qualityScore

                            )

                            : null;

                    attempt.qualityLoss = qualityLoss;

                    if (

                        qualityLoss !== null &&

                        qualityLoss >
                            options.maximumQualityScoreLoss

                    ) {

                        attempt.status =
                            "quality_loss_exceeded";

                        continue;

                    }

                    attempt.status = "accepted";

                    return {

                        isSuccessful: true,

                        recovered: true,

                        status: "recovered",

                        generatedLayout:
                            candidate.generatedLayout,

                        validationReport,

                        qualityReport,

                        architecturalReport,

                        correction: {

                            targetSpaceId:
                                room.spaceId,

                            floorIndex:
                                room.floorIndex,

                            axis: move.axis,

                            side: move.side,

                            shift,

                            unit,

                            affectedSpaces:
                                candidate.affectedSpaces,

                            originalUsableArea:
                                room.usableArea,

                            requiredUsableArea:
                                room.minimumArea

                        },

                        attempts

                    };

                }

            }

        }

        return finish("recovery_exhausted");

    } catch (error) {

        return finish("recovery_failed", {

            errors: [

                error instanceof Error

                    ? error.message

                    : String(error)

            ]

        });

    }

};


export {

    DEFAULT_RECOVERY_OPTIONS,

    recoverArchitecturalLayout

};


export default recoverArchitecturalLayout;
