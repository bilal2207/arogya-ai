import { processUserTurn, getSessionState } from "./conversation/conversationManager";
import { calculateResult } from "./result";
import { prisma } from "./db";

async function runGoldenConversationTest() {
    console.log("==================================================");
    console.log("  AAROGYA AI — GOLDEN CONVERSATION ENGINE TEST");
    console.log("==================================================\n");

    const sessionId = "golden-test-session-" + Date.now();

    await prisma.healthCall.create({
        data: {
            id: sessionId,
            status: "InProgress",
        },
    });

    const turns = [
        "My name is Bilal and I am calling regarding fever.",
        "Since last night.",
        "I would rate it 8.",
        "I am also facing cough and headache.",
        "No, nothing."
    ];

    for (let i = 0; i < turns.length; i++) {
        const turnText = turns[i]!;
        console.log(`\n--- TURN ${i + 1} ---`);
        console.log(`[USER]: "${turnText}"`);

        const result = await processUserTurn(sessionId, turnText);

        console.log(`[STATE UPDATE]:`, {
            name: result.sessionState.patientName,
            chiefConcern: result.sessionState.chiefConcern,
            duration: result.sessionState.duration,
            severity: result.sessionState.severity,
            associatedSymptoms: result.sessionState.associatedSymptoms,
            currentField: result.sessionState.currentField,
        });

        console.log(`[AI RESPONSE]: "${result.assistantResponse}"`);
    }

    console.log("\n==================================================");
    console.log("  FINAL EXTRACTED HEALTH SESSION STATE");
    console.log("==================================================");
    const finalState = getSessionState(sessionId)!;
    console.dir(finalState, { depth: null });

    console.log("\n==================================================");
    console.log("  GENERATED CLINICAL HEALTH REPORT");
    console.log("==================================================");
    const report = await calculateResult([], sessionId);
    console.dir(report, { depth: null });

    // Assertions
    const passName = finalState.patientName?.toLowerCase().includes("bilal");
    const passConcern = finalState.chiefConcern?.toLowerCase().includes("fever");
    const passDuration = finalState.duration?.toLowerCase().includes("last night");
    const passSeverity = finalState.severity === 8;
    const passSymptoms = finalState.associatedSymptoms.includes("cough") && finalState.associatedSymptoms.includes("headache");

    console.log("\n--------------------------------------------------");
    console.log("  TEST ASSERTION RESULTS");
    console.log("--------------------------------------------------");
    console.log("1. Patient Name (Bilal):", passName ? "✅ PASS" : "❌ FAIL");
    console.log("2. Chief Concern (fever):", passConcern ? "✅ PASS" : "❌ FAIL");
    console.log("3. Duration (since last night):", passDuration ? "✅ PASS" : "❌ FAIL");
    console.log("4. Severity (8):", passSeverity ? "✅ PASS" : "❌ FAIL");
    console.log("5. Associated Symptoms (cough, headache):", passSymptoms ? "✅ PASS" : "❌ FAIL");

    if (passName && passConcern && passDuration && passSeverity && passSymptoms) {
        console.log("\n🎉 ALL GOLDEN CONVERSATION TESTS PASSED 100% SUCCESSFULLY!\n");
    } else {
        console.log("\n❌ SOME CONVERSATION TESTS FAILED.\n");
        process.exit(1);
    }
}

runGoldenConversationTest().catch(console.error);
