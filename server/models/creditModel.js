import mongoose from "mongoose";

const creditSchema = new mongoose.Schema(
    {
        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },

        credits: {
            type: Number,
            enum: [5, 10, 20, 50],
            required: true
        },

        amount: {
            type: Number,
            required: true,
            min: 1
        },

        paymentReference: {
            type: String,
            required: true,
            unique: true,
            trim: true,
            uppercase: true
        },

        paymentProof: {
            type: String,
            required: true
        },

        status: {
            type: String,
            enum: ["pending", "approved", "rejected"],
            default: "pending"
        }
    },
    {
        timestamps: true
    }
);

const Credit = mongoose.model("Credit", creditSchema);

export default Credit;