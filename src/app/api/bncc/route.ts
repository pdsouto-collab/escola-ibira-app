import { getServerSessionOrJwt } from "@/lib/jwt";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { LibraryItem } from "@/types/library-item.js";
import { subGroupRename } from "@/types/sub-group-rename";

export async function GET() {
        const session = await getServerSessionOrJwt();
        if (!session || !session.user || !session.user.id) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

  const bncc = await prisma.bncc.findMany();
  return NextResponse.json(bncc);
}

export async function POST(request: Request) {
        const session = await getServerSessionOrJwt();
        if (!session || !session.user || !session.user.id) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

  const item: LibraryItem = await request.json();
  const created = await prisma.bncc.create({
    data: {
      ...item,
      tags: Array.isArray(item.tags) ? item.tags : [],
    }
  });
  return NextResponse.json(created);
}

export async function DELETE(request: Request) {
        const session = await getServerSessionOrJwt();
        if (!session || !session.user || !session.user.id) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }


  const type = request.headers.get("type")

  if (type === 'deleteBncc') {

    const id = await request.text();
    await prisma.bncc.delete({
      where: { id }
    });
    return NextResponse.json({ ok: true })

  } else if (type === 'deleteSubGroupBncc') {

    const subGroup = await request.text();
    await prisma.bncc.deleteMany({
      where: { subGroup }
    });
    return NextResponse.json({ ok: true })

  }

}

export async function PUT(request: Request) {
        const session = await getServerSessionOrJwt();
        if (!session || !session.user || !session.user.id) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }


  const type = request.headers.get("type")

  if (type === 'updateBncc') {

    const item: LibraryItem = await request.json();
    const idDelete = item.id;
    const { id, tags, ...rest } = item; // Se item tiver id, pode dar erro porque você está tentando atualizar o id. Então remove ele
    const updated = await prisma.bncc.update({
      where: { id: idDelete },
      data: {
        ...rest,
        ...(Array.isArray(tags) ? { tags } : {}),
      }
    })
    return NextResponse.json(updated);

  } else if (type === 'renameSubGroup') {

    const item: subGroupRename = await request.json();
    const updated = await prisma.bncc.updateMany({
      where: {
        subGroup: item.oldName
      },
      data: {
        subGroup: item.newName
      }
    })
    return NextResponse.json(updated);

  }

}