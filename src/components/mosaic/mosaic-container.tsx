"use client";

import { useEffect, useState } from "react";
import { YEARS } from "@/constants/years";
import { KnowledgeNode } from "@/types/knowledge-node";
import { getKnowledgeTrees } from "@/services/knowledge.service";
import { RadialMatrix } from "./radial-matrix";
import { MosaicDetailPanel } from "./mosaic-detail-panel";
import { getClasses } from "@/services/school-class.service";
import { SchoolClass } from "@/types/school-class";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import { Avatar, AvatarFallback, AvatarImage } from "../ui/avatar";
import { ArrowLeft, Layers, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogTitle } from "../ui/dialog";
import { AssessmentDrawer } from "../assessment/assessment-drawer";
import { BatchAssessmentDialog } from "../assessment/batch-assessment-dialog";
import { Assessment } from "@/types/assessment";
import { AssessmentService } from "@/services/assessment.service";
import { useSession } from "next-auth/react";
import { LibraryItem } from "@/types/library-item";
import { getListBncc } from "@/services/bncc.service";
import { Student } from "@/types/student";
import { getStudents } from "@/services/student.service";
import { getProjects } from "@/services/project.service";
import { Project } from "@/types/project";
import { matchesPeriod } from "@/lib/filter-utils";

