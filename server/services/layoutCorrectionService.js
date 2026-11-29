
import {
    validatePolygonBoundary
} from "./plotGeometryService.js";

import {
    validateGeneratedLayout
} from "./layoutValidationService.js";


// Check whether a value is a valid object.
const isObject = (value) => {

    return (

        value !== null &&

        typeof value === "object" &&

        !Array.isArray(value)
    );
};


// Check whether a polygon vertex is valid.
const isValidPoint = (point) => {

    return (

        isObject(point) &&

        Number.isFinite(point.x) &&

        Number.isFinite(point.y)
    );
};


// Compare coordinates without modifying precision.
const arePointsEqual = (first, second) => {

    return (

        first.x === second.x &&

        first.y === second.y
    );
};


// Check whether a space ID is usable.
const isValidSpaceId = (id) => {

    return (

        typeof id === "string" &&

        id.trim().length > 0
    );
};


// Generate a deterministic and unique space ID.
const generateUniqueSpaceId = ({

    floorIndex,

    spaceIndex,

    reservedIds

}) => {

    const baseId =
        `floor-${floorIndex}-space-${spaceIndex + 1}`;


    let candidate = baseId;

    let suffix = 1;


    while (reservedIds.has(candidate)) {

        candidate = `${baseId}-${suffix}`;

        suffix++;
    }


    reservedIds.add(candidate);


    return candidate;
};


// Collect existing IDs across all floors.
//
// Reserving existing IDs prevents newly generated
// IDs from conflicting with spaces processed later.
const collectReservedIds = (layout) => {

    const reservedIds = new Set();


    if (!Array.isArray(layout?.floors)) {

        return reservedIds;
    }


    for (const floor of layout.floors) {

        if (!Array.isArray(floor?.spaces)) {

            continue;
        }


        for (const space of floor.spaces) {

            if (isValidSpaceId(space?.id)) {

                reservedIds.add(space.id);
            }
        }
    }


    return reservedIds;
};


// Normalize polygon boundaries without moving
// any vertices or changing the occupied footprint.
const normalizeBoundary = (boundary) => {

    const corrections = [];


    if (

        !Array.isArray(boundary) ||

        boundary.length < 3 ||

        !boundary.every(isValidPoint)

    ) {

        return {

            boundary,

            corrections
        };
    }


    // Remove consecutive identical vertices.
    const normalized = [];


    let removedDuplicates = 0;


    for (const point of boundary) {

        const previous =
            normalized[normalized.length - 1];


        if (
            previous &&
            arePointsEqual(previous, point)
        ) {

            removedDuplicates++;

            continue;
        }


        normalized.push(point);
    }


    if (removedDuplicates > 0) {

        corrections.push({

            type: "duplicate_vertices_removed",

            removedCount: removedDuplicates
        });
    }


    // Remove the repeated closing vertex.
    if (

        normalized.length > 1 &&

        arePointsEqual(

            normalized[0],

            normalized[normalized.length - 1]
        )

    ) {

        normalized.pop();


        corrections.push({

            type: "closing_vertex_removed"
        });
    }


    // Do not apply changes that leave an invalid
    // or degenerate polygon.
    const polygonValidation =
        validatePolygonBoundary(normalized);


    if (!polygonValidation.isValid) {

        return {

            boundary,

            corrections: []
        };
    }


    // Normalize valid polygons to counterclockwise
    // orientation without changing their geometry.
    if (polygonValidation.signedArea < 0) {

        normalized.reverse();


        corrections.push({

            type: "polygon_orientation_normalized"
        });
    }


    return {

        boundary: normalized,

        corrections
    };
};


// Main deterministic layout correction service.
const correctGeneratedLayout = ({

    blueprint,

    generatedLayout

} = {}) => {

    // Validate the original candidate.
    const originalValidation =
        validateGeneratedLayout({

            blueprint,

            generatedLayout
        });


    const corrections = [];


    // Valid layouts do not require correction.
    if (originalValidation.isValid) {

        return {

            isCorrected: false,

            isValid: true,

            status: "not_required",

            generatedLayout,

            corrections,

            originalValidation,

            validationReport: originalValidation
        };
    }


    // Unsupported layout structures must be
    // handled by the AI correction mechanism.
    if (

        !isObject(generatedLayout) ||

        !Array.isArray(generatedLayout.floors)

    ) {

        return {

            isCorrected: false,

            isValid: false,

            status: "not_correctable",

            generatedLayout,

            corrections,

            originalValidation,

            validationReport: originalValidation
        };
    }


    // Clone the candidate so that the original
    // AI response remains unchanged.
    const correctedLayout =
        structuredClone(generatedLayout);


    const reservedIds =
        collectReservedIds(correctedLayout);


    const processedIds = new Set();


    // Process every floor independently while
    // maintaining globally unique space IDs.
    for (

        let floorPosition = 0;

        floorPosition < correctedLayout.floors.length;

        floorPosition++

    ) {

        const floor =
            correctedLayout.floors[floorPosition];


        if (

            !isObject(floor) ||

            !Array.isArray(floor.spaces)

        ) {

            continue;
        }


        const floorIndex =
            Number.isInteger(floor.floorIndex)

                ? floor.floorIndex

                : floorPosition;


        for (

            let spaceIndex = 0;

            spaceIndex < floor.spaces.length;

            spaceIndex++

        ) {

            const space =
                floor.spaces[spaceIndex];


            if (!isObject(space)) {

                continue;
            }


            // Repair missing, empty or duplicate IDs.
            const originalId = space.id;


            const invalidId =
                !isValidSpaceId(originalId);


            const duplicateId =
                !invalidId &&
                processedIds.has(originalId);


            if (invalidId || duplicateId) {

                space.id = generateUniqueSpaceId({

                    floorIndex,

                    spaceIndex,

                    reservedIds
                });


                corrections.push({

                    type: invalidId

                        ? "invalid_space_id_replaced"

                        : "duplicate_space_id_replaced",

                    floorIndex,

                    spaceIndex,

                    previousId: originalId ?? null,

                    newId: space.id
                });
            }


            processedIds.add(space.id);


            // Repair supported polygon formatting
            // issues without changing coordinates.
            const boundaryResult =
                normalizeBoundary(space.boundary);


            if (boundaryResult.corrections.length > 0) {

                space.boundary =
                    boundaryResult.boundary;


                for (
                    const correction
                    of boundaryResult.corrections
                ) {

                    corrections.push({

                        ...correction,

                        floorIndex,

                        spaceIndex,

                        spaceId: space.id
                    });
                }
            }
        }
    }


    // No supported corrections were found.
    if (corrections.length === 0) {

        return {

            isCorrected: false,

            isValid: false,

            status: "not_correctable",

            generatedLayout,

            corrections,

            originalValidation,

            validationReport: originalValidation
        };
    }


    // Independently validate the corrected candidate.
    const validationReport =
        validateGeneratedLayout({

            blueprint,

            generatedLayout: correctedLayout
        });


    return {

        isCorrected: true,

        isValid: validationReport.isValid,

        status: validationReport.isValid

            ? "corrected"

            : "partially_corrected",

        generatedLayout: correctedLayout,

        corrections,

        originalValidation,

        validationReport
    };
};


export {

    correctGeneratedLayout
};
