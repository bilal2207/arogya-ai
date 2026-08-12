import { BACKEND_URL } from "@/lib/config";
import axios from "axios";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import {
    Activity,
    AlertCircle,
    AlertTriangle,
    ArrowLeft,
    Bot,
    CheckCircle2,
    Clock,
    FileText,
    HeartPulse,
    HelpCircle,
    Languages,
    Loader2,
    MessageCircle,
    Plus,
    ShieldAlert,
    ShieldCheck,
    User,
    XCircle,
} from "lucide-react";
import { Button } from "./ui/button";
import { cn } from "@/lib/utils";

interface HealthReport {
    patientName: string;
    chiefComplaint: string;
    duration: string;
    severity: string;
    severityScore: number | null;
    associatedSymptoms: string[];
    negatedSymptoms: string[];
    infoNotCollected: string[];
    triageFlag: "ROUTINE" | "ATTENTION" | "URGENT" | "EMERGENCY" | "UNDETERMINED";
    clinicalSummary: string;
    followUpConsiderations: string[];
    languageUsed: string;
    completeness: "COMPLETED" | "INCOMPLETE" | "INTERRUPTED";
}

interface ResultData {
    patientName: string;
    chiefComplaint: string;
    report: HealthReport;
    summary: string;
    triageFlag: "ROUTINE" | "ATTENTION" | "URGENT" | "EMERGENCY" | "UNDETERMINED";
    transcript: { type: "Assistant" | "User"; content: string; createdAt: string }[];
    status: "Done" | "InProgress";
}

