import {
    buildBlueprintPrompt
} from "../services/blueprintPromptService.js";

import {
    calculateBuildableArea
} from "../services/buildableAreaService.js";

import {
    calculateSpaceFeasibility
} from "../services/spaceFeasibilityService.js";


// Sample plot.
const plot = {

    boundary: [
        { x: 0, y: 0 },
        { x: 30, y: 0 },
        { x: 30, y: 50 },
        { x: 0, y: 50 }
    ],

    unit: "ft",

    roadEdgeIndex: 0
};


const setbacks = [
    { edgeIndex: 0, distance: 5 },
    { edgeIndex: 1, distance: 3 },
    { edgeIndex: 2, distance: 3 },
    { edgeIndex: 3, distance: 3 }
];


// Building requirements.
const requirements = {

    floors: 1,

    totalOccupancy: 4,

    spaces: [
        {
            spaceType: "bedroom",
            quantity: 2,
            minimumArea: 120
        },
        {
            spaceType: "living room",
            quantity: 1,
            minimumArea: 180
        },
        {
            spaceType: "kitchen",
            quantity: 1,
            minimumArea: 100
        },
        {
            spaceType: "bathroom",
            quantity: 2,
            minimumArea: 40
        }
    ]
};


// Calculate actual buildable geometry.
const geometry = calculateBuildableArea({

    boundary: plot.boundary,

    roadEdgeIndex: plot.roadEdgeIndex,

    setbacks
});


if (!geometry.isValid) {

    throw new Error(
        JSON.stringify(geometry.errors)
    );
}


// Calculate actual space feasibility.
const feasibilityReport = calculateSpaceFeasibility({

    geometry,

    requirements,

    unit: plot.unit
});


if (!feasibilityReport.isValid) {

    throw new Error(
        JSON.stringify(feasibilityReport.errors)
    );
}


// Prepare a sample blueprint document.
const blueprint = {

    buildingType: "residential",

    plot,

    setbacks,

    geometry,

    requirements,

    feasibilityReport,

    vastu: {

        enabled: true,

        priority: "balanced",

        spacePreferences: [
            {
                spaceType: "kitchen",
                preferredDirection: "southeast"
            },
            {
                spaceType: "bedroom",
                preferredDirection: "southwest"
            }
        ]
    },

    preferences:
        "Modern house with good natural lighting and ventilation.",

    jurisdiction: {

        country: "India",

        state: "Madhya Pradesh",

        city: "Rewa"
    }
};


// Generate prompts.
const result = buildBlueprintPrompt(blueprint);



console.log("\n========== SYSTEM PROMPT ==========\n");

console.log(result.systemPrompt);


console.log("\n========== USER PROMPT ==========\n");

console.log(result.userPrompt);


console.log("\n========== PROMPT SUMMARY ==========\n");

console.log({

    systemPromptCharacters:
        result.systemPrompt.length,

    userPromptCharacters:
        result.userPrompt.length,

    totalCharacters:
        result.systemPrompt.length +
        result.userPrompt.length
});


// Test targeted correction prompt generation.
const correction = {

    previousLayout: {

        schemaVersion: "1.0",

        unit: "ft",

        floors: [

            {
                floorIndex: 0,

                name: "Ground Floor",

                floorHeight: 10,

                spaces: [

                    {
                        id: "bedroom-1",

                        spaceType: "bedroom",

                        name: "Bedroom 1",

                        boundary: [
                            { x: 3, y: 5 },
                            { x: 13, y: 5 },
                            { x: 13, y: 19 },
                            { x: 3, y: 19 }
                        ],

                        notes: ""
                    },

                    {
                        id: "bedroom-2",

                        spaceType: "bedroom",

                        name: "Bedroom 2",

                        boundary: [
                            { x: 3, y: 15 },
                            { x: 13, y: 15 },
                            { x: 13, y: 29 },
                            { x: 3, y: 29 }
                        ],

                        notes: ""
                    }
                ]
            }
        ],

        designNotes: [],

        assumptions: []
    },

    errors: [

        "Bedroom 1 (bedroom-1) overlaps Bedroom 2 (bedroom-2) on floor 0 by 40 square ft.",

        "Required living room, kitchen and bathroom spaces are missing."
    ],

    warnings: []
};


const correctionPrompt = buildBlueprintPrompt(

    blueprint,

    {
        correction
    }
);


console.log(
    "\n========== CORRECTION PROMPT ==========\n"
);

console.log(correctionPrompt.userPrompt);


// Verify that correction feedback is included.
const correctionChecks = {

    containsOriginalBlueprint:
        correctionPrompt.userPrompt.includes(
            "ORIGINAL BLUEPRINT DATA:"
        ),

    containsPreviousLayout:
        correctionPrompt.userPrompt.includes(
            JSON.stringify(correction.previousLayout)
        ),

    containsValidationErrors:
        correction.errors.every(error =>
            correctionPrompt.userPrompt.includes(error)
        ),

    requestsCompleteLayout:
        correctionPrompt.userPrompt.includes(
            "Return the complete corrected layout"
        ),

    systemPromptPreserved:
        correctionPrompt.systemPrompt ===
        buildBlueprintPrompt(blueprint).systemPrompt
};


console.log(
    "\n========== CORRECTION PROMPT CHECKS ==========\n"
);

console.log(correctionChecks);


if (
    !Object.values(correctionChecks).every(Boolean)
) {

    throw new Error(
        "Correction prompt verification failed."
    );
}



console.log(
    "\nCORRECTION PROMPT TEST PASSED"
);
