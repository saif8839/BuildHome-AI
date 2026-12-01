
    import test from "node:test";

    import assert from "node:assert/strict";

    import {
        createGenerationHandlers
    } from "../controllers/blueprintController.js";


    // ==========================================
    // TEST CONSTANTS
    // ==========================================

    const USER_ID = "507f1f77bcf86cd799439011";

    const BLUEPRINT_ID = "507f1f77bcf86cd799439012";

    const OTHER_USER_ID = "507f1f77bcf86cd799439013";


    // ==========================================
    // MOCK REQUEST
    // ==========================================

    const createRequest = ({
        userId = USER_ID,
        blueprintId = BLUEPRINT_ID,
        body = {}
    } = {}) => ({

        user: userId
            ? { _id: userId }
            : undefined,

        params: {
            id: blueprintId
        },

        body
    });


    // ==========================================
    // MOCK RESPONSE
    // ==========================================

    const createResponse = () => ({

        statusCode: 200,

        body: null,

        status(code) {

            this.statusCode = code;

            return this;
        },

        json(data) {

            this.body = data;

            return this;
        }
    });


    // ==========================================
    // BLUEPRINT FIXTURE
    // ==========================================

    const createBlueprintFixture = (
        overrides = {}
    ) => ({

        _id: BLUEPRINT_ID,

        user: USER_ID,

        title: "Test Blueprint",

        buildingType: "residential",

        status: "draft",

        creditStatus: "none",

        creditsCharged: 0,

        creditReservedAt: null,

        is3DUnlocked: false,

        plot: {

            unit: "ft",

            roadEdgeIndex: 0,

            boundary: [
                { x: 0, y: 0 },
                { x: 30, y: 0 },
                { x: 30, y: 50 },
                { x: 0, y: 50 }
            ]
        },

        geometry: {

            plotArea: 1500,

            buildableArea: 1008,

            setbackArea: 492,

            buildablePercentage: 67.2,

            buildableRegions: [

                {
                    boundary: [
                        { x: 3, y: 5 },
                        { x: 27, y: 5 },
                        { x: 27, y: 47 },
                        { x: 3, y: 47 }
                    ],

                    holes: [],

                    area: 1008
                }
            ]
        },

        feasibilityReport: {

            isValid: true,

            isFeasible: true,

            status: "feasible",

            errors: [],

            warnings: []
        },

        requirements: {

            floors: 1,

            spaces: [
                {
                    spaceType: "bedroom",
                    quantity: 1,
                    minimumArea: 120
                }
            ]
        },

        generatedLayout: null,

        validationReport: null,

        qualityReport: null,

        optimizationReport: null,

        architecturalReport: null,

        generationMetadata: null,

        generationAttempts: [],

        errorMessage: null,

        ...overrides
    });


    // ==========================================
    // SUCCESSFUL GENERATION FIXTURE
    // ==========================================

    const createSuccessfulResult = (
        overrides = {}
    ) => ({

        isSuccessful: true,

        status: "valid",

        generatedLayout: {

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

                            name: "Bedroom",

                            boundary: [
                                { x: 3, y: 5 },
                                { x: 15, y: 5 },
                                { x: 15, y: 15 },
                                { x: 3, y: 15 }
                            ],

                            notes: ""
                        }
                    ]
                }
            ],

            designNotes: [],

            assumptions: []
        },

        validationReport: {

            isValid: true,

            status: "valid",

            errors: [],

            warnings: []
        },

        qualityReport: {

            isSuccessful: true,

            qualityScore: 95,

            qualityGrade: "excellent"
        },

        optimizationReport: {

            enabled: true,

            attempted: false,

            attemptsUsed: 0,

            status: "not_attempted",

            selectedCandidate: "original"
        },

        metadata: {

            provider: "gemini",

            model: "mock-model",

            totalAttempts: 1,

            totalRequests: 1,

            totalNetworkRetries: 0,

            usage: {

                inputTokens: 100,

                outputTokens: 200,

                thinkingTokens: 50,

                totalTokens: 350
            },

            durationMs: 1000
        },

        attempts: [

            {
                attemptNumber: 1,

                type: "initial",

                status: "valid",

                requests: 1
            }
        ],

        failure: null,

        ...overrides
    });


    // ==========================================
    // FAILED GENERATION FIXTURE
    // ==========================================

    const createFailedResult = (
        overrides = {}
    ) => ({

        isSuccessful: false,

        status: "generation_failed",

        generatedLayout: null,

        validationReport: null,

        qualityReport: null,

        optimizationReport: {

            enabled: true,

            attempted: false,

            attemptsUsed: 0,

            status: "not_attempted"
        },

        metadata: {

            totalAttempts: 1,

            totalRequests: 1,

            totalNetworkRetries: 0,

            usage: {
                inputTokens: 0,
                outputTokens: 0,
                thinkingTokens: 0,
                totalTokens: 0
            }
        },

        attempts: [

            {
                attemptNumber: 1,

                type: "initial",

                status: "generation_failed",

                requests: 1
            }
        ],

        failure: {

            message: "Mock provider failure.",

            retryable: true
        },

        ...overrides
    });


    // ==========================================
    // MOCK DATABASE
    // ==========================================

    const createMockModel = (
        initialBlueprint = createBlueprintFixture()
    ) => {

        let storedBlueprint = initialBlueprint
            ? structuredClone(initialBlueprint)
            : null;

        const calls = {

            findOne: [],

            findOneAndUpdate: []
        };


        const matchesFilter = (filter) => {

            if (!storedBlueprint) {

                return false;
            }

            for (
                const [key, value]
                of Object.entries(filter)
            ) {

                if (
                    value &&
                    typeof value === "object" &&
                    Array.isArray(value.$in)
                ) {

                    if (
                        !value.$in.includes(
                            storedBlueprint[key]
                        )
                    ) {

                        return false;
                    }

                } else if (value === null) {

                    if (storedBlueprint[key] != null) {
                        return false;
                    }

                } else if (
                    String(storedBlueprint[key])
                    !== String(value)
                ) {

                    return false;
                }
            }

            return true;
        };


        const createDocument = () => {

            if (!storedBlueprint) {

                return null;
            }

            const snapshot =
                structuredClone(storedBlueprint);

            return {

                ...snapshot,

                toObject() {

                    return structuredClone(snapshot);
                }
            };
        };


        const model = {

            async findOne(filter) {

                calls.findOne.push(
                    structuredClone(filter)
                );

                return matchesFilter(filter)
                    ? createDocument()
                    : null;
            },


            async findOneAndUpdate(
                filter,
                update,
                options
            ) {

                calls.findOneAndUpdate.push({

                    filter: structuredClone(filter),

                    update: structuredClone(update),

                    options: structuredClone(options)
                });


                if (!matchesFilter(filter)) {

                    return null;
                }


                const previousDocument =
                    createDocument();


                // Simulate an atomic conditional update.

                Object.assign(

                    storedBlueprint,

                    structuredClone(update.$set ?? {})
                );

                return options?.returnDocument === "after"

                    ? createDocument()

                    : previousDocument;
            }
        };


        return {

            model,

            calls,

            getStoredBlueprint() {

                return storedBlueprint
                    ? structuredClone(storedBlueprint)
                    : null;
            }
        };
    };


    // ==========================================
    // TEST HARNESS
    // ==========================================

    const createArchitecturalResult = (overrides = {}) => ({
        isSuccessful: true,
        status: "architectural_blueprint_ready",
        schemaVersion: "1.0",
        isRenderable: true,
        isReadyForBlueprint: true,
        isStructurallyVerified: false,
        isBuildingCodeVerified: false,
        errors: [],
        warnings: [],
        blueprint: {
            unit: "ft",
            floors: []
        },
        summary: null,
        ...overrides
    });



    const createHarness = ({

        blueprint = createBlueprintFixture(),

        result = createSuccessfulResult(),

        generateImplementation,

        architecturalResult = createArchitecturalResult(),

        generateArchitectureImplementation,

        initialCredits = 25

    } = {}) => {

        const database = createMockModel(blueprint);

        const generationCalls = [];

        const architecturalCalls = [];

        const creditCalls = {

            reserve: [],

            finalize: [],

            refund: []

        };

        let creditBalance = initialCredits;


        // ======================================
        // MOCK CREDIT ERROR
        // ======================================

        const createCreditError = (message, statusCode) => {

            const error = new Error(message);

            error.statusCode = statusCode;

            return error;

        };


        // ======================================
        // MOCK CREDIT RESERVATION
        // ======================================

        const reserveCredits = async ({

            blueprintId,

            userId,

            model

        }) => {

            creditCalls.reserve.push({

                blueprintId,

                userId

            });

            if (creditBalance < 3) {

                throw createCreditError(
                    "Insufficient blueprint credits.",
                    402
                );

            }

            const lockedBlueprint =
                await model.findOneAndUpdate(

                    {

                        _id: blueprintId,

                        user: userId,

                        status: {
                            $in: ["draft", "failed"]
                        },

                        creditStatus: {
                            $in: ["none", "refunded"]
                        }

                    },

                    {

                        $set: {

                            status: "generating",

                            creditStatus: "reserved",

                            creditsCharged: 0,

                            creditReservedAt: new Date(),

                            is3DUnlocked: false,

                            generatedLayout: null,

                            validationReport: null,

                            qualityReport: null,

                            optimizationReport: null,

                            architecturalReport: null,

                            generationMetadata: null,

                            generationAttempts: [],

                            errorMessage: null

                        }

                    },

                    {

                        returnDocument: "after",

                        runValidators: true

                    }

                );

            if (!lockedBlueprint) {

                throw createCreditError(
                    "Unable to reserve blueprint credits.",
                    409
                );

            }

            creditBalance -= 3;

            return lockedBlueprint;

        };


        // ======================================
        // MOCK CREDIT FINALIZATION
        // ======================================

        const finalizeCredits = async ({

            blueprintId,

            userId,

            creditReservedAt,

            persistenceData,

            model

        }) => {

            creditCalls.finalize.push({

                blueprintId,

                userId,

                creditReservedAt

            });

            const completedBlueprint =
                await model.findOneAndUpdate(

                    {

                        _id: blueprintId,

                        user: userId,

                        status: "generating",

                        creditStatus: "reserved",

                        creditReservedAt

                    },

                    {

                        $set: {

                            ...persistenceData,

                            status: "completed",

                            creditStatus: "charged",

                            creditsCharged: 3,

                            creditReservedAt: null,

                            is3DUnlocked: false

                        }

                    },

                    {

                        returnDocument: "after",

                        runValidators: true

                    }

                );

            if (!completedBlueprint) {

                throw createCreditError(
                    "Unable to finalize blueprint credits.",
                    409
                );

            }

            return completedBlueprint;

        };


        // ======================================
        // MOCK CREDIT REFUND
        // ======================================

        const refundCredits = async ({

            blueprintId,

            userId,

            creditReservedAt,

            persistenceData = {},

            model

        }) => {

            creditCalls.refund.push({

                blueprintId,

                userId,

                creditReservedAt

            });

            const refundedBlueprint =
                await model.findOneAndUpdate(

                    {

                        _id: blueprintId,

                        user: userId,

                        status: "generating",

                        creditStatus: "reserved",

                        creditReservedAt

                    },

                    {

                        $set: {

                            ...persistenceData,

                            status: "failed",

                            creditStatus: "refunded",

                            creditsCharged: 0,

                            creditReservedAt: null,

                            is3DUnlocked: false

                        }

                    },

                    {

                        returnDocument: "after",

                        runValidators: true

                    }

                );

            if (!refundedBlueprint) {

                throw createCreditError(
                    "Unable to refund blueprint credits.",
                    409
                );

            }

            creditBalance += 3;

            return refundedBlueprint;

        };


        // ======================================
        // MOCK AI GENERATION
        // ======================================

        const generate = async (input, options) => {

            generationCalls.push({

                input: structuredClone(input),

                options: structuredClone(options)

            });

            if (generateImplementation) {

                return generateImplementation(
                    input,
                    options
                );

            }

            return structuredClone(result);

        };


        // ======================================
        // MOCK ARCHITECTURAL PROCESSING
        // ======================================

        const generateArchitecture = async input => {

            architecturalCalls.push(
                structuredClone(input)
            );

            if (generateArchitectureImplementation) {

                return generateArchitectureImplementation(
                    input
                );

            }

            return structuredClone(architecturalResult);

        };


        // ======================================
        // INITIALIZE TEST CONTROLLER
        // ======================================

        const handlers = createGenerationHandlers({

            model: database.model,

            userModel: {},

            generate,

            generateArchitecture,

            reserveCredits,

            finalizeCredits,

            refundCredits

        });


        return {

            ...handlers,

            ...database,

            generationCalls,

            architecturalCalls,

            creditCalls,

            getCreditBalance() {

                return creditBalance;

            }

        };

    };


    // ==========================================
    // GENERATION AUTHENTICATION TESTS
    // ==========================================

    test(
        "1. Rejects unauthenticated generation requests",
        async () => {

            const harness = createHarness();

            const req = createRequest({
                userId: null
            });

            const res = createResponse();

            await harness.generateBlueprint(req, res);

            assert.equal(res.statusCode, 401);

            assert.equal(
                harness.calls.findOne.length,
                0
            );

            assert.equal(
                harness.generationCalls.length,
                0
            );
        }
    );


    test(
        "2. Rejects invalid blueprint IDs",
        async () => {

            const harness = createHarness();

            const req = createRequest({
                blueprintId: "invalid-id"
            });

            const res = createResponse();

            await harness.generateBlueprint(req, res);

            assert.equal(res.statusCode, 400);

            assert.equal(
                harness.calls.findOne.length,
                0
            );

            assert.equal(
                harness.generationCalls.length,
                0
            );
        }
    );


    test(
        "3. Rejects nonexistent blueprints",
        async () => {

            const harness = createHarness({
                blueprint: null
            });

            const res = createResponse();

            await harness.generateBlueprint(
                createRequest(),
                res
            );

            assert.equal(res.statusCode, 404);

            assert.equal(
                harness.generationCalls.length,
                0
            );
        }
    );


    test(
        "4. Rejects generation for another user's blueprint",
        async () => {

            const harness = createHarness();

            const req = createRequest({
                userId: OTHER_USER_ID
            });

            const res = createResponse();

            await harness.generateBlueprint(req, res);

            assert.equal(res.statusCode, 404);

            assert.equal(
                harness.generationCalls.length,
                0
            );

            assert.equal(
                harness.getStoredBlueprint().status,
                "draft"
            );
        }
    );


    // ==========================================
    // COMPLETED BLUEPRINT PROTECTION
    // ==========================================

    test(
        "5. Reuses a completed valid blueprint",
        async () => {

            const result = createSuccessfulResult();

            const harness = createHarness({

                blueprint: createBlueprintFixture({

                    status: "completed",

                    generatedLayout:
                        result.generatedLayout,

                    validationReport:
                        result.validationReport,

                    architecturalReport:
                        createArchitecturalResult()
                })
            });

            const res = createResponse();

            await harness.generateBlueprint(
                createRequest(),
                res
            );

            assert.equal(res.statusCode, 200);

            assert.equal(
                res.body.reusedExistingLayout,
                true
            );

            assert.equal(
                harness.generationCalls.length,
                0
            );

            assert.equal(
                harness.calls.findOneAndUpdate.length,
                0
            );
        }
    );


    test(
        "6. Rejects inconsistent completed blueprint data",
        async () => {

            const harness = createHarness({

                blueprint: createBlueprintFixture({

                    status: "completed",

                    generatedLayout: null,

                    validationReport: null
                })
            });

            const res = createResponse();

            await harness.generateBlueprint(
                createRequest(),
                res
            );

            assert.equal(res.statusCode, 409);

            assert.equal(
                harness.generationCalls.length,
                0
            );
        }
    );


    // ==========================================
    // GENERATION STATUS PROTECTION
    // ==========================================

    for (
        const [index, status]
        of ["queued", "generating", "validating"].entries()
    ) {

        test(
            `${7 + index}. Rejects generation while status is ${status}`,
            async () => {

                const harness = createHarness({

                    blueprint: createBlueprintFixture({
                        status
                    })
                });

                const res = createResponse();

                await harness.generateBlueprint(
                    createRequest(),
                    res
                );

                assert.equal(res.statusCode, 409);

                assert.equal(
                    harness.generationCalls.length,
                    0
                );

                assert.equal(
                    harness.calls.findOneAndUpdate.length,
                    0
                );
            }
        );
    }


    // ==========================================
    // PREREQUISITE VALIDATION
    // ==========================================

    test(
        "10. Rejects missing buildable geometry",
        async () => {

            const harness = createHarness({

                blueprint: createBlueprintFixture({
                    geometry: null
                })
            });

            const res = createResponse();

            await harness.generateBlueprint(
                createRequest(),
                res
            );

            assert.equal(res.statusCode, 422);

            assert.equal(
                harness.generationCalls.length,
                0
            );
        }
    );


    test(
        "11. Rejects infeasible requirements",
        async () => {

            const harness = createHarness({

                blueprint: createBlueprintFixture({

                    feasibilityReport: {

                        isValid: true,

                        isFeasible: false
                    }
                })
            });

            const res = createResponse();

            await harness.generateBlueprint(
                createRequest(),
                res
            );

            assert.equal(res.statusCode, 422);

            assert.equal(
                harness.generationCalls.length,
                0
            );
        }
    );


    test(
        "12. Rejects missing feasibility report",
        async () => {

            const harness = createHarness({

                blueprint: createBlueprintFixture({
                    feasibilityReport: null
                })
            });

            const res = createResponse();

            await harness.generateBlueprint(
                createRequest(),
                res
            );

            assert.equal(res.statusCode, 422);

            assert.equal(
                harness.generationCalls.length,
                0
            );
        }
    );


    test(
        "13. Allows valid feasibility with an uncertain result",
        async () => {

            const harness = createHarness({

                blueprint: createBlueprintFixture({

                    feasibilityReport: {

                        isValid: true,

                        isFeasible: null,

                        status: "warning"
                    }
                })
            });

            const res = createResponse();

            await harness.generateBlueprint(
                createRequest(),
                res
            );

            assert.equal(res.statusCode, 200);

            assert.equal(
                harness.generationCalls.length,
                1
            );
        }
    );


    // ==========================================
    // SUCCESSFUL GENERATION
    // ==========================================

    test(
        "14. Successfully generates and completes a blueprint",
        async () => {

            const harness = createHarness();

            const res = createResponse();

            await harness.generateBlueprint(
                createRequest(),
                res
            );

            assert.equal(res.statusCode, 200);

            assert.equal(
                res.body.reusedExistingLayout,
                false
            );

            assert.equal(
                harness.getStoredBlueprint().status,
                "completed"
            );

            assert.equal(
                harness.generationCalls.length,
                1
            );
        }
    );


    test(
        "15. Persists all generation reports and metadata",
        async () => {

            const result = createSuccessfulResult();

            const harness = createHarness({
                result
            });

            const res = createResponse();

            await harness.generateBlueprint(
                createRequest(),
                res
            );

            const stored =
                harness.getStoredBlueprint();

            assert.equal(res.statusCode, 200);

            assert.deepEqual(
                stored.generatedLayout,
                result.generatedLayout
            );

            assert.deepEqual(
                stored.validationReport,
                result.validationReport
            );

            assert.deepEqual(
                stored.qualityReport,
                result.qualityReport
            );

            assert.deepEqual(
                stored.optimizationReport,
                result.optimizationReport
            );

            assert.deepEqual(
                stored.generationMetadata,
                result.metadata
            );

            assert.deepEqual(
                stored.generationAttempts,
                result.attempts
            );

            assert.equal(
                stored.errorMessage,
                null
            );
        }
    );


    test(
        "16. Uses server-controlled AI request limits",
        async () => {

            const harness = createHarness();

            const req = createRequest({

                body: {

                    maxAttempts: 100,

                    maxNetworkRetries: 100,

                    optimization: {
                        maxOptimizationAttempts: 100
                    }
                }
            });

            const res = createResponse();

            await harness.generateBlueprint(req, res);

            assert.equal(res.statusCode, 200);

            const options =
                harness.generationCalls[0].options;

            assert.equal(options.maxAttempts, 2);

            assert.equal(options.maxNetworkRetries, 0);

            assert.equal(
                options.optimization.enabled,
                true
            );

            assert.equal(
                options.optimization.maxOptimizationAttempts,
                1
            );

            assert.equal(
                options.optimization.minimumQualityScoreImprovement,
                2
            );

            assert.equal(
                options.optimization.minimumCirculationImprovement,
                2
            );

            assert.equal(
                options.optimization.severeCirculationPercentage,
                20
            );
        }
    );


    test(
        "17. Acquires the generation lock before calling AI",
        async () => {

            let harness;

            harness = createHarness({

                generateImplementation: async () => {

                    assert.equal(
                        harness.getStoredBlueprint().status,
                        "generating"
                    );

                    return createSuccessfulResult();
                }
            });

            const res = createResponse();

            await harness.generateBlueprint(
                createRequest(),
                res
            );

            const lock =
                harness.calls.findOneAndUpdate[0];

            assert.equal(res.statusCode, 200);

            assert.equal(
                lock.filter._id,
                BLUEPRINT_ID
            );

            assert.equal(
                lock.filter.user,
                USER_ID
            );

            assert.deepEqual(
                lock.filter.status.$in,
                ["draft", "failed"]
            );

            assert.equal(
                lock.update.$set.status,
                "generating"
            );

            assert.equal(
                lock.options.runValidators,
                true
            );
        }
    );


    // ==========================================
    // OPTIMIZATION FALLBACK
    // ==========================================

    test(
        "18. Preserves the valid original after rejected optimization",
        async () => {

            const result = createSuccessfulResult({

                optimizationReport: {

                    enabled: true,

                    attempted: true,

                    attemptsUsed: 1,

                    status: "rejected",

                    selectedCandidate: "original"
                }
            });

            const harness = createHarness({
                result
            });

            const res = createResponse();

            await harness.generateBlueprint(
                createRequest(),
                res
            );

            const stored =
                harness.getStoredBlueprint();

            assert.equal(res.statusCode, 200);

            assert.equal(stored.status, "completed");

            assert.equal(
                stored.optimizationReport.status,
                "rejected"
            );

            assert.deepEqual(
                stored.generatedLayout,
                result.generatedLayout
            );
        }
    );


    test(
        "19. Completes generation when optimization fails but original is valid",
        async () => {

            const result = createSuccessfulResult({

                optimizationReport: {

                    enabled: true,

                    attempted: true,

                    attemptsUsed: 1,

                    status: "failed",

                    selectedCandidate: "original",

                    failure: {
                        message: "Mock optimization failure"
                    }
                }
            });

            const harness = createHarness({
                result
            });

            const res = createResponse();

            await harness.generateBlueprint(
                createRequest(),
                res
            );

            assert.equal(res.statusCode, 200);

            assert.equal(
                harness.getStoredBlueprint().status,
                "completed"
            );

            assert.equal(
                harness.getStoredBlueprint()
                    .optimizationReport.status,
                "failed"
            );
        }
    );


    // ==========================================
    // PROVIDER AND VALIDATION FAILURES
    // ==========================================

    test(
        "20. Handles retryable Gemini failure with HTTP 503",
        async () => {

            const harness = createHarness({

                result: createFailedResult()
            });

            const res = createResponse();

            await harness.generateBlueprint(
                createRequest(),
                res
            );

            const stored =
                harness.getStoredBlueprint();

            assert.equal(res.statusCode, 503);

            assert.equal(res.body.retryable, true);

            assert.equal(stored.status, "failed");

            assert.equal(stored.generatedLayout, null);

            assert.ok(stored.errorMessage);

            assert.equal(
                harness.generationCalls.length,
                1
            );
        }
    );


    test(
        "21. Handles non-retryable provider failure with HTTP 502",
        async () => {

            const harness = createHarness({

                result: createFailedResult({

                    failure: {

                        message: "Mock authentication failure",

                        retryable: false
                    }
                })
            });

            const res = createResponse();

            await harness.generateBlueprint(
                createRequest(),
                res
            );

            assert.equal(res.statusCode, 502);

            assert.equal(res.body.retryable, false);

            assert.equal(
                harness.getStoredBlueprint().status,
                "failed"
            );
        }
    );


    test(
        "22. Never saves an invalid layout as completed",
        async () => {

            const result = createSuccessfulResult({

                validationReport: {

                    isValid: false,

                    status: "invalid",

                    errors: ["Mock overlapping rooms"],

                    warnings: []
                }
            });

            const harness = createHarness({
                result
            });

            const res = createResponse();

            await harness.generateBlueprint(
                createRequest(),
                res
            );

            const stored =
                harness.getStoredBlueprint();

            assert.equal(res.statusCode, 422);

            assert.equal(stored.status, "failed");

            assert.equal(stored.generatedLayout, null);

            assert.equal(
                stored.validationReport.isValid,
                false
            );
        }
    );


    test(
        "23. Preserves failure diagnostics",
        async () => {

            const result = createFailedResult();

            const harness = createHarness({
                result
            });

            const res = createResponse();

            await harness.generateBlueprint(
                createRequest(),
                res
            );

            const stored =
                harness.getStoredBlueprint();

            assert.equal(res.statusCode, 503);

            assert.deepEqual(
                stored.generationMetadata,
                result.metadata
            );

            assert.deepEqual(
                stored.generationAttempts,
                result.attempts
            );

            assert.deepEqual(
                stored.optimizationReport,
                result.optimizationReport
            );
        }
    );


    test(
        "24. Releases the generation lock after unexpected AI exception",
        async () => {

            const harness = createHarness({

                generateImplementation: async () => {

                    throw new Error(
                        "Mock unexpected generation error"
                    );
                }
            });

            const res = createResponse();

            await harness.generateBlueprint(
                createRequest(),
                res
            );

            const stored =
                harness.getStoredBlueprint();

            assert.equal(res.statusCode, 500);

            assert.equal(stored.status, "failed");

            assert.equal(stored.generatedLayout, null);

            assert.ok(stored.errorMessage);
        }
    );


    test(
        "25. Allows retrying a failed blueprint",
        async () => {

            const harness = createHarness({

                blueprint: createBlueprintFixture({

                    status: "failed",

                    errorMessage: "Previous failure",

                    generationAttempts: [
                        { status: "generation_failed" }
                    ]
                })
            });

            const res = createResponse();

            await harness.generateBlueprint(
                createRequest(),
                res
            );

            const stored =
                harness.getStoredBlueprint();

            assert.equal(res.statusCode, 200);

            assert.equal(stored.status, "completed");

            assert.equal(stored.errorMessage, null);

            assert.equal(
                harness.generationCalls.length,
                1
            );

            assert.deepEqual(
                harness.calls.findOneAndUpdate[0]
                    .update.$set.generationAttempts,
                []
            );
        }
    );


    // ==========================================
    // CONCURRENCY PROTECTION
    // ==========================================

    test(
        "26. Prevents two simultaneous generation requests",
        async () => {

            let releaseGeneration;

            let signalStarted;

            const generationGate = new Promise(
                resolve => {
                    releaseGeneration = resolve;
                }
            );

            const generationStarted = new Promise(
                resolve => {
                    signalStarted = resolve;
                }
            );


            const harness = createHarness({

                generateImplementation: async () => {

                    signalStarted();

                    await generationGate;

                    return createSuccessfulResult();
                }
            });


            const firstResponse = createResponse();

            const secondResponse = createResponse();


            const firstRequest =
                harness.generateBlueprint(

                    createRequest(),

                    firstResponse
                );


            try {

                await generationStarted;

                await harness.generateBlueprint(

                    createRequest(),

                    secondResponse
                );

                assert.equal(
                    secondResponse.statusCode,
                    409
                );

                assert.equal(
                    harness.generationCalls.length,
                    1
                );

            } finally {

                releaseGeneration();

                await firstRequest;
            }


            assert.equal(
                firstResponse.statusCode,
                200
            );

            assert.equal(
                harness.getStoredBlueprint().status,
                "completed"
            );
        }
    );


    test(
        "27. Atomic lock rejects requests that both initially read draft status",
        async () => {

            const harness = createHarness();

            const originalFindOne =
                harness.model.findOne;

            let reads = 0;

            let releaseReads;

            const readBarrier = new Promise(
                resolve => {
                    releaseReads = resolve;
                }
            );


            harness.model.findOne = async filter => {

                const snapshot =
                    await originalFindOne(filter);

                reads++;

                if (reads === 2) {

                    releaseReads();
                }

                await readBarrier;

                return snapshot;
            };


            const firstResponse = createResponse();

            const secondResponse = createResponse();


            await Promise.all([

                harness.generateBlueprint(
                    createRequest(),
                    firstResponse
                ),

                harness.generateBlueprint(
                    createRequest(),
                    secondResponse
                )
            ]);


            const statuses = [

                firstResponse.statusCode,

                secondResponse.statusCode

            ].sort((a, b) => a - b);


            assert.deepEqual(statuses, [200, 409]);

            assert.equal(
                harness.generationCalls.length,
                1
            );

            assert.equal(
                harness.getStoredBlueprint().status,
                "completed"
            );
        }
    );


    // ==========================================
    // RETRIEVAL TESTS
    // ==========================================

    test(
        "28. Retrieves an owned blueprint without AI generation",
        async () => {

            const harness = createHarness();

            const res = createResponse();

            await harness.getBlueprint(
                createRequest(),
                res
            );

            assert.equal(res.statusCode, 200);

            assert.equal(
                res.body.blueprint._id,
                BLUEPRINT_ID
            );

            assert.equal(
                harness.generationCalls.length,
                0
            );

            assert.equal(
                harness.calls.findOneAndUpdate.length,
                0
            );
        }
    );


    test(
        "29. Rejects unauthenticated retrieval",
        async () => {

            const harness = createHarness();

            const res = createResponse();

            await harness.getBlueprint(

                createRequest({
                    userId: null
                }),

                res
            );

            assert.equal(res.statusCode, 401);

            assert.equal(
                harness.calls.findOne.length,
                0
            );
        }
    );


    test(
        "30. Rejects retrieval with invalid blueprint ID",
        async () => {

            const harness = createHarness();

            const res = createResponse();

            await harness.getBlueprint(

                createRequest({
                    blueprintId: "invalid-id"
                }),

                res
            );

            assert.equal(res.statusCode, 400);

            assert.equal(
                harness.calls.findOne.length,
                0
            );
        }
    );


    test(
        "31. Prevents retrieval of another user's blueprint",
        async () => {

            const harness = createHarness();

            const res = createResponse();

            await harness.getBlueprint(

                createRequest({
                    userId: OTHER_USER_ID
                }),

                res
            );

            assert.equal(res.statusCode, 404);

            assert.equal(
                harness.generationCalls.length,
                0
            );
        }
    );


    test(
        "32. Returns 404 for nonexistent blueprint retrieval",
        async () => {

            const harness = createHarness({
                blueprint: null
            });

            const res = createResponse();

            await harness.getBlueprint(
                createRequest(),
                res
            );

            assert.equal(res.statusCode, 404);
        }
    );


    test(
        "33. Handles unexpected database retrieval failure",
        async () => {

            const harness = createHarness();

            harness.model.findOne = async () => {

                throw new Error(
                    "Mock database failure"
                );
            };

            const res = createResponse();

            await harness.getBlueprint(
                createRequest(),
                res
            );

            assert.equal(res.statusCode, 500);

            assert.equal(
                harness.generationCalls.length,
                0
            );
        }
    );


    // ==========================================
    // PERSISTENCE FAILURE TESTS
    // ==========================================

    test(
        "34. Releases generation lock when final persistence fails",
        async () => {

            const harness = createHarness();

            const originalUpdate =
                harness.model.findOneAndUpdate;

            let updateCount = 0;


            harness.model.findOneAndUpdate =
                async (...args) => {

                    updateCount++;

                    if (updateCount === 2) {

                        throw new Error(
                            "Mock final persistence failure"
                        );
                    }

                    return originalUpdate(...args);
                };


            const res = createResponse();

            await harness.generateBlueprint(
                createRequest(),
                res
            );

            const stored =
                harness.getStoredBlueprint();

            assert.equal(res.statusCode, 500);

            assert.equal(stored.status, "failed");

            // Preserve usable geometry after finalization failure.

            assert.ok(stored.generatedLayout);

            assert.equal(
                stored.validationReport?.isValid,
                true
            );

            assert.ok(stored.architecturalReport);

            assert.equal(
                stored.architecturalReport.isReadyForBlueprint,
                true
            );

            assert.equal(
                stored.creditStatus,
                "refunded"
            );

            assert.equal(
                stored.creditsCharged,
                0
            );

            assert.equal(
                stored.is3DUnlocked,
                false
            );

            assert.ok(stored.generationMetadata);

            assert.equal(updateCount, 3);
        }
    );


    test(
        "35. Reuses the saved layout on subsequent generation requests",
        async () => {

            const harness = createHarness();

            const firstResponse = createResponse();

            const secondResponse = createResponse();


            await harness.generateBlueprint(

                createRequest(),

                firstResponse
            );


            await harness.generateBlueprint(

                createRequest(),

                secondResponse
            );


            assert.equal(firstResponse.statusCode, 200);

            assert.equal(secondResponse.statusCode, 200);

            assert.equal(
                firstResponse.body.reusedExistingLayout,
                false
            );

            assert.equal(
                secondResponse.body.reusedExistingLayout,
                true
            );

            assert.equal(
                harness.generationCalls.length,
                1
            );

            assert.deepEqual(

                firstResponse.body.blueprint.generatedLayout,

                secondResponse.body.blueprint.generatedLayout
            );
        }
    );




    // ==========================================
    // ARCHITECTURAL INTEGRATION TESTS
    // ==========================================

    test(
        "36. Persists the architectural report",
        async () => {
            const architecturalResult = createArchitecturalResult();

            const expectedArchitecturalReport = {
                ...architecturalResult,
                recoveryReport: {
                    attempted: false,
                    recovered: false,
                    status: "not_required",
                    correction: null,
                    attempts: []
                }
            };
            const result = createSuccessfulResult();

            const harness = createHarness({
                result,
                architecturalResult
            });

            const res = createResponse();

            await harness.generateBlueprint(createRequest(), res);

            const stored = harness.getStoredBlueprint();

            assert.equal(res.statusCode, 200);
            assert.equal(stored.status, "completed");
            assert.equal(harness.architecturalCalls.length, 1);
            assert.equal(harness.generationCalls.length, 1);

            assert.deepEqual(
                harness.architecturalCalls[0].generatedLayout,
                result.generatedLayout
            );

            assert.deepEqual(
                stored.architecturalReport, expectedArchitecturalReport
            );

            assert.deepEqual(
                res.body.blueprint.architecturalReport, expectedArchitecturalReport
            );
        }
    );


    test(
        "37. Backfills older blueprints without AI generation",
        async () => {
            const result = createSuccessfulResult();
            const architecturalResult = createArchitecturalResult();

            const blueprint = createBlueprintFixture({
                status: "completed",
                generatedLayout: result.generatedLayout,
                validationReport: result.validationReport
            });

            delete blueprint.architecturalReport;

            const harness = createHarness({
                blueprint,
                architecturalResult
            });

            const res = createResponse();

            await harness.generateBlueprint(createRequest(), res);

            const stored = harness.getStoredBlueprint();

            assert.equal(res.statusCode, 200);
            assert.equal(res.body.reusedExistingLayout, true);
            assert.equal(harness.generationCalls.length, 0);
            assert.equal(harness.architecturalCalls.length, 1);
            assert.equal(harness.calls.findOneAndUpdate.length, 1);
            assert.equal(stored.status, "completed");

            assert.deepEqual(
                stored.generatedLayout,
                result.generatedLayout
            );

            assert.deepEqual(
                stored.architecturalReport,
                architecturalResult
            );
        }
    );



    test(
        "38. Preserves valid layout and refunds credits after unexpected architectural exception",

        async () => {

            const result = createSuccessfulResult();

            const harness = createHarness({

                result,

                generateArchitectureImplementation: async () => {

                    throw new Error(
                        "Mock architectural failure"
                    );

                }

            });

            const res = createResponse();

            await harness.generateBlueprint(
                createRequest(),
                res
            );

            const stored = harness.getStoredBlueprint();

            assert.equal(res.statusCode, 500);

            assert.equal(stored.status, "failed");

            assert.equal(stored.creditStatus, "refunded");

            assert.equal(stored.creditsCharged, 0);

            assert.equal(stored.creditReservedAt, null);

            assert.equal(res.body.creditsRefunded, 3);

            assert.equal(harness.getCreditBalance(), 25);

            assert.equal(stored.validationReport.isValid, true);

            assert.equal(
                stored.architecturalReport.isSuccessful,
                false
            );

            assert.equal(
                stored.architecturalReport.isRenderable,
                false
            );

            assert.equal(
                stored.architecturalReport.isReadyForBlueprint,
                false
            );

            assert.equal(harness.generationCalls.length, 1);

            assert.equal(harness.creditCalls.reserve.length, 1);

            assert.equal(harness.creditCalls.finalize.length, 0);

            assert.equal(harness.creditCalls.refund.length, 1);

            assert.deepEqual(
                stored.generatedLayout,
                result.generatedLayout
            );

        }
    );


    test(
        "39. Reuses saved architecture without reprocessing",
        async () => {
            const harness = createHarness();

            const firstResponse = createResponse();
            const secondResponse = createResponse();

            await harness.generateBlueprint(
                createRequest(),
                firstResponse
            );

            const updateCount =
                harness.calls.findOneAndUpdate.length;

            await harness.generateBlueprint(
                createRequest(),
                secondResponse
            );

            assert.equal(firstResponse.statusCode, 200);
            assert.equal(secondResponse.statusCode, 200);
            assert.equal(secondResponse.body.reusedExistingLayout, true);
            assert.equal(harness.generationCalls.length, 1);
            assert.equal(harness.architecturalCalls.length, 1);

            assert.equal(
                harness.calls.findOneAndUpdate.length,
                updateCount
            );

            assert.deepEqual(
                firstResponse.body.blueprint.architecturalReport,
                secondResponse.body.blueprint.architecturalReport
            );
        }
    );


    test(
        "40. Skips architecture for invalid AI layouts",
        async () => {
            const result = createSuccessfulResult({
                validationReport: {
                    isValid: false,
                    status: "invalid",
                    errors: ["Mock invalid layout"],
                    warnings: []
                }
            });

            const harness = createHarness({ result });

            const res = createResponse();

            await harness.generateBlueprint(createRequest(), res);

            const stored = harness.getStoredBlueprint();

            assert.equal(res.statusCode, 422);
            assert.equal(stored.status, "failed");
            assert.equal(stored.architecturalReport, null);
            assert.equal(harness.architecturalCalls.length, 0);
        }
    );



