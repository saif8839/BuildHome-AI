
import test, {
    before,
    after,
    beforeEach
} from "node:test";

import assert from "node:assert/strict";

import express from "express";
import mongoose from "mongoose";
import dotenv from "dotenv";
import jwt from "jsonwebtoken";
import dns from "node:dns";

import { randomUUID } from "node:crypto";

import Blueprint from "../models/blueprintModel.js";
import User from "../models/userModel.js";

import blueprintRoutes from "../routes/blueprintRoute.js";
import errorHandler from "../middlewares/errorHandler.js";

dotenv.config();

dns.setServers([
    "8.8.8.8",
    "8.8.4.4"
]);


// ==========================================
// TEST CONFIGURATION
// ==========================================

const TEST_DATABASE_NAME =
    `buildhome_test_${randomUUID()
        .replace(/-/g, "")
        .slice(0, 20)}`;

const TEST_JWT_SECRET =
    randomUUID() + randomUUID();

const ORIGINAL_JWT_SECRET =
    process.env.JWT_SECRET;

const USER_ID =
    new mongoose.Types.ObjectId();

const OTHER_USER_ID =
    new mongoose.Types.ObjectId();

let server = null;

let baseURL = null;

let isolationVerified = false;


// ==========================================
// DATABASE ISOLATION GUARD
// ==========================================

const verifyIsolation = () => {

    assert.equal(
        mongoose.connection.readyState,
        1
    );

    assert.equal(
        mongoose.connection.name,
        TEST_DATABASE_NAME
    );

    assert.equal(
        mongoose.connection.db.databaseName,
        TEST_DATABASE_NAME
    );

    assert.match(
        mongoose.connection.name,
        /^buildhome_test_[a-f0-9]{20}$/
    );

    assert.strictEqual(
        Blueprint.db,
        mongoose.connection
    );

    assert.strictEqual(
        User.db,
        mongoose.connection
    );

};


// ==========================================
// TEST SERVER AND DATABASE SETUP
// ==========================================

before(async () => {

    assert.ok(
        process.env.MONGO_URI,
        "MONGO_URI is required."
    );

    assert.equal(
        mongoose.connection.readyState,
        0,
        "Default connection must be disconnected."
    );

    process.env.JWT_SECRET =
        TEST_JWT_SECRET;

    await mongoose.connect(
        process.env.MONGO_URI,
        {
            dbName: TEST_DATABASE_NAME,

            serverSelectionTimeoutMS: 15000,

            connectTimeoutMS: 15000,

            autoIndex: false,

            autoCreate: false
        }
    );

    verifyIsolation();

    isolationVerified = true;

    await User.createCollection();

    await Blueprint.createCollection();

    await User.createIndexes();

    await Blueprint.createIndexes();

    console.log(
        "Isolated HTTP test database:",
        TEST_DATABASE_NAME
    );

    const app = express();

    app.use(express.json());

    app.use(
        express.urlencoded({
            extended: true
        })
    );

    // Use the actual production router.

    app.use(
        "/api/blueprint",
        blueprintRoutes
    );

    // Use the actual production error handler.

    app.use(errorHandler);

    await new Promise((resolve, reject) => {

        server = app.listen(
            0,
            "127.0.0.1",
            resolve
        );

        server.once(
            "error",
            reject
        );

    });

    const address = server.address();

    baseURL =
        `http://127.0.0.1:${address.port}`;

    console.log(
        "HTTP test server:",
        baseURL
    );

});


// ==========================================
// RESET TEST DATABASE
// ==========================================

beforeEach(async () => {

    verifyIsolation();

    await Blueprint.deleteMany({});

    await User.deleteMany({});

    await User.create([
        {
            _id: USER_ID,

            name: "HTTP Test User",

            email: "http-test@example.com",

            password: "test-only-password",

            phone: "9000000001",

            role: "user",

            isActive: true,

            credits: 22
        },
        {
            _id: OTHER_USER_ID,

            name: "Other HTTP Test User",

            email: "other-http-test@example.com",

            password: "test-only-password",

            phone: "9000000002",

            role: "user",

            isActive: true,

            credits: 25
        }
    ]);

});


// ==========================================
// CLEANUP
// ==========================================

