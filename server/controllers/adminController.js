import capitalizeWords from "../features/capitalizeWords.js"
import Category from "../models/categoryModel.js"
import Credit from "../models/creditModel.js"
import Product from "../models/productModel.js"
import User from "../models/userModel.js"
import Vendor from "../models/vendorModel.js"
import mongoose from "mongoose";
import Order from "../models/orderModel.js"
import Rating from "../models/ratingModel.js"


const getAllUsers = async (req, res) => {
    const allUsers = await User.find()

    if (!allUsers) {
        res.status(409)
        throw new Error("No Users Found...")
    }

    res.status(200).json(allUsers)
}



const getAllVendors = async (req, res) => {
    const vendors = await Vendor.find()

    if (!vendors) {
        res.status(409)
        throw new Error("No Vendors Found!!!")
    }

    res.status(201)
    res.json(vendors)

}

const updateVendor = async (req, res) => {
    const vendorId = req.params.vid

    const { status } = req.body

    if (!status) {
        res.status(409)
        throw new Error("Please Send Status to Update!!!")
    }

    const allowedStatuses = ["active", "suspended", "pending", "rejected"]

    if (!allowedStatuses.includes(status)) {
        res.status(400)
        throw new Error("Invalid Vendor Status!!!")
    }

    const vendor = await Vendor.findById(vendorId)

    if (!vendor) {
        res.status(404)
        throw new Error("No such Vendor Exist!!!")
    }


    const updatedVendor = await Vendor.findByIdAndUpdate(vendor._id, { status: status }, { new: true, runValidators: true })

    if (!updatedVendor) {
        res.status(404)
        throw new Error("Couldn't update Vendor Status!!!")
    }

    let user = await User.findById(vendor.user)

    if (!user) {
        res.status(404)
        throw new Error("Invalid User Id")
    }

    // if(status==="active" && updatedVendor.status==="active" && user.role!=="admin")
    // {
    //     await User.findByIdAndUpdate(vendor.user , {role : "vendor" } , {new : true})
    // }

    if (status === "active" && updatedVendor.status === "active" && user.role !== "admin") {
        user.role = "vendor";
        await user.save();
    }

    res.status(201).json(
        {
            message: "Vendor Status Updated Successfully!!!",
            vendor: updatedVendor
        }
    )

}

const addProductCategory = async (req, res) => {

    const { name } = req.body

    if (!name) {
        res.status(409)
        throw new Error("please Provide The Category Name!")
    }

    const newWord = capitalizeWords(name)

    const existingCategory = await Category.findOne({ name: newWord })

    if (existingCategory) {
        res.status(409)
        throw new Error("Same Category Exist , Can't Allow Duplicates...")
    }

    const newCategory = await Category.create(
        {
            name: newWord
        }
    )


    if (!newCategory) {
        res.status(409)
        throw new Error("Category Not Created!!!")
    }

    res.status(200).json(newCategory)

}


const getProductCategory = async (req, res) => {
    const allCategory = await Category.find()



    if (allCategory.length === 0) {
        res.status(409)
        throw new Error("No Catgeory Found")
    }

    res.status(200).json(allCategory)
}

const removeProductCategory = async (req, res) => {


    const { did } = req.params


    const productUsingCategory = await Product.countDocuments({ category: did })

    if (productUsingCategory > 0) {
        res.status(409)
        throw new Error("Cannot delete category because products are assigned to it")
    }

    const checkCategory = await Category.findByIdAndDelete(did)

    if (!checkCategory) {
        res.status(404)
        throw new Error("No Such Category Found!!!")
    }

    res.status(200).json({
        message: "Category Deleted",
        id: checkCategory._id,
        name: checkCategory.name
    })
}

const getAllProducts = async (req, res) => {

    const products = await Product.find({
        isActive: { $eq: true }
    })

    if (!products || products.length === 0) {
        res.status(404)
        throw new Error("No Such Active Products Found!!!")
    }

    res.status(201).json(products)

}


const getAllCreditRequests = async (req, res) => {

    const { status } = req.query;

    const filter = {};

    if (status !== undefined) {

        const allowedStatuses = [
            "pending",
            "approved",
            "rejected"
        ];

        if (!allowedStatuses.includes(status)) {
            return res.status(400).json({
                message: "Invalid request status"
            });
        }

        filter.status = status;
    }

    const requests = await Credit.find(filter)
        .populate("user", "name email phone credits")
        .sort({
            createdAt: -1
        });

    return res.status(200).json({
        totalRequests: requests.length,
        requests
    });



}



// ADMIN - APPROVE CREDIT REQUEST

