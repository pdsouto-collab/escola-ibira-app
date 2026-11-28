"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { TreeRatingPicker } from "@/components/assessment/tree-rating-picker";
import { AssessmentService } from "@/services/assessment.service";
import { Assessment } from "@/types/assessment";
import { AssessmentAttachment } from "@/types/assessment-attachment";
import { KnowledgeNode } from "@/types/knowledge-node";
import { LibraryItem } from "@/types/library-item";
import { Project } from "@/types/project";
import { SchoolClass } from "@/types/school-class";
import { Student } from "@/types/student";
import { ACCEPTED_IMAGE_TYPES, compressImage, isImageFile } from "@/lib/image-compressor";
import {
    Camera,
    CheckSquare,
    FileUp,
    FolderKanban,
    GraduationCap,
    Loader2,
    Lock,
    Search,
    Sparkles,
    X,
} from "lucide-react";

const MAX_COMMON_ATTACHMENTS = 10;
const MAX_ITEM_ATTACHMENTS = 3;
const SPECIFIC_NOTE_MARKER = "\n\nObservação específica:\n";

function combineBatchObservation(common: string, specific: string): string {
    const c = (common || "").trim();
    const s = (specific || "").trim();
    if (c && s) {
        if (s === c || s.startsWith(c)) {
            return s;
        }
        return `${c}${SPECIFIC_NOTE_MARKER}${s}`;
    }
    return c || s;
}

async function processAttachmentFiles(
    files: File[],
    currentCount: number,
    maxLimit: number,
    limitLabel: string
): Promise<AssessmentAttachment[]> {
    if (files.length === 0) return [];
    if (currentCount >= maxLimit) {
        toast.error(`Limite máximo de ${maxLimit} ${limitLabel} já atingido.`);
        return [];
    }

    const available = maxLimit - currentCount;
    const filesToProcess = files.slice(0, available);
    if (files.length > available) {
        toast.warning(`Somente ${available} anexo(s) restante(s) foram adicionados (máx. ${maxLimit}).`);
    }

    const toastId = toast.loading("Processando evidências...");
    const added: AssessmentAttachment[] = [];
    const failed: string[] = [];

    try {
        for (const file of filesToProcess) {
            if (isImageFile(file)) {
                try {
                    const url = await compressImage(file, 900, 0.68);
                    added.push({
                        id: crypto.randomUUID(),
                        type: "photo",
                        url,
                        name: file.name,
                        capturedAt: new Date().toISOString(),
                    });
                } catch {
                    failed.push(file.name);
                }
            } else {
                try {
                    const url = await new Promise<string>((resolve, reject) => {
                        const reader = new FileReader();
                        reader.onload = () =>
                            typeof reader.result === "string"
                                ? resolve(reader.result)
                                : reject(new Error("Arquivo vazio"));
                        reader.onerror = () => reject(new Error("Erro ao ler arquivo"));
                        reader.readAsDataURL(file);
                    });
                    added.push({
                        id: crypto.randomUUID(),
                        type: "document",
                        url,
                        name: file.name,
                        capturedAt: new Date().toISOString(),
                    });
                } catch {
                    failed.push(file.name);
                }
            }
        }

        if (failed.length > 0) {
            toast.error(`Não foi possível anexar: ${failed.join(", ")}`, { id: toastId });
        } else if (added.length > 0) {
            toast.success(`${added.length} evidência(s) adicionada(s).`, { id: toastId });
        } else {
            toast.dismiss(toastId);
        }
    } catch {
        toast.error("Erro ao processar evidências.", { id: toastId });
    }

    return added;
}

interface BatchAssessmentDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    student: Student | null;
    studentClass?: SchoolClass;
    skillsTree: KnowledgeNode[];
    contentsTree: KnowledgeNode[];
    initialTab: "skill" | "content";
    libraryItems: LibraryItem[];
    existingAssessments: Assessment[];
    projects: Project[];
    selectedProjectId: string;
    selectedYear: string;
    initialMacroId?: string;
    initialMescladoId?: string;
    onSaved: () => void;
}

interface FlattenedMicroNode {
    node: KnowledgeNode;
    macroId: string;
    macroName: string;
    mescladoId?: string;
    mescladoName?: string;
    refCode?: string;
    subGroup?: string;
    fullDescription: string;
    matchKeys: Set<string>;
}

