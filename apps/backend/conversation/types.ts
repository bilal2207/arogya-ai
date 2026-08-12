export interface HealthSessionState {
    id: string;
    patientName?: string;
    chiefConcern?: string;
    duration?: string;
    severity?: number; // Numeric rating 1-10
    severityText?: string;
    associatedSymptoms: string[];
    negatedSymptoms: string[];
    fieldStatus: {
        name: "collected" | "not_collected";
        chiefConcern: "collected" | "not_collected";
        duration: "collected" | "not_collected";
        severity: "collected" | "not_collected";
        associatedSymptoms: "collected" | "explicitly_none" | "not_collected";
    };
    currentField: "name" | "chiefConcern" | "duration" | "severity" | "associatedSymptoms" | "conclude" | null;
    language: "en" | "hi";
    status: "InProgress" | "Done";
}

export interface ConversationTurnResult {
    sessionState: HealthSessionState;
    assistantResponse: string;
    shouldContinue: boolean;
}
