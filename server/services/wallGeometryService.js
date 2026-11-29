
import polygonClipping from "polygon-clipping";

import {
    validateGeneratedLayout
} from "./layoutValidationService.js";

import {
    generateWalls
} from "./wallGenerationService.js";

import {
    classifyWalls
} from "./wallClassificationService.js";

import {
    generatePhysicalWalls
} from "./physicalWallService.js";

import {
    validatePolygonBoundary
} from "./plotGeometryService.js";


// ==========================================
// GEOMETRY HELPERS
// ==========================================

const TOLERANCE = 0.000001;

const AREA_TOLERANCE = 0.000001;

const round = value =>
    Number(value.toFixed(9));

const distance = (a, b) =>
    Math.hypot(b.x - a.x, b.y - a.y);


const closeRing = boundary => {

    const validation =
        validatePolygonBoundary(boundary);

    if (!validation.isValid) {
        throw new Error(
            "Invalid polygon: " +
            validation.errors.join("; ")
        );
    }

    const ring = boundary.map(
        point => [point.x, point.y]
    );

    ring.push([...ring[0]]);

    return ring;
};


const ringArea = ring => {

    let area = 0;

    const [originX, originY] = ring[0];

    for (let i = 0; i < ring.length - 1; i++) {

        const a = ring[i];
        const b = ring[i + 1];

        area +=
            (a[0] - originX) * (b[1] - originY) -
            (b[0] - originX) * (a[1] - originY);
    }

    return Math.abs(area / 2);
};


const calculateArea = geometry =>
    geometry.reduce((total, polygon) => {

        const exteriorArea = ringArea(polygon[0]);

        const holeArea = polygon
            .slice(1)
            .reduce(
                (sum, ring) => sum + ringArea(ring),
                0
            );

        return total + exteriorArea - holeArea;

    }, 0);


const unionPolygons = polygons => {

    if (polygons.length === 0) {
        return [];
    }

    return polygonClipping.union(...polygons);
};


const toBoundary = ring =>
    ring.slice(0, -1).map(([x, y]) => ({
        x,
        y
    }));


const toRegions = geometry =>
    geometry.map(polygon => ({

        boundary: toBoundary(polygon[0]),

        holes: polygon.slice(1).map(toBoundary),

        area: round(calculateArea([polygon]))
    }));


// ==========================================
// BUILDABLE GEOMETRY
// ==========================================

const createBuildableGeometry = blueprint => {

    const regions =
        blueprint?.geometry?.buildableRegions;

    if (!Array.isArray(regions) || !regions.length) {

        throw new Error(
            "Buildable regions are required."
        );
    }

    return unionPolygons(

        regions.map(region => [

            closeRing(region.boundary),

            ...(region.holes ?? []).map(closeRing)
        ])
    );
};


// ==========================================
// BASIC JUNCTION CORRECTION
// ==========================================

const findConnectedWalls = (
    wall,
    endpoint,
    walls
) => walls.filter(other =>

    other.id !== wall.id &&

    other.thickness !== null &&

    (
        distance(endpoint, other.start) <= TOLERANCE ||

        distance(endpoint, other.end) <= TOLERANCE
    )
);


const calculateExtension = (
    wall,
    endpoint,
    walls
) => {

    const connectedWalls =
        findConnectedWalls(wall, endpoint, walls);

    if (!connectedWalls.length) {
        return 0;
    }

    return Math.min(

        Math.max(
            wall.thickness,
            ...connectedWalls.map(
                other => other.thickness
            )
        ) / 2,

        wall.length / 2
    );
};


const createExtendedWallBoundary = (
    wall,
    walls
) => {

    const length = distance(wall.start, wall.end);

    if (length <= TOLERANCE) {
        throw new Error(
            `Wall ${wall.id} has invalid length.`
        );
    }

    const ux =
        (wall.end.x - wall.start.x) / length;

    const uy =
        (wall.end.y - wall.start.y) / length;

    const halfThickness = wall.thickness / 2;

    const nx = -uy * halfThickness;
    const ny = ux * halfThickness;

    const startExtension = calculateExtension(
        wall,
        wall.start,
        walls
    );

    const endExtension = calculateExtension(
        wall,
        wall.end,
        walls
    );

    const start = {

        x: wall.start.x - ux * startExtension,

        y: wall.start.y - uy * startExtension
    };

    const end = {

        x: wall.end.x + ux * endExtension,

        y: wall.end.y + uy * endExtension
    };

    return [

        {
            x: start.x + nx,
            y: start.y + ny
        },

        {
            x: end.x + nx,
            y: end.y + ny
        },

        {
            x: end.x - nx,
            y: end.y - ny
        },

        {
            x: start.x - nx,
            y: start.y - ny
        }
    ];
};


// ==========================================
// NET USABLE ROOM GEOMETRY
// ==========================================

