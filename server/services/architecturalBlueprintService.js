
import polygonClipping from "polygon-clipping";

import {
    generateOpenings
} from "./openingGenerationService.js";


// ==========================================
// CONFIGURATION
// ==========================================

const DEFAULT_ARCHITECTURAL_OPTIONS = Object.freeze({

    minimumStaircaseOverlapPercentage: 90
});


const EPSILON = 0.000001;

const round = value =>
    Number(value.toFixed(9));


const STAIRCASE_TYPES = new Set([

    "staircase",

    "stairs",

    "stairwell"
]);


const normalizeType = value =>
    String(value ?? "")
        .trim()
        .toLowerCase()
        .replace(/[\s-]+/g, "_");


// ==========================================
// OPTION VALIDATION
// ==========================================

const prepareOptions = customOptions => {

    if (
        !customOptions ||
        typeof customOptions !== "object" ||
        Array.isArray(customOptions)
    ) {

        throw new Error(
            "Architectural options must be an object."
        );
    }

    for (const key of Object.keys(customOptions)) {

        if (
            !Object.hasOwn(
                DEFAULT_ARCHITECTURAL_OPTIONS,
                key
            )
        ) {

            throw new Error(
                `Unsupported architectural option: ${key}`
            );
        }
    }

    const options = {

        ...DEFAULT_ARCHITECTURAL_OPTIONS,

        ...customOptions
    };

    const percentage =
        options.minimumStaircaseOverlapPercentage;

    if (
        !Number.isFinite(percentage) ||
        percentage <= 0 ||
        percentage > 100
    ) {

        throw new Error(
            "Minimum staircase overlap percentage must be greater than zero and at most 100."
        );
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

        const exteriorArea = ringArea(polygon[0]);

        const holeArea = polygon
            .slice(1)
            .reduce(

                (sum, ring) =>
                    sum + ringArea(ring),

                0
            );

        return total + exteriorArea - holeArea;

    }, 0);


const regionPolygon = region => [

    closeRing(region.boundary),

    ...(region.holes ?? []).map(closeRing)
];


// ==========================================
// STAIRCASE GEOMETRY
// ==========================================

const getStaircases = floor =>
    floor.spaces.filter(space =>

        STAIRCASE_TYPES.has(
            normalizeType(space.spaceType)
        )
    );


const getUsableGeometry = space =>
    space.usableRegions.map(regionPolygon);


const calculateStaircaseOverlap = (
    lowerSpace,
    upperSpace
) => {

    const lowerGeometry =
        getUsableGeometry(lowerSpace);

    const upperGeometry =
        getUsableGeometry(upperSpace);

    const lowerArea =
        geometryArea(lowerGeometry);

    const upperArea =
        geometryArea(upperGeometry);

    if (
        lowerArea <= EPSILON ||
        upperArea <= EPSILON
    ) {

        return {

            overlapArea: 0,

            lowerCoveragePercentage: 0,

            upperCoveragePercentage: 0,

            alignmentPercentage: 0
        };
    }

    const intersection =
        polygonClipping.intersection(

            lowerGeometry,

            upperGeometry
        );

    const overlapArea =
        geometryArea(intersection);

    const lowerCoveragePercentage = Math.min(

        100,

        overlapArea / lowerArea * 100
    );

    const upperCoveragePercentage = Math.min(

        100,

        overlapArea / upperArea * 100
    );

    return {

        overlapArea: round(overlapArea),

        lowerCoveragePercentage:
            round(lowerCoveragePercentage),

        upperCoveragePercentage:
            round(upperCoveragePercentage),

        alignmentPercentage: round(

            Math.min(

                lowerCoveragePercentage,

                upperCoveragePercentage
            )
        )
    };
};


// ==========================================
// BUILDING ACCESS GRAPH
// ==========================================

const addConnection = (
    graph,
    firstId,
    secondId
) => {

    if (
        !graph.has(firstId) ||
        !graph.has(secondId)
    ) {

        throw new Error(
            "Connection references an unknown space."
        );
    }

    graph.get(firstId).add(secondId);

    graph.get(secondId).add(firstId);
};


