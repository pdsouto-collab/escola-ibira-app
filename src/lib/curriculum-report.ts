import { Assessment } from "@/types/assessment";
import { AssessmentAttachment } from "@/types/assessment-attachment";
import { KnowledgeNode } from "@/types/knowledge-node";
import { LibraryItem } from "@/types/library-item";
import { Student } from "@/types/student";
import { matchesPeriod } from "@/lib/filter-utils";

export type CurriculumReportFilter = "bncc" | "ibira" | "all";
export type CurriculumItemStatus = "consolidated" | "in_progress" | "not_assessed";

export interface CurriculumReportItem {
    key: string;
    nodeId: string;
    libraryItemId?: string;
    code?: string;
    name: string;
    description: string;
    subGroup: string;
    itemType: "skill" | "content";
    isBNCC: boolean;
    rating?: number;
    status: CurriculumItemStatus;
    observations?: string;
    attachments: AssessmentAttachment[];
    assessedAt?: string;
    assessmentsCount: number;
    fromBaseTree: boolean;
}

export interface CurriculumReportGroup {
    subject: string;
    items: CurriculumReportItem[];
    proposto: number;
    desenvolvido: number;
    emDesenvolvimento: number;
    avaliado: number;
    naoAvaliado: number;
    skillsCount: number;
    competenciesCount: number;
    progress: number;
    propostoItems: string[];
    desenvolvidoItems: string[];
    emDesenvolvimentoItems: string[];
}

export interface CurriculumReportSummary {
    totalProposed: number;
    totalConsolidated: number;
    totalInProgress: number;
    totalAssessed: number;
    totalNotAssessed: number;
    skillsProposed: number;
    competenciesProposed: number;
    skillsConsolidated: number;
    competenciesConsolidated: number;
    consolidationPct: number;
}

export interface CurriculumReportResult {
    groups: CurriculumReportGroup[];
    allItems: CurriculumReportItem[];
    summary: CurriculumReportSummary;
}

interface BuildCurriculumReportParams {
    student: Student;
    filter?: CurriculumReportFilter;
    effYear?: string;
    libraryItems: LibraryItem[];
    assessments: Assessment[];
    skillsTree: KnowledgeNode[];
    contentsTree: KnowledgeNode[];
}

interface TreeNodeMeta {
    node: KnowledgeNode;
    mescladoName?: string;
    macroName?: string;
    treeType: "skill" | "content";
    canonicalKey: string;
    libraryItem?: LibraryItem;
}

const BNCC_CODE_REGEX = /^(EI|EF|EM)\d{2}/i;

export function normKey(value?: string | null): string {
    return value ? value.trim().toLowerCase() : "";
}

/**
 * Filters root nodes of a single knowledge tree (skills OR contents) independently
 * for the target class and academic year, falling back to global roots when a class
 * has no class-specific roots for that tree.
 */
export function filterTreeRootsForStudent(
    tree: KnowledgeNode[],
    classId: string | undefined,
    effYear: string = "all"
): KnowledgeNode[] {
    const periodFiltered = (tree || []).filter(
        node => !node.period || node.period === "all" || matchesPeriod(node.period, null, effYear)
    );

    if (!classId || classId === "all") {
        return periodFiltered;
    }

    const classSpecific = periodFiltered.filter(node => node.classId === classId);
    if (classSpecific.length > 0) {
        return classSpecific;
    }

    return periodFiltered.filter(node => !node.classId || node.classId === "all");
}

function resolveLibraryItemByKey(
    rawKey: string | null | undefined,
    libraryByKey: Map<string, LibraryItem>
): LibraryItem | undefined {
    const k = normKey(rawKey);
    if (!k) return undefined;
    return libraryByKey.get(k);
}

function resolveIsBNCC(node?: KnowledgeNode, libraryItem?: LibraryItem): boolean {
    if (libraryItem) {
        return libraryItem.isBNCC === true;
    }
    const libId = node?.libraryItemId?.trim() || "";
    if (libId && BNCC_CODE_REGEX.test(libId)) {
        return true;
    }
    if (node?.description?.trim().startsWith("BNCC:")) {
        return true;
    }
    return false;
}

function resolveItemType(
    treeType?: "skill" | "content",
    libraryItem?: LibraryItem,
    node?: KnowledgeNode
): "skill" | "content" {
    if (libraryItem?.type === "content") return "content";
    if (libraryItem?.type === "skill") return "skill";
    if (node?.type === "content" || treeType === "content") return "content";
    return "skill";
}

