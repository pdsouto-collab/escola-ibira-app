"use client";

import { useEffect, useMemo, useState } from "react";
import { Student } from "@/types/student";
import { ProgressChart, ProgressChartData } from "@/components/assessment/progress-chart";
import { LibraryItem } from "@/types/library-item";
import { getListBncc } from "@/services/bncc.service";
import { AssessmentService } from "@/services/assessment.service";
import { Assessment } from "@/types/assessment";
import { getKnowledgeTrees } from "@/services/knowledge.service";
import { KnowledgeNode } from "@/types/knowledge-node";
import { buildCurriculumReport, CurriculumReportFilter } from "@/lib/curriculum-report";

interface SkillsChartProps {
    student: Student | undefined;
    filter?: CurriculumReportFilter;
    period?: string;
    year?: string;
    libraryItems?: LibraryItem[];
    assessments?: Assessment[];
    skillsTree?: KnowledgeNode[];
    contentsTree?: KnowledgeNode[];
}

export function SkillsChart({
    student,
    filter = "all",
    period = "all",
    year = "all",
    libraryItems: libraryItemsProp,
    assessments: assessmentsProp,
    skillsTree: skillsTreeProp,
    contentsTree: contentsTreeProp,
}: SkillsChartProps) {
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
                console.error("Erro ao carregar dados do gráfico:", error);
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

    const chartData: ProgressChartData[] = useMemo(() => {
        if (!report) return [];
        return report.groups.map(group => ({
            subject: group.subject,
            proposto: group.proposto,
            desenvolvido: group.desenvolvido,
            emDesenvolvimento: group.emDesenvolvimento,
            avaliado: group.avaliado,
            skillsCount: group.skillsCount,
            competenciesCount: group.competenciesCount,
            total: group.proposto,
            propostoItems: group.propostoItems,
            desenvolvidoItems: group.desenvolvidoItems,
            emDesenvolvimentoItems: group.emDesenvolvimentoItems,
        }));
    }, [report]);

    if (!student) {
        return (
            <div className="bg-white p-6 rounded-xl border shadow-sm text-center text-slate-400">
                Selecione um aluno para exibir o gráfico.
            </div>
        );
    }

    if (isLoading && !hasAllPreloaded) {
        return (
            <div className="bg-white p-6 rounded-xl border shadow-sm text-center text-slate-400">
                Carregando gráfico...
            </div>
        );
    }

    const summary = report?.summary;

    return (
        <div className="bg-white p-6 rounded-xl border shadow-sm w-full min-w-0 overflow-hidden space-y-6">
            <div>
                <h3 className="text-xl font-bold text-slate-800 break-words">Proposto vs. Desenvolvido</h3>
                <p className="text-sm text-slate-500 font-medium break-words">
                    Comparativo entre a Biblioteca da escola e o que já foi consolidado pela criança (avaliação 3-5) ou está em desenvolvimento (1-2).
                </p>
            </div>

            {summary && summary.totalProposed > 0 && (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Total Proposto</p>
                        <p className="text-2xl font-black text-slate-800 mt-1">{summary.totalProposed}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                            {summary.skillsProposed} habilidades • {summary.competenciesProposed} competências
                        </p>
                    </div>
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">Consolidadas (3–5)</p>
                        <div className="flex items-baseline gap-2 mt-1">
                            <p className="text-2xl font-black text-emerald-700">{summary.totalConsolidated}</p>
                            <span className="text-xs font-bold text-emerald-600">{summary.consolidationPct}%</span>
                        </div>
                        <p className="text-[11px] text-emerald-700/80 mt-0.5">
                            {summary.skillsConsolidated} hab. • {summary.competenciesConsolidated} comp.
                        </p>
                    </div>
                    <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700">Em desenvolvimento (1–2)</p>
                        <p className="text-2xl font-black text-amber-700 mt-1">{summary.totalInProgress}</p>
                        <p className="text-[11px] text-amber-700/80 mt-0.5">Em acompanhamento docente</p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Não avaliadas</p>
                        <p className="text-2xl font-black text-slate-600 mt-1">{summary.totalNotAssessed}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">Aguardando registro na Trilha</p>
                    </div>
                </div>
            )}

            <ProgressChart data={chartData} />
        </div>
    );
}
