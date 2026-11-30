
import cron from "node-cron";
import mongoose from "mongoose";

import {
    recoverExpiredBlueprintReservations
} from "../services/blueprintCreditService.js";


let recoveryInProgress = false;
let scheduledTask = null;


// EXECUTE BLUEPRINT CREDIT RECOVERY

const runBlueprintCreditRecovery = async () => {

    if (
        recoveryInProgress ||
        mongoose.connection.readyState !== 1
    ) {
        return;
    }

    recoveryInProgress = true;

    try {

        const result =
            await recoverExpiredBlueprintReservations();

        if (result.totalExpired > 0) {

            console.log(
                "Blueprint credit recovery:",
                result
            );

        }

    } catch (error) {

        console.error(
            "Blueprint credit recovery worker failed:",
            error.message
        );

    } finally {

        recoveryInProgress = false;

    }

};


// START AUTOMATIC RECOVERY WORKER

const startBlueprintCreditWorker = () => {

    if (scheduledTask) {
        return scheduledTask;
    }

    // Execute once during server startup.

    void runBlueprintCreditRecovery();


    // Execute every five minutes.

    scheduledTask = cron.schedule(
        "*/5 * * * *",
        runBlueprintCreditRecovery
    );

    console.log(
        "Blueprint credit recovery worker started."
    );

    return scheduledTask;

};


export default startBlueprintCreditWorker;