interface DraftItemState {
    selected: boolean;
    rating?: 1 | 2 | 3 | 4 | 5;
    observation: string;
    attachments: AssessmentAttachment[];
    assessmentId?: string;
}

function resolveLibraryItem(
    node: KnowledgeNode,
    byId: Map<string, LibraryItem>,
    byCode: Map<string, LibraryItem>
): LibraryItem | undefined {
    const key = node.libraryItemId?.trim().toLowerCase();
    if (!key) return undefined;
    return byId.get(key) || byCode.get(key);
}

function flattenMicroNodes(
    tree: KnowledgeNode[],
    byId: Map<string, LibraryItem>,
    byCode: Map<string, LibraryItem>
): FlattenedMicroNode[] {
    const list: FlattenedMicroNode[] = [];
    const seen = new Set<string>();

    const walk = (
        node: KnowledgeNode,
        macroId: string,
        macroName: string,
        mescladoId?: string,
        mescladoName?: string
    ) => {
        if (node.level === "micro") {
            if (!seen.has(node.id)) {
                seen.add(node.id);
                const lib = resolveLibraryItem(node, byId, byCode);
                const keys = new Set<string>([node.id.trim().toLowerCase()]);
                if (node.libraryItemId) keys.add(node.libraryItemId.trim().toLowerCase());
                if (lib?.id) keys.add(lib.id.trim().toLowerCase());
                if (lib?.code) keys.add(lib.code.trim().toLowerCase());

                list.push({
                    node,
                    macroId,
                    macroName,
                    mescladoId,
                    mescladoName,
                    refCode: lib?.code || (node.libraryItemId && !node.libraryItemId.startsWith("lib-") ? node.libraryItemId : undefined),
                    subGroup: lib?.subGroup,
                    fullDescription: lib?.description || node.description || "",
                    matchKeys: keys,
                });
            }
            return;
        }
        if (Array.isArray(node.children)) {
            const nextMescladoId = node.level === "mesclado" ? node.id : mescladoId;
            const nextMescladoName = node.level === "mesclado" ? node.name : mescladoName;
            for (const child of node.children) {
                walk(child, macroId, macroName, nextMescladoId, nextMescladoName);
            }
        }
    };

    for (const root of tree) {
        walk(root, root.id, root.name);
    }
    return list;
}

