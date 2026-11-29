"use client";

import { useState, useEffect } from "react";
import { Search, BookOpen, Layers, Filter, Check } from "lucide-react";
import { Input } from "../ui/input";
import { Badge } from "../ui/badge";
import { Switch } from "../ui/switch";
import { cn } from "@/lib/utils";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    Accordion,
    AccordionContent,
    AccordionItem,
    AccordionTrigger,
} from "@/components/ui/accordion";
import { getListBncc } from "@/services/bncc.service";
import { LibraryItem } from "@/types/library-item";

interface LibrarySelectorProps {
    selectedIds?: string[];
    onSelect?: (ids: string[]) => void;
    typeFilter?: "all" | "skill" | "content";
}

export function LibrarySelector({ selectedIds = [], onSelect, typeFilter = "all" }: LibrarySelectorProps) {
    const [libraryItems, setLibraryItems] = useState<LibraryItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState("");
    const [selectedGrade, setSelectedGrade] = useState<string>("all");
    const [showOnlySelected, setShowOnlySelected] = useState(false);

    useEffect(() => {
        setLoading(true);
        getListBncc()
            .then(setLibraryItems)
            .finally(() => setLoading(false));
    }, []);

    // Keep internal state if not controlled
    const [itemState, setItemState] = useState<string[]>([]);
    const currentSelection = onSelect ? selectedIds : itemState;

    const handleSelect = (newSelection: string[]) => {
        if (onSelect) {
            onSelect(newSelection);
        } else {
            setItemState(newSelection);
        }
    };

    const toggleItem = (id: string) => {
        const newSelection = currentSelection.includes(id)
            ? currentSelection.filter(itemId => itemId !== id)
            : [...currentSelection, id];
        handleSelect(newSelection);
    };

    const filteredItems = libraryItems.filter(item => {
        if (typeFilter !== "all" && item.type !== typeFilter) return false;

        if (showOnlySelected && !currentSelection.includes(item.id)) return false;

        const matchesGrade = (selectedGrade === "all" || item.grade === selectedGrade || item.subGroup === selectedGrade || item.grade === "all");
        const query = searchTerm.toLowerCase();
        const matchesSearch = (searchTerm === "" ||
            item.name.toLowerCase().includes(query) ||
            (item.code && item.code.toLowerCase().includes(query)) ||
            item.description.toLowerCase().includes(query) ||
            (item.tags && item.tags.some((t: string) => t.toLowerCase().includes(query)))
        );

        return matchesGrade && matchesSearch;
    });

    const skills = filteredItems.filter(i => i.type === "skill");
    const contents = filteredItems.filter(i => i.type === "content");

    // Helper function to group items
    const groupItems = (items: any[]) => {
        const grouped = items.reduce((acc, item) => {
            if (!acc[item.subGroup]) acc[item.subGroup] = [];
            acc[item.subGroup].push(item);
            return acc;
        }, {} as Record<string, any[]>);
        return { grouped, sortedKeys: Object.keys(grouped).sort() };
    };

    const { grouped: groupedSkills, sortedKeys: sortedSkillKeys } = groupItems(skills);
    const { grouped: groupedContents, sortedKeys: sortedContentKeys } = groupItems(contents);

    return (
        <div className="w-full space-y-6">
            {/* Header Content */}
            <div>
                <h2 className="text-2xl font-bold text-slate-800 mb-2">Biblioteca de Habilidades (BNCC / IBIRÁ) e Competências (BNCC / IBIRÁ)</h2>
                <p className="text-slate-500">Selecione os itens da BNCC ou personalizados da escola para este projeto.</p>
            </div>

            {/* Controls */}
            <div className="flex flex-col sm:flex-row gap-4 justify-between items-center bg-slate-50 p-4 rounded-xl border">
                <div className="flex flex-col sm:flex-row items-center gap-3 flex-1 w-full">
                    <div className="relative flex-1 max-w-md">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                        <Input
                            placeholder="Buscar habilidade ou competência..."
                            className="pl-9 bg-white"
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                        />
                    </div>
                    <Select value={selectedGrade} onValueChange={setSelectedGrade}>
                        <SelectTrigger className="w-[200px] bg-white">
                            <Filter className="w-4 h-4 mr-2 text-slate-400" />
                            <SelectValue placeholder="Filtrar por Etapa" />
                        </SelectTrigger>
                        <SelectContent className="z-[9999]">
                            <SelectItem value="all">Todas as Etapas e Categorias</SelectItem>

                            <div className="px-2 py-1.5 text-xs font-semibold text-slate-400 uppercase tracking-wider">Etapas (BNCC)</div>
                            {Array.from(new Set(
                                libraryItems
                                    .filter(i => i.type === "skill")
                                    .map(i => i.grade)
                                    .filter(g => g && g.trim().toLowerCase() !== "all")
                            )).sort((a, b) => {
                                if (a === "infantil") return -1;
                                if (b === "infantil") return 1;
                                const aNum = parseInt(a || "");
                                const bNum = parseInt(b || "");
                                if (!isNaN(aNum) && !isNaN(bNum)) return aNum - bNum;
                                return (a || "").localeCompare(b || "");
                            }).map(grade => (
                                <SelectItem key={`grade-${grade}`} value={grade!}>
                                    {grade === 'infantil' ? 'Educação Infantil' :
                                        grade?.endsWith('ano') ? `${grade.replace('ano', '')}º Ano` : grade}
                                </SelectItem>
                            ))}

                            <div className="px-2 py-1.5 mt-2 text-xs font-semibold text-slate-400 uppercase tracking-wider">Categorias (Competências)</div>
                            {Array.from(new Set(
                                libraryItems
                                    .filter(i => i.type === "content")
                                    .map(i => i.subGroup)
                                    .filter(g => g && g.trim().toLowerCase() !== "all")
                            )).sort((a, b) => {
                                if (a === "infantil") return -1;
                                if (b === "infantil") return 1;
                                return (a || "").localeCompare(b || "");
                            }).map(group => (
                                <SelectItem key={`group-${group}`} value={group!}>
                                    {group}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>
                <div className="flex items-center gap-2 px-2 whitespace-nowrap">
                    <Switch
                        id="show-selected"
                        checked={showOnlySelected}
                        onCheckedChange={setShowOnlySelected}
                    />
                    <label htmlFor="show-selected" className="text-sm font-medium text-slate-700 select-none cursor-pointer">
                        Ver selecionados ({currentSelection.length})
                    </label>
                </div>
            </div>

            {/* List */}
            <div className="space-y-6 max-h-[600px] overflow-y-auto pr-2 custom-scrollbar">
                {loading && (
                    <div className="space-y-3">
                        <div className="h-10 bg-slate-200 animate-pulse rounded" />
                        <div className="h-10 bg-slate-200 animate-pulse rounded" />
                        <div className="h-10 bg-slate-200 animate-pulse rounded" />
                    </div>
                )}
                {!loading && skills.length > 0 && (
                    <div className="space-y-3">
                        <h3 className="font-semibold text-sm text-slate-500 uppercase tracking-wider sticky top-0 bg-white/90 backdrop-blur pb-2 z-10">
                            Habilidades (BNCC / IBIRÁ) ({skills.length})
                        </h3>
                        <Accordion type="multiple" className="w-full space-y-3" defaultValue={[]}>
                            {sortedSkillKeys.map(group => (
                                <AccordionItem key={`skill-${group}`} value={group} className="border bg-white rounded-xl overflow-hidden data-[state=open]:shadow-sm">
                                    <AccordionTrigger className="px-4 py-3 hover:no-underline hover:bg-slate-50 transition-colors">
                                        <div className="flex items-center gap-2">
                                            <BookOpen className="w-4 h-4 text-primary" />
                                            <span className="font-bold text-slate-800">{group}</span>
                                            <span className="text-xs font-normal text-slate-500 ml-2">({groupedSkills[group].length})</span>
                                        </div>
                                    </AccordionTrigger>
                                    <AccordionContent className="px-4 pb-4 pt-1">
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                            {groupedSkills[group].map((item: any) => (
                                                <LibraryItemCard
                                                    key={item.id}
                                                    item={item}
                                                    isSelected={currentSelection.includes(item.id)}
                                                    onClick={() => toggleItem(item.id)}
                                                />
                                            ))}
                                        </div>
                                    </AccordionContent>
                                </AccordionItem>
                            ))}
                        </Accordion>
                    </div>
                )}

                {!loading && contents.length > 0 && (
                    <div className="space-y-3 pt-4">
                        <h3 className="font-semibold text-sm text-slate-500 uppercase tracking-wider sticky top-0 bg-white/90 backdrop-blur pb-2 z-10">
                            Competências (BNCC / IBIRÁ) ({contents.length})
                        </h3>
                        <Accordion type="multiple" className="w-full space-y-3" defaultValue={[]}>
                            {sortedContentKeys.map(group => (
                                <AccordionItem key={`content-${group}`} value={group} className="border bg-white rounded-xl overflow-hidden data-[state=open]:shadow-sm">
                                    <AccordionTrigger className="px-4 py-3 hover:no-underline hover:bg-slate-50 transition-colors">
                                        <div className="flex items-center gap-2">
                                            <Layers className="w-4 h-4 text-primary" />
                                            <span className="font-bold text-slate-800">{group}</span>
                                            <span className="text-xs font-normal text-slate-500 ml-2">({groupedContents[group].length})</span>
                                        </div>
                                    </AccordionTrigger>
                                    <AccordionContent className="px-4 pb-4 pt-1">
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                            {groupedContents[group].map((item: any) => (
                                                <LibraryItemCard
                                                    key={item.id}
                                                    item={item}
                                                    isSelected={currentSelection.includes(item.id)}
                                                    onClick={() => toggleItem(item.id)}
                                                />
                                            ))}
                                        </div>
                                    </AccordionContent>
                                </AccordionItem>
                            ))}
                        </Accordion>
                    </div>
                )}

                {!loading && filteredItems.length === 0 && (
                    <div className="text-center py-12 text-slate-400 border-2 border-dashed rounded-xl">
                        Nenhum item encontrado na biblioteca.
                    </div>
                )}
            </div>
        </div>
    );
}

function LibraryItemCard({ item, isSelected, onClick }: { item: any, isSelected: boolean, onClick: () => void }) {
    return (
        <div
            onClick={onClick}
            className={cn(
                "cursor-pointer border text-left rounded-xl p-4 transition-all hover:shadow-sm relative overflow-hidden group select-none",
                isSelected
                    ? "bg-primary/5 border-primary/30 shadow-[0_0_0_1px_rgba(var(--primary),0.2)]"
                    : "bg-white border-slate-200 hover:border-slate-300"
            )}
        >
            <div className="flex justify-between items-start mb-2">
                <div className="flex items-center gap-2">
                    {item.isBNCC ? (
                        <Badge variant="secondary" className="bg-blue-50 text-blue-700 border-blue-200 uppercase text-[10px] tracking-wider">BNCC</Badge>
                    ) : (
                        <Badge variant="secondary" className="bg-green-100 text-green-700 border-green-200 uppercase text-[10px] tracking-wider">Ibirá</Badge>
                    )}
                    {item.code && <span className="text-xs font-mono font-bold text-slate-400">{item.code}</span>}
                </div>
                <div className={cn(
                    "w-5 h-5 rounded-full border flex items-center justify-center transition-colors",
                    isSelected ? "bg-primary border-primary" : "border-slate-300 group-hover:border-primary/50"
                )}>
                    {isSelected && <Check className="w-3 h-3 text-white" />}
                </div>
            </div>

            {item.tags && item.tags.length > 0 && (
                <div className="flex flex-wrap gap-1 mb-2">
                    {item.tags.map((tag: string, tagIdx: number) => (
                        <span
                            key={`${item.id}-sel-tag-${tagIdx}`}
                            className="bg-teal-50 text-teal-700 border border-teal-200 text-[10px] font-semibold px-2 py-0.5 rounded-full"
                        >
                            {tag}
                        </span>
                    ))}
                </div>
            )}

            <h4 className="text-sm font-bold text-slate-800 leading-snug mb-1 pr-6">
                {item.name}
            </h4>
            <p className="text-xs text-slate-600 line-clamp-2">
                {item.description}
            </p>
        </div>
    );
}
