import { getServerSessionOrJwt } from "@/lib/jwt";
import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";

const ALLOWED_ROLES = new Set(["teacher", "admin", "director", "coordinator"]);

interface BatchAttachmentInput {
    type: string;
    url: string;
    name?: string;
    capturedAt: string;
}

interface BatchItemInput {
    assessmentId?: string;
    knowledgeNodeId: string;
    rating?: number;
    observations?: string;
    studentId?: string;
    scope?: string;
    attachments?: BatchAttachmentInput[];
}

export async function POST(request: Request) {
    const session = await getServerSessionOrJwt();
    if (!session || !session.user || !session.user.id) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const userRole = session.user.role || "";
    const userRoles: string[] = Array.isArray((session.user as any).roles)
        ? (session.user as any).roles
        : [];
    const isAuthorized = ALLOWED_ROLES.has(userRole) || userRoles.some(r => ALLOWED_ROLES.has(r));
    if (!isAuthorized) {
        return NextResponse.json(
            { error: "Sem permissão para registrar avaliações." },
            { status: 403 }
        );
    }

    try {
        const body = await request.json();
        const studentId = typeof body?.studentId === "string" ? body.studentId.trim() : "";

        if (!studentId || studentId === "all") {
            return NextResponse.json(
                { error: "A avaliação em lote exige exatamente um aluno selecionado." },
                { status: 400 }
            );
        }

        const student = await prisma.student.findUnique({
            where: { id: studentId },
            select: { id: true, name: true, classId: true },
        });
        if (!student) {
            return NextResponse.json({ error: "Aluno não encontrado." }, { status: 404 });
        }

        const rawItems: BatchItemInput[] = Array.isArray(body?.items) ? body.items : [];
        if (rawItems.length === 0) {
            return NextResponse.json(
                { error: "Selecione ao menos uma habilidade ou competência para avaliar." },
                { status: 400 }
            );
        }
        if (rawItems.length > 100) {
            return NextResponse.json(
                { error: "Limite máximo de 100 itens por avaliação em lote." },
                { status: 400 }
            );
        }

        const normalizedProjectId =
            typeof body?.projectId === "string" && body.projectId.trim() && body.projectId !== "all"
                ? body.projectId.trim()
                : null;
        const normalizedPeriod =
            typeof body?.period === "string" && body.period.trim() && body.period !== "all"
                ? body.period.trim()
                : null;
        const isPublished = body?.isPublished !== undefined ? Boolean(body.isPublished) : true;
        if (Array.isArray(body?.attachments) && body.attachments.length > 10) {
            return NextResponse.json(
                { error: "Máximo de 10 evidências comuns por avaliação em lote." },
                { status: 400 }
            );
        }
        const rawAttachments: BatchAttachmentInput[] = Array.isArray(body?.attachments)
            ? body.attachments.slice(0, 10)
            : [];

        const dedupedMap = new Map<string, BatchItemInput>();
        for (const item of rawItems) {
            if (!item || typeof item.knowledgeNodeId !== "string" || !item.knowledgeNodeId.trim()) {
                return NextResponse.json(
                    { error: "Todos os itens devem informar knowledgeNodeId válido." },
                    { status: 400 }
                );
            }
            if (item.scope && item.scope !== "student") {
                return NextResponse.json(
                    { error: "Não é permitido avaliar turma inteira em uma avaliação em lote." },
                    { status: 400 }
                );
            }
            if (item.studentId && item.studentId.trim() !== studentId) {
                return NextResponse.json(
                    { error: "Não é permitido avaliar alunos diferentes em uma avaliação em lote." },
                    { status: 400 }
                );
            }
            if (Array.isArray(item.attachments) && item.attachments.length > 3) {
                return NextResponse.json(
                    { error: "Máximo de 3 evidências específicas por habilidade/competência." },
                    { status: 400 }
                );
            }

            const hasValidRating =
                typeof item.rating === "number" &&
                Number.isInteger(item.rating) &&
                item.rating >= 1 &&
                item.rating <= 5;
            const obs = typeof item.observations === "string" ? item.observations.trim() : "";

            if (item.rating !== undefined && !hasValidRating) {
                return NextResponse.json(
                    { error: "O nível de desenvolvimento deve estar entre 1 e 5." },
                    { status: 400 }
                );
            }
            if (!hasValidRating && obs.length === 0) {
                return NextResponse.json(
                    { error: "Informe um nível ou uma observação para cada habilidade/competência selecionada." },
                    { status: 400 }
                );
            }

            dedupedMap.set(item.knowledgeNodeId.trim(), {
                assessmentId: typeof item.assessmentId === "string" ? item.assessmentId.trim() : undefined,
                knowledgeNodeId: item.knowledgeNodeId.trim(),
                rating: hasValidRating ? item.rating : undefined,
                observations: obs,
                attachments: Array.isArray(item.attachments) ? item.attachments.slice(0, 3) : [],
            });
        }

        const itemsToSave = Array.from(dedupedMap.values());

        const saved = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
            const results = [];

            for (const item of itemsToSave) {
                let targetId: string | undefined;

                if (item.assessmentId) {
                    const existingById = await tx.assessment.findUnique({
                        where: { id: item.assessmentId },
                        select: { id: true, studentId: true, scope: true, knowledgeNodeId: true },
                    });
                    if (!existingById) {
                        throw new Error("INVALID_ASSESSMENT_ID");
                    }
                    if (
                        existingById.scope !== "student" ||
                        existingById.studentId !== studentId ||
                        existingById.knowledgeNodeId !== item.knowledgeNodeId
                    ) {
                        throw new Error("MISMATCH_ASSESSMENT_STUDENT");
                    }
                    targetId = existingById.id;
                } else {
                    const existing = await tx.assessment.findFirst({
                        where: {
                            studentId,
                            scope: "student",
                            knowledgeNodeId: item.knowledgeNodeId,
                            projectId: normalizedProjectId,
                        },
                        orderBy: { createdAt: "desc" },
                        select: { id: true },
                    });
                    if (existing) {
                        targetId = existing.id;
                    }
                }

                const combinedAttachments = [
                    ...rawAttachments,
                    ...(Array.isArray(item.attachments) ? item.attachments : []),
                ];

                const attachmentsCreate =
                    combinedAttachments.length > 0
                        ? combinedAttachments.map((att) => ({
                              type: att.type === "document" ? "document" : "photo",
                              url: att.url,
                              name: att.name || null,
                              capturedAt: att.capturedAt || new Date().toISOString(),
                          }))
                        : undefined;

                if (targetId) {
                    const updateData: any = {
                        observations: item.observations ?? "",
                        isPublished,
                        ...(item.rating !== undefined ? { rating: item.rating } : {}),
                        ...(normalizedPeriod ? { period: normalizedPeriod } : {}),
                    };
                    if (attachmentsCreate) {
                        updateData.attachments = {
                            deleteMany: {},
                            create: attachmentsCreate,
                        };
                    }
                    const updated = await tx.assessment.update({
                        where: { id: targetId },
                        data: updateData,
                        include: { attachments: true },
                    });
                    results.push(updated);
                } else {
                    const created = await tx.assessment.create({
                        data: {
                            studentId,
                            classId: null,
                            scope: "student",
                            knowledgeNodeId: item.knowledgeNodeId,
                            projectId: normalizedProjectId,
                            period: normalizedPeriod,
                            rating: item.rating ?? null,
                            observations: item.observations ?? "",
                            isPublished,
                            attachments: attachmentsCreate
                                ? { create: attachmentsCreate }
                                : undefined,
                        },
                        include: { attachments: true },
                    });
                    results.push(created);
                }
            }

            return results;
        });

        return NextResponse.json({ count: saved.length, assessments: saved }, { status: 201 });
    } catch (error: any) {
        if (error?.message === "MISMATCH_ASSESSMENT_STUDENT") {
            return NextResponse.json(
                { error: "Não é permitido atualizar avaliação de outro aluno em lote." },
                { status: 400 }
            );
        }
        if (error?.message === "INVALID_ASSESSMENT_ID") {
            return NextResponse.json(
                { error: "Avaliação informada não encontrada." },
                { status: 404 }
            );
        }
        console.error("Error saving batch assessments:", error);
        return NextResponse.json(
            { error: "Erro ao salvar avaliações em lote." },
            { status: 500 }
        );
    }
}
