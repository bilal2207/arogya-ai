import { processUserTurn, getSessionState } from "./conversation/conversationManager";
import { calculateResult } from "./result";
import { prisma } from "./db";

async function runReportSyncIntegrationTest() {
    console.log("==================================================");
    console.log("  AAROGYA AI — REPORT STATE SYNCHRONIZATION TEST");
    console.log("==================================================\n");

    const sessionId = "report-sync-test-" + Date.now();

    await prisma.healthCall.create({
        data: {
            id: sessionId,
            status: "InProgress",
        },
    });

    const dialogue = [
        "hi I am Bilal",
        "Saeed last night",
        "I would read it 8",
        "nausea and dizziness"
    ];

    for (let i = 0; i < dialogue.length; i++) {
        const text = dialogue[i]!;
        console.log(`[USER TURN ${i + 1}]: "${text}"`);
        await processUserTurn(sessionId, text);
    }

    console.log("\n==================================================");
    console.log("  FINAL DB / MEMORY HEALTH SESSION STATE");
    console.log("==================================================");
    const sessionState = getSessionState(sessionId)!;
    console.dir(sessionState, { depth: null });

    console.log("\n==================================================");
    console.log("  CALCULATED CLINICAL HEALTH REPORT");
    console.log("==================================================");
    const messages = await prisma.message.findMany({ where: { healthCallId: sessionId } });
    const report = await calculateResult(messages, sessionId);
    console.dir(report, { depth: null });

    // Assertions
    const passName = report.patientName.toLowerCase().includes("bilal");
    const passConcern = report.chiefComplaint.toLowerCase().includes("fever");
    const passDuration = report.duration.toLowerCase().includes("last night");
    const passSeverity = report.severityScore === 8;
    const passSymptoms = report.associatedSymptoms.includes("nausea") && report.associatedSymptoms.includes("dizziness");
    const passMissing = report.infoNotCollected.length === 0;
    const passCoreComplete = report.status.coreInformation === "complete";

    console.log("\n--------------------------------------------------");
    console.log("  REPORT SYNCHRONIZATION ASSERTION RESULTS");
    console.log("--------------------------------------------------");
    console.log("1. Patient Name (Bilal):", passName ? "✅ PASS" : "❌ FAIL");
    console.log("2. Chief Concern (fever):", passConcern ? "✅ PASS" : "❌ FAIL");
    console.log("3. Duration (last night):", passDuration ? "✅ PASS" : "❌ FAIL");
    console.log("4. Severity Score (8):", passSeverity ? "✅ PASS" : "❌ FAIL");
    console.log("5. Symptoms (nausea, dizziness):", passSymptoms ? "✅ PASS" : "❌ FAIL");
    console.log("6. Missing Info (0 items):", passMissing ? "✅ PASS" : "❌ FAIL");
    console.log("7. Core Info Status (complete):", passCoreComplete ? "✅ PASS" : "❌ FAIL");

    if (passName && passConcern && passDuration && passSeverity && passSymptoms && passMissing && passCoreComplete) {
        console.log("\n🎉 REPORT STATE SYNCHRONIZATION TEST PASSED 100% SUCCESSFULLY!\n");
    } else {
        console.log("\n❌ REPORT SYNCHRONIZATION TEST FAILED.\n");
        process.exit(1);
    }
}

runReportSyncIntegrationTest().catch(console.error);
