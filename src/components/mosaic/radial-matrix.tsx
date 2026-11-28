"use client";

import React, { useMemo } from "react";
import { KnowledgeNode, KnowledgeLevel } from "@/lib/data";
import { Assessment } from "@/types/assessment";
import { Project } from "@/types/project";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Student } from "@/types/student";
import { LibraryItem } from "@/types/library-item";

import { matchesPeriod } from "@/lib/filter-utils";

interface RadialMatrixProps {
    data: KnowledgeNode[]; // Extracted from Admin Panel Tree
    treeType: "skill" | "content";
    assessments: Assessment[];
    projects: Project[];
    students: Student[];
    selectedStudentId: string;
    selectedClassId: string;
    selectedProjectId?: string;
    selectedSemester?: string;
    selectedYear?: string;
    drilledNodeId?: string;
    libraryItems?: LibraryItem[];
    onNodeClick?: (node: KnowledgeNode) => void;
    onNodeDoubleClick?: (node: KnowledgeNode) => void;
}

// ----------------------------------------------------------------------
// Geometry Utils
// ----------------------------------------------------------------------

function polarToCartesian(centerX: number, centerY: number, radius: number, angleInDegrees: number) {
    const angleInRadians = (angleInDegrees - 90) * Math.PI / 180.0;
    return {
        x: centerX + (radius * Math.cos(angleInRadians)),
        y: centerY + (radius * Math.sin(angleInRadians))
    };
}

function describeArc(x: number, y: number, innerRadius: number, outerRadius: number, startAngle: number, endAngle: number) {
    const start = polarToCartesian(x, y, outerRadius, endAngle);
    const end = polarToCartesian(x, y, outerRadius, startAngle);
    const startInner = polarToCartesian(x, y, innerRadius, endAngle);
    const endInner = polarToCartesian(x, y, innerRadius, startAngle);

    const largeArcFlag = endAngle - startAngle <= 180 ? "0" : "1";

    return [
        "M", start.x, start.y,
        "A", outerRadius, outerRadius, 0, largeArcFlag, 0, end.x, end.y,
        "L", endInner.x, endInner.y,
        "A", innerRadius, innerRadius, 0, largeArcFlag, 1, startInner.x, startInner.y,
        "Z"
    ].join(" ");
}

// ----------------------------------------------------------------------
// Aggregation & State Calculations
// ----------------------------------------------------------------------

function getSatLevelSit02(score: number): number {
    if (score >= 4.0) return 4; // High
    if (score >= 3.0) return 3; // Med
    if (score >= 2.0) return 2; // Low
    if (score >= 1.0) return 1; // Base
    return 0; // Not saturated / 0
}

function getPoints(rating?: number): number {
    if (!rating) return 0;
    return rating;
}

function countLeavesForRender(node: KnowledgeNode, currentDepth: number, maxDepth: number): number {
    if (currentDepth === maxDepth - 2) {
        return 1;
    }
    if (!node.children || node.children.length === 0 || currentDepth >= maxDepth - 1) {
        return 1;
    }
    return node.children.reduce((acc, child) => acc + countLeavesForRender(child, currentDepth + 1, maxDepth), 0);
}

// ----------------------------------------------------------------------
// Base Colors
// ----------------------------------------------------------------------
const BASE_COLORS = [
    "#3b82f6", // blue
    "#10b981", // green
    "#8b5cf6", // purple
    "#f59e0b", // yellow
    "#ef4444", // red
    "#06b6d4"  // cyan
];

interface LibraryLookup {
    byId: Map<string, LibraryItem>;
    byCode: Map<string, LibraryItem>;
}

function buildLibraryLookup(libraryItems: LibraryItem[] = []): LibraryLookup {
    const byId = new Map<string, LibraryItem>();
    const byCode = new Map<string, LibraryItem>();
    for (const item of libraryItems) {
        if (!item) continue;
        if (item.id) byId.set(item.id.trim().toLowerCase(), item);
        if (item.code) byCode.set(item.code.trim().toLowerCase(), item);
    }
    return { byId, byCode };
}

