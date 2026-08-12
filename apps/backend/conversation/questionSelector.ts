import { HealthSessionState } from "./types";

export type ScreeningField = "name" | "chiefConcern" | "duration" | "severity" | "associatedSymptoms" | "conclude";

export function getNextMissingField(state: HealthSessionState): ScreeningField {
    if (!state.patientName || state.patientName === "Not provided") {
        return "name";
    }

    if (!state.chiefConcern || state.chiefConcern === "Not provided") {
        return "chiefConcern";
    }

    if (!state.duration || state.duration === "Not provided") {
        return "duration";
    }

    if (state.severity === undefined || state.severity === null) {
        return "severity";
    }

    if (
        state.fieldStatus.associatedSymptoms === "not_collected" &&
        (!state.associatedSymptoms || state.associatedSymptoms.length === 0)
    ) {
        return "associatedSymptoms";
    }

    return "conclude";
}

export function generateQuestionForField(field: ScreeningField, state: HealthSessionState): string {
    const patientName = state.patientName && state.patientName !== "Not provided" ? state.patientName : "";
    const concern = state.chiefConcern || "your symptoms";

    switch (field) {
        case "name":
            return "Hello! I am Aarogya AI, your health screening specialist. May I please have your name to get started?";
        case "chiefConcern":
            return patientName
                ? `Hello ${patientName}. What primary health concern or symptom brings you in for a screening today?`
                : "What primary health concern or symptom are you experiencing today?";
        case "duration":
            return `How long have you been experiencing the ${concern}?`;
        case "severity":
            return `On a scale from 1 to 10, how severe would you rate the discomfort from the ${concern}?`;
        case "associatedSymptoms":
            return "Thank you. Have you noticed any other associated symptoms, such as cough, headache, nausea, or dizziness?";
        case "conclude":
            return patientName
                ? `Thank you ${patientName}. I have collected the core information needed for your health intake screening. Is there anything else you'd like to add before we finish?`
                : "Thank you. I have collected the core information needed for your health intake screening. Is there anything else you'd like to add?";
    }
}