// ==========================================
// BLUEPRINT CREDIT INTEGRATION TESTS
// ==========================================

test(
    "41. Charges exactly three credits for successful generation",
    async () => {

        const harness = createHarness();

        const res = createResponse();

        await harness.generateBlueprint(
            createRequest(),
            res
        );

        const stored = harness.getStoredBlueprint();

        assert.equal(res.statusCode, 200);

        assert.equal(harness.getCreditBalance(), 22);

        assert.equal(stored.creditStatus, "charged");

        assert.equal(stored.creditsCharged, 3);

        assert.equal(stored.creditReservedAt, null);

        assert.equal(stored.is3DUnlocked, false);

        assert.equal(harness.creditCalls.reserve.length, 1);

        assert.equal(harness.creditCalls.finalize.length, 1);

        assert.equal(harness.creditCalls.refund.length, 0);

    }
);


test(
    "42. Rejects insufficient credits before calling AI",
    async () => {

        const harness = createHarness({
            initialCredits: 2
        });

        const res = createResponse();

        await harness.generateBlueprint(
            createRequest(),
            res
        );

        const stored = harness.getStoredBlueprint();

        assert.equal(res.statusCode, 402);

        assert.equal(harness.getCreditBalance(), 2);

        assert.equal(stored.status, "draft");

        assert.equal(stored.creditStatus, "none");

        assert.equal(harness.generationCalls.length, 0);

        assert.equal(harness.architecturalCalls.length, 0);

        assert.equal(harness.creditCalls.finalize.length, 0);

        assert.equal(harness.creditCalls.refund.length, 0);

    }
);