const approveRequest = async (req, res) => {

    if (
        req.user?.role !== "admin" ||
        req.user.isActive === false
    ) {
        return res.status(403).json({
            message: "Admin access required"
        });
    }

    const { id } = req.params;

    if (!mongoose.isObjectIdOrHexString(id)) {
        return res.status(400).json({
            message: "Invalid credit request ID"
        });
    }

    const session = await mongoose.startSession();

    let approvedRequest;
    let updatedUser;

    try {

        await session.withTransaction(async () => {

            const creditRequest = await Credit.findOneAndUpdate(
                {
                    _id: id,
                    status: "pending"
                },
                {
                    $set: {
                        status: "approved"
                    }
                },
                {
                    returnDocument: "after",
                    session
                }
            );

            if (!creditRequest) {
                const existingRequest = await Credit.findById(id)
                    .session(session);

                const error = new Error(
                    existingRequest
                        ? "Credit request has already been reviewed"
                        : "Credit request not found"
                );

                error.statusCode = existingRequest ? 409 : 404;

                throw error;
            }

            if (![5, 10, 20, 50].includes(creditRequest.credits)) {
                const error = new Error("Invalid stored credit package");
                error.statusCode = 409;
                throw error;
            }

            updatedUser = await User.findOneAndUpdate(
                {
                    _id: creditRequest.user,
                    isActive: true,
                    credits: {
                        $gte: 0,
                        $lte: Number.MAX_SAFE_INTEGER -
                            creditRequest.credits
                    }
                },
                {
                    $inc: {
                        credits: creditRequest.credits
                    }
                },
                {
                    returnDocument: "after",
                    session
                }
            ).select("name email credits");

            if (
                !updatedUser ||
                !Number.isSafeInteger(updatedUser.credits)
            ) {
                const error = new Error(
                    "Unable to update user credit balance"
                );

                error.statusCode = 409;

                throw error;
            }

            approvedRequest = creditRequest;

        });

        return res.status(200).json({
            message: "Credit request approved successfully",
            creditsAdded: approvedRequest.credits,
            creditBalance: updatedUser.credits,
            creditRequest: approvedRequest
        });

    } catch (error) {

        if (error.statusCode) {
            return res.status(error.statusCode).json({
                message: error.message
            });
        }

        throw error;

    } finally {

        await session.endSession();

    }

};


// ADMIN - REJECT CREDIT REQUEST

const rejectRequest = async (req, res) => {

    if (
        req.user?.role !== "admin" ||
        req.user.isActive === false
    ) {
        return res.status(403).json({
            message: "Admin access required"
        });
    }

    const { id } = req.params;

    if (!mongoose.isObjectIdOrHexString(id)) {
        return res.status(400).json({
            message: "Invalid credit request ID"
        });
    }

    const creditRequest = await Credit.findOneAndUpdate(
        {
            _id: id,
            status: "pending"
        },
        {
            $set: {
                status: "rejected"
            }
        },
        {
            returnDocument: "after",
            runValidators: true
        }
    );

    if (!creditRequest) {

        const existingRequest = await Credit.findById(id);

        if (!existingRequest) {
            return res.status(404).json({
                message: "Credit request not found"
            });
        }

        return res.status(409).json({
            message: "Credit request has already been reviewed"
        });
    }

    return res.status(200).json({
        message: "Credit request rejected successfully",
        creditRequest
    });

};


const updateUser = async (req, res) => {

    // Verify administrator access
    if (
        req.user?.role !== "admin" ||
        req.user.isActive !== true
    ) {
        return res.status(403).json({
            message: "Admin access required"
        });
    }

    const { uid } = req.params;

    // Validate target user ID
    if (!mongoose.isObjectIdOrHexString(uid)) {
        return res.status(400).json({
            message: "Invalid user ID"
        });
    }

    // Validate request body
    if (
        !req.body ||
        typeof req.body !== "object" ||
        Array.isArray(req.body)
    ) {
        return res.status(400).json({
            message: "Invalid request body"
        });
    }

    const fields = Object.keys(req.body);

    // Only allow suspension and reactivation
    if (
        fields.length !== 1 ||
        fields[0] !== "isActive"
    ) {
        return res.status(400).json({
            message: "Only isActive can be updated"
        });
    }

    const { isActive } = req.body;

    if (typeof isActive !== "boolean") {
        return res.status(400).json({
            message: "isActive must be a boolean"
        });
    }

    // Update normal user or vendor accounts only
    const updatedUser = await User.findOneAndUpdate(
        {
            _id: uid,
            role: {
                $in: ["user", "vendor"]
            }
        },
        {
            $set: {
                isActive
            }
        },
        {
            returnDocument: "after",
            runValidators: true
        }
    ).select(
        "_id name email phone role isActive credits avatar createdAt updatedAt"
    );

    if (!updatedUser) {

        const existingUser = await User.findById(uid)
            .select("_id role");

        if (!existingUser) {
            return res.status(404).json({
                message: "User not found"
            });
        }

        return res.status(403).json({
            message: "This account cannot be modified"
        });
    }

    return res.status(200).json({
        message: isActive
            ? "User account activated successfully"
            : "User account suspended successfully",
        user: updatedUser
    });

}


const getAllOrders = async (req, res) => {

    const orders = await Order.find()
        .populate("user", "name email phone")
        .populate("vendor", "businessName email phone")
        .sort({ createdAt: -1, _id: -1 })
        .lean()

    return res.status(200).json({
        totalOrders: orders.length,
        orders
    })
}

const getAllRatings = async (req, res) => {

    const ratings = await Rating.find()
        .populate("user", "name email avatar")
        .populate("product", "productName brand image ratingAverage ratingCount isActive")
        .populate("order", "orderNumber orderStatus paymentStatus")
        .sort({ createdAt: -1, _id: -1 })
        .lean()

    return res.status(200).json({
        totalRatings: ratings.length,
        ratings
    })
}



const adminController = { removeProductCategory, getProductCategory, addProductCategory, getAllOrders, getAllProducts, getAllRatings, getAllUsers, getAllVendors, updateUser, updateVendor, getAllCreditRequests, approveRequest, rejectRequest }

export default adminController