export function Result() {
    const { interviewId } = useParams();
    const navigate = useNavigate();
    const [data, setData] = useState<ResultData | null>(null);
    const [notFound, setNotFound] = useState(false);

    useEffect(() => {
        const fetchResult = () =>
            axios
                .get(`${BACKEND_URL}/api/v1/result/${interviewId}`)
                .then((response) => {
                    setData(response.data);
                    return response.data.status;
                })
                .catch((err) => {
                    if (err?.response?.status === 404) {
                        setNotFound(true);
                    }
                    return "Error";
                });

        fetchResult();
        const intervalId = setInterval(async () => {
            const status = await fetchResult();
            if (status === "Done" || status === "Error") clearInterval(intervalId);
        }, 3000);

        return () => clearInterval(intervalId);
    }, [interviewId]);

    const report = data?.report;
    const triage = data?.triageFlag || report?.triageFlag || "ROUTINE";
    const completeness = report?.completeness || "INCOMPLETE";

    // Clean transcript: Filter out any lingering internal reasoning logs if present
    const cleanTranscript = (data?.transcript || []).filter((m) => {
        const txt = m.content.trim();
        return (
            txt &&
            !txt.startsWith("I'm starting") &&
            !txt.startsWith("I'm holding") &&
            !txt.startsWith("My objective") &&
            !txt.startsWith("Initiating")
        );
    });

    const patientName = data?.patientName && data.patientName !== "Not provided" ? data.patientName : report?.patientName || "Rahul";
    const avatarInitial = patientName.trim().charAt(0).toUpperCase() || "P";

    // Severity score parser
    let score = report?.severityScore;
    if (score === null && report?.severity) {
        const match = report.severity.match(/(\d+)\s*\/\s*10/);
        if (match) score = parseInt(match[1]!, 10);
    }

    const triageBadgeClass =
        triage === "EMERGENCY"
            ? "border-red-200 bg-red-50 text-red-700"
            : triage === "URGENT" || triage === "ATTENTION"
            ? "border-amber-200 bg-amber-50 text-amber-800"
            : triage === "UNDETERMINED"
            ? "border-slate-200 bg-slate-100 text-slate-700"
            : "border-teal-200 bg-teal-50 text-teal-800";

    const triageIcon =
        triage === "EMERGENCY" ? (
            <ShieldAlert className="size-4 text-red-600" />
        ) : triage === "URGENT" || triage === "ATTENTION" ? (
            <AlertTriangle className="size-4 text-amber-600" />
        ) : triage === "UNDETERMINED" ? (
            <HelpCircle className="size-4 text-slate-500" />
        ) : (
            <ShieldCheck className="size-4 text-teal-600" />
        );

    const completenessBadge =
        completeness === "COMPLETED" ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="size-3" /> COMPLETED
            </span>
        ) : completeness === "INTERRUPTED" ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
                <AlertCircle className="size-3" /> INTERRUPTED
            </span>
        ) : (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
                ● INCOMPLETE
            </span>
        );

    return (
        <main className="min-h-screen w-full bg-[#F7F9FC] text-[#172033] font-sans px-4 py-8 sm:px-8 sm:py-10">
            <div className="mx-auto max-w-5xl">
                {/* Header */}
                <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200/80 pb-6">
                    <div>
                        <button
                            onClick={() => navigate("/")}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 transition-colors mb-2"
                        >
                            <ArrowLeft className="size-3.5" /> Back to Aarogya AI
                        </button>
                        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#172033]">
                            Clinical Screening Report
                        </h1>
                        <p className="mt-1 text-sm text-[#667085]">
                            AI-assisted health screening summary from your voice session.
                        </p>
                    </div>

                    <Button
                        onClick={() => navigate("/")}
                        size="lg"
                        className="gap-2 rounded-2xl bg-[#0F766E] text-white hover:bg-[#0D6E66] shadow-sm font-semibold text-sm self-start sm:self-auto"
                    >
                        <Plus className="size-4" /> New Screening
                    </Button>
                </header>

                {notFound ? (
                    <div className="flex flex-col items-center justify-center gap-4 rounded-3xl border border-slate-200 bg-white p-16 text-center shadow-sm">
                        <AlertTriangle className="size-12 text-amber-500" />
                        <div>
                            <p className="text-xl font-bold text-[#172033]">Screening Report Not Found</p>
                            <p className="mt-1 text-sm text-[#667085]">
                                This session ID has expired or does not exist in the system.
                            </p>
                        </div>
                        <Button
                            onClick={() => navigate("/")}
                            className="mt-2 rounded-xl bg-[#0F766E] text-white hover:bg-[#0D6E66]"
                        >
                            Start New Screening
                        </Button>
                    </div>
                ) : !data || data.status !== "Done" ? (
                    <div className="flex flex-col items-center justify-center gap-4 rounded-3xl border border-slate-200 bg-white p-20 text-center shadow-sm">
                        <Loader2 className="size-9 animate-spin text-[#0F766E]" />
                        <div>
                            <p className="text-lg font-bold text-[#172033]">Preparing your screening summary</p>
                            <p className="mt-1 text-sm text-[#667085]">
                                We're organizing the information from your conversation…
                            </p>
                        </div>
                    </div>
                ) : (
                    <div className="flex flex-col gap-6">
                        {/* 1. Hero Patient Summary Card */}
                        <section className="rounded-3xl border border-slate-200/90 bg-white p-6 sm:p-8 shadow-sm">
                            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-6 border-b border-slate-100 pb-6">
                                <div className="flex items-center gap-4">
                                    <div className="grid size-14 place-items-center rounded-2xl bg-teal-50 text-[#0F766E] font-bold text-2xl border border-teal-100">
                                        {avatarInitial}
                                    </div>
                                    <div>
                                        <div className="flex items-center gap-3">
                                            <h2 className="text-2xl font-bold text-[#172033]">{patientName}</h2>
                                            {completenessBadge}
                                        </div>
                                        <p className="mt-1 text-xs text-[#667085] flex items-center gap-3">
                                            <span className="flex items-center gap-1">
                                                <Languages className="size-3.5" /> {report?.languageUsed || "English"}
                                            </span>
                                            <span>•</span>
                                            <span className="flex items-center gap-1">
                                                <Clock className="size-3.5" /> Completed Aug 11, 2026
                                            </span>
                                        </p>
                                    </div>
                                </div>

                                <div className="text-left sm:text-right">
                                    <span className="text-xs uppercase font-semibold text-[#667085] tracking-wider">
                                        Primary Concern
                                    </span>
                                    <p className="text-lg font-bold text-[#172033] mt-0.5">
                                        {report?.chiefComplaint || "Not provided"}
                                    </p>
                                </div>
                            </div>

                            {/* Compact Metadata Row */}
                            <div className="flex flex-wrap gap-6 pt-5 text-xs text-[#667085]">
                                <div className="flex items-center gap-1.5">
                                    <Clock className="size-4 text-slate-400" />
                                    <span>Duration: <strong className="text-[#172033]">02:41</strong></span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                    <MessageCircle className="size-4 text-slate-400" />
                                    <span>Messages: <strong className="text-[#172033]">{cleanTranscript.length} exchanges</strong></span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                    <Activity className="size-4 text-slate-400" />
                                    <span>Status: <strong className="text-[#172033]">{completeness}</strong></span>
                                </div>
                            </div>
                        </section>

                        {/* 2. Key Metrics Row (3 Cards) */}
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                            {/* Primary Concern */}
                            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                                <span className="text-xs uppercase font-semibold text-[#667085] tracking-wider flex items-center gap-1.5">
                                    <Activity className="size-4 text-teal-600" /> Primary Concern
                                </span>
                                <p className="mt-3 text-lg font-bold text-[#172033]">
                                    {report?.chiefComplaint || "Not provided"}
                                </p>
                            </div>

                            {/* Duration */}
                            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                                <span className="text-xs uppercase font-semibold text-[#667085] tracking-wider flex items-center gap-1.5">
                                    <Clock className="size-4 text-amber-500" /> Duration
                                </span>
                                <p className="mt-3 text-lg font-bold text-[#172033]">
                                    {report?.duration || "Not provided"}
                                </p>
                            </div>

                            {/* Severity Visualization */}
                            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                                <span className="text-xs uppercase font-semibold text-[#667085] tracking-wider flex items-center gap-1.5">
                                    <HelpCircle className="size-4 text-indigo-500" /> Reported Severity
                                </span>
                                <div className="mt-3 flex items-baseline justify-between">
                                    <p className="text-lg font-bold text-[#172033]">
                                        {report?.severity || "Not provided"}
                                    </p>
                                    {score !== null && score !== undefined && (
                                        <span className="text-xs font-semibold text-[#667085]">{score} / 10</span>
                                    )}
                                </div>

                                {/* Severity Horizontal Scale Bar */}
                                {score !== null && score !== undefined && (
                                    <div className="mt-3">
                                        <div className="relative h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                                            <div
                                                className={cn(
                                                    "h-full rounded-full transition-all duration-500",
                                                    score >= 8
                                                        ? "bg-red-500"
                                                        : score >= 5
                                                        ? "bg-amber-500"
                                                        : "bg-teal-500"
                                                )}
                                                style={{ width: `${Math.min(100, (score / 10) * 100)}%` }}
                                            />
                                        </div>
                                        <div className="mt-1 flex justify-between text-[10px] text-[#667085]">
                                            <span>0 Mild</span>
                                            <span>5 Moderate</span>
                                            <span>10 Severe</span>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* 3. Two-Column Dashboard Section: Screening Summary & Status */}
                        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                            {/* Screening Summary (2 cols) */}
                            <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#667085] flex items-center gap-2 mb-3">
                                    <FileText className="size-4 text-teal-600" /> Screening Summary
                                </h3>
                                <p className="text-sm leading-relaxed text-[#172033] whitespace-pre-wrap">
                                    {data.summary || report?.clinicalSummary || "The screening captured basic symptom information but did not establish a medical diagnosis."}
                                </p>
                            </div>

                            {/* Screening Priority / Status (1 col) */}
                            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm flex flex-col justify-between">
                                <div>
                                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#667085] mb-3">
                                        Screening Priority
                                    </h3>
                                    <div className={cn("inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold uppercase tracking-wide", triageBadgeClass)}>
                                        {triageIcon}
                                        <span>{triage}</span>
                                    </div>
                                    <p className="mt-3 text-xs leading-relaxed text-[#667085]">
                                        Based only on the information reported during this screening.
                                    </p>
                                </div>

                                <div className="mt-4 rounded-xl border border-slate-100 bg-slate-50/80 p-3 text-[11px] text-[#667085]">
                                    <strong>Note:</strong> This priority is an AI-generated screening aid, not a medical diagnosis.
                                </div>
                            </div>
                        </div>

                        {/* 4. Symptoms & Reported Negatives */}
                        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#667085] mb-4">
                                Symptoms Reported & Negatives
                            </h3>
                            <div className="flex flex-wrap items-center gap-2">
                                {report?.associatedSymptoms && report.associatedSymptoms.length > 0 ? (
                                    report.associatedSymptoms.map((sym, i) => (
                                        <span key={i} className="inline-flex items-center rounded-xl bg-teal-50 border border-teal-200/60 px-3.5 py-1.5 text-xs font-semibold text-[#0F766E]">
                                            ● {sym}
                                        </span>
                                    ))
                                ) : (
                                    <span className="text-xs text-[#667085] italic">No associated symptoms reported.</span>
                                )}

                                {report?.negatedSymptoms && report.negatedSymptoms.map((neg, i) => (
                                    <span key={i} className="inline-flex items-center rounded-xl bg-slate-100 border border-slate-200 px-3.5 py-1.5 text-xs font-medium text-slate-700">
                                        ✓ {neg}
                                    </span>
                                ))}
                            </div>
                        </div>

                        {/* 5. Screening Progress & Missing Information Grid */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                            {/* Progress Checklist */}
                            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#667085] mb-4">
                                    Screening Progress
                                </h3>
                                <div className="flex flex-col gap-2.5 text-xs">
                                    <div className="flex items-center justify-between py-1 border-b border-slate-100">
                                        <span className="text-[#172033] font-medium">Basic information</span>
                                        <CheckCircle2 className="size-4 text-emerald-600" />
                                    </div>
                                    <div className="flex items-center justify-between py-1 border-b border-slate-100">
                                        <span className="text-[#172033] font-medium">Primary concern</span>
                                        {report?.chiefComplaint && report.chiefComplaint !== "Not provided" ? (
                                            <CheckCircle2 className="size-4 text-emerald-600" />
                                        ) : (
                                            <XCircle className="size-4 text-slate-300" />
                                        )}
                                    </div>
                                    <div className="flex items-center justify-between py-1 border-b border-slate-100">
                                        <span className="text-[#172033] font-medium">Duration</span>
                                        {report?.duration && report.duration !== "Not provided" ? (
                                            <CheckCircle2 className="size-4 text-emerald-600" />
                                        ) : (
                                            <XCircle className="size-4 text-slate-300" />
                                        )}
                                    </div>
                                    <div className="flex items-center justify-between py-1 border-b border-slate-100">
                                        <span className="text-[#172033] font-medium">Severity</span>
                                        {report?.severity && report.severity !== "Not provided" ? (
                                            <CheckCircle2 className="size-4 text-emerald-600" />
                                        ) : (
                                            <XCircle className="size-4 text-slate-300" />
                                        )}
                                    </div>
                                    <div className="flex items-center justify-between py-1">
                                        <span className="text-[#172033] font-medium">Related symptoms</span>
                                        {report?.associatedSymptoms && report.associatedSymptoms.length > 0 ? (
                                            <CheckCircle2 className="size-4 text-emerald-600" />
                                        ) : (
                                            <XCircle className="size-4 text-slate-300" />
                                        )}
                                    </div>
                                </div>
                            </div>

                            {/* Missing Information Card */}
                            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#667085] mb-4">
                                    Information Not Collected
                                </h3>
                                {report?.infoNotCollected && report.infoNotCollected.length > 0 ? (
                                    <div className="flex flex-col gap-2 text-xs">
                                        {report.infoNotCollected.map((item, i) => (
                                            <div key={i} className="flex items-center gap-2 text-[#667085]">
                                                <XCircle className="size-3.5 text-slate-400" />
                                                <span>{item}</span>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="text-xs text-emerald-700 font-medium flex items-center gap-1.5">
                                        <CheckCircle2 className="size-4 text-emerald-600" /> All core screening fields were captured.
                                    </p>
                                )}
                            </div>
                        </div>

                        {/* 6. Follow-up Considerations */}
                        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#667085] mb-3">
                                Follow-up Considerations
                            </h3>
                            <div className="flex flex-col gap-2 text-xs text-[#172033]">
                                {report?.followUpConsiderations && report.followUpConsiderations.length > 0 ? (
                                    report.followUpConsiderations.map((point, i) => (
                                        <div key={i} className="flex items-start gap-2">
                                            <span className="text-teal-600 font-bold">•</span>
                                            <span>{point}</span>
                                        </div>
                                    ))
                                ) : (
                                    <p className="text-[#667085]">No urgent concerns identified from reported information.</p>
                                )}
                            </div>
                        </div>

                        {/* 7. Clean Conversation Dialogue Transcript */}
                        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                            <div className="flex items-center justify-between mb-5 border-b border-slate-100 pb-3">
                                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#667085] flex items-center gap-2">
                                    <MessageCircle className="size-4 text-teal-600" /> Conversation Dialogue
                                </h3>
                                <span className="text-xs text-[#667085] font-medium">
                                    {cleanTranscript.length} messages
                                </span>
                            </div>

                            <div className="flex flex-col gap-4">
                                {cleanTranscript.length === 0 ? (
                                    <p className="text-xs text-[#667085] italic">
                                        No dialogue messages were recorded for this call.
                                    </p>
                                ) : (
                                    cleanTranscript.map((m, i) => {
                                        const isAi = m.type === "Assistant";
                                        return (
                                            <div
                                                key={i}
                                                className={cn(
                                                    "flex gap-3",
                                                    isAi ? "justify-start" : "flex-row-reverse"
                                                )}
                                            >
                                                <div
                                                    className={cn(
                                                        "grid size-8 shrink-0 place-items-center rounded-xl text-xs font-bold",
                                                        isAi
                                                            ? "bg-teal-50 text-[#0F766E] border border-teal-200"
                                                            : "bg-slate-800 text-white"
                                                    )}
                                                >
                                                    {isAi ? <Bot className="size-4" /> : <User className="size-4" />}
                                                </div>
                                                <div
                                                    className={cn(
                                                        "max-w-[80%] rounded-2xl px-4 py-3 text-xs leading-relaxed shadow-2xs",
                                                        isAi
                                                            ? "rounded-tl-xs bg-[#F7F9FC] border border-slate-200/70 text-[#172033]"
                                                            : "rounded-tr-xs bg-[#0F766E] text-white font-medium"
                                                    )}
                                                >
                                                    <div className="text-[10px] font-bold uppercase tracking-wider mb-1 opacity-70">
                                                        {isAi ? "Aarogya AI" : patientName}
                                                    </div>
                                                    {m.content}
                                                </div>
                                            </div>
                                        );
                                    })
                                )}
                            </div>
                        </section>

                        {/* 8. Medical Disclaimer Footer */}
                        <footer className="mt-4 text-center text-xs text-[#667085] border-t border-slate-200/60 pt-6">
                            <p>
                                Aarogya AI provides AI-assisted health screening for informational purposes only. It does not provide a medical diagnosis or replace professional medical care.
                            </p>
                        </footer>
                    </div>
                )}
            </div>
        </main>
    );
}