after(async () => {

    try {

        if (server) {

            await new Promise(
                (resolve, reject) => {

                    server.close(error => {

                        if (error) {

                            reject(error);

                        } else {

                            resolve();

                        }

                    });

                    server.closeAllConnections();

                }
            );

            console.log(
                "HTTP test server closed."
            );

        }

    } finally {

        try {

            if (isolationVerified) {

                verifyIsolation();

                await mongoose.connection
                    .dropDatabase();

                console.log(
                    "Temporary HTTP test database removed."
                );

            }

        } finally {

            try {

                await mongoose.disconnect();

                console.log(
                    "HTTP test database connection closed."
                );

            } finally {

                if (
                    ORIGINAL_JWT_SECRET === undefined
                ) {

                    delete process.env.JWT_SECRET;

                } else {

                    process.env.JWT_SECRET =
                        ORIGINAL_JWT_SECRET;

                }

            }

        }

    }

});


// ==========================================
// JWT TOKEN HELPER
// ==========================================

const createToken = (

    userId = USER_ID,

    expiresIn = "1h"

) => {

    return jwt.sign(

        {
            id: String(userId)
        },

        TEST_JWT_SECRET,

        {
            expiresIn
        }

    );

};


// ==========================================
// COMPLETED BLUEPRINT FIXTURE
// ==========================================

const createCompletedBlueprint = async (
    overrides = {}
) => {

    verifyIsolation();

    const bedroomBoundary = [

        { x: 5, y: 7 },

        { x: 19, y: 7 },

        { x: 19, y: 19 },

        { x: 5, y: 19 }

    ];

    return Blueprint.create({

        user: USER_ID,

        title: "HTTP Integration Blueprint",

        buildingType: "residential",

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

        setbacks: [

            { edgeIndex: 0, distance: 5 },

            { edgeIndex: 1, distance: 3 },

            { edgeIndex: 2, distance: 3 },

            { edgeIndex: 3, distance: 3 }

        ],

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

            totalOccupancy: 2,

            spaces: [
                {
                    spaceType: "bedroom",

                    quantity: 1,

                    minimumArea: 120,

                    preferredFloor: 0
                }
            ]

        },

        status: "completed",

        creditStatus: "charged",

        creditsCharged: 3,

        creditReservedAt: null,

        is3DUnlocked: false,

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

                            boundary: bedroomBoundary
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

        architecturalReport: {

            isSuccessful: true,

            isRenderable: true,

            isReadyForBlueprint: true,

            status: "architectural_blueprint_ready",

            schemaVersion: "1.0",

            errors: [],

            warnings: [],

            blueprint: {

                unit: "ft",

                floors: [
                    {
                        floorIndex: 0,

                        floorHeight: 10,

                        spaces: [
                            {
                                id: "bedroom-1",

                                spaceType: "bedroom",

                                boundary: bedroomBoundary
                            }
                        ],

                        walls: [],

                        openings: []

                    }
                ]

            }

        },

        ...overrides

    });

};


// ==========================================
// HTTP REQUEST HELPER
// ==========================================

const requestUnlock = async (

    blueprintId,

    token,

    body = {}

) => {

    const headers = {

        "Content-Type": "application/json"

    };

    if (token !== undefined) {

        headers.Authorization =
            `Bearer ${token}`;

    }

    const response = await fetch(

        `${baseURL}/api/blueprint/${blueprintId}/unlock-3d`,

        {
            method: "POST",

            headers,

            body: JSON.stringify(body),

            signal: AbortSignal.timeout(30000)
        }

    );

    return {

        statusCode: response.status,

        body: await response.json()

    };

};


// ==========================================
// DATABASE HELPERS
// ==========================================

const getBalance = async (
    userId = USER_ID
) => {

    verifyIsolation();

    const user = await User.findById(
        userId
    );

    assert.ok(user);

    return user.credits;

};


const setBalance = async credits => {

    verifyIsolation();

    const result = await User.updateOne(

        {
            _id: USER_ID
        },

        {
            $set: {
                credits
            }
        }

    );

    assert.equal(
        result.matchedCount,
        1
    );

};


const getStoredBlueprint = async id => {

    verifyIsolation();

    const blueprint = await Blueprint
        .findById(id)
        .lean();

    assert.ok(blueprint);

    return blueprint;

};


const assertStillLocked = async (

    blueprintId,

    expectedBalance = 22

) => {

    const stored =
        await getStoredBlueprint(
            blueprintId
        );

    assert.equal(
        stored.is3DUnlocked,
        false
    );

    assert.equal(
        stored.creditsCharged,
        3
    );

    assert.equal(
        stored.creditStatus,
        "charged"
    );

    assert.equal(
        await getBalance(),
        expectedBalance
    );

};