const getReachableSpaces = (
    graph,
    roots
) => {

    const visited = new Set();

    const queue = [...roots];

    for (let index = 0; index < queue.length; index++) {

        const current = queue[index];

        if (visited.has(current)) {

            continue;
        }

        visited.add(current);

        for (const neighbor of graph.get(current) ?? []) {

            if (!visited.has(neighbor)) {

                queue.push(neighbor);
            }
        }
    }

    return visited;
};


// ==========================================
// VERTICAL ACCESS VALIDATION
// ==========================================

const validateVerticalAccess = ({
    floors,
    options,
    warnings
}) => {

    const connections = [];

    const floorComparisons = [];

    let isValid = true;

    if (floors.length === 1) {

        return {

            isRequired: false,

            isValid: true,

            connections,

            floorComparisons,

            isStructurallyVerified: false
        };
    }

    for (let i = 0; i < floors.length - 1; i++) {

        const lowerFloor = floors[i];

        const upperFloor = floors[i + 1];

        const lowerStaircases =
            getStaircases(lowerFloor);

        const upperStaircases =
            getStaircases(upperFloor);

        const candidates = [];

        for (const lowerSpace of lowerStaircases) {

            for (const upperSpace of upperStaircases) {

                const overlap =
                    calculateStaircaseOverlap(

                        lowerSpace,

                        upperSpace
                    );

                if (
                    overlap.alignmentPercentage +
                    EPSILON <

                    options.minimumStaircaseOverlapPercentage
                ) {

                    continue;
                }

                candidates.push({

                    lowerFloorIndex:
                        lowerFloor.floorIndex,

                    upperFloorIndex:
                        upperFloor.floorIndex,

                    lowerSpaceId:
                        lowerSpace.id,

                    upperSpaceId:
                        upperSpace.id,

                    ...overlap
                });
            }
        }

        candidates.sort((a, b) =>

            b.alignmentPercentage -
            a.alignmentPercentage ||

            b.overlapArea -
            a.overlapArea ||

            a.lowerSpaceId.localeCompare(
                b.lowerSpaceId
            ) ||

            a.upperSpaceId.localeCompare(
                b.upperSpaceId
            )
        );

        const usedLowerIds = new Set();

        const usedUpperIds = new Set();

        const matchedConnections = [];

        for (const candidate of candidates) {

            if (
                usedLowerIds.has(
                    candidate.lowerSpaceId
                ) ||

                usedUpperIds.has(
                    candidate.upperSpaceId
                )
            ) {

                continue;
            }

            usedLowerIds.add(
                candidate.lowerSpaceId
            );

            usedUpperIds.add(
                candidate.upperSpaceId
            );

            const connection = {

                id:
                    `stairs-${candidate.lowerSpaceId}-${candidate.upperSpaceId}`,

                ...candidate,

                type: "staircase_alignment",

                isGeometricallyAligned: true,

                isStructurallyVerified: false
            };

            matchedConnections.push(connection);

            connections.push(connection);
        }

        const unmatchedLowerSpaceIds =
            lowerStaircases

                .filter(space =>
                    !usedLowerIds.has(space.id)
                )

                .map(space => space.id);

        const unmatchedUpperSpaceIds =
            upperStaircases

                .filter(space =>
                    !usedUpperIds.has(space.id)
                )

                .map(space => space.id);

        const pairIsValid =

            matchedConnections.length > 0 &&

            unmatchedLowerSpaceIds.length === 0 &&

            unmatchedUpperSpaceIds.length === 0;

        if (!pairIsValid) {

            isValid = false;

            warnings.push({

                code: "STAIRCASE_ALIGNMENT_FAILED",

                lowerFloorIndex:
                    lowerFloor.floorIndex,

                upperFloorIndex:
                    upperFloor.floorIndex,

                unmatchedLowerSpaceIds,

                unmatchedUpperSpaceIds,

                message:
                    "Adjacent floors do not have fully matched staircase geometry."
            });
        }

        floorComparisons.push({

            lowerFloorIndex:
                lowerFloor.floorIndex,

            upperFloorIndex:
                upperFloor.floorIndex,

            totalLowerStaircases:
                lowerStaircases.length,

            totalUpperStaircases:
                upperStaircases.length,

            totalMatchedStaircases:
                matchedConnections.length,

            unmatchedLowerSpaceIds,

            unmatchedUpperSpaceIds,

            isValid: pairIsValid
        });
    }

    return {

        isRequired: true,

        isValid,

        connections,

        floorComparisons,

        isStructurallyVerified: false
    };
};


