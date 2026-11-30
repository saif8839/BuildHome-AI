import User from "../models/userModel.js";
import Credit from "../models/creditModel.js";


const CREDIT_PACKAGES = Object.freeze([
    { credits: 5, amount: 75 },
    { credits: 10, amount: 140 },
    { credits: 20, amount: 260 },
    { credits: 50, amount: 550 }
]);

const getCreditPackages = async (req, res) => {

    return res.status(200).json({
        currency: "INR",
        packages: CREDIT_PACKAGES
    });

};

// GET CREDIT BALANCE

const getCreditBalance = async (req, res) => {

    const user = await User.findById(req.user._id)
        .select("credits");

    if (!user) {
        return res.status(404).json({
            message: "User not found"
        });
    }

    return res.status(200).json({
        credits: user.credits
    });

};

const requestCredits = async (req, res) => {

    const {
        credits,
        paymentReference,
        paymentProof
    } = req.body ?? {};

    if (req.user.isActive === false) {
        return res.status(403).json({
            message: "Account is inactive"
        });
    }

    const creditQuantity =
        typeof credits === "string" && /^\d+$/.test(credits.trim())
            ? Number(credits)
            : credits;

    const selectedPackage = CREDIT_PACKAGES.find(
        (item) => item.credits === creditQuantity
    );
    if (!selectedPackage) {
        return res.status(400).json({
            message: "Invalid credit package"
        });
    }

    if (
        typeof paymentReference !== "string" ||
        !paymentReference.trim() ||
        paymentReference.trim().length > 150 ||
        typeof paymentProof !== "string" ||
        !paymentProof.trim() ||
        paymentProof.trim().length > 2048
    ) {
        return res.status(400).json({
            message: "Valid payment reference and proof are required"
        });
    }

    const normalizedReference = paymentReference
        .trim()
        .toUpperCase();

    const existingRequest = await Credit.findOne({
        paymentReference: normalizedReference
    });

    if (existingRequest) {
        return res.status(409).json({
            message: "Payment reference already used"
        });
    }

    try {

        const creditRequest = await Credit.create({
            user: req.user._id,
            credits: selectedPackage.credits,
            amount: selectedPackage.amount,
            paymentReference: normalizedReference,
            paymentProof: paymentProof.trim(),
            status: "pending"
        });

        return res.status(201).json({
            message: "Credit request submitted successfully",
            creditRequest
        });

    } catch (error) {

        if (error.code === 11000) {
            return res.status(409).json({
                message: "Payment reference already used"
            });
        }

        throw error;
    }

};

// GET USER'S CREDIT REQUESTS

const getMyRequests = async (req, res) => {

    const requests = await Credit.find({
        user: req.user._id
    }).sort({
        createdAt: -1
    });

    return res.status(200).json({
        totalRequests: requests.length,
        requests
    });

};

const creditController = {
    getCreditPackages, getCreditBalance, requestCredits , getMyRequests
};

export default creditController;