// ==========================================
// TEST 1 — MISSING AUTHENTICATION
// ==========================================

test(
    "1. Rejects HTTP requests without an authentication token",

    async () => {

        const blueprint =
            await createCompletedBlueprint();

        const response = await requestUnlock(
            blueprint._id
        );

        assert.equal(
            response.statusCode,
            401
        );

        assert.equal(
            response.body.message,
            "Unauthorized Access"
        );

        await assertStillLocked(
            blueprint._id
        );

    }
);


// ==========================================
// TEST 2 — INVALID JWT
// ==========================================

test(
    "2. Rejects invalid JWT signatures",

    async () => {

        const blueprint =
            await createCompletedBlueprint();

        const invalidToken = jwt.sign(

            {
                id: String(USER_ID)
            },

            "incorrect-test-signing-secret",

            {
                expiresIn: "1h"
            }

        );

        const response = await requestUnlock(

            blueprint._id,

            invalidToken

        );

        assert.equal(
            response.statusCode,
            401
        );

        assert.equal(
            response.body.message,
            "Unauthorized Access"
        );

        await assertStillLocked(
            blueprint._id
        );

    }
);


// ==========================================
// TEST 3 — EXPIRED JWT
// ==========================================

test(
    "3. Rejects expired JWT tokens",

    async () => {

        const blueprint =
            await createCompletedBlueprint();

        const expiredToken = createToken(
            USER_ID,
            -60
        );

        const response = await requestUnlock(

            blueprint._id,

            expiredToken

        );

        assert.equal(
            response.statusCode,
            401
        );

        assert.equal(
            response.body.message,
            "Unauthorized Access"
        );

        await assertStillLocked(
            blueprint._id
        );

    }
);


// ==========================================
// TEST 4 — SUCCESSFUL HTTP UNLOCK
// ==========================================

test(
    "4. Authenticated HTTP unlock deducts exactly two credits",

    async () => {

        const blueprint =
            await createCompletedBlueprint();

        const beforeUnlock =
            await getStoredBlueprint(
                blueprint._id
            );

        const response = await requestUnlock(

            blueprint._id,

            createToken(),

            {
                creditsDeducted: 0,

                creditsCharged: 0,

                userId: String(OTHER_USER_ID)
            }

        );

        assert.equal(
            response.statusCode,
            200,
            JSON.stringify(response.body)
        );

        assert.equal(
            response.body.is3DUnlocked,
            true
        );

        assert.equal(
            response.body.alreadyUnlocked,
            false
        );

        assert.equal(
            response.body.creditsDeducted,
            2
        );

        assert.equal(
            response.body.creditsCharged,
            5
        );

        assert.equal(
            response.body.remainingCredits,
            20
        );

        assert.equal(
            await getBalance(),
            20
        );

        assert.equal(
            await getBalance(OTHER_USER_ID),
            25
        );

        const stored =
            await getStoredBlueprint(
                blueprint._id
            );

        assert.equal(
            stored.is3DUnlocked,
            true
        );

        assert.equal(
            stored.creditsCharged,
            5
        );

        assert.deepEqual(

            stored.generatedLayout,

            beforeUnlock.generatedLayout

        );

        assert.deepEqual(

            stored.architecturalReport,

            beforeUnlock.architecturalReport

        );

    }
);


// ==========================================
// TEST 5 — REPEATED HTTP UNLOCK
// ==========================================

test(
    "5. Repeated authenticated HTTP requests never charge twice",

    async () => {

        await setBalance(2);

        const blueprint =
            await createCompletedBlueprint();

        const token = createToken();

        const first = await requestUnlock(

            blueprint._id,

            token

        );

        assert.equal(
            first.statusCode,
            200
        );

        assert.equal(
            first.body.creditsDeducted,
            2
        );

        assert.equal(
            first.body.alreadyUnlocked,
            false
        );

        assert.equal(
            await getBalance(),
            0
        );

        const second = await requestUnlock(

            blueprint._id,

            token

        );

        assert.equal(
            second.statusCode,
            200
        );

        assert.equal(
            second.body.alreadyUnlocked,
            true
        );

        assert.equal(
            second.body.creditsDeducted,
            0
        );

        assert.equal(
            second.body.remainingCredits,
            0
        );

        assert.equal(
            second.body.creditsCharged,
            5
        );

        assert.equal(
            await getBalance(),
            0
        );

        const stored =
            await getStoredBlueprint(
                blueprint._id
            );

        assert.equal(
            stored.is3DUnlocked,
            true
        );

        assert.equal(
            stored.creditsCharged,
            5
        );

    }
);


