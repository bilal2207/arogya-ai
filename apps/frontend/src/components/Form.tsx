import { useState } from "react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { toast } from "sonner";
import axios from "axios";
import { BACKEND_URL } from "@/lib/config";
import { useNavigate } from "react-router";
import { Activity, ArrowRight, HeartPulse, Loader2, User } from "lucide-react";

export function Form() {
    const [patientName, setPatientName] = useState("");
    const [chiefComplaint, setChiefComplaint] = useState("");
    const [loading, setLoading] = useState(false);
    const navigate = useNavigate();

    async function onSubmit() {
        setLoading(true);
        try {
            const response = await axios.post(`${BACKEND_URL}/api/v1/health-call/start`, {
                patientName: patientName.trim(),
                chiefComplaint: chiefComplaint.trim(),
            });
            navigate(`/interview/${response.data.id}`);
        } catch (e) {
            toast.error("Failed to start health call. Please check if backend is running.");
            setLoading(false);
        }
    }

    return (
        <main className="flex h-screen w-screen items-center justify-center overflow-hidden px-6 bg-gradient-to-b from-background via-background to-card/30">
            <div className="flex w-full max-w-xl flex-col items-center text-center">
                <span className="mb-6 inline-flex items-center gap-2 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3.5 py-1 text-xs font-medium text-emerald-400 backdrop-blur">
                    <HeartPulse className="size-4 text-emerald-400 animate-pulse" />
                    AI Health Screening & Intake Call
                </span>

                <h1 className="bg-gradient-to-b from-foreground to-foreground/70 bg-clip-text text-4xl font-bold tracking-tight text-transparent sm:text-5xl">
                    Aarogya AI Health Intake
                </h1>
                <p className="mt-4 max-w-md text-balance text-base text-muted-foreground">
                    Have a live, natural voice conversation with our AI health specialist. Answer basic screening questions in English or Hindi, and receive a structured health summary.
                </p>

                <div className="mt-8 flex w-full flex-col gap-4 text-left">
                    <div className="flex flex-col gap-1.5">
                        <label className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                            <User className="size-3.5" /> Patient Name (Optional)
                        </label>
                        <Input
                            value={patientName}
                            placeholder="e.g. Rahul Sharma"
                            onChange={(e) => setPatientName(e.target.value)}
                            disabled={loading}
                            className="bg-card/60 backdrop-blur border-border"
                        />
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <label className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                            <Activity className="size-3.5 text-primary" /> Primary Health Concern or Symptom (Optional)
                        </label>
                        <Input
                            value={chiefComplaint}
                            placeholder="e.g. Mild fever and cough for 2 days"
                            onChange={(e) => setChiefComplaint(e.target.value)}
                            onKeyDown={(e) => e.key === "Enter" && !loading && onSubmit()}
                            disabled={loading}
                            className="bg-card/60 backdrop-blur border-border"
                        />
                    </div>

                    <Button
                        disabled={loading}
                        onClick={onSubmit}
                        size="lg"
                        className="mt-2 w-full gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 font-semibold text-white hover:from-emerald-600 hover:to-teal-700 shadow-lg shadow-emerald-500/20"
                    >
                        {loading ? (
                            <>
                                <Loader2 className="size-4 animate-spin" />
                                Connecting Session…
                            </>
                        ) : (
                            <>
                                Start Health Screening Call
                                <ArrowRight className="size-4" />
                            </>
                        )}
                    </Button>
                    <p className="text-center text-xs text-muted-foreground">
                        Microphone access will be requested once the call connects. Works in English & Hindi.
                    </p>
                </div>
            </div>
        </main>
    );
}
