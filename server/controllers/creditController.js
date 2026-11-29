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

const creditController = {
    getCreditPackages
};

export default creditController;