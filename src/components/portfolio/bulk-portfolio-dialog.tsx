"use client";

import { useEffect, useState, useRef } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Student } from "@/types/student";
import type { PortfolioEntry } from "@/types/portfolio-entry";
import { createPortfolioEntry } from "@/services/portfolio.service";
import { SchoolClass } from "@/types/school-class";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { createPegada } from "@/services/pegada.service";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ImagePlus, Images, Sparkles, Trash2, Users, Target, Check, ChevronRight, ChevronLeft, Search, Loader2, Crop } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { useSession } from "next-auth/react";
import { ImageFramingDialog } from "@/components/ui/image-framing-dialog";
import { combinePortfolioDescription } from "@/lib/portfolio-utils";


interface BulkPortfolioDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    date: Date;
    classes: SchoolClass[];
    classId: string; // Now defaults to "all" but kept for compatibility
    students: Student[];
    onSuccess?: () => void;
}

interface StudentPortfolioForm {
    id?: string;
    studentId: string;
    selected: boolean;
    individualNote: string;
}

export function BulkPortfolioDialog({ open, onOpenChange, date, classes, students, onSuccess }: BulkPortfolioDialogProps) {
    const { data: session } = useSession();
    const currentUser = session?.user as any;
    const fileInputRef = useRef<HTMLInputElement>(null);

    // Flow State
    const [currentStep, setCurrentStep] = useState<1 | 2>(1);

    // Step 1: Selection
    const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);
    const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
    const [studentSearch, setStudentSearch] = useState("");

    // Step 2: Global Context & Narrative
    const [title, setTitle] = useState("");
    const [tagsInput, setTagsInput] = useState("");
    const [images, setImages] = useState<string[]>([]);
    const [framingModalOpen, setFramingModalOpen] = useState(false);
    const [imageToFrame, setImageToFrame] = useState<{ src: string; index: number } | null>(null);
    const [baseNarrative, setBaseNarrative] = useState("");
    const [isSaving, setIsSaving] = useState(false);

    // Step 2: Individualization State
    const [forms, setForms] = useState<Record<string, StudentPortfolioForm>>({});

    const dateStr = format(date, "yyyy-MM-dd");

    // Initialize/Reset State when opening
    useEffect(() => {
        if (open) {
            setCurrentStep(1);
            // Default select all classes or a default one? Let's just keep it empty for fresh start
            setSelectedClassIds([]);
            setSelectedStudentIds([]);
            setStudentSearch("");
            setTitle("");
            setTagsInput("");
            setImages([]);
            setBaseNarrative("");
            setForms({});
        }
    }, [open]);

    // Derived list of students based on selected classes and search
    const filteredStudents = students.filter(s => {
        const matchesClass = selectedClassIds.length === 0 || selectedClassIds.includes(s.classId);
        const matchesSearch = s.name.toLowerCase().includes(studentSearch.toLowerCase());
        return matchesClass && matchesSearch;
    });

    const toggleClass = (id: string) => {
        const isSelected = selectedClassIds.includes(id);
        const newClasses = isSelected
            ? selectedClassIds.filter(c => c !== id)
            : [...selectedClassIds, id];

        setSelectedClassIds(newClasses);

        // If unselecting a class, also remove its students from selectedStudentIds
        if (isSelected) {
            const classStudents = students.filter(s => s.classId === id).map(s => s.id);
            setSelectedStudentIds(prev => prev.filter(sid => !classStudents.includes(sid)));
        }
    };

    const toggleStudentSelection = (studentId: string) => {
        setSelectedStudentIds(prev =>
            prev.includes(studentId)
                ? prev.filter(id => id !== studentId)
                : [...prev, studentId]
        );
    };

    const selectAllVisibleStudents = () => {
        const visibleIds = filteredStudents.map(s => s.id);
        setSelectedStudentIds(prev => Array.from(new Set([...prev, ...visibleIds])));
    };

    const deselectAllVisibleStudents = () => {
        const visibleIds = filteredStudents.map(s => s.id);
        setSelectedStudentIds(prev => prev.filter(id => !visibleIds.includes(id)));
    };

    const handleNext = () => {
        if (selectedStudentIds.length === 0) {
            toast.warning("Selecione pelo menos um aluno para continuar.");
            return;
        }

        // Prepare forms for Step 2
        const initialForms: Record<string, StudentPortfolioForm> = {};
        selectedStudentIds.forEach(sid => {
            initialForms[sid] = {
                studentId: sid,
                selected: true,
                individualNote: ""
            };
        });
        setForms(initialForms);
        setCurrentStep(2);
    };

    const handleImageClick = () => {
        if (images.length >= 5) {
            toast.warning("Limite máximo de 5 fotos atingido.");
            return;
        }
        if (fileInputRef.current) {
            fileInputRef.current.value = "";
            fileInputRef.current.click();
        }
    };

    const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(e.target.files || []);
        if (files.length === 0) return;

        const currentSlots = 5 - images.length;
        if (currentSlots <= 0) {
            toast.warning("Limite máximo de 5 fotos atingido.");
            return;
        }

        const filesToProcess = files.slice(0, currentSlots);

        try {
            const promises = filesToProcess.map(file => {
                return new Promise<string>((resolve) => {
                    const reader = new FileReader();
                    reader.onload = (event) => {
                        const img = new Image();
                        img.onload = () => {
                            const canvas = document.createElement('canvas');
                            let width = img.width;
                            let height = img.height;
                            const MAX_DIMENSION = 1000;
                            if (width > height && width > MAX_DIMENSION) {
                                height *= MAX_DIMENSION / width;
                                width = MAX_DIMENSION;
                            } else if (height > MAX_DIMENSION) {
                                width *= MAX_DIMENSION / height;
                                height = MAX_DIMENSION;
                            }
                            canvas.width = width;
                            canvas.height = height;
                            const ctx = canvas.getContext('2d');
                            ctx?.drawImage(img, 0, 0, width, height);
                            resolve(canvas.toDataURL('image/jpeg', 0.75));
                        };
                        img.onerror = () => resolve(event.target?.result as string);
                        img.src = event.target?.result as string;
                    };
                    reader.onerror = () => resolve("");
                    reader.readAsDataURL(file);
                });
            });

            const newBase64s = await Promise.all(promises);
            const valid = newBase64s.filter(Boolean);
            setImages(prev => [...prev, ...valid].slice(0, 5));
        } catch (err) {
            console.error("Erro ao processar fotos:", err);
            toast.error("Erro ao carregar fotos");
        } finally {
            if (e.target) e.target.value = '';
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
    };

    const updateForm = (studentId: string, updates: Partial<StudentPortfolioForm>) => {
        setForms(prev => ({
            ...prev,
            [studentId]: { ...prev[studentId], ...updates }
        }));
    };

    const handleSave = async () => {
        if (!title.trim()) {
            toast.warning("Por favor, dê um título para a vivência.");
            return;
        }

        if (images.length === 0) {
            toast.warning("Como esta vivência será postada no feed (Experiência), é obrigatório anexar pelo menos uma foto.");
            return;
        }

        const hasAnyText = Boolean(baseNarrative.trim()) || selectedStudentIds.some((sid) => {
            const form = forms[sid];
            return Boolean(form?.selected && form.individualNote.trim());
        });

        if (!hasAnyText) {
            toast.warning("Por favor, escreva o relato coletivo ou ao menos uma observação individual.");
            return;
        }

        const tagsArray = tagsInput.split(",").map(t => t.trim()).filter(t => t.length > 0);

        setIsSaving(true);
        try {
            const promises = selectedStudentIds.map(async (studentId: string) => {
                const form = forms[studentId];
                if (!form || !form.selected) return;

                const entryContent = combinePortfolioDescription(baseNarrative, form.individualNote);
                if (!entryContent) return;

                const entryData: Omit<PortfolioEntry, "id" | "createdAt" | "updatedAt"> = {
                    studentId: studentId,
                    date: dateStr,
                    title: title.trim(),
                    description: entryContent,
                    imageUrl: images[0] || "",
                    images: images,
                    tags: tagsArray
                };
                
                await createPortfolioEntry(entryData);
            });

            await Promise.all(promises);

            // Determinar turmas envolvidas nos alunos selecionados
            const involvedStudents = students.filter(s => selectedStudentIds.includes(s.id));
            const involvedClassIds = Array.from(new Set(involvedStudents.map(s => s.classId).filter(Boolean))) as string[];

            // Add a single PegadaPost to the feed as well
            await createPegada({
                authorId: currentUser?.id,
                authorName: currentUser?.name,
                type: "photo",
                title: title.trim(),
                content: baseNarrative.trim() || "Nova vivência registrada para a turma.",
                mediaUrl: images[0] || undefined,
                mediaUrls: images,
                tags: tagsArray,
                classId: involvedClassIds.length === 1 ? involvedClassIds[0] : (involvedClassIds.length > 0 ? involvedClassIds[0] : "all"),
                classIds: involvedClassIds.length > 0 ? involvedClassIds : ["all"],
                studentIds: selectedStudentIds,
            });

            if (onSuccess) onSuccess();
            onOpenChange(false);
            toast.success("Vivência registrada no portfólio de todos os selecionados!");
        } catch (error) {
            console.error(error);
            toast.error("Ocorreu um erro ao salvar o registro. Tente novamente.");
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col p-0 overflow-hidden bg-slate-50 gap-0 border-none shadow-2xl">
                {/* Header Section */}
                <DialogHeader className="p-6 pb-4 bg-white border-b shrink-0">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-4">
                            <div className="h-12 w-12 rounded-2xl bg-indigo-600 flex items-center justify-center text-white shadow-lg shadow-indigo-200">
                                <Images className="h-6 w-6" />
                            </div>
                            <div>
                                <DialogTitle className="text-xl font-bold text-slate-900">
                                    Registro de Vivência em Lote
                                </DialogTitle>
                                <DialogDescription className="text-indigo-600 font-medium">
                                    {format(date, "EEEE, dd 'de' MMMM", { locale: ptBR })}
                                </DialogDescription>
                            </div>
                        </div>

                        <div className="flex items-center gap-2">
                            <div className={cn("px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest", currentStep === 1 ? "bg-indigo-100 text-indigo-700" : "bg-slate-100 text-slate-500")}>
                                Passo 1: Seleção
                            </div>
                            <ChevronRight className="h-3 w-3 text-slate-300" />
                            <div className={cn("px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest", currentStep === 2 ? "bg-indigo-100 text-indigo-700" : "bg-slate-100 text-slate-500")}>
                                Passo 2: Registro
                            </div>
                        </div>
                    </div>
                </DialogHeader>

                {/* Main Content Area */}
                <div className="flex-1 flex flex-col overflow-hidden min-h-0">
                    {currentStep === 1 ? (
                        /* STEP 1: SELECTION UI */
                        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col animate-in fade-in slide-in-from-right-4 duration-300 p-6 gap-6">
                            {/* Classes Selection Grid */}
                            <div className="space-y-3 shrink-0">
                                <Label className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-2">
                                    <Users className="h-3.5 w-3.5" /> 1. Selecionar Turmas
                                </Label>
                                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                                    {classes.map(cls => {
                                        const isSelected = selectedClassIds.includes(cls.id);
                                        return (
                                            <button
                                                key={cls.id}
                                                onClick={() => toggleClass(cls.id)}
                                                className={cn(
                                                    "flex items-center gap-2 p-3 border rounded-xl transition-all text-sm font-semibold text-left",
                                                    isSelected
                                                        ? "border-indigo-600 bg-indigo-50 text-indigo-700 shadow-sm"
                                                        : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                                                )}
                                            >
                                                <div className={cn(
                                                    "w-4 h-4 rounded-full border flex items-center justify-center flex-shrink-0",
                                                    isSelected ? "bg-indigo-600 border-indigo-600" : "border-slate-300"
                                                )}>
                                                    {isSelected && <Check className="w-2.5 h-2.5 text-white" />}
                                                </div>
                                                {cls.name}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Students Selection Grid */}
                            <div className="flex flex-col space-y-4 min-h-0">
                                <div className="flex items-center justify-between shrink-0">
                                    <Label className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-2">
                                        <Target className="h-3.5 w-3.5" /> 2. Selecionar Alunos Participantes
                                    </Label>
                                    <div className="flex items-center gap-3">
                                        <div className="relative">
                                            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                                            <Input
                                                placeholder="Buscar aluno..."
                                                className="h-8 pl-8 text-xs w-48 bg-white"
                                                value={studentSearch || ""}
                                                onChange={e => setStudentSearch(e.target.value)}
                                            />
                                        </div>
                                        <Button variant="ghost" size="sm" className="h-8 text-[10px] font-bold uppercase tracking-tight" onClick={selectAllVisibleStudents}>
                                            Marcar Todos
                                        </Button>
                                        <Button variant="ghost" size="sm" className="h-8 text-[10px] font-bold uppercase tracking-tight text-slate-400" onClick={deselectAllVisibleStudents}>
                                            Desmarcar
                                        </Button>
                                    </div>
                                </div>

                                <div className="bg-white rounded-2xl border border-slate-200 p-4">
                                    {filteredStudents.length > 0 ? (
                                        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                                            {filteredStudents.map(student => {
                                                const isSelected = selectedStudentIds.includes(student.id);
                                                return (
                                                    <button
                                                        key={student.id}
                                                        onClick={() => toggleStudentSelection(student.id)}
                                                        className={cn(
                                                            "flex items-center gap-3 p-2 rounded-xl border transition-all text-left",
                                                            isSelected ? "border-indigo-600 bg-indigo-50/50 shadow-sm" : "border-slate-100 hover:bg-slate-50"
                                                        )}
                                                    >
                                                        <Avatar className="h-8 w-8 shrink-0">
                                                            <AvatarImage src={`https://api.dicebear.com/7.x/avataaars/svg?seed=${student.name}`} />
                                                            <AvatarFallback className="text-[10px] font-bold">{student.name.substring(0, 2)}</AvatarFallback>
                                                        </Avatar>
                                                        <div className="flex-1 min-w-0">
                                                            <p className="text-xs font-bold text-slate-800 truncate">{student.name}</p>
                                                            <p className="text-[9px] text-slate-400 font-medium">{classes.find(c => c.id === student.classId)?.name}</p>
                                                        </div>
                                                        <div className={cn(
                                                            "w-4 h-4 rounded-full border flex flex-shrink-0 items-center justify-center",
                                                            isSelected ? "bg-indigo-600 border-indigo-600" : "border-slate-200"
                                                        )}>
                                                            {isSelected && <Check className="w-2.5 h-2.5 text-white" />}
                                                        </div>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    ) : (
                                        <div className="flex flex-col items-center justify-center py-20 text-slate-400">
                                            <Target className="h-8 w-8 mb-2 opacity-20" />
                                            <p className="text-sm font-medium italic">Nenhum aluno encontrado para os critérios selecionados.</p>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    ) : (
                        /* STEP 2: FILLING UI */
                        <div className="flex-1 min-h-0 flex overflow-hidden animate-in fade-in slide-in-from-right-4 duration-300">
                            {/* Left Side: Context & Global Narrative */}
                            <div className="w-1/3 bg-white border-r flex flex-col overflow-y-auto p-6 space-y-6">
                                <div className="space-y-4">
                                    <div>
                                        <Label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Título da Vivência</Label>
                                        <Input
                                            placeholder="Ex: Explorando Texturas"
                                            value={title || ""}
                                            onChange={e => setTitle(e.target.value)}
                                            className="mt-1 font-bold border-slate-200 focus-visible:ring-indigo-500"
                                        />
                                    </div>

                                    <div>
                                        <Label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Tags / Habilidades</Label>
                                        <Input
                                            placeholder="Ex: Natureza, Sensorial, Artes"
                                            value={tagsInput || ""}
                                            onChange={e => setTagsInput(e.target.value)}
                                            className="mt-1 border-slate-200 focus-visible:ring-indigo-500"
                                        />
                                        <p className="text-[9px] text-slate-400 mt-1 uppercase font-bold tracking-tighter">Separe por vírgulas.</p>
                                    </div>
                                </div>

                                <div>
                                    <div className="flex items-center justify-between mb-2">
                                        <Label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest block">Fotos da Vivência ({images.length}/5)</Label>
                                        <div className="flex items-center gap-2">
                                            {images.length < 5 && (
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={handleImageClick}
                                                    className="h-6 text-[10px] font-bold text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50 px-2 flex items-center gap-1"
                                                >
                                                    <ImagePlus className="w-3.5 h-3.5" />
                                                    + Adicionar Foto
                                                </Button>
                                            )}
                                            <Badge variant="secondary" className="text-[10px] font-bold">{images.length}/5 fotos</Badge>
                                        </div>
                                    </div>
                                    <input type="file" multiple ref={fileInputRef} className="hidden" accept="image/*" onChange={handleImageChange} />

                                    <div className="w-full overflow-x-auto overflow-y-hidden pb-3 pt-1 flex items-center gap-3 border border-slate-200/80 rounded-2xl bg-slate-50/70 p-2 scrollbar-thin scrollbar-thumb-slate-300 scrollbar-track-slate-100 min-h-[140px]">
                                        {images.map((img, idx) => (
                                            <div key={idx} className="w-28 h-28 shrink-0 border border-slate-200 rounded-xl p-1 bg-white relative group overflow-hidden shadow-2xs">
                                                <img src={img} alt={`Preview ${idx + 1}`} className="w-full h-full object-cover rounded-lg" />
                                                <div className="absolute top-1.5 right-1.5 flex items-center gap-1 z-10">
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setImageToFrame({ src: img, index: idx });
                                                            setFramingModalOpen(true);
                                                        }}
                                                        className="bg-black/75 hover:bg-indigo-600 text-white rounded-full p-1 shadow-md transition-all"
                                                        title="Ajustar Enquadramento / Recorte"
                                                    >
                                                        <Crop className="w-3.5 h-3.5" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setImages(prev => prev.filter((_, i) => i !== idx))}
                                                        className="bg-red-500 hover:bg-red-600 text-white rounded-full p-1 shadow-md transition-all"
                                                        title="Remover foto"
                                                    >
                                                        <Trash2 className="w-3.5 h-3.5" />
                                                    </button>
                                                </div>
                                                <div className="absolute bottom-1.5 left-1.5 bg-black/60 px-1.5 py-0.5 rounded text-[9px] font-bold text-white">
                                                    {idx + 1}
                                                </div>
                                            </div>
                                        ))}
                                        {images.length < 5 && (
                                            <button
                                                type="button"
                                                onClick={handleImageClick}
                                                className="w-28 h-28 shrink-0 border-2 border-dashed border-indigo-200 hover:border-indigo-500 rounded-xl flex flex-col items-center justify-center cursor-pointer bg-white hover:bg-indigo-50/50 transition-all text-indigo-600 group shadow-2xs"
                                            >
                                                <ImagePlus className="h-6 w-6 mb-1.5 text-indigo-500 group-hover:scale-110 transition-transform" />
                                                <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-900">+ Adicionar</span>
                                                <span className="text-[9px] text-slate-400 font-semibold">{images.length}/5</span>
                                            </button>
                                        )}
                                    </div>
                                </div>

                                <div>
                                    <div className="flex items-center justify-between mb-2 gap-2">
                                        <Label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Relato Coletivo (Narrativa Base)</Label>
                                        <Badge variant="secondary" className="text-[9px] font-bold text-indigo-600 bg-indigo-50 uppercase shrink-0">
                                            Aplicado a todos
                                        </Badge>
                                    </div>
                                    <Textarea
                                        placeholder="Descreva o que aconteceu no coletivo. Este relato será salvo automaticamente para todas as crianças selecionadas..."
                                        className="h-32 resize-none text-xs border-slate-200 focus-visible:ring-indigo-500 bg-slate-50/50"
                                        value={baseNarrative || ""}
                                        onChange={e => setBaseNarrative(e.target.value)}
                                    />
                                    <p className="text-[10px] text-slate-400 mt-1.5 leading-snug">
                                        Os comentários individuais preenchidos ao lado serão somados a este relato coletivo.
                                    </p>
                                </div>
                            </div>

                            {/* Right Side: Individual Notes */}
                            <div className="flex-1 flex flex-col bg-slate-100/30 min-h-0">
                                <div className="px-6 py-4 bg-white border-b flex justify-between items-center shrink-0">
                                    <Label className="text-sm font-bold text-slate-700">Participantes Escolhidos</Label>
                                    <Badge variant="secondary" className="bg-indigo-100 text-indigo-700 font-bold">
                                        {Object.values(forms).filter(f => f.selected).length} de {selectedStudentIds.length} Alunos
                                    </Badge>
                                </div>

                                <div className="flex-1 min-h-0 overflow-y-auto">
                                    <div className="p-6 space-y-4">
                                        {selectedStudentIds.map((sid) => {
                                            const student = students.find(s => s.id === sid);
                                            const form = forms[sid];
                                            if (!student || !form) return null;

                                            return (
                                                <div key={sid} className={cn("bg-white rounded-2xl border p-4 shadow-sm transition-all", !form.selected && "opacity-40 grayscale-[0.5]")}>
                                                    <div className="flex gap-4">
                                                        <div className="flex flex-col items-center gap-2 min-w-[100px] shrink-0">
                                                            <Avatar className="h-14 w-14 ring-2 ring-white shadow-md">
                                                                <AvatarImage src={`https://api.dicebear.com/7.x/avataaars/svg?seed=${student.name}`} />
                                                                <AvatarFallback className="bg-slate-100 font-bold">{student.name.substring(0, 2)}</AvatarFallback>
                                                            </Avatar>
                                                            <span className="text-xs font-bold text-slate-900 text-center line-clamp-1">{student.name.split(' ')[0]}</span>

                                                            <button
                                                                onClick={() => updateForm(sid, { selected: !form.selected })}
                                                                className={cn(
                                                                    "px-3 py-1 rounded-full text-[9px] font-bold uppercase tracking-wider transition-colors border",
                                                                    form.selected ? "bg-indigo-600 text-white border-indigo-600" : "bg-white text-slate-400 border-slate-200"
                                                                )}
                                                            >
                                                                {form.selected ? "Incluído" : "Remover"}
                                                            </button>
                                                        </div>

                                                        <div className="flex-1">
                                                            <Textarea
                                                                placeholder={`Comentário individual sobre ${student.name.split(' ')[0]} (opcional — será somado ao relato coletivo)...`}
                                                                className="min-h-[100px] text-xs resize-none bg-slate-50 border-slate-100 focus:bg-white transition-all rounded-xl"
                                                                value={form.individualNote || ""}
                                                                onChange={e => updateForm(sid, { individualNote: e.target.value })}
                                                                disabled={!form.selected}
                                                            />
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                {/* Footer Section */}
                <DialogFooter className="p-6 bg-white border-t shrink-0 flex items-center justify-between sm:justify-between w-full">
                    <div className="flex items-center gap-3">
                        {currentStep === 2 && (
                            <Button variant="ghost" onClick={() => setCurrentStep(1)} className="text-slate-500 font-bold gap-2">
                                <ChevronLeft className="h-4 w-4" /> Passo Anterior
                            </Button>
                        )}
                        <Button variant="outline" onClick={() => onOpenChange(false)} className="rounded-xl border-slate-200">
                            Cancelar
                        </Button>
                    </div>

                    <div className="flex items-center gap-4">
                        {currentStep === 1 ? (
                            <div className="flex items-center gap-4">
                                <div className="text-right">
                                    <p className="text-xs font-bold text-slate-900">{selectedStudentIds.length} Alunos</p>
                                    <p className="text-[10px] text-slate-400 font-medium uppercase tracking-tight">Selecionados para a vivência</p>
                                </div>
                                <Button
                                    onClick={handleNext}
                                    className="bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl px-8 shadow-lg shadow-indigo-100 gap-2"
                                    disabled={selectedStudentIds.length === 0}
                                >
                                    Continuar <ChevronRight className="h-4 w-4" />
                                </Button>
                            </div>
                        ) : (
                            <Button
                                onClick={handleSave}
                                className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl px-10 shadow-lg shadow-emerald-100 gap-2 disabled:bg-emerald-600/70"
                                disabled={isSaving || !title.trim() || Object.values(forms).filter(f => f.selected).length === 0}
                            >
                                {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} 
                                {isSaving ? "Salvando..." : "Salvar no Portfólio"}
                            </Button>
                        )}
                    </div>
                </DialogFooter>
            </DialogContent>

            {/* Modal de Enquadramento Reutilizável de Fotos */}
            <ImageFramingDialog
                open={framingModalOpen}
                onOpenChange={setFramingModalOpen}
                imageSrc={imageToFrame?.src || null}
                aspectRatio="4/3"
                title="Ajustar Enquadramento da Foto"
                onApply={(framedDataUrl) => {
                    if (imageToFrame && typeof imageToFrame.index === "number") {
                        setImages(prev => {
                            const copy = [...prev];
                            copy[imageToFrame.index] = framedDataUrl;
                            return copy;
                        });
                    }
                }}
            />
        </Dialog>
    );
}