function getNodeMatchKeys(node: KnowledgeNode, lookup: LibraryLookup): Set<string> {
    const keys = new Set<string>();
    if (node.id) {
        keys.add(node.id.trim().toLowerCase());
    }
    if (node.libraryItemId) {
        const libKey = node.libraryItemId.trim().toLowerCase();
        keys.add(libKey);
        const item = lookup.byId.get(libKey) || lookup.byCode.get(libKey);
        if (item) {
            if (item.id) keys.add(item.id.trim().toLowerCase());
            if (item.code) keys.add(item.code.trim().toLowerCase());
        }
    }
    return keys;
}

function getNodeData(
    node: KnowledgeNode,
    assessments: Assessment[] = [],
    projects: Project[] = [],
    studentId: string = "all",
    classId: string = "all",
    selectedProjectId: string = "all",
    libraryItems: LibraryItem[] = [],
    selectedYear = "all",
    lookup: LibraryLookup = buildLibraryLookup(libraryItems),
    studentClassMap: Map<string, string> = new Map(),
    rootClassId?: string
): { points: number; maxPoints: number; sat: number; isTrabalhado: boolean } {
    const relevantProjects = (projects || []).filter(p => {
        if (!p) return false;
        const isEligibleStatus = p.status === 'active' || p.status === 'completed';
        const matchesFilter = selectedProjectId === "all" || p.id === selectedProjectId;
        return isEligibleStatus && matchesFilter;
    });

    const nodeKeys = getNodeMatchKeys(node, lookup);

    // Check if node itself or any of its children are in a project
    const checkInProject = (n: KnowledgeNode, nKeys?: Set<string>): boolean => {
        if (!n) return false;
        const keys = nKeys || getNodeMatchKeys(n, lookup);
        const inThisNode = relevantProjects.some(p => {
            if (!p) return false;
            const pStudents = Array.isArray(p.students) ? p.students : [];
            const pClasses = Array.isArray(p.classes) ? p.classes : [];
            const pBnccSkills = Array.isArray(p.bnccSkillIds) ? p.bnccSkillIds : [];
            const pContents = Array.isArray(p.contentIds) ? p.contentIds : [];

            if (rootClassId && rootClassId !== "all" && pClasses.length > 0 && !pClasses.includes(rootClassId)) {
                return false;
            }

            // Check student/class context: either student is directly assigned or student's class is assigned
            const studentMatch = studentId && studentId !== "all"
                ? (
                    pStudents.includes(studentId) ||
                    (classId && classId !== "all" && pClasses.includes(classId)) ||
                    (rootClassId && rootClassId !== "all" && pClasses.includes(rootClassId))
                )
                : true;
            const classMatch = classId && classId !== "all"
                ? (pClasses.length === 0 || pClasses.includes(classId))
                : true;

            if (!studentMatch || !classMatch) return false;

            const matchesSkill = pBnccSkills.some(id => typeof id === "string" && keys.has(id.trim().toLowerCase()));
            if (matchesSkill) return true;

            const matchesContent = pContents.some(id => typeof id === "string" && keys.has(id.trim().toLowerCase()));
            return matchesContent;
        });

        if (inThisNode) return true;
        // Only recurse into children for non-micro nodes.
        // Micro (level 3) should only match on itself, not inherit from atomico children.
        if (n.level !== "micro" && n.children && Array.isArray(n.children)) {
            return n.children.some(child => checkInProject(child));
        }
        return false;
    };

    let isTrabalhado = checkInProject(node, nodeKeys);

    // 2. Get direct assessment for this student/class/project and this node filtered by semester and year
    const filteredAssessments = (assessments || []).filter(a =>
        a && matchesPeriod(a.period, a.createdAt, selectedYear)
    );

    const studentAssessments = filteredAssessments.filter(a => {
        if (!a.knowledgeNodeId || !nodeKeys.has(a.knowledgeNodeId.trim().toLowerCase())) {
            return false;
        }
        if (selectedProjectId !== "all") {
            if (a.projectId) {
                if (a.projectId !== selectedProjectId) return false;
            } else if (!isTrabalhado) {
                return false;
            }
        }
        if (studentId !== "all") {
            return a.studentId === studentId || (a.scope === "class" && a.classId === classId);
        }
        if (classId !== "all") {
            return a.classId === classId || Boolean(a.studentId && studentClassMap.get(a.studentId) === classId);
        }
        if (rootClassId && rootClassId !== "all") {
            if (a.classId) return a.classId === rootClassId;
            if (a.studentId && studentClassMap.has(a.studentId)) {
                return studentClassMap.get(a.studentId) === rootClassId;
            }
        }
        return true;
    });

    // Sort by date descending
    const latestRating = studentAssessments.length > 0
        ? [...studentAssessments].sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())[0].rating
        : undefined;

    const directPoints = getPoints(latestRating);
    const directSat = getSatLevelSit02(directPoints);

    // 2. Recursive points from children
    let childPoints = 0;
    let childMaxPoints = 0;
    let childSats: number[] = [];

    if (node.children && node.children.length > 0) {
        node.children.forEach(child => {
            const cData = getNodeData(
                child,
                assessments,
                projects,
                studentId,
                classId,
                selectedProjectId,
                libraryItems,
                selectedYear,
                lookup,
                studentClassMap,
                rootClassId
            );
            childPoints += cData.points;
            childMaxPoints += cData.maxPoints;
            if (cData.sat > 0) childSats.push(cData.sat);
            if (cData.isTrabalhado) isTrabalhado = true;
        });
    }


    if (node.level === "atomico") {
        // L4: Habilidade específica ou Evidência
        // Always Sit 02
        return { points: directPoints, maxPoints: 5, sat: directSat, isTrabalhado };
    }

    // L1/L2/L3: Macro/Mesclado/Micro
    const avgSat = childSats.length > 0 ? childSats.reduce((a, b) => a + b, 0) / childSats.length : 0;
    return { points: directPoints + childPoints, maxPoints: 5 + childMaxPoints, sat: Math.max(directSat, Math.ceil(avgSat)), isTrabalhado };
}