const calculateUsableSpace = (
    space,
    wallGeometry,
    isComplete
) => {

    const originalPolygon = [
        closeRing(space.boundary)
    ];

    const originalArea =
        calculateArea([originalPolygon]);

    if (!isComplete) {

        return {

            ...structuredClone(space),

            originalArea: round(originalArea),

            usableArea: null,

            wallOccupiedArea: null,

            usableRegions: [],

            isUsable: false
        };
    }

    const usableGeometry = wallGeometry.length

        ? polygonClipping.difference(
            originalPolygon,
            wallGeometry
        )

        : [originalPolygon];

    const usableArea =
        calculateArea(usableGeometry);

    return {

        ...structuredClone(space),

        originalArea: round(originalArea),

        usableArea: round(usableArea),

        wallOccupiedArea: round(
            Math.max(0, originalArea - usableArea)
        ),

        usableRegions: toRegions(usableGeometry),

        isUsable:

            usableArea > AREA_TOLERANCE &&

            usableGeometry.length === 1
    };
};


// ==========================================
// FLOOR FINALIZATION
// ==========================================

const finalizeFloor = ({
    layoutFloor,
    physicalFloor,
    buildableGeometry,
    warnings
}) => {

    const floorIndex = layoutFloor.floorIndex;

    const sourceWalls = physicalFloor.walls;

    const polygons = [];

    const walls = [];

    let isComplete = true;

    for (const sourceWall of sourceWalls) {

        const wall = structuredClone(sourceWall);

        if (
            wall.thickness === null ||
            wall.isAssumed === true
        ) {

            isComplete = false;

            warnings.push({

                code: "UNRESOLVED_PHYSICAL_WALL",

                floorIndex,

                wallId: wall.id,

                message:
                    "Wall geometry is not fully resolved."
            });

            walls.push({

                ...wall,

                finalizedBoundary: null
            });

            continue;
        }

        const finalizedBoundary =
            createExtendedWallBoundary(
                wall,
                sourceWalls
            );

        polygons.push([
            closeRing(finalizedBoundary)
        ]);

        walls.push({

            ...wall,

            finalizedBoundary
        });
    }

    const wallGeometry = unionPolygons(polygons);

    const outsideGeometry = wallGeometry.length

        ? polygonClipping.difference(
            wallGeometry,
            buildableGeometry
        )

        : [];

    const outsideArea =
        calculateArea(outsideGeometry);

    const isInsideBuildableRegion =
        outsideArea <= AREA_TOLERANCE;

    if (!isInsideBuildableRegion) {

        warnings.push({

            code: "FINALIZED_WALL_OUTSIDE_BUILDABLE_REGION",

            floorIndex,

            outsideArea: round(outsideArea),

            message:
                "Finalized wall geometry extends outside the buildable region."
        });
    }

    const spaces = layoutFloor.spaces.map(space =>

        calculateUsableSpace(
            space,
            wallGeometry,
            isComplete
        )
    );

    for (const space of spaces) {

        if (isComplete && !space.isUsable) {

            warnings.push({

                code: "INVALID_USABLE_SPACE",

                floorIndex,

                spaceId: space.id,

                message:
                    "Wall geometry leaves an empty or disconnected usable space."
            });
        }
    }

    const totalOriginalSpaceArea = spaces.reduce(

        (total, space) =>
            total + space.originalArea,

        0
    );

    const totalUsableSpaceArea = isComplete

        ? round(spaces.reduce(

            (total, space) =>
                total + space.usableArea,

            0
        ))

        : null;

    return {

        floorIndex,

        name: layoutFloor.name,

        floorHeight: layoutFloor.floorHeight,

        walls,

        wallRegions: toRegions(wallGeometry),

        spaces,

        isComplete,

        isInsideBuildableRegion,

        outsideBuildableArea: round(outsideArea),

        summary: {

            totalWalls: walls.length,

            totalSpaces: spaces.length,

            totalWallArea: round(
                calculateArea(wallGeometry)
            ),

            totalOriginalSpaceArea:
                round(totalOriginalSpaceArea),

            totalUsableSpaceArea
        }
    };
};


// ==========================================
// NET ROOM REQUIREMENT VALIDATION
// ==========================================