export function MosaicContainer() {
    const [skillsTree, setSkillsTree] = useState<KnowledgeNode[]>([]);
    const [contentsTree, setContentsTree] = useState<KnowledgeNode[]>([]);
    
    const [assessments, setAssessments] = useState<Assessment[]>([]);
    const { data: session } = useSession();
    const currentUser = session?.user as any;

    const [classes, setClasses] = useState<SchoolClass[]>([]);
    const [isLoadingClasses, setIsLoadingClasses] = useState(true);
    const [libraryItems, setLibraryItems] = useState<LibraryItem[]>([]);
    const [isPageLoading, setIsPageLoading] = useState(true);
    const [projects, setProjects] = useState<Project[]>([]);
    const [students, setStudents] = useState<Student[]>([]);
    const [isLoadingStudents, setIsLoadingStudents] = useState(true);

    // Core State
    const [activeTab, setActiveTab] = useState<"skill" | "content">("skill");

    // Navigational State for Drill Down
    const [selectedNode, setSelectedNode] = useState<KnowledgeNode | null>(null);
    const [drilledNode, setDrilledNode] = useState<KnowledgeNode | null>(null);

    // Filter States
    const [selectedClassId, setSelectedClassId] = useState<string>("all");
    const [selectedProjectId, setSelectedProjectId] = useState<string>("all");
    const [selectedStudentId, setSelectedStudentId] = useState<string>("all");
    const [selectedYear, setSelectedYear] = useState<string>("all");

    // Assessment Drawer State
    const [drawerCtx, setDrawerCtx] = useState<Partial<Assessment> & { contextLabel: string } | null>(null);
    const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
    const [batchOpen, setBatchOpen] = useState(false);
    const [batchInitialFilter, setBatchInitialFilter] = useState<{ macroId?: string; mescladoId?: string }>({});

    // Derived state for display
    const currentData = activeTab === "skill" ? skillsTree : contentsTree;

    // Active and completed projects only, and apply class/year filters
    const filteredProjects = projects.filter(p => {
        if (!p) return false;
        if (p.status !== 'active' && p.status !== 'completed') return false;

        let activeClassId = selectedClassId;
        if (selectedStudentId !== "all") {
            const student = students.find(s => s.id === selectedStudentId);
            if (student && student.classId) {
                activeClassId = student.classId;
            }
        }
        
        if (activeClassId !== "all") {
            if (p.classes && p.classes.length > 0) {
                if (!p.classes.includes(activeClassId)) {
                    return false;
                }
            }
        }

        if (selectedYear !== "all" && p.period) {
            if (!matchesPeriod(p.period, null, selectedYear)) {
                return false;
            }
        }

        return true;
    });

    const isTeacher = currentUser?.role === "teacher";
    const teacherClasses = isTeacher
        ? classes.filter(c => c.teacherId === currentUser?.id || c.assistantId === currentUser?.id || currentUser?.assignedClassIds?.includes(c.id))
        : classes;

    const availableClasses = isTeacher ? teacherClasses : classes;

    // Filter Students
    const filteredStudents = selectedClassId === "all"
        ? (isTeacher ? students.filter(s => teacherClasses.some(c => c.id === s.classId)) : students)
        : students.filter(s => s.classId === selectedClassId);

    // Filtering logic for the tree itself based on class and selected project
    // We prioritize the student's class if a specific student is selected
    const selectedProjectObj = selectedProjectId !== "all"
        ? projects.find(p => p.id === selectedProjectId)
        : undefined;
    const selectedProjectClassIds = selectedProjectObj && Array.isArray(selectedProjectObj.classes)
        ? selectedProjectObj.classes.filter(Boolean)
        : [];

    const filteredTreeData = currentData.filter(node => {
        let activeClassId = selectedClassId;

        if (selectedStudentId !== "all") {
            const student = students.find(s => s.id === selectedStudentId);
            if (student && student.classId) {
                activeClassId = student.classId;
            }
        }

        const periodMatch = !node.period || node.period === "all" || matchesPeriod(node.period, null, selectedYear);

        if (!periodMatch) return false;

        if (activeClassId !== "all") {
            const hasSpecificNodes = currentData.some(n => n.classId === activeClassId);
            return hasSpecificNodes
                ? node.classId === activeClassId
                : (!node.classId || node.classId === "all");
        }

        if (selectedProjectClassIds.length > 0) {
            const hasProjectClassNodes = currentData.some(n => n.classId && selectedProjectClassIds.includes(n.classId));
            return hasProjectClassNodes
                ? Boolean(node.classId && selectedProjectClassIds.includes(node.classId))
                : (!node.classId || node.classId === "all");
        }

        return true;
    });

    // If drilled down, we only render the drilled node as the root.
    const dataToRender = drilledNode ? [drilledNode] : filteredTreeData;

    async function fetchStudents() {
        setIsLoadingStudents(true);
        try {
            const data = await getStudents();
            setStudents(Array.isArray(data) ? data : []);
        } catch (error) {
            console.error("Erro ao carregar alunos", error);
        } finally {
            setIsLoadingStudents(false);
        }
    }

    async function fetchClasses() {
        setIsLoadingClasses(true);
        try {
            const data = await getClasses();
            setClasses(Array.isArray(data) ? data : []);
        } catch (error) {
            console.error("Erro ao carregar turmas", error);
        } finally {
            setIsLoadingClasses(false);
        }
    }

    useEffect(() => {
        const loadData = async () => {
            setIsPageLoading(true);
            try {
                const [, , , projectsData, assessmentsData, sTree, cTree] = await Promise.all([
                    fetchClasses(), 
                    fetchStudents(), 
                    getListaBNCC(),
                    getProjects(),
                    AssessmentService.getAll(),
                    getKnowledgeTrees('skill'),
                    getKnowledgeTrees('content')
                ]);
                if (Array.isArray(projectsData)) {
                    setProjects(projectsData);
                }
                if (Array.isArray(assessmentsData)) {
                    setAssessments(assessmentsData);
                }
                if (Array.isArray(sTree)) setSkillsTree(sTree);
                if (Array.isArray(cTree)) setContentsTree(cTree);
            } catch (error) {
                console.error("Erro ao carregar dados do mosaico", error);
            } finally {
                setIsPageLoading(false);
            }
        };
        loadData();
    }, []);

    async function getListaBNCC() {
        const items = await getListBncc();
        setLibraryItems(Array.isArray(items) ? items : []);
        return items;
    }

    async function refreshAssessments() {
        try {
            const assessmentsData = await AssessmentService.getAll();
            if (Array.isArray(assessmentsData)) {
                setAssessments(assessmentsData);
            }
        } catch (error) {
            console.error("Erro ao atualizar avaliações", error);
        }
    }

    const canEvaluate =
        currentUser?.role !== "guardian" &&
        !currentUser?.roles?.includes("guardian") &&
        currentUser?.role !== "nutritionist";

    const selectedStudentObj =
        selectedStudentId !== "all" ? students.find(s => s.id === selectedStudentId) || null : null;

    const selectedStudentClass = selectedStudentObj?.classId
        ? classes.find(c => c.id === selectedStudentObj.classId)
        : undefined;

    const filterTreeForActiveStudent = (tree: KnowledgeNode[]): KnowledgeNode[] => {
        const targetClassId = selectedStudentObj?.classId || selectedClassId;
        return tree.filter(node => {
            const periodMatch = !node.period || node.period === "all" || matchesPeriod(node.period, null, selectedYear);
            if (!periodMatch) return false;
            if (!targetClassId || targetClassId === "all") return true;
            const hasSpecific = tree.some(n => n.classId === targetClassId);
            return hasSpecific ? node.classId === targetClassId : (!node.classId || node.classId === "all");
        });
    };

    const handleOpenBatchAssessment = (node?: KnowledgeNode) => {
        if (selectedStudentId === "all" || !selectedStudentObj) {
            toast.warning(
                "Selecione um único aluno no filtro 'Todos os Alunos' para usar a Avaliação em Lote. Não é permitido avaliar em lote para múltiplos alunos."
            );
            return;
        }

        if (node?.level === "macro") {
            setBatchInitialFilter({ macroId: node.id });
        } else if (node?.level === "mesclado") {
            const parentMacro = currentData.find(macro =>
                Array.isArray(macro.children) && macro.children.some(child => child.id === node.id)
            );
            setBatchInitialFilter({ macroId: parentMacro?.id, mescladoId: node.id });
        } else {
            setBatchInitialFilter({});
        }

        setMobileDetailOpen(false);
        setBatchOpen(true);
    };

    const handleAvaliacao = (node: KnowledgeNode) => {
        let resolvedClassId = selectedClassId !== "all" ? selectedClassId : undefined;

        if (selectedStudentId !== "all") {
            const student = students.find(s => s.id === selectedStudentId);
            if (student) resolvedClassId = student.classId;
        }

        const libKey = node.libraryItemId?.trim().toLowerCase();
        const matchedLib = libKey
            ? libraryItems.find(
                  lib =>
                      lib &&
                      ((lib.id && lib.id.trim().toLowerCase() === libKey) ||
                          (lib.code && lib.code.trim().toLowerCase() === libKey))
              )
            : undefined;

        setMobileDetailOpen(false);
        setDrawerCtx({
            knowledgeNodeId: node.id,
            projectId: selectedProjectId !== "all" ? selectedProjectId : undefined,
            classId: resolvedClassId,
            studentId: selectedStudentId !== "all" ? selectedStudentId : undefined,
            scope: selectedStudentId !== "all" ? "student" : "class",
            contextLabel: matchedLib?.code ? `${node.name} (${matchedLib.code})` : node.name,
            contextDescription: matchedLib?.description || node.description
        } as any);
    };

    const selectTriggerClass = "h-9 text-xs bg-white border-slate-200 min-w-[160px]";

    if (isPageLoading) {
        return (
            <div className="flex h-[calc(100vh-2rem)] bg-slate-50 rounded-2xl shadow-sm border items-center justify-center">
                <div className="flex flex-col items-center gap-4 text-slate-500">
                    <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
                    <span className="text-sm font-medium tracking-wide uppercase text-slate-400">Carregando Mosaico...</span>
                </div>
            </div>
        );
    }

    return (
        <div className="flex h-[calc(100vh-2rem)] bg-white rounded-2xl shadow-sm border overflow-hidden">
            {/* Left Sidebar (Detail Panel) */}
            <div className="w-[350px] flex-shrink-0 hidden lg:block border-r border-slate-200">
                <MosaicDetailPanel
                    node={selectedNode}
                    treeType={activeTab}
                    onAvaliacao={canEvaluate ? handleAvaliacao : undefined}
                    onAvaliacaoLote={canEvaluate ? handleOpenBatchAssessment : undefined}
                    hasSelectedStudent={selectedStudentId !== "all"}
                    libraryItems={libraryItems}
                />
            </div>

            {/* Main Content (Chart & Filters) */}
            <div className="flex-1 flex flex-col min-w-0">
                {/* Header (re-using current logic) */}
                <header className="flex flex-wrap items-center gap-3 px-6 py-4 border-b">
                    {/* Filter: Turma */}
                    <Select
                        value={selectedClassId}
                        onValueChange={(v) => {
                            setSelectedClassId(v);
                            setSelectedStudentId("all");
                            setSelectedProjectId("all");
                            setDrilledNode(null);
                            setSelectedNode(null);
                        }}
                    >
                        <SelectTrigger className={selectTriggerClass}>
                            <SelectValue placeholder="Todas as Turmas" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">Todas as {isTeacher ? "Minhas Turmas" : "Turmas"}</SelectItem>
                            {availableClasses.map(c => (
                                <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>

                    {/* Filter: Projeto */}
                    <Select
                        value={selectedProjectId}
                        onValueChange={(v) => {
                            setSelectedProjectId(v);
                            setDrilledNode(null);
                            setSelectedNode(null);
                        }}
                    >
                        <SelectTrigger className={selectTriggerClass}>
                            <SelectValue placeholder="Todos os Projetos" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">Todos os Projetos</SelectItem>
                            {filteredProjects.map(p => (
                                <SelectItem key={p.id} value={p.id}>{p.title}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>

                    {/* Filter: Aluno */}
                    <Select
                        value={selectedStudentId}
                        onValueChange={(v) => {
                            setSelectedStudentId(v);
                            setSelectedProjectId("all");
                            setDrilledNode(null);
                            setSelectedNode(null);
                            // Sincroniza a turma se um aluno for selecionado
                            if (v !== "all") {
                                const student = students.find(s => s.id === v);
                                if (student && student.classId) {
                                    setSelectedClassId(student.classId);
                                }
                            }
                        }}
                    >
                        <SelectTrigger className={selectTriggerClass}>
                            <SelectValue placeholder="Todos os Alunos" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">Todos os Alunos</SelectItem>
                            {filteredStudents.map(s => (
                                <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>

                    {/* Filter: Período (Ano) */}
                    <div className="flex gap-2">
                        <Select value={selectedYear} onValueChange={(v) => { setSelectedYear(v); setSelectedProjectId("all"); setDrilledNode(null); setSelectedNode(null); }}>
                            <SelectTrigger className="h-9 text-xs bg-white border-slate-200 w-28">
                                <SelectValue placeholder="Ano" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">Todo Ano</SelectItem>
                                {YEARS.map(y => (
                                    <SelectItem key={y} value={y}>{y}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    {canEvaluate && (
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleOpenBatchAssessment()}
                            className={`h-9 text-xs gap-1.5 font-semibold shrink-0 ${
                                selectedStudentId !== "all"
                                    ? "bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100"
                                    : "bg-slate-50 border-slate-200 text-slate-500 hover:bg-amber-50 hover:text-amber-800 hover:border-amber-200"
                            }`}
                            title={
                                selectedStudentId !== "all"
                                    ? `Avaliar várias habilidades/competências de ${selectedStudentObj?.name}`
                                    : "Selecione 1 aluno para habilitar a avaliação em lote"
                            }
                        >
                            <Layers className="w-3.5 h-3.5" />
                            Avaliar em Lote
                        </Button>
                    )}

                    {/* Habilidades / Conteúdos Toggle */}
                    <div className="flex flex-col gap-1 items-end ml-auto">
                        <span className="text-[9px] font-bold text-slate-400 uppercase tracking-[0.2em] mr-1">Trilhas Base</span>
                        <div className="flex bg-slate-100 p-1 rounded-lg flex-shrink-0">
                            <button
                                onClick={() => { setActiveTab("skill"); setDrilledNode(null); setSelectedNode(null); }}
                                className={`px-4 py-1.5 text-xs font-medium rounded-md transition-all ${activeTab === "skill" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-900"}`}
                            >
                                Habilidades (BNCC / IBIRÁ)
                            </button>
                            <button
                                onClick={() => { setActiveTab("content"); setDrilledNode(null); setSelectedNode(null); }}
                                className={`px-4 py-1.5 text-xs font-medium rounded-md transition-all ${activeTab === "content" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-900"}`}
                            >
                                Competências (BNCC / IBIRÁ)
                            </button>
                        </div>
                    </div>
                </header>

                {/* Drill-down back button (only when drilled in) */}
                {drilledNode && (
                    <div className="px-6 py-2 border-b bg-slate-50/50">
                        <Button
                            variant="outline"
                            size="sm"
                            className="gap-2"
                            onClick={() => setDrilledNode(null)}
                        >
                            <ArrowLeft className="w-4 h-4" />
                            Voltar para Visão Geral
                        </Button>
                    </div>
                )}

                {/* Chart Area */}
                <div className="flex-1 overflow-hidden bg-slate-50 flex flex-col items-center p-0">
                    <div className="w-full bg-white border-b py-2 px-6 flex justify-center">
                        {activeTab === "skill" ? (
                            <div className="text-blue-700 font-bold tracking-widest uppercase text-[10px] opacity-80">
                                VISÃO ACADÊMICA / CURRICULAR (habilidades bncc / ibirá)
                            </div>
                        ) : (
                            <div className="text-indigo-700 font-bold tracking-widest uppercase text-[10px] opacity-80">
                                VISÃO COMPORTAMENTAL / COGNITIVA (competências bncc / ibirá)
                            </div>
                        )}
                    </div>
                    <div className="flex-1 w-full min-h-0 flex items-center justify-center p-0">
                        <RadialMatrix
                            data={dataToRender}
                            treeType={activeTab}
                            assessments={assessments}
                            projects={projects}
                            libraryItems={libraryItems}
                            students={students}
                            selectedStudentId={selectedStudentId}
                            selectedClassId={selectedClassId}
                            selectedProjectId={selectedProjectId}
                            selectedYear={selectedYear}
                            drilledNodeId={drilledNode?.id}
                            onNodeDoubleClick={(node: KnowledgeNode) => {
                                if (node && node.level === "macro") {
                                    setDrilledNode(node);
                                    setSelectedNode(null);
                                } else if (!node) {
                                    setDrilledNode(null);
                                }
                            }}
                            onNodeClick={(node: KnowledgeNode) => {
                                setSelectedNode(node);
                                if (node && typeof window !== "undefined" && window.innerWidth < 1024) {
                                    setMobileDetailOpen(true);
                                } else if (!node) {
                                    setMobileDetailOpen(false);
                                }
                            }}
                        />
                    </div>
                </div>
            </div>

            {/* Mobile/Compact Detail Modal (< lg) */}
            <Dialog open={mobileDetailOpen && !!selectedNode} onOpenChange={setMobileDetailOpen}>
                <DialogContent className="lg:hidden max-w-lg w-[92vw] h-[82vh] p-0 overflow-hidden flex flex-col">
                    <DialogTitle className="sr-only">
                        {selectedNode?.name || "Detalhes da Trilha"}
                    </DialogTitle>
                    <div className="flex-1 overflow-hidden">
                        <MosaicDetailPanel
                            node={selectedNode}
                            treeType={activeTab}
                            onAvaliacao={canEvaluate ? handleAvaliacao : undefined}
                            onAvaliacaoLote={canEvaluate ? handleOpenBatchAssessment : undefined}
                            hasSelectedStudent={selectedStudentId !== "all"}
                            libraryItems={libraryItems}
                        />
                    </div>
                </DialogContent>
            </Dialog>

            {/* Assessment Drawer */}
            {drawerCtx && (
                <AssessmentDrawer
                open={!!drawerCtx}
                onOpenChange={(open) => !open && setDrawerCtx(null)}
                students={students}
                knowledgeNodeId={drawerCtx.knowledgeNodeId}
                projectId={drawerCtx.projectId}
                defaultClassId={drawerCtx.classId}
                defaultStudentId={drawerCtx.studentId}
                contextLabel={drawerCtx.contextLabel}
                contextDescription={(drawerCtx as any).contextDescription}
                onSaved={refreshAssessments}
            />
            )}

            {/* Batch Assessment Dialog (Single Student Locked) */}
            {canEvaluate && (
                <BatchAssessmentDialog
                    open={batchOpen}
                    onOpenChange={setBatchOpen}
                    student={selectedStudentObj}
                    studentClass={selectedStudentClass}
                    skillsTree={filterTreeForActiveStudent(skillsTree)}
                    contentsTree={filterTreeForActiveStudent(contentsTree)}
                    initialTab={activeTab}
                    libraryItems={libraryItems}
                    existingAssessments={assessments}
                    projects={projects}
                    selectedProjectId={selectedProjectId}
                    selectedYear={selectedYear}
                    initialMacroId={batchInitialFilter.macroId}
                    initialMescladoId={batchInitialFilter.mescladoId}
                    onSaved={refreshAssessments}
                />
            )}
        </div>
    );
}