test(
    "43. Reserves credits before AI generation starts",
    async () => {

        let harness;

        harness = createHarness({

            generateImplementation: async () => {

                const stored =
                    harness.getStoredBlueprint();

                assert.equal(
                    harness.getCreditBalance(),
                    22
                );

                assert.equal(
                    stored.creditStatus,
                    "reserved"
                );

                assert.equal(stored.creditsCharged, 0);

                assert.ok(stored.creditReservedAt);

                return createSuccessfulResult();

            }

        });

        const res = createResponse();

        await harness.generateBlueprint(
            createRequest(),
            res
        );

        assert.equal(res.statusCode, 200);

        assert.equal(harness.getCreditBalance(), 22);

    }
);


test(
    "44. Refunds credits after AI provider failure",
    async () => {

        const harness = createHarness({
            result: createFailedResult()
        });

        const res = createResponse();

        await harness.generateBlueprint(
            createRequest(),
            res
        );

        const stored = harness.getStoredBlueprint();

        assert.equal(res.statusCode, 503);

        assert.equal(harness.getCreditBalance(), 25);

        assert.equal(stored.status, "failed");

        assert.equal(stored.creditStatus, "refunded");

        assert.equal(stored.creditsCharged, 0);

        assert.equal(stored.creditReservedAt, null);

        assert.equal(harness.creditCalls.refund.length, 1);

        assert.equal(harness.creditCalls.finalize.length, 0);

    }
);