// ==========================================
// COMPLETE BUILDING CONNECTIVITY
// ==========================================

const validateBuildingConnectivity = ({
    floors,
    verticalAccess,
    warnings
}) => {

    const graph = new Map();

    const exteriorAccessSpaceIds = new Set();

    for (const floor of floors) {

        for (const space of floor.spaces) {

            if (graph.has(space.id)) {

                throw new Error(
                    `Duplicate space ID: ${space.id}`
                );
            }

            graph.set(
                space.id,
                new Set()
            );
        }
    }

    for (const floor of floors) {

        for (const opening of floor.openings) {

            if (opening.type !== "door") {

                continue;
            }

            const ids = opening.connectedSpaceIds;

            if (opening.connectsToExterior) {

                if (
                    floor.floorIndex !== 0 ||
                    ids.length !== 1 ||
                    !graph.has(ids[0])
                ) {

                    throw new Error(
                        "Invalid exterior entrance connection."
                    );
                }

                exteriorAccessSpaceIds.add(ids[0]);

            } else {

                if (ids.length !== 2) {

                    throw new Error(
                        "Invalid interior door connection."
                    );
                }

                addConnection(

                    graph,

                    ids[0],

                    ids[1]
                );
            }
        }
    }

    for (const connection of verticalAccess.connections) {

        addConnection(

            graph,

            connection.lowerSpaceId,

            connection.upperSpaceId
        );
    }

    const reachable = getReachableSpaces(

        graph,

        exteriorAccessSpaceIds
    );

    const inaccessibleSpaceIds =
        [...graph.keys()]

            .filter(id => !reachable.has(id))

            .sort();

    for (const spaceId of inaccessibleSpaceIds) {

        warnings.push({

            code: "BUILDING_SPACE_INACCESSIBLE",

            spaceId,

            message:
                "No connected route exists from the ground-floor entrance."
        });
    }

    return {

        isConnected:

            exteriorAccessSpaceIds.size > 0 &&

            inaccessibleSpaceIds.length === 0,

        exteriorAccessSpaceIds:
            [...exteriorAccessSpaceIds].sort(),

        accessibleSpaceIds:
            [...reachable].sort(),

        inaccessibleSpaceIds
    };
};


// ==========================================
// RENDER-READY FLOOR DATA
// ==========================================

const prepareFloors = sourceFloors => {

    let elevation = 0;

    return [...sourceFloors]

        .sort(
            (a, b) => a.floorIndex - b.floorIndex
        )

        .map(sourceFloor => {

            const floor = structuredClone(sourceFloor);

            const baseElevation = elevation;

            elevation += floor.floorHeight;

            return {

                ...floor,

                baseElevation: round(baseElevation),

                topElevation: round(elevation),

                openings: floor.openings.map(opening => ({

                    ...opening,

                    baseElevation: round(

                        baseElevation +
                        opening.sillHeight
                    ),

                    topElevation: round(

                        baseElevation +
                        opening.headHeight
                    )
                }))
            };
        });
};


// ==========================================
// FAILURE RESPONSE
// ==========================================

const createFailure = ({
    status = "architectural_blueprint_failed",
    errors,
    warnings = []
}) => ({

    isSuccessful: false,

    status,

    schemaVersion: "1.0",

    isRenderable: false,

    isReadyForBlueprint: false,

    isStructurallyVerified: false,

    isBuildingCodeVerified: false,

    errors,

    warnings,

    blueprint: null,

    summary: null
});


// ==========================================
// MAIN ARCHITECTURAL SERVICE
// ==========================================

