import { z } from "zod";
import { GoogleGenAI } from "@google/genai";
import { zodToJsonSchema } from "zod-to-json-schema";
import { getSessionState } from "./conversation/conversationManager";
import { HealthSessionState } from "./conversation/types";

const healthReportSchema = z.object({
    patientName: z.string().describe("Name of patient or 'Not provided'"),
    chiefComplaint: z.string().describe("Primary concern or 'Not provided'"),
    duration: z.string().describe("Duration or 'Not provided'"),
    severity: z.string().describe("Severity description or 'Not provided'"),
    severityScore: z.number().nullable().describe("Numeric severity 1-10 if reported, else null"),
    associatedSymptoms: z.array(z.string()).describe("List of reported symptoms"),
    negatedSymptoms: z.array(z.string()).describe("Explicitly denied symptoms"),
    infoNotCollected: z.array(z.string()).describe("List of missing intake fields"),
    triageFlag: z.enum(["ROUTINE", "ATTENTION", "URGENT", "EMERGENCY", "UNDETERMINED"]),
    clinicalSummary: z.string().describe("Concise 2-3 sentence clinical summary"),
    followUpConsiderations: z.array(z.string()).describe("Follow-up points or information needed"),
    languageUsed: z.string().describe("Primary language used"),
    completeness: z.enum(["COMPLETED", "INCOMPLETE", "INTERRUPTED"]),
    status: z.object({
        call: z.enum(["active", "completed", "incomplete", "interrupted"]),
        coreInformation: z.enum(["complete", "incomplete"]),
    }),
    progress: z.object({
        basicInformation: z.boolean(),
        primaryConcern: z.boolean(),
        duration: z.boolean(),
        severity: z.boolean(),
        relatedSymptoms: z.boolean(),
    }),
});

export type HealthReportData = z.infer<typeof healthReportSchema>;