const validateUsableRequirements = ({
    blueprint,
    floors,
    warnings
}) => {

    const spaces = floors.flatMap(floor =>

        floor.spaces.map(space => ({

            ...space,

            floorIndex: floor.floorIndex
        }))
    );

    const usedSpaceIds = new Set();

    const requirements = [
        ...(blueprint.requirements?.spaces ?? [])
    ].sort(

        (a, b) =>
            (b.minimumArea ?? 0) -
            (a.minimumArea ?? 0)
    );

    let isValid = true;

    for (const requirement of requirements) {

        const spaceType =
            requirement.spaceType.trim().toLowerCase();

        const minimumArea =
            requirement.minimumArea ?? 0;

        const quantity =
            requirement.quantity ?? 1;

        const candidates = spaces.filter(space =>

            space.spaceType.trim().toLowerCase() ===
                spaceType &&

            !usedSpaceIds.has(space.id) &&

            space.isUsable &&

            space.usableArea + AREA_TOLERANCE >=
                minimumArea
        );

        candidates.sort((a, b) => {

            const preferredFloor =
                requirement.preferredFloor;

            const aPreferred =
                a.floorIndex === preferredFloor;

            const bPreferred =
                b.floorIndex === preferredFloor;

            return Number(bPreferred) -
                Number(aPreferred) ||

                a.usableArea - b.usableArea;
        });

        const selected = candidates.slice(0, quantity);

        for (const space of selected) {
            usedSpaceIds.add(space.id);
        }

        if (selected.length < quantity) {

            isValid = false;

            warnings.push({

                code: "INSUFFICIENT_USABLE_ROOM_AREA",

                spaceType,

                minimumArea,

                requiredQuantity: quantity,

                satisfiedQuantity: selected.length,

                message:
                    "Required room quantity or minimum usable area is not satisfied after wall thickness is applied."
            });
        }
    }

    return isValid;
};


// ==========================================
// MAIN SERVICE
// ==========================================

const finalizeWallGeometry = (input = {}) => {

    try {

        const {
            blueprint,
            generatedLayout,
            physicalWallOptions = {}
        } = input;

        // Reuse trusted backend services.
        // Do not accept client-generated wall reports.

        const validationReport =
            validateGeneratedLayout({

                blueprint,

                generatedLayout
            });

        if (!validationReport.isValid) {

            throw new Error(
                "Layout validation failed: " +
                validationReport.errors.join("; ")
            );
        }

        const wallGenerationReport =
            generateWalls({

                generatedLayout,

                validationReport
            });

        if (!wallGenerationReport.isSuccessful) {

            throw new Error(
                wallGenerationReport.errors.join("; ")
            );
        }

        const wallClassificationReport =
            classifyWalls({

                generatedLayout,

                validationReport,

                wallGenerationReport
            });

        if (!wallClassificationReport.isSuccessful) {

            throw new Error(
                wallClassificationReport.errors.join("; ")
            );
        }

        const physicalWallReport =
            generatePhysicalWalls({

                blueprint,

                wallClassificationReport,

                customOptions: physicalWallOptions
            });

        if (!physicalWallReport.isSuccessful) {

            throw new Error(
                physicalWallReport.errors.join("; ")
            );
        }

        const buildableGeometry =
            createBuildableGeometry(blueprint);

        const warnings = [

            ...structuredClone(
                wallClassificationReport.warnings
            ),

            ...structuredClone(
                physicalWallReport.warnings
            )
        ];

        const floors = [...generatedLayout.floors]
            .sort(
                (a, b) => a.floorIndex - b.floorIndex
            )
            .map(layoutFloor => {

                const physicalFloor =
                    physicalWallReport.floors.find(

                        floor => floor.floorIndex ===
                            layoutFloor.floorIndex
                    );

                if (!physicalFloor) {

                    throw new Error(
                        "Missing physical floor geometry."
                    );
                }

                return finalizeFloor({

                    layoutFloor,

                    physicalFloor,

                    buildableGeometry,

                    warnings
                });
            });

        const isComplete = floors.every(
            floor => floor.isComplete
        );

        const isInsideBuildableRegion =

            physicalWallReport.summary
                .isInsideBuildableRegion === true &&

            floors.every(
                floor => floor.isInsideBuildableRegion
            );

        const hasUsableSpaces = floors.every(

            floor => floor.spaces.every(
                space => space.isUsable
            )
        );

        const satisfiesUsableRequirements =

            isComplete &&

            validateUsableRequirements({

                blueprint,

                floors,

                warnings
            });

        const isReadyForOpenings =

            isComplete &&

            isInsideBuildableRegion &&

            hasUsableSpaces &&

            satisfiesUsableRequirements;

        return {

            isSuccessful: true,

            status: isReadyForOpenings

                ? "finalized"

                : "requires_geometry_correction",

            unit: generatedLayout.unit,

            areaUnit: generatedLayout.unit === "ft"

                ? "ft2"

                : "m2",

            isComplete,

            isInsideBuildableRegion,

            satisfiesUsableRequirements,

            isReadyForOpenings,

            isStructurallyVerified: false,

            errors: [],

            warnings,

            floors,

            summary: {

                totalFloors: floors.length,

                totalWalls: floors.reduce(

                    (total, floor) =>
                        total + floor.summary.totalWalls,

                    0
                ),

                totalSpaces: floors.reduce(

                    (total, floor) =>
                        total + floor.summary.totalSpaces,

                    0
                ),

                totalUsableSpaceArea: isComplete

                    ? round(floors.reduce(

                        (total, floor) =>
                            total +
                            floor.summary.totalUsableSpaceArea,

                        0
                    ))

                    : null
            }
        };

    } catch (error) {

        return {

            isSuccessful: false,

            status: "wall_geometry_failed",

            isComplete: false,

            isReadyForOpenings: false,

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
    finalizeWallGeometry
};