const generateArchitecturalBlueprint = (
    input = {}
) => {

    try {

        const {

            blueprint,

            generatedLayout,

            physicalWallOptions = {},

            openingOptions = {},

            customOptions = {}

        } = input;

        const options =
            prepareOptions(customOptions);

        // Reuse the complete trusted geometry pipeline.
        // No additional AI requests are made here.

        const openingReport = generateOpenings({

            blueprint,

            generatedLayout,

            physicalWallOptions,

            customOptions: openingOptions
        });

        if (!openingReport.isSuccessful) {

            return createFailure({

                status: openingReport.status,

                errors: structuredClone(
                    openingReport.errors
                ),

                warnings: structuredClone(
                    openingReport.warnings
                )
            });
        }

        const warnings = openingReport.warnings

            .filter(warning =>

                warning.code !==
                "VERTICAL_ACCESS_NOT_VERIFIED"
            )

            .map(warning =>
                structuredClone(warning)
            );

        const floors =
            prepareFloors(openingReport.floors);

        const verticalAccess =
            validateVerticalAccess({

                floors,

                options,

                warnings
            });

        const buildingConnectivity =
            validateBuildingConnectivity({

                floors,

                verticalAccess,

                warnings
            });

        const hasRequiredWindows =
            openingReport.hasRequiredWindows;

        const hasFloorConnectivity =
            openingReport.isConnected;

        const isReadyForBlueprint =

            verticalAccess.isValid &&

            buildingConnectivity.isConnected &&

            hasFloorConnectivity &&

            hasRequiredWindows;

        const totalBuildingHeight = floors.reduce(

            (total, floor) =>
                total + floor.floorHeight,

            0
        );

        const summary = {

            ...structuredClone(
                openingReport.summary
            ),

            totalBuildingHeight:
                round(totalBuildingHeight),

            totalStaircaseConnections:
                verticalAccess.connections.length,

            totalInaccessibleSpaces:

                buildingConnectivity
                    .inaccessibleSpaceIds.length
        };

        return {

            isSuccessful: true,

            status: isReadyForBlueprint

                ? "architectural_blueprint_ready"

                : "requires_architectural_review",

            schemaVersion: "1.0",

            unit: openingReport.unit,

            areaUnit: openingReport.areaUnit,

            isRenderable: true,

            isReadyForBlueprint,

            isStructurallyVerified: false,

            isBuildingCodeVerified: false,

            errors: [],

            warnings,

            readiness: {

                hasValidWallGeometry: true,

                hasFloorConnectivity,

                hasBuildingConnectivity:
                    buildingConnectivity.isConnected,

                hasRequiredWindows,

                hasValidVerticalAccess:
                    verticalAccess.isValid
            },

            blueprint: {

                schemaVersion: "1.0",

                buildingType:
                    blueprint.buildingType ?? null,

                unit: openingReport.unit,

                areaUnit: openingReport.areaUnit,

                coordinateSystem: {

                    xAxis: "east",

                    yAxis: "north",

                    zAxis: "up",

                    origin: {

                        x: 0,

                        y: 0,

                        z: 0
                    }
                },

                plot: {

                    boundary: structuredClone(
                        blueprint.plot.boundary
                    ),

                    roadEdgeIndex:
                        blueprint.plot.roadEdgeIndex,

                    setbacks: structuredClone(
                        blueprint.setbacks ??
                        blueprint.plot.setbacks ??
                        []
                    ),

                    area:
                        blueprint.geometry.plotArea
                },

                buildableGeometry: {

                    area:
                        blueprint.geometry.buildableArea,

                    regions: structuredClone(

                        blueprint.geometry
                            .buildableRegions
                    )
                },

                floors,

                verticalAccess,

                buildingConnectivity,

                designNotes: structuredClone(
                    generatedLayout.designNotes
                ),

                assumptions: structuredClone(
                    generatedLayout.assumptions
                ),

                limitations: [

                    "Conceptual architectural blueprint only.",

                    "Structural engineering has not been performed.",

                    "Building-code compliance has not been verified.",

                    "Staircase alignment does not verify stair dimensions or headroom.",

                    "Door swing, furniture clearance and outdoor access paths require review.",

                    "Advanced lighting and ventilation analysis has not been performed.",

                    "Complex wall junctions require architectural review."
                ]
            },

            summary,

            options: {

                architectural: options,

                openings: structuredClone(
                    openingReport.options
                )
            }
        };

    } catch (error) {

        return createFailure({

            errors: [

                error instanceof Error

                    ? error.message

                    : String(error)
            ]
        });
    }
};


export {

    DEFAULT_ARCHITECTURAL_OPTIONS,

    generateArchitecturalBlueprint
};