function resolveDescription(libraryItem?: LibraryItem, node?: KnowledgeNode): string {
    const libDesc = libraryItem?.description?.trim();
    if (libDesc) return libDesc;

    const nodeDesc = node?.description?.trim();
    if (nodeDesc && !nodeDesc.startsWith("BNCC:")) {
        return nodeDesc;
    }
    return "";
}

function matchesFilter(isBNCC: boolean, filter: CurriculumReportFilter): boolean {
    if (filter === "bncc") return isBNCC === true;
    if (filter === "ibira") return isBNCC === false;
    return true;
}

function sortReportItems(a: CurriculumReportItem, b: CurriculumReportItem): number {
    const aEval = (a.rating ?? 0) > 0 || a.assessmentsCount > 0 ? 1 : 0;
    const bEval = (b.rating ?? 0) > 0 || b.assessmentsCount > 0 ? 1 : 0;
    if (aEval !== bEval) return bEval - aEval;

    if (aEval === 1) {
        const aRating = a.rating ?? 0;
        const bRating = b.rating ?? 0;
        if (aRating !== bRating) return bRating - aRating;
    }

    const aLabel = a.code || a.name;
    const bLabel = b.code || b.name;
    const cmp = aLabel.localeCompare(bLabel, "pt-BR");
    if (cmp !== 0) return cmp;
    return a.name.localeCompare(b.name, "pt-BR");
}

function buildReportItem(params: {
    canonicalKey: string;
    nodeId: string;
    libraryItem?: LibraryItem;
    node?: KnowledgeNode;
    mescladoName?: string;
    macroName?: string;
    treeType: "skill" | "content";
    assessments: Assessment[];
    fromBaseTree: boolean;
}): CurriculumReportItem {
    const {
        canonicalKey,
        nodeId,
        libraryItem,
        node,
        mescladoName,
        macroName,
        treeType,
        assessments,
        fromBaseTree,
    } = params;

    const isBNCC = resolveIsBNCC(node, libraryItem);
    const itemType = resolveItemType(treeType, libraryItem, node);

    const rawLibId = node?.libraryItemId?.trim() || undefined;
    const code =
        libraryItem?.code?.trim() ||
        (rawLibId && BNCC_CODE_REGEX.test(rawLibId) ? rawLibId : undefined);

    const name = libraryItem?.name?.trim() || node?.name?.trim() || code || nodeId;
    const description = resolveDescription(libraryItem, node);
    const subGroup =
        libraryItem?.subGroup?.trim() ||
        mescladoName?.trim() ||
        macroName?.trim() ||
        "Outros";

    const ratedAssessment = assessments.find(a => typeof a.rating === "number" && a.rating > 0);
    const rating = ratedAssessment?.rating;

    let status: CurriculumItemStatus = "not_assessed";
    if (rating !== undefined) {
        status = rating >= 3 ? "consolidated" : "in_progress";
    }

    const obsAssessment = assessments.find(
        a => typeof a.observations === "string" && a.observations.trim().length > 0
    );
    const observations = obsAssessment?.observations?.trim();

    const attAssessment = assessments.find(
        a => Array.isArray(a.attachments) && a.attachments.length > 0
    );
    const attachments: AssessmentAttachment[] = attAssessment?.attachments ?? [];

    const assessedAt = assessments[0]?.createdAt;

    return {
        key: canonicalKey,
        nodeId,
        libraryItemId: libraryItem?.id || rawLibId,
        code,
        name,
        description,
        subGroup,
        itemType,
        isBNCC,
        rating,
        status,
        observations,
        attachments,
        assessedAt,
        assessmentsCount: assessments.length,
        fromBaseTree,
    };
}

/**
 * Builds the end-to-end BNCC or Ibirá curriculum report for a student, combining:
 * - Both Skills (Habilidades) and Contents/Competencies (Competências) trees
 * - Safe matching across LibraryItem.id and LibraryItem.code (case-insensitive)
 * - Independent class-to-global fallback per tree
 * - Rollup of Level 4 (atomico) assessments to parent Level 3 (micro) items
 * - Safety net for valid assessments outside the active base tree
 */
