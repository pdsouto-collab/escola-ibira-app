import { PrismaClient } from "@prisma/client";
import { ibiraSkillsDataSeed } from "../src/lib/seed/ibira-skills-data-seed";

const prisma = new PrismaClient();

async function main() {
    let upserted = 0;
    const bySubGroup: Record<string, number> = {};
    const byGrade: Record<string, number> = {};

    for (const item of ibiraSkillsDataSeed) {
        await prisma.bncc.upsert({
            where: { id: item.id },
            update: {
                type: item.type,
                code: item.code ?? null,
                name: item.name,
                description: item.description,
                isBNCC: item.isBNCC,
                subGroup: item.subGroup,
                grade: item.grade,
                tags: item.tags ?? [],
            },
            create: {
                id: item.id,
                type: item.type,
                code: item.code ?? null,
                name: item.name,
                description: item.description,
                isBNCC: item.isBNCC,
                subGroup: item.subGroup,
                grade: item.grade,
                tags: item.tags ?? [],
            },
        });
        upserted++;
        bySubGroup[item.subGroup] = (bySubGroup[item.subGroup] || 0) + 1;
        byGrade[item.grade] = (byGrade[item.grade] || 0) + 1;
    }

    console.log(`Upsert Ibirá concluído: ${upserted} habilidades processadas.`);
    console.log("Por grupo:", bySubGroup);
    console.log("Por ano:", byGrade);
}

main()
    .catch(err => {
        console.error("Erro ao importar habilidades Ibirá:", err);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