test(
    "45. Charges three credits for valid layouts requiring architectural review",
    async () => {

        const harness = createHarness({

            architecturalResult:
                createArchitecturalResult({

                    status: "requires_architectural_review",

                    isSuccessful: true,

                    isRenderable: true,

                    isReadyForBlueprint: false

                })

        });

        const res = createResponse();

        await harness.generateBlueprint(
            createRequest(),
            res
        );

        const stored = harness.getStoredBlueprint();

        assert.equal(res.statusCode, 200);

        assert.equal(harness.getCreditBalance(), 22);

        assert.equal(stored.status, "completed");

        assert.equal(stored.creditStatus, "charged");

        assert.equal(stored.creditsCharged, 3);

        assert.equal(harness.creditCalls.finalize.length, 1);

        assert.equal(harness.creditCalls.refund.length, 0);

        assert.equal(harness.creditCalls.reserve.length, 1);

        assert.equal(harness.generationCalls.length, 1);

        assert.equal(res.body.creditsDeducted, 3);

        assert.equal(res.body.reusedExistingLayout, false);

        assert.equal(stored.creditReservedAt, null);

        assert.equal(stored.is3DUnlocked, false);

        assert.equal(stored.errorMessage, null);

        assert.ok(stored.generatedLayout);

        assert.ok(stored.generatedLayout.floors.length > 0);

        assert.equal(stored.validationReport.isValid, true);

        assert.equal(
            stored.architecturalReport.isSuccessful,
            true
        );

        assert.equal(
            stored.architecturalReport.isRenderable,
            true
        );

        assert.equal(
            stored.architecturalReport.isReadyForBlueprint,
            false
        );

        assert.equal(
            stored.architecturalReport.status,
            "requires_architectural_review"
        );

        assert.equal(
            res.body.message,
            "Blueprint generated successfully. Architectural review is required."
        );

    }
);


