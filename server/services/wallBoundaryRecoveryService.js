
const EPSILON = 0.000001;

const PROTECTED_SPACES = new Set([
    "stairs",
    "staircase",
    "lift",
    "elevator",
    "shaft"
]);

const normalize = value =>
    String(value ?? "")
        .trim()
        .toLowerCase()
        .replace(/[\s-]+/g, "_");

const round = value =>
    Number(value.toFixed(6));

const getRectangle = boundary => {

    if (
        !Array.isArray(boundary) ||
        boundary.length !== 4 ||
        boundary.some(point =>
            !Number.isFinite(point?.x) ||
            !Number.isFinite(point?.y)
        )
    ) {
        return null;
    }

    const minX = Math.min(...boundary.map(p => p.x));
    const maxX = Math.max(...boundary.map(p => p.x));
    const minY = Math.min(...boundary.map(p => p.y));
    const maxY = Math.max(...boundary.map(p => p.y));

    if (
        maxX - minX <= EPSILON ||
        maxY - minY <= EPSILON
    ) {
        return null;
    }

    const corners = new Set();

    for (let i = 0; i < boundary.length; i++) {

        const point = boundary[i];
        const next = boundary[(i + 1) % boundary.length];

        if (
            ![minX, maxX].includes(point.x) ||
            ![minY, maxY].includes(point.y)
        ) {
            return null;
        }

        if (
            point.x !== next.x &&
            point.y !== next.y
        ) {
            return null;
        }

        corners.add(`${point.x}:${point.y}`);
    }

    if (corners.size !== 4) {
        return null;
    }

    return { minX, maxX, minY, maxY };
};


// ==========================================
// WALL BOUNDARY CORRECTION
// ==========================================

const correctWallBoundaryLayout = ({
    blueprint,
    generatedLayout,
    clearanceFt = 0.5
} = {}) => {

    const fail = status => ({
        isSuccessful: false,
        corrected: false,
        status,
        generatedLayout,
        correction: null
    });

    try {

        if (
            !Number.isFinite(clearanceFt) ||
            clearanceFt < 0.375 ||
            clearanceFt > 1
        ) {
            return fail("invalid_clearance");
        }

        const regions =
            blueprint?.geometry?.buildableRegions;

        if (
            !Array.isArray(regions) ||
            regions.length !== 1 ||
            (regions[0].holes?.length ?? 0) > 0
        ) {
            return fail("unsupported_buildable_geometry");
        }

        const region =
            getRectangle(regions[0].boundary);

        if (!region) {
            return fail("unsupported_buildable_geometry");
        }

        const unit = generatedLayout?.unit;

        if (
            !["ft", "m"].includes(unit) ||
            unit !== (blueprint.plot?.unit ?? "ft")
        ) {
            return fail("unsupported_unit");
        }

        const clearance = round(
            clearanceFt * (unit === "m" ? 0.3048 : 1)
        );

        const limits = {
            minX: round(region.minX + clearance),
            maxX: round(region.maxX - clearance),
            minY: round(region.minY + clearance),
            maxY: round(region.maxY - clearance)
        };

        if (
            limits.minX >= limits.maxX ||
            limits.minY >= limits.maxY
        ) {
            return fail("insufficient_buildable_geometry");
        }

        if (
            !Array.isArray(generatedLayout.floors) ||
            generatedLayout.floors.length === 0
        ) {
            return fail("invalid_layout");
        }

        const candidate =
            structuredClone(generatedLayout);

        const affectedSpaces = [];

        for (const floor of candidate.floors) {

            if (
                !Array.isArray(floor.spaces) ||
                floor.spaces.length === 0
            ) {
                return fail("invalid_layout");
            }

            for (const space of floor.spaces) {

                if (
                    (space.holes?.length ?? 0) > 0 ||
                    !getRectangle(space.boundary)
                ) {
                    return fail("unsupported_space_geometry");
                }

                // Do not attempt to repair invalid
                // room geometry outside the original region.

                for (const point of space.boundary) {

                    if (
                        point.x < region.minX - EPSILON ||
                        point.x > region.maxX + EPSILON ||
                        point.y < region.minY - EPSILON ||
                        point.y > region.maxY + EPSILON
                    ) {
                        return fail("invalid_original_geometry");
                    }
                }

                const nextBoundary =
                    space.boundary.map(point => ({
                        ...point,

                        x: Math.max(
                            limits.minX,
                            Math.min(limits.maxX, point.x)
                        ),

                        y: Math.max(
                            limits.minY,
                            Math.min(limits.maxY, point.y)
                        )
                    }));

                const changed = nextBoundary.some(
                    (point, index) =>
                        point.x !== space.boundary[index].x ||
                        point.y !== space.boundary[index].y
                );

                if (!changed) {
                    continue;
                }

                if (
                    PROTECTED_SPACES.has(
                        normalize(space.spaceType)
                    )
                ) {
                    return fail("protected_space_affected");
                }

                if (!getRectangle(nextBoundary)) {
                    return fail("unsafe_boundary_correction");
                }

                space.boundary = nextBoundary;

                affectedSpaces.push({
                    floorIndex: floor.floorIndex,
                    spaceId: space.id
                });
            }
        }

        if (affectedSpaces.length === 0) {
            return fail("correction_not_required");
        }

        return {
            isSuccessful: true,
            corrected: true,
            status: "boundary_corrected",
            generatedLayout: candidate,

            correction: {
                type: "wall_boundary_clearance",
                clearance,
                unit,
                affectedSpaces
            }
        };

    } catch (error) {

        return {
            ...fail("boundary_correction_failed"),
            errors: [error.message]
        };
    }
};

export { correctWallBoundaryLayout };

export default correctWallBoundaryLayout;
