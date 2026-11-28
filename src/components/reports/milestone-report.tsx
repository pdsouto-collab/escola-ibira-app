"use client";

import { useEffect, useMemo, useState } from "react";
import { Student } from "@/types/student";
import { Progress } from "@/components/ui/progress";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
    Circle,
    Search,
    ChevronDown,
    ChevronUp,
    FileText,
    MessageSquare,
    Loader2,
    RotateCcw,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { getListBncc } from "@/services/bncc.service";
import { LibraryItem } from "@/types/library-item";
import { AssessmentService } from "@/services/assessment.service";
import { Assessment } from "@/types/assessment";
import { getKnowledgeTrees } from "@/services/knowledge.service";
import { KnowledgeNode } from "@/types/knowledge-node";
import {
    buildCurriculumReport,
    CurriculumItemStatus,
    CurriculumReportFilter,
    CurriculumReportItem,
} from "@/lib/curriculum-report";

const labels = ["Muda", "Broto", "Jovem", "Adulta", "Com frutos"];
const DEFAULT_VISIBLE_ITEMS = 8;

const TreeIcon = ({ rating, size = "sm" }: { rating: number; size?: "sm" | "md" }) => {
    const sizeClass = size === "sm" ? "w-6 h-6" : "w-8 h-8";

    switch (rating) {
        case 1:
            return (
                <svg viewBox="0 0 60 80" className={sizeClass} fill="none">
                    <rect x="28" y="44" width="4" height="30" rx="2" fill="#92400e" />
                    <path d="M29 48 Q18 38 22 28 Q30 36 29 48Z" fill="#16a34a" />
                    <path d="M31 48 Q42 38 38 28 Q30 36 31 48Z" fill="#22c55e" />
                </svg>
            );
        case 2:
            return (
                <svg viewBox="0 0 60 80" className={sizeClass} fill="none">
                    <rect x="27.5" y="38" width="5" height="36" rx="2.5" fill="#78350f" />
                    <ellipse cx="30" cy="28" rx="10" ry="13" fill="#16a34a" />
                    <path d="M27 40 Q10 30 14 16 Q26 26 27 40Z" fill="#22c55e" />
                    <path d="M33 40 Q50 30 46 16 Q34 26 33 40Z" fill="#15803d" />
                </svg>
            );
        case 3:
            return (
                <svg viewBox="0 0 60 80" className={sizeClass} fill="none">
                    <path d="M24 74 Q26 62 27 50 L33 50 Q34 62 36 74Z" fill="#78350f" />
                    <ellipse cx="30" cy="36" rx="18" ry="20" fill="#16a34a" />
                    <ellipse cx="26" cy="28" rx="10" ry="12" fill="#22c55e" opacity="0.7" />
                </svg>
            );
        case 4:
            return (
                <svg viewBox="0 0 60 80" className={sizeClass} fill="none">
                    <path d="M22 74 Q24 56 26 46 L34 46 Q36 56 38 74Z" fill="#78350f" />
                    <ellipse cx="30" cy="30" rx="22" ry="22" fill="#15803d" />
                    <ellipse cx="25" cy="22" rx="13" ry="14" fill="#22c55e" opacity="0.7" />
                </svg>
            );
        case 5:
            return (
                <svg viewBox="0 0 60 80" className={sizeClass} fill="none">
                    <path d="M22 74 Q24 56 26 44 L34 44 Q36 56 38 74Z" fill="#78350f" />
                    <ellipse cx="30" cy="28" rx="24" ry="23" fill="#15803d" />
                    <circle cx="19" cy="34" r="4.5" fill="#dc2626" />
                    <circle cx="30" cy="12" r="4" fill="#dc2626" />
                    <circle cx="41" cy="32" r="4.5" fill="#dc2626" />
                </svg>
            );
        default:
            return <Circle className="w-5 h-5 text-slate-300" />;
    }
};

interface MilestoneReportProps {
    student: Student | undefined;
    filter?: CurriculumReportFilter;
    period?: string;
    year?: string;
    libraryItems?: LibraryItem[];
    assessments?: Assessment[];
    skillsTree?: KnowledgeNode[];
    contentsTree?: KnowledgeNode[];
}

type KindFilter = "all" | "skill" | "content";
type StatusFilter = "all" | "assessed" | CurriculumItemStatus;