export function BatchAssessmentDialog({
    open,
    onOpenChange,
    student,
    studentClass,
    skillsTree,
    contentsTree,
    initialTab,
    libraryItems,
    existingAssessments,
    projects,
    selectedProjectId,
    selectedYear,
    initialMacroId,
    initialMescladoId,
    onSaved,
}: BatchAssessmentDialogProps) {
    const [activeTab, setActiveTab] = useState<"skill" | "content">(initialTab);
    const [searchQuery, setSearchQuery] = useState("");
    const [macroFilter, setMacroFilter] = useState<string>("all");
    const [mescladoFilter, setMescladoFilter] = useState<string>("all");
    const [projectFilter, setProjectFilter] = useState<string>(selectedProjectId || "all");
    const [onlyProjectItems, setOnlyProjectItems] = useState<boolean>(false);

    const [bulkRating, setBulkRating] = useState<1 | 2 | 3 | 4 | 5 | undefined>(undefined);
    const [commonObservation, setCommonObservation] = useState("");
    const [attachments, setAttachments] = useState<AssessmentAttachment[]>([]);
    const [drafts, setDrafts] = useState<Record<string, DraftItemState>>({});
    const [isSaving, setIsSaving] = useState(false);

    const fileInputRef = useRef<HTMLInputElement>(null);
    const itemFileInputRef = useRef<HTMLInputElement>(null);
    const activeItemUploadIdRef = useRef<string | null>(null);

    const { byId, byCode } = useMemo(() => {
        const mId = new Map<string, LibraryItem>();
        const mCode = new Map<string, LibraryItem>();
        for (const item of libraryItems || []) {
            if (!item) continue;
            if (item.id) mId.set(item.id.trim().toLowerCase(), item);
            if (item.code) mCode.set(item.code.trim().toLowerCase(), item);
        }
        return { byId: mId, byCode: mCode };
    }, [libraryItems]);

    const currentTree = activeTab === "skill" ? skillsTree : contentsTree;

    const allMicroNodes = useMemo(
        () => flattenMicroNodes(currentTree, byId, byCode),
        [currentTree, byId, byCode]
    );

    const macroOptions = useMemo(
        () => currentTree.map((n) => ({ id: n.id, name: n.name })),
        [currentTree]
    );

    const activeProject = useMemo(
        () => (projectFilter !== "all" ? projects.find((p) => p.id === projectFilter) : undefined),
        [projectFilter, projects]
    );

    const activeProjectKeys = useMemo(() => {
        const s = new Set<string>();
        if (!activeProject) return s;
        for (const id of activeProject.bnccSkillIds || []) {
            if (typeof id === "string") s.add(id.trim().toLowerCase());
        }
        for (const id of activeProject.contentIds || []) {
            if (typeof id === "string") s.add(id.trim().toLowerCase());
        }
        return s;
    }, [activeProject]);

    const studentAssessmentsByNode = useMemo(() => {
        const map = new Map<string, Assessment>();
        if (!student) return map;
        const sorted = [...(existingAssessments || [])].sort(
            (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
        );
        for (const item of allMicroNodes) {
            const found = sorted.find((a) => {
                if (a.scope !== "student" || a.studentId !== student.id) return false;
                if (projectFilter !== "all") {
                    if (a.projectId && a.projectId !== projectFilter) return false;
                }
                const kId = a.knowledgeNodeId?.trim().toLowerCase();
                return Boolean(kId && item.matchKeys.has(kId));
            });
            if (found) map.set(item.node.id, found);
        }
        return map;
    }, [student, existingAssessments, allMicroNodes, projectFilter]);

    useEffect(() => {
        if (!open) return;
        setActiveTab(initialTab);
        setSearchQuery("");
        setMacroFilter(initialMacroId || "all");
        setMescladoFilter(initialMescladoId || "all");
        setProjectFilter(selectedProjectId || "all");
        setOnlyProjectItems(Boolean(selectedProjectId && selectedProjectId !== "all"));
        setBulkRating(undefined);
        setCommonObservation("");
        setAttachments([]);
        setDrafts({});
    }, [open, initialTab, initialMacroId, initialMescladoId, selectedProjectId]);

    const filteredNodes = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return allMicroNodes.filter((item) => {
            if (macroFilter !== "all" && item.macroId !== macroFilter) return false;
            if (mescladoFilter !== "all" && item.mescladoId !== mescladoFilter) return false;
            if (onlyProjectItems && activeProject) {
                let inProj = false;
                for (const k of item.matchKeys) {
                    if (activeProjectKeys.has(k)) {
                        inProj = true;
                        break;
                    }
                }
                if (!inProj) return false;
            }
            if (!q) return true;
            return (
                item.node.name.toLowerCase().includes(q) ||
                item.fullDescription.toLowerCase().includes(q) ||
                item.macroName.toLowerCase().includes(q) ||
                (item.mescladoName && item.mescladoName.toLowerCase().includes(q)) ||
                (item.refCode && item.refCode.toLowerCase().includes(q))
            );
        });
    }, [
        allMicroNodes,
        macroFilter,
        mescladoFilter,
        onlyProjectItems,
        activeProject,
        activeProjectKeys,
        searchQuery,
    ]);

    const getExistingForNode = (nodeId: string) => studentAssessmentsByNode.get(nodeId);

    const toggleSelectNode = (item: FlattenedMicroNode) => {
        const existing = getExistingForNode(item.node.id);
        setDrafts((prev) => {
            const current = prev[item.node.id];
            const nextSelected = !(current?.selected ?? false);
            return {
                ...prev,
                [item.node.id]: {
                    selected: nextSelected,
                    rating:
                        current?.rating ??
                        (existing?.rating as 1 | 2 | 3 | 4 | 5 | undefined) ??
                        bulkRating,
                    observation:
                        current?.observation !== undefined
                            ? current.observation
                            : existing?.observations || "",
                    attachments: current?.attachments || [],
                    assessmentId: current?.assessmentId ?? existing?.id,
                },
            };
        });
    };

    const setItemRating = (item: FlattenedMicroNode, rating?: 1 | 2 | 3 | 4 | 5) => {
        const existing = getExistingForNode(item.node.id);
        setDrafts((prev) => {
            const current = prev[item.node.id];
            return {
                ...prev,
                [item.node.id]: {
                    selected: rating !== undefined ? true : Boolean(current?.selected),
                    rating,
                    observation:
                        current?.observation !== undefined
                            ? current.observation
                            : existing?.observations || "",
                    attachments: current?.attachments || [],
                    assessmentId: current?.assessmentId ?? existing?.id,
                },
            };
        });
    };

    const setItemObservation = (item: FlattenedMicroNode, obs: string) => {
        const existing = getExistingForNode(item.node.id);
        setDrafts((prev) => {
            const current = prev[item.node.id];
            return {
                ...prev,
                [item.node.id]: {
                    selected: true,
                    rating: current?.rating ?? (existing?.rating as 1 | 2 | 3 | 4 | 5 | undefined),
                    observation: obs,
                    attachments: current?.attachments || [],
                    assessmentId: current?.assessmentId ?? existing?.id,
                },
            };
        });
    };

    const removeItemAttachment = (nodeId: string, attId: string) => {
        setDrafts((prev) => {
            const current = prev[nodeId];
            if (!current) return prev;
            return {
                ...prev,
                [nodeId]: {
                    ...current,
                    attachments: current.attachments.filter((a) => a.id !== attId),
                },
            };
        });
    };

    const handleSelectAllFiltered = () => {
        setDrafts((prev) => {
            const next = { ...prev };
            for (const item of filteredNodes) {
                const current = next[item.node.id];
                const existing = getExistingForNode(item.node.id);
                next[item.node.id] = {
                    selected: true,
                    rating:
                        current?.rating ??
                        (existing?.rating as 1 | 2 | 3 | 4 | 5 | undefined) ??
                        bulkRating,
                    observation:
                        current?.observation !== undefined
                            ? current.observation
                            : existing?.observations || "",
                    attachments: current?.attachments || [],
                    assessmentId: current?.assessmentId ?? existing?.id,
                };
            }
            return next;
        });
    };

    const handleClearSelection = () => {
        setDrafts({});
        setBulkRating(undefined);
    };

    const handleBulkRatingChange = (rating?: 1 | 2 | 3 | 4 | 5) => {
        setBulkRating(rating);
        if (rating === undefined) return;
        setDrafts((prev) => {
            const next = { ...prev };
            let updatedAny = false;
            for (const [id, entry] of Object.entries(next)) {
                if (entry.selected) {
                    next[id] = { ...entry, rating };
                    updatedAny = true;
                }
            }
            if (!updatedAny) {
                toast.info("Nível selecionado. Marque as habilidades/competências abaixo para aplicá-lo.");
            }
            return next;
        });
    };

    const selectedEntries = useMemo(
        () => Object.entries(drafts).filter(([, state]) => state.selected),
        [drafts]
    );

    const readyEntries = useMemo(() => {
        return selectedEntries.filter(([, state]) => {
            const combinedObs = combineBatchObservation(commonObservation, state.observation);
            return state.rating !== undefined || combinedObs.length > 0;
        });
    }, [selectedEntries, commonObservation]);

    const handleCommonFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(e.target.files || []);
        e.target.value = "";
        const added = await processAttachmentFiles(
            files,
            attachments.length,
            MAX_COMMON_ATTACHMENTS,
            "evidências comuns"
        );
        if (added.length > 0) {
            setAttachments((prev) => [...prev, ...added].slice(0, MAX_COMMON_ATTACHMENTS));
        }
    };

    const handleItemFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const nodeId = activeItemUploadIdRef.current;
        const files = Array.from(e.target.files || []);
        e.target.value = "";
        if (!nodeId || files.length === 0) return;

        const existingNode = allMicroNodes.find((m) => m.node.id === nodeId);
        const existingAssessment = existingNode ? getExistingForNode(nodeId) : undefined;
        const currentCount = drafts[nodeId]?.attachments?.length ?? 0;

        const added = await processAttachmentFiles(
            files,
            currentCount,
            MAX_ITEM_ATTACHMENTS,
            "evidências específicas neste item"
        );
        if (added.length > 0) {
            setDrafts((prev) => {
                const cur = prev[nodeId];
                const nextAttachments = [...(cur?.attachments || []), ...added].slice(0, MAX_ITEM_ATTACHMENTS);
                return {
                    ...prev,
                    [nodeId]: {
                        selected: true,
                        rating:
                            cur?.rating ??
                            (existingAssessment?.rating as 1 | 2 | 3 | 4 | 5 | undefined),
                        observation:
                            cur?.observation !== undefined
                                ? cur.observation
                                : existingAssessment?.observations || "",
                        attachments: nextAttachments,
                        assessmentId: cur?.assessmentId ?? existingAssessment?.id,
                    },
                };
            });
        }
    };

    const handleSaveBatch = async (publish: boolean) => {
        if (!student || !student.id) {
            toast.error("Selecione um único aluno antes de salvar avaliações em lote.");
            return;
        }
        if (selectedEntries.length === 0) {
            toast.warning("Selecione ao menos uma habilidade ou competência.");
            return;
        }
        if (readyEntries.length !== selectedEntries.length) {
            toast.warning(
                "Todas as habilidades/competências marcadas precisam de um nível (1 a 5) ou uma observação."
            );
            return;
        }

        setIsSaving(true);
        try {
            const result = await AssessmentService.saveBatch({
                studentId: student.id,
                projectId: projectFilter !== "all" ? projectFilter : undefined,
                period: selectedYear !== "all" ? selectedYear : undefined,
                isPublished: publish,
                attachments: attachments.length > 0 ? attachments : undefined,
                items: readyEntries.map(([knowledgeNodeId, state]) => ({
                    assessmentId: state.assessmentId,
                    knowledgeNodeId,
                    studentId: student.id,
                    scope: "student" as const,
                    rating: state.rating,
                    observations: combineBatchObservation(commonObservation, state.observation),
                    attachments: state.attachments.length > 0 ? state.attachments : undefined,
                })),
            });

            toast.success(
                `${result.count} ${activeTab === "skill" ? "habilidade(s)" : "competência(s)"} ${
                    publish ? "publicada(s)" : "salva(s) como rascunho"
                } para ${student.name}!`
            );
            onSaved();
            onOpenChange(false);
        } catch (err: any) {
            toast.error(err?.message || "Erro ao salvar avaliações em lote.");
        } finally {
            setIsSaving(false);
        }
    };

    const eligibleProjects = useMemo(() => {
        return (projects || []).filter((p) => p && (p.status === "active" || p.status === "completed"));
    }, [projects]);

    return (
        <Dialog open={open} onOpenChange={(v) => !isSaving && onOpenChange(v)}>
            <DialogContent className="max-w-4xl w-[95vw] h-[90vh] flex flex-col p-0 overflow-hidden gap-0">
                {/* Hidden input shared for per-item specific attachments */}
                <input
                    ref={itemFileInputRef}
                    type="file"
                    accept={`${ACCEPTED_IMAGE_TYPES},.pdf`}
                    multiple
                    className="hidden"
                    onChange={handleItemFileChange}
                />

                {/* Header */}
                <DialogHeader className="px-6 py-4 border-b bg-gradient-to-r from-emerald-50 to-teal-50 shrink-0">
                    <div className="flex flex-wrap items-center justify-between gap-3 pr-6">
                        <div>
                            <DialogTitle className="text-emerald-950 flex items-center gap-2 text-lg">
                                <Sparkles className="w-5 h-5 text-emerald-600" />
                                Avaliação em Lote na Trilha
                            </DialogTitle>
                            <p className="text-xs text-emerald-800/80 mt-0.5">
                                Avalie várias habilidades ou competências de uma vez para este aluno.
                            </p>
                        </div>

                        {/* Locked single-student badge */}
                        {student && (
                            <div className="flex items-center gap-2 bg-white border border-emerald-200 px-3 py-1.5 rounded-xl shadow-xs">
                                <Lock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                <div className="text-left">
                                    <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 leading-none">
                                        Aluno Único (Travado)
                                    </p>
                                    <p className="text-xs font-bold text-slate-900 mt-0.5 flex items-center gap-1.5">
                                        <span>{student.name}</span>
                                        {studentClass && (
                                            <span className="text-[10px] font-medium text-slate-500 flex items-center gap-0.5">
                                                <GraduationCap className="w-3 h-3" />
                                                {studentClass.name}
                                            </span>
                                        )}
                                    </p>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Tab Switcher + Filters */}
                    <div className="flex flex-wrap items-center gap-2 pt-3">
                        <div className="flex bg-white/80 p-1 rounded-lg border border-emerald-200/70">
                            <button
                                type="button"
                                onClick={() => {
                                    setActiveTab("skill");
                                    setMacroFilter("all");
                                    setMescladoFilter("all");
                                    setDrafts({});
                                }}
                                className={`px-3 py-1 text-xs font-semibold rounded-md transition-all ${
                                    activeTab === "skill"
                                        ? "bg-emerald-600 text-white shadow-xs"
                                        : "text-slate-600 hover:text-slate-900"
                                }`}
                            >
                                Habilidades
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setActiveTab("content");
                                    setMacroFilter("all");
                                    setMescladoFilter("all");
                                    setDrafts({});
                                }}
                                className={`px-3 py-1 text-xs font-semibold rounded-md transition-all ${
                                    activeTab === "content"
                                        ? "bg-emerald-600 text-white shadow-xs"
                                        : "text-slate-600 hover:text-slate-900"
                                }`}
                            >
                                Competências
                            </button>
                        </div>

                        <div className="relative flex-1 min-w-[180px]">
                            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                            <Input
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Buscar por código, título ou descrição..."
                                className="h-8 pl-8 text-xs bg-white border-emerald-200/70"
                            />
                        </div>

                        <Select
                            value={macroFilter}
                            onValueChange={(v) => {
                                setMacroFilter(v);
                                setMescladoFilter("all");
                            }}
                        >
                            <SelectTrigger className="h-8 text-xs bg-white border-emerald-200/70 w-[180px]">
                                <SelectValue placeholder="Todos os Eixos" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">Todos os Eixos</SelectItem>
                                {macroOptions.map((m) => (
                                    <SelectItem key={m.id} value={m.id}>
                                        {m.name}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>

                        <Select
                            value={projectFilter}
                            onValueChange={(v) => {
                                setProjectFilter(v);
                                if (v === "all") setOnlyProjectItems(false);
                            }}
                        >
                            <SelectTrigger className="h-8 text-xs bg-white border-emerald-200/70 w-[180px]">
                                <SelectValue placeholder="Sem projeto específico" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">Todos os Projetos</SelectItem>
                                {eligibleProjects.map((p) => (
                                    <SelectItem key={p.id} value={p.id}>
                                        {p.title}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                </DialogHeader>

                {/* Quick Batch Controls */}
                <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 shrink-0 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                            <Badge variant="secondary" className="bg-emerald-100 text-emerald-800 border-emerald-200 font-bold text-xs">
                                {selectedEntries.length} selecionada(s)
                            </Badge>
                            {mescladoFilter !== "all" && (
                                <button
                                    type="button"
                                    onClick={() => setMescladoFilter("all")}
                                    className="text-[11px] font-semibold text-indigo-600 hover:underline flex items-center gap-1"
                                >
                                    Mostrar todos os tópicos do eixo <X className="w-3 h-3" />
                                </button>
                            )}
                            {projectFilter !== "all" && (
                                <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer ml-1">
                                    <Checkbox
                                        checked={onlyProjectItems}
                                        onCheckedChange={(checked) => setOnlyProjectItems(Boolean(checked))}
                                    />
                                    <FolderKanban className="w-3.5 h-3.5 text-indigo-500" />
                                    Somente do projeto
                                </label>
                            )}
                        </div>

                        <div className="flex items-center gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-7 text-xs gap-1 bg-white"
                                onClick={handleSelectAllFiltered}
                                disabled={filteredNodes.length === 0}
                            >
                                <CheckSquare className="w-3.5 h-3.5 text-emerald-600" />
                                Selecionar filtradas ({filteredNodes.length})
                            </Button>
                            {selectedEntries.length > 0 && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 text-xs text-slate-500 hover:text-red-600"
                                    onClick={handleClearSelection}
                                >
                                    Limpar seleção
                                </Button>
                            )}
                        </div>
                    </div>

                    <div className="flex flex-wrap items-start gap-4 pt-1.5 border-t border-slate-200/70">
                        <div className="flex items-center gap-2 pt-1">
                            <span className="text-[11px] font-bold uppercase text-slate-500">
                                Aplicar nível às selecionadas:
                            </span>
                            <TreeRatingPicker value={bulkRating} onChange={handleBulkRatingChange} size="sm" />
                        </div>

                        <div className="flex-1 min-w-[260px] space-y-1">
                            <div className="flex items-center gap-2">
                                <Input
                                    value={commonObservation}
                                    onChange={(e) => setCommonObservation(e.target.value)}
                                    placeholder="Observação em comum (será somada ao texto específico de cada item)..."
                                    className="h-8 text-xs bg-white"
                                />
                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    accept={`${ACCEPTED_IMAGE_TYPES},.pdf`}
                                    multiple
                                    className="hidden"
                                    onChange={handleCommonFileChange}
                                />
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-8 text-xs gap-1 bg-white shrink-0"
                                    onClick={() => fileInputRef.current?.click()}
                                    disabled={attachments.length >= MAX_COMMON_ATTACHMENTS}
                                >
                                    <Camera className="w-3.5 h-3.5 text-emerald-600" />
                                    Anexar em lote ({attachments.length}/{MAX_COMMON_ATTACHMENTS})
                                </Button>
                            </div>
                            <p className="text-[11px] text-slate-500">
                                O texto e as até {MAX_COMMON_ATTACHMENTS} fotos em lote serão <strong>somados</strong> à observação e às até {MAX_ITEM_ATTACHMENTS} fotos específicas de cada item.
                            </p>
                        </div>
                    </div>

                    {attachments.length > 0 && (
                        <div className="flex items-center gap-2 flex-wrap pt-1">
                            <span className="text-[10px] font-bold uppercase text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded">
                                Comuns do lote:
                            </span>
                            {attachments.map((att) => (
                                <div
                                    key={att.id}
                                    className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-md px-1.5 py-1 text-[11px] text-slate-700"
                                >
                                    {att.type === "photo" ? (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img src={att.url} alt={att.name} className="w-5 h-5 rounded object-cover" />
                                    ) : (
                                        <FileUp className="w-3.5 h-3.5 text-emerald-600" />
                                    )}
                                    <span className="max-w-[110px] truncate">{att.name}</span>
                                    <button
                                        type="button"
                                        onClick={() => setAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                                        className="text-slate-400 hover:text-red-500"
                                    >
                                        <X className="w-3 h-3" />
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {/* Scrollable Item List */}
                <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3 bg-white">
                    {filteredNodes.length === 0 ? (
                        <div className="py-12 text-center border border-dashed border-slate-200 rounded-xl bg-slate-50">
                            <p className="text-sm font-medium text-slate-600">
                                Nenhuma {activeTab === "skill" ? "habilidade" : "competência"} encontrada com os filtros atuais.
                            </p>
                        </div>
                    ) : (
                        filteredNodes.map((item) => {
                            const draft = drafts[item.node.id];
                            const isSelected = Boolean(draft?.selected);
                            const existing = getExistingForNode(item.node.id);
                            const effectiveRating = draft?.rating;
                            const itemAttachments = draft?.attachments || [];
                            const isInProject = Boolean(
                                activeProject &&
                                    Array.from(item.matchKeys).some((k) => activeProjectKeys.has(k))
                            );

                            return (
                                <div
                                    key={item.node.id}
                                    className={`rounded-xl border p-4 transition-all ${
                                        isSelected
                                            ? "border-emerald-400 bg-emerald-50/40 shadow-xs"
                                            : "border-slate-200 bg-white hover:border-slate-300"
                                    }`}
                                >
                                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                                        <div className="flex items-start gap-3 flex-1 min-w-0">
                                            <Checkbox
                                                checked={isSelected}
                                                onCheckedChange={() => toggleSelectNode(item)}
                                                className="mt-1"
                                            />
                                            <div
                                                className="flex-1 min-w-0 cursor-pointer"
                                                onClick={() => toggleSelectNode(item)}
                                            >
                                                <div className="flex flex-wrap items-center gap-1.5 mb-1">
                                                    <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">
                                                        {item.macroName}
                                                        {item.mescladoName ? ` › ${item.mescladoName}` : ""}
                                                    </span>
                                                    {item.refCode && (
                                                        <Badge variant="outline" className="font-mono text-[10px] h-5 bg-slate-50">
                                                            {item.refCode}
                                                        </Badge>
                                                    )}
                                                    {isInProject && (
                                                        <Badge className="text-[10px] h-5 bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-50">
                                                            No projeto
                                                        </Badge>
                                                    )}
                                                    {existing && (
                                                        <Badge className="text-[10px] h-5 bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-50">
                                                            Já avaliada {existing.rating ? `(Nível ${existing.rating})` : ""}
                                                        </Badge>
                                                    )}
                                                </div>

                                                <h4 className="text-sm font-bold text-slate-900 leading-snug">
                                                    {item.node.name}
                                                </h4>
                                                {item.fullDescription && (
                                                    <p className="text-xs text-slate-600 mt-1 leading-relaxed whitespace-pre-wrap break-words">
                                                        {item.fullDescription}
                                                    </p>
                                                )}
                                            </div>
                                        </div>

                                        <div className="shrink-0 flex flex-col items-end">
                                            <TreeRatingPicker
                                                value={effectiveRating}
                                                onChange={(r) => setItemRating(item, r)}
                                                size="sm"
                                            />
                                        </div>
                                    </div>

                                    {isSelected && (
                                        <div className="mt-3 pl-7 space-y-2">
                                            {commonObservation.trim() && (
                                                <div className="text-[11px] bg-emerald-50 border border-emerald-200/80 rounded-lg px-2.5 py-1.5 text-emerald-900">
                                                    <span className="font-bold">Observação comum incluída:</span>{" "}
                                                    <span className="italic">&ldquo;{commonObservation.trim()}&rdquo;</span>
                                                    <span className="text-emerald-700"> — o texto abaixo será somado a ela.</span>
                                                </div>
                                            )}

                                            <Textarea
                                                value={draft?.observation ?? ""}
                                                onChange={(e) => setItemObservation(item, e.target.value)}
                                                placeholder={
                                                    commonObservation.trim()
                                                        ? "Escreva uma observação específica para este item (será somada ao texto em comum)..."
                                                        : "Observação específica para este item (opcional se informou o nível)..."
                                                }
                                                rows={2}
                                                className="text-xs bg-white resize-none"
                                            />

                                            <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    className="h-7 text-[11px] gap-1 bg-white"
                                                    disabled={itemAttachments.length >= MAX_ITEM_ATTACHMENTS}
                                                    onClick={() => {
                                                        activeItemUploadIdRef.current = item.node.id;
                                                        itemFileInputRef.current?.click();
                                                    }}
                                                >
                                                    <Camera className="w-3 h-3 text-emerald-600" />
                                                    Foto/doc específico ({itemAttachments.length}/{MAX_ITEM_ATTACHMENTS})
                                                </Button>
                                                {attachments.length > 0 && (
                                                    <span className="text-[10px] text-slate-500">
                                                        + {attachments.length} foto(s) comum(ns) do lote = {attachments.length + itemAttachments.length} no total
                                                    </span>
                                                )}
                                            </div>

                                            {itemAttachments.length > 0 && (
                                                <div className="flex flex-wrap items-center gap-2">
                                                    {itemAttachments.map((att) => (
                                                        <div
                                                            key={att.id}
                                                            className="flex items-center gap-1.5 bg-white border border-emerald-200 rounded-md px-1.5 py-1 text-[11px] text-slate-700"
                                                        >
                                                            {att.type === "photo" ? (
                                                                // eslint-disable-next-line @next/next/no-img-element
                                                                <img src={att.url} alt={att.name} className="w-5 h-5 rounded object-cover" />
                                                            ) : (
                                                                <FileUp className="w-3.5 h-3.5 text-emerald-600" />
                                                            )}
                                                            <span className="max-w-[110px] truncate">{att.name}</span>
                                                            <button
                                                                type="button"
                                                                onClick={() => removeItemAttachment(item.node.id, att.id)}
                                                                className="text-slate-400 hover:text-red-500"
                                                            >
                                                                <X className="w-3 h-3" />
                                                            </button>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            );
                        })
                    )}
                </div>

                {/* Fixed Footer */}
                <div className="px-6 py-4 border-t bg-slate-50 flex flex-wrap items-center justify-between gap-3 shrink-0">
                    <p className="text-xs text-slate-600 font-medium">
                        {student
                            ? `${readyEntries.length} de ${selectedEntries.length} item(ns) pronto(s) para salvar para ${student.name}`
                            : "Nenhum aluno selecionado"}
                    </p>
                    <div className="flex items-center gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => onOpenChange(false)}
                            disabled={isSaving}
                        >
                            Cancelar
                        </Button>
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={() => handleSaveBatch(false)}
                            disabled={isSaving || readyEntries.length === 0 || !student}
                        >
                            Salvar Rascunhos
                        </Button>
                        <Button
                            type="button"
                            className="bg-emerald-600 hover:bg-emerald-700 text-white"
                            onClick={() => handleSaveBatch(true)}
                            disabled={isSaving || readyEntries.length === 0 || !student}
                        >
                            {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Publicar {readyEntries.length > 0 ? `(${readyEntries.length})` : ""}
                        </Button>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}