export async function calculateResult(
    messages: { type: "Assistant" | "User"; message: string; createdAt: Date }[],
    healthCallId?: string,
    dbRecord?: any
) {
    console.log(`[Health AI Live] Generating final report for session ${healthCallId || "unknown"}...`);

    // 1. Single Source of Truth: Memory sessionStore OR DB healthCall.reportJson
    let session: HealthSessionState | undefined = healthCallId ? getSessionState(healthCallId) : undefined;

    if (!session && dbRecord?.reportJson) {
        session = dbRecord.reportJson as HealthSessionState;
    }

    // Programmatically extract fields from Single Source of Truth
    const patientName = session?.patientName || dbRecord?.patientName || "Not provided";
    const chiefComplaint = session?.chiefConcern || dbRecord?.chiefComplaint || "Not provided";
    const duration = session?.duration || "Not provided";
    const severityScore = session?.severity !== undefined ? session.severity : null;
    const severity = severityScore !== null ? `${severityScore} / 10` : (session?.severityText || "Not provided");
    const associatedSymptoms = session?.associatedSymptoms || [];
    const negatedSymptoms = session?.negatedSymptoms || [];

    // Compute missing fields programmatically
    const infoNotCollected: string[] = [];
    if (patientName === "Not provided") infoNotCollected.push("Patient Name");
    if (chiefComplaint === "Not provided") infoNotCollected.push("Primary concern");
    if (duration === "Not provided") infoNotCollected.push("Duration");
    if (severityScore === null && severity === "Not provided") infoNotCollected.push("Severity");
    if (associatedSymptoms.length === 0 && session?.fieldStatus.associatedSymptoms !== "explicitly_none") {
        infoNotCollected.push("Related symptoms");
    }

    // Determine completeness and coreInformation status programmatically
    const isCoreComplete = infoNotCollected.length === 0;
    const callStatus: "active" | "completed" | "incomplete" | "interrupted" = "incomplete";
    const coreInformationStatus: "complete" | "incomplete" = isCoreComplete ? "complete" : "incomplete";
    const completeness = isCoreComplete ? "COMPLETED" : (messages.length > 0 ? "INCOMPLETE" : "INTERRUPTED");

    // Progress checklist programmatically derived
    const progress = {
        basicInformation: patientName !== "Not provided",
        primaryConcern: chiefComplaint !== "Not provided",
        duration: duration !== "Not provided",
        severity: severityScore !== null || severity !== "Not provided",
        relatedSymptoms: associatedSymptoms.length > 0 || session?.fieldStatus.associatedSymptoms === "explicitly_none",
    };

    // Determine triage flag programmatically based on explicit clinical rules
    let triageFlag: "ROUTINE" | "ATTENTION" | "URGENT" | "EMERGENCY" | "UNDETERMINED" = "ROUTINE";

    if (!isCoreComplete && messages.length <= 3) {
        triageFlag = "UNDETERMINED";
    } else if (severityScore && severityScore >= 8) {
        triageFlag = "URGENT";
    } else if (severityScore && severityScore >= 5) {
        triageFlag = "ATTENTION";
    }

    // Deterministic clinical summary text (never hallucinated or missing)
    let clinicalSummary = chiefComplaint !== "Not provided"
        ? `${patientName !== "Not provided" ? patientName : "The patient"} reported ${chiefComplaint.toLowerCase()}${duration !== "Not provided" ? ` beginning approximately ${duration.toLowerCase()}` : ""}${severityScore !== null ? `, with a self-reported severity of ${severityScore}/10` : ""}.${associatedSymptoms.length > 0 ? ` ${associatedSymptoms.join(" and ")} were also reported during the screening.` : ""}`
        : "The screening call ended before core symptom information was established.";

    let followUpConsiderations = [
        "Monitor reported symptoms and note any changes.",
        "Consider professional medical evaluation if symptoms worsen or persist."
    ];

    // Optional LLM narrative summary (LLM is NEVER allowed to overwrite structured fields)
    if (process.env.GEMINI_API_KEY && messages.length > 0) {
        try {
            const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
            const prompt = `Synthesize a concise 2-sentence physician intake summary and 2 follow-up points based on this structured health data:
            Patient: ${patientName}
            Chief Concern: ${chiefComplaint}
            Duration: ${duration}
            Severity: ${severity}
            Associated Symptoms: ${associatedSymptoms.join(", ") || "None"}
            
            Return JSON in this format: { "summary": "...", "followUp": ["..."] }`;

            const res = await ai.models.generateContent({
                model: "gemini-flash-latest",
                contents: prompt,
                config: { responseFormat: { text: { mimeType: "application/json" } } }
            });

            let raw = (res.text || "").trim();
            const fb = raw.indexOf("{");
            const lb = raw.lastIndexOf("}");
            if (fb !== -1 && lb !== -1) raw = raw.substring(fb, lb + 1);

            const parsed = JSON.parse(raw);
            if (parsed.summary) clinicalSummary = parsed.summary;
            if (Array.isArray(parsed.followUp)) followUpConsiderations = parsed.followUp;
        } catch (err: any) {
            if (err?.status === 429 || err?.message?.includes("RESOURCE_EXHAUSTED") || err?.message?.includes("quota")) {
                console.warn("[Health AI Live] Gemini quota exhausted - using deterministic fallback");
            } else {
                console.warn("[Health AI Live] Error generating Gemini summary, using deterministic fallback:", err?.message || err);
            }
        }
    }

    const report: HealthReportData = {
        patientName,
        chiefComplaint,
        duration,
        severity,
        severityScore,
        associatedSymptoms,
        negatedSymptoms,
        infoNotCollected,
        triageFlag,
        clinicalSummary,
        followUpConsiderations,
        languageUsed: session?.language === "hi" ? "Hindi" : "English",
        completeness,
        status: {
            call: callStatus,
            coreInformation: coreInformationStatus,
        },
        progress,
    };

    return report;
}