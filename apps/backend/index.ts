import express from "express";
import cors from "cors";
import http from "http";
import { prisma } from "./db";
import { calculateResult } from "./result";
import { setupGeminiLiveServer } from "./geminiLive";
import { getSessionState } from "./conversation/conversationManager";

const app = express();
app.use(express.json());
app.use(cors());

// Handle text requests (SDP or plain text)
app.use(express.text({ type: ["application/sdp", "text/plain"] }));

// Pre-interview intake setup endpoint
app.post("/api/v1/pre-interview", async (req, res) => {
    try {
        const { patientName, chiefComplaint } = req.body || {};
        const healthCall = await prisma.healthCall.create({
            data: {
                patientName: patientName?.trim() || null,
                chiefComplaint: chiefComplaint?.trim() || null,
                status: "InProgress"
            }
        });
        res.json({ id: healthCall.id });
    } catch (e: any) {
        console.error("Error in /api/v1/pre-interview:", e);
        res.status(500).json({ message: e?.message || "Internal server error" });
    }
});

app.post("/api/v1/health-call/start", async (req, res) => {
    try {
        const { patientName, chiefComplaint } = req.body || {};
        const healthCall = await prisma.healthCall.create({
            data: {
                patientName: patientName?.trim() || null,
                chiefComplaint: chiefComplaint?.trim() || null,
                status: "InProgress"
            }
        });
        res.json({ id: healthCall.id });
    } catch (e: any) {
        console.error("Error starting health call:", e);
        res.status(500).json({ message: e?.message || "Internal server error" });
    }
});

// Save user message manually if needed
app.post("/api/v1/session/user/response/:interviewId", async (req, res) => {
    try {
        const { message } = req.body;
        await prisma.message.create({
            data: {
                healthCallId: req.params.interviewId!,
                type: "User",
                message
            }
        });
        res.json({ message: "Message saved" });
    } catch (e: any) {
        console.error("Error saving message:", e);
        res.status(500).json({ message: e?.message || "Internal server error" });
    }
});

// Developer Debug Endpoint
app.get("/api/v1/sessions/:sessionId/debug-state", async (req, res) => {
    try {
        const sessionState = getSessionState(req.params.sessionId);
        const dbCall = await prisma.healthCall.findFirst({
            where: { id: req.params.sessionId },
            include: { conversations: true }
        });
        res.json({
            memoryState: sessionState || null,
            dbRecord: dbCall || null
        });
    } catch (e: any) {
        res.status(500).json({ error: e?.message });
    }
});

// Fetch Health Report and Transcript
app.get("/api/v1/result/:interviewId", async (req, res) => {
    try {
        const healthCall = await prisma.healthCall.findFirst({
            where: { id: req.params.interviewId },
            include: { conversations: true }
        });

        if (!healthCall) {
            res.status(404).json({ message: "Health call session not found" });
            return;
        }

        // Always calculate latest report state from Single Source of Truth
        const reportData = await calculateResult(healthCall.conversations, req.params.interviewId, healthCall);

        await prisma.healthCall.update({
            where: { id: req.params.interviewId },
            data: {
                status: "Done",
                summaryText: reportData.clinicalSummary,
                reportJson: reportData,
                triageFlag: reportData.triageFlag || "ROUTINE",
                patientName: reportData.patientName !== "Not provided" ? reportData.patientName : healthCall.patientName,
                chiefComplaint: reportData.chiefComplaint
            }
        }).catch(console.error);

        res.json({
            patientName: healthCall.patientName || reportData?.patientName || "Patient",
            chiefComplaint: healthCall.chiefComplaint || reportData?.chiefComplaint,
            report: reportData,
            summary: healthCall.summaryText || reportData?.clinicalSummary,
            triageFlag: healthCall.triageFlag || reportData?.triageFlag || "ROUTINE",
            transcript: healthCall.conversations.map(c => ({
                type: c.type,
                content: c.message,
                createdAt: c.createdAt
            })),
            status: "Done"
        });
    } catch (e: any) {
        console.error("Error fetching health report:", e);
        res.status(500).json({ message: e?.message || "Error generating report" });
    }
});

const server = http.createServer(app);
setupGeminiLiveServer(server);

server.listen(3001, () => {
    console.log("Health AI Backend Server listening on http://localhost:3001");
});
