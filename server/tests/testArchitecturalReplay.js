import fs from "node:fs";

import assert from "node:assert/strict";

import {
    generateArchitecturalBlueprint
} from "../services/architecturalBlueprintService.js";


const resultPath = new URL(
    "../../liveArchitecturalResult.json",
    import.meta.url
);


const printReport = (report) => {

    console.log(
        JSON.stringify(
            {
                isSuccessful: report.isSuccessful,

                status: report.status,

                isRenderable: report.isRenderable,

                isReadyForBlueprint:
                    report.isReadyForBlueprint,

                readiness: report.readiness,

                summary: report.summary,

                errors: report.errors,

                warnings: report.warnings,

                connectivity:
                    report.blueprint?.buildingConnectivity
            },
            null,
            2
        )
    );

};


const run = async () => {

    console.log(
        "\n========== ARCHITECTURAL REPLAY TEST ==========\n"
    );


    // STEP 1: Load previously generated blueprint.

    console.log(
        "STEP 1: Loading saved architectural result"
    );

    const savedResult = JSON.parse(
        fs.readFileSync(resultPath, "utf8")
    );

    const blueprint = savedResult.blueprint;

    assert.ok(
        blueprint,
        "Saved blueprint is missing."
    );

    assert.ok(
        blueprint.generatedLayout,
        "Saved generated layout is missing."
    );

    const originalLayout = structuredClone(
        blueprint.generatedLayout
    );

    const originalSnapshot = JSON.stringify(
        originalLayout
    );

    console.log("Saved layout loaded successfully.");


    // STEP 2: Reproduce original architectural result.

    console.log(
        "\nSTEP 2: Replaying original layout"
    );

    const originalReport =
        await generateArchitecturalBlueprint({

            blueprint: structuredClone(blueprint),

            generatedLayout: structuredClone(
                originalLayout
            )

        });

    printReport(originalReport);

    assert.equal(
        originalReport.isSuccessful,
        true
    );

    assert.equal(
        originalReport.isReadyForBlueprint,
        false,
        "Expected original connectivity failure."
    );


    // STEP 3: Create independent corrected layout.

    console.log(
        "\nSTEP 3: Correcting hallway geometry"
    );

    const correctedLayout = structuredClone(
        originalLayout
    );

    const groundFloor = correctedLayout.floors.find(
        (floor) => floor.floorIndex === 0
    );

    assert.ok(
        groundFloor,
        "Ground floor not found."
    );

    const hallway = groundFloor.spaces.find(
        (space) => space.id === "hallway_1"
    );

    const bedroom = groundFloor.spaces.find(
        (space) => space.id === "bedroom_1"
    );

    assert.ok(
        hallway,
        "Central hallway not found."
    );

    assert.ok(
        bedroom,
        "Bedroom 1 not found."
    );


    // Verify the expected original geometry.

    const hallwayMinX = Math.min(
        ...hallway.boundary.map((point) => point.x)
    );

    const hallwayMaxX = Math.max(
        ...hallway.boundary.map((point) => point.x)
    );

    const bedroomMaxX = Math.max(
        ...bedroom.boundary.map((point) => point.x)
    );

    assert.equal(hallwayMinX, 19);
    assert.equal(hallwayMaxX, 23);
    assert.equal(bedroomMaxX, 19);


    // Move the shared boundary one foot west.
    // Hallway: 19-23 becomes 18-23.
    // Bedroom: 5-19 becomes 5-18.

    hallway.boundary = hallway.boundary.map(
        (point) => ({

            ...point,

            x: point.x === 19
                ? 18
                : point.x

        })
    );

    bedroom.boundary = bedroom.boundary.map(
        (point) => ({

            ...point,

            x: point.x === 19
                ? 18
                : point.x

        })
    );


    console.log({

        hallway: {

            originalWidth: 4,

            correctedWidth: 5,

            originalArea: 48,

            correctedArea: 60

        },

        bedroom1: {

            originalWidth: 14,

            correctedWidth: 13,

            originalArea: 168,

            correctedArea: 156

        }

    });


    // STEP 4: Reprocess corrected geometry.

    console.log(
        "\nSTEP 4: Processing corrected layout"
    );

    const correctedReport =
        await generateArchitecturalBlueprint({

            blueprint: structuredClone(blueprint),

            generatedLayout: correctedLayout

        });

    printReport(correctedReport);


    // STEP 5: Compare both architectural results.

    console.log(
        "\nSTEP 5: Comparing architectural results"
    );

    console.table([

        {

            layout: "Original",

            successful:
                originalReport.isSuccessful,

            renderable:
                originalReport.isRenderable,

            ready:
                originalReport.isReadyForBlueprint,

            doors:
                originalReport.summary?.totalDoors,

            windows:
                originalReport.summary?.totalWindows,

            inaccessibleSpaces:
                originalReport.summary
                    ?.totalInaccessibleSpaces

        },

        {

            layout: "Corrected",

            successful:
                correctedReport.isSuccessful,

            renderable:
                correctedReport.isRenderable,

            ready:
                correctedReport.isReadyForBlueprint,

            doors:
                correctedReport.summary?.totalDoors,

            windows:
                correctedReport.summary?.totalWindows,

            inaccessibleSpaces:
                correctedReport.summary
                    ?.totalInaccessibleSpaces

        }

    ]);


    // STEP 6: Verify architectural readiness.

    console.log(
        "\nSTEP 6: Verifying corrected architecture"
    );

    assert.equal(
        correctedReport.isSuccessful,
        true,
        "Corrected architectural processing failed."
    );

    assert.equal(
        correctedReport.isRenderable,
        true,
        "Corrected layout is not renderable."
    );

    assert.equal(
        correctedReport.readiness
            ?.hasFloorConnectivity,
        true,
        "Floor connectivity remains invalid."
    );

    assert.equal(
        correctedReport.readiness
            ?.hasBuildingConnectivity,
        true,
        "Building connectivity remains invalid."
    );

    assert.equal(
        correctedReport.readiness
            ?.hasRequiredWindows,
        true,
        "Required windows are missing."
    );

    assert.equal(
        correctedReport.summary
            ?.totalInaccessibleSpaces,
        0,
        "Some spaces remain inaccessible."
    );

    assert.equal(
        correctedReport.isReadyForBlueprint,
        true,
        "Corrected blueprint is not ready."
    );

    assert.equal(
        correctedReport.isStructurallyVerified,
        false
    );

    assert.equal(
        correctedReport.isBuildingCodeVerified,
        false
    );


    // STEP 7: Confirm original layout was preserved.

    console.log(
        "\nSTEP 7: Verifying original layout preservation"
    );

    assert.equal(

        JSON.stringify(originalLayout),

        originalSnapshot,

        "Original layout was modified."

    );


    // STEP 8: Save corrected result separately.

    console.log(
        "\nSTEP 8: Saving corrected architectural result"
    );

    const outputPath = new URL(
        "../../correctedArchitecturalResult.json",
        import.meta.url
    );

    fs.writeFileSync(

        outputPath,

        JSON.stringify(

            {

                source: "offline_architectural_replay",

                originalBlueprintId: blueprint._id,

                generatedLayout: correctedLayout,

                architecturalReport: correctedReport

            },

            null,

            2

        ),

        "utf8"

    );

    console.log(
        "Saved: correctedArchitecturalResult.json"
    );


    console.log(
        "\n========== REPLAY TEST PASSED =========="
    );

    console.log("Gemini requests: 0");

    console.log("MongoDB connections: 0");

    console.log("Original saved JSON preserved.");

};


run().catch((error) => {

    console.error(
        "\n========== REPLAY TEST FAILED =========="
    );

    console.error(error.message);

    console.error(error.stack);

    process.exitCode = 1;

});