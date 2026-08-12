import WebSocket, { WebSocketServer } from "ws";
import { Server } from "http";
import { prisma } from "./db";
import { getOrCreateSession, processUserTurn } from "./conversation/conversationManager";

export function setupGeminiLiveServer(server: Server) {
    const wss = new WebSocketServer({ noServer: true });

    server.on("upgrade", (request, socket, head) => {
        const url = new URL(request.url || "", `http://${request.headers.host}`);
        if (url.pathname.startsWith("/ws/session/")) {
            wss.handleUpgrade(request, socket, head, (ws) => {
                const healthCallId = url.pathname.split("/").pop() || "";
                wss.emit("connection", ws, request, healthCallId);
            });
        }
    });

    wss.on("connection", async (clientWs: WebSocket, req: any, healthCallId: string) => {
        console.log(`[Health AI Live] Patient connected for intake session ${healthCallId}`);

        if (!process.env.GEMINI_API_KEY) {
            console.error("[Health AI Live] Missing GEMINI_API_KEY in backend .env");
            clientWs.send(JSON.stringify({ type: "error", message: "GEMINI_API_KEY is missing in backend .env" }));
            clientWs.close();
            return;
        }

        const healthCall = await prisma.healthCall.findFirst({
            where: { id: healthCallId }
        });

        // Initialize persistent session state
        const session = getOrCreateSession(
            healthCallId,
            healthCall?.patientName || undefined,
            healthCall?.chiefComplaint || undefined
        );

        const geminiUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContent?key=${process.env.GEMINI_API_KEY}`;
        const geminiWs = new WebSocket(geminiUrl);

        geminiWs.on("open", () => {
            console.log("[Health AI Live] Connected to Gemini Multimodal Live API");

            const patientNameContext = session.patientName ? `The patient's name is ${session.patientName}.` : "";
            const initialConcernContext = session.chiefConcern ? `Initial concern reported: ${session.chiefConcern}.` : "";

            const setupMsg = {
                setup: {
                    model: "models/gemini-2.5-flash-native-audio-latest",
                    generationConfig: {
                        responseModalities: ["AUDIO"],
                        speechConfig: {
                            voiceConfig: {
                                prebuiltVoiceConfig: {
                                    voiceName: "Puck"
                                }
                            }
                        }
                    },
                    systemInstruction: {
                        parts: [
                            {
                                text: `You are Aarogya AI, an empathetic health intake specialist.
                                ${patientNameContext} ${initialConcernContext}
                                Conduct a warm, single-question health screening intake.`
                            }
                        ]
                    }
                }
            };

            geminiWs.send(JSON.stringify(setupMsg));
            clientWs.send(JSON.stringify({ type: "connected" }));
        });

        // Relay audio/data from Client to Gemini & Process User Turns
        clientWs.on("message", async (data: WebSocket.Data) => {
            try {
                const parsed = JSON.parse(data.toString());
                if (parsed.type === "audio") {
                    geminiWs.send(JSON.stringify({
                        realtimeInput: {
                            mediaChunks: [
                                {
                                    mimeType: "audio/pcm;rate=24000",
                                    data: parsed.data
                                }
                            ]
                        }
                    }));
                } else if (parsed.type === "finish_turn") {
                    console.log("[Health AI Live] Turn complete trigger received.");
                    geminiWs.send(JSON.stringify({
                        clientContent: {
                            turns: [
                                {
                                    role: "user",
                                    parts: [{ text: "I have finished speaking. Please proceed." }]
                                }
                            ],
                            turnComplete: true
                        }
                    }));
                } else if (parsed.type === "text") {
                    const userText = (parsed.text || "").trim();
                    if (userText) {
                        console.log(`[Health AI Live] Processing User Turn: "${userText}"`);

                        // Orchestrate Turn: extract state, update persistent session, select next question
                        const turnResult = await processUserTurn(healthCallId, userText);

                        // Relay turn prompt to Gemini Live API to speak response audio
                        geminiWs.send(JSON.stringify({
                            clientContent: {
                                turns: [
                                    {
                                        role: "user",
                                        parts: [{ text: `Patient said: "${userText}". Speak this exact response to the patient: "${turnResult.assistantResponse}"` }]
                                    }
                                ],
                                turnComplete: true
                            }
                        }));
                    }
                }
            } catch (e) {
                console.error("[Health AI Live] Error processing message:", e);
            }
        });

        // Relay Gemini audio to Client
        geminiWs.on("message", (data: WebSocket.Data) => {
            try {
                const response = JSON.parse(data.toString());

                if (response.error) {
                    console.error("[Health AI Live] Gemini WS Error:", response.error);
                }

                if (response.serverContent?.modelTurn?.parts) {
                    for (const part of response.serverContent.modelTurn.parts) {
                        if (part.inlineData && part.inlineData.mimeType?.startsWith("audio/")) {
                            clientWs.send(JSON.stringify({
                                type: "audio",
                                data: part.inlineData.data,
                                mimeType: part.inlineData.mimeType
                            }));
                        }
                    }
                }
            } catch (e) {
                console.error("[Health AI Live] Error relaying audio:", e);
            }
        });

        geminiWs.on("error", (err) => {
            console.error("[Health AI Live] Gemini WS Error:", err);
            clientWs.send(JSON.stringify({ type: "error", message: err.message }));
        });

        clientWs.on("close", () => {
            console.log(`[Health AI Live] Patient disconnected ${healthCallId}`);
            if (geminiWs.readyState === WebSocket.OPEN) {
                geminiWs.close();
            }
        });

        geminiWs.on("close", () => {
            console.log("[Health AI Live] Gemini WS closed");
            if (clientWs.readyState === WebSocket.OPEN) {
                clientWs.close();
            }
        });
    });
}
