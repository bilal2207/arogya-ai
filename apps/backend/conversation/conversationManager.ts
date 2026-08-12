import { prisma } from "../db";
import { HealthSessionState, ConversationTurnResult } from "./types";
import { extractStateFromTurn } from "./stateExtractor";
import { getNextMissingField, generateQuestionForField } from "./questionSelector";

// Persistent Session Store in Memory
const sessionStore = new Map<string, HealthSessionState>();
const lastUserUtteranceStore = new Map<string, string>();

export function getOrCreateSession(id: string, initialName?: string, initialConcern?: string): HealthSessionState {
    if (sessionStore.has(id)) {
        return sessionStore.get(id)!;
    }

    const state: HealthSessionState = {
        id,
        patientName: initialName?.trim() || undefined,
        chiefConcern: initialConcern?.trim() || undefined,
        associatedSymptoms: [],
        negatedSymptoms: [],
        fieldStatus: {
            name: initialName ? "collected" : "not_collected",
            chiefConcern: initialConcern ? "collected" : "not_collected",
            duration: "not_collected",
            severity: "not_collected",
            associatedSymptoms: "not_collected",
        },
        currentField: initialName ? (initialConcern ? "duration" : "chiefConcern") : "name",
        language: "en",
        status: "InProgress",
    };

    sessionStore.set(id, state);
    return state;
}

export function getSessionState(id: string): HealthSessionState | undefined {
    return sessionStore.get(id);
}

export async function processUserTurn(
    healthCallId: string,
    currentUserUtterance: string
): Promise<ConversationTurnResult> {
    let state = getOrCreateSession(healthCallId);
    const cleanedUtterance = (currentUserUtterance || "").trim();

    // Prevent processing duplicate transcript events
    const lastUtterance = lastUserUtteranceStore.get(healthCallId);
    if (cleanedUtterance && cleanedUtterance === lastUtterance) {
        console.log(`[Health AI Live] Ignoring duplicate transcript event: "${cleanedUtterance}"`);
        return {
            sessionState: state,
            assistantResponse: generateQuestionForField(state.currentField || getNextMissingField(state), state),
            shouldContinue: true,
        };
    }

    if (cleanedUtterance) {
        lastUserUtteranceStore.set(healthCallId, cleanedUtterance);
        console.log(`[Health AI Live] Final user utterance: "${cleanedUtterance}"`);

        // Save isolated User utterance to DB
        await prisma.message.create({
            data: {
                healthCallId,
                type: "User",
                message: cleanedUtterance,
            },
        }).catch(console.error);
    }

    // Extract clinical facts from isolated single utterance
    const { updates, userAskedToRepeat, deniedAllOtherSymptoms } = await extractStateFromTurn(cleanedUtterance, state);

    // Apply state updates
    if (updates.patientName) {
        state.patientName = updates.patientName;
        state.fieldStatus.name = "collected";
    }
    if (updates.chiefConcern) {
        state.chiefConcern = updates.chiefConcern;
        state.fieldStatus.chiefConcern = "collected";
    }
    if (updates.duration) {
        state.duration = updates.duration;
        state.fieldStatus.duration = "collected";
    }
    if (updates.severity !== undefined && updates.severity !== null) {
        state.severity = updates.severity;
        state.fieldStatus.severity = "collected";
    }
    if (updates.associatedSymptoms && updates.associatedSymptoms.length > 0) {
        state.associatedSymptoms = updates.associatedSymptoms;
        state.fieldStatus.associatedSymptoms = "collected";
    }
    if (deniedAllOtherSymptoms) {
        state.fieldStatus.associatedSymptoms = "explicitly_none";
    }

    console.log(`\n========== FINAL HEALTH SESSION SNAPSHOT [${healthCallId}] ==========`);
    console.log("Patient Name:", state.patientName || "Not provided");
    console.log("Chief Concern:", state.chiefConcern || "Not provided");
    console.log("Duration:", state.duration || "Not provided");
    console.log("Severity:", state.severity !== undefined ? `${state.severity}/10` : "Not provided");
    console.log("Associated Symptoms:", state.associatedSymptoms);
    console.log("Field Status:", state.fieldStatus);
    console.log("Current Field:", state.currentField);
    console.log("======================================================================\n");

    // Persist updated structured state into DB record on EVERY single turn
    await prisma.healthCall.update({
        where: { id: healthCallId },
        data: {
            patientName: state.patientName || null,
            chiefComplaint: state.chiefConcern || null,
            reportJson: state as any,
        },
    }).catch(console.error);

    // Determine next missing field
    let nextField = getNextMissingField(state);
    state.currentField = nextField;

    // Generate assistant response
    let assistantResponse = generateQuestionForField(nextField, state);

    // Save assistant response to DB
    await prisma.message.create({
        data: {
            healthCallId,
            type: "Assistant",
            message: assistantResponse,
        },
    }).catch(console.error);

    sessionStore.set(healthCallId, state);

    return {
        sessionState: state,
        assistantResponse,
        shouldContinue: nextField !== "conclude",
    };
}
