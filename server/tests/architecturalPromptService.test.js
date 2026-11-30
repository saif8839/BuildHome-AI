
import test from "node:test";

import assert from "node:assert/strict";

import {

    buildArchitecturalPlanningPrompt,

    WALL_AWARE_PLANNING_RULES,

    VASTU_PLANNING_RULES,

    VASTU_DISABLED_RULES

} from "../services/architecturalPromptService.js";


// ==========================================
// ARCHITECTURAL PLANNING TESTS
// ==========================================

test("1. Generates architectural planning rules", () => {

    const prompt = buildArchitecturalPlanningPrompt({

        vastu: { enabled: false }

    });

    assert.ok(prompt.includes(

        WALL_AWARE_PLANNING_RULES.trim()

    ));

});


test("2. Includes wall-aware usable area calculations", () => {

    const prompt = buildArchitecturalPlanningPrompt({});

    assert.ok(prompt.includes("usableWidth"));

    assert.ok(prompt.includes("usableLength"));

    assert.ok(prompt.includes("estimatedUsableArea"));

});


test("3. Supports feet and metres", () => {

    const prompt = buildArchitecturalPlanningPrompt({});

    assert.ok(prompt.includes("0.75"));

    assert.ok(prompt.includes("0.2286"));

});


test("4. Includes clear circulation requirements", () => {

    const prompt = buildArchitecturalPlanningPrompt({});

    assert.ok(prompt.includes("CLEAR CIRCULATION WIDTH"));

    assert.ok(prompt.includes("1.2192"));

});


test("5. Includes room accessibility requirements", () => {

    const prompt = buildArchitecturalPlanningPrompt({});

    assert.ok(prompt.includes("ROOM ACCESSIBILITY"));

    assert.ok(prompt.includes("Corner contact alone"));

});


test("6. Includes window and ventilation requirements", () => {

    const prompt = buildArchitecturalPlanningPrompt({});

    assert.ok(prompt.includes(

        "NATURAL LIGHT AND VENTILATION"

    ));

});


test("7. Includes staircase alignment requirements", () => {

    const prompt = buildArchitecturalPlanningPrompt({});

    assert.ok(prompt.includes("MULTI-FLOOR PLANNING"));

    assert.ok(prompt.includes("90 percent overlap"));

});


// ==========================================
// VASTU TESTS
// ==========================================

test("8. Includes Vastu rules when enabled", () => {

    const prompt = buildArchitecturalPlanningPrompt({

        vastu: { enabled: true }

    });

    assert.ok(prompt.includes(

        VASTU_PLANNING_RULES.trim()

    ));

    assert.ok(!prompt.includes(

        VASTU_DISABLED_RULES.trim()

    ));

});


test("9. Excludes Vastu planning when disabled", () => {

    const prompt = buildArchitecturalPlanningPrompt({

        vastu: { enabled: false }

    });

    assert.ok(prompt.includes(

        VASTU_DISABLED_RULES.trim()

    ));

    assert.ok(!prompt.includes(

        VASTU_PLANNING_RULES.trim()

    ));

});


test("10. Missing Vastu configuration defaults to disabled", () => {

    const prompt = buildArchitecturalPlanningPrompt({});

    assert.ok(prompt.includes(

        VASTU_DISABLED_RULES.trim()

    ));

});


test("11. Only explicit boolean true enables Vastu", () => {

    for (const enabled of [

        "true", 1, null, undefined, false

    ]) {

        const prompt = buildArchitecturalPlanningPrompt({

            vastu: { enabled }

        });

        assert.ok(!prompt.includes(

            VASTU_PLANNING_RULES.trim()

        ));

    }

});


test("12. Includes all nine traditional Vastu zones", () => {

    const prompt = buildArchitecturalPlanningPrompt({

        vastu: { enabled: true }

    });

    const zones = [

        "ISHANYA",

        "INDRA",

        "AGNI",

        "YAMA",

        "NAIRITYA",

        "VARUNA",

        "VAYU",

        "KUBERA",

        "BRAHMASTHAN"

    ];

    for (const zone of zones) {

        assert.ok(

            prompt.includes(zone),

            `Missing Vastu zone: ${zone}`

        );

    }

});


test("13. Preserves custom directional preferences", () => {

    const prompt = buildArchitecturalPlanningPrompt({

        vastu: { enabled: true }

    });

    assert.ok(prompt.includes(

        "Follow explicitly supplied directional"

    ));

});


test("14. Does not override architectural requirements", () => {

    const prompt = buildArchitecturalPlanningPrompt({

        vastu: { enabled: true }

    });

    assert.ok(prompt.includes(

        "Never violate:"

    ));

    assert.ok(prompt.includes(

        "Minimum usable room areas."

    ));

});


// ==========================================
// SAFETY AND INPUT TESTS
// ==========================================

test("15. Preserves the generated layout schema", () => {

    const prompt = buildArchitecturalPlanningPrompt({

        vastu: { enabled: true }

    });

    assert.ok(prompt.includes(

        "outside the existing schema"

    ));

});


test("16. Rejects invalid blueprint input", () => {

    for (const input of [

        null, undefined, [], "invalid", 123

    ]) {

        assert.throws(

            () => buildArchitecturalPlanningPrompt(input),

            /Valid blueprint data is required/

        );

    }

});


test("17. Does not mutate blueprint input", () => {

    const blueprint = {

        buildingType: "residential",

        vastu: {

            enabled: true,

            priority: "balanced"

        },

        requirements: {

            floors: 1

        }

    };

    const snapshot = structuredClone(blueprint);

    buildArchitecturalPlanningPrompt(blueprint);

    assert.deepEqual(blueprint, snapshot);

});


test("18. Produces deterministic prompt output", () => {

    const blueprint = {

        vastu: { enabled: true }

    };

    assert.equal(

        buildArchitecturalPlanningPrompt(blueprint),

        buildArchitecturalPlanningPrompt(blueprint)

    );

});
