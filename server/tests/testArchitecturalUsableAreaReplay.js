
import fs from "node:fs";
import assert from "node:assert/strict";

import {
    finalizeWallGeometry
} from "../services/wallGeometryService.js";

import {
    generateArchitecturalBlueprint
} from "../services/architecturalBlueprintService.js";


// ==========================================
// LOAD SAVED BLUEPRINT
// ==========================================

const filePath = new URL(
    "../../failedArchitecturalResult.json",
    import.meta.url
);

const savedResponse = JSON.parse(
    fs.readFileSync(filePath, "utf8")
);

const blueprint =
    savedResponse.blueprint ?? savedResponse;

const generatedLayout =
    blueprint.generatedLayout;

assert.ok(
    generatedLayout,
    "Saved blueprint must contain a generated layout."
);

const originalSnapshot =
    structuredClone(blueprint);

const round = value =>
    Number(value.toFixed(3));


// ==========================================
// DIAGNOSTIC FUNCTION
// ==========================================

const runDiagnostic = (
    title,
    layout
) => {

    console.log("\n==========================================");

    console.log(title);

    console.log("==========================================");

    const wallReport = finalizeWallGeometry({

        blueprint,

        generatedLayout: layout

    });

    console.log("\nWall geometry status:");

    console.log({

        isSuccessful: wallReport.isSuccessful,

        status: wallReport.status,

        isComplete: wallReport.isComplete,

        isInsideBuildableRegion:
            wallReport.isInsideBuildableRegion,

        satisfiesUsableRequirements:
            wallReport.satisfiesUsableRequirements,

        isReadyForOpenings:
            wallReport.isReadyForOpenings

    });

    if (!wallReport.isSuccessful) {

        console.log(wallReport.errors);

        return {

            wallReport,

            architecturalReport: null

        };

    }

    for (const floor of wallReport.floors) {

        console.log(
            `\nFloor ${floor.floorIndex}: ${floor.name}`
        );

        const rows = floor.spaces.map(space => {

            const matchingRequirements =
                blueprint.requirements.spaces.filter(
                    requirement =>

                        requirement.spaceType
                            .trim()
                            .toLowerCase() ===

                        space.spaceType
                            .trim()
                            .toLowerCase()
                );

            const minimumArea =
                matchingRequirements.length > 0

                    ? Math.max(
                        ...matchingRequirements.map(
                            requirement =>
                                requirement.minimumArea ?? 0
                        )
                    )

                    : null;

            const usableArea =
                space.usableArea;

            const deficit =

                minimumArea !== null &&

                usableArea !== null

                    ? round(
                        Math.max(
                            0,
                            minimumArea - usableArea
                        )
                    )

                    : null;

            return {

                id: space.id,

                room: space.name,

                grossArea: space.originalArea,

                usableArea,

                wallLoss: space.wallOccupiedArea,

                minimumArea,

                deficit,

                result:

                    minimumArea === null

                        ? "N/A"

                        : usableArea === null

                            ? "UNRESOLVED"

                            : deficit > 0

                                ? "FAIL"

                                : "PASS"

            };

        });

        console.table(rows);

        console.log("\nFloor summary:");

        console.log(floor.summary);

        console.log("\nWall thickness:");

        console.table(

            floor.walls.map(wall => ({

                id: wall.id,

                length: wall.length,

                thickness: wall.thickness

            }))

        );

    }

    console.log("\nWall geometry warnings:");

    console.dir(
        wallReport.warnings,
        { depth: null }
    );

    // Run the complete architectural pipeline.

    const architecturalReport =
        generateArchitecturalBlueprint({

            blueprint,

            generatedLayout: layout

        });

    console.log("\nArchitectural result:");

    console.log({

        isSuccessful:
            architecturalReport.isSuccessful,

        status:
            architecturalReport.status,

        isRenderable:
            architecturalReport.isRenderable,

        isReadyForBlueprint:
            architecturalReport.isReadyForBlueprint

    });

    console.log("\nArchitectural errors:");

    console.dir(
        architecturalReport.errors,
        { depth: null }
    );

    console.log("\nArchitectural warnings:");

    console.dir(
        architecturalReport.warnings,
        { depth: null }
    );

    console.log("\nArchitectural summary:");

    console.dir(
        architecturalReport.summary,
        { depth: null }
    );

    return {

        wallReport,

        architecturalReport

    };

};


