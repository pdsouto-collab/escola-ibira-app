"use client";

import React, { useState, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { Assessment } from "@/types/assessment";
import { AssessmentService } from "@/services/assessment.service";
import { TreeRatingPicker } from "@/components/assessment/tree-rating-picker";
import { Button } from "@/components/ui/button";
import { Printer, Download, ChevronLeft, Star, Target, CheckCircle2, Loader2 } from "lucide-react";
import Link from "next/link";
import { getClasses } from "@/services/school-class.service";
import { getStudents } from "@/services/student.service";
import { SchoolClass } from "@/types/school-class";
import { Student } from "@/types/student";
import { MilestoneReport } from "@/components/reports/milestone-report";
import { RadialMatrix } from "@/components/mosaic/radial-matrix";
import { Badge } from "@/components/ui/badge";
import { SkillsChart } from "@/components/reports/skills-chart";
import { CalendarIcon } from "lucide-react";
import { PortfolioEntryViewer } from "@/components/portfolio/portfolio-entry-viewer";
import type { PortfolioEntry } from "@/types/portfolio-entry";
import { LibraryItem } from "@/types/library-item";
import { getListBncc } from "@/services/bncc.service";
import { getPortfolioEntries } from "@/services/portfolio.service";
import { Project } from "@/types/project";
import { getProjects } from "@/services/project.service";
import { ScheduleItem } from "@/types/schedule";
import { getSchedules } from "@/services/schedule.service";
import { getKnowledgeTrees } from "@/services/knowledge.service";
import { matchesPeriod } from "@/lib/filter-utils";
import { filterTreeRootsForStudent } from "@/lib/curriculum-report";

// ─────────────────────────────────────────────────────────────────────────
// Node Resolvers
// ─────────────────────────────────────────────────────────────────────────
const resolveNodeInfo = (id: string, skillsTree: any[], contentsTree: any[], libraryItems: any[]) => {
    const validIds = new Set<string>([id]);
    const libraryItem = libraryItems.find(item => item.id === id || item.code === id);
    if (libraryItem) {
        validIds.add(libraryItem.id);
        if (libraryItem.code) validIds.add(libraryItem.code);
    }
    const searchTrees = (nodes: any[], rootName?: string): any | null => {
        for (const node of nodes) {
            const currentRootName = node.level === "macro" ? node.name : rootName;
            if (validIds.has(node.id) || (node.libraryItemId && validIds.has(node.libraryItemId))) {
                return {
                    id: node.id,
                    name: node.name,
                    code: node.code || (node.libraryItemId ? node.libraryItemId : null),
                    description: node.description,
                    level: node.level,
                    subject: currentRootName || libraryItem?.subGroup || "Outros"
                };
            }
            if (node.children) {
                const found = searchTrees(node.children, currentRootName);
                if (found) return found;
            }
        }
        return null;
    };
    const treeNode = searchTrees([...skillsTree, ...contentsTree]);
    if (treeNode) return treeNode;
    if (libraryItem) return {
        id: libraryItem.id,
        name: libraryItem.name,
        code: libraryItem.code || libraryItem.id,
        description: libraryItem.description,
        level: libraryItem.type === "skill" ? "micro" : "atomico",
        subject: libraryItem.subGroup || "Outros"
    };
    return { id, name: id, code: id, subject: "Outros" };
};

const findEvaluatableNodes = (allNodes: any[], targetIds: string[]): any[] => {
    const results: any[] = [];
    const search = (nodes: any[], active = false) => {
        for (const node of nodes) {
            const nodeIsTarget = targetIds.includes(node.id) || (node.libraryItemId && targetIds.includes(node.libraryItemId));
            const isTargetOrDescendant = active || nodeIsTarget;
            if (isTargetOrDescendant && (node.level === "micro" || node.level === "atomico")) {
                results.push(node);
            }
            if (node.children) {
                search(node.children, isTargetOrDescendant);
            }
        }
    };
    search(allNodes);
    return results;
};

const getProjectNodes = (project: any, skillsTree: any[], contentsTree: any[], libraryItems: any[]) => {
    const directSkillIds = project.bnccSkillIds || [];
    const directContentIds = project.contentIds || [];
    const targetSet = new Set<string>();
    [...directSkillIds, ...directContentIds].forEach(id => {
        targetSet.add(id);
        const li = libraryItems.find(item => item.id === id || item.code === id);
        if (li) {
            targetSet.add(li.id);
            if (li.code) targetSet.add(li.code);
        }
    });

    const recursiveNodes = findEvaluatableNodes([...skillsTree, ...contentsTree], Array.from(targetSet));

    const displayedNodeIds = new Set<string>();
    const microNodes: any[] = [];
    const atomicoNodes: any[] = [];

    [...directSkillIds, ...directContentIds].forEach(id => {
        const info = resolveNodeInfo(id, skillsTree, contentsTree, libraryItems);
        if (!displayedNodeIds.has(info.id)) {
            if (info.level === "atomico") atomicoNodes.push(info);
            else microNodes.push(info);
            displayedNodeIds.add(info.id);
        }
    });

    recursiveNodes.forEach(node => {
        if (!displayedNodeIds.has(node.id)) {
            const info = {
                ...node,
                code: node.code || (node.libraryItemId ? node.libraryItemId : null)
            };
            if (info.level === "atomico") atomicoNodes.push(info);
            else microNodes.push(info);
            displayedNodeIds.add(node.id);
        }
    });

    return { microNodes, atomicoNodes };
};

// ─────────────────────────────────────────────────────────────────────────
// Helper: average rating
// ─────────────────────────────────────────────────────────────────────────
function avgRating(assessments: Assessment[]): number {
    const rated = assessments.filter(a => a.rating);
    if (!rated.length) return 0;
    return rated.reduce((s, a) => s + (a.rating ?? 0), 0) / rated.length;
}

// ─────────────────────────────────────────────────────────────────────────
// Mini row with tree
// ─────────────────────────────────────────────────────────────────────────
// Removed unused RatingRow function

// ─────────────────────────────────────────────────────────────────────────
// Report Card Component (printable)
// ─────────────────────────────────────────────────────────────────────────
function ReportCard({
    studentId,
    projectId,
    singleProject,
    dateRange,
    period,
}: {
    studentId: string;
    projectId?: string | null;
    singleProject?: any;
    dateRange?: { start: string; end: string };
    period?: string | null;
}) {
    const [skillsTree, setSkillsTree] = useState<any[]>([]);
    const [contentsTree, setContentsTree] = useState<any[]>([]);
    const [isLoadingTrees, setIsLoadingTrees] = useState(true);
    const [isLoadingLibrary, setIsLoadingLibrary] = useState(true);
    useEffect(() => {
        setIsLoadingTrees(true);
        Promise.all([getKnowledgeTrees("skill"), getKnowledgeTrees("content")])
            .then(([sTree, cTree]) => {
                setSkillsTree(Array.isArray(sTree) ? sTree : []);
                setContentsTree(Array.isArray(cTree) ? cTree : []);
            })
            .catch(console.error)
            .finally(() => setIsLoadingTrees(false));
    }, []);
    const [assessments, setAssessments] = useState<Assessment[]>([]);
    const [isLoadingAssessments, setIsLoadingAssessments] = useState(true);
    const [schedule, setSchedule] = useState<ScheduleItem[]>([]);
    const [classes, setClasses] = useState<SchoolClass[]>([]);
    const [students, setStudents] = useState<Student[]>([]);
    const [projects, setProjects] = useState<Project[]>([]);
    const [portfolioEntries, setPortfolioEntries] = useState<PortfolioEntry[]>([]);
    const [isLoadingClasses, setIsLoadingClasses] = useState(true);
    const [isLoadingStudents, setIsLoadingStudents] = useState(true);
    const [isLoadingProjects, setIsLoadingProjects] = useState(true);
    const [isLoadingSchedules, setIsLoadingSchedules] = useState(true);
    const [isLoadingPortfolio, setIsLoadingPortfolio] = useState(true);
    const [selectedEntry, setSelectedEntry] = useState<PortfolioEntry | null>(null);

    const formatShortGrade = (g: string) => g.replace("Educação Infantil -", "EI").trim();

    const [libraryItems, setLibraryItems] = useState<LibraryItem[]>([]);
    
    async function fetchClasses() {
        try {
            const data = await getClasses();
            setClasses(data);
        } catch (error) {
            console.error("Erro ao buscar turmas:", error);
        } finally {
            setIsLoadingClasses(false);
        }
    }

    async function fetchStudents() {
        try {
            const data = await getStudents();
            setStudents(data);
        } catch (error) {
            console.error("Erro ao buscar alunos:", error);
        } finally {
            setIsLoadingStudents(false);
        }
    }

    async function fetchProjects() {
        try {
            const data = await getProjects();
            setProjects(data || []);
        } catch (error) {
            console.error("Erro ao buscar projetos:", error);
        } finally {
            setIsLoadingProjects(false);
        }
    }

    async function fetchSchedules() {
        try {
            const data = await getSchedules();
            setSchedule(data);
        } catch (error) {
            console.error("Erro ao buscar sessões:", error);
        } finally {
            setIsLoadingSchedules(false);
        }
    }

    useEffect(() => {
        getListaBNCC();
        fetchClasses();
        fetchStudents();
        fetchProjects();
        fetchSchedules();
        fetchAssessments();
        setIsLoadingPortfolio(true);
        getPortfolioEntries(studentId).then(setPortfolioEntries).catch(console.error).finally(() => setIsLoadingPortfolio(false));
    }, [studentId])

    async function fetchAssessments() {
        try {
            const data = await AssessmentService.getAll();
            setAssessments(data);
        } catch (error) {
            console.error("Erro ao buscar avaliações:", error);
        } finally {
            setIsLoadingAssessments(false);
        }
    }

    async function getListaBNCC() {
        setIsLoadingLibrary(true);
        try {
            const items = await getListBncc();
            setLibraryItems(Array.isArray(items) ? items : []);
        } catch (error) {
            console.error("Erro ao buscar biblioteca:", error);
        } finally {
            setIsLoadingLibrary(false);
        }
    }

    const student = students.find(s => s.id === studentId);
    if (isLoadingClasses || isLoadingStudents || isLoadingProjects || isLoadingPortfolio || isLoadingSchedules || isLoadingAssessments || isLoadingTrees || isLoadingLibrary) {
        return (
            <div className="flex items-center justify-center p-12 min-h-screen">
                <Loader2 className="w-8 h-8 text-slate-400 animate-spin mr-3" />
                <span className="text-slate-500 font-medium">Carregando dados...</span>
            </div>
        );
    }

    if (!student) {
        return <div className="text-center py-20 text-slate-400">Aluno não encontrado.</div>;
    }
    const cls = classes.find(c => c.id === student.classId);

    let studentProjects = projects.filter(p => {
        const studentMatch = (p.students || []).some(id => String(id) === String(student.id));
        const classMatch = (p.classes || []).some(id => String(id) === String(student.classId));
        return studentMatch || classMatch;
    });

    const effYear = period && period !== "all" && /\d{4}/.test(period) ? (period.split(" / ")[1] || period) : "all";

    if (projectId && projectId !== "all") {
        studentProjects = studentProjects.filter(p => p.id === projectId);
    }
    if (period && period !== "all") {
        studentProjects = studentProjects.filter(p => matchesPeriod(p.period, p.startDate, effYear));
    }

    // Get relevant assessments
    const relevantAssessments = assessments.filter(a => {
        const isStudent = a.studentId === studentId || (a.scope === "class" && a.classId === student.classId);
        const isPeriod = matchesPeriod(a.period, a.createdAt, effYear);
        return isStudent && isPeriod;
    });

    // Get sessions across all projects
    const sessions = schedule
        .filter(s => studentProjects.some(p => p.id === s.projectId))
        .sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));

    const overallAvg = avgRating(relevantAssessments);
    const overallRating = overallAvg > 0 ? Math.round(overallAvg) as 1 | 2 | 3 | 4 | 5 : undefined;

    const today = new Date().toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });

    // Period calculation
    const currentMonth = new Date().getMonth() + 1;
    const currentYear = new Date().getFullYear();
    const isFirstSemester = currentMonth <= 6;
    const defaultPeriodStart = isFirstSemester ? `02/${currentYear}` : `08/${currentYear}`;
    const defaultPeriodEnd = isFirstSemester ? `07/${currentYear}` : `12/${currentYear}`;

    // Student Portfolio Entries (Galeria de Vivências)
    const studentGallery = portfolioEntries.filter((e: any) => e.studentId === studentId);

    return (
        <div className="report-card bg-white max-w-6xl mx-auto shadow-2xl rounded-3xl overflow-hidden print:shadow-none print:rounded-none print:max-w-none">
            <style dangerouslySetInnerHTML={{ __html: `
                @media print {
                    @page {
                        size: A4 portrait;
                        margin: 10mm;
                    }
                }
            ` }} />
            
            {/* ── COVER PAGE (CAPA EXECUTIVA) ───────────────────────────────────────── */}
            <div className="flex flex-col items-center justify-center bg-white relative break-after-page page-break-after-always print:min-h-[270mm] print:h-[270mm] print:overflow-hidden py-12 px-8 border-b-8 border-slate-100 print:border-none">
                <div className="absolute top-0 left-0 w-full h-4 bg-gradient-to-r from-emerald-600 via-teal-600 to-green-700 print:block" />
                <div className="absolute bottom-0 left-0 w-full h-4 bg-gradient-to-r from-emerald-600 via-teal-600 to-green-700 print:block hidden" />
                
                <img 
                    src="/images/opcao2_v5_transparent_final.png" 
                    alt="Logo Trilha Ibirá" 
                    className="w-56 mb-8 drop-shadow-sm" 
                />
                
                <h1 className="text-3xl font-black text-slate-800 tracking-tight uppercase mb-12 text-center">
                    Portfólio de Aprendizagem<br />
                    <span className="text-xl text-emerald-600 font-bold tracking-normal italic mt-2 inline-block">Relatório Individual Pedagógico</span>
                </h1>
                
                <div className="w-full max-w-2xl px-12 py-8 rounded-[3rem] border border-slate-100 flex flex-col items-center bg-slate-50/50 relative shadow-xl print:shadow-none print:bg-transparent print:border-2 print:border-slate-100 mt-6">
                    {student.photo ? (
                        <img 
                            src={student.photo} 
                            alt={student.name}
                            className="w-32 h-32 rounded-full object-cover shadow-2xl border-4 border-white mb-6 absolute -top-16 bg-white"
                        />
                    ) : (
                        <div className="w-32 h-32 rounded-full border-4 border-white mb-6 absolute -top-16 bg-white flex items-center justify-center shadow-sm">
                            <span className="text-4xl text-slate-300 font-bold">{student.name.charAt(0)}</span>
                        </div>
                    )}
                    <div className="mt-16 text-center w-full">
                        <p className="text-sm text-emerald-600 font-bold uppercase tracking-widest mb-1">Aluno(a)</p>
                        <h2 className="text-3xl font-bold text-slate-800">{student.name}</h2>
                        <p className="text-slate-500 font-medium text-lg mt-1 mb-8">{cls?.name || "Turma não definida"}</p>
                        
                        <div className="grid grid-cols-2 gap-8 text-center border-t border-slate-200 pt-8 mt-2">
                            <div>
                                <p className="text-[10px] uppercase tracking-widest text-slate-400 font-bold mb-1">Docente(s) Atribuído(s)</p>
                                <p className="font-semibold text-slate-700 text-sm">{cls?.teacherId === 'u2' ? 'Prof.ª Cláudia' : 'Equipe Ibirá'}</p>
                            </div>
                            <div>
                                <p className="text-[10px] uppercase tracking-widest text-slate-400 font-bold mb-1">Período Letivo (Relatório)</p>
                                <p className="font-semibold text-slate-700 text-sm">{dateRange?.start || defaultPeriodStart} até {dateRange?.end || defaultPeriodEnd}</p>
                            </div>
                        </div>
                    </div>
                </div>
                
                <div className="mt-16 text-center print:absolute print:bottom-8">
                    <p className="text-[10px] font-bold text-slate-300 uppercase tracking-widest">
                        Documento gerado em {today}
                    </p>
                </div>
            </div>

            {/* ── HEADER BAND (MINIFIED ON PRINT) ───────────────────────────────────────── */}
            <div className="bg-gradient-to-r from-emerald-600 via-teal-600 to-green-700 px-10 py-8 text-white print:hidden">
                <div className="flex items-center justify-between mb-6">
                    <div className="flex items-center gap-3">
                        {/* School logo placeholder */}
                        <div className="w-12 h-12 bg-white/20 rounded-xl flex items-center justify-center text-2xl">🌳</div>
                        <div>
                            <p className="text-white/70 text-xs uppercase tracking-widest">Escola Ibirá</p>
                            <p className="font-bold text-lg leading-tight">Portf&#xF3;lio de Aprendizagem</p>
                        </div>
                    </div>
                    <p className="text-white/60 text-xs">{today}</p>
                </div>

                <div>
                    <p className="text-emerald-200 text-sm font-medium uppercase tracking-widest mb-1">Aluno(a)</p>
                    <h1 className="text-3xl font-bold">{student.name}</h1>
                    {cls && <p className="text-emerald-100 text-sm mt-2 font-medium">{cls.name}</p>}
                </div>

                <div className="mt-5 pt-5 border-t border-white/20 flex flex-wrap gap-2">
                    <p className="w-full text-emerald-200 text-xs font-semibold uppercase mb-1">Projetos Participados</p>
                    {studentProjects.map(p => (
                        <div key={p.id} className="bg-white/20 rounded-full px-3 py-1 text-xs font-medium border border-white/20">
                            {p.title}
                        </div>
                    ))}
                    {studentProjects.length === 0 && (
                        <span className="text-sm italic text-emerald-100">Nenhum projeto registrado.</span>
                    )}
                </div>
            </div>

            {/* ── OVERALL RATING ────────────────────────────────────── */}
            {overallRating && (
                <div className="bg-gradient-to-b from-green-50 to-white px-10 py-8 flex flex-col items-center text-center border-b">
                    <p className="text-xs uppercase tracking-widest text-slate-500 mb-3">Desenvolvimento Geral do Aluno</p>
                    <TreeRatingPicker value={overallRating} readOnly size="lg" />
                    <p className="text-slate-500 text-sm mt-2">
                        Média: <span className="font-bold text-slate-800">{overallAvg.toFixed(1)}/5</span> &bull; {relevantAssessments.length} avaliações
                    </p>
                </div>
            )}

            <div className="px-10 py-12 space-y-16 print:space-y-8 print:py-6">
                {/* ── 1. BNCC: MATRIZ CIRCULAR ────────────────────── */}
                <section className="break-inside-avoid page-break-inside-avoid print:h-[250mm] print:flex print:flex-col print:justify-center print:break-before-page print:page-break-before-always [&:has(.empty-state)]:print:hidden" style={{ pageBreakInside: "avoid" }}>
                    <div className="flex items-center gap-3 mb-8 print:mb-2">
                        <div className="w-1.5 h-6 bg-orange-500 rounded-full" />
                        <h2 className="text-xl font-bold text-slate-800">Trilha Habilidades (BNCC / IBIRÁ)</h2>
                    </div>
                    <div className="border border-slate-100 rounded-3xl p-8 print:p-0 bg-white flex justify-center items-center print:border-none print:shadow-none min-h-[600px] print:min-h-0 print:flex-1 shadow-sm">
                        <div className="w-full h-full flex items-center justify-center print:scale-90">
                            <RadialMatrix
                                data={filterTreeRootsForStudent(skillsTree, student.classId, effYear)}
                                treeType="skill"
                                assessments={relevantAssessments}
                                projects={studentProjects}
                                students={students}
                                selectedProjectId={"all"}
                                selectedStudentId={student.id}
                                selectedClassId={student.classId}
                                selectedYear={effYear}
                                libraryItems={libraryItems}
                            />
                        </div>
                    </div>
                </section>

                {/* ── 2. IBIRÁ: MATRIZ CIRCULAR ────────────────────── */}
                <section className="break-inside-avoid page-break-inside-avoid print:h-[250mm] print:flex print:flex-col print:justify-center print:break-before-page print:page-break-before-always [&:has(.empty-state)]:print:hidden" style={{ pageBreakInside: "avoid" }}>
                    <div className="flex items-center gap-3 mb-8 mt-16 print:mt-0 print:mb-2">
                        <div className="w-1.5 h-6 bg-green-600 rounded-full" />
                        <h2 className="text-xl font-bold text-slate-800">Trilha Competências (BNCC / IBIRÁ)</h2>
                    </div>
                    <div className="border border-slate-100 rounded-3xl p-8 print:p-0 bg-white flex justify-center items-center print:border-none print:shadow-none min-h-[600px] print:min-h-0 print:flex-1 shadow-sm">
                        <div className="w-full h-full flex items-center justify-center print:scale-90">
                            <RadialMatrix
                                data={filterTreeRootsForStudent(contentsTree, student.classId, effYear)}
                                treeType="content"
                                assessments={relevantAssessments}
                                projects={studentProjects}
                                students={students}
                                selectedProjectId={"all"}
                                selectedStudentId={student.id}
                                selectedClassId={student.classId}
                                selectedYear={effYear}
                                libraryItems={libraryItems}
                            />
                        </div>
                    </div>
                </section>

                {/* ── 3. PROFESSOR OBSERVATIONS ───────────────────────────── */}
                {relevantAssessments.filter(a => a.observations).length > 0 && (
                    <section className="print:break-before-page print:page-break-before-always print:pt-4">
                        <div className="flex items-center gap-3 mb-8 mt-16">
                            <div className="w-1.5 h-8 bg-indigo-500 rounded-full" />
                            <h2 className="text-2xl font-bold text-slate-800 tracking-tight">Registros e Observações</h2>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            {relevantAssessments.filter(a => a.observations).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).map(a => {
                                const date = new Date(a.createdAt).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
                                const trees = ["🌱", "🌿", "🌳", "🌲", "🍎"];
                                const nodeInfo = resolveNodeInfo(a.knowledgeNodeId || "", skillsTree, contentsTree, libraryItems);
                                return (
                                    <div key={a.id} className="bg-slate-50/40 border border-slate-100 rounded-3xl p-6 flex gap-6 hover:bg-white hover:shadow-xl transition-all duration-300 group print:break-inside-avoid print:page-break-inside-avoid">
                                        <div className="flex flex-col items-center gap-1 shrink-0 bg-white p-3 rounded-2xl shadow-sm border border-slate-100 min-w-[65px] h-fit group-hover:border-indigo-100 transition-colors">
                                            {a.rating ? (
                                                <>
                                                    <span className="text-3xl">{trees[a.rating - 1]}</span>
                                                    <span className="text-xs font-black text-slate-600 tracking-tighter">{a.rating}/5</span>
                                                </>
                                            ) : (
                                                <Target className="w-8 h-8 text-slate-200" />
                                            )}
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <div className="flex justify-between items-start mb-3">
                                                <span className="text-[10px] font-black text-emerald-600 uppercase tracking-[0.2em]">{date}</span>
                                                <span className="text-[10px] font-bold text-slate-400 truncate ml-4 bg-slate-100 px-2 py-0.5 rounded-full">{nodeInfo?.name}</span>
                                            </div>
                                            <p className="text-sm text-slate-600 leading-relaxed font-medium italic">&ldquo;{a.observations}&rdquo;</p>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </section>
                )}

                {/* ── 4. SESSION COMPONENT (Full Width) ─────────────────── */}
                {sessions.length > 0 && (
                    <section className="print:break-before-page print:page-break-before-always print:pt-4">
                        <div className="flex items-center gap-3 mb-8 mt-16">
                            <div className="w-1.5 h-8 bg-amber-500 rounded-full" />
                            <h2 className="text-2xl font-bold text-slate-800 tracking-tight">Sessões em Projeto</h2>
                        </div>
                        <div className="bg-white border border-slate-100 rounded-3xl shadow-sm overflow-hidden divide-y divide-slate-50">
                            {sessions.map(session => {
                                const sessionAssessments = relevantAssessments.filter(a => a.sessionId === session.id);
                                const lastRating = sessionAssessments.at(-1)?.rating;
                                const lastObs = sessionAssessments.at(-1)?.observations;
                                const dateStr = session.date
                                    ? (typeof session.date === "string" ? session.date.split("-").reverse().join("/") : "")
                                    : "";
                                const p = studentProjects.find(pr => pr.id === session.projectId);

                                const trees = ["🌱", "🌿", "🌳", "🌲", "🍎"];

                                return (
                                    <div key={session.id} className="p-6 flex items-center gap-8 hover:bg-slate-50 transition-colors print:break-inside-avoid print:page-break-inside-avoid">
                                        <div className="flex-1">
                                            <div className="flex items-center gap-2 mb-1">
                                                <p className="text-lg font-bold text-slate-800 leading-tight tracking-tight">
                                                    {session.title}
                                                </p>
                                                {p && <span className="text-xs bg-slate-100 text-slate-500 font-bold px-2 py-0.5 rounded-full uppercase tracking-tighter">Projeto: {p.title}</span>}
                                            </div>
                                            <p className="text-[10px] font-black text-emerald-600 uppercase tracking-[0.2em]">{dateStr}</p>
                                            {lastObs && <p className="text-sm text-slate-500 italic mt-3 border-l-4 border-slate-200 pl-4 leading-relaxed font-medium">&ldquo;{lastObs}&rdquo;</p>}
                                        </div>
                                        <div className="shrink-0 text-center bg-white rounded-2xl p-3 min-w-[80px] border border-slate-200 shadow-sm">
                                            {lastRating ? (
                                                <>
                                                    <div className="text-3xl leading-none mb-1">{trees[lastRating - 1]}</div>
                                                    <div className="text-xs font-black text-slate-600 tracking-tighter">{lastRating}/5</div>
                                                </>
                                            ) : (
                                                <span className="text-xs text-slate-300 font-bold uppercase tracking-widest italic">Pendente</span>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </section>
                )}

                {/* ── 5. BNCC: PROPOSTO VS DESENVOLVIDO ────────────────── */}
                <section className="break-inside-avoid print:break-before-page print:page-break-before-always print:pt-4 mt-16 print:mt-0 [&:has(.empty-state)]:print:hidden">
                    <div className="flex items-center gap-3 mb-8">
                        <div className="w-1.5 h-8 bg-indigo-500 rounded-full" />
                        <h2 className="text-2xl font-bold text-slate-800 tracking-tight">Desenvolvimento de Habilidades e Competências (por Áreas BNCC)</h2>
                    </div>
                    <div className="print:shadow-none print:border-none w-full min-w-0 overflow-hidden">
                        <SkillsChart
                            student={student}
                            filter="bncc"
                            period={period || "all"}
                            libraryItems={libraryItems}
                            assessments={assessments}
                            skillsTree={skillsTree}
                            contentsTree={contentsTree}
                        />
                    </div>
                </section>

                {/* ── 6. BNCC: TRILHA DE COMPETÊNCIAS E HABILIDADES ────────────────────── */}
                <section className="break-inside-avoid page-break-inside-avoid print:break-before-page print:page-break-before-always print:pt-4 mt-16 print:mt-0 [&:has(.empty-state)]:print:hidden" style={{ pageBreakInside: "avoid" }}>
                    <div className="flex items-center gap-3 mb-8">
                        <div className="w-1.5 h-6 bg-orange-500 rounded-full" />
                        <h2 className="text-xl font-bold text-slate-800">Trilha de Habilidades e Competências (BNCC)</h2>
                    </div>
                    <div className="print:shadow-none print:border-none w-full min-w-0 overflow-hidden">
                        <MilestoneReport
                            student={student}
                            filter="bncc"
                            period={period || "all"}
                            libraryItems={libraryItems}
                            assessments={assessments}
                            skillsTree={skillsTree}
                            contentsTree={contentsTree}
                        />
                    </div>
                </section>

                {/* ── 7. IBIRÁ: PROPOSTO VS DESENVOLVIDO ────────────────── */}
                <section className="break-inside-avoid print:break-before-page print:page-break-before-always print:pt-4 mt-16 print:mt-0 [&:has(.empty-state)]:print:hidden">
                    <div className="flex items-center gap-3 mb-8">
                        <div className="w-1.5 h-8 bg-green-500 rounded-full" />
                        <h2 className="text-2xl font-bold text-slate-800 tracking-tight">Desenvolvimento de Habilidades e Competências (por Áreas IBIRÁ)</h2>
                    </div>
                    <div className="print:shadow-none print:border-none w-full min-w-0 overflow-hidden">
                        <SkillsChart
                            student={student}
                            filter="ibira"
                            period={period || "all"}
                            libraryItems={libraryItems}
                            assessments={assessments}
                            skillsTree={skillsTree}
                            contentsTree={contentsTree}
                        />
                    </div>
                </section>

                {/* ── 8. IBIRÁ: TRILHA DE COMPETÊNCIAS E HABILIDADES ────────────────────── */}
                <section className="break-inside-avoid page-break-inside-avoid print:break-before-page print:page-break-before-always print:pt-4 mt-16 print:mt-0 [&:has(.empty-state)]:print:hidden" style={{ pageBreakInside: "avoid" }}>
                    <div className="flex items-center gap-3 mb-8">
                        <div className="w-1.5 h-6 bg-green-500 rounded-full" />
                        <h2 className="text-xl font-bold text-slate-800">Trilha de Habilidades e Competências (IBIRÁ)</h2>
                    </div>
                    <div className="print:shadow-none print:border-none w-full min-w-0 overflow-hidden">
                        <MilestoneReport
                            student={student}
                            filter="ibira"
                            period={period || "all"}
                            libraryItems={libraryItems}
                            assessments={assessments}
                            skillsTree={skillsTree}
                            contentsTree={contentsTree}
                        />
                    </div>
                </section>

                {/* ── 9. PHOTO GALLERY (Galeria de Vivências) ────────────────── */}
                {studentGallery.length > 0 && (
                    <section className="print:break-before-page print:page-break-before-always print:pt-4">
                        <div className="flex items-center gap-3 mb-8 mt-16">
                            <div className="w-1.5 h-8 bg-emerald-500 rounded-full" />
                            <h2 className="text-2xl font-bold text-slate-800 tracking-tight">Galeria de Vivências</h2>
                        </div>
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
                            {studentGallery.map((vivencia: any) => {
                                const firstImage = vivencia.images && vivencia.images.length > 0 ? vivencia.images[0] : vivencia.imageUrl;
                                return (
                                    <div 
                                        key={vivencia.id} 
                                        onClick={() => setSelectedEntry(vivencia)}
                                        className="group relative aspect-square overflow-hidden rounded-3xl border border-slate-200 shadow-sm hover:shadow-lg transition-all duration-300 cursor-pointer print:break-inside-avoid print:page-break-inside-avoid"
                                    >
                                        <img
                                            src={firstImage || "https://images.unsplash.com/photo-1503454537195-1dcabb73ffb9?auto=format&fit=crop&q=80&w=400&h=400"}
                                            alt={vivencia.title}
                                            className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700"
                                        />
                                        {(vivencia.images?.length || 0) > 1 && (
                                            <div className="absolute top-3 right-3 bg-black/60 text-white px-2 py-1 rounded-full text-[10px] font-bold z-10">
                                                +{vivencia.images.length - 1} foto{(vivencia.images.length - 1) > 1 ? "s" : ""}
                                            </div>
                                        )}
                                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-4 opacity-100 flex flex-col justify-end">
                                            <p className="text-white text-[10px] font-black uppercase tracking-widest mb-1">
                                                {vivencia.date.split("-").reverse().join("/")}
                                            </p>
                                            <p className="text-white text-xs font-bold line-clamp-2">{vivencia.title}</p>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </section>
                )}

                {/* ── 10. FOOTER ────────────────────────────────────────── */}
                <footer className="pt-10 border-t border-slate-100 text-center mt-16">
                    <div className="inline-block px-10 py-1 bg-slate-50 rounded-full border border-slate-100 mb-4">
                        <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">Escola Ibirá &bull; {today}</p>
                    </div>
                    <p className="text-xs text-slate-300">Este documento é confidencial e destinado exclusivamente ao acompanhamento pedagógico da família.</p>
                </footer>
            </div>
            
            <PortfolioEntryViewer
                open={!!selectedEntry}
                onOpenChange={(open) => !open && setSelectedEntry(null)}
                entry={selectedEntry}
            />
        </div>
    );
}

// ─────────────────────────────────────────────────────────────────────────
// Page Wrapper (with print/export controls)
// ─────────────────────────────────────────────────────────────────────────
// ─────────────────────────────────────────────────────────────────────────
// Page Content (using useSearchParams)
// ─────────────────────────────────────────────────────────────────────────
function ReportCardContent() {
    const searchParams = useSearchParams();
    const studentId = searchParams.get("student");
    const projectId = searchParams.get("project");
    const periodId = searchParams.get("period");

    const handlePrint = () => window.print();

    if (!studentId) {
        return <div className="text-center py-20 text-slate-400">Parâmetro de aluno ausente.</div>;
    }

    return (
        <>
            {/* Print styles */}
            <style>{`
                @media print {
                    .no-print { display: none !important; }
                    body { background: white; margin: 0; padding: 0; }
                    .report-card { 
                        box-shadow: none; 
                        width: 100% !important;
                        max-width: none !important;
                        margin: 0 !important;
                        border-radius: 0 !important;
                    }
                    .no-print-padding { padding: 0 !important; }
                }
            `}</style>

            {/* Controls bar (hidden on print) */}
            <div className="no-print bg-white border-b px-6 py-3 flex items-center gap-3 sticky top-0 z-10 shadow-sm">
                <Link href="/portfolio">
                    <Button variant="ghost" size="sm" className="gap-2">
                        <ChevronLeft className="w-4 h-4" /> Voltar ao Portfólio
                    </Button>
                </Link>
                <div className="flex-1" />
                <Button variant="outline" size="sm" onClick={handlePrint} className="gap-2">
                    <Printer className="w-4 h-4" /> Imprimir
                </Button>
                <Button size="sm" onClick={handlePrint} className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white">
                    <Download className="w-4 h-4" /> Exportar PDF
                </Button>
            </div>

            {/* Report content */}
            <div className="min-h-screen bg-slate-100 py-12 px-6 print:p-0 print:bg-white no-print-padding">
                <ReportCard studentId={studentId} projectId={projectId} period={periodId} />
            </div>
        </>
    );
}

// ─────────────────────────────────────────────────────────────────────────
// Main Page
// ─────────────────────────────────────────────────────────────────────────
export default function ReportCardPage() {
    return (
        <React.Suspense fallback={
            <div className="flex items-center justify-center p-12 min-h-screen">
                <Loader2 className="w-8 h-8 text-slate-400 animate-spin mr-3" />
                <span className="text-slate-500 font-medium">Carregando relatório...</span>
            </div>
        }>
            <ReportCardContent />
        </React.Suspense>
    );
}