export function buildCurriculumReport({
    student,
    filter = "all",
    effYear = "all",
    libraryItems,
    assessments,
    skillsTree,
    contentsTree,
}: BuildCurriculumReportParams): CurriculumReportResult {
    const libraryByKey = new Map<string, LibraryItem>();
    for (const item of libraryItems || []) {
        if (!item) continue;
        const idKey = normKey(item.id);
        if (idKey) libraryByKey.set(idKey, item);
        const codeKey = normKey(item.code);
        if (codeKey) libraryByKey.set(codeKey, item);
    }

    const nodeIdToCanonicalKey = new Map<string, string>();
    const microMetaByCanonicalKey = new Map<string, TreeNodeMeta>();

    const indexTree = (
        nodes: KnowledgeNode[],
        treeType: "skill" | "content",
        macroName?: string,
        mescladoName?: string,
        parentCanonicalKey?: string,
        parentMicroId?: string
    ) => {
        for (const node of nodes || []) {
            if (!node) continue;
            const currentMacro = node.level === "macro" ? node.name : macroName;
            const currentMesclado = node.level === "mesclado" ? node.name : mescladoName;

            const directLibItem = resolveLibraryItemByKey(node.libraryItemId, libraryByKey);
            const nodeLibKey = normKey(node.libraryItemId);

            let canonicalKey = "";
            if (node.level === "micro") {
                canonicalKey = directLibItem
                    ? normKey(directLibItem.id)
                    : nodeLibKey || normKey(node.id);
            } else if (node.level === "atomico") {
                canonicalKey =
                    parentCanonicalKey ||
                    (directLibItem ? normKey(directLibItem.id) : nodeLibKey) ||
                    normKey(parentMicroId || node.id);
            } else {
                canonicalKey = directLibItem
                    ? normKey(directLibItem.id)
                    : nodeLibKey || normKey(node.id);
            }

            if (node.id && canonicalKey) {
                nodeIdToCanonicalKey.set(normKey(node.id), canonicalKey);
            }

            if (node.level === "micro" && canonicalKey && !microMetaByCanonicalKey.has(canonicalKey)) {
                microMetaByCanonicalKey.set(canonicalKey, {
                    node,
                    macroName: currentMacro,
                    mescladoName: currentMesclado,
                    treeType,
                    canonicalKey,
                    libraryItem: directLibItem,
                });
            }

            if (node.children && node.children.length > 0) {
                indexTree(
                    node.children,
                    treeType,
                    currentMacro,
                    currentMesclado,
                    node.level === "micro" ? canonicalKey : parentCanonicalKey,
                    node.level === "micro" ? node.id : parentMicroId
                );
            }
        }
    };

    indexTree(skillsTree || [], "skill");
    indexTree(contentsTree || [], "content");

    // Filter student assessments and group them by canonical key (sorted newest first)
    const studentAssessments = (assessments || [])
        .filter(
            a =>
                a &&
                (a.studentId === student.id ||
                    (a.scope === "class" && a.classId === student.classId)) &&
                matchesPeriod(a.period, a.createdAt, effYear)
        )
        .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

    const assessmentsByKey = new Map<string, Assessment[]>();
    for (const assessment of studentAssessments) {
        const rawNodeId = normKey(assessment.knowledgeNodeId);
        if (!rawNodeId) continue;

        let canonicalKey = nodeIdToCanonicalKey.get(rawNodeId);
        if (!canonicalKey) {
            const matchedLib = libraryByKey.get(rawNodeId);
            canonicalKey = matchedLib ? normKey(matchedLib.id) : rawNodeId;
        }

        const bucket = assessmentsByKey.get(canonicalKey);
        if (bucket) {
            bucket.push(assessment);
        } else {
            assessmentsByKey.set(canonicalKey, [assessment]);
        }
    }

    const activeSkillRoots = filterTreeRootsForStudent(skillsTree || [], student.classId, effYear);
    const activeContentRoots = filterTreeRootsForStudent(contentsTree || [], student.classId, effYear);

    const itemsMap = new Map<string, CurriculumReportItem>();

    const collectActiveMicros = (
        nodes: KnowledgeNode[],
        treeType: "skill" | "content",
        macroName?: string,
        mescladoName?: string
    ) => {
        for (const node of nodes || []) {
            if (!node) continue;
            const currentMacro = node.level === "macro" ? node.name : macroName;
            const currentMesclado = node.level === "mesclado" ? node.name : mescladoName;

            if (node.level === "micro") {
                const libraryItem = resolveLibraryItemByKey(node.libraryItemId, libraryByKey);
                const isBNCC = resolveIsBNCC(node, libraryItem);

                if (matchesFilter(isBNCC, filter)) {
                    const canonicalKey = libraryItem
                        ? normKey(libraryItem.id)
                        : normKey(node.libraryItemId) || normKey(node.id);

                    if (!itemsMap.has(canonicalKey)) {
                        const bucket = assessmentsByKey.get(canonicalKey) || [];
                        itemsMap.set(
                            canonicalKey,
                            buildReportItem({
                                canonicalKey,
                                nodeId: node.id,
                                libraryItem,
                                node,
                                mescladoName: currentMesclado,
                                macroName: currentMacro,
                                treeType,
                                assessments: bucket,
                                fromBaseTree: true,
                            })
                        );
                    }
                }
            }

            if (node.children && node.children.length > 0) {
                collectActiveMicros(node.children, treeType, currentMacro, currentMesclado);
            }
        }
    };

    collectActiveMicros(activeSkillRoots, "skill");
    collectActiveMicros(activeContentRoots, "content");

    // Safety net: ensure any assessed LibraryItem or micro node outside the active base tree
    // that matches the report filter is still included and never silently dropped.
    for (const [canonicalKey, bucket] of assessmentsByKey.entries()) {
        if (itemsMap.has(canonicalKey)) continue;

        const libraryItem = libraryByKey.get(canonicalKey);
        const microMeta = microMetaByCanonicalKey.get(canonicalKey);

        if (!libraryItem && !microMeta) continue;

        const effectiveLib = libraryItem || microMeta?.libraryItem;
        const isBNCC = resolveIsBNCC(microMeta?.node, effectiveLib);
        if (!matchesFilter(isBNCC, filter)) continue;

        itemsMap.set(
            canonicalKey,
            buildReportItem({
                canonicalKey,
                nodeId: microMeta?.node.id || effectiveLib?.id || canonicalKey,
                libraryItem: effectiveLib,
                node: microMeta?.node,
                mescladoName: microMeta?.mescladoName,
                macroName: microMeta?.macroName,
                treeType: microMeta?.treeType || (effectiveLib?.type === "content" ? "content" : "skill"),
                assessments: bucket,
                fromBaseTree: false,
            })
        );
    }

    const allItems = Array.from(itemsMap.values()).sort(sortReportItems);

    const groupsMap = new Map<string, CurriculumReportItem[]>();
    for (const item of allItems) {
        const list = groupsMap.get(item.subGroup);
        if (list) {
            list.push(item);
        } else {
            groupsMap.set(item.subGroup, [item]);
        }
    }

    const groups: CurriculumReportGroup[] = Array.from(groupsMap.entries())
        .sort(([a], [b]) => a.localeCompare(b, "pt-BR"))
        .map(([subject, groupItems]) => {
            const sortedItems = [...groupItems].sort(sortReportItems);
            const consolidated = sortedItems.filter(i => i.status === "consolidated");
            const inProgress = sortedItems.filter(i => i.status === "in_progress");
            const notAssessed = sortedItems.filter(i => i.status === "not_assessed");
            const proposto = sortedItems.length;
            const desenvolvido = consolidated.length;
            const emDesenvolvimento = inProgress.length;
            const avaliado = desenvolvido + emDesenvolvimento;
            const naoAvaliado = notAssessed.length;

            return {
                subject,
                items: sortedItems,
                proposto,
                desenvolvido,
                emDesenvolvimento,
                avaliado,
                naoAvaliado,
                skillsCount: sortedItems.filter(i => i.itemType === "skill").length,
                competenciesCount: sortedItems.filter(i => i.itemType === "content").length,
                progress: proposto > 0 ? Math.round((desenvolvido / proposto) * 100) : 0,
                propostoItems: sortedItems.map(i => (i.code ? `${i.code} - ${i.name}` : i.name)),
                desenvolvidoItems: consolidated.map(i => (i.code ? `${i.code} - ${i.name}` : i.name)),
                emDesenvolvimentoItems: inProgress.map(i => (i.code ? `${i.code} - ${i.name}` : i.name)),
            };
        });

    const totalProposed = allItems.length;
    const totalConsolidated = allItems.filter(i => i.status === "consolidated").length;
    const totalInProgress = allItems.filter(i => i.status === "in_progress").length;
    const totalAssessed = totalConsolidated + totalInProgress;
    const totalNotAssessed = totalProposed - totalAssessed;

    const skills = allItems.filter(i => i.itemType === "skill");
    const competencies = allItems.filter(i => i.itemType === "content");

    return {
        groups,
        allItems,
        summary: {
            totalProposed,
            totalConsolidated,
            totalInProgress,
            totalAssessed,
            totalNotAssessed,
            skillsProposed: skills.length,
            competenciesProposed: competencies.length,
            skillsConsolidated: skills.filter(i => i.status === "consolidated").length,
            competenciesConsolidated: competencies.filter(i => i.status === "consolidated").length,
            consolidationPct: totalProposed > 0 ? Math.round((totalConsolidated / totalProposed) * 100) : 0,
        },
    };
}