test(
    "46. Reusing a completed blueprint does not charge again",
    async () => {

        const harness = createHarness();

        const firstResponse = createResponse();

        const secondResponse = createResponse();

        await harness.generateBlueprint(
            createRequest(),
            firstResponse
        );

        await harness.generateBlueprint(
            createRequest(),
            secondResponse
        );

        assert.equal(firstResponse.statusCode, 200);

        assert.equal(secondResponse.statusCode, 200);

        assert.equal(
            secondResponse.body.reusedExistingLayout,
            true
        );

        assert.equal(harness.getCreditBalance(), 22);

        assert.equal(harness.creditCalls.reserve.length, 1);

        assert.equal(harness.creditCalls.finalize.length, 1);

        assert.equal(harness.creditCalls.refund.length, 0);

        assert.equal(harness.generationCalls.length, 1);

    }
);


test(
    "47. Refunds credits after unexpected generation exception",
    async () => {

        const harness = createHarness({

            generateImplementation: async () => {

                throw new Error(
                    "Simulated unexpected AI exception"
                );

            }

        });

        const res = createResponse();

        await harness.generateBlueprint(
            createRequest(),
            res
        );

        const stored = harness.getStoredBlueprint();

        assert.equal(res.statusCode, 500);

        assert.equal(harness.getCreditBalance(), 25);

        assert.equal(stored.status, "failed");

        assert.equal(stored.creditStatus, "refunded");

        assert.equal(stored.creditsCharged, 0);

        assert.equal(harness.creditCalls.refund.length, 1);

        assert.equal(harness.creditCalls.finalize.length, 0);

    }
);


test(
    "48. Retrieving a blueprint never consumes credits",
    async () => {

        const harness = createHarness();

        const res = createResponse();

        await harness.getBlueprint(
            createRequest(),
            res
        );

        assert.equal(res.statusCode, 200);

        assert.equal(harness.getCreditBalance(), 25);

        assert.equal(harness.creditCalls.reserve.length, 0);

        assert.equal(harness.creditCalls.finalize.length, 0);

        assert.equal(harness.creditCalls.refund.length, 0);

        assert.equal(harness.generationCalls.length, 0);

        assert.equal(harness.architecturalCalls.length, 0);

    }
);
