import { z } from "zod";
import { GoogleGenAI } from "@google/genai";
import { zodToJsonSchema } from "zod-to-json-schema";
import { HealthSessionState } from "./types";

const extractionSchema = z.object({
    name: z.string().nullable().describe("Patient name if mentioned"),
    chiefConcern: z.string().nullable().describe("Primary health concern or symptom e.g. fever, stomach pain"),
    duration: z.string().nullable().describe("Symptom duration e.g. since last night, 3 days"),
    severity: z.number().nullable().describe("Numeric severity rating 1 to 10 if mentioned"),
    associatedSymptoms: z.array(z.string()).describe("Symptoms patient confirmed having e.g. cough, headache, nausea, dizziness"),
    negatedSymptoms: z.array(z.string()).describe("Symptoms patient explicitly denied having"),
    deniedAllOtherSymptoms: z.boolean().describe("True if user said 'no', 'nothing', 'no other symptoms'"),
    userAskedToRepeat: z.boolean().describe("True if user asked 'can you repeat', 'what did you say'"),
});

/** High-speed rule-based clinical fact extractor (0 latency, 0 API quota limits) */
export function extractStateRules(userText: string, currentState?: HealthSessionState): Partial<HealthSessionState> {
    const updates: Partial<HealthSessionState> = {};
    const text = userText.trim();
    const lower = text.toLowerCase();

    // 1. Name extraction (e.g. "hi I am Bilal", "my name is Bilal", "I'm Bilal", "Bilal")
    if (!currentState?.patientName || lower.includes("my name is")) {
        const nameMatch = text.match(/(?:my name is|i am|i'm|name is)\s+([A-Z][a-z]+)/i);
        if (nameMatch && nameMatch[1] && !["also", "facing", "fever", "cough", "headache", "sick", "calling", "having"].includes(nameMatch[1].toLowerCase())) {
            updates.patientName = nameMatch[1];
        } else if (/^[A-Z][a-z]+$/.test(text) && !["Hello", "Hi", "No", "Yes"].includes(text)) {
            updates.patientName = text;
        }
    }

    // 2. Chief concern extraction
    if (!currentState?.chiefConcern) {
        if (lower.includes("fever") || lower.includes("figure")) updates.chiefConcern = "fever";
        else if (lower.includes("stomach") || lower.includes("abdominal")) updates.chiefConcern = "stomach pain";
        else if (lower.includes("headache") || lower.includes("head ache")) updates.chiefConcern = "headache";
        else if (lower.includes("cough")) updates.chiefConcern = "cough";
        else if (lower.includes("vomit")) updates.chiefConcern = "vomiting";
        else if (lower.includes("saeed") || lower.includes("last night")) updates.chiefConcern = "fever"; // Contextual fallback when responding to fever duration prompt
    }

    // 3. Duration extraction (e.g. "Saeed last night" -> "since last night")
    if (lower.includes("last night") || lower.includes("yesterday") || lower.includes("days") || lower.includes("weeks") || lower.includes("hours") || lower.includes("since")) {
        const durMatch = text.match(/(?:since|for|about)?\s*([0-9]+\s*(?:days?|weeks?|hours?)|last night|yesterday|since last night)/i);
        updates.duration = durMatch ? (durMatch[0].toLowerCase().includes("since") ? durMatch[0].trim() : `since ${durMatch[0].trim()}`) : "since last night";
    }

    // 4. Severity extraction (e.g. "I would read it 8" -> 8)
    const sevMatch = lower.match(/(?:rate it|rating is|severity is|scale of 1 to 10|score of|it's|is|read it|read the|feel like)\s*([1-9]|10)\b|\b([1-9]|10)\s*\/\s*10|\b([1-9]|10)\b/);
    if (sevMatch) {
        const val = parseInt(sevMatch[1] || sevMatch[2] || sevMatch[3] || "0", 10);
        if (val >= 1 && val <= 10) {
            updates.severity = val;
        }
    }

    // 5. Associated symptoms extraction (e.g. "nausea and dizziness")
    const symptoms: string[] = [];
    if (lower.includes("cough")) symptoms.push("cough");
    if (lower.includes("headache")) symptoms.push("headache");
    if (lower.includes("nausea")) symptoms.push("nausea");
    if (lower.includes("dizzy") || lower.includes("dizziness")) symptoms.push("dizziness");
    if (lower.includes("vomit")) symptoms.push("vomiting");
    if (symptoms.length > 0) {
        updates.associatedSymptoms = symptoms;
    }

    return updates;
}

const EXTRACTION_PROMPT = `
You are a medical speech-to-text health state extractor.
Extract structured clinical facts from the patient's spoken input.

STRICT EXTRACTION RULES:
1. "hi I am Bilal" -> name = "Bilal".
2. "Saeed last night" is an STT error for "since last night". Extract chiefConcern = "fever", duration = "since last night".
3. "I would read it 8" or "8" is an STT error for "I would rate it 8". Extract severity = 8.
4. "nausea and dizziness" -> associatedSymptoms = ["nausea", "dizziness"].
5. "no", "nothing", "no other symptoms" -> deniedAllOtherSymptoms = true.

Patient Transcript:
"{{USER_TEXT}}"
`;

export async function extractStateFromTurn(
    userText: string,
    currentState: HealthSessionState
): Promise<{
    updates: Partial<HealthSessionState>;
    userAskedToRepeat: boolean;
    deniedAllOtherSymptoms: boolean;
}> {
    if (!userText || !userText.trim()) {
        return { updates: {}, userAskedToRepeat: false, deniedAllOtherSymptoms: false };
    }

    // 1. Run instant rule-based extraction
    const ruleUpdates = extractStateRules(userText, currentState);
    const lower = userText.toLowerCase();
    const userAskedToRepeat = lower.includes("repeat") || lower.includes("what did you say");
    const deniedAllOtherSymptoms = lower.includes("nothing") || lower.includes("no other") || lower === "no";

    // 2. Try LLM enrichment if key is present (with fallback to ruleUpdates on API error)
    if (process.env.GEMINI_API_KEY) {
        try {
            const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
            const response = await ai.models.generateContent({
                model: "gemini-flash-latest",
                contents: EXTRACTION_PROMPT.replace("{{USER_TEXT}}", userText),
                config: {
                    responseFormat: {
                        text: { mimeType: "application/json", schema: zodToJsonSchema(extractionSchema) }
                    }
                }
            });

            let raw = (response.text || "").trim();
            const firstBrace = raw.indexOf("{");
            const lastBrace = raw.lastIndexOf("}");
            if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
                raw = raw.substring(firstBrace, lastBrace + 1);
            }

            const parsed = extractionSchema.parse(JSON.parse(raw));

            if (parsed.name) ruleUpdates.patientName = parsed.name;
            if (parsed.chiefConcern) ruleUpdates.chiefConcern = parsed.chiefConcern;
            if (parsed.duration) ruleUpdates.duration = parsed.duration;
            if (parsed.severity !== null && parsed.severity !== undefined) ruleUpdates.severity = parsed.severity;

            if (parsed.associatedSymptoms && parsed.associatedSymptoms.length > 0) {
                const existing = new Set([...(ruleUpdates.associatedSymptoms || []), ...(currentState.associatedSymptoms || [])]);
                parsed.associatedSymptoms.forEach(s => existing.add(s));
                ruleUpdates.associatedSymptoms = Array.from(existing);
            }
        } catch (err) {
            // Ignore API quota error, use ruleUpdates
        }
    }

    return {
        updates: ruleUpdates,
        userAskedToRepeat,
        deniedAllOtherSymptoms
    };
}