// ==========================================
// TEST ORIGINAL FAILED LAYOUT
// ==========================================

const originalResult = runDiagnostic(

    "TEST 1: ORIGINAL FAILED LAYOUT",

    generatedLayout

);


// ==========================================
// TEST CONTROLLED GEOMETRY CORRECTIONS
// ==========================================

const createCorrectedLayout = shift => {

    const correctedLayout =
        structuredClone(generatedLayout);

    const groundFloor =
        correctedLayout.floors.find(
            floor => floor.floorIndex === 0
        );

    assert.ok(
        groundFloor,
        "Ground floor not found."
    );

    const affectedSpaceIds = new Set([

        "bedroom_1",

        "kitchen_1",

        "corridor_1",

        "living_room_1"

    ]);

    let changedPoints = 0;

    for (const space of groundFloor.spaces) {

        if (!affectedSpaceIds.has(space.id)) {

            continue;

        }

        for (const point of space.boundary) {

            if (
                Math.abs(point.y - 19.5) < 0.000001
            ) {

                point.y = round(
                    point.y + shift
                );

                changedPoints++;

            }

        }

    }

    assert.equal(

        changedPoints,

        8,

        "Unexpected source layout geometry."

    );

    return correctedLayout;

};


const candidates = [];

for (const shift of [0.5, 1, 1.5, 2]) {

    const correctedLayout =
        createCorrectedLayout(shift);

    const result = runDiagnostic(

        `CANDIDATE: SHARED BOUNDARY SHIFT ${shift} FT`,

        correctedLayout

    );

    candidates.push({

        shift,

        correctedLayout,

        ...result

    });

}


// ==========================================
// COMPARE RESULTS
// ==========================================

console.log("\n==========================================");

console.log("FINAL COMPARISON");

console.log("==========================================");

const comparison = [

    {

        candidate: "Original",

        wallReady:
            originalResult.wallReport
                .isReadyForOpenings,

        architectureStatus:
            originalResult.architecturalReport
                ?.status,

        renderable:
            originalResult.architecturalReport
                ?.isRenderable,

        blueprintReady:
            originalResult.architecturalReport
                ?.isReadyForBlueprint

    },

    ...candidates.map(candidate => ({

        candidate:
            `Shift ${candidate.shift} ft`,

        wallReady:
            candidate.wallReport
                .isReadyForOpenings,

        architectureStatus:
            candidate.architecturalReport
                ?.status,

        renderable:
            candidate.architecturalReport
                ?.isRenderable,

        blueprintReady:
            candidate.architecturalReport
                ?.isReadyForBlueprint

    }))

];

console.table(comparison);


// ==========================================
// FIND FIRST SUCCESSFUL CANDIDATE
// ==========================================

const successfulCandidate = candidates.find(

    candidate =>

        candidate.wallReport
            .isReadyForOpenings === true &&

        candidate.architecturalReport
            ?.isSuccessful === true &&

        candidate.architecturalReport
            ?.isRenderable === true &&

        candidate.architecturalReport
            ?.isReadyForBlueprint === true

);

if (successfulCandidate) {

    console.log(
        "\nSUCCESSFUL ARCHITECTURAL CORRECTION FOUND."
    );

    console.log({

        selectedShift:
            successfulCandidate.shift,

        status:
            successfulCandidate.architecturalReport
                .status,

        summary:
            successfulCandidate.architecturalReport
                .summary

    });

} else {

    console.log(
        "\nNo candidate passed all architectural checks."
    );

}


// ==========================================
// VERIFY ORIGINAL DATA WAS NOT MODIFIED
// ==========================================

assert.deepEqual(

    blueprint,

    originalSnapshot,

    "Original blueprint must not be mutated."

);

console.log(
    "\nOriginal blueprint preserved successfully."
);

console.log("\nDiagnostic replay completed.");

console.log("Gemini requests: 0");

console.log("Database connections: 0");

console.log("Credits consumed: 0");