export function RadialMatrix({
    data,
    treeType,
    assessments,
    projects,
    students,
    selectedStudentId,
    selectedClassId,
    selectedProjectId = "all",
    selectedYear = "all",
    drilledNodeId,
    libraryItems,
    onNodeClick,
    onNodeDoubleClick
}: RadialMatrixProps) {
    const size = 800;
    const center = size / 2;
    const centerHoleRadius = 80;
    const maxRadius = size / 2 - 20;

    // Determine how many rings to draw based on drill down state
    // Default view: Eixo (Anel 1) > Competencia (Anel 2) > Habilidade (Anel 3) = 3 rings max
    // Drilled view: Competencia (Anel 1) > Habilidade (Anel 2) = 2 rings max
    const maxDepth = drilledNodeId ? 2 : 3;

    // Proportional widths for rings
    // 3 rings (default): 15% (Macro), 15% (Mesclado), 70% (Micro)
    // 2 rings (drilled): 25% (Mesclado), 75% (Micro)
    const getRingRadii = (depth: number) => {
        const totalUsableRadius = maxRadius - centerHoleRadius;

        if (maxDepth === 3) {
            const ratios = [0.15, 0.15, 0.70];
            let innerOffset = 0;
            for (let i = 0; i < depth; i++) {
                innerOffset += ratios[i] * totalUsableRadius;
            }
            const innerR = centerHoleRadius + innerOffset;
            const outerR = innerR + (ratios[depth] * totalUsableRadius);
            return { innerR, outerR };
        } else {
            // maxDepth === 2 (Drilled)
            const ratios = [0.25, 0.75];
            let innerOffset = 0;
            for (let i = 0; i < depth; i++) {
                innerOffset += ratios[i] * totalUsableRadius;
            }
            const innerR = centerHoleRadius + innerOffset;
            const outerR = innerR + (ratios[depth] * totalUsableRadius);
            return { innerR, outerR };
        }
    };

    const gap = 2; // Gap between slices

    // Truncate the tree if needed to only show up to maxDepth layers
    // The data passed respects `drilledNodeId` logic from container 
    // (if drilled, data = [drilledNode], so its children become the first ring)

    const nodesToRender = drilledNodeId && data.length === 1 && data[0].children ? data[0].children : data;

    const libraryLookup = useMemo(() => buildLibraryLookup(libraryItems || []), [libraryItems]);
    const studentClassMap = useMemo(() => {
        const m = new Map<string, string>();
        for (const s of students || []) {
            if (s && s.id && s.classId) m.set(s.id, s.classId);
        }
        return m;
    }, [students]);

    // Total geometric "leaves" at the edge of the circle
    const totalLeaves = useMemo(() => {
        const total = nodesToRender.reduce((acc, node) => acc + countLeavesForRender(node, 0, maxDepth), 0);
        return total > 0 ? total : 1; // Prevent division by zero
    }, [nodesToRender, maxDepth]);

    // Recursive function to draw the arcs
    const renderArcs = (
        nodes: KnowledgeNode[],
        startAngle: number,
        depth: number, // 0 to maxDepth - 1
        parentColor: string,
        parentIndexOffset: number = 0,
        parentAngleSpan?: number,
        studentId?: string,
        classId?: string,
        projectId?: string,
        currentRootClassId?: string
    ) => {
        let currentStartAngle = startAngle;
        const elements: React.ReactNode[] = [];
        const stackRadially = depth === maxDepth - 1;

        nodes.forEach((node, idx) => {
            let angleSpan: number;

            if (stackRadially && parentAngleSpan !== undefined) {
                angleSpan = parentAngleSpan;
            } else {
                const leaves = countLeavesForRender(node, depth, maxDepth);
                angleSpan = (leaves / totalLeaves) * 360;
            }

            const endAngle = currentStartAngle + angleSpan;

            const { innerR: baseInnerR, outerR: baseOuterR } = getRingRadii(depth);
            let innerR = baseInnerR;
            let outerR = baseOuterR;

            if (stackRadially) {
                const currentRingWidth = baseOuterR - baseInnerR;
                const stackedWidth = currentRingWidth / Math.max(1, nodes.length);
                innerR = baseInnerR + (idx * stackedWidth);
                outerR = innerR + stackedWidth;
            } else {
                innerR = baseInnerR;
                outerR = baseOuterR;
            }

            let baseColor = parentColor;
            if (depth === 0) {
                baseColor = BASE_COLORS[(parentIndexOffset + idx) % BASE_COLORS.length];
            }

            const effectiveRootClassId = depth === 0
                ? (node.classId || (drilledNodeId ? data[0]?.classId : undefined))
                : currentRootClassId;

            const isViewingEvaluation = (studentId && studentId !== "all") || (classId && classId !== "all") || (projectId && projectId !== "all");

            const nodeData = isViewingEvaluation
                ? getNodeData(
                    node,
                    assessments,
                    projects,
                    studentId || "all",
                    classId || "all",
                    projectId || "all",
                    libraryItems || [],
                    selectedYear,
                    libraryLookup,
                    studentClassMap,
                    effectiveRootClassId
                )
                : { points: 0, maxPoints: 0, sat: 0, isTrabalhado: false };
            const satLevel = nodeData.sat;
            const isTrabalhado = nodeData.isTrabalhado;

            const effectiveDepth = drilledNodeId ? depth + 1 : depth;

            // Saturation colors
            let fillColor = baseColor;
            let opacity = 0;
            let strokeColor = "white";
            let strokeWidth = "1.5";

            if (isViewingEvaluation) {
                if (satLevel === 0) {
                    fillColor = isTrabalhado ? "url(#diagonalHatch)" : "white";
                    opacity = 1;
                    strokeColor = isTrabalhado || !projectId || projectId === "all" ? baseColor : "#e2e8f0";
                    strokeWidth = isTrabalhado ? "2" : (projectId && projectId !== "all" ? "1" : "1.5");
                } else if (satLevel === 1) {
                    opacity = 0.35;
                } else if (satLevel === 2) {
                    opacity = 0.65;
                } else {
                    opacity = 1.0;
                }
            } else {
                // Default view (no student selected)
                opacity = effectiveDepth === 0 ? 0.3 : (effectiveDepth === 1 ? 0.6 : 0.9);
            }

            const rGap = stackRadially && nodes.length > 1 ? 1 : 0;
            const actualGap = angleSpan > gap ? gap : 0;
            const pathData = describeArc(center, center, innerR + rGap, outerR - rGap, currentStartAngle + actualGap / 2, endAngle - actualGap / 2);

            const libKey = node.libraryItemId?.trim().toLowerCase();
            const matchedLib = libKey ? (libraryLookup.byId.get(libKey) || libraryLookup.byCode.get(libKey)) : undefined;
            const tooltipDescription = matchedLib?.description || node.description;
            const tooltipCode = matchedLib?.code || (node.libraryItemId && !node.libraryItemId.startsWith("lib-") ? node.libraryItemId : undefined);

            elements.push(
                <TooltipProvider key={node.id} delayDuration={300}>
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <g>
                                <path
                                    d={pathData}
                                    fill={fillColor}
                                    fillOpacity={opacity}
                                    stroke={strokeColor}
                                    strokeWidth={strokeWidth}
                                    className="cursor-pointer hover:opacity-100 hover:stroke-slate-300 transition-all drop-shadow-sm"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onNodeClick?.(node);
                                    }}
                                    onDoubleClick={(e) => {
                                        e.stopPropagation();
                                        onNodeDoubleClick?.(node);
                                    }}
                                />
                            </g>
                        </TooltipTrigger>
                        <TooltipContent side="top" className="max-w-sm z-[9999] pointer-events-none">
                            <div className="flex items-center gap-2 flex-wrap">
                                <p className="font-semibold text-sm">{node.name}</p>
                                {tooltipCode && (
                                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800/10 text-slate-600">
                                        {tooltipCode}
                                    </span>
                                )}
                            </div>
                            {tooltipDescription && (
                                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed whitespace-pre-wrap">
                                    {tooltipDescription}
                                </p>
                            )}
                            <p className="text-[10px] text-slate-400 mt-2 uppercase tracking-wide">
                                Nível: {node.level === 'macro' ? '1' : node.level === 'mesclado' ? '2' : node.level === 'micro' ? '3' : '4'}
                                {isViewingEvaluation && satLevel > 0 ? " • Avaliado" : (isViewingEvaluation && isTrabalhado ? " • Trabalhado no projeto" : "")}
                                {" "}• Dê 2 cliques para Focar
                            </p>
                        </TooltipContent>
                    </Tooltip>
                </TooltipProvider>
            );

            if (node.children && node.children.length > 0 && depth < maxDepth - 1) {
                const childElements = renderArcs(node.children, currentStartAngle, depth + 1, baseColor, parentIndexOffset + idx, angleSpan, studentId, classId, projectId, effectiveRootClassId);
                elements.push(...childElements);
            }

            if (!stackRadially) {
                currentStartAngle += angleSpan;
            }
        });

        return elements;
    };


    return (
        <div className="relative flex justify-center items-center py-4 select-none w-full h-full">
            <svg viewBox={`0 0 ${size} ${size}`} className="max-w-full max-h-full h-auto" preserveAspectRatio="xMidYMid meet">
                <defs>
                    <pattern id="diagonalHatch" patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45 3 3)">
                        <rect width="6" height="6" fill="#e2e8f0" fillOpacity="0.55" />
                        <path d="M -1,3 l 8,0" stroke="#475569" strokeWidth="1.5" />
                    </pattern>
                </defs>

                {/* Center Circle */}
                <circle
                    cx={center}
                    cy={center}
                    r={centerHoleRadius - 5}
                    fill="white"
                    stroke="#e2e8f0"
                    strokeWidth="2"
                    className="cursor-pointer hover:fill-slate-50 transition-colors"
                    onClick={(e) => {
                        // Click center to clear selection...
                        if (!drilledNodeId) onNodeClick?.(null as any);
                    }}
                    onDoubleClick={() => {
                        // Double click center to go back up if drilled
                        if (drilledNodeId) onNodeDoubleClick?.(null as any);
                    }}
                />

                {data.length === 0 ? (
                    <text
                        x={center}
                        y={center}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        className="text-sm font-semibold fill-slate-400"
                    >
                        Vazio
                    </text>
                ) : (
                    <text
                        x={center}
                        y={center}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        className="text-xs font-bold tracking-widest fill-slate-700 leading-tight"
                    >
                        <tspan x={center} dy={drilledNodeId ? "-0.5em" : "0"}>{drilledNodeId && data.length > 0 ? ((data[0]?.name || "").length > 15 ? (data[0]?.name || "").slice(0, 15) + '...' : (data[0]?.name || "")) : "TRILHA"}</tspan>
                        {drilledNodeId && (
                            <tspan x={center} dy="1.5em">(Voltar)</tspan>
                        )}
                    </text>
                )}

                {/* Recursive Arcs */}
                {renderArcs(nodesToRender, 0, 0, "#cbd5e1", 0, undefined, selectedStudentId, selectedClassId, selectedProjectId)}
            </svg>
        </div>
    );
}
