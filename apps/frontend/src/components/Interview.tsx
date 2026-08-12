import { BACKEND_URL } from "@/lib/config";
import { toast } from "sonner";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { HeartPulse, Loader2, Mic, MicOff, PhoneOff, Send, User } from "lucide-react";
import { Button } from "./ui/button";
import { VoiceOrb } from "./VoiceOrb";

type Status = "connecting" | "live" | "ending";

function createLevelMeter(ctx: AudioContext, stream: MediaStream) {
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.8;
    source.connect(analyser);
    const data = new Uint8Array(analyser.fftSize);

    return () => {
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
            const v = (data[i]! - 128) / 128;
            sum += v * v;
        }
        return Math.min(1, Math.sqrt(sum / data.length) * 4);
    };
}

export function Interview() {
    const { interviewId } = useParams();
    const navigate = useNavigate();

    const [status, setStatus] = useState<Status>("connecting");
    const [aiLevel, setAiLevel] = useState(0);
    const [userLevel, setUserLevel] = useState(0);
    const [isMuted, setIsMuted] = useState(false);

    const isMutedRef = useRef(false);
    isMutedRef.current = isMuted;

    const isAiSpeakingRef = useRef(false);

    const socketRef = useRef<WebSocket | null>(null);
    const audioCtxRef = useRef<AudioContext | null>(null);
    const userStreamRef = useRef<MediaStream | null>(null);
    const nextStartTimeRef = useRef<number>(0);
    const rafRef = useRef<number | null>(null);
    const userTranscriptRef = useRef<string>("");

    useEffect(() => {
        let cancelled = false;

        // Speech Recognition to transcribe user speech in real-time
        const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
        let recognition: any = null;

        if (SpeechRecognition) {
            try {
                recognition = new SpeechRecognition();
                recognition.continuous = true;
                recognition.interimResults = true;
                recognition.lang = "en-US";

                recognition.onresult = (event: any) => {
                    let newUtterance = "";
                    for (let i = event.resultIndex; i < event.results.length; ++i) {
                        const text = event.results[i][0].transcript;
                        if (event.results[i].isFinal) {
                            newUtterance += text + " ";
                        } else {
                            console.log("[Health AI Live] Partial transcript:", text);
                        }
                    }
                    if (newUtterance.trim()) {
                        userTranscriptRef.current = (userTranscriptRef.current + " " + newUtterance).trim();
                        console.log("[Health AI Live] Final user utterance recorded:", userTranscriptRef.current);
                    }
                };

                recognition.onend = () => {
                    if (!cancelled) {
                        try { recognition.start(); } catch (e) {}
                    }
                };

                recognition.onerror = (e: any) => {
                    console.warn("[SpeechRecognition] Error:", e.error);
                };

                recognition.start();
            } catch (err) {
                console.warn("[SpeechRecognition] Could not start:", err);
            }
        }

        (async () => {
            try {
                const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
                audioCtxRef.current = audioCtx;
                nextStartTimeRef.current = audioCtx.currentTime;

                const ms = await navigator.mediaDevices.getUserMedia({
                    audio: {
                        echoCancellation: true,
                        noiseSuppression: true,
                        autoGainControl: true,
                    },
                });
                if (cancelled) {
                    ms.getTracks().forEach((t) => t.stop());
                    return;
                }
                userStreamRef.current = ms;

                const userMeter = createLevelMeter(audioCtx, ms);

                const backendHost = BACKEND_URL.replace(/^http/, "ws");
                const wsUrl = `${backendHost}/ws/session/${interviewId}`;
                const socket = new WebSocket(wsUrl);
                socketRef.current = socket;

                socket.onopen = () => {
                    if (cancelled) return;
                    setStatus("live");
                    console.log("[Health AI Live] Connected to Backend WebSocket Proxy");

                    const micSource = audioCtx.createMediaStreamSource(ms);
                    const processor = audioCtx.createScriptProcessor(2048, 1, 1);

                    processor.onaudioprocess = (e) => {
                        if (socket.readyState !== WebSocket.OPEN) return;
                        if (isMutedRef.current || isAiSpeakingRef.current) return;

                        const inputData = e.inputBuffer.getChannelData(0);

                        let sum = 0;
                        for (let i = 0; i < inputData.length; i++) {
                            sum += inputData[i]! * inputData[i]!;
                        }
                        const rms = Math.sqrt(sum / inputData.length);

                        if (rms < 0.04) return;

                        const pcm16 = new Int16Array(inputData.length);
                        for (let i = 0; i < inputData.length; i++) {
                            const s = Math.max(-1, Math.min(1, inputData[i]!));
                            pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
                        }

                        const bytes = new Uint8Array(pcm16.buffer);
                        let binary = "";
                        for (let i = 0; i < bytes.byteLength; i++) {
                            binary += String.fromCharCode(bytes[i]!);
                        }
                        const base64 = btoa(binary);

                        socket.send(JSON.stringify({ type: "audio", data: base64 }));
                    };

                    micSource.connect(processor);
                    processor.connect(audioCtx.destination);
                };

                socket.onmessage = (event) => {
                    try {
                        const parsed = JSON.parse(event.data);
                        if (parsed.type === "error") {
                            toast.error(`Health AI Error: ${parsed.message}`);
                            return;
                        }

                        if (parsed.type === "audio" && parsed.data) {
                            const raw = atob(parsed.data);
                            const pcm16 = new Int16Array(raw.length / 2);
                            const dataView = new DataView(new ArrayBuffer(raw.length));
                            for (let i = 0; i < raw.length; i++) {
                                dataView.setUint8(i, raw.charCodeAt(i));
                            }
                            for (let i = 0; i < pcm16.length; i++) {
                                pcm16[i] = dataView.getInt16(i * 2, true);
                            }

                            const float32 = new Float32Array(pcm16.length);
                            for (let i = 0; i < pcm16.length; i++) {
                                float32[i] = pcm16[i]! / 32768;
                            }

                            const buffer = audioCtx.createBuffer(1, float32.length, 24000);
                            buffer.getChannelData(0).set(float32);

                            const bufferSource = audioCtx.createBufferSource();
                            bufferSource.buffer = buffer;
                            bufferSource.connect(audioCtx.destination);

                            const now = audioCtx.currentTime;
                            const startTime = Math.max(now, nextStartTimeRef.current);
                            bufferSource.start(startTime);
                            nextStartTimeRef.current = startTime + buffer.duration;

                            isAiSpeakingRef.current = true;
                            setAiLevel(0.4);

                            setTimeout(() => {
                                setAiLevel(0);
                                if (audioCtx.currentTime >= nextStartTimeRef.current) {
                                    isAiSpeakingRef.current = false;
                                }
                            }, buffer.duration * 1000);
                        }
                    } catch (err) {
                        console.error("[Health AI Live] Error playing audio:", err);
                    }
                };

                socket.onerror = (err) => {
                    console.error("[Health AI Live] WS Error:", err);
                    toast.error("Error connecting to Health AI screening server.");
                };

                const tick = () => {
                    if (userMeter && !isMutedRef.current) setUserLevel(userMeter());
                    else setUserLevel(0);
                    rafRef.current = requestAnimationFrame(tick);
                };
                rafRef.current = requestAnimationFrame(tick);

            } catch (err: any) {
                console.error("Initialization error:", err);
                toast.error("Could not access microphone or connect server.");
            }
        })();

        return () => {
            cancelled = true;
            if (recognition) {
                try { recognition.stop(); } catch (e) {}
            }
            cleanup();
        };
    }, [interviewId]);

    function cleanup() {
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
        socketRef.current?.close();
        userStreamRef.current?.getTracks().forEach((t) => t.stop());
        audioCtxRef.current?.close().catch(() => {});
    }

    function endInterview() {
        setStatus("ending");
        cleanup();
        navigate(`/result/${interviewId}`);
    }

    function finishTurn() {
        if (socketRef.current?.readyState === WebSocket.OPEN) {
            const spokenText = userTranscriptRef.current.trim();
            if (spokenText) {
                socketRef.current.send(JSON.stringify({ type: "text", text: spokenText }));
                userTranscriptRef.current = "";
            } else {
                socketRef.current.send(JSON.stringify({ type: "finish_turn" }));
            }
            toast.info("Sent turn completion signal to AI.");
        }
    }

    const aiSpeaking = aiLevel > 0.05;
    const userSpeaking = userLevel > 0.05 && !isMuted;

    return (
        <main className="flex h-screen w-screen flex-col overflow-hidden bg-gradient-to-b from-background via-background to-card/20">
            {/* Header */}
            <header className="flex items-center justify-between px-6 py-5 border-b border-border/40">
                <div className="flex items-center gap-2 text-sm font-medium">
                    <span className="relative flex size-2.5">
                        <span
                            className={
                                status === "live"
                                    ? "absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"
                                    : "hidden"
                            }
                        />
                        <span
                            className={
                                "relative inline-flex size-2.5 rounded-full " +
                                (status === "live" ? "bg-emerald-400" : "bg-amber-400")
                            }
                        />
                    </span>
                    {status === "connecting" ? "Connecting Call…" : status === "ending" ? "Generating Report…" : "Health Intake Call Live"}
                </div>
                <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400 bg-emerald-500/10 px-3 py-1 rounded-full border border-emerald-500/20">
                    <HeartPulse className="size-3.5" /> English / Hindi Auto-Detect
                </span>
            </header>

            {/* Stage */}
            <div className="flex flex-1 items-center justify-center px-6">
                {status === "connecting" ? (
                    <div className="flex flex-col items-center gap-3 text-muted-foreground">
                        <Loader2 className="size-7 animate-spin text-emerald-400" />
                        <p className="text-sm font-medium">Connecting to Aarogya AI Intake Specialist…</p>
                    </div>
                ) : (
                    <div className="flex w-full max-w-3xl items-center justify-center gap-12 sm:gap-24">
                        <VoiceOrb
                            level={aiLevel}
                            speaking={aiSpeaking}
                            label="Aarogya AI Agent"
                            sublabel="Health Specialist"
                            icon={HeartPulse}
                            accent="violet"
                        />
                        <VoiceOrb
                            level={userLevel}
                            speaking={userSpeaking}
                            label="Patient"
                            sublabel={isMuted ? "Mic Muted" : "Mic On"}
                            icon={User}
                            accent="emerald"
                        />
                    </div>
                )}
            </div>

            {/* Controls */}
            <footer className="flex items-center justify-center gap-4 px-6 py-8 border-t border-border/40 bg-card/20">
                <Button
                    variant={isMuted ? "destructive" : "outline"}
                    size="lg"
                    onClick={() => setIsMuted(!isMuted)}
                    className="gap-2 rounded-full px-5 border-border"
                >
                    {isMuted ? <MicOff className="size-4" /> : <Mic className="size-4" />}
                    {isMuted ? "Unmute Mic" : "Mute Mic"}
                </Button>

                <Button
                    variant="secondary"
                    size="lg"
                    onClick={finishTurn}
                    disabled={status !== "live"}
                    className="gap-2 rounded-full px-5 bg-card hover:bg-card/80 border border-border"
                >
                    <Send className="size-4 text-emerald-400" />
                    Done Speaking
                </Button>

                <Button
                    variant="destructive"
                    size="lg"
                    onClick={endInterview}
                    disabled={status === "ending"}
                    className="gap-2 rounded-full px-6 bg-red-600 hover:bg-red-700 font-semibold"
                >
                    {status === "ending" ? (
                        <Loader2 className="size-4 animate-spin" />
                    ) : (
                        <PhoneOff className="size-4" />
                    )}
                    End Call & View Report
                </Button>
            </footer>
        </main>
    );
}