export function MilestoneReport({
    student,
    filter = "all",
    period = "all",
    year = "all",
    libraryItems: libraryItemsProp,
    assessments: assessmentsProp,
    skillsTree: skillsTreeProp,
    contentsTree: contentsTreeProp,
}: MilestoneReportProps) {
    const effYear =
        year !== "all"
            ? year
            : period !== "all" && /\d{4}/.test(period)
              ? period.split(" / ")[1] || period
              : "all";

    const hasAllPreloaded =
        libraryItemsProp !== undefined &&
        assessmentsProp !== undefined &&
        skillsTreeProp !== undefined &&
        contentsTreeProp !== undefined;

    const [internalLibraryItems, setInternalLibraryItems] = useState<LibraryItem[]>([]);
    const [internalAssessments, setInternalAssessments] = useState<Assessment[]>([]);
    const [internalSkillsTree, setInternalSkillsTree] = useState<KnowledgeNode[]>([]);
    const [internalContentsTree, setInternalContentsTree] = useState<KnowledgeNode[]>([]);
    const [isLoading, setIsLoading] = useState(!hasAllPreloaded);

    const [searchQuery, setSearchQuery] = useState("");
    const [kindFilter, setKindFilter] = useState<KindFilter>("all");
    const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
    const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
    const [previewImage, setPreviewImage] = useState<{ url: string; name?: string } | null>(null);

    useEffect(() => {
        if (hasAllPreloaded) {
            setIsLoading(false);
            return;
        }
        let cancelled = false;
        async function loadData() {
            setIsLoading(true);
            try {
                const [bnccData, assessmentsData, sTree, cTree] = await Promise.all([
                    libraryItemsProp !== undefined ? Promise.resolve(libraryItemsProp) : getListBncc(),
                    assessmentsProp !== undefined ? Promise.resolve(assessmentsProp) : AssessmentService.getAll(),
                    skillsTreeProp !== undefined ? Promise.resolve(skillsTreeProp) : getKnowledgeTrees("skill"),
                    contentsTreeProp !== undefined ? Promise.resolve(contentsTreeProp) : getKnowledgeTrees("content"),
                ]);
                if (cancelled) return;
                if (libraryItemsProp === undefined) setInternalLibraryItems(bnccData || []);
                if (assessmentsProp === undefined) setInternalAssessments(assessmentsData || []);
                if (skillsTreeProp === undefined) setInternalSkillsTree(sTree || []);
                if (contentsTreeProp === undefined) setInternalContentsTree(cTree || []);
            } catch (error) {
                console.error("Erro ao carregar dados do relatório:", error);
            } finally {
                if (!cancelled) setIsLoading(false);
            }
        }
        loadData();
        return () => {
            cancelled = true;
        };
    }, [hasAllPreloaded, libraryItemsProp, assessmentsProp, skillsTreeProp, contentsTreeProp]);

    const effectiveLibraryItems = libraryItemsProp ?? internalLibraryItems;
    const effectiveAssessments = assessmentsProp ?? internalAssessments;
    const effectiveSkillsTree = skillsTreeProp ?? internalSkillsTree;
    const effectiveContentsTree = contentsTreeProp ?? internalContentsTree;

    const report = useMemo(() => {
        if (!student) return null;
        return buildCurriculumReport({
            student,
            filter,
            effYear,
            libraryItems: effectiveLibraryItems,
            assessments: effectiveAssessments,
            skillsTree: effectiveSkillsTree,
            contentsTree: effectiveContentsTree,
        });
    }, [
        student,
        filter,
        effYear,
        effectiveLibraryItems,
        effectiveAssessments,
        effectiveSkillsTree,
        effectiveContentsTree,
    ]);

    const isFiltering = searchQuery.trim().length > 0 || kindFilter !== "all" || statusFilter !== "all";

    const filteredGroups = useMemo(() => {
        if (!report) return [];
        const q = searchQuery.trim().toLowerCase();

        return report.groups
            .map(group => {
                const visibleItems = group.items.filter(item => {
                    if (kindFilter !== "all" && item.itemType !== kindFilter) return false;

                    if (statusFilter === "assessed") {
                        if (item.status === "not_assessed") return false;
                    } else if (statusFilter !== "all" && item.status !== statusFilter) {
                        return false;
                    }

                    if (q) {
                        const haystack = `${item.code || ""} ${item.name} ${item.description} ${item.subGroup} ${item.observations || ""}`.toLowerCase();
                        if (!haystack.includes(q)) return false;
                    }

                    return true;
                });

                return {
                    ...group,
                    visibleItems,
                };
            })
            .filter(group => group.visibleItems.length > 0);
    }, [report, searchQuery, kindFilter, statusFilter]);

    const getCardColor = (index: number) => {
        const colors = ["#f97316", "#3b82f6", "#10b981", "#8b5cf6", "#ec4899", "#ef4444"];
        return colors[index % colors.length];
    };

    const toggleGroupExpanded = (subject: string) => {
        setExpandedGroups(prev => ({
            ...prev,
            [subject]: !prev[subject],
        }));
    };

    const renderItemCard = (item: CurriculumReportItem, extraClassName?: string) => {
        const rating = item.rating;
        const photoAttachments = (item.attachments || []).filter(att => att.type === "photo" && att.url);
        const docAttachments = (item.attachments || []).filter(att => att.type !== "photo");

        return (
            <div
                key={item.key}
                className={cn(
                    "p-3.5 rounded-xl border transition-all print:break-inside-avoid",
                    rating
                        ? "bg-white border-slate-200 shadow-sm"
                        : "bg-slate-50/70 border-slate-200/60 text-slate-600",
                    extraClassName
                )}
            >
                <div className="flex items-start gap-3">
                    <div className="shrink-0 mt-0.5 w-8 flex flex-col items-center">
                        {rating ? (
                            <>
                                <TreeIcon rating={rating} />
                                <span className="text-[10px] font-bold text-slate-600 mt-1">{rating}/5</span>
                            </>
                        ) : (
                            <Circle className="w-5 h-5 text-slate-300 mt-0.5" />
                        )}
                    </div>

                    <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                            {item.code && (
                                <Badge variant="outline" className="font-mono text-[10px] bg-slate-50 text-slate-700 border-slate-300 px-1.5 py-0">
                                    {item.code}
                                </Badge>
                            )}
                            <Badge
                                variant="outline"
                                className={cn(
                                    "text-[10px] px-1.5 py-0 font-semibold",
                                    item.itemType === "skill"
                                        ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                                        : "bg-emerald-50 text-emerald-700 border-emerald-200"
                                )}
                            >
                                {item.itemType === "skill" ? "Habilidade" : "Competência"}
                            </Badge>
                            {rating ? (
                                <Badge
                                    variant="outline"
                                    className={cn(
                                        "text-[10px] px-1.5 py-0 font-bold uppercase tracking-wider",
                                        rating >= 3
                                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                            : "bg-amber-50 text-amber-700 border-amber-200"
                                    )}
                                >
                                    {labels[rating - 1]} • {rating >= 3 ? "Consolidada" : "Em desenv."}
                                </Badge>
                            ) : (
                                <span className="text-[10px] text-slate-400 font-medium">Não avaliada</span>
                            )}
                            {!item.fromBaseTree && (
                                <Badge variant="outline" className="text-[10px] px-1.5 py-0 bg-sky-50 text-sky-700 border-sky-200">
                                    Avaliada em projeto/sessão
                                </Badge>
                            )}
                        </div>

                        <p
                            className={cn(
                                "text-sm leading-snug",
                                rating ? "text-slate-900 font-bold" : "text-slate-700 font-semibold"
                            )}
                        >
                            {item.name}
                        </p>

                        {item.description && (
                            <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-wrap break-words">
                                {item.description}
                            </p>
                        )}

                        {item.observations && (
                            <div className="mt-2 rounded-lg bg-slate-50 border border-slate-200/80 px-3 py-2 text-xs text-slate-700">
                                <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                                    <MessageSquare className="w-3 h-3" />
                                    Observação docente
                                    {item.assessedAt && (
                                        <span className="font-normal text-slate-400">
                                            • {new Date(item.assessedAt).toLocaleDateString("pt-BR")}
                                        </span>
                                    )}
                                </div>
                                <p className="whitespace-pre-wrap break-words leading-relaxed">{item.observations}</p>
                            </div>
                        )}

                        {(photoAttachments.length > 0 || docAttachments.length > 0) && (
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                                {photoAttachments.slice(0, 4).map((att, attIdx) => (
                                    <button
                                        key={att.id || attIdx}
                                        type="button"
                                        onClick={() => setPreviewImage({ url: att.url, name: att.name })}
                                        className="w-12 h-12 rounded-lg overflow-hidden border border-slate-200 hover:border-indigo-400 transition-colors shrink-0 bg-slate-100"
                                        title={att.name || "Visualizar evidência"}
                                    >
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img
                                            src={att.url}
                                            alt={att.name || "Evidência"}
                                            className="w-full h-full object-cover"
                                        />
                                    </button>
                                ))}
                                {photoAttachments.length > 4 && (
                                    <span className="text-[11px] font-bold text-slate-600 bg-slate-100 border border-slate-200 px-2 py-1 rounded-md">
                                        +{photoAttachments.length - 4} fotos
                                    </span>
                                )}
                                {docAttachments.length > 0 && (
                                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 bg-slate-100 border border-slate-200 px-2 py-1 rounded-md">
                                        <FileText className="w-3 h-3" />
                                        {docAttachments.length} {docAttachments.length === 1 ? "documento" : "documentos"}
                                    </span>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        );
    };

    if (!student) return null;

    if (isLoading && !hasAllPreloaded) {
        return (
            <div className="w-full h-40 flex items-center justify-center text-slate-400 bg-slate-50 rounded-xl border border-dashed gap-2">
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>Carregando habilidades e competências...</span>
            </div>
        );
    }

    if (!report || report.groups.length === 0) {
        return (
            <div className="empty-state w-full h-40 flex items-center justify-center text-slate-400 bg-slate-50 rounded-xl border border-dashed">
                Nenhuma habilidade ou competência atribuída a este grupo
            </div>
        );
    }

    const { summary } = report;

    return (
        <div className="space-y-6">
            {/* Interactive Filter Toolbar (hidden on print) */}
            <div className="print:hidden bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-3">
                <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
                    <div className="relative flex-1">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <Input
                            value={searchQuery}
                            onChange={e => setSearchQuery(e.target.value)}
                            placeholder="Buscar por código, habilidade, competência ou área..."
                            className="pl-9 bg-slate-50/70 border-slate-200"
                        />
                    </div>
                    {isFiltering && (
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                                setSearchQuery("");
                                setKindFilter("all");
                                setStatusFilter("all");
                            }}
                            className="gap-1.5 text-xs shrink-0"
                        >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Limpar filtros
                        </Button>
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">Tipo:</span>
                    {(
                        [
                            { id: "all", label: `Todos (${summary.totalProposed})` },
                            { id: "skill", label: `Habilidades (${summary.skillsProposed})` },
                            { id: "content", label: `Competências (${summary.competenciesProposed})` },
                        ] as { id: KindFilter; label: string }[]
                    ).map(opt => (
                        <button
                            key={opt.id}
                            type="button"
                            onClick={() => setKindFilter(opt.id)}
                            className={cn(
                                "text-xs font-semibold px-2.5 py-1 rounded-full border transition-colors",
                                kindFilter === opt.id
                                    ? "bg-slate-800 text-white border-slate-800"
                                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                            )}
                        >
                            {opt.label}
                        </button>
                    ))}

                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 ml-2 mr-1">Status:</span>
                    {(
                        [
                            { id: "all", label: "Todas" },
                            { id: "assessed", label: `Avaliadas (${summary.totalAssessed})` },
                            { id: "consolidated", label: `Consolidadas (${summary.totalConsolidated})` },
                            { id: "in_progress", label: `Em desenvolvimento (${summary.totalInProgress})` },
                            { id: "not_assessed", label: `Não avaliadas (${summary.totalNotAssessed})` },
                        ] as { id: StatusFilter; label: string }[]
                    ).map(opt => (
                        <button
                            key={opt.id}
                            type="button"
                            onClick={() => setStatusFilter(opt.id)}
                            className={cn(
                                "text-xs font-semibold px-2.5 py-1 rounded-full border transition-colors",
                                statusFilter === opt.id
                                    ? "bg-indigo-600 text-white border-indigo-600"
                                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                            )}
                        >
                            {opt.label}
                        </button>
                    ))}
                </div>
            </div>

            {filteredGroups.length === 0 ? (
                <div className="w-full py-12 flex flex-col items-center justify-center text-slate-500 bg-slate-50 rounded-xl border border-dashed gap-3">
                    <p className="text-sm font-medium">Nenhum item encontrado com os filtros aplicados.</p>
                    <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                            setSearchQuery("");
                            setKindFilter("all");
                            setStatusFilter("all");
                        }}
                    >
                        Limpar filtros da trilha
                    </Button>
                </div>
            ) : (
                <div className="grid gap-8 md:grid-cols-1 lg:grid-cols-2">
                    {filteredGroups.map((group, idx) => {
                        const isExpanded = Boolean(expandedGroups[group.subject]);
                        const shouldTruncateScreen = !isFiltering && !isExpanded && group.visibleItems.length > DEFAULT_VISIBLE_ITEMS;
                        const primaryItems = shouldTruncateScreen
                            ? group.visibleItems.slice(0, DEFAULT_VISIBLE_ITEMS)
                            : group.visibleItems;
                        const extraPrintItems = shouldTruncateScreen
                            ? group.visibleItems.slice(DEFAULT_VISIBLE_ITEMS)
                            : [];

                        return (
                            <Card
                                key={group.subject}
                                className="overflow-hidden border-2 flex flex-col h-full shadow-sm"
                                style={{ borderColor: getCardColor(idx) }}
                            >
                                <CardHeader className="bg-slate-50/50 pb-3 border-b border-slate-100">
                                    <CardTitle className="text-lg font-bold flex flex-wrap justify-between items-center gap-2 text-slate-800">
                                        <span className="truncate">{group.subject}</span>
                                        <div className="flex items-center gap-1.5 shrink-0">
                                            {group.emDesenvolvimento > 0 && (
                                                <span className="text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                                                    +{group.emDesenvolvimento} em desenv.
                                                </span>
                                            )}
                                            <span className="text-xs font-semibold text-slate-600 bg-white px-2.5 py-0.5 rounded-full border shadow-xs">
                                                {group.desenvolvido}/{group.proposto} consolidadas ({group.progress}%)
                                            </span>
                                        </div>
                                    </CardTitle>
                                    <Progress
                                        value={group.progress}
                                        className="h-2.5 mt-2 bg-slate-200"
                                        indicatorColor={getCardColor(idx)}
                                    />
                                </CardHeader>

                                <CardContent className="pt-4 space-y-3 flex-1">
                                    {primaryItems.map(item => renderItemCard(item))}

                                    {extraPrintItems.length > 0 && (
                                        <div className="hidden print:block space-y-3">
                                            {extraPrintItems.map(item => renderItemCard(item))}
                                        </div>
                                    )}

                                    {!isFiltering && group.visibleItems.length > DEFAULT_VISIBLE_ITEMS && (
                                        <div className="pt-1 print:hidden">
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                onClick={() => toggleGroupExpanded(group.subject)}
                                                className="w-full text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 gap-1.5"
                                            >
                                                {isExpanded ? (
                                                    <>
                                                        <ChevronUp className="w-4 h-4" />
                                                        Mostrar menos
                                                    </>
                                                ) : (
                                                    <>
                                                        <ChevronDown className="w-4 h-4" />
                                                        Mostrar todas ({group.visibleItems.length})
                                                    </>
                                                )}
                                            </Button>
                                        </div>
                                    )}
                                </CardContent>
                            </Card>
                        );
                    })}
                </div>
            )}

            <Dialog open={Boolean(previewImage)} onOpenChange={open => !open && setPreviewImage(null)}>
                <DialogContent className="max-w-3xl">
                    <DialogHeader>
                        <DialogTitle>{previewImage?.name || "Evidência da Avaliação"}</DialogTitle>
                    </DialogHeader>
                    {previewImage && (
                        <div className="w-full max-h-[75vh] flex items-center justify-center bg-slate-50 rounded-xl overflow-hidden">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                                src={previewImage.url}
                                alt={previewImage.name || "Evidência"}
                                className="max-w-full max-h-[72vh] object-contain"
                            />
                        </div>
                    )}
                </DialogContent>
            </Dialog>
        </div>
    );
}
