import Ajv from "ajv";

import {
    getAIClient,
    getAIModel
} from "../config/aiConfig.js";

import {
    generatedLayoutSchema,
    geminiLayoutSchema
} from "../schemas/generatedLayoutSchema.js";

import {
    buildBlueprintPrompt
} from "./blueprintPromptService.js";


// ==========================================
// INITIALIZE JSON SCHEMA VALIDATOR
// ==========================================

const ajv = new Ajv({

    allErrors: true,

    strict: true
});


// Compile schema once and reuse the validator.

const validateSchema = ajv.compile(

    generatedLayoutSchema
);


// ==========================================
// VALIDATE GENERATED LAYOUT SCHEMA
// ==========================================

const validateGeneratedLayoutSchema = (layout) => {

    const isValid = validateSchema(layout);


    const errors = isValid

        ? []

        : (validateSchema.errors ?? []).map(error => {

            return `${error.instancePath || "/"}: ${error.message}`;
        });


    return {

        isValid,

        errors
    };
};


// ==========================================
// PARSE AI RESPONSE
// ==========================================

const parseAIResponse = (responseText) => {

    if (

        typeof responseText !== "string" ||

        !responseText.trim()

    ) {

        throw new Error(

            "AI returned an empty response."
        );
    }


    try {

        return JSON.parse(responseText);

    } catch {

        throw new Error(

            "AI returned invalid JSON."
        );
    }
};


// ==========================================
// GENERATE CONCEPTUAL BLUEPRINT LAYOUT
// ==========================================

const generateBlueprintLayout = async (

    blueprint,

    {

        correction = null,

        optimization = null,
        allowInvalidSchema = false

    } = {},

    dependencies = {}

) => {

    // ======================================
    // VALIDATE GENERATION MODE
    // ======================================

    if (correction && optimization) {

        throw new Error(

            "Correction and optimization modes cannot be used together."
        );
    }


    // ======================================
    // IDENTIFY GENERATION TYPE
    // ======================================

    const generationType = optimization

        ? "optimization"

        : correction

            ? "correction"

            : "initial";


    // ======================================
    // PREPARE GENERATION PROMPT
    // ======================================

    const {

        systemPrompt,

        userPrompt

    } = buildBlueprintPrompt(

        blueprint,

        {

            correction,

            optimization
        }
    );


    // ======================================
    // INITIALIZE GEMINI
    // ======================================
    const ai = (
        dependencies.getAIClient ?? getAIClient
    )();

    const model = (
        dependencies.getAIModel ?? getAIModel
    )();

    // ======================================
    // GENERATE STRUCTURED LAYOUT
    // ======================================

    const response = await ai.models.generateContent({

        model,

        contents: userPrompt,

        config: {

            systemInstruction: systemPrompt,

            responseMimeType: "application/json",

            responseJsonSchema: geminiLayoutSchema
        }
    });


    // ======================================
    // VERIFY GENERATION COMPLETION
    // ======================================

    const finishReason =

        response.candidates?.[0]?.finishReason;


    if (

        finishReason &&

        finishReason !== "STOP"

    ) {

        throw new Error(

            `AI generation ended with reason: ${finishReason}`
        );
    }


    // ======================================
    // PARSE GENERATED JSON
    // ======================================

    const generatedLayout = parseAIResponse(

        response.text
    );


    // ======================================
    // VALIDATE GENERATED SCHEMA
    // ======================================

    const schemaValidation =

        validateGeneratedLayoutSchema(

            generatedLayout
        );


    // Preserve strict schema validation by default.
    //
    // The orchestration service may explicitly
    // receive an invalid candidate for validation
    // and deterministic local correction.

    if (

        !schemaValidation.isValid &&

        !allowInvalidSchema

    ) {

        throw new Error(

            `AI layout schema validation failed: ${schemaValidation.errors.join("; ")
            }`
        );
    }


    // ======================================
    // RETURN GENERATED LAYOUT AND METADATA
    // ======================================

    return {

        generatedLayout,

        schemaValidation,

        metadata: {

            provider: "gemini",

            model,

            generationType,

            finishReason: finishReason ?? null,

            usage: {

                inputTokens:

                    response.usageMetadata

                        ?.promptTokenCount ?? 0,

                outputTokens:

                    response.usageMetadata

                        ?.candidatesTokenCount ?? 0,

                thinkingTokens:

                    response.usageMetadata

                        ?.thoughtsTokenCount ?? 0,

                totalTokens:

                    response.usageMetadata

                        ?.totalTokenCount ?? 0
            },

            generatedAt: new Date().toISOString()
        }
    };
};


// ==========================================
// EXPORTS
// ==========================================

export {

    generateBlueprintLayout,

    validateGeneratedLayoutSchema
};