// ==========================================
// TEST 6 — OWNERSHIP PROTECTION
// ==========================================

test(
    "6. Authenticated users cannot unlock another user's blueprint",

    async () => {

        const blueprint =
            await createCompletedBlueprint();

        const response = await requestUnlock(

            blueprint._id,

            createToken(OTHER_USER_ID)

        );

        assert.equal(
            response.statusCode,
            404
        );

        assert.equal(
            await getBalance(OTHER_USER_ID),
            25
        );

        await assertStillLocked(
            blueprint._id
        );

    }
);


// ==========================================
// TEST 7 — INSUFFICIENT CREDITS
// ==========================================

test(
    "7. Returns HTTP 402 when the user has insufficient credits",

    async () => {

        await setBalance(1);

        const blueprint =
            await createCompletedBlueprint();

        const beforeUnlock =
            await getStoredBlueprint(
                blueprint._id
            );

        const response = await requestUnlock(

            blueprint._id,

            createToken()

        );

        assert.equal(
            response.statusCode,
            402
        );

        assert.ok(
            response.body.message
        );

        const afterUnlock =
            await getStoredBlueprint(
                blueprint._id
            );

        assert.deepEqual(

            afterUnlock,

            beforeUnlock

        );

        await assertStillLocked(
            blueprint._id,
            1
        );

    }
);


// ==========================================
// TEST 8 — INACTIVE ACCOUNT
// ==========================================

test(
    "8. Returns HTTP 403 for inactive user accounts",

    async () => {

        verifyIsolation();

        await User.updateOne(

            {
                _id: USER_ID
            },

            {
                $set: {
                    isActive: false
                }
            }

        );

        const blueprint =
            await createCompletedBlueprint();

        const response = await requestUnlock(

            blueprint._id,

            createToken()

        );

        assert.equal(
            response.statusCode,
            403
        );

        assert.equal(
            response.body.message,
           "Your account has been suspended"
        );

        await assertStillLocked(
            blueprint._id
        );

    }
);


// ==========================================
// TEST 9 — INVALID BLUEPRINT IDENTIFIER
// ==========================================

test(
    "9. Returns HTTP 400 for invalid blueprint identifiers",

    async () => {

        const response = await requestUnlock(

            "invalid-blueprint-id",

            createToken()

        );

        assert.equal(
            response.statusCode,
            400
        );

        assert.equal(
            response.body.message,
            "Invalid blueprint ID."
        );

        assert.equal(
            await getBalance(),
            22
        );

        assert.equal(
            await Blueprint.countDocuments(),
            0
        );

    }
);


// ==========================================
// TEST 10 — CONCURRENT HTTP REQUESTS
// ==========================================

test(
    "10. Concurrent authenticated HTTP requests deduct credits only once",

    {
        timeout: 60000
    },

    async () => {

        const blueprint =
            await createCompletedBlueprint();

        const token = createToken();

        const responses = await Promise.all([

            requestUnlock(
                blueprint._id,
                token
            ),

            requestUnlock(
                blueprint._id,
                token
            )

        ]);

        for (const response of responses) {

            assert.equal(

                response.statusCode,

                200,

                JSON.stringify(response.body)

            );

            assert.equal(
                response.body.is3DUnlocked,
                true
            );

            assert.equal(
                response.body.creditsCharged,
                5
            );

            assert.equal(
                response.body.remainingCredits,
                20
            );

        }

        const deductions = responses

            .map(
                response =>
                    response.body.creditsDeducted
            )

            .sort(
                (a, b) => a - b
            );

        assert.deepEqual(
            deductions,
            [0, 2]
        );

        const newlyUnlocked = responses.filter(
            response =>
                response.body.alreadyUnlocked === false
        );

        const alreadyUnlocked = responses.filter(
            response =>
                response.body.alreadyUnlocked === true
        );

        assert.equal(
            newlyUnlocked.length,
            1
        );

        assert.equal(
            alreadyUnlocked.length,
            1
        );

        assert.equal(
            await getBalance(),
            20
        );

        const stored =
            await getStoredBlueprint(
                blueprint._id
            );

        assert.equal(
            stored.is3DUnlocked,
            true
        );

        assert.equal(
            stored.creditsCharged,
            5
        );

        assert.equal(
            stored.creditStatus,
            "charged"
        );

        assert.equal(
            stored.creditReservedAt,
            null
        );

    }
